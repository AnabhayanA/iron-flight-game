import * as THREE from "three";

const LIMIT = 48;
const PARKED = 16;
const FLEET = [
  { name: "sedan", width: 1, height: 1, length: 1 },
  { name: "taxi", width: 1, height: 1, length: 1.08, color: 0xeba924 },
  { name: "suv", width: 1.10, height: 1.28, length: 1.12 },
  { name: "van", width: 1.12, height: 1.52, length: 1.25, color: 0xd2d5cb },
  { name: "truck", width: 1.22, height: 1.66, length: 1.56, color: 0x9daba5 },
  { name: "bus", width: 1.33, height: 1.77, length: 2.15, color: 0x587993 }
];
const COLORS = [0xeba924, 0x283347, 0xb1b6bd, 0x923c37, 0xd3d3cc, 0x444a49];

export function createMidtownTraffic(scene, chunks, signals = null) {
  const exits = new Map();
  const edges = [];
  function link(x, z, ex, ez, width, direction) {
    const length = Math.hypot(ex - x, ez - z);
    if (length < 0.2) return;
    const key = x + "," + z;
    const next = ex + "," + ez;
    if (!exits.has(key)) exits.set(key, []);
    if (exits.get(key).some(edge => edge.next === next)) return;
    const edge = { x, z, ex, ez, key, next, length, dx: (ex - x) / length, dz: (ez - z) / length,
      width, lane: width * (direction ? 0.14 : 0.25) };
    exits.get(key).push(edge);
    edges.push(edge);
  }
  for (const chunk of Object.values(chunks)) {
    for (const [x, z, ex, ez, width, narrow, direction = 0] of chunk.roads) {
      if (narrow) continue;
      if (direction !== -1) link(x, z, ex, ez, width, direction);
      if (direction !== 1) link(ex, ez, x, z, width, direction);
    }
  }

  const body = new THREE.BoxGeometry();
  const wheel = new THREE.CylinderGeometry(1, 1, 1, 10);
  wheel.rotateZ(Math.PI / 2);
  const parts = [
    [body, 0xffffff, 0, 0.59, 0, 1.78, 0.57, 4.1, true],
    [body, 0x293b49, 0, 1.1, 0.1, 1.48, 0.48, 1.95],
    [body, 0xf2e5c2, 0, 0.6, -2.06, 1.50, 0.13, 0.03],
    [body, 0xffffff, 0, 0.6, 2.06, 1.50, 0.13, 0.03, false, "brake"],
    [body, 0xffffff, 0.7, 0.7, 2.08, 0.21, 0.13, 0.03, false, "turn"],
    [body, 0xffffff, -0.7, 0.7, 2.08, 0.21, 0.13, 0.03, false, "turn"],
    [body, 0xfff3c7, 0, 1.43, 0.1, 0.55, 0.15, 0.38, false, "taxi"],
    ...[-0.88, 0.88].flatMap(x => [-1.25, 1.3].map(z =>
      [wheel, 0x272927, x, 0.32, z, 0.25, 0.31, 0.31, false, "wheel"]))
  ].map(([geometry, color, x, y, z, w, h, d, painted, feature]) => {
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.63 }), LIMIT + PARKED);
    mesh.name = painted ? "Midtown vehicle bodies" : "Midtown vehicle details";
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    scene.add(mesh);
    return { mesh, x, y, z, w, h, d, painted, feature };
  });

  const cars = [];
  const parked = [];
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const lanes = new Map();
  let lastX = Infinity, lastZ = Infinity, elapsed = 0, seed = 72017;
  const choose = options => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return options[Math.floor(seed / 4294967296 * options.length)];
  };

  function locate(car) {
    const { x, z, dx, dz, lane } = car.edge;
    car.x = x + dx * car.progress - dz * lane;
    car.z = z + dz * car.progress + dx * lane;
  }

  function release(car) {
    if (car.reservation) signals?.release(car.reservation, car);
    car.reservation = null;
  }

  function fill(player) {
    for (let i = cars.length - 1; i >= 0; i--) {
      if (Math.hypot(cars[i].x - player.x, cars[i].z - player.z) > 300) {
        release(cars[i]);
        cars.splice(i, 1);
      }
    }
    const candidates = edges.filter(edge => edge.length > 22 &&
      Math.hypot((edge.x + edge.ex) / 2 - player.x, (edge.z + edge.ez) / 2 - player.z) < 205);
    parked.length = 0;
    for (const edge of candidates) {
      if (parked.length === PARKED) break;
      if (edge.length < 34 || Math.abs(Math.round(edge.x + edge.z)) % 3) continue;
      const x = (edge.x + edge.ex) / 2 - edge.dz * (edge.width / 2 - 1.15);
      const z = (edge.z + edge.ez) / 2 + edge.dx * (edge.width / 2 - 1.15);
      if (Math.hypot(x - player.x, z - player.z) < 6 || parked.some(car => Math.hypot(x-car.drawX,z-car.drawZ)<8)) continue;
      parked.push({ drawX: x, drawZ: z, heading: Math.atan2(-edge.dx,-edge.dz), color: COLORS[parked.length % COLORS.length] });
    }
    for (let i = 0; candidates.length && cars.length < LIMIT && i < LIMIT * 3; i++) {
      const edge = choose(candidates);
      const type = edge.width >= 13 ? choose(FLEET) : choose(FLEET.slice(0, 4));
      const car = { type, edge, progress: edge.length * choose([0.25, 0.47, 0.71]), speed: 3,
        pace: choose([6.5, 8, 9.5]) / Math.sqrt(type.length), heading: Math.atan2(-edge.dx, -edge.dz), color: type.color ?? choose(COLORS), wheelSpin: 0 };
      locate(car);
      if (Math.hypot(player.x - car.x, player.z - car.z) < 8 ||
          cars.some(other => Math.hypot(car.x - other.x, car.z - other.z) < 8)) continue;
      car.drawX = car.x;
      car.drawZ = car.z;
      cars.push(car);
    }
  }

  return {
    vehicleAt(x, z) {
      const contains = car => {
        const type = car.type || FLEET[0];
        const dx = x - car.drawX, dz = z - car.drawZ;
        const cosine = Math.cos(car.heading), sine = Math.sin(car.heading);
        return Math.abs(dx * cosine - dz * sine) < 1.1 * type.width + 0.34
          && Math.abs(dx * sine + dz * cosine) < 2.2 * type.length + 0.45;
      };
      return cars.some(contains) || parked.some(contains);
    },
    update(dt, player) {
      if (player.y > 135) {
        for (const { mesh } of parts) mesh.count = 0;
        lastX = lastZ = Infinity;
        return;
      }
      if (Math.hypot(player.x - lastX, player.z - lastZ) > 40 ||
          (cars.length < LIMIT * 0.7 && Math.floor(elapsed) !== Math.floor(elapsed + dt))) {
        fill(player);
        lastX = player.x;
        lastZ = player.z;
      }
      elapsed += dt;
      lanes.clear();
      for (const car of cars) {
        if (!lanes.has(car.edge)) lanes.set(car.edge, []);
        lanes.get(car.edge).push(car);
      }
      for (let i = cars.length - 1; i >= 0; i--) {
        const car = cars[i], edge = car.edge;
        if (car.reservation && car.reservation !== edge.next &&
            car.progress > Math.min(edge.length * 0.28, 4 + 2 * car.type.length)) release(car);
        const options = exits.get(edge.next) || [];
        if (!car.next) {
          const forward = options.filter(next => next.next !== edge.key &&
            next.dx * edge.dx + next.dz * edge.dz > -0.7 && (car.type.length < 1.5 || next.width >= 10));
          car.next = choose(forward);
        }
        const next = car.next;
        const gap = lanes.get(edge).reduce((nearest, leader) => leader.progress > car.progress
          ? Math.min(nearest, leader.progress - car.progress - 2.1 * leader.type.length) : nearest, Infinity);
        const remaining = edge.length - car.progress;
        const trackGap = gap - 2.1 * car.type.length - 1.7;
        const turn = next ? edge.dx * next.dz - edge.dz * next.dx : 0;
        car.turn = turn;
        const governed = Boolean(signals && signals.junctions.has(edge.next));
        const room = !next || !(lanes.get(next) || []).some(leader => leader.progress < 4.8 + 2 * leader.type.length);
        const stopLine = Math.min(edge.length * 0.48, 2.5 + 1.1 * car.type.length);
        let cleared = car.reservation === edge.next || !governed;
        if (!cleared && remaining < stopLine + 1.4 && trackGap > 0 && room && !car.reservation) {
          cleared = signals.reserve(edge.next, car, edge.dx, edge.dz, turn < -0.34 ? "left" : "through");
          if (cleared) car.reservation = edge.next;
        }
        const yieldAt = cleared && room ? Infinity : Math.max(0, remaining - stopLine);
        const speed = Math.min(car.pace, Math.sqrt(7 * Math.max(0, trackGap)), Math.sqrt(8 * yieldAt),
          Math.abs(turn) > 0.34 && remaining < 12 ? 4.8 : Infinity);
        car.braking = speed < car.speed - 0.15 || speed < 0.25;
        car.speed += THREE.MathUtils.clamp(speed - car.speed, -7 * dt, 3 * dt);
        car.progress += Math.min(car.speed * dt, Math.max(0, trackGap), yieldAt);
        car.wheelSpin += car.speed * dt / 0.32;
        if (car.progress >= edge.length) {
          if (!next) {
            release(car);
            cars.splice(i, 1);
            continue;
          }
          car.progress = Math.min(car.progress - edge.length, next.length - 0.001);
          car.edge = next;
          car.next = null;
        }
        locate(car);
        const smoothing = 1 - Math.exp(-13 * dt);
        car.drawX = THREE.MathUtils.lerp(car.drawX, car.x, smoothing);
        car.drawZ = THREE.MathUtils.lerp(car.drawZ, car.z, smoothing);
        const delta = Math.atan2(-car.edge.dx, -car.edge.dz) - car.heading;
        car.heading += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-9 * dt));
      }

      const visible = [...cars, ...parked];
      for (const part of parts) {
        const detail = part.feature === "wheel" || part.feature === "turn";
        let count = 0;
        for (const car of visible) {
          const type = car.type || FLEET[0];
          if (part.feature === "taxi" && type.name !== "taxi") continue;
          if (detail && Math.hypot(car.drawX - player.x, car.drawZ - player.z) > 105) continue;
          const i = count++;
          const sin = Math.sin(car.heading), cos = Math.cos(car.heading);
          const x = part.x * type.width, z = part.z * type.length;
          const turnLamp = part.feature === "turn";
          dummy.position.set(car.drawX + x * cos + z * sin, part.y * type.height, car.drawZ - x * sin + z * cos);
          dummy.rotation.set(0, car.heading, 0);
          if (part.feature === "wheel") dummy.rotateX(car.wheelSpin || 0);
          dummy.scale.set(part.w * type.width, part.h * type.height, part.d * (part.feature === "wheel" ? type.height : type.length));
          if (part.feature === "brake") part.mesh.setColorAt(i, tint.setHex(car.braking ? 0xff4433 : 0x852925));
          if (turnLamp) part.mesh.setColorAt(i, tint.setHex(
            (car.turn || 0) * Math.sign(part.x) > 0.34 && elapsed % 0.7 < 0.36 ? 0xffb34b : 0x441c14));
          dummy.updateMatrix();
          part.mesh.setMatrixAt(i, dummy.matrix);
          if (part.painted) part.mesh.setColorAt(i, tint.setHex(car.color));
        }
        part.mesh.count = count;
        part.mesh.instanceMatrix.needsUpdate = true;
        if (part.mesh.instanceColor) part.mesh.instanceColor.needsUpdate = true;
      }
    }
  };
}
