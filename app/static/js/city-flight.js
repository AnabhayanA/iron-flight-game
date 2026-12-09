import { BLACKOUT_OBJECTIVES, blackoutGate } from "./operation-blackout.js";
import { createCityCombat } from "./city-combat.js";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { createPlayerPhysics, PHYSICS } from "./city-physics.js";
import { createIronMan } from "./iron-man.js";
import { createArmorCollection, fetchArmorCollection } from "./armor-collection.js";
import { createFlightMenu } from "./flight-menu.js?v=signin";
import { createFlightCheck, LANDING_RADIUS } from "./flight-check.js";
import { loadAuthoredMidtown } from "./midtown-authored.js";

const MOVE_KEYS = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight",
  "Space", "KeyC", "KeyV", "ShiftLeft", "ShiftRight", "KeyF", "KeyR", "KeyQ", "KeyE", "KeyX", "KeyG", "KeyI", "KeyJ", "KeyK", "KeyL", "Digit1", "Digit2", "Digit3", "Digit4", "Digit5"]);
const ATTACKS = { Digit1: "dual", Digit2: "chest", Digit3: "forearm", Digit4: "left", Digit5: "right" };

function createChaseCamera(trace) {
  const camera = new THREE.PerspectiveCamera(53, 1, 0.055, 1400);
  const target = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const focus = new THREE.Vector3();
  const orbit = new THREE.Vector3();
  const followTarget = new THREE.Vector3();
  const followError = new THREE.Vector3();
  const shoulderRay = new THREE.Vector3();
  const sight = new THREE.Vector3();
  let yaw = 0, pitch = 0.22, targetYaw = 0, targetPitch = pitch, distance = 3.05;
  let desiredZoom = 1, follow = 3.05, shoulder = 0.64, fov = 54;
  let clearancePitch = 0;

  function clearance(angle, elevation, preferred) {
    direction.set(Math.sin(angle) * Math.cos(elevation), Math.sin(elevation), Math.cos(angle) * Math.cos(elevation));
    let available = preferred;
    if (direction.y < 0) available = Math.min(available, (target.y - 0.30) / -direction.y);
    available = trace(target, direction, available);
    return Math.max(0.07, available);
  }

  function update(dt, position, physics, snap = false, ready = false) {
    const blend = snap ? 1 : 1 - Math.exp(-17 * dt);
    yaw += (targetYaw - yaw) * blend;
    pitch += (targetPitch - pitch) * blend;
    target.copy(position);
    target.y += PHYSICS.halfHeight * 1.28;
    if (snap || physics.flying) followTarget.copy(target);
    else followTarget.lerp(target,1-Math.exp(-12*dt));
    followError.subVectors(followTarget,target).clampLength(0,.23);
    followTarget.copy(target).add(followError);
    const speed = Math.hypot(physics.velocity.x, physics.velocity.z);
    const rush = physics.flying ? THREE.MathUtils.smoothstep(speed, 6, PHYSICS.boost) : 0;
    const response = snap ? 1 : 1 - Math.exp(-3.2 * dt);
    follow = THREE.MathUtils.lerp(follow, (physics.flying ? 4.05 + 1.55 * rush : ready ? 2.8 : 3.05) * desiredZoom, response);
    shoulder = THREE.MathUtils.lerp(shoulder, physics.flying ? 0.24 : 0.64, response);
    fov = THREE.MathUtils.lerp(fov, 54 + rush * 3.2, response);
    if (Math.abs(camera.fov - fov) > 0.03) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    const preferred = follow;
    let safe = clearance(yaw, pitch, preferred);
    let lift = 0;
    if (safe < 2.8) {
      // Search steeper views at the same yaw when a wall blocks the full-body view.
      for (const angle of [0.60, 0.90, 1.14]) {
        if (angle <= pitch) continue;
        const candidate = clearance(yaw, angle, preferred);
        if (candidate > safe) {
          safe = candidate;
          lift = angle - pitch;
          if (safe >= 2.8) break;
        }
      }
    }
    clearancePitch = THREE.MathUtils.lerp(clearancePitch, lift, snap ? 1 : 1 - Math.exp(-5 * dt));
    safe = clearance(yaw, pitch + clearancePitch, preferred);
    distance = Math.min(safe, THREE.MathUtils.lerp(distance, preferred, snap ? 1 : 1 - Math.exp(-3.4 * dt)));
    orbit.copy(direction).multiplyScalar(distance);
    orbit.x += Math.cos(yaw) * shoulder;
    orbit.z -= Math.sin(yaw) * shoulder;
    orbit.add(followError);
    const span = orbit.length();
    if (span > 0.001) {
      shoulderRay.copy(orbit).multiplyScalar(1 / span);
      orbit.multiplyScalar(trace(target, shoulderRay, span) / span);
    }
    camera.position.copy(target).add(orbit);
    focus.copy(followTarget);
    focus.x += Math.cos(yaw) * shoulder * 0.32;
    focus.z -= Math.sin(yaw) * shoulder * 0.32;
    sight.lerp(focus, snap ? 1 : 1 - Math.exp(-14 * dt));
    const maxLag = Math.min(0.4, Math.max(0.015, orbit.length() * 0.18));
    if (sight.distanceToSquared(focus) > maxLag * maxLag) {
      sight.sub(focus).clampLength(0, maxLag).add(focus);
    }
    camera.lookAt(sight);
    camera.updateMatrixWorld();
  }

  return {
    camera, update,
    get yaw() { return yaw; },
    setZoom(value) { desiredZoom = value; },
    orbit(dx, dy, sensitivity) {
      targetYaw -= dx * sensitivity;
      targetPitch = THREE.MathUtils.clamp(targetPitch + dy * sensitivity, -0.12, 1.05);
    },
    reset(heading = 0) {
      yaw = targetYaw = heading;
      pitch = targetPitch = 0.22;
      follow = distance = 3.05 * desiredZoom;
      fov = 54;
      clearancePitch = 0;
    }
  };
}

