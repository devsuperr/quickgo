# QuickGo Marketplace

Capacity-based scheduling marketplace with late assignment.

## Local Setup

```bash
# Start postgres + redis
pg_ctlcluster 16 main start
redis-server --daemonize yes

# Setup DB
sudo -u postgres psql -c "CREATE USER quickgo WITH PASSWORD 'quickgo_pass' CREATEDB;"
sudo -u postgres psql -c "CREATE DATABASE quickgo OWNER quickgo;"

# Build, migrate, seed, start
npm install && npm run build
npm run migration:run
npm run seed
node dist/main.js

# Initialize capacity and test
curl -X POST http://localhost:3000/admin/capacity/initialize \
  -H "Content-Type: application/json" -d '{"date": "2026-02-17"}'
```
