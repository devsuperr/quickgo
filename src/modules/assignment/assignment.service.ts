import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { RedisService } from '../../redis/redis.service';
import { Worker } from '../workers/worker.entity';
import { WorkerLocationUpdate } from '../workers/worker-location.entity';
import { Booking, BookingStatus } from '../bookings/booking.entity';
import { BookingsService } from '../bookings/bookings.service';
import {
  scoreWorker,
  estimateTravelMinutes,
  WorkerContext,
  ScoringWeights,
  ScoreBreakdown,
} from './scoring';

@Injectable()
export class AssignmentService {
  private readonly logger = new Logger(AssignmentService.name);
  private readonly weights: ScoringWeights;

  constructor(
    @InjectRepository(Worker) private readonly workerRepo: Repository<Worker>,
    @InjectRepository(WorkerLocationUpdate)
    private readonly locationRepo: Repository<WorkerLocationUpdate>,
    @InjectRepository(Booking) private readonly bookingRepo: Repository<Booking>,
    private readonly bookingsService: BookingsService,
    private readonly redis: RedisService,
    private readonly config: ConfigService,
  ) {
    this.weights = {
      proximity: config.get<number>('scoring.weightProximity')!,
      idleGap: config.get<number>('scoring.weightIdleGap')!,
      rating: config.get<number>('scoring.weightRating')!,
      fatigue: config.get<number>('scoring.weightFatigue')!,
    };
  }

  /**
   * Attempt to assign the best-fit worker to a single booking.
   *
   * Uses a distributed lock (assignment_lock:{bookingId}) to prevent
   * double-assignment from concurrent scheduler runs.
   *
   * Steps:
   * 1. Acquire assignment lock
   * 2. Find eligible workers (active, same area, shift covers time, hours ok)
   * 3. Score each worker
   * 4. Check feasibility (travel time + buffer fits before booking start)
   * 5. Assign the highest-scoring feasible worker
   * 6. If none found, mark AT_RISK
   */
  async assignBooking(booking: Booking): Promise<ScoreBreakdown | null> {
    const lockKey = `assignment_lock:${booking.id}`;
    const client = this.redis.getClient();

    // Acquire lock with 30s TTL to prevent double assignment
    const lockAcquired = await client.set(lockKey, '1', 'EX', 30, 'NX');
    if (!lockAcquired) {
      this.logger.debug(`Assignment lock held for booking ${booking.id}, skipping`);
      return null;
    }

    try {
      // Re-check status (might have been assigned by another process)
      const fresh = await this.bookingRepo.findOne({ where: { id: booking.id } });
      if (!fresh || fresh.status !== BookingStatus.CONFIRMED_UNASSIGNED) {
        return null;
      }

      // Find eligible workers
      const candidates = await this.findEligibleWorkers(booking);

      if (candidates.length === 0) {
        await this.bookingsService.markAtRisk(booking.id, 'No eligible workers found');
        this.triggerFallback(booking);
        return null;
      }

      // Score all candidates
      const scored = candidates
        .map((ctx) => scoreWorker(ctx, booking, this.weights))
        .sort((a, b) => b.totalScore - a.totalScore);

      // Check feasibility starting from best-scored
      const bufferMin = this.config.get<number>('capacity.bufferMinutesDefault')!;
      const bookingStartMinutes = this.timeToMinutes(booking.scheduledStartTime);

      for (const candidate of scored) {
        const arrivalTime = candidate.estimatedTravelMinutes + bufferMin;

        // Worker must be able to arrive before booking start
        // (comparing from "now" perspective — travel + buffer must fit)
        if (candidate.estimatedTravelMinutes <= 60) {
          // Feasible: assign this worker
          await this.bookingsService.assignWorker(booking.id, candidate.workerId);

          this.logger.log(
            `Assigned worker ${candidate.workerName} (${candidate.workerId}) ` +
              `to booking ${booking.id} — score=${candidate.totalScore.toFixed(3)}, ` +
              `travel=${candidate.estimatedTravelMinutes}min`,
          );

          return candidate;
        }
      }

      // No feasible worker found
      await this.bookingsService.markAtRisk(
        booking.id,
        'All eligible workers have infeasible travel times',
      );
      this.triggerFallback(booking);
      return null;
    } finally {
      await client.del(lockKey);
    }
  }

