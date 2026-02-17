-- reserve-capacity.lua
-- Atomically reserves one unit of capacity (hard first, then soft).
--
-- KEYS[1] = capacity:{areaId}:{date}:{hour}:hard
-- KEYS[2] = capacity:{areaId}:{date}:{hour}:soft
-- KEYS[3] = lock:capacity:{areaId}:{date}:{hour}
--
-- Returns:
--   "hard"  -> reserved from hard capacity
--   "soft"  -> reserved from soft capacity
--   "full"  -> no capacity remaining
--   "locked" -> another reservation in progress (retry)

-- Acquire a short-lived lock (100ms TTL) to serialize reservations for this slot
local lockKey = KEYS[3]
local lockAcquired = redis.call('SET', lockKey, '1', 'NX', 'PX', 100)

if not lockAcquired then
  return "locked"
end

-- Try hard capacity first
local hardRemaining = tonumber(redis.call('GET', KEYS[1]) or "0")
if hardRemaining > 0 then
  redis.call('DECR', KEYS[1])
  redis.call('DEL', lockKey)
  return "hard"
end

-- Fall back to soft capacity
local softRemaining = tonumber(redis.call('GET', KEYS[2]) or "0")
if softRemaining > 0 then
  redis.call('DECR', KEYS[2])
  redis.call('DEL', lockKey)
  return "soft"
end

-- No capacity
redis.call('DEL', lockKey)
return "full"
