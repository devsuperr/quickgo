import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ServiceArea } from './service-area.entity';

@Injectable()
export class ServiceAreasService {
  constructor(
    @InjectRepository(ServiceArea) private readonly areaRepo: Repository<ServiceArea>,
  ) {}

  async findAll(): Promise<ServiceArea[]> {
    return this.areaRepo.find();
  }

  async findById(id: string): Promise<ServiceArea | null> {
    return this.areaRepo.findOne({ where: { id } });
  }
}
