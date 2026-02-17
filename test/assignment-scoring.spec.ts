/**
 * Unit tests for the assignment scoring function.
 *
 * Validates that worker scoring correctly weighs proximity, idle gap,
 * rating, and fatigue — and that the best worker is ranked first.
 */
import {
  scoreWorker,
  estimateTravelMinutes,
  haversineDistanceKm,
  WorkerContext,
  ScoringWeights,
} from '../src/modules/assignment/scoring';
import { Worker } from '../src/modules/workers/worker.entity';
import { Booking, BookingStatus } from '../src/modules/bookings/booking.entity';

// Default weights matching .env.example
const weights: ScoringWeights = {
  proximity: 0.35,
  idleGap: 0.25,
  rating: 0.25,
  fatigue: 0.15,
};

function makeWorker(overrides: Partial<Worker> = {}): Worker {
  return {
    id: 'w1',
    name: 'Test Worker',
    shiftStartTime: '08:00',
    shiftEndTime: '17:00',
    maxHoursPerDay: 8,
    avgSpeedKmMin: 0.5,
    bufferMinutes: 15,
    rating: 4.5,
    homeAreaId: 'area-1',
    isActive: true,
    createdAt: new Date(),
    ...overrides,
  } as Worker;
}

function makeBooking(overrides: Partial<Booking> = {}): Booking {
  return {
    id: 'b1',
    customerId: 'cust-1',
    serviceAreaId: 'area-1',
    serviceType: 'standard',
    serviceDurationMinutes: 60,
    scheduledDate: '2024-03-20',
    scheduledStartTime: '10:00',
    scheduledEndTime: '11:00',
    lat: 40.7128,
    lng: -74.006,
    status: BookingStatus.CONFIRMED_UNASSIGNED,
    assignedWorkerId: null,
    assignedWorker: null,
    idempotencyKey: null,
    capacityType: 'hard',
    otp: null,
    createdAt: new Date(),
    ...overrides,
  } as Booking;
}

describe('haversineDistanceKm', () => {
  it('should return 0 for identical points', () => {
    const d = haversineDistanceKm(40.7128, -74.006, 40.7128, -74.006);
    expect(d).toBeCloseTo(0, 5);
  });

  it('should compute reasonable distance between NYC landmarks', () => {
    // Times Square to Brooklyn Bridge (~5.5 km)
    const d = haversineDistanceKm(40.758, -73.9855, 40.7061, -73.9969);
    expect(d).toBeGreaterThan(4);
    expect(d).toBeLessThan(8);
  });

  it('should be symmetric', () => {
    const d1 = haversineDistanceKm(40.7128, -74.006, 40.758, -73.9855);
    const d2 = haversineDistanceKm(40.758, -73.9855, 40.7128, -74.006);
    expect(d1).toBeCloseTo(d2, 10);
  });
});

describe('estimateTravelMinutes', () => {
  it('should return 0 for same location', () => {
    const t = estimateTravelMinutes(40.7128, -74.006, 40.7128, -74.006, 0.5);
    // ceil(0 * 1.4 / 0.5) = 0
    expect(t).toBe(0);
  });

  it('should estimate reasonable travel time', () => {
    // ~5 km apart, 0.5 km/min speed, 1.4x road factor
    // 5 * 1.4 / 0.5 = 14 min
    const t = estimateTravelMinutes(40.7128, -74.006, 40.758, -73.9855, 0.5);
    expect(t).toBeGreaterThan(5);
    expect(t).toBeLessThan(30);
  });
});

