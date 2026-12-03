import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../app/static/js/armor-finish.js", import.meta.url), "utf8");
const { applyArmorFinish } = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));
const catalog = JSON.parse(readFileSync(new URL("../app/static/armor-catalog.json", import.meta.url), "utf8"));

function material(name, value) {
  return {
    name, roughness: 0.47, metalness: 0.57, emissiveIntensity: 2,
    color: {
      value,
      set(hex) { this.value = hex; },
      copy(other) { this.value = other.value; },
      multiplyScalar(scalar) { this.value = [this.value, scalar]; }
    },
    onBeforeCompile() {}
  };
}

test("all available V004 finishes preserve materials outside the shell and fully restore Classic", () => {
  const names = ["Crimson shell | body", "Gold faceplate", "Recessed crimson layers", "Machined collar and pivots", "Cool lens"];
  const originals = names.map(name => material(name, "#123456"));
  const copies = names.map(name => material(name, "#123456"));
  const table = new Map(originals.map((entry, i) => [entry, copies[i]]));
  for (const skin of catalog.skins.slice(1)) {
    applyArmorFinish(table, skin);
    assert.equal(copies[0].color.value, skin.shell);
    assert.equal(copies[1].color.value, skin.trim);
    assert.deepEqual(copies[2].color.value, [skin.shell, 0.63]);
    assert.equal(copies[0].roughness, skin.roughness);
    assert.equal(copies[0].metalness, skin.metalness);
    for (const item of copies.slice(3)) {
      assert.equal(item.color.value, "#123456");
      assert.equal(item.roughness, 0.47);
      assert.equal(item.emissiveIntensity, 2);
    }
    assert.ok(originals.every(item => item.color.value === "#123456"));
  }
  assert.notEqual(copies[0].onBeforeCompile, originals[0].onBeforeCompile);
  applyArmorFinish(table, catalog.skins[0]);
  assert.ok(copies.every(item => item.color.value === "#123456" && item.roughness === 0.47));
  assert.equal(copies[0].onBeforeCompile, originals[0].onBeforeCompile);
});
