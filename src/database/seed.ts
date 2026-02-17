import { DataSource } from 'typeorm';

/**
 * Seed script: populates the database with sample service areas, workers,
 * and worker locations for local development and testing.
 *
 * Usage: npm run seed  (or ts-node src/database/seed.ts)
 */

async function seed() {
  const ds = new DataSource({
    type: 'postgres',
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    username: process.env.DB_USERNAME || 'quickgo',
    password: process.env.DB_PASSWORD || 'quickgo_pass',
    database: process.env.DB_NAME || 'quickgo',
  });

  await ds.initialize();
  const qr = ds.createQueryRunner();

  console.log('Seeding database...');

  // Check if already seeded
  const existing = await qr.query(`SELECT count(*) FROM service_areas`);
  if (parseInt(existing[0].count, 10) > 0) {
    console.log('Database already seeded, skipping.');
    await ds.destroy();
    return;
  }

  // ─── Service Areas ─────────────────────────────────────────
  // Two sample areas: Downtown and Suburbs
  // UUIDs use only valid hex chars (0-9, a-f)
  await qr.query(`
    INSERT INTO service_areas (id, name, center_lat, center_lng, radius_km, timezone) VALUES
    ('a0000000-0000-4000-a000-000000000001', 'Downtown',  40.7128000, -74.0060000, 8,  'America/New_York'),
    ('a0000000-0000-4000-a000-000000000002', 'Suburbs',   40.7580000, -73.8855000, 12, 'America/New_York')
  `);

  // ─── Workers ─────────────────────────────────────────────
  // 5 workers in Downtown, 3 in Suburbs
  await qr.query(`
    INSERT INTO workers (id, name, shift_start_time, shift_end_time, max_hours_per_day, avg_speed_km_min, buffer_minutes, rating, home_area_id) VALUES
    ('b0000000-0000-4000-b000-000000000001', 'Alice Johnson',  '08:00', '17:00', 8, 0.5, 15, 4.80, 'a0000000-0000-4000-a000-000000000001'),
    ('b0000000-0000-4000-b000-000000000002', 'Bob Smith',      '08:00', '16:00', 7, 0.4, 15, 4.50, 'a0000000-0000-4000-a000-000000000001'),
    ('b0000000-0000-4000-b000-000000000003', 'Carol Williams', '09:00', '18:00', 8, 0.5, 15, 4.90, 'a0000000-0000-4000-a000-000000000001'),
    ('b0000000-0000-4000-b000-000000000004', 'David Brown',    '08:00', '17:00', 8, 0.6, 10, 4.20, 'a0000000-0000-4000-a000-000000000001'),
    ('b0000000-0000-4000-b000-000000000005', 'Eve Davis',      '10:00', '18:00', 7, 0.5, 15, 4.70, 'a0000000-0000-4000-a000-000000000001'),
    ('b0000000-0000-4000-b000-000000000006', 'Frank Miller',   '08:00', '17:00', 8, 0.5, 15, 4.60, 'a0000000-0000-4000-a000-000000000002'),
    ('b0000000-0000-4000-b000-000000000007', 'Grace Wilson',   '09:00', '18:00', 8, 0.4, 15, 4.30, 'a0000000-0000-4000-a000-000000000002'),
    ('b0000000-0000-4000-b000-000000000008', 'Hank Moore',     '08:00', '16:00', 7, 0.5, 20, 4.10, 'a0000000-0000-4000-a000-000000000002')
  `);

  // ─── Worker Locations (initial positions near area centers) ──
  await qr.query(`
    INSERT INTO worker_location_updates (worker_id, lat, lng) VALUES
    ('b0000000-0000-4000-b000-000000000001', 40.7138, -74.0070),
    ('b0000000-0000-4000-b000-000000000002', 40.7118, -74.0050),
    ('b0000000-0000-4000-b000-000000000003', 40.7148, -74.0040),
    ('b0000000-0000-4000-b000-000000000004', 40.7108, -74.0080),
    ('b0000000-0000-4000-b000-000000000005', 40.7158, -74.0030),
    ('b0000000-0000-4000-b000-000000000006', 40.7590, -73.8865),
    ('b0000000-0000-4000-b000-000000000007', 40.7570, -73.8845),
    ('b0000000-0000-4000-b000-000000000008', 40.7600, -73.8875)
  `);

  console.log('Seed complete: 2 areas, 8 workers, 8 location entries.');
  await ds.destroy();
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
