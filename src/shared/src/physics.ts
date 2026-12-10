// ---
// Shared physics calculations for both client and server
// ---

export interface PhysicsObject {
  x: number;
  y: number;
  speed: number;
  angle: number; // Always in degrees (0-360)
  last_position_update_ms: number;
}

export interface WorldBounds {
  width: number;
  height: number;
}

/**
 * Calculate new position for an object based on elapsed time
 * Used for both optimistic updates (client) and authoritative updates (server)
 * 
 * @param timeMultiplier - Multiplier for time acceleration (default 1 for normal speed)
 */
export function updateObjectPosition(
  obj: PhysicsObject,
  currentTime: number,
  worldBounds: WorldBounds,
  factor: number = 50,
  timeMultiplier: number = 1
): { x: number; y: number } {
  const elapsedMs = (currentTime - obj.last_position_update_ms) * timeMultiplier;
  
  // Calculate new position based on speed and angle
  // Speed is in units per minute, angle is in degrees
  const angleRadians = obj.angle * Math.PI / 180; // Convert degrees to radians for math functions
  const speedX = obj.speed * Math.cos(angleRadians);
  const speedY = obj.speed * Math.sin(angleRadians);
  
  // Convert from units/minute to units/ms: divide by 60 (seconds/minute) * 1000 (ms/second) = 60000
  // Add a factor to adjust speed for testing (try 10-100 for reasonable speeds)
  let newX = obj.x + ((speedX * elapsedMs / 60000) * factor);
  let newY = obj.y + ((speedY * elapsedMs / 60000) * factor);

  // Toroidal world wrapping
  newX = ((newX % worldBounds.width) + worldBounds.width) % worldBounds.width;
  newY = ((newY % worldBounds.height) + worldBounds.height) % worldBounds.height;
  
  return { x: newX, y: newY };
}

/**
 * Calculate new position for an object using client-side time correction
 * Accounts for clock drift and network latency
 * 
 * @param timeMultiplier - Multiplier for time acceleration (default 1 for normal speed)
 */
export function updateObjectPositionWithTimeCorrection(
  obj: PhysicsObject,
  clientCurrentTime: number,
  responseReceivedAt: number,
  roundTripTime: number,
  worldBounds: WorldBounds,
  factor: number = 50,
  timeMultiplier: number = 1
): { x: number; y: number } {
  // Calculate time elapsed using your specification:
  // "client time" - "time when response was received" + "estimation of roundtrip time"
  // where estimation of roundtrip time is half the total roundtrip time
  const networkDelayEstimate = roundTripTime / 2;
  const timeSinceResponse = clientCurrentTime - responseReceivedAt;
  const correctedElapsedMs = (timeSinceResponse + networkDelayEstimate) * timeMultiplier;
  
  // Calculate new position based on speed and angle
  // Speed is in units per minute, angle is in degrees
  const angleRadians = obj.angle * Math.PI / 180; // Convert degrees to radians for math functions
  const speedX = obj.speed * Math.cos(angleRadians);
  const speedY = obj.speed * Math.sin(angleRadians);
  
  // Convert from units/minute to units/ms: divide by 60 (seconds/minute) * 1000 (ms/second) = 60000
  // Add a factor to adjust speed for testing (try 10-100 for reasonable speeds)
  let newX = obj.x + ((speedX * correctedElapsedMs / 60000) * factor);
  let newY = obj.y + ((speedY * correctedElapsedMs / 60000) * factor);

  // Toroidal world wrapping
  newX = ((newX % worldBounds.width) + worldBounds.width) % worldBounds.width;
  newY = ((newY % worldBounds.height) + worldBounds.height) % worldBounds.height;
  
  return { x: newX, y: newY };
}

/**
 * Update multiple objects' positions
 * 
 * @param timeMultiplier - Multiplier for time acceleration (default 1 for normal speed)
 */
