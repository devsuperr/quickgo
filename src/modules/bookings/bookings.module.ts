import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BookingsService } from './bookings.service';
import { BookingsController } from './bookings.controller';
import { Booking } from './booking.entity';
import { BookingEvent } from './booking-event.entity';
import { CapacityModule } from '../capacity/capacity.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Booking, BookingEvent]),
    CapacityModule,
  ],
  controllers: [BookingsController],
  providers: [BookingsService],
  exports: [BookingsService],
})
export class BookingsModule {}
