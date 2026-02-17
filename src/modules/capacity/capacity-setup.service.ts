import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { Worker } from '../workers/worker.entity';
import { ServiceArea } from '../service-areas/service-area.entity';
import { CapacityService } from './capacity.service';

/**
 * CapacitySetupService computes and initializes per-area, per-hour capacity
 * in Redis based on active workers' shift data.
 *
 * Capacity formula:
 *   For each area, count active workers whose shift covers each hour.
 *   hardCapacity(area, hour) = sum of (hardPerWorkerPerDay / worker's shift hours) for covering workers
 *   softCapacity(area, hour) = sum of (softPerWorkerPerDay / worker's shift hours) for covering workers
 *
 * This distributes a worker's daily capacity across their shift hours.
 */
@Injectable()
export class CapacitySetupService {
  private readonly logger = new Logger(CapacitySetupService.name);

  constructor(
    @InjectRepository(Worker) private readonly workerRepo: Repository<Worker>,
    @InjectRepository(ServiceArea) private readonly areaRepo: Repository<ServiceArea>,
    private readonly capacityService: CapacityService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Initialize capacity for a specific date across all areas.
   * Should be called daily (e.g., via cron) or on-demand via API.
   */
  async initializeCapacityForDate(date: string): Promise<{
    areasProcessed: number;
    slotsCreated: number;
  }> {
    const hardPerDay = this.config.get<number>('capacity.hardPerWorkerPerDay')!;
    const softPerDay = this.config.get<number>('capacity.softPerWorkerPerDay')!;
    const hourStart = this.config.get<number>('operatingHours.start')!;
    const hourEnd = this.config.get<number>('operatingHours.end')!;

    const areas = await this.areaRepo.find();
    const workers = await this.workerRepo.find({ where: { isActive: true } });

    let slotsCreated = 0;

    for (const area of areas) {
      // Find workers assigned to this area
      const areaWorkers = workers.filter((w) => w.homeAreaId === area.id);

      if (areaWorkers.length === 0) {
        this.logger.warn(`No active workers for area ${area.name} (${area.id})`);
        continue;
      }

      for (let hour = hourStart; hour < hourEnd; hour++) {
        let hardTotal = 0;
        let softTotal = 0;

        for (const worker of areaWorkers) {
          const shiftStart = this.parseTimeToHour(worker.shiftStartTime);
          const shiftEnd = this.parseTimeToHour(worker.shiftEndTime);

          // Does this worker's shift cover this hour?
          if (hour >= shiftStart && hour < shiftEnd) {
            const shiftHours = shiftEnd - shiftStart;

            // Distribute daily capacity evenly across shift hours
            hardTotal += hardPerDay / shiftHours;
            softTotal += softPerDay / shiftHours;
          }
        }

        // Round down hard, round to nearest for soft (conservative for hard, generous for soft)
        const hardSlots = Math.floor(hardTotal);
        const softSlots = Math.round(softTotal);

        await this.capacityService.setCapacity(area.id, date, hour, hardSlots, softSlots);
        slotsCreated++;

        this.logger.debug(
          `Capacity ${area.name} ${date} ${hour}:00 -> hard=${hardSlots}, soft=${softSlots}`,
        );
      }
    }

    this.logger.log(
      `Initialized capacity for ${date}: ${areas.length} areas, ${slotsCreated} slots`,
    );

    return { areasProcessed: areas.length, slotsCreated };
  }

  /** Parse "HH:MM" time string to decimal hour */
  private parseTimeToHour(time: string): number {
    const [h, m] = time.split(':').map(Number);
    return h + m / 60;
  }
}
