import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { ServiceArea } from '../service-areas/service-area.entity';
import { Worker } from '../workers/worker.entity';

export enum BookingStatus {
  CONFIRMED_UNASSIGNED = 'CONFIRMED_UNASSIGNED',
  ASSIGNED = 'ASSIGNED',
  AT_RISK = 'AT_RISK',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

@Entity('bookings')
@Index('idx_bookings_date_status', ['scheduledDate', 'status'])
@Index('idx_bookings_area_date', ['serviceAreaId', 'scheduledDate'])
export class Booking {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'customer_id', type: 'varchar' })
  customerId!: string;

  @Column({ name: 'service_area_id', type: 'uuid' })
  serviceAreaId!: string;

  @ManyToOne(() => ServiceArea)
  @JoinColumn({ name: 'service_area_id' })
  serviceArea!: ServiceArea;

  @Column({ name: 'service_type', type: 'varchar', default: 'standard' })
  serviceType!: string;

  @Column({ name: 'service_duration_minutes', type: 'int' })
  serviceDurationMinutes!: number;

  @Column({ name: 'scheduled_date', type: 'date' })
  scheduledDate!: string;

  /** HH:MM format, e.g. "10:00" */
  @Column({ name: 'scheduled_start_time', type: 'time' })
  scheduledStartTime!: string;

  /** Computed end time = start + duration */
  @Column({ name: 'scheduled_end_time', type: 'time' })
  scheduledEndTime!: string;

  @Column({ type: 'decimal', precision: 10, scale: 7 })
  lat!: number;

  @Column({ type: 'decimal', precision: 10, scale: 7 })
  lng!: number;

  @Column({
    type: 'enum',
    enum: BookingStatus,
    default: BookingStatus.CONFIRMED_UNASSIGNED,
  })
  status!: BookingStatus;

  @Column({ name: 'assigned_worker_id', type: 'uuid', nullable: true })
  assignedWorkerId!: string | null;

  @ManyToOne(() => Worker, { nullable: true })
  @JoinColumn({ name: 'assigned_worker_id' })
  assignedWorker!: Worker | null;

  /** Idempotency key to prevent duplicate bookings */
  @Column({ name: 'idempotency_key', type: 'varchar', nullable: true, unique: true })
  idempotencyKey!: string | null;

  /** Tracks whether this booking consumed hard or soft capacity */
  @Column({ name: 'capacity_type', type: 'varchar', default: 'hard' })
  capacityType!: 'hard' | 'soft';

  /** OTP for service completion verification */
  @Column({ type: 'varchar', length: 6, nullable: true })
  otp!: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
