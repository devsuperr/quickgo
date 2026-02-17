import { Controller, Post, Body, HttpCode, Logger } from '@nestjs/common';
import { IsString, Matches } from 'class-validator';
import { CapacitySetupService } from './capacity-setup.service';

class InitCapacityDto {
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date!: string; // YYYY-MM-DD
}

/**
 * Admin API for capacity management.
 */
@Controller('admin/capacity')
export class CapacityController {
  private readonly logger = new Logger(CapacityController.name);

  constructor(private readonly setupService: CapacitySetupService) {}

  /**
   * POST /admin/capacity/initialize
   * Recalculates and sets capacity in Redis for the given date.
   */
  @Post('initialize')
  @HttpCode(200)
  async initializeCapacity(@Body() body: InitCapacityDto) {
    this.logger.log(`Initializing capacity for date=${body.date}`);
    const result = await this.setupService.initializeCapacityForDate(body.date);
    return {
      message: 'Capacity initialized',
      ...result,
    };
  }
}
