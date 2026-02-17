import { Worker } from '../workers/worker.entity';
import { Booking } from '../bookings/booking.entity';

/**
 * Assignment scoring function.
 *
 * Computes a score for how well a worker fits a booking.
 * Higher score = better fit.
 *
 * Components:
 *   proximity  — inverse of estimated travel time (closer = higher)
 *   idleGap    — how much idle time the worker has (more idle = better, less fatigued)
 *   rating     — worker's quality rating
 *   fatigue    — penalty based on hours already worked today
 */

export interface ScoringWeights {
  proximity: number;
  idleGap: number;
  rating: number;
  fatigue: number;
}

export interface WorkerContext {
  worker: Worker;
  /** Worker's current lat/lng (from last known location or home area) */
  currentLat: number;
  currentLng: number;
  /** Total minutes already assigned to this worker today */
  minutesWorkedToday: number;
  /** Minutes since the worker's last job ended (idle gap) */
  idleMinutes: number;
}

export interface ScoreBreakdown {
  workerId: string;
  workerName: string;
  totalScore: number;
  proximityScore: number;
  idleGapScore: number;
  ratingScore: number;
  fatigueScore: number;
  estimatedTravelMinutes: number;
}

/**
 * Estimate travel time in minutes using straight-line (Haversine) distance.
 *
 * TODO: Replace with Google Maps / Mapbox Distance Matrix API for production accuracy.
 * Integration point: call `distanceMatrixService.getTravelTime(fromLat, fromLng, toLat, toLng)`
 * and return the driving duration in minutes. The Haversine estimate below is a placeholder.
 */
export function estimateTravelMinutes(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
  avgSpeedKmMin: number,
): number {
  const distanceKm = haversineDistanceKm(fromLat, fromLng, toLat, toLng);
  // Apply a 1.4x road-factor to account for non-straight routes
  const roadDistance = distanceKm * 1.4;
  return Math.ceil(roadDistance / avgSpeedKmMin);
}

/**
 * Haversine formula for great-circle distance between two GPS points.
 */
export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6371; // Earth radius in km
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Score a single worker for a booking.
 *
 * Each component is normalized to [0, 1]:
 *   proximity:  1 / (1 + travelMinutes/30)        → closer = higher
 *   idleGap:    min(idleMinutes, 120) / 120        → more idle = higher
 *   rating:     workerRating / 5                    → higher rating = higher
 *   fatigue:    1 - (minutesWorked / maxMinutes)    → less worked = higher
 *
 * Final score = w1*proximity + w2*idleGap + w3*rating - w4*fatigue_penalty
 * where fatigue_penalty = minutesWorked / maxMinutes (so we subtract it)
 */
export function scoreWorker(
  ctx: WorkerContext,
  booking: Booking,
  weights: ScoringWeights,
): ScoreBreakdown {
  const travelMin = estimateTravelMinutes(
    ctx.currentLat,
    ctx.currentLng,
    Number(booking.lat),
    Number(booking.lng),
    Number(ctx.worker.avgSpeedKmMin),
  );

  // Normalized components [0, 1]
  const proximityScore = 1 / (1 + travelMin / 30);
  const idleGapScore = Math.min(ctx.idleMinutes, 120) / 120;
  const ratingScore = Number(ctx.worker.rating) / 5;

  const maxMinutesToday = Number(ctx.worker.maxHoursPerDay) * 60;
  const fatigueScore = maxMinutesToday > 0 ? ctx.minutesWorkedToday / maxMinutesToday : 1;

  const totalScore =
    weights.proximity * proximityScore +
    weights.idleGap * idleGapScore +
    weights.rating * ratingScore -
    weights.fatigue * fatigueScore;

  return {
    workerId: ctx.worker.id,
    workerName: ctx.worker.name,
    totalScore,
    proximityScore,
    idleGapScore,
    ratingScore,
    fatigueScore,
    estimatedTravelMinutes: travelMin,
  };
}
