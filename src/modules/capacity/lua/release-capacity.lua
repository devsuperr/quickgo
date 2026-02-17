-- release-capacity.lua
-- Releases one unit of capacity back (used on cancellation).
--
-- KEYS[1] = capacity:{areaId}:{date}:{hour}:hard  OR  :soft
-- ARGV[1] = "hard" or "soft" (which type to release back to)
-- KEYS[2] = capacity:{areaId}:{date}:{hour}:hard  (hard key, for reference)
-- KEYS[3] = capacity:{areaId}:{date}:{hour}:soft  (soft key, for reference)
--
-- We increment the appropriate counter back.

local capacityType = ARGV[1]

if capacityType == "hard" then
  redis.call('INCR', KEYS[2])
elseif capacityType == "soft" then
  redis.call('INCR', KEYS[3])
end

return "released"
