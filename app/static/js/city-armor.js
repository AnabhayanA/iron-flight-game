import * as THREE from "three";
import { PHYSICS } from "./city-physics.js";

const TAU = 2 * Math.PI;
const STANCE = 0.62;
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;

function createMarkIIIAnimator(armor, clips) {
  const source = new Map(clips.map(clip => [clip.name, clip]));
  const mixer = new THREE.AnimationMixer(armor);
  const loops = ["Idle", "Walk", "Run", "Hover", "Forward Flight"];
  const weights = new Map(loops.map(name => [name, Number(name === "Idle")]));
  const actions = new Map();
  const transient = new Map();
  let previousFlight = false;
  let previousGround = true;
  let overlay = null;
  let stridePhase = 0;
  let chargeWeight = 0;
  let chargeAge = 0;
  let trim = 0;
  let drift = 0;
  const basePose = new Map();
  const torso = armor.getObjectByName("chest");
  const pelvis = armor.getObjectByName("pelvis");
  const controls = source.has("Hover Stabilization") ? ["L", "R"].map(side => {
    const bone = name => armor.getObjectByName(name + side) || armor.getObjectByName(name + "." + side);
    return { hand: bone("hand"), shoulder: bone("shoulder"), shin: bone("shin"), thigh: bone("thigh"),
      elbow: bone("forearm"),
      fingers: ["index_1", "middle_1", "ring_1", "little_1"].map(bone) };
  }) : [];
  function restorePose() {
    for (const [bone, pose] of basePose) bone.quaternion.copy(pose);
  }
  function steerBone(bone, pitch, bank = 0) {
    if (!bone) return;
    if (!basePose.has(bone)) basePose.set(bone, bone.quaternion.clone());
    else basePose.get(bone).copy(bone.quaternion);
    bone.rotateX(pitch);
    if (bank) bone.rotateZ(bank);
  }

  function prepare(name, candidates, inPlace = false) {
    const original = candidates.map(candidate => source.get(candidate)).find(Boolean);
    if (!original) return;
    const clip = original.clone();
    const root = clip.tracks.find(track => track.name === "root.position");
    if (root) {
      const y = root.values[1];
      for (let i = 0; i < root.values.length; i += 3) {
        root.values[i] = root.values[0];
        root.values[i + 1] = inPlace ? 0 : root.values[i + 1] - y;
        root.values[i + 2] = root.values[2];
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

  for (const name of loops) prepare(name, name === "Hover" ? ["Hover Stabilization", name] : [name]);
  prepare("Launch", ["Rapid Takeoff", "Flight Takeoff"], true);
  prepare("Touchdown", ["Soft Vertical Landing", "Landing"], true);
  prepare("Charge", ["Repulsor Dual", "Arm Raise"], true);
  for (const [name, clip, cue] of [
    ["dual", "Repulsor Dual", 0.64],
    ["left", "Repulsor Left", 0.58],
    ["right", "Repulsor Right", 0.58],
    ["chest", "Chest Reactor Attack", 0.90],
    ["forearm", "Forearm Missile Cue", 0.867]
  ]) {
    prepare(name, [clip], true);
    const action = actions.get(name);
    if (action) transient.set(name, { duration: action.getClip().duration, start: 0, rate: 1, cue });
  }
  // The soft landing action marks contact at 0.933 s. Start slightly before it.
  transient.set("Touchdown", { duration: 0.52, start: 0.88, rate: 1.85 });
  transient.set("Launch", { duration: 0.41, start: 0.13, rate: 1.8 });

  function stopOverlay() {
    if (overlay) overlay.action.stop();
    overlay = null;
  }

  function playOverlay(name, onCue) {
    const action = actions.get(name);
    if (!action) return;
    stopOverlay();
    const timing = transient.get(name);
    overlay = { action, age: 0, onCue, ...timing };
    action.reset().play();
    action.paused = true;
  }

  function update(dt, physics, speed, charging, pitch, bank) {
    if (physics.flying && !previousFlight && previousGround) playOverlay("Launch");
    if (physics.grounded && !physics.flying && (!previousGround || previousFlight)) playOverlay("Touchdown");
    previousFlight = physics.flying;
    previousGround = physics.grounded;

    const grounded = physics.grounded && !physics.flying;
    const travel = THREE.MathUtils.smoothstep(speed, 0.15, 1.5);
    const run = THREE.MathUtils.smoothstep(speed, PHYSICS.walk - 0.2, PHYSICS.run - 0.25);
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

    if (grounded) stridePhase = (stridePhase + speed * dt / lerp(2.2, 3.7, run)) % 1;
    for (const name of ["Walk", "Run"]) {
      const action = actions.get(name);
      if (action) action.time = stridePhase * action.getClip().duration;
    }

    let emphasis = 0;
    let fire;
    if (overlay) {
      overlay.age += dt;
      if (overlay.age >= overlay.duration) stopOverlay();
      else {
        const { action, age, duration, start, rate } = overlay;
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
      if (charging && chargeWeight < 0.005) { charge.reset().play(); charge.paused = true; chargeAge = 0; }
      chargeWeight = lerp(chargeWeight, Number(charging), 1 - Math.exp(-10 * dt));
      chargeAge += dt;
      charge.time = Math.min(charge.getClip().duration * 0.40, chargeAge);
      charge.setEffectiveWeight(chargeWeight * (1 - emphasis));
      emphasis += chargeWeight * (1 - emphasis);
    }
    loops.forEach(name => {
      const action = actions.get(name);
      if (action) action.setEffectiveWeight(total > 0.001 ? weights.get(name) / total * (1 - emphasis) : 0);
    });
    restorePose();
    mixer.update(dt);
    trim = lerp(trim, physics.flying && !physics.landing ? 1 - forward * 0.62 : 0, blend);
    drift += dt * 2.1;
    if (controls.length && physics.flying) {
      steerBone(torso, pitch * 0.34 * (1 - emphasis), bank * 0.34 * (1 - emphasis));
      steerBone(pelvis, pitch * 0.18 * (1 - emphasis), -bank * 0.16 * (1 - emphasis));
    }
    controls.forEach(({ hand, shoulder, shin, thigh, elbow, fingers }, i) => {
      const sign = i ? 1 : -1;
      const amount = trim * (1 - emphasis);
      if (amount < 0.002) return;
      const offset = Math.sin(drift + i * 1.35) * 0.028;
      steerBone(hand, amount * (0.085 + offset), amount * sign * (0.10 - offset));
      steerBone(shoulder, amount * (0.04 - sign * bank * 0.19), amount * sign * 0.075);
      steerBone(elbow, amount * (0.07 + offset));
      steerBone(thigh, amount * (-0.07 + sign * bank * 0.10));
      steerBone(shin, amount * (0.12 + offset));
      fingers.forEach((finger, j) => {
        steerBone(finger, amount * (0.06 + 0.025 * j + offset), amount * sign * (j - 1.4) * 0.021);
      });
    });
    fire?.();
  }

  update.attack = (name, onCue) => {
    if (overlay || !actions.has(name)) return false;
    playOverlay(name, onCue);
    return true;
  };

  update.reset = () => {
    restorePose();
    basePose.clear();
    stopOverlay();
    previousFlight = false;
    previousGround = true;
    stridePhase = 0;
    chargeWeight = chargeAge = 0;
    trim = drift = 0;
    actions.get("Charge")?.stop();
    for (const name of loops) {
      const idle = Number(name === "Idle");
      weights.set(name, idle);
      const action = actions.get(name);
      if (action) action.time = 0;
      action?.setEffectiveWeight(idle);
    }
    mixer.update(0);
  };
  return update;
}

export function createArmorAnimator(armor, alignment, animations) {
  const legs = ["L", "R"].map(side => {
    const joint = name => armor.getObjectByName(name + "_" + side);
    const hip = joint("Hip");
    const knee = joint("Knee");
    const ankle = joint("Ankle");
    const shoulder = joint("Shoulder");
    const elbow = joint("Elbow");
    if (!hip || !knee || !ankle || !shoulder || !elbow) return null;
    return {
      hip, knee, ankle, shoulder, elbow,
      upper: knee.position.length(), lower: ankle.position.length()
    };
  });
  const articulated = legs.every(leg => leg && leg.upper > 0 && leg.lower > 0);
  const updateClips = articulated ? null : createMarkIIIAnimator(armor, animations);
  let cycle = 0;
  let gait = 0;
  let airborne = 0;
  let landing = 0;

  function poseLeg(leg, z, lift, drop, air, blend) {
    // Solve the articulated hip and knee in the armor's Y-up, +Z-forward plane.
    const reach = leg.upper + leg.lower;
    const y = -reach + lift + drop;
    const distance = Math.min(Math.hypot(y, z), reach - 0.0001);
    const cosine = clamp((distance ** 2 - leg.upper ** 2 - leg.lower ** 2)
      / (2 * leg.upper * leg.lower), -1, 1);
    const knee = Math.acos(cosine);
    const hip = Math.atan2(-z, -y) - Math.atan2(leg.lower * Math.sin(knee), leg.upper + leg.lower * cosine);
    leg.hip.rotation.x = lerp(leg.hip.rotation.x, lerp(hip, -0.32, air), blend);
    leg.knee.rotation.x = lerp(leg.knee.rotation.x, lerp(knee, 0.58, air), blend);
    leg.ankle.rotation.x = -leg.hip.rotation.x - leg.knee.rotation.x + air * 0.27;
  }

  const animate = (dt, suit, physics, charging = false) => {
    const speed = Math.hypot(physics.velocity.x, physics.velocity.z);
    const walking = physics.grounded && !physics.flying;
    const blend = 1 - Math.exp(-18 * dt);
    const running = clamp((speed - PHYSICS.walk) / (PHYSICS.run - PHYSICS.walk), 0, 1);
    const stride = lerp(1.00, 1.40, running);
    const targetGait = walking ? clamp(speed / 1.2, 0, 1) : 0;
    gait = lerp(gait, targetGait, blend);
    airborne = lerp(airborne, walking ? 0 : 1, blend);
    if (walking && speed > 0.06) cycle = (cycle + speed * dt / stride) % 1;
    if (walking && speed < 0.06 && gait < 0.015) cycle = 0;
    landing = Math.max(landing - dt * 2.4, physics.takeImpact() * 0.16);

    let turn = 0;
    if (speed > 0.25) {
      const heading = Math.atan2(-physics.velocity.x, -physics.velocity.z);
      turn = Math.atan2(Math.sin(heading - suit.rotation.y), Math.cos(heading - suit.rotation.y));
      const rate = physics.flying ? THREE.MathUtils.lerp(2.8, 4.2, THREE.MathUtils.smoothstep(speed, 2, 16)) : PHYSICS.turnRate;
      suit.rotation.y += turn * (1 - Math.exp(-rate * dt));
    }
    const strideReach = stride * STANCE * 0.5;
    const stepHeight = lerp(0.11, 0.20, running);
    const compression = (lerp(0.068, 0.139, running) + Math.cos(cycle * TAU * 2) * 0.015) * gait + landing;
    alignment.position.y = articulated ? -compression : 0;
    const motion = physics.flightMotion;
    const sin = Math.sin(suit.rotation.y), cos = Math.cos(suit.rotation.y);
    const thrust = -motion.x * sin - motion.z * cos;
    const lateral = motion.x * cos - motion.z * sin;
    const lean = physics.flying && !physics.landing
      ? clamp(0.22 * THREE.MathUtils.smoothstep(speed, 2, PHYSICS.boost) + thrust * 0.012, -0.16, 0.31) : 0;
    const bank = physics.flying && !physics.landing ? clamp(-lateral * 0.017, -0.27, 0.27) : 0;
    const attitude = 1 - Math.exp(-5.5 * dt);
    alignment.rotation.x = lerp(alignment.rotation.x, -lean, attitude);
    alignment.rotation.z = lerp(alignment.rotation.z, bank, attitude);

    if (updateClips) {
      updateClips(dt, physics, speed, charging, alignment.rotation.x, alignment.rotation.z);
      return;
    }

    legs.forEach((leg, index) => {
      const phase = (cycle + index * 0.5) % 1;
      const contact = phase < STANCE;
      const swing = clamp((phase - STANCE) / (1 - STANCE), 0, 1);
      const easing = swing * swing * (3 - 2 * swing);
      const footZ = (contact ? lerp(strideReach, -strideReach, phase / STANCE)
        : lerp(-strideReach, strideReach, easing)) * gait;
      const lift = (contact ? 0 : Math.sin(swing * Math.PI) * stepHeight) * gait;
      poseLeg(leg, footZ, lift, compression, airborne, blend);
      const armSwing = Math.cos(phase * TAU) * lerp(0.25, 0.58, running) * gait;
      leg.shoulder.rotation.x = lerp(leg.shoulder.rotation.x, armSwing + airborne * 0.18, blend);
      leg.elbow.rotation.x = lerp(leg.elbow.rotation.x, -gait * lerp(0.17, 0.65, running) - airborne * 0.18, blend);
    });
  };
  animate.attack = (name, onCue) => updateClips?.attack(name, onCue) ?? false;
  animate.reset = () => {
    updateClips?.reset();
    cycle = gait = airborne = landing = 0;
    alignment.position.y = 0;
    alignment.rotation.set(0, 0, 0);
  };
  return animate;
}
