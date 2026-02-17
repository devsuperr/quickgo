import { Controller, Get, Query, BadRequestException } from '@nestjs/common';
import { AvailabilityService, SlotInfo } from './availability.service';

/**
 * GET /availability?areaId=...&date=YYYY-MM-DD
 *
 * Returns hourly slot availability for the given area and date.
 * Each slot indicates AVAILABLE, LIMITED, or FULL state.
 */
@Controller('availability')
export class AvailabilityController {
  constructor(private readonly availabilityService: AvailabilityService) {}

  @Get()
  async getAvailability(
    @Query('areaId') areaId: string,
    @Query('date') date: string,
  ): Promise<{ areaId: string; date: string; slots: SlotInfo[] }> {
    if (!areaId || !date) {
      throw new BadRequestException('areaId and date query parameters are required');
    }

    // Basic date format validation
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new BadRequestException('date must be in YYYY-MM-DD format');
    }

    const slots = await this.availabilityService.getAvailability(areaId, date);
    return { areaId, date, slots };
  }
}
