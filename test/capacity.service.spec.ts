/**
 * Unit tests for CapacityService.
 *
 * Tests the core capacity reservation and release logic
 * using a mocked Redis service.
 */
import { CapacityService } from '../src/modules/capacity/capacity.service';
import { RedisService } from '../src/redis/redis.service';

describe('CapacityService', () => {
  let capacityService: CapacityService;
  let mockRedis: jest.Mocked<RedisService>;
  let mockClient: Record<string, jest.Mock>;

  beforeEach(() => {
    mockClient = {
      get: jest.fn(),
      set: jest.fn(),
      pipeline: jest.fn().mockReturnValue({
        set: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([]),
      }),
    };

    mockRedis = {
      getClient: jest.fn().mockReturnValue(mockClient),
      evalScript: jest.fn(),
      loadScript: jest.fn(),
    } as unknown as jest.Mocked<RedisService>;

    capacityService = new CapacityService(mockRedis);
  });

  describe('reserveCapacity', () => {
    const areaId = 'area-1';
    const date = '2024-03-20';
    const hour = 10;

    it('should return "hard" when hard capacity is available', async () => {
      mockRedis.evalScript.mockResolvedValue('hard');

      const result = await capacityService.reserveCapacity(areaId, date, hour);
      expect(result).toBe('hard');
      expect(mockRedis.evalScript).toHaveBeenCalledWith(
        'reserve-capacity',
        [
          `capacity:${areaId}:${date}:${hour}:hard`,
          `capacity:${areaId}:${date}:${hour}:soft`,
          `lock:capacity:${areaId}:${date}:${hour}`,
        ],
        [],
      );
    });

    it('should return "soft" when only soft capacity remains', async () => {
      mockRedis.evalScript.mockResolvedValue('soft');

      const result = await capacityService.reserveCapacity(areaId, date, hour);
      expect(result).toBe('soft');
    });

    it('should return "full" when no capacity remains', async () => {
      mockRedis.evalScript.mockResolvedValue('full');

      const result = await capacityService.reserveCapacity(areaId, date, hour);
      expect(result).toBe('full');
    });

    it('should retry on lock contention and succeed', async () => {
      mockRedis.evalScript
        .mockResolvedValueOnce('locked') // First attempt: locked
        .mockResolvedValueOnce('hard');  // Second attempt: success

      const result = await capacityService.reserveCapacity(areaId, date, hour);
      expect(result).toBe('hard');
      expect(mockRedis.evalScript).toHaveBeenCalledTimes(2);
    });

    it('should return "full" after max lock retries exhausted', async () => {
      mockRedis.evalScript
        .mockResolvedValue('locked'); // Always locked

      const result = await capacityService.reserveCapacity(areaId, date, hour);
      expect(result).toBe('full');
      expect(mockRedis.evalScript).toHaveBeenCalledTimes(3); // maxRetries = 3
    });
  });

  describe('releaseCapacity', () => {
    it('should release hard capacity', async () => {
      mockRedis.evalScript.mockResolvedValue('released');

      await capacityService.releaseCapacity('area-1', '2024-03-20', 10, 'hard');

      expect(mockRedis.evalScript).toHaveBeenCalledWith(
        'release-capacity',
        expect.arrayContaining([expect.stringContaining('hard')]),
        ['hard'],
      );
    });

    it('should release soft capacity', async () => {
      mockRedis.evalScript.mockResolvedValue('released');

      await capacityService.releaseCapacity('area-1', '2024-03-20', 10, 'soft');

      expect(mockRedis.evalScript).toHaveBeenCalledWith(
        'release-capacity',
        expect.any(Array),
        ['soft'],
      );
    });
  });

  describe('getCapacity', () => {
    it('should return current hard and soft remaining counts', async () => {
      mockClient.get
        .mockResolvedValueOnce('5')  // hard
        .mockResolvedValueOnce('2'); // soft

      const result = await capacityService.getCapacity('area-1', '2024-03-20', 10);

      expect(result).toEqual({ hardRemaining: 5, softRemaining: 2 });
    });

    it('should return 0 for missing keys', async () => {
      mockClient.get
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null);

      const result = await capacityService.getCapacity('area-1', '2024-03-20', 10);

      expect(result).toEqual({ hardRemaining: 0, softRemaining: 0 });
    });
  });

  describe('setCapacity', () => {
    it('should set hard and soft capacity with TTL', async () => {
      const mockPipeline = {
        set: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([]),
      };
      mockClient.pipeline.mockReturnValue(mockPipeline);

      await capacityService.setCapacity('area-1', '2024-03-20', 10, 5, 2);

      expect(mockPipeline.set).toHaveBeenCalledTimes(2);
      expect(mockPipeline.set).toHaveBeenCalledWith(
        'capacity:area-1:2024-03-20:10:hard',
        '5',
        'EX',
        172800,
      );
      expect(mockPipeline.set).toHaveBeenCalledWith(
        'capacity:area-1:2024-03-20:10:soft',
        '2',
        'EX',
        172800,
      );
    });
  });
});
