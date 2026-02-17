import { IsString, IsInt, IsNumber, IsOptional, Min, Max, Matches } from 'class-validator';

export class CreateBookingDto {
  @IsString()
  customerId!: string;

  @IsString()
  areaId!: string;

  @IsString()
  @IsOptional()
  serviceType?: string;

  /** Date in YYYY-MM-DD format */
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must be YYYY-MM-DD' })
  date!: string;

  /** Start time in HH:MM format (must align to hour boundary) */
  @IsString()
  @Matches(/^\d{2}:\d{2}$/, { message: 'startTime must be HH:MM' })
  startTime!: string;

  @IsInt()
  @Min(15)
  @Max(480)
  durationMinutes!: number;

  @IsNumber()
  lat!: number;

  @IsNumber()
  lng!: number;

  /** Optional idempotency key to prevent duplicate bookings */
  @IsString()
  @IsOptional()
  idempotencyKey?: string;
}
