import {
  Injectable,
  ConflictException,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { Booking, BookingStatus } from './booking.entity';
import { BookingEvent } from './booking-event.entity';
import { CapacityService } from '../capacity/capacity.service';
import { CreateBookingDto } from './dto/create-booking.dto';

@Injectable()
export class BookingsService {
  private readonly logger = new Logger(BookingsService.name);

  constructor(
    @InjectRepository(Booking) private readonly bookingRepo: Repository<Booking>,
    @InjectRepository(BookingEvent) private readonly eventRepo: Repository<BookingEvent>,
    private readonly capacityService: CapacityService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Create a new booking with atomic capacity reservation.
   *
   * Flow:
   * 1. Check idempotency (return existing booking if key matches)
   * 2. Reserve capacity in Redis (hard first, then soft)
   * 3. Create booking in Postgres with CONFIRMED_UNASSIGNED status
   * 4. Generate OTP and log event
   *
   * The booking is NOT assigned to a worker here — that happens via the
   * assignment engine 30–60 minutes before service start.
   */
  async createBooking(dto: CreateBookingDto): Promise<Booking> {
    // 1. Idempotency check
    if (dto.idempotencyKey) {
      const existing = await this.bookingRepo.findOne({
        where: { idempotencyKey: dto.idempotencyKey },
      });
      if (existing) {
        this.logger.debug(`Idempotent hit for key=${dto.idempotencyKey}`);
        return existing;
      }
    }

    // 2. Parse the start hour for capacity slot lookup
    const hour = parseInt(dto.startTime.split(':')[0], 10);

    // 3. Reserve capacity atomically in Redis
    const capacityType = await this.capacityService.reserveCapacity(dto.areaId, dto.date, hour);

    if (capacityType === 'full') {
      throw new ConflictException('Slot full — no remaining capacity for this time');
    }

    // 4. Compute end time
    const endTime = this.addMinutesToTime(dto.startTime, dto.durationMinutes);

    // 5. Generate a 6-digit OTP for completion verification
    const otp = Math.floor(100000 + Math.random() * 900000).toString();

    const arrivalWindow = this.config.get<number>('capacity.arrivalWindowMinutes')!;

    try {
      // 6. Persist booking
      const booking = this.bookingRepo.create({
        customerId: dto.customerId,
        serviceAreaId: dto.areaId,
        serviceType: dto.serviceType || 'standard',
        serviceDurationMinutes: dto.durationMinutes,
        scheduledDate: dto.date,
        scheduledStartTime: dto.startTime,
        scheduledEndTime: endTime,
        lat: dto.lat,
        lng: dto.lng,
        status: BookingStatus.CONFIRMED_UNASSIGNED,
        capacityType,
        idempotencyKey: dto.idempotencyKey || null,
        otp,
      });

      const saved = await this.bookingRepo.save(booking);

      // 7. Log creation event
      await this.logEvent(saved.id, 'CREATED', {
        capacityType,
        arrivalWindowMinutes: arrivalWindow,
      });

      this.logger.log(
        `Booking created: ${saved.id} [${capacityType}] for ${dto.date} ${dto.startTime}`,
      );

      return saved;
    } catch (err: unknown) {
      // If DB save fails, release the capacity we reserved
      await this.capacityService.releaseCapacity(dto.areaId, dto.date, hour, capacityType);

      // Handle unique constraint violation on idempotency_key (race condition)
      if (err instanceof Error && 'code' in err && (err as { code: string }).code === '23505') {
        const existing = await this.bookingRepo.findOne({
          where: { idempotencyKey: dto.idempotencyKey! },
        });
        if (existing) return existing;
      }

      throw err;
    }
  }

  /**
   * Get a single booking by ID.
   */
  async getBooking(id: string): Promise<Booking> {
    const booking = await this.bookingRepo.findOne({
      where: { id },
      relations: ['assignedWorker'],
    });
    if (!booking) {
      throw new NotFoundException(`Booking ${id} not found`);
    }
    return booking;
  }

  /**
   * Cancel a booking and release its capacity back to Redis.
   */
  async cancelBooking(id: string): Promise<Booking> {
    const booking = await this.getBooking(id);

    if (booking.status === BookingStatus.CANCELLED) {
      return booking; // Already cancelled, idempotent
    }

    if (booking.status === BookingStatus.COMPLETED) {
      throw new BadRequestException('Cannot cancel a completed booking');
    }

    const hour = parseInt(booking.scheduledStartTime.split(':')[0], 10);

    // Release capacity back
    await this.capacityService.releaseCapacity(
      booking.serviceAreaId,
      booking.scheduledDate,
      hour,
      booking.capacityType,
    );

    booking.status = BookingStatus.CANCELLED;
    const saved = await this.bookingRepo.save(booking);

    await this.logEvent(id, 'CANCELLED', { previousStatus: booking.status });

    this.logger.log(`Booking cancelled: ${id}`);
    return saved;
  }

  /**
   * Extend a booking by 30 or 60 minutes.
   * Checks if the extension overflows into the next hour and reserves
   * additional capacity if needed.
   */
  async extendBooking(id: string, extensionMinutes: number): Promise<Booking> {
    const booking = await this.getBooking(id);

    if (
      booking.status !== BookingStatus.CONFIRMED_UNASSIGNED &&
      booking.status !== BookingStatus.ASSIGNED &&
      booking.status !== BookingStatus.IN_PROGRESS
    ) {
      throw new BadRequestException(`Cannot extend booking in status ${booking.status}`);
    }

    const currentEndTime = booking.scheduledEndTime;
    const newEndTime = this.addMinutesToTime(currentEndTime, extensionMinutes);
    const currentEndHour = parseInt(currentEndTime.split(':')[0], 10);
    const newEndHour = parseInt(newEndTime.split(':')[0], 10);

    // If extension overflows into a new hour slot, we need additional capacity
    if (newEndHour > currentEndHour) {
      const capacityType = await this.capacityService.reserveCapacity(
        booking.serviceAreaId,
        booking.scheduledDate,
        newEndHour,
      );
      if (capacityType === 'full') {
        throw new ConflictException('Cannot extend — next hour slot is full');
      }
    }

    booking.scheduledEndTime = newEndTime;
    booking.serviceDurationMinutes += extensionMinutes;
    const saved = await this.bookingRepo.save(booking);

    await this.logEvent(id, 'EXTENDED', {
      extensionMinutes,
      newEndTime,
    });

    this.logger.log(`Booking extended: ${id} by ${extensionMinutes}min`);
    return saved;
  }

  /**
   * Complete a booking with OTP verification.
   */
  async completeBooking(id: string, otp: string): Promise<Booking> {
    const booking = await this.getBooking(id);

    if (booking.status === BookingStatus.COMPLETED) {
      return booking; // Idempotent
    }

    if (
      booking.status !== BookingStatus.ASSIGNED &&
      booking.status !== BookingStatus.IN_PROGRESS
    ) {
      throw new BadRequestException(`Cannot complete booking in status ${booking.status}`);
    }

    if (booking.otp !== otp) {
      throw new BadRequestException('Invalid OTP');
    }

    booking.status = BookingStatus.COMPLETED;
    const saved = await this.bookingRepo.save(booking);

    await this.logEvent(id, 'COMPLETED', { verifiedAt: new Date().toISOString() });

    this.logger.log(`Booking completed: ${id}`);
    return saved;
  }

  /**
   * Find all unassigned bookings starting within the assignment window.
   * Used by the assignment engine.
   */
  async findUpcomingUnassigned(windowMinutes: number): Promise<Booking[]> {
    const now = new Date();
    const windowEnd = new Date(now.getTime() + windowMinutes * 60 * 1000);

    const today = now.toISOString().split('T')[0];
    const currentTime = now.toTimeString().slice(0, 5);
    const windowEndTime = windowEnd.toTimeString().slice(0, 5);

    return this.bookingRepo
      .createQueryBuilder('b')
      .where('b.scheduled_date = :date', { date: today })
      .andWhere('b.status = :status', { status: BookingStatus.CONFIRMED_UNASSIGNED })
      .andWhere('b.scheduled_start_time >= :now', { now: currentTime })
      .andWhere('b.scheduled_start_time <= :windowEnd', { windowEnd: windowEndTime })
      .getMany();
  }

  /**
   * Assign a worker to a booking (called by assignment engine).
   */
  async assignWorker(bookingId: string, workerId: string): Promise<Booking> {
    const booking = await this.getBooking(bookingId);

    if (booking.status !== BookingStatus.CONFIRMED_UNASSIGNED) {
      throw new BadRequestException(`Booking ${bookingId} is not in UNASSIGNED state`);
    }

    booking.assignedWorkerId = workerId;
    booking.status = BookingStatus.ASSIGNED;
    const saved = await this.bookingRepo.save(booking);

    await this.logEvent(bookingId, 'ASSIGNED', { workerId });

    this.logger.log(`Booking ${bookingId} assigned to worker ${workerId}`);
    return saved;
  }

  /**
   * Mark booking as AT_RISK (no worker found during assignment).
   */
  async markAtRisk(bookingId: string, reason: string): Promise<void> {
    await this.bookingRepo.update(bookingId, { status: BookingStatus.AT_RISK });
    await this.logEvent(bookingId, 'AT_RISK', { reason });
    this.logger.warn(`Booking ${bookingId} marked AT_RISK: ${reason}`);
  }

  /**
   * Get all bookings assigned to a worker for a specific date.
   */
  async getWorkerBookingsForDate(workerId: string, date: string): Promise<Booking[]> {
    return this.bookingRepo.find({
      where: {
        assignedWorkerId: workerId,
        scheduledDate: date,
      },
      order: { scheduledStartTime: 'ASC' },
    });
  }

  // ──────────────────────────────────────────────
  // Helpers
  // ──────────────────────────────────────────────

  private async logEvent(
    bookingId: string,
    eventType: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    await this.eventRepo.save({
      bookingId,
      eventType,
      payloadJson: payload,
    });
  }

  /**
   * Add minutes to a HH:MM time string. Returns HH:MM.
   */
  private addMinutesToTime(time: string, minutes: number): string {
    const [h, m] = time.split(':').map(Number);
    const totalMinutes = h * 60 + m + minutes;
    const newH = Math.floor(totalMinutes / 60) % 24;
    const newM = totalMinutes % 60;
    return `${newH.toString().padStart(2, '0')}:${newM.toString().padStart(2, '0')}`;
  }
}
