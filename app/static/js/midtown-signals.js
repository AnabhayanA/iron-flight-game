const PHASES = [
  [0, 7, 0, "through", "green"], [7, 9, 0, "through", "yellow"],
  [10, 13, 0, "left", "green"], [13, 15, 0, "left", "yellow"],
  [16, 23, 1, "through", "green"], [23, 25, 1, "through", "yellow"],
  [26, 29, 1, "left", "green"], [29, 31, 1, "left", "yellow"]
];

export function signalPlacement(junction, approach) {
  const setback = approach.width / 2 + 1.2;
  return {
    x: junction.x + approach.dz * setback + approach.dx * 4.2,
    z: junction.z - approach.dx * setback + approach.dz * 4.2,
    heading: Math.atan2(approach.dx, approach.dz),
  };
}

export function createMidtownSignals(chunks) {
  const junctions = new Map();
  function add(x, z, ex, ez, width) {
    const key = x + "," + z;
    if (!junctions.has(key)) junctions.set(key, { key, x, z, approaches: [] });
    const approaches = junctions.get(key).approaches;
    const length = Math.hypot(ex - x, ez - z);
    if (length > 0.2 && !approaches.some(a => a.ex === ex && a.ez === ez)) {
      approaches.push({ ex, ez, width, dx: (ex - x) / length, dz: (ez - z) / length });
    }
  }
  for (const { roads } of Object.values(chunks)) {
    for (const [x, z, ex, ez, width, narrow] of roads) {
      if (narrow) continue;
      add(x, z, ex, ez, width);
      add(ex, ez, x, z, width);
    }
  }
  for (const [key, junction] of junctions) {
    const { approaches, x, z } = junction;
    if (approaches.length < 3 || Math.max(...approaches.map(a => a.width)) < 10) {
      junctions.delete(key);
      continue;
    }
    junction.axis = approaches.reduce((a, b) => a.width >= b.width ? a : b);
    junction.offset = Math.abs(Math.round(x + z)) % 40;
  }
  const reservations = new Map();
  const crossings = new Map();
  let time = 0;
  const localTime = junction => (time + junction.offset) % 40;

  function indication(junction, dx, dz, turn = "through") {
    const local = localTime(junction);
    const active = PHASES.find(([from, to]) => local >= from && local < to);
    const axis = Math.abs(dx * junction.axis.dx + dz * junction.axis.dz) >= Math.SQRT1_2 ? 0 : 1;
    return active && active[2] === axis && active[3] === turn ? active[4] : "red";
  }

  return {
    junctions,
    advance(dt) { time += dt; },
    indication,
    pedestrian(junction) {
      const local = localTime(junction);
      return local >= 32 && local < 38 && !reservations.has(junction.key);
    },
    beginCrossing(junction, walker) {
      if (!this.pedestrian(junction) || localTime(junction) > 35.4) return false;
      if (!crossings.has(junction.key)) crossings.set(junction.key, new Set());
      crossings.get(junction.key).add(walker);
      return true;
    },
    endCrossing(junction, walker) {
      const active = crossings.get(junction.key);
      active?.delete(walker);
      if (!active?.size) crossings.delete(junction.key);
    },
    reserve(key, owner, dx, dz, turn) {
      const holder = reservations.get(key);
      if (holder === owner) return true;
      const junction = junctions.get(key);
      if (holder || crossings.has(key) || (junction && indication(junction, dx, dz, turn) !== "green")) return false;
      reservations.set(key, owner);
      return true;
    },
    release(key, owner) {
      if (reservations.get(key) === owner) reservations.delete(key);
    }
  };
}
