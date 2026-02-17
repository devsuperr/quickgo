import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AssignmentService } from './assignment.service';
import { AssignmentScheduler } from './assignment-scheduler.service';
import { Worker } from '../workers/worker.entity';
import { WorkerLocationUpdate } from '../workers/worker-location.entity';
import { Booking } from '../bookings/booking.entity';
import { BookingsModule } from '../bookings/bookings.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Worker, WorkerLocationUpdate, Booking]),
    BookingsModule,
  ],
  providers: [AssignmentService, AssignmentScheduler],
  exports: [AssignmentService],
})
export class AssignmentModule {}
