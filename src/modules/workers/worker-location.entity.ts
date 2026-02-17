import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Worker } from './worker.entity';

@Entity('worker_location_updates')
export class WorkerLocationUpdate {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'worker_id', type: 'uuid' })
  workerId!: string;

  @ManyToOne(() => Worker)
  @JoinColumn({ name: 'worker_id' })
  worker!: Worker;

  @Column({ type: 'decimal', precision: 10, scale: 7 })
  lat!: number;

  @Column({ type: 'decimal', precision: 10, scale: 7 })
  lng!: number;

  @CreateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
