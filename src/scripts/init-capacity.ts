import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { CapacitySetupService } from '../modules/capacity/capacity-setup.service';

/**
 * CLI script to initialize capacity in Redis for a given date.
 *
 * Usage:
 *   npm run capacity:init              # Initializes for today
 *   ts-node src/scripts/init-capacity.ts 2024-03-15   # Specific date
 */
async function main() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const setupService = app.get(CapacitySetupService);

  const date = process.argv[2] || new Date().toISOString().split('T')[0];

  console.log(`Initializing capacity for date: ${date}`);
  const result = await setupService.initializeCapacityForDate(date);
  console.log(`Done: ${result.areasProcessed} areas, ${result.slotsCreated} slots`);

  await app.close();
}

main().catch((err) => {
  console.error('Failed:', err);
  process.exit(1);
});
