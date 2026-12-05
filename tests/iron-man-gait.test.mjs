import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";

const vendor = new URL("../app/static/vendor/three-0.179.1/build/three.module.js",import.meta.url);
const hooks = registerHooks({
  resolve(specifier, context, next) {
    return next(specifier === "three" ? vendor.href : specifier, context);
  }
});
const THREE = await import(vendor.href);
const { buildGroundClip, gaitSample, WALK_STRIDE, RUN_STRIDE } = await import("../app/static/js/iron-man-gait.js");
hooks.deregister();

function createRig() {
  const glb = readFileSync(new URL("../app/static/models/mark3-v004/iron-man-mark3-v004.glb",import.meta.url));
  const json = JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)));
  const root = json.nodes.findIndex(node => node.name === "root");
  function add(index) {
    const node = json.nodes[index];
    const bone = new THREE.Bone();
    bone.name = THREE.PropertyBinding.sanitizeNodeName(node.name);
    if (node.translation) bone.position.fromArray(node.translation);
    if (node.rotation) bone.quaternion.fromArray(node.rotation);
    for (const child of node.children ?? []) bone.add(add(child));
    return bone;
  }
  const rig = new THREE.Group();
  rig.add(add(root));
  return rig;
}

test("walk and run advance one stride per cycle and roll from heel to toe", () => {
  for (const [running,stride] of [[false,WALK_STRIDE],[true,RUN_STRIDE]]) {
    const a = gaitSample(.12,running), b = gaitSample(.26,running);
    assert.ok(Math.abs(a.forward-b.forward-.14*stride) < 1e-6);
    assert.ok(gaitSample(.01,running).pitch < 0);
    assert.ok(gaitSample(running ? .44 : .61,running).pitch > 0);
  }
});

test("the V004 legs follow the stance curve and loop without a pose jump", () => {
  for (const name of ["Walk","Run"]) {
    const rig = createRig();
    const clip = buildGroundClip(rig,name);
    const mixer = new THREE.AnimationMixer(rig);
    mixer.clipAction(clip).play();
    const foot = rig.getObjectByName("footL");
    mixer.setTime(.13);
    const a = foot.getWorldPosition(new THREE.Vector3());
    mixer.setTime(.25);
    const b = foot.getWorldPosition(new THREE.Vector3());
    const stride = name === "Run" ? RUN_STRIDE : WALK_STRIDE;
    assert.ok(Math.abs(a.z-b.z-.12*stride) < .027);
    for (const {values} of clip.tracks) {
      const size = values.length/49;
      for (let i=0;i<size;i++) assert.ok(Math.abs(values[i]-values[values.length-size+i]) < 1e-5);
    }
  }
});

test("V004 touchdown absorbs impact and recovers with its feet planted", () => {
  const rig = createRig();
  const clip = buildGroundClip(rig,"Touchdown");
  const mixer = new THREE.AnimationMixer(rig);
  mixer.clipAction(clip).play();
  const hip = rig.getObjectByName("pelvis");
  const foot = rig.getObjectByName("footL");
  mixer.setTime(0);
  const initialHeight = hip.position.y;
  const initialFoot = foot.getWorldPosition(new THREE.Vector3());
  mixer.setTime(.20);
  assert.ok(hip.position.y < initialHeight-.09);
  assert.ok(foot.getWorldPosition(new THREE.Vector3()).distanceTo(initialFoot) < .025);
  mixer.setTime(.54);
  assert.ok(Math.abs(hip.position.y-initialHeight) < .01);
});