export async function startCityFlight() {
  const canvas = document.getElementById("city");
  const status = document.getElementById("city-status");
  const altitude = document.getElementById("city-altitude");
  const speed = document.getElementById("city-speed");
  const sensitivity = document.getElementById("city-sensitivity");
  const fullscreen = document.getElementById("city-fullscreen");
  const arena = document.getElementById("city-arena");
  const quality = document.getElementById("city-quality");
  const crowd = document.getElementById("city-crowd");
  const vegetation = document.getElementById("city-vegetation");
  const shadows = document.getElementById("city-shadows");
  const distance = document.getElementById("city-distance");
  const readout = document.getElementById("city-flight-readout");
  const hint = document.getElementById("city-hint");
  const perf = document.getElementById("city-perf");

  const loading = document.getElementById("flight-loading");
  const loadingBar = document.getElementById("loading-progress");
  const loadingStatus = document.getElementById("loading-status");
  const steps = {
    city: [40, "Midtown environment"], armor: [24, "V004 armor and animations"],
    collision: [12, "Building collision"], streets: [8, "Street and traffic data"],
    diff: [3, "Brick color texture"], nor_gl: [3, "Brick normal texture"],
    rough: [3, "Brick roughness texture"], physics: [6, "Flight physics"], scene: [1, "Scene ready"]
  };
  const progress = {};
  function loadProgress(key, value) {
    progress[key] = value;
    loadingBar.value = Object.entries(progress).reduce((sum, [name, fraction]) =>
      sum + steps[name][0] * fraction / 100, 0);
    const pending = Object.keys(steps).find(name => progress[name] !== 1);
    loadingStatus.textContent = pending ? "Loading " + steps[pending][1] : "Midtown ready";
  }

  // Midtown's baked road layers are millimeters apart, even in skyline views.
  const useV3 = arena.dataset.world === "v3";
  const profileMode = useV3 && new URLSearchParams(location.search).get("profile");
  const fixedProfile = profileMode === "720";
  const renderer = new THREE.WebGLRenderer({
    canvas, antialias: true, powerPreference: "high-performance", logarithmicDepthBuffer: !useV3
  });
  renderer.shadowMap.enabled = !useV3;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.91;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x92b2c9);
  scene.fog = new THREE.FogExp2(0x9caeb9, 0.0011);
  scene.add(new THREE.HemisphereLight(0xe2ecfb, 0x8f8271, 1.12));
  const sun = new THREE.DirectionalLight(0xffebd6, 2.55);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 148 });
  sun.shadow.normalBias = 0.025;
  sun.shadow.bias = -0.00012;
  sun.shadow.camera.updateProjectionMatrix();
  scene.add(sun, sun.target);
  const sunOffset = new THREE.Vector3(-45, 35, 32);
  const [midtown, physics, character, collection] = await Promise.all([
    useV3 ? import("./midtown-v3.js").then(({loadMidtownV3}) => loadMidtownV3(scene,renderer,loadProgress))
      : loadAuthoredMidtown(scene, arena.dataset.district, renderer, loadProgress),
    createPlayerPhysics([], useV3 ? 229 : 730, useV3 ? 225 : 495, true).then(value => { loadProgress("physics", 1); return value; }),
    createIronMan(scene, { onProgress(event) {
      if (event.lengthComputable) loadProgress("armor", 0.95 * event.loaded / event.total);
    } }).then(value => { loadProgress("armor", 1); return value; }),
    arena.dataset.player ? fetchArmorCollection(arena).catch(() => null) : null
  ]);
  if (useV3) {
    scene.environment = midtown.daylight;
    scene.environmentIntensity = .37;
    sun.intensity = 2.42;
  } else {
    const room = new RoomEnvironment();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(room, 0.05).texture;
    scene.environmentIntensity = 0.50;
    room.dispose();
    pmrem.dispose();
  }

  const { suit } = character;
  const { spawn } = midtown;
  const chase = createChaseCamera(physics.trace);
  const { camera } = chase;
  const keys = new Set();
  let previousTime = null;
  let accumulator = 0;
  let drag = null;
  let paused = true;
  let activity = null;
  let finishedFlight = null;
  let settleTime = 0;
  let activeMode = "free";
  let combat;
  let encounterTime = 0;
  let storyStep = null;
  let storyAirborne = false;
  const inEncounter = () => activeMode === "combat" || (activeMode === "story" && storyStep === 3);
  let impactTime = 0;
  const downRay = new THREE.Vector3(0,-1,0);
  const roofProbe = new THREE.Vector3();
  const roofAt = (x,z) => 224-physics.trace(roofProbe.set(x,224,z),downRay,224);
  const objective = document.getElementById("flight-objective");
  const marker = new THREE.Mesh(
    new THREE.RingGeometry(LANDING_RADIUS - 0.18, LANDING_RADIUS, 48),
    new THREE.MeshBasicMaterial({ color: 0x9bf3ff, side: THREE.DoubleSide, depthWrite: false })
  );
  marker.rotation.x = -Math.PI / 2;
  marker.position.copy(spawn);
  marker.position.y += 0.06;
  marker.visible = false;
  scene.add(marker);
  let ready = false;
  let aerialFeedback = "";
  let aerialFeedbackTime = 0;
  let frameCount = 0, sampleTime = 0;
  const presets = {
    low: [0.60, 0, 400], medium: [0.78, 1024, 610], high: [1, 1536, 745], ultra: [1.25, 2048, 875]
  };

  let rendered = false;
  let screen = "loading";
  const catalog = JSON.parse(document.getElementById("armor-catalog").textContent);
  const armor = createArmorCollection(arena, catalog, collection, character, renderer, scene.environment);
  const menu = createFlightMenu(arena, {
    onPause(value) {
      paused = value;
      keys.clear();
      drag = null;
      accumulator = 0;
      previousTime = null;
      if (paused) renderer.setAnimationLoop(null);
      else renderer.setAnimationLoop(frame);
    },
    onScreen(next) {
      const leavingSuits = screen === "suits" && next !== "suits";
      screen = next;
      armor.screen(next);
      if (leavingSuits && paused) renderer.render(scene, camera);
    },
    onStart(mode, runId, failed, checkpoint) {
      activeMode = mode;
      combat?.clear();
      encounterTime = impactTime = 0;
      finishedFlight = null;
      settleTime = 0;
      reset();
      marker.visible = mode === "flight";
      activity = mode === "flight" ? createFlightCheck(spawn, runId) : null;
      objective.textContent = activity?.objective || (mode === "training" ? "Practice flight and suit attacks" : "");
      storyStep = mode === "story" ? Math.min(3,checkpoint ?? 0) : null;
      storyAirborne = false;
      if (storyStep !== null) {
        objective.textContent = BLACKOUT_OBJECTIVES[storyStep];
        marker.visible = storyStep === 2;
      }
      if (inEncounter()) beginEncounter();
      if (failed) objective.textContent += " · Offline run";
    }
  });

  function beginEncounter() {
    combat ??= createCityCombat(scene,suit,[],roofAt,(direction,damage)=>{
      physics.knockback(direction,damage*.18);
      impactTime = .35;
    },{trace:physics.trace,boundary:218,blockKey:"KeyG",inputFire:false});
    combat.equip({armor:0,power:0});
    combat.spawn(spawn.x+17,spawn.y+11,18.3,false,"scout");
    combat.spawn(spawn.x+31,spawn.y+15,19.9,false,"assault");
  }

  function applyQuality() {
    const [, defaultShadow, range] = presets[quality.value];
    const shadow = shadows.value === "auto" ? (useV3 ? 0 : defaultShadow) : { off: 0, low: 768, high: 1536 }[shadows.value];
    midtown.setDensity(crowd.value, vegetation.value);
    renderer.shadowMap.enabled = shadow > 0;
    if (shadow && sun.shadow.mapSize.x !== shadow) {
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      sun.shadow.mapSize.set(shadow, shadow);
    }
    midtown.setRange(range);
    midtown.update(physics.current, physics);
    resize();
    if (paused && rendered) renderer.render(scene, camera);
  }

  for (const control of [quality, crowd, vegetation, shadows]) {
    const key = control === quality ? "iron-flight-graphics" : "iron-flight-" + control.id;
    try {
      const saved = localStorage.getItem(key);
      if ([...control.options].some(option => option.value === saved)) control.value = saved;
    } catch {}
    control.addEventListener("change", () => {
      try { localStorage.setItem(key, control.value); } catch {}
      applyQuality();
    });
  }
  distance.addEventListener("input", () => chase.setZoom(Number(distance.value)));

  function reset() {
    physics.reset(spawn.x, spawn.y, spawn.z);
    character.reset();
    ready = false;
    aerialFeedbackTime = 0;
    midtown.update(spawn, physics);
    chase.reset(midtown.heading);
    keys.clear();
    suit.position.copy(spawn);
    suit.rotation.y = midtown.heading || 0;
    chase.update(0, suit.position, physics, true);
  }

  let adaptiveScale = 1, adaptationTime = 0, slowFrames = 0, observedFrames = 0, goodWindows = 0;
  function resize() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    if (fixedProfile) {
      renderer.setPixelRatio(1);
      renderer.setSize(1280,720,false);
      camera.aspect = 1280/720;
      camera.updateProjectionMatrix();
      armor.render();
      return;
    }
    const ratio = Math.min(Math.max(window.devicePixelRatio || 1, 1) * presets[quality.value][0], (useV3 ? 1280 : 2560) / width, (useV3 ? 720 : 1440) / height) * adaptiveScale;
    if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
    if (canvas.width !== Math.floor(width * ratio) || canvas.height !== Math.floor(height * ratio)) {
      renderer.setSize(width, height, false);
    }
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    armor.render();
  }

  document.getElementById("flight-suits").addEventListener("scroll", armor.render);
  new ResizeObserver(resize).observe(canvas);
  window.addEventListener("resize", resize);
  resize();
  document.addEventListener("keydown", event => {
    if (event.code === "Escape" && !event.repeat) {
      event.preventDefault();
      menu.escape();
      return;
    }
    if (paused || !MOVE_KEYS.has(event.code) || event.target.closest?.("a, button, input, select")
      || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    keys.add(event.code);
    if (event.repeat) return;
    if (event.code === "KeyR") menu.restart();
    if (event.code === "KeyQ" && !physics.flying) ready = !ready;
    const activeCombat = inEncounter() ? combat : null;
    if (event.code === "KeyX") activeCombat?.lockTarget(camera);
    const attack = ATTACKS[event.code];
    const aerial = physics.flying && !physics.landing;
    if (attack && !keys.has("KeyG") && (ready || aerial) && (!activeCombat || activeCombat.armor > 0)) character.attack(attack, () => {
      character.fire(attack, physics.trace, activeCombat?.locked, activeCombat?.repulsor);
      if (aerial) {
        aerialFeedback = {left:"Left repulsor fired",right:"Right repulsor fired",dual:"Dual repulsors fired"}[attack];
        aerialFeedbackTime = .58;
      }
      midtown.alertPedestrians(suit.position);
    }, {aerial, atCue:aerial});
    if (event.code === "KeyF") ready = false;
    if (event.code === "KeyF") physics.toggleFlight();
    if (event.code === "Space" && !physics.flying) physics.jump();
  });
  document.addEventListener("keyup", event => keys.delete(event.code));
  window.addEventListener("blur", () => keys.clear());
  document.addEventListener("visibilitychange", () => {
    keys.clear();
    previousTime = null;
    accumulator = 0;
  });

  canvas.addEventListener("pointerdown", event => {
    if (paused || !event.isPrimary || event.button !== 0) return;
    canvas.focus();
    canvas.setPointerCapture(event.pointerId);
    drag = { x: event.clientX, y: event.clientY };
  });
  canvas.addEventListener("pointermove", event => {
    if (!drag || !canvas.hasPointerCapture(event.pointerId)) return;
    chase.orbit(event.clientX - drag.x, event.clientY - drag.y, 0.004 * Number(sensitivity.value));
    drag = { x: event.clientX, y: event.clientY };
  });
  canvas.addEventListener("lostpointercapture", () => { drag = null; });
  sensitivity.disabled = false;
  if (document.fullscreenEnabled) {
    fullscreen.disabled = false;
    fullscreen.addEventListener("click", async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await arena.requestFullscreen();
        canvas.focus();
      } catch (error) {
        console.warn("Fullscreen could not be started", error);
      }
    });
  }

  const profile = (profileMode === "1" || fixedProfile)
    ? (await import("./midtown-live-profile.js")).createMidtownProfile(renderer,perf) : null;

  reset();
  applyQuality();
  if (useV3) {
    midtown.animate(0,suit.position,physics,camera);
    const compileStarted = performance.now();
    await renderer.compileAsync(scene,camera);
    perf.dataset.compileMs = (performance.now()-compileStarted).toFixed(1);
    perf.dataset.assetsMs = midtown.assetMs.toFixed(1);
  }
  renderer.render(scene, camera);
  rendered = true;
  loadProgress("scene", 1);
  if (useV3) perf.dataset.readyMs = performance.now().toFixed(1);
  arena.setAttribute("aria-busy", "false");
  menu.show("main");
  loading.classList.add("departing");
  setTimeout(() => { loading.hidden = true; }, 350);

  function frame(time) {
    if (paused) return;
    profile?.begin(time);
    const cpuStarted = profile ? performance.now() : 0;
    const rawDt = previousTime === null ? 0 : (time - previousTime) / 1000;
    const dt = Math.min(PHYSICS.maxFrame, rawDt);
    previousTime = time;
    midtown.update(physics.current, physics);
    const orbit = Number(keys.has("KeyL")) - Number(keys.has("KeyJ"));
    const tilt = Number(keys.has("KeyK")) - Number(keys.has("KeyI"));
    if (orbit || tilt) chase.orbit(orbit * dt, tilt * dt, 1.75 * Number(sensitivity.value));
    accumulator += dt;
    while (accumulator >= PHYSICS.step) {
      accumulator -= PHYSICS.step;
      physics.tick(keys, chase.yaw, 0);
    }
    suit.position.lerpVectors(physics.previous, physics.current, accumulator / PHYSICS.step);
    physics.takeImpact();
    character.update(dt, physics, { ready, charging: keys.has("KeyE"), autoHeading: true });
    chase.update(dt, suit.position, physics, false, ready);
    if (activeMode === "story" && storyStep < 3) {
      encounterTime += rawDt;
      storyAirborne ||= physics.flying;
      if (blackoutGate(storyStep,spawn,physics,storyAirborne)) {
        menu.advanceStory(storyStep++);
        objective.textContent = BLACKOUT_OBJECTIVES[storyStep];
        marker.visible = storyStep === 2;
        if (inEncounter()) beginEncounter();
      }
    }
    if (inEncounter() && combat.remaining > 0 && combat.armor > 0) {
      encounterTime += rawDt;
      impactTime = Math.max(0,impactTime-dt);
      combat.update(dt,keys,camera);
      const state = combat.targetStatus;
      const count = combat.remaining;
      const lead = activeMode === "story" ? "JARVIS · Hostile network · " : "";
      const encounter = `${lead}${count} ${count === 1 ? "drone" : "drones"} · Armor ${Math.ceil(combat.armor)}% · ${state}`;
      if (objective.textContent !== encounter) objective.textContent = encounter;
      if (combat.remaining === 0 || combat.armor <= 0) {
        const completed = combat.armor > 0;
        if (completed && activeMode === "story") menu.advanceStory(3);
        finishedFlight = {encounter:true,story:activeMode === "story",completed,elapsedMs:Math.round(encounterTime*1000),
          score:completed ? Math.ceil(combat.armor)*10 : 0};
        combat.clear();
        settleTime = .55;
      }
    }
    midtown.animate(dt, suit.position, physics, camera);
    sun.target.position.set(suit.position.x, Math.min(475, Math.max(0, suit.position.y)), suit.position.z);
    sun.position.copy(sun.target.position).add(sunOffset);
    const movement = physics.landing ? "Landing" : physics.flying ? "In flight" : physics.grounded ? (ready ? "Suit ready" : "Grounded") : "Airborne";
    readout.hidden = !physics.flying;
    aerialFeedbackTime = Math.max(0,aerialFeedbackTime-dt);
    const controls = impactTime > 0 ? "Armor hit"
      : aerialFeedbackTime > 0 && physics.flying ? aerialFeedback
      : inEncounter() ? "X lock · G block · F flight · 1/4/5 airborne repulsors"
      : activeMode === "training" && ready ? "E charge · 1–5 attack · Q stand down"
      : physics.flying ? "Space climb · C descend · F land · 1/4/5 repulsors" : "WASD move · F take off · Esc pause";
    if (hint.textContent !== controls) hint.textContent = controls;
    if (status.textContent !== movement) status.textContent = movement;
    const height = "Altitude " + Math.max(0, Math.round(physics.current.y)) + " m";
    if (height !== altitude.textContent) altitude.textContent = height;
    const rate = Math.round(physics.velocity.length() * 3.6) + " km/h";
    if (rate !== speed.textContent) speed.textContent = rate;
    renderer.render(scene, camera);
    if (activity) {
      if (objective.textContent !== activity.objective) objective.textContent = activity.objective;
      const result = activity.update(rawDt, physics);
      if (result) {
        activity = null;
        marker.visible = false;
        objective.textContent = result.completed ? "Landing complete" : "Time expired";
        finishedFlight = result;
        settleTime = result.completed ? 1.1 : 0;
      }
    }
    if (finishedFlight) {
      settleTime -= dt;
      if (settleTime <= 0) {
        menu.complete(finishedFlight);
        finishedFlight = null;
      }
    }
    if (useV3 && !fixedProfile && rawDt > 0) {
      adaptationTime += rawDt;
      observedFrames++;
      if (rawDt > .036) slowFrames++;
      if (adaptationTime >= 3) {
        const stressed = slowFrames/observedFrames > .08 || adaptationTime/observedFrames > .033;
        goodWindows = stressed ? 0 : goodWindows+1;
        const next = stressed ? Math.max(.65,adaptiveScale-.08)
          : goodWindows >= 4 ? Math.min(1,adaptiveScale+.04) : adaptiveScale;
        if (next !== adaptiveScale) { adaptiveScale = next; resize(); }
        adaptationTime = slowFrames = observedFrames = 0;
      }
    }
    profile?.end(time,performance.now()-cpuStarted);
    if (rawDt > 0) { frameCount++; sampleTime += rawDt; }
    if (sampleTime >= 2) {
      const { render, memory } = renderer.info;
      const heap = performance.memory?.usedJSHeapSize;
      perf.textContent = Math.round(frameCount / sampleTime) + " FPS · " +
        (sampleTime * 1000 / frameCount).toFixed(1) + " ms/frame · " + canvas.width + " × " + canvas.height +
        " · " + render.calls + " draws · " + render.triangles.toLocaleString() + " triangles · " +
        memory.geometries + " geometries · " + memory.textures + " textures · " + midtown.activePedestrians + " pedestrians" +
        (heap ? " · " + Math.round(heap / 1048576) + " MiB JS heap" : "");
      frameCount = sampleTime = 0;
    }
  }
}
