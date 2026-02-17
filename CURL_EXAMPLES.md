# QuickGo Marketplace — Example API Requests

Base URL: `http://localhost:3000`

## 1. List Service Areas

```bash
curl http://localhost:3000/service-areas
```

## 2. List Workers

```bash
# All workers
curl http://localhost:3000/workers

# Workers in a specific area
curl "http://localhost:3000/workers?areaId=a0000000-0000-4000-a000-000000000001"
```

## 3. Initialize Capacity for a Date

```bash
curl -X POST http://localhost:3000/admin/capacity/initialize \
  -H "Content-Type: application/json" \
  -d '{"date": "2024-03-20"}'
```

## 4. Check Availability

```bash
curl "http://localhost:3000/availability?areaId=a0000000-0000-4000-a000-000000000001&date=2024-03-20"
```

Response shows hourly slots with AVAILABLE / LIMITED / FULL states.

## 5. Create a Booking

```bash
curl -X POST http://localhost:3000/bookings \
  -H "Content-Type: application/json" \
  -d '{
    "customerId": "cust-123",
    "areaId": "a0000000-0000-4000-a000-000000000001",
    "serviceType": "cleaning",
    "date": "2024-03-20",
    "startTime": "10:00",
    "durationMinutes": 60,
    "lat": 40.7130,
    "lng": -74.0060,
    "idempotencyKey": "idem-abc-001"
  }'
```

## 6. Get Booking Details

```bash
curl http://localhost:3000/bookings/<BOOKING_ID>
```

## 7. Cancel a Booking

```bash
curl -X POST http://localhost:3000/bookings/<BOOKING_ID>/cancel
```

## 8. Extend a Booking

```bash
curl -X POST http://localhost:3000/bookings/<BOOKING_ID>/extend \
  -H "Content-Type: application/json" \
  -d '{"extensionMinutes": 30}'
```

## 9. Complete a Booking (OTP Verification)

```bash
curl -X POST http://localhost:3000/bookings/<BOOKING_ID>/complete \
  -H "Content-Type: application/json" \
  -d '{"otp": "123456"}'
```

Note: Use the OTP returned in the booking creation response.

## 10. Update Worker Location

```bash
curl -X POST http://localhost:3000/workers/b0000000-0000-4000-b000-000000000001/location \
  -H "Content-Type: application/json" \
  -d '{"lat": 40.7140, "lng": -74.0055}'
```

## Full Flow Example

```bash
# 1. Initialize capacity
curl -X POST http://localhost:3000/admin/capacity/initialize \
  -H "Content-Type: application/json" \
  -d '{"date": "2024-03-20"}'

# 2. Check availability
curl "http://localhost:3000/availability?areaId=a0000000-0000-4000-a000-000000000001&date=2024-03-20"

# 3. Book a slot
BOOKING=$(curl -s -X POST http://localhost:3000/bookings \
  -H "Content-Type: application/json" \
  -d '{
    "customerId": "cust-456",
    "areaId": "a0000000-0000-4000-a000-000000000001",
    "date": "2024-03-20",
    "startTime": "14:00",
    "durationMinutes": 90,
    "lat": 40.7135,
    "lng": -74.0058
  }')

echo $BOOKING

# 4. Check availability again (should show reduced capacity at 14:00)
curl "http://localhost:3000/availability?areaId=a0000000-0000-4000-a000-000000000001&date=2024-03-20"
```
