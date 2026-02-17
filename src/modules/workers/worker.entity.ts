import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { ServiceArea } from '../service-areas/service-area.entity';

@Entity('workers')
export class Worker {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column()
  name!: string;

  /** Shift start as HH:MM (24h), e.g. "08:00" */
  @Column({ name: 'shift_start_time', type: 'time' })
  shiftStartTime!: string;

  /** Shift end as HH:MM (24h), e.g. "17:00" */
  @Column({ name: 'shift_end_time', type: 'time' })
  shiftEndTime!: string;

  @Column({ name: 'max_hours_per_day', type: 'decimal', precision: 4, scale: 2, default: 8 })
  maxHoursPerDay!: number;

  /** Average travel speed in km/min for travel time estimates */
  @Column({ name: 'avg_speed_km_min', type: 'decimal', precision: 5, scale: 3, default: 0.5 })
  avgSpeedKmMin!: number;

  /** Buffer minutes between consecutive jobs */
  @Column({ name: 'buffer_minutes', type: 'int', default: 15 })
  bufferMinutes!: number;

  @Column({ type: 'decimal', precision: 3, scale: 2, default: 4.0 })
  rating!: number;

  @Column({ name: 'home_area_id', type: 'uuid' })
  homeAreaId!: string;

  @ManyToOne(() => ServiceArea)
  @JoinColumn({ name: 'home_area_id' })
  homeArea!: ServiceArea;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive!: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
