import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Worker } from './worker.entity';
import { WorkerLocationUpdate } from './worker-location.entity';

@Injectable()
export class WorkersService {
  constructor(
    @InjectRepository(Worker) private readonly workerRepo: Repository<Worker>,
    @InjectRepository(WorkerLocationUpdate)
    private readonly locationRepo: Repository<WorkerLocationUpdate>,
  ) {}

  async findAll(): Promise<Worker[]> {
    return this.workerRepo.find({ relations: ['homeArea'] });
  }

  async findByArea(areaId: string): Promise<Worker[]> {
    return this.workerRepo.find({
      where: { homeAreaId: areaId, isActive: true },
    });
  }

  async updateLocation(workerId: string, lat: number, lng: number): Promise<WorkerLocationUpdate> {
    return this.locationRepo.save({ workerId, lat, lng });
  }
}
