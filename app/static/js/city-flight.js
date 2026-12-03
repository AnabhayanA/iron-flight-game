import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { createPlayerPhysics, PHYSICS } from "./city-physics.js";
import { createArmorAnimator } from "./city-armor.js";
import { buildCity } from "./city-world.js";
import { loadAuthoredMidtown } from "./midtown-authored.js";
import { createSuitEffects } from "./city-suit-effects.js";

const CITY_EDGE = 110;
const SPAWN = new THREE.Vector3(-20, 0, 8);
const MOVE_KEYS = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight",
  "Space", "KeyC", "KeyV", "ShiftLeft", "ShiftRight", "KeyF", "KeyR", "KeyQ", "KeyE", "Digit1", "Digit2", "Digit3", "Digit4", "Digit5"]);
const ATTACKS = { Digit1: "dual", Digit2: "chest", Digit3: "forearm", Digit4: "left", Digit5: "right" };

function createChaseCamera(buildings, trace) {
  const camera = new THREE.PerspectiveCamera(53, 1, 0.055, trace ? 1400 : 280);
  const target = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const hit = new THREE.Vector3();
  const ray = new THREE.Ray();
  const focus = new THREE.Vector3();
  const orbit = new THREE.Vector3();
  const shoulderRay = new THREE.Vector3();
  const sight = new THREE.Vector3();
  const obstacles = buildings.map(({ minX, minZ, maxX, maxZ, height }) => new THREE.Box3(
    new THREE.Vector3(minX - 0.22, -0.22, minZ - 0.22),
    new THREE.Vector3(maxX + 0.22, height + 0.22, maxZ + 0.22)
  ));
  let yaw = 0, pitch = 0.22, targetYaw = 0, targetPitch = pitch, distance = 3.05;
  let desiredZoom = 1, follow = 3.05, shoulder = 0.64, fov = 54;
  let clearancePitch = 0;

  function clearance(angle, elevation, preferred) {
    direction.set(Math.sin(angle) * Math.cos(elevation), Math.sin(elevation), Math.cos(angle) * Math.cos(elevation));
    ray.set(target, direction);
    let available = preferred;
    if (direction.y < 0) available = Math.min(available, (target.y - 0.30) / -direction.y);
    if (trace) available = trace(target, direction, available);
    for (const wall of obstacles) {
      if (wall.containsPoint(target)) continue;
      if (ray.intersectBox(wall, hit)) available = Math.min(available, target.distanceTo(hit) - 0.025);
    }
    return Math.max(0.07, available);
  }

  function update(dt, position, physics, snap = false, ready = false) {
    const blend = snap ? 1 : 1 - Math.exp(-17 * dt);
    yaw += (targetYaw - yaw) * blend;
    pitch += (targetPitch - pitch) * blend;
    target.copy(position);
    target.y += PHYSICS.halfHeight * 1.28;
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
    const span = orbit.length();
    if (trace && span > 0.001) {
      shoulderRay.copy(orbit).multiplyScalar(1 / span);
      orbit.multiplyScalar(trace(target, shoulderRay, span) / span);
    }
    camera.position.copy(target).add(orbit);
    focus.copy(target);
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

function fitModel(asset, parent, targetHeight, rotation) {
  const bounds = new THREE.Box3().setFromObject(asset);
  const center = bounds.getCenter(new THREE.Vector3());
  const height = bounds.max.y - bounds.min.y;
  if (!Number.isFinite(height) || height <= 0) throw new Error("Invalid model bounds");
  const model = new THREE.Group();
  model.add(asset);
  asset.position.sub(new THREE.Vector3(center.x, bounds.min.y, center.z));
  model.rotation.y = rotation;
  model.scale.setScalar(targetHeight / height);
  parent.add(model);
}

export async function startCityFlight(modelUrl, helmetUrl, midtownUrl) {
  const canvas = document.getElementById("city");
  const status = document.getElementById("city-status");
  const altitude = document.getElementById("city-altitude");
  const speed = document.getElementById("city-speed");
  const sensitivity = document.getElementById("city-sensitivity");
  const fullscreen = document.getElementById("city-fullscreen");
  const arena = document.getElementById("city-arena");
  const menu = document.getElementById("city-menu");
  const pause = document.getElementById("city-pause");
  const resume = document.getElementById("city-resume");
  const quality = document.getElementById("city-quality");
  const distance = document.getElementById("city-distance");
  const readout = document.getElementById("city-flight-readout");
  const hint = document.getElementById("city-hint");
  const perf = document.getElementById("city-perf");

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = midtownUrl ? 0.91 : 1.04;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(midtownUrl ? 0x92b2c9 : 0xaec4d0);
  scene.fog = new THREE.FogExp2(midtownUrl ? 0x9caeb9 : 0xaec4d0, midtownUrl ? 0.0011 : 0.007);
  scene.add(new THREE.HemisphereLight(0xe2ecfb, 0x8f8271, midtownUrl ? 1.12 : 1.65));
  const room = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(room, 0.05).texture;
  scene.environmentIntensity = midtownUrl ? 0.50 : 0.20;
  room.dispose();
  pmrem.dispose();

  const sun = new THREE.DirectionalLight(0xffebd6, 2.55);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 148 });
  sun.shadow.normalBias = 0.025;
  sun.shadow.bias = -0.00012;
  sun.shadow.camera.updateProjectionMatrix();
  scene.add(sun, sun.target);
  const sunOffset = midtownUrl ? new THREE.Vector3(-45, 35, 32) : new THREE.Vector3(-20, 52, 17);

  const midtown = midtownUrl ? await loadAuthoredMidtown(scene, midtownUrl, renderer) : null;
  const { solids, buildings } = midtown ? { solids: [], buildings: [] } : buildCity(scene);
  const spawn = midtown?.spawn || SPAWN;
  const loader = new GLTFLoader();
  const [physics, { scene: armor, animations }, helmet] = await Promise.all([
    createPlayerPhysics(solids, midtown?.edge || CITY_EDGE, midtown ? 495 : 90, Boolean(midtown)),
    loader.loadAsync(modelUrl),
    helmetUrl ? loader.loadAsync(helmetUrl) : null
  ]);

  if (helmet) {
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.40, 0.48, 1.06, 24),
      new THREE.MeshStandardMaterial({ color: 0x343b45, roughness: 0.7 }));
    pedestal.position.set(spawn.x + 1.15, 0.53, spawn.z + 0.45);
    pedestal.castShadow = true;
    scene.add(pedestal);
    const display = new THREE.Group();
    display.position.set(pedestal.position.x, 1.06, pedestal.position.z);
    fitModel(helmet.scene, display, 0.53, 0);
    scene.add(display);
  }

  const suit = new THREE.Group();
  const alignment = new THREE.Group();
  // The authored suits face +Z, while the city controller moves toward -Z.
  fitModel(armor, alignment, PHYSICS.halfHeight * 2, Math.PI);
  suit.add(alignment);
  const armorMaterials = new Set();
  armor.traverse(node => {
    if (node.isMesh) {
      if (node.isSkinnedMesh) node.frustumCulled = false;
      node.castShadow = true;
      node.receiveShadow = true;
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) armorMaterials.add(material);
    }
  });
  for (const material of armorMaterials) {
    // These untextured export materials lack authored tangent data. Keep the
    // lacquer, clearcoat, and metal values and use an isotropic highlight.
    if (material.isMeshPhysicalMaterial) material.anisotropy = 0;
  }
  const animate = createArmorAnimator(armor, alignment, animations);
  const effects = createSuitEffects(armor, scene);
  scene.add(suit);

  const chase = createChaseCamera(buildings, midtown ? physics.trace : null);
  const { camera } = chase;
  const keys = new Set();
  let previousTime = null;
  let accumulator = 0;
  let drag = null;
  let paused = false;
  let ready = false;
  let frameCount = 0, sampleTime = 0;
  const presets = {
    low: [0.60, 0, 400], medium: [0.78, 1024, 610], high: [1, 1536, 745], ultra: [1.25, 2048, 875]
  };

  function setPaused(value) {
    paused = value;
    canvas.inert = value;
    menu.hidden = !value;
    keys.clear();
    accumulator = 0;
    previousTime = null;
    if (value) resume.focus();
    else canvas.focus();
  }

  function applyQuality() {
    const [, shadow, range] = presets[quality.value];
    renderer.shadowMap.enabled = shadow > 0;
    if (shadow && sun.shadow.mapSize.x !== shadow) {
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      sun.shadow.mapSize.set(shadow, shadow);
    }
    midtown?.setRange(range);
    midtown?.update(physics.current, physics);
    resize();
    if (paused) renderer.render(scene, camera);
  }

  pause.addEventListener("click", () => setPaused(true));
  resume.addEventListener("click", () => setPaused(false));
  quality.addEventListener("change", applyQuality);
  distance.addEventListener("input", () => chase.setZoom(Number(distance.value)));

  function reset() {
    physics.reset(spawn.x, spawn.y, spawn.z);
    animate.reset();
    effects.reset();
    ready = false;
    midtown?.update(spawn, physics);
    chase.reset(midtown?.heading);
    keys.clear();
    suit.position.copy(spawn);
    suit.rotation.y = midtown?.heading || 0;
    chase.update(0, suit.position, physics, true);
  }

  function resize() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const ratio = Math.min(Math.max(window.devicePixelRatio || 1, 1) * presets[quality.value][0], 2560 / width, 1440 / height);
    if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
    if (canvas.width !== Math.floor(width * ratio) || canvas.height !== Math.floor(height * ratio)) {
      renderer.setSize(width, height, false);
    }
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  new ResizeObserver(resize).observe(canvas);
  window.addEventListener("resize", resize);
  resize();
  document.addEventListener("keydown", event => {
    if (event.code === "Escape" && !event.repeat) {
      event.preventDefault();
      setPaused(!paused);
      return;
    }
    if (paused || !MOVE_KEYS.has(event.code) || event.target.closest?.("a, button, input, select")
      || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    keys.add(event.code);
    if (event.repeat) return;
    if (event.code === "KeyR") reset();
    if (event.code === "KeyQ" && !physics.flying) ready = !ready;
    const attack = ATTACKS[event.code];
    if (ready && attack) animate.attack(attack, () => effects.fire(attack, suit.rotation.y, physics.trace));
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
    if (!event.isPrimary || event.button !== 0) return;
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

  reset();
  applyQuality();
  pause.disabled = false;
  arena.setAttribute("aria-busy", "false");
  renderer.setAnimationLoop(time => {
    if (paused) return;
    const rawDt = previousTime === null ? 0 : (time - previousTime) / 1000;
    const dt = Math.min(PHYSICS.maxFrame, rawDt);
    previousTime = time;
    midtown?.update(physics.current, physics);
    accumulator += dt;
    while (accumulator >= PHYSICS.step) {
      accumulator -= PHYSICS.step;
      physics.tick(keys, chase.yaw, 0);
    }
    suit.position.lerpVectors(physics.previous, physics.current, accumulator / PHYSICS.step);
    animate(dt, suit, physics, ready && keys.has("KeyE"));
    midtown?.animate(dt, suit.position);
    chase.update(dt, suit.position, physics, false, ready);
    effects(dt, physics, ready, keys.has("KeyE"), alignment.rotation.z);
    sun.target.position.set(suit.position.x, Math.min(midtown ? 475 : 43, Math.max(0, suit.position.y)), suit.position.z);
    sun.position.copy(sun.target.position).add(sunOffset);
    const movement = physics.landing ? "Landing" : physics.flying ? "In flight" : physics.grounded ? (ready ? "Suit ready" : "Grounded") : "Airborne";
    readout.hidden = !physics.flying;
    const controls = physics.flying ? "WASD steer · Shift boost · V precision · Space climb · C descend · F land"
      : ready ? "Hold E charge · 1 Dual · 2 Chest · 3 Forearm · 4 Left · 5 Right · Q stand down" : "WASD move · Drag to look · F take off · Q suit ready";
    if (hint.textContent !== controls) hint.textContent = controls;
    if (status.textContent !== movement) status.textContent = movement;
    const height = "Altitude " + Math.max(0, Math.round(physics.current.y)) + " m";
    if (height !== altitude.textContent) altitude.textContent = height;
    const rate = Math.round(physics.velocity.length() * 3.6) + " km/h";
    if (rate !== speed.textContent) speed.textContent = rate;
    renderer.render(scene, camera);
    if (rawDt > 0) { frameCount++; sampleTime += rawDt; }
    if (sampleTime >= 2) {
      const { render, memory } = renderer.info;
      const heap = performance.memory?.usedJSHeapSize;
      perf.textContent = Math.round(frameCount / sampleTime) + " FPS · " +
        (sampleTime * 1000 / frameCount).toFixed(1) + " ms/frame · " + canvas.width + " × " + canvas.height +
        " · " + render.calls + " draws · " + render.triangles.toLocaleString() + " triangles · " +
        memory.geometries + " geometries · " + memory.textures + " textures" +
        (heap ? " · " + Math.round(heap / 1048576) + " MiB JS heap" : "");
      frameCount = sampleTime = 0;
    }
  });
}
