import { DataSource } from 'typeorm';

/**
 * TypeORM CLI datasource for running migrations.
 * Usage: typeorm migration:run -d dist/database/datasource.js
 */
export default new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  username: process.env.DB_USERNAME || 'quickgo',
  password: process.env.DB_PASSWORD || 'quickgo_pass',
  database: process.env.DB_NAME || 'quickgo',
  migrations: ['dist/database/migrations/*.js'],
  entities: ['dist/**/*.entity.js'],
});
