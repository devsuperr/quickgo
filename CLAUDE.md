# CLAUDE.md — QuickGo Marketplace

## Project Overview

**QuickGo Marketplace** is a NestJS/TypeScript REST API implementing a **capacity-based scheduling marketplace with late worker assignment**. Customers book service slots; workers are not assigned at booking time but are matched 30–60 minutes before the service starts via a background scheduler.

**Tech stack:** NestJS 10, TypeORM, PostgreSQL 16, Redis (ioredis), TypeScript 5, Jest.

---

## Repository Structure

```
quickgo/
├── src/
│   ├── main.ts                          # Bootstrap — ValidationPipe (whitelist, transform)
│   ├── app.module.ts                    # Root module — wires all feature modules
│   ├── config/
│   │   └── configuration.ts            # Typed config factory (env vars → nested object)
│   ├── redis/
│   │   ├── redis.module.ts
│   │   └── redis.service.ts            # ioredis wrapper + Lua script loader/executor
│   ├── database/
│   │   ├── datasource.ts               # TypeORM DataSource for CLI (migrations)
│   │   ├── seed.ts                     # DB seed script (service areas + workers)
│   │   └── migrations/
│   │       └── 1700000000001-InitialSchema.ts
│   ├── scripts/
│   │   └── init-capacity.ts            # One-shot capacity initializer script
│   └── modules/
│       ├── service-areas/              # ServiceArea entity, CRUD
│       ├── workers/                    # Worker + WorkerLocationUpdate entities, CRUD
│       ├── bookings/                   # Booking + BookingEvent entities, full lifecycle
│       │   └── dto/                    # CreateBookingDto, ExtendBookingDto, CompleteBookingDto
│       ├── capacity/                   # Redis capacity reservation/release
│       │   └── lua/                    # reserve-capacity.lua, release-capacity.lua
│       ├── availability/               # Reads Redis capacity → SlotState (AVAILABLE/LIMITED/FULL)
│       └── assignment/                 # Cron scheduler + scoring engine
│           └── scoring.ts              # Pure functions: scoreWorker, haversineDistanceKm
├── test/
│   ├── assignment-scoring.spec.ts      # Unit tests for scoring pure functions
│   └── capacity.service.spec.ts        # Unit tests for CapacityService (mocked Redis)
├── public/
│   └── index.html                      # Web UI dashboard served as static files
├── .env.example                        # All env vars with defaults
├── docker-compose.yml                  # postgres + redis + api services
├── Dockerfile
├── CURL_EXAMPLES.md                    # Example API requests for all endpoints
└── package.json
```

---

## Core Domain Concepts

### Booking Lifecycle

```
CONFIRMED_UNASSIGNED → ASSIGNED → IN_PROGRESS → COMPLETED
                     ↘ AT_RISK (no worker found)
                     ↘ CANCELLED (any time before COMPLETED)
```

- Bookings are created as `CONFIRMED_UNASSIGNED` — no worker attached.
- The `AssignmentScheduler` runs every 5 minutes and assigns workers to bookings within the `ASSIGNMENT_WINDOW_MINUTES` (default: 60 min) before start time.
- If no eligible worker is found, the booking becomes `AT_RISK` and `triggerFallback()` logs a warning (integration point for webhooks/queues).

### Capacity Model (Two-Tier)

Each `(areaId, date, hour)` slot has two Redis counters:
- **hard** — guaranteed capacity; bookings consuming hard slots are certain to be serviced.
- **soft** — overflow capacity; these bookings may be at higher risk of AT_RISK status.

Reservation priority: hard first, then soft, then `full` (rejected). Atomic reservation uses a Lua script with a short-lived lock key to prevent race conditions.

Redis key scheme:
```
capacity:{areaId}:{date}:{hour}:hard   → remaining hard slots (integer)
capacity:{areaId}:{date}:{hour}:soft   → remaining soft slots (integer)
lock:capacity:{areaId}:{date}:{hour}   → short-lived advisory lock
assignment_lock:{bookingId}            → 30s lock to prevent double-assignment
```

Keys have a 2-day TTL. Capacity must be initialized daily via `POST /admin/capacity/initialize` or the `capacity:init` script.

### Capacity Initialization Formula

For each `(area, hour)` slot, workers whose shift covers that hour contribute:
```
hardTotal += hardPerWorkerPerDay / shiftHours
softTotal += softPerWorkerPerDay / shiftHours
```
`hardSlots = floor(hardTotal)`, `softSlots = round(softTotal)`.

### Assignment Scoring

Worker candidates are scored with a weighted sum (weights must sum to ~1.0):

