import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { BookingsService } from '../bookings/bookings.service';
import { AssignmentService } from './assignment.service';

/**
 * AssignmentScheduler runs every 5 minutes to find unassigned bookings
 * within the assignment window and attempts to assign best-fit workers.
 *
 * This implements the "late assignment" pattern:
 *   - Bookings are created WITHOUT a worker (CONFIRMED_UNASSIGNED)
 *   - 30–60 minutes before service, this scheduler kicks in
 *   - Each booking gets the best available worker based on scoring
 *   - If no worker is available, booking is marked AT_RISK for ops review
 */
@Injectable()
export class AssignmentScheduler {
  private readonly logger = new Logger(AssignmentScheduler.name);
  private isRunning = false;

  constructor(
    private readonly bookingsService: BookingsService,
    private readonly assignmentService: AssignmentService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Runs every 5 minutes. Finds unassigned bookings starting within
   * the configured assignment window (default: 60 minutes) and assigns workers.
   */
  @Cron(CronExpression.EVERY_5_MINUTES)
  async handleAssignmentCycle(): Promise<void> {
    // Prevent overlapping runs
    if (this.isRunning) {
      this.logger.debug('Assignment cycle already running, skipping');
      return;
    }

    this.isRunning = true;
    const startTime = Date.now();

    try {
      const windowMinutes = this.config.get<number>('capacity.assignmentWindowMinutes')!;

      const unassigned = await this.bookingsService.findUpcomingUnassigned(windowMinutes);

      if (unassigned.length === 0) {
        this.logger.debug('No unassigned bookings in assignment window');
        return;
      }

      this.logger.log(
        `Assignment cycle: ${unassigned.length} bookings to assign (window=${windowMinutes}min)`,
      );

      let assigned = 0;
      let atRisk = 0;

      for (const booking of unassigned) {
        const result = await this.assignmentService.assignBooking(booking);
        if (result) {
          assigned++;
        } else {
          atRisk++;
        }
      }

      const elapsed = Date.now() - startTime;
      this.logger.log(
        `Assignment cycle complete: ${assigned} assigned, ${atRisk} at-risk (${elapsed}ms)`,
      );
    } catch (error) {
      this.logger.error('Assignment cycle failed', error);
    } finally {
      this.isRunning = false;
    }
  }
}
