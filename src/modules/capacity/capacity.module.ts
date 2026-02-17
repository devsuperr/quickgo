import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CapacityService } from './capacity.service';
import { CapacitySetupService } from './capacity-setup.service';
import { CapacityController } from './capacity.controller';
import { Worker } from '../workers/worker.entity';
import { ServiceArea } from '../service-areas/service-area.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Worker, ServiceArea])],
  controllers: [CapacityController],
  providers: [CapacityService, CapacitySetupService],
  exports: [CapacityService, CapacitySetupService],
})
export class CapacityModule {}