describe('scoreWorker', () => {
  it('should give higher score to a closer worker', () => {
    const booking = makeBooking();

    const nearWorker: WorkerContext = {
      worker: makeWorker({ id: 'w-near', name: 'Near', avgSpeedKmMin: 0.5 }),
      currentLat: 40.713, // Very close to booking
      currentLng: -74.007,
      minutesWorkedToday: 120,
      idleMinutes: 30,
    };

    const farWorker: WorkerContext = {
      worker: makeWorker({ id: 'w-far', name: 'Far', avgSpeedKmMin: 0.5 }),
      currentLat: 40.8, // Far from booking
      currentLng: -73.9,
      minutesWorkedToday: 120,
      idleMinutes: 30,
    };

    const nearScore = scoreWorker(nearWorker, booking, weights);
    const farScore = scoreWorker(farWorker, booking, weights);

    expect(nearScore.totalScore).toBeGreaterThan(farScore.totalScore);
    expect(nearScore.proximityScore).toBeGreaterThan(farScore.proximityScore);
  });

  it('should give higher score to a less fatigued worker', () => {
    const booking = makeBooking();

    const freshWorker: WorkerContext = {
      worker: makeWorker({ id: 'w-fresh' }),
      currentLat: 40.713,
      currentLng: -74.006,
      minutesWorkedToday: 60, // 1 hour worked
      idleMinutes: 30,
    };

    const tiredWorker: WorkerContext = {
      worker: makeWorker({ id: 'w-tired' }),
      currentLat: 40.713,
      currentLng: -74.006,
      minutesWorkedToday: 420, // 7 hours worked
      idleMinutes: 30,
    };

    const freshScore = scoreWorker(freshWorker, booking, weights);
    const tiredScore = scoreWorker(tiredWorker, booking, weights);

    expect(freshScore.totalScore).toBeGreaterThan(tiredScore.totalScore);
    expect(freshScore.fatigueScore).toBeLessThan(tiredScore.fatigueScore);
  });

  it('should give higher score to a higher-rated worker', () => {
    const booking = makeBooking();

    const highRated: WorkerContext = {
      worker: makeWorker({ id: 'w-high', rating: 4.9 }),
      currentLat: 40.713,
      currentLng: -74.006,
      minutesWorkedToday: 120,
      idleMinutes: 30,
    };

    const lowRated: WorkerContext = {
      worker: makeWorker({ id: 'w-low', rating: 3.0 }),
      currentLat: 40.713,
      currentLng: -74.006,
      minutesWorkedToday: 120,
      idleMinutes: 30,
    };

    const highScore = scoreWorker(highRated, booking, weights);
    const lowScore = scoreWorker(lowRated, booking, weights);

    expect(highScore.totalScore).toBeGreaterThan(lowScore.totalScore);
    expect(highScore.ratingScore).toBeGreaterThan(lowScore.ratingScore);
  });

  it('should give higher score to a more idle worker', () => {
    const booking = makeBooking();

    const idleWorker: WorkerContext = {
      worker: makeWorker({ id: 'w-idle' }),
      currentLat: 40.713,
      currentLng: -74.006,
      minutesWorkedToday: 120,
      idleMinutes: 120, // 2 hours idle
    };

    const busyWorker: WorkerContext = {
      worker: makeWorker({ id: 'w-busy' }),
      currentLat: 40.713,
      currentLng: -74.006,
      minutesWorkedToday: 120,
      idleMinutes: 5, // Just finished a job
    };

    const idleScore = scoreWorker(idleWorker, booking, weights);
    const busyScore = scoreWorker(busyWorker, booking, weights);

    expect(idleScore.totalScore).toBeGreaterThan(busyScore.totalScore);
    expect(idleScore.idleGapScore).toBeGreaterThan(busyScore.idleGapScore);
  });

  it('should return correct score breakdown structure', () => {
    const booking = makeBooking();
    const ctx: WorkerContext = {
      worker: makeWorker(),
      currentLat: 40.713,
      currentLng: -74.006,
      minutesWorkedToday: 120,
      idleMinutes: 30,
    };

    const result = scoreWorker(ctx, booking, weights);

    expect(result).toHaveProperty('workerId');
    expect(result).toHaveProperty('workerName');
    expect(result).toHaveProperty('totalScore');
    expect(result).toHaveProperty('proximityScore');
    expect(result).toHaveProperty('idleGapScore');
    expect(result).toHaveProperty('ratingScore');
    expect(result).toHaveProperty('fatigueScore');
    expect(result).toHaveProperty('estimatedTravelMinutes');
    expect(typeof result.totalScore).toBe('number');
    expect(result.proximityScore).toBeGreaterThanOrEqual(0);
    expect(result.proximityScore).toBeLessThanOrEqual(1);
  });

  it('should rank candidates correctly in a multi-worker scenario', () => {
    const booking = makeBooking();

    const candidates: WorkerContext[] = [
      {
        worker: makeWorker({ id: 'w1', name: 'Close+HighRating', rating: 4.9, avgSpeedKmMin: 0.5 }),
        currentLat: 40.7129,
        currentLng: -74.0061,
        minutesWorkedToday: 60,
        idleMinutes: 60,
      },
      {
        worker: makeWorker({ id: 'w2', name: 'Far+LowRating', rating: 3.0, avgSpeedKmMin: 0.5 }),
        currentLat: 40.80,
        currentLng: -73.90,
        minutesWorkedToday: 360,
        idleMinutes: 5,
      },
      {
        worker: makeWorker({ id: 'w3', name: 'Medium', rating: 4.0, avgSpeedKmMin: 0.5 }),
        currentLat: 40.72,
        currentLng: -74.01,
        minutesWorkedToday: 180,
        idleMinutes: 30,
      },
    ];

    const scored = candidates
      .map((ctx) => scoreWorker(ctx, booking, weights))
      .sort((a, b) => b.totalScore - a.totalScore);

    // The close, high-rated, fresh worker should rank first
    expect(scored[0].workerId).toBe('w1');
    // The far, low-rated, tired worker should rank last
    expect(scored[2].workerId).toBe('w2');
  });
});
