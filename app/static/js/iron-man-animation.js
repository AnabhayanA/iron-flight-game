import * as THREE from "three";
import { buildGroundClip, WALK_STRIDE, RUN_STRIDE } from "./iron-man-gait.js";
import { PHYSICS } from "./iron-man-motion.js";

const lerp = THREE.MathUtils.lerp;
const aerialRepulsors = new Set(["left", "right", "dual"]);

export function aerialArmTrack(track) {
  return /^(shoulder|upper_arm|forearm|hand|palm_flash|(?:index|middle|ring|little|thumb)_[123])\.?[LR]\.quaternion$/.test(track.name);
}

export function createIronManAnimator(armor, clips) {
  const source = new Map(clips.map(clip => [clip.name, clip]));
  const mixer = new THREE.AnimationMixer(armor);
  const loops = ["Idle", "Walk", "Run", "Hover", "Forward Flight"];
  const weights = new Map(loops.map(name => [name, Number(name === "Idle")]));
  const actions = new Map();
  const arms = new Map();
  const transient = new Map();
  let previousFlight = false;
  let previousGround = true;
  let airborneTime = 0;
  let overlay = null;
  let stridePhase = 0;
  let chargeWeight = 0;
  let chargeAge = 0;

  // The mixer owns skeletal transforms. Attitude is applied outside the rig.
  function prepare(name, candidates, inPlace = false, generated = null, masked = false) {
    const original = generated ?? candidates.map(candidate => source.get(candidate)).find(Boolean);
    if (!original) return;
    const clip = original.clone();
    if ((loops.includes(name) || name === "Launch" || name === "Touchdown")) {
      clip.tracks = clip.tracks.filter(track => !/^(index|middle|ring|little|thumb)_/.test(track.name));
    }
    const root = clip.tracks.find(track => track.name === "root.position");
    if (root) {
      const y = root.values[1];
      for (let i = 0; i < root.values.length; i += 3) {
        root.values[i] = root.values[0];
        root.values[i + 1] = inPlace ? 0 : root.values[i + 1] - y;
        root.values[i + 2] = root.values[2];
      }
    }
    if (masked) {
      clip.tracks = clip.tracks.filter(aerialArmTrack);
      if (!clip.tracks.length) return;
    }
    if (!inPlace) {
      const armTracks = clip.tracks.filter(aerialArmTrack);
      if (armTracks.length) {
        const arm = mixer.clipAction(new THREE.AnimationClip(name+" arms",clip.duration,armTracks));
        arm.setEffectiveWeight(weights.get(name)).play();
        arm.paused = name === "Walk" || name === "Run";
        arms.set(name,arm);
        clip.tracks = clip.tracks.filter(track => !aerialArmTrack(track));
      }
    }
    const action = mixer.clipAction(clip);
    actions.set(name, action);
    if (inPlace) {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.paused = true;
    } else {
      action.setEffectiveWeight(weights.get(name)).play();
      if (name === "Walk" || name === "Run") action.paused = true;
    }
  }

  for (const name of loops) prepare(name, name === "Hover" ? ["Hover Stabilization", name] : [name], false,
    ["Idle", "Walk", "Run"].includes(name) ? buildGroundClip(armor,name) : null);
  prepare("Launch", ["Rapid Takeoff", "Flight Takeoff"], true);
  const landing = buildGroundClip(armor,"Touchdown");
  prepare("Touchdown", ["Soft Vertical Landing", "Landing"], true, landing);
  prepare("Charge", ["Repulsor Dual", "Arm Raise"], true);
  prepare("Guard", ["Arm Raise"], true);
  transient.set("Guard", { duration: 0.44, start: 0, rate: 2.5 });
  for (const [name, clip, cue] of [
    ["dual", "Repulsor Dual", 0.64],
    ["left", "Repulsor Left", 0.58],
    ["right", "Repulsor Right", 0.58],
    ["chest", "Chest Reactor Attack", 0.90],
    ["forearm", "Forearm Missile Cue", 0.867]
  ]) {
    prepare(name, [clip], true);
    const action = actions.get(name);
    if (action) {
      const timing = { duration: action.getClip().duration, start: 0, rate: 1, cue };
      transient.set(name,timing);
      if (aerialRepulsors.has(name)) {
        prepare("air-"+name,[clip],true,null,true);
        transient.set("air-"+name,{...timing,masked:true});
      }
    }
  }
  // The soft landing action marks contact at 0.933 s. Start slightly before it.
  transient.set("Touchdown", landing ? { duration: .55, start: 0, rate: 1 } : { duration: .52, start: .88, rate: 1.85 });
  transient.set("Launch", { duration: 0.41, start: 0.13, rate: 1.8 });

  function stopOverlay() {
    if (overlay) overlay.action.stop();
    overlay = null;
  }

  function playOverlay(name, onCue, atCue = false) {
    const action = actions.get(name);
    if (!action) return;
    stopOverlay();
    const timing = { ...transient.get(name) };
    if (atCue && timing.cue !== undefined) {
      timing.start = Math.max(0, timing.cue - (timing.masked ? .14 : .045));
      timing.duration = Math.min(0.44, timing.duration - timing.start + 0.16);
    }
    overlay = { action, age: 0, onCue, ...timing };
    action.reset().play();
    action.paused = true;
  }

  function update(dt, physics, speed, charging) {
    if (physics.flying && !physics.landing && !previousFlight && previousGround) playOverlay("Launch");
    const grounded = physics.grounded && !physics.flying;
    if (grounded && (previousFlight || airborneTime > 0.08)) playOverlay("Touchdown");
    if (physics.landing && overlay?.masked && !overlay.cancelled) {
      overlay.cancelled = true;
      overlay.onCue = null;
      overlay.duration = Math.min(overlay.duration,overlay.age+.16);
    }
    airborneTime = grounded ? 0 : airborneTime + dt;
    previousFlight = physics.flying;
    previousGround = grounded;
    const travel = THREE.MathUtils.smoothstep(speed, 0.12, 0.95);
    const run = THREE.MathUtils.smoothstep(speed, PHYSICS.walk + 0.18, PHYSICS.run - 0.65);
    const forward = THREE.MathUtils.smoothstep(speed, 2, 13) * (physics.landing ? 0.15 : 1);
    const tuck = 0.36 + 0.12 * (1 - THREE.MathUtils.smoothstep(Math.abs(physics.velocity.y), 0, 9));
    const targets = physics.flying
      ? [0, 0, 0, 1 - forward, forward]
      : grounded ? [1 - travel, travel * (1 - run), travel * run, 0, 0] : [1 - tuck, 0, 0, tuck, 0];
    const blend = 1 - Math.exp(-12 * dt);
    let total = 0;
    loops.forEach((name, i) => {
      if (!actions.has(name)) return;
      const value = lerp(weights.get(name), targets[i], blend);
      weights.set(name, value);
      total += value;
    });

    if (grounded) stridePhase = (stridePhase + speed * dt / (lerp(WALK_STRIDE, RUN_STRIDE, run) * (armor.parent?.scale.x || 1))) % 1;
    for (const name of ["Walk", "Run"]) {
      const action = actions.get(name);
      if (action) action.time = stridePhase * action.getClip().duration;
      const arm = arms.get(name);
      if (arm) arm.time = stridePhase * arm.getClip().duration;
    }

    let emphasis = 0;
    let masked = false;
    let fire;
    if (overlay) {
      overlay.age += dt;
      if (overlay.age >= overlay.duration) stopOverlay();
      else {
        const { action, age, duration, start, rate } = overlay;
        masked = overlay.masked;
        emphasis = THREE.MathUtils.smoothstep(age, 0, 0.09)
          * (1 - THREE.MathUtils.smoothstep(age, duration - 0.16, duration));
        action.time = Math.min(action.getClip().duration - 0.001, start + age * rate);
        action.setEffectiveWeight(emphasis);
        if (overlay.onCue && action.time >= overlay.cue) {
          fire = overlay.onCue;
          overlay.onCue = null;
        }
      }
    }
    const charge = actions.get("Charge");
    if (charge) {
      if (charging && !charge.isScheduled()) { charge.reset().play(); charge.paused = true; chargeAge = 0; }
      chargeWeight = lerp(chargeWeight, Number(charging), 1 - Math.exp(-10 * dt));
      chargeAge += dt;
      charge.time = Math.min(charge.getClip().duration * 0.40, chargeAge);
      charge.setEffectiveWeight(chargeWeight * (1 - emphasis));
      emphasis += chargeWeight * (1 - emphasis);
    }
    loops.forEach(name => {
      const action = actions.get(name);
      if (!action) return;
      const base = total > .001 ? weights.get(name)/total : 0;
      action.setEffectiveWeight(base * (masked ? 1 : 1-emphasis));
      arms.get(name)?.setEffectiveWeight(base * (1-emphasis));
    });
    mixer.update(dt);
    if (!charging && chargeWeight < 0.001) {
      charge?.stop();
      chargeWeight = 0;
    }
    fire?.();
  }

  update.attack = (name, onCue, { atCue = false, aerial = false } = {}) => {
    if (aerial) name = "air-"+name;
    if (!transient.has(name) || !actions.has(name)) return false;
    if (overlay && (aerial || !atCue || ["Launch", "Touchdown"].some(update.transitioning))) return false;
    playOverlay(name, onCue, atCue);
    return true;
  };

  update.reset = () => {
    stopOverlay();
    previousFlight = false;
    previousGround = true;
    stridePhase = airborneTime = 0;
    chargeWeight = chargeAge = 0;
    actions.get("Charge")?.stop();
    for (const name of loops) {
      const idle = Number(name === "Idle");
      weights.set(name, idle);
      const action = actions.get(name);
      if (action) action.time = 0;
      action?.setEffectiveWeight(idle);
      const arm = arms.get(name);
      if (arm) { arm.time = 0; arm.setEffectiveWeight(idle); }
    }
    mixer.update(0);
  };
  update.transitioning = name => Boolean(overlay && overlay.action === actions.get(name));
  return update;
}
