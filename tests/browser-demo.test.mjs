import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  demoArmorCollection, demoStory, equipDemoArmor, readDemoFlights, recordDemoFlight, saveDemoStory,
} from "../app/static/js/demo-storage.js";

test("browser demo pilots keep their flights, finishes, and checkpoints separate", () => {
  const storage = new Map();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
  });
  const catalog = JSON.parse(readFileSync(new URL("../app/static/armor-catalog.json", import.meta.url), "utf8"));
  try {
    assert.throws(() => equipDemoArmor("a", catalog, "mark-iii", "silver"), /locked/);
    recordDemoFlight("a", { score: 958, elapsedMs: 4200 });
    assert.deepEqual(demoArmorCollection("a", catalog).achievements, ["first-flight"]);
    equipDemoArmor("a", catalog, "mark-iii", "silver");
    assert.equal(demoArmorCollection("a", catalog).equipped.skin, "silver");
    assert.equal(readDemoFlights("a")[0].elapsedMs, 4200);
    assert.deepEqual(demoArmorCollection("b", catalog).unlockedSkins, ["classic"]);
    assert.throws(() => equipDemoArmor("b", catalog, "mark-iii", "silver"), /locked/);
    saveDemoStory("a", 2);
    assert.deepEqual(demoStory("a"), { checkpoint: 2 });
    assert.equal(demoStory("b"), null);
  } finally {
    delete globalThis.localStorage;
  }
});
