import { Controller, Get } from '@nestjs/common';
import { ServiceAreasService } from './service-areas.service';

@Controller('service-areas')
export class ServiceAreasController {
  constructor(private readonly areasService: ServiceAreasService) {}

  @Get()
  async findAll() {
    return this.areasService.findAll();
  }
}
