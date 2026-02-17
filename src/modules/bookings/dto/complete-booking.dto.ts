import { IsString, Length } from 'class-validator';

export class CompleteBookingDto {
  /** 6-digit OTP for service completion verification */
  @IsString()
  @Length(6, 6)
  otp!: string;
}