| Component      | Formula                                    | Weight (default) |
|----------------|--------------------------------------------|------------------|
| proximity      | `1 / (1 + travelMinutes / 30)`             | 0.35             |
| idleGap        | `min(idleMinutes, 120) / 120`              | 0.25             |
| rating         | `workerRating / 5`                         | 0.25             |
| fatigue        | `minutesWorkedToday / maxMinutesPerDay`    | 0.15 (penalty)   |

`totalScore = w_proximity * proximity + w_idleGap * idleGap + w_rating * rating - w_fatigue * fatigue`

Travel time is estimated via Haversine distance × 1.4 road factor / `avgSpeedKmMin`. A worker is feasible if `estimatedTravelMinutes <= 60`.

> **TODO in `scoring.ts`:** Replace Haversine with a real Distance Matrix API (Google Maps / Mapbox).

---

## API Endpoints

| Method | Path                              | Description                                        |
|--------|-----------------------------------|----------------------------------------------------|
| GET    | `/service-areas`                  | List all service areas                             |
| GET    | `/workers`                        | List workers (optional `?areaId=` filter)          |
| POST   | `/workers/:id/location`           | Update worker GPS location                         |
| GET    | `/availability`                   | Hourly slot states for `?areaId=&date=`            |
| POST   | `/bookings`                       | Create booking (reserves capacity atomically)      |
| GET    | `/bookings/:id`                   | Get booking details                                |
| POST   | `/bookings/:id/cancel`            | Cancel booking (releases capacity)                 |
| POST   | `/bookings/:id/extend`            | Extend duration by 30 or 60 minutes                |
| POST   | `/bookings/:id/complete`          | Complete with OTP verification                     |
| POST   | `/admin/capacity/initialize`      | Initialize Redis capacity for a date               |

Static web UI dashboard is served at `/` from `public/index.html`.

---

## Development Setup

### Prerequisites
- Node.js 20+, PostgreSQL 16, Redis 7

### Local (without Docker)

```bash
# Start services
pg_ctlcluster 16 main start
redis-server --daemonize yes

# Create DB user and database
sudo -u postgres psql -c "CREATE USER quickgo WITH PASSWORD 'quickgo_pass' CREATEDB;"
sudo -u postgres psql -c "CREATE DATABASE quickgo OWNER quickgo;"

# Install, build, migrate, seed
npm install
npm run build
npm run migration:run
npm run seed

# Start server
node dist/main.js
# or for development with hot reload:
npm run start:dev

# Initialize capacity for a date
curl -X POST http://localhost:3000/admin/capacity/initialize \
  -H "Content-Type: application/json" -d '{"date": "2026-02-17"}'
```

### Docker Compose

```bash
docker-compose up --build
# Runs: migrations → seed → node dist/main.js
```

### Environment Variables

Copy `.env.example` to `.env`. Key variables:

```
DB_HOST / DB_PORT / DB_USERNAME / DB_PASSWORD / DB_NAME
REDIS_HOST / REDIS_PORT
PORT=3000
HARD_SERVICES_PER_WORKER_PER_DAY=7
SOFT_SERVICES_PER_WORKER_PER_DAY=2
ARRIVAL_WINDOW_MINUTES=15
BUFFER_MINUTES_DEFAULT=15
ASSIGNMENT_WINDOW_MINUTES=60
WEIGHT_PROXIMITY=0.35   # Must sum to ~1.0 with other weights
WEIGHT_IDLE_GAP=0.25
WEIGHT_RATING=0.25
WEIGHT_FATIGUE=0.15
OPERATING_HOUR_START=8
OPERATING_HOUR_END=18
```

All config is accessed via `ConfigService` using nested keys (e.g. `config.get<number>('capacity.assignmentWindowMinutes')`). Never read `process.env` directly in business logic — always use `ConfigService`.

---

## Development Commands

```bash
npm run build          # Compile TypeScript → dist/
npm run start:dev      # Watch mode (no build step needed)
npm run start:prod     # Run compiled dist/main.js
npm run migration:run  # Apply migrations (requires built dist/)
npm run migration:revert  # Revert last migration
npm run seed           # Seed DB with service areas + workers (requires built dist/)
npm run seed:dev       # Seed using ts-node (no build needed)
npm run capacity:init:dev  # Initialize capacity via ts-node
npm test               # Run all Jest unit tests
npm run test:watch     # Watch mode tests
npm run test:cov       # Tests with coverage report
```

---

## Database

### Schema Summary

| Table                   | Purpose                                          |
|-------------------------|--------------------------------------------------|
| `service_areas`         | Geographic zones with center lat/lng, radius     |
| `workers`               | Service providers with shift times, rating       |
| `worker_location_updates` | GPS ping history (latest = current location)   |
| `bookings`              | Core booking record with status lifecycle        |
| `booking_events`        | Append-only audit log (JSONB payload)            |

