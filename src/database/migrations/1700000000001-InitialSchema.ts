import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1700000000001 implements MigrationInterface {
  name = 'InitialSchema1700000000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Enable uuid extension
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);

    // Booking status enum
    await queryRunner.query(`
      CREATE TYPE booking_status_enum AS ENUM (
        'CONFIRMED_UNASSIGNED',
        'ASSIGNED',
        'AT_RISK',
        'IN_PROGRESS',
        'COMPLETED',
        'CANCELLED'
      )
    `);

    // Service areas
    await queryRunner.query(`
      CREATE TABLE service_areas (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        name VARCHAR NOT NULL,
        center_lat DECIMAL(10, 7) NOT NULL,
        center_lng DECIMAL(10, 7) NOT NULL,
        radius_km DECIMAL(6, 2) NOT NULL DEFAULT 10,
        timezone VARCHAR NOT NULL DEFAULT 'UTC',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // Workers
    await queryRunner.query(`
      CREATE TABLE workers (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        name VARCHAR NOT NULL,
        shift_start_time TIME NOT NULL,
        shift_end_time TIME NOT NULL,
        max_hours_per_day DECIMAL(4, 2) NOT NULL DEFAULT 8,
        avg_speed_km_min DECIMAL(5, 3) NOT NULL DEFAULT 0.5,
        buffer_minutes INT NOT NULL DEFAULT 15,
        rating DECIMAL(3, 2) NOT NULL DEFAULT 4.00,
        home_area_id UUID NOT NULL REFERENCES service_areas(id),
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // Worker location updates
    await queryRunner.query(`
      CREATE TABLE worker_location_updates (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        worker_id UUID NOT NULL REFERENCES workers(id),
        lat DECIMAL(10, 7) NOT NULL,
        lng DECIMAL(10, 7) NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await queryRunner.query(`
      CREATE INDEX idx_worker_location_worker_time
        ON worker_location_updates (worker_id, updated_at DESC)
    `);

    // Bookings
    await queryRunner.query(`
      CREATE TABLE bookings (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        customer_id VARCHAR NOT NULL,
        service_area_id UUID NOT NULL REFERENCES service_areas(id),
        service_type VARCHAR NOT NULL DEFAULT 'standard',
        service_duration_minutes INT NOT NULL,
        scheduled_date DATE NOT NULL,
        scheduled_start_time TIME NOT NULL,
        scheduled_end_time TIME NOT NULL,
        lat DECIMAL(10, 7) NOT NULL,
        lng DECIMAL(10, 7) NOT NULL,
        status booking_status_enum NOT NULL DEFAULT 'CONFIRMED_UNASSIGNED',
        assigned_worker_id UUID REFERENCES workers(id),
        idempotency_key VARCHAR UNIQUE,
        capacity_type VARCHAR NOT NULL DEFAULT 'hard',
        otp VARCHAR(6),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await queryRunner.query(`
      CREATE INDEX idx_bookings_date_status ON bookings (scheduled_date, status)
    `);
    await queryRunner.query(`
      CREATE INDEX idx_bookings_area_date ON bookings (service_area_id, scheduled_date)
    `);
    await queryRunner.query(`
      CREATE INDEX idx_bookings_worker_date ON bookings (assigned_worker_id, scheduled_date)
    `);

    // Booking events (audit log)
    await queryRunner.query(`
      CREATE TABLE booking_events (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        booking_id UUID NOT NULL REFERENCES bookings(id),
        event_type VARCHAR NOT NULL,
        payload_json JSONB,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await queryRunner.query(`
      CREATE INDEX idx_booking_events_booking ON booking_events (booking_id, created_at)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS booking_events`);
    await queryRunner.query(`DROP TABLE IF EXISTS bookings`);
    await queryRunner.query(`DROP TABLE IF EXISTS worker_location_updates`);
    await queryRunner.query(`DROP TABLE IF EXISTS workers`);
    await queryRunner.query(`DROP TABLE IF EXISTS service_areas`);
    await queryRunner.query(`DROP TYPE IF EXISTS booking_status_enum`);
  }
}
