import * as THREE from "three";

export const PHYSICS = Object.freeze({
  step: 1 / 60, maxFrame: 0.1,
  gravity: 19, mass: 95, halfHeight: 0.925, radius: 0.39,
  walk: 1.55, run: 4.15, precision: 5, cruise: 14, boost: 29, upgradeBoost: 5,
  climb: 10, descend: 12, dive: 19, jump: 8, terminal: 35,
  groundAcceleration: 15, flightAcceleration: 12, boostAcceleration: 19,
  groundBrake: 23, airBrake: 17, drag: 0.16, turnRate: 14
});

export function turnToward(suit, heading, rate, dt) {
  const delta = Math.atan2(Math.sin(heading - suit.rotation.y), Math.cos(heading - suit.rotation.y));
  suit.rotation.y += delta * (1 - Math.exp(-rate * dt));
  return delta;
}

// Drivers supply their collision-resolved motion in world space.
export function updateSuitAttitude(dt, suit, alignment, physics, heading, bankOverride, forward) {
  const speed = Math.hypot(physics.velocity.x, physics.velocity.z);
  if (heading !== undefined) {
    turnToward(suit, heading, physics.flying ? 4.2 : PHYSICS.turnRate, dt);
  }
  const { x, z } = physics.flightMotion;
  const sin = Math.sin(suit.rotation.y), cos = Math.cos(suit.rotation.y);
  const thrust = (x * sin + z * cos) * forward;
  const lateral = x * cos - z * sin;
  const active = physics.flying && !physics.landing;
  const clamp = THREE.MathUtils.clamp;
  const lean = active ? clamp(0.22 * THREE.MathUtils.smoothstep(speed, 2, PHYSICS.boost)
    + thrust * 0.012, -0.16, 0.31) : 0;
  const bank = bankOverride ?? (active ? clamp(-lateral * 0.017, -0.27, 0.27) : 0);
  const blend = 1 - Math.exp(-5.5 * dt);
  alignment.rotation.x = THREE.MathUtils.lerp(alignment.rotation.x, lean * forward, blend);
  alignment.rotation.z = THREE.MathUtils.lerp(alignment.rotation.z, bank, blend);
  return speed;
}

// The collision callback can inspect the proposed position before it is committed.
export function moveAlong(position, axis, displacement, min, max, blocked) {
  const previous = position[axis];
  position[axis] = THREE.MathUtils.clamp(previous + displacement, min, max);
  if (!blocked?.(position)) return true;
  position[axis] = previous;
  return false;
}

export function movementAxis(keys, positive, alternatePositive, negative, alternateNegative) {
  return Number(keys.has(positive) || keys.has(alternatePositive))
    - Number(keys.has(negative) || keys.has(alternateNegative));
}

export function steeringDelta(result, target, velocity, response, limit = Infinity) {
  return result.copy(target).sub(velocity).multiplyScalar(response).clampLength(0, limit);
}