### Key Indexes
- `idx_bookings_date_status` — used by assignment scheduler queries
- `idx_bookings_area_date` — used by availability lookups
- `idx_bookings_worker_date` — used by worker daily hours calculation
- `idx_worker_location_worker_time` — used by latest-location lookup

### Migrations
- Migrations live in `src/database/migrations/`
- Run via TypeORM CLI: `npm run migration:run` (requires `npm run build` first)
- Schema synchronize is **disabled** (`synchronize: false`) — always use migrations for schema changes
- The DataSource for the CLI is at `src/database/datasource.ts`

### Seed Data
- `src/database/seed.ts` inserts service areas and workers with stable UUIDs (prefixed `a0000000-...` for areas, `b0000000-...` for workers)
- Seed is idempotent (uses `INSERT ... ON CONFLICT DO NOTHING`)

---

## Testing

Tests are in `test/` and use the `.spec.ts` suffix. Jest is configured with `ts-jest`.

**Current test coverage:**
- `test/assignment-scoring.spec.ts` — pure function tests for `scoreWorker`, `haversineDistanceKm`, `estimateTravelMinutes`
- `test/capacity.service.spec.ts` — unit tests for `CapacityService` with mocked `RedisService`

**Conventions:**
- Unit tests mock all external dependencies (Redis, TypeORM repos) using `jest.Mocked<T>`
- Test helper factories `makeWorker()` / `makeBooking()` build minimal valid objects with overrides
- No integration tests exist yet — adding them would require a test Postgres/Redis instance

---

## Code Conventions

### Module Structure
Each feature module follows the pattern:
```
modules/<feature>/
  <feature>.module.ts      # NestJS module with imports/providers/exports
  <feature>.controller.ts  # HTTP layer (thin — delegates to service)
  <feature>.service.ts     # Business logic
  <feature>.entity.ts      # TypeORM entity
  dto/                     # Input validation with class-validator decorators
```

### Validation
- All incoming DTOs use `class-validator` decorators (`@IsString`, `@IsInt`, `@Matches`, etc.)
- `ValidationPipe` in `main.ts` is configured with `whitelist: true` (strips unknown fields) and `forbidNonWhitelisted: true` (rejects unknown fields)
- Date format: `YYYY-MM-DD`, Time format: `HH:MM` (24-hour)

### Error Handling
- Use NestJS built-in exceptions: `NotFoundException`, `ConflictException`, `BadRequestException`
- Capacity conflicts → `ConflictException` (HTTP 409)
- Not found → `NotFoundException` (HTTP 404)
- Invalid state transitions → `BadRequestException` (HTTP 400)
- Never throw raw `Error` from service layer

### Logging
- All services have `private readonly logger = new Logger(ServiceName.name)`
- Use `logger.log()` for business events, `logger.debug()` for verbose trace, `logger.warn()` for AT_RISK/fallback, `logger.error()` for failures

### Idempotency
- Booking creation supports an optional `idempotencyKey`; duplicate requests return the existing booking
- Cancellation is idempotent (cancelling an already-cancelled booking returns it unchanged)
- Completion is idempotent (completing an already-completed booking returns it unchanged)

### Time Handling
- Times stored as `HH:MM` strings (PostgreSQL `TIME` type), not `Date` objects
- Use the `addMinutesToTime(time, minutes): string` helper in `BookingsService` for time arithmetic
- Scheduled date stored as `YYYY-MM-DD` string (PostgreSQL `DATE` type)

### Redis / Lua Scripts
- Lua scripts live in `src/modules/capacity/lua/`
- Loaded and cached by `RedisService.loadScript()` on first use (SHA-based caching via `EVALSHA`)
- Call scripts through `redis.evalScript(scriptName, keys, args)` — never call `eval`/`evalsha` directly

---

## Known TODOs / Extension Points

1. **`scoring.ts:53`** — Replace Haversine with Google Maps / Mapbox Distance Matrix API for production-accurate travel times.
2. **`assignment.service.ts:223`** — `triggerFallback()` is a placeholder; wire up webhook, SQS/RabbitMQ, or push notification for AT_RISK bookings.
3. **`assignment.service.ts:210`** — Worker location fallback returns `(0, 0)` if no GPS ping exists; should fall back to area center coordinates from `service_areas` table.
4. **Capacity daily initialization** — Should be triggered via a cron job automatically (e.g., midnight the day before). Currently manual via API.
5. **Authentication** — No auth layer exists; add JWT/API key guards before production use, particularly for `/admin/*` endpoints.
6. **`SlotInfo.remainingHard/remainingSoft`** — Currently returned to all callers; should be gated behind an admin role in production.
