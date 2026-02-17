import { Controller, Get, Post, Param, Body, Query } from '@nestjs/common';
import { WorkersService } from './workers.service';

@Controller('workers')
export class WorkersController {
  constructor(private readonly workersService: WorkersService) {}

  @Get()
  async findAll(@Query('areaId') areaId?: string) {
    if (areaId) {
      return this.workersService.findByArea(areaId);
    }
    return this.workersService.findAll();
  }

  /**
   * POST /workers/:id/location
   * Update a worker's current GPS location.
   */
  @Post(':id/location')
  async updateLocation(
    @Param('id') id: string,
    @Body() body: { lat: number; lng: number },
  ) {
    return this.workersService.updateLocation(id, body.lat, body.lng);
  }
}
