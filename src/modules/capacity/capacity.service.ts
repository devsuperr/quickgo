import { Injectable, Logger } from '@nestjs/common';
import { RedisService } from '../../redis/redis.service';

/**
 * CapacityService handles atomic capacity reservation and release via Redis.
 *
 * Redis key scheme:
 *   capacity:{areaId}:{date}:{hour}:hard  -> remaining hard slots
 *   capacity:{areaId}:{date}:{hour}:soft  -> remaining soft slots
 *   lock:capacity:{areaId}:{date}:{hour}  -> short-lived lock for serialization
 */
@Injectable()
export class CapacityService {
  private readonly logger = new Logger(CapacityService.name);

  constructor(private readonly redis: RedisService) {}

  /** Build Redis key for capacity */
  private capacityKey(areaId: string, date: string, hour: number, type: 'hard' | 'soft'): string {
    return `capacity:${areaId}:${date}:${hour}:${type}`;
  }

  private lockKey(areaId: string, date: string, hour: number): string {
    return `lock:capacity:${areaId}:${date}:${hour}`;
  }

  /**
   * Atomically reserve one capacity unit for the given area/date/hour.
   * Uses Lua script for atomicity. Retries up to 3 times on lock contention.
   *
   * @returns 'hard' | 'soft' | 'full'
   */
  async reserveCapacity(
    areaId: string,
    date: string,
    hour: number,
  ): Promise<'hard' | 'soft' | 'full'> {
    const hardKey = this.capacityKey(areaId, date, hour, 'hard');
    const softKey = this.capacityKey(areaId, date, hour, 'soft');
    const lock = this.lockKey(areaId, date, hour);

    const maxRetries = 3;
    for (let attempt = 0; attempt < maxRetries; attempt++) {
      const result = await this.redis.evalScript(
        'reserve-capacity',
        [hardKey, softKey, lock],
        [],
      );

      if (result === 'locked') {
        // Brief wait and retry
        await new Promise((r) => setTimeout(r, 50 * (attempt + 1)));
        continue;
      }

      this.logger.debug(`Reserve capacity ${areaId}/${date}/${hour}: ${result}`);
      return result as 'hard' | 'soft' | 'full';
    }

    // If all retries exhausted due to lock contention, treat as full to be safe
    this.logger.warn(`Capacity reservation lock contention for ${areaId}/${date}/${hour}`);
    return 'full';
  }

  /**
   * Release one capacity unit back (on cancellation).
   */
  async releaseCapacity(
    areaId: string,
    date: string,
    hour: number,
    type: 'hard' | 'soft',
  ): Promise<void> {
    const hardKey = this.capacityKey(areaId, date, hour, 'hard');
    const softKey = this.capacityKey(areaId, date, hour, 'soft');

    await this.redis.evalScript(
      'release-capacity',
      [hardKey, hardKey, softKey],
      [type],
    );

    this.logger.debug(`Released ${type} capacity for ${areaId}/${date}/${hour}`);
  }

  /**
   * Get current capacity remaining for a slot.
   */
  async getCapacity(
    areaId: string,
    date: string,
    hour: number,
  ): Promise<{ hardRemaining: number; softRemaining: number }> {
    const client = this.redis.getClient();
    const hardKey = this.capacityKey(areaId, date, hour, 'hard');
    const softKey = this.capacityKey(areaId, date, hour, 'soft');

    const [hard, soft] = await Promise.all([
      client.get(hardKey),
      client.get(softKey),
    ]);

    return {
      hardRemaining: parseInt(hard || '0', 10),
      softRemaining: parseInt(soft || '0', 10),
    };
  }

  /**
   * Set initial capacity for a slot. Called by CapacitySetupService.
   */
  async setCapacity(
    areaId: string,
    date: string,
    hour: number,
    hard: number,
    soft: number,
    ttlSeconds: number = 86400 * 2, // 2 days TTL
  ): Promise<void> {
    const client = this.redis.getClient();
    const hardKey = this.capacityKey(areaId, date, hour, 'hard');
    const softKey = this.capacityKey(areaId, date, hour, 'soft');

    const pipeline = client.pipeline();
    pipeline.set(hardKey, hard.toString(), 'EX', ttlSeconds);
    pipeline.set(softKey, soft.toString(), 'EX', ttlSeconds);
    await pipeline.exec();
  }
}
