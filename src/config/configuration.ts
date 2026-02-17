export default () => ({
  port: parseInt(process.env.PORT || '3000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',

  database: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    username: process.env.DB_USERNAME || 'quickgo',
    password: process.env.DB_PASSWORD || 'quickgo_pass',
    name: process.env.DB_NAME || 'quickgo',
  },

  redis: {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379', 10),
  },

  // Capacity knobs
  capacity: {
    hardPerWorkerPerDay: parseInt(process.env.HARD_SERVICES_PER_WORKER_PER_DAY || '7', 10),
    softPerWorkerPerDay: parseInt(process.env.SOFT_SERVICES_PER_WORKER_PER_DAY || '2', 10),
    arrivalWindowMinutes: parseInt(process.env.ARRIVAL_WINDOW_MINUTES || '15', 10),
    bufferMinutesDefault: parseInt(process.env.BUFFER_MINUTES_DEFAULT || '15', 10),
    assignmentWindowMinutes: parseInt(process.env.ASSIGNMENT_WINDOW_MINUTES || '60', 10),
  },

  // Assignment scoring weights
  scoring: {
    weightProximity: parseFloat(process.env.WEIGHT_PROXIMITY || '0.35'),
    weightIdleGap: parseFloat(process.env.WEIGHT_IDLE_GAP || '0.25'),
    weightRating: parseFloat(process.env.WEIGHT_RATING || '0.25'),
    weightFatigue: parseFloat(process.env.WEIGHT_FATIGUE || '0.15'),
  },

  // Operating hours
  operatingHours: {
    start: parseInt(process.env.OPERATING_HOUR_START || '8', 10),
    end: parseInt(process.env.OPERATING_HOUR_END || '18', 10),
  },
});
