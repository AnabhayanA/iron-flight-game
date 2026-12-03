export const FLIGHT_ALTITUDE = 8;
export const LANDING_RADIUS = 8;
export const FLIGHT_LIMIT_MS = 300_000;

export function flightScore(elapsedMs) {
  return Math.max(100, 1000 - Math.floor(elapsedMs / 100));
}

export function createFlightCheck(origin, runId) {
  let elapsed = 0;
  let climbed = false;
  let result = null;

  return {
    update(dt, physics) {
      if (result) return result;
      elapsed += dt * 1000;
      const position = physics.current;
      const altitude = position.y - origin.y;
      if (physics.flying && altitude >= FLIGHT_ALTITUDE) climbed = true;
      const landed = climbed && physics.grounded && !physics.flying
        && Math.abs(altitude) < 1 && Math.hypot(position.x - origin.x, position.z - origin.z) <= LANDING_RADIUS;
      const elapsedMs = Math.round(elapsed);
      if (elapsedMs >= FLIGHT_LIMIT_MS || (landed && elapsedMs >= 3000)) {
        const completed = elapsedMs < FLIGHT_LIMIT_MS;
        result = { runId, elapsedMs, score: completed ? flightScore(elapsedMs) : 0, completed };
      }
      return result;
    },
    get objective() {
      return climbed ? "Press F to land inside the blue ring" : "Press F to take off, then hold Space to reach 8 m";
    }
  };
}
