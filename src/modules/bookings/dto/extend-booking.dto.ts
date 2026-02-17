import { IsInt, IsIn } from 'class-validator';

export class ExtendBookingDto {
  /** Extension duration: 30 or 60 minutes */
  @IsInt()
  @IsIn([30, 60])
  extensionMinutes!: number;
}
