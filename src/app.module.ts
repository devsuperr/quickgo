import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ScheduleModule } from '@nestjs/schedule';
import { ServeStaticModule } from '@nestjs/serve-static';
import { join } from 'path';
import configuration from './config/configuration';
import { RedisModule } from './redis/redis.module';
import { WorkersModule } from './modules/workers/workers.module';
import { ServiceAreasModule } from './modules/service-areas/service-areas.module';
import { BookingsModule } from './modules/bookings/bookings.module';
import { CapacityModule } from './modules/capacity/capacity.module';
import { AvailabilityModule } from './modules/availability/availability.module';
import { AssignmentModule } from './modules/assignment/assignment.module';

@Module({
  imports: [
    ServeStaticModule.forRoot({
      rootPath: join(__dirname, '..', 'public'),
    }),
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.get<string>('database.host'),
        port: config.get<number>('database.port'),
        username: config.get<string>('database.username'),
        password: config.get<string>('database.password'),
        database: config.get<string>('database.name'),
        autoLoadEntities: true,
        // Migrations are run via CLI, not synchronize
        synchronize: false,
      }),
    }),
    ScheduleModule.forRoot(),
    RedisModule,
    WorkersModule,
    ServiceAreasModule,
    BookingsModule,
    CapacityModule,
    AvailabilityModule,
    AssignmentModule,
  ],
})
export class AppModule {}