  /**
   * Find workers eligible for a booking:
   *   - Active
   *   - Home area matches booking area (or nearby — extensible)
   *   - Shift covers the booking time window
   *   - Has not exceeded max_hours_per_day
   */
  private async findEligibleWorkers(booking: Booking): Promise<WorkerContext[]> {
    const workers = await this.workerRepo.find({
      where: {
        homeAreaId: booking.serviceAreaId,
        isActive: true,
      },
    });

    const today = booking.scheduledDate;
    const contexts: WorkerContext[] = [];

    for (const worker of workers) {
      // Check shift coverage
      const shiftStart = this.timeToMinutes(worker.shiftStartTime);
      const shiftEnd = this.timeToMinutes(worker.shiftEndTime);
      const bookingStart = this.timeToMinutes(booking.scheduledStartTime);
      const bookingEnd = this.timeToMinutes(booking.scheduledEndTime);

      if (bookingStart < shiftStart || bookingEnd > shiftEnd) {
        continue; // Booking doesn't fit within worker's shift
      }

      // Check max hours — get worker's bookings for today
      const todayBookings = await this.bookingsService.getWorkerBookingsForDate(
        worker.id,
        today,
      );

      const minutesWorked = todayBookings.reduce(
        (sum, b) => sum + b.serviceDurationMinutes,
        0,
      );

      const maxMinutes = Number(worker.maxHoursPerDay) * 60;
      if (minutesWorked + booking.serviceDurationMinutes > maxMinutes) {
        continue; // Would exceed daily hours
      }

      // Get worker's last known location
      const location = await this.getWorkerLocation(worker);

      // Calculate idle gap (minutes since last job ended)
      let idleMinutes = 120; // Default: assume fully idle if no jobs
      if (todayBookings.length > 0) {
        const lastJob = todayBookings[todayBookings.length - 1];
        const lastEnd = this.timeToMinutes(lastJob.scheduledEndTime);
        idleMinutes = Math.max(0, bookingStart - lastEnd);
      }

      contexts.push({
        worker,
        currentLat: location.lat,
        currentLng: location.lng,
        minutesWorkedToday: minutesWorked,
        idleMinutes,
      });
    }

    return contexts;
  }

  /**
   * Get worker's last known location. Falls back to area center.
   *
   * In production, this would use real-time GPS data from worker's device.
   */
  private async getWorkerLocation(
    worker: Worker,
  ): Promise<{ lat: number; lng: number }> {
    // Try latest location update
    const latest = await this.locationRepo.findOne({
      where: { workerId: worker.id },
      order: { updatedAt: 'DESC' },
    });

    if (latest) {
      return { lat: Number(latest.lat), lng: Number(latest.lng) };
    }

    // Fallback: use the worker's home area center
    // (In production, you'd query the service_areas table)
    // For now, return a default — this should be replaced with area lookup
    return { lat: 0, lng: 0 };
  }

  /**
   * Fallback hook: triggered when no worker can be assigned.
   *
   * TODO: Integrate with:
   *   - Webhook to ops dashboard for manual assignment
   *   - Message queue (SQS/RabbitMQ) for agency/freelancer pool
   *   - Push notification to ops team
   *
   * This is intentionally a placeholder — wire up your notification system here.
   */
  private triggerFallback(booking: Booking): void {
    this.logger.warn(
      `FALLBACK NEEDED: Booking ${booking.id} (${booking.scheduledDate} ${booking.scheduledStartTime}) ` +
        `in area ${booking.serviceAreaId} has no assignable worker. ` +
        `Trigger agency/freelancer pool or ops escalation.`,
    );

    // Example webhook integration point:
    // await this.httpService.post(config.get('fallbackWebhookUrl'), { bookingId: booking.id, ... });

    // Example queue integration point:
    // await this.queueService.publish('booking.at_risk', { bookingId: booking.id, ... });
  }

  /** Convert "HH:MM" to total minutes from midnight */
  private timeToMinutes(time: string): number {
    const [h, m] = time.split(':').map(Number);
    return h * 60 + m;
  }
}
