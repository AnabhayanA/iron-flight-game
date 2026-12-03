import RAPIER from "rapier";
import * as THREE from "three";

export const PHYSICS = Object.freeze({
  step: 1 / 60, maxFrame: 0.1,
  gravity: 19, mass: 95, halfHeight: 0.925, radius: 0.39,
  walk: 3.0, run: 6.0, precision: 5, cruise: 14, boost: 29, upgradeBoost: 5,
  climb: 10, descend: 12, dive: 19, jump: 8, terminal: 35,
  groundAcceleration: 30, flightAcceleration: 12, boostAcceleration: 19,
  groundBrake: 36, airBrake: 17, drag: 0.16, turnRate: 11
});

const P = PHYSICS;
const down = { x: 0, y: -1, z: 0 };

export async function createPlayerPhysics(solids, boundary, ceiling = 90, detailed = false) {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -P.gravity, z: 0 });
  world.timestep = P.step;
  world.maxCcdSubsteps = 3;

  function box(x, y, z, w, h, d) {
    world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2)
      .setTranslation(x, y, z).setFriction(0));
  }

  box(0, -0.5, 0, boundary * 2 + 4, 1, boundary * 2 + 4);
  for (const building of solids) {
    const { minX, maxX, minZ, maxZ, height } = building;
    box((minX + maxX) / 2, height / 2, (minZ + maxZ) / 2, maxX - minX, height, maxZ - minZ);
  }
  for (const side of [-1, 1]) {
    box(side * (boundary + 0.5), (ceiling + 10) / 2, 0, 1, ceiling + 10, boundary * 2 + 2);
    box(0, (ceiling + 10) / 2, side * (boundary + 0.5), boundary * 2 + 2, ceiling + 10, 1);
  }
  box(0, ceiling + 1, 0, boundary * 2 + 2, 2, boundary * 2 + 2);

  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
    .setTranslation(0, P.halfHeight, 0)
    .lockRotations().setCcdEnabled(true).setCanSleep(false).setLinearDamping(P.drag));
  const collider = world.createCollider(RAPIER.ColliderDesc.capsule(P.halfHeight - P.radius, P.radius)
    .setMass(P.mass).setFriction(0), body);
  const chunkColliders = new Map();
  function setChunkSolids(key, entries) {
    for (const shape of chunkColliders.get(key) || []) world.removeCollider(shape, true);
    chunkColliders.delete(key);
    if (!entries.length) return;
    const shapes = [];
    for (const { points, base, height } of entries) {
      const vertices = new Float32Array(points.flatMap(([x, z]) => [x, base, z, x, base + height, z]));
      const hull = RAPIER.ColliderDesc.convexHull(vertices);
      if (hull) shapes.push(world.createCollider(hull.setFriction(0)));
    }
    chunkColliders.set(key, shapes);
  }

  function trace(origin, direction, distance) {
    const hit = world.castRay(new RAPIER.Ray(origin, direction), distance, true, undefined, undefined, collider, body);
    return hit ? Math.max(0.07, hit.timeOfImpact - 0.23) : distance;
  }

  const current = new THREE.Vector3();
  const previous = new THREE.Vector3();
  const velocity = new THREE.Vector3();
  const desired = new THREE.Vector3();
  const flatVelocity = new THREE.Vector3();
  const command = new THREE.Vector3();
  const acceleration = new THREE.Vector3();
  const correction = new THREE.Vector3();
  const impulse = new THREE.Vector3();
  const flightMotion = new THREE.Vector3();
  let flightHeading = null;
  let verticalAcceleration = 0;
  let flying = false;
  let grounded = true;
  let boosting = false;
  let jump = false;
  let impact = 0;
  let launchTime = 0;
  let landing = false;

  function reset(x = 0, y = 0, z = 0) {
    body.setTranslation({ x, y: y + P.halfHeight + 0.015, z }, true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    current.set(x, y, z);
    previous.copy(current);
    velocity.set(0, 0, 0);
    acceleration.set(0, 0, 0);
    flightMotion.set(0, 0, 0);
    verticalAcceleration = 0;
    flightHeading = null;
    flying = boosting = jump = landing = false;
    launchTime = 0;
    grounded = true;
    impact = 0;
  }

  function tick(input, yaw, boostLevel) {
    const dt = P.step;
    previous.copy(current);
    velocity.copy(body.linvel());
    const sprint = input.has("ShiftLeft") || input.has("ShiftRight");
    const forwards = Number(input.has("KeyW") || input.has("ArrowUp"))
      - Number(input.has("KeyS") || input.has("ArrowDown"));
    const sideways = Number(input.has("KeyD") || input.has("ArrowRight"))
      - Number(input.has("KeyA") || input.has("ArrowLeft"));
    const length = Math.max(1, Math.hypot(forwards, sideways));
    const precision = input.has("KeyV");
    boosting = flying && sprint && !landing && !precision && (forwards !== 0 || sideways !== 0);
    const speed = flying ? (landing || precision ? P.precision : boosting ? P.boost + boostLevel * P.upgradeBoost : P.cruise)
      : (sprint ? P.run : P.walk);
    desired.set(
      (sideways * Math.cos(yaw) - forwards * Math.sin(yaw)) * speed / length, 0,
      (-sideways * Math.sin(yaw) - forwards * Math.cos(yaw)) * speed / length
    );
    const coasting = desired.lengthSq() === 0;
    flatVelocity.set(velocity.x, 0, velocity.z);
    if (flying) {
      if (!coasting) {
        const yawTarget = Math.atan2(-desired.x, -desired.z);
        const yawSpeed = THREE.MathUtils.lerp(2.9, 1.55, THREE.MathUtils.smoothstep(flatVelocity.length(), 5, P.boost));
        if (flightHeading === null) flightHeading = yawTarget;
        const courseChange = yawTarget - flightHeading;
        flightHeading += THREE.MathUtils.clamp(Math.atan2(Math.sin(courseChange), Math.cos(courseChange)),
          -yawSpeed * dt, yawSpeed * dt);
        desired.set(-Math.sin(flightHeading) * speed, 0, -Math.cos(flightHeading) * speed);
      } else if (flatVelocity.lengthSq() < 0.3) flightHeading = null;
      const braking = coasting || landing || flatVelocity.length() > speed + 0.1;
      const limit = braking ? P.airBrake : boosting ? P.boostAcceleration : P.flightAcceleration;
      command.copy(desired).sub(flatVelocity).multiplyScalar(braking ? 4.8 : 3.45).clampLength(0, limit);
      correction.copy(command).sub(acceleration).clampLength(0, (braking ? 68 : 46) * dt);
      acceleration.add(correction).clampLength(0, Math.max(limit, P.airBrake));
      if (coasting && flatVelocity.lengthSq() + flatVelocity.dot(acceleration) * dt < 0) {
        impulse.copy(flatVelocity).negate();
        acceleration.set(0, 0, 0);
      } else impulse.copy(acceleration).multiplyScalar(dt);
    } else {
      flightHeading = null;
      acceleration.set(0, 0, 0);
      verticalAcceleration = 0;
      const limit = coasting ? (grounded ? P.groundBrake : 3)
        : (grounded ? P.groundAcceleration : P.groundAcceleration * 0.25);
      impulse.copy(desired).sub(flatVelocity).clampLength(0, limit * dt);
    }
    let impulseY = 0;
    const descending = input.has("ControlLeft") || input.has("ControlRight") || input.has("KeyC");
    if (flying) {
      const below = landing || (detailed && descending && !sprint)
        ? world.castRay(new RAPIER.Ray(body.translation(), down), detailed ? ceiling + 4 : 105, false, undefined, undefined, collider, body)
        : null;
      const clearance = below ? Math.max(0, below.timeOfImpact - P.halfHeight) : 90;
      // Use a stopping-distance envelope so the suit brakes before a curb or roof.
      const approach = Math.sqrt(1.1 + 2 * 10 * clearance);
      const landingSpeed = detailed ? -Math.min(14, approach) : -Math.min(9, 1.6 + clearance * 1.6);
      const manualDescent = sprint ? P.dive : detailed ? Math.min(P.descend, approach) : P.descend;
      const verticalSpeed = landing ? landingSpeed
        : input.has("Space") ? P.climb : descending ? -manualDescent : launchTime > 0 ? 5.5 : 0;
      launchTime = Math.max(0, launchTime - dt);
      const targetAcceleration = THREE.MathUtils.clamp((verticalSpeed - velocity.y) * 5.5, -21, 21);
      verticalAcceleration += THREE.MathUtils.clamp(targetAcceleration - verticalAcceleration, -84 * dt, 84 * dt);
      impulseY = (P.gravity + verticalAcceleration) * dt;
    } else if (jump && grounded) {
      impulseY = P.jump - velocity.y;
    } else if (velocity.y < -P.terminal) {
      impulseY = -P.terminal - velocity.y + P.gravity * dt;
    }
    jump = false;
    body.applyImpulse(impulse.setY(impulseY).multiplyScalar(body.mass()), true);
    const fallingSpeed = -velocity.y;
    world.step();
    const position = body.translation();
    velocity.copy(body.linvel());
    const measured = correction.set((velocity.x - flatVelocity.x) / dt, verticalAcceleration,
      (velocity.z - flatVelocity.z) / dt).clampLength(0, 23);
    flightMotion.lerp(measured, 1 - Math.exp(-8 * dt));
    current.set(position.x, position.y - P.halfHeight, position.z);
    const groundRay = new RAPIER.Ray(position, down);
    const contact = world.castRayAndGetNormal(groundRay, P.halfHeight + 0.07, false, undefined, undefined, collider, body);
    const onGround = Boolean(contact && contact.normal.y > 0.65 && velocity.y <= 0.7);
    if (onGround && !grounded && fallingSpeed > 7) impact = Math.min(1, fallingSpeed / P.terminal);
    grounded = onGround;
    if (grounded && (landing || (descending && !input.has("Space")))) {
      flying = landing = false;
    }
  }

  reset();
  return {
    tick, reset, current, previous, velocity, flightMotion, setChunkSolids, trace,
    get grounded() { return grounded; },
    get flying() { return flying; },
    get landing() { return landing; },
    get boosting() { return boosting; },
    toggleFlight() {
      if (flying) {
        landing = !landing;
      } else {
        flying = true;
        launchTime = grounded ? 0.48 : 0;
      }
    },
    jump() { jump = true; },
    takeImpact() {
      const value = impact;
      impact = 0;
      return value;
    }
  };
}
