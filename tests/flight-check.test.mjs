import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../app/static/js/flight-check.js", import.meta.url), "utf8");
const { createFlightCheck } = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));
const spawn = { x: 20, y: 0.17, z: 10 };

function pose({ x = spawn.x, y = 0, flying = false, grounded = !flying } = {}) {
  return { current: { ...spawn, x, y }, flying, grounded };
}

test("flight check requires flight above 8 m and a grounded landing inside the ring", () => {
  const check = createFlightCheck(spawn, "demo-run");
  assert.equal(check.update(4, pose()), null);
  assert.equal(check.update(3, pose({ y: 7, flying: true })), null);
  assert.equal(check.update(3, pose()), null);
  assert.match(check.objective, /take off/);
  assert.equal(check.update(3, pose({ y: 9, flying: true })), null);
  assert.match(check.objective, /land/);
  assert.equal(check.update(2, pose({ x: 35 })), null);
  const result = check.update(1, pose());
  assert.deepEqual(result, { runId: "demo-run", elapsedMs: 16000, score: 840, completed: true });
  assert.equal(check.update(1, pose()), result);
});

test("flight check expires without a successful landing", () => {
  const check = createFlightCheck(spawn, null);
  const result = check.update(300, pose({ y: 9, flying: true }));
  assert.equal(result.completed, false);
  assert.equal(result.score, 0);
});
