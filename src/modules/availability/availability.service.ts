import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CapacityService } from '../capacity/capacity.service';

export enum SlotState {
  AVAILABLE = 'AVAILABLE', // Hard capacity remaining
  LIMITED = 'LIMITED',     // Only soft capacity remaining
  FULL = 'FULL',           // No capacity at all
}

export interface SlotInfo {
  hour: number;
  timeLabel: string;         // e.g. "10:00"
  state: SlotState;
  arrivalWindowMinutes: number;
  // Admin-only fields (could be gated by role in production)
  remainingHard: number;
  remainingSoft: number;
}

@Injectable()
export class AvailabilityService {
  constructor(
    private readonly capacityService: CapacityService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Get availability for all operating-hour slots for a given area and date.
   */
  async getAvailability(areaId: string, date: string): Promise<SlotInfo[]> {
    const hourStart = this.config.get<number>('operatingHours.start')!;
    const hourEnd = this.config.get<number>('operatingHours.end')!;
    const arrivalWindow = this.config.get<number>('capacity.arrivalWindowMinutes')!;

    const slots: SlotInfo[] = [];

    // Fetch all slots in parallel for performance
    const capacityPromises = [];
    for (let hour = hourStart; hour < hourEnd; hour++) {
      capacityPromises.push(this.capacityService.getCapacity(areaId, date, hour));
    }
    const capacities = await Promise.all(capacityPromises);

    for (let i = 0; i < capacities.length; i++) {
      const hour = hourStart + i;
      const { hardRemaining, softRemaining } = capacities[i];

      let state: SlotState;
      if (hardRemaining > 0) {
        state = SlotState.AVAILABLE;
      } else if (softRemaining > 0) {
        state = SlotState.LIMITED;
      } else {
        state = SlotState.FULL;
      }

      slots.push({
        hour,
        timeLabel: `${hour.toString().padStart(2, '0')}:00`,
        state,
        arrivalWindowMinutes: arrivalWindow,
        remainingHard: hardRemaining,
        remainingSoft: softRemaining,
      });
    }

    return slots;
  }
}