export function updateAllObjectPositions<T extends PhysicsObject>(
  objects: T[],
  currentTime: number,
  worldBounds: WorldBounds,
  factor?: number,
  timeMultiplier?: number
): T[] {
  return objects.map(obj => {
    const newPosition = updateObjectPosition(obj, currentTime, worldBounds, factor, timeMultiplier);
    return {
      ...obj,
      x: newPosition.x,
      y: newPosition.y,
      last_position_update_ms: currentTime
    };
  });
}

/**
 * Update multiple objects' positions with client-side time correction
 * 
 * @param timeMultiplier - Multiplier for time acceleration (default 1 for normal speed)
 */
export function updateAllObjectPositionsWithTimeCorrection<T extends PhysicsObject>(
  objects: T[],
  clientCurrentTime: number,
  responseReceivedAt: number,
  roundTripTime: number,
  worldBounds: WorldBounds,
  factor?: number,
  timeMultiplier?: number
): T[] {
  // Calculate corrected time for timestamp updates
  const networkDelayEstimate = roundTripTime / 2;
  const timeSinceResponse = clientCurrentTime - responseReceivedAt;
  const correctedTimestamp = responseReceivedAt + timeSinceResponse + networkDelayEstimate;
  
  return objects.map(obj => {
    const newPosition = updateObjectPositionWithTimeCorrection(
      obj, 
      clientCurrentTime, 
      responseReceivedAt, 
      roundTripTime, 
      worldBounds, 
      factor,
      timeMultiplier
    );
    return {
      ...obj,
      x: newPosition.x,
      y: newPosition.y,
      last_position_update_ms: correctedTimestamp
    };
  });
}

/**
 * Calculate distance between two points (considering toroidal world)
 */
export function calculateToroidalDistance(
  pos1: { x: number; y: number },
  pos2: { x: number; y: number },
  worldBounds: WorldBounds
): number {
  const dx = Math.min(
    Math.abs(pos1.x - pos2.x),
    worldBounds.width - Math.abs(pos1.x - pos2.x)
  );
  const dy = Math.min(
    Math.abs(pos1.y - pos2.y),
    worldBounds.height - Math.abs(pos1.y - pos2.y)
  );
  
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Check if two objects are within collision distance
 */
export function isColliding(
  obj1: PhysicsObject & { radius?: number },
  obj2: PhysicsObject & { radius?: number },
  worldBounds: WorldBounds
): boolean {
  const distance = calculateToroidalDistance(obj1, obj2, worldBounds);
  const combinedRadius = (obj1.radius || 10) + (obj2.radius || 10);
  return distance <= combinedRadius;
}

/**
 * Normalize a position to ensure it falls within valid world bounds
 * Uses modulo arithmetic to handle negative values and out-of-range positions
 * 
 * @param x The x coordinate to normalize
 * @param y The y coordinate to normalize
 * @param worldBounds The world boundaries to normalize within
 * @returns Normalized position within [0, worldBounds.width) and [0, worldBounds.height)
 */
export function normalizePosition(
  x: number,
  y: number,
  worldBounds: WorldBounds,
): { x: number; y: number } {
  // Use modulo and handle negatives to wrap positions into valid range
  const normalizedX = ((x % worldBounds.width) + worldBounds.width) % worldBounds.width;
  const normalizedY = ((y % worldBounds.height) + worldBounds.height) % worldBounds.height;
  return { x: normalizedX, y: normalizedY };
}

/**
 * Heading in degrees (0° = +x, 90° = +y, as used by ships) along the shortest path from `from` to
 * `to` in the wrapping world: a target just across an edge is approached across that edge.
 */
export function toroidalHeadingDegrees(
  from: { x: number; y: number },
  to: { x: number; y: number },
  worldBounds: WorldBounds
): number {
  const shortest = (delta: number, size: number) =>
    delta > size / 2 ? delta - size : delta < -size / 2 ? delta + size : delta;
  const dx = shortest(to.x - from.x, worldBounds.width);
  const dy = shortest(to.y - from.y, worldBounds.height);
  return ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
}
