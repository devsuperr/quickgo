import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BookingsService } from './bookings.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { ExtendBookingDto } from './dto/extend-booking.dto';
import { CompleteBookingDto } from './dto/complete-booking.dto';

@Controller('bookings')
export class BookingsController {
  constructor(
    private readonly bookingsService: BookingsService,
    private readonly config: ConfigService,
  ) {}

  /**
   * POST /bookings
   *
   * Creates a new booking with atomic capacity reservation.
   * The booking remains UNASSIGNED — worker assignment happens later
   * via the assignment engine (30–60 min before service start).
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createBooking(@Body() dto: CreateBookingDto) {
    const booking = await this.bookingsService.createBooking(dto);
    const arrivalWindow = this.config.get<number>('capacity.arrivalWindowMinutes')!;

    return {
      bookingId: booking.id,
      status: booking.status,
      scheduledDate: booking.scheduledDate,
      scheduledStartTime: booking.scheduledStartTime,
      scheduledEndTime: booking.scheduledEndTime,
      arrivalWindow: {
        from: booking.scheduledStartTime,
        to: this.addMinutes(booking.scheduledStartTime, arrivalWindow),
        minutes: arrivalWindow,
      },
      capacityType: booking.capacityType,
      otp: booking.otp,
      message:
        'Booking confirmed. A worker will be assigned 30–60 minutes before your service time.',
    };
  }

  /**
   * GET /bookings/:id
   */
  @Get(':id')
  async getBooking(@Param('id') id: string) {
    const booking = await this.bookingsService.getBooking(id);
    return {
      id: booking.id,
      customerId: booking.customerId,
      serviceAreaId: booking.serviceAreaId,
      serviceType: booking.serviceType,
      scheduledDate: booking.scheduledDate,
      scheduledStartTime: booking.scheduledStartTime,
      scheduledEndTime: booking.scheduledEndTime,
      serviceDurationMinutes: booking.serviceDurationMinutes,
      lat: booking.lat,
      lng: booking.lng,
      status: booking.status,
      assignedWorkerId: booking.assignedWorkerId,
      capacityType: booking.capacityType,
      createdAt: booking.createdAt,
    };
  }

  /**
   * POST /bookings/:id/cancel
   *
   * Cancels the booking and releases reserved capacity back.
   */
  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  async cancelBooking(@Param('id') id: string) {
    const booking = await this.bookingsService.cancelBooking(id);
    return {
      id: booking.id,
      status: booking.status,
      message: 'Booking cancelled. Capacity released.',
    };
  }

  /**
   * POST /bookings/:id/extend
   *
   * Extends booking duration by 30 or 60 minutes.
   * Requires additional capacity if extending into next hour slot.
   */
  @Post(':id/extend')
  @HttpCode(HttpStatus.OK)
  async extendBooking(
    @Param('id') id: string,
    @Body() dto: ExtendBookingDto,
  ) {
    const booking = await this.bookingsService.extendBooking(id, dto.extensionMinutes);
    return {
      id: booking.id,
      scheduledEndTime: booking.scheduledEndTime,
      serviceDurationMinutes: booking.serviceDurationMinutes,
      message: `Booking extended by ${dto.extensionMinutes} minutes.`,
    };
  }

  /**
   * POST /bookings/:id/complete
   *
   * Completes the booking after OTP verification.
   */
  @Post(':id/complete')
  @HttpCode(HttpStatus.OK)
  async completeBooking(
    @Param('id') id: string,
    @Body() dto: CompleteBookingDto,
  ) {
    const booking = await this.bookingsService.completeBooking(id, dto.otp);
    return {
      id: booking.id,
      status: booking.status,
      message: 'Service completed successfully.',
    };
  }

  private addMinutes(time: string, minutes: number): string {
    const [h, m] = time.split(':').map(Number);
    const total = h * 60 + m + minutes;
    const newH = Math.floor(total / 60) % 24;
    const newM = total % 60;
    return `${newH.toString().padStart(2, '0')}:${newM.toString().padStart(2, '0')}`;
  }
}
