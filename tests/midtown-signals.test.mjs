import assert from "node:assert/strict";
import test from "node:test";
import { createMidtownSignals, signalPlacement } from "../app/static/js/midtown-signals.js";

function intersection() {
  const signals = createMidtownSignals({ central: { roads: [
    [0, 0, 0, 20, 14, false], [0, 0, 0, -20, 14, false],
    [0, 0, 20, 0, 12, false], [0, 0, -20, 0, 12, false]
  ] } });
  return { signals, junction: signals.junctions.get("0,0") };
}

test("signal separates through, yellow, protected turns, all-red, and crossing phases", () => {
  const { signals, junction } = intersection();
  assert.equal(signals.indication(junction, 0, 1), "green");
  assert.equal(signals.indication(junction, 0, -1), "green");
  assert.equal(signals.indication(junction, 1, 0), "red");
  signals.advance(7);
  assert.equal(signals.indication(junction, 0, 1), "yellow");
  signals.advance(2);
  assert.equal(signals.indication(junction, 0, 1), "red");
  signals.advance(1);
  assert.equal(signals.indication(junction, 0, 1, "left"), "green");
  assert.equal(signals.indication(junction, 0, 1), "red");
  signals.advance(6);
  assert.equal(signals.indication(junction, 1, 0), "green");
  assert.equal(signals.indication(junction, 0, 1, "left"), "red");
  signals.advance(16);
  assert.equal(signals.pedestrian(junction), true);
  assert.equal(signals.indication(junction, 1, 0), "red");
});

test("vehicles queue behind an occupant and yield to people still crossing", () => {
  const { signals, junction } = intersection();
  const car = {}, next = {}, walker = {};
  assert.equal(signals.reserve(junction.key, car, 0, 1, "through"), true);
  assert.equal(signals.reserve(junction.key, next, 0, 1, "through"), false);
  signals.advance(32);
  assert.equal(signals.beginCrossing(junction, walker), false);
  signals.release(junction.key, car);
  assert.equal(signals.beginCrossing(junction, walker), true);
  signals.advance(9);
  assert.equal(signals.reserve(junction.key, next, 0, 1, "through"), false);
  signals.endCrossing(junction, walker);
  assert.equal(signals.reserve(junction.key, next, 0, 1, "through"), true);
});

test("signal pole placement uses the actual approach width", () => {
  const { junction } = intersection();
  assert.deepEqual(signalPlacement(junction, junction.approaches[0]), { x: 8.2, z: 4.2, heading: 0 });
  const other = signalPlacement(junction, junction.approaches[2]);
  assert.deepEqual(other, { x: 4.2, z: -7.2, heading: Math.PI / 2 });
});
