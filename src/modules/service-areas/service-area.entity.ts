import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity('service_areas')
export class ServiceArea {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column()
  name!: string;

  /** Center latitude for the area (polygon support can be added later) */
  @Column({ name: 'center_lat', type: 'decimal', precision: 10, scale: 7 })
  centerLat!: number;

  /** Center longitude for the area */
  @Column({ name: 'center_lng', type: 'decimal', precision: 10, scale: 7 })
  centerLng!: number;

  /** Radius in km for this service area */
  @Column({ name: 'radius_km', type: 'decimal', precision: 6, scale: 2, default: 10 })
  radiusKm!: number;

  @Column({ default: 'UTC' })
  timezone!: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
