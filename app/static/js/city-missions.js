import * as THREE from "three";

const SAVE_KEY = "iron-flight-city-progress-v1";
const MAX_LEVEL = 3;
const MISSIONS = {
  siege: { name: "City Under Siege", reward: 300, duration: 0 },
  rescue: { name: "Rooftop Rescue", reward: 160, duration: 0 },
  invasion: { name: "Drone Invasion", reward: 250, duration: 0 },
  race: { name: "Skyline Sprint", reward: 120, duration: 40 }
};

function loadProgress() {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY));
    const number = (value, max) => Number.isSafeInteger(value) && value >= 0
      ? Math.min(value, max) : 0;
    return {
      credits: number(saved?.credits, Number.MAX_SAFE_INTEGER),
      armor: number(saved?.armor, MAX_LEVEL),
      power: number(saved?.power, MAX_LEVEL),
      boost: number(saved?.boost, MAX_LEVEL)
    };
  } catch {
    return { credits: 0, armor: 0, power: 0, boost: 0 };
  }
}

export function createCityMissions(scene, suit, buildings, combat, resetFlight, canvas) {
  const objective = document.getElementById("city-objective");
  const announcement = document.getElementById("city-announcement");
  const telemetry = document.getElementById("city-combat");
  const navigation = document.getElementById("city-navigation");
  const credits = document.getElementById("city-credits");
  const bossMeter = document.getElementById("city-boss");
  const warning = document.getElementById("city-warning");
  const arena = document.getElementById("city-arena");
  const marker = new THREE.Mesh(
    new THREE.TorusGeometry(1, 0.08, 8, 40),
    new THREE.MeshBasicMaterial({ color: 0x8cffff })
  );
  marker.visible = false;
  scene.add(marker);

  const pad = new THREE.Vector3(0, 0, 0);
  const previousPosition = new THREE.Vector3();
  const projection = new THREE.Vector3();
  const cameraSpace = new THREE.Vector3();
  const course = [
    [-20, 12, -15], [-20, 27, -58], [20, 52, -60],
    [60, 42, -20], [59, 24, 20], [20, 12, 20]
  ].map(point => new THREE.Vector3(...point));

  const roofs = [[0, -40], [40, 0]].map(([x, z]) => {
    const building = buildings.find(b => x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ);
    return new THREE.Vector3(x, building.height, z);
  });
  const training = [[-20, 54, -42], [-20, 53, -15], [0, 27, -14]]
    .map(point => new THREE.Vector3(...point));
  const progress = loadProgress();
  const missionButtons = [...document.querySelectorAll("[data-city-mission]")];
  const upgrades = [...document.querySelectorAll("[data-city-upgrade]")];
  let active = null;
  let selected = "free";
  let step = 0;
  let phase = 0;
  let remainingTime = 0;
  let waypoint = null;
  let outcome = "";
  let lastWarning = "";

  function announce(message) {
    announcement.textContent = message;
    window.IronFlightJarvis?.announce(message);
  }

  function save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(progress));
      return true;
    } catch {
      return false;
    }
  }

  const price = level => 100 + level * 75;

  function refreshMenu() {
    credits.textContent = `${progress.credits} credits`;
    for (const button of upgrades) {
      const kind = button.dataset.cityUpgrade;
      const level = progress[kind];
      button.disabled = Boolean(active) || level >= MAX_LEVEL || progress.credits < price(level);
      const label = button.dataset.label;
      button.textContent = level >= MAX_LEVEL
        ? `${label} · Max level` : `${label} ${level}/${MAX_LEVEL} · ${price(level)} credits`;
    }
    for (const button of missionButtons) {
      button.setAttribute("aria-pressed", String(button.dataset.cityMission === (active || "free")));
    }
  }

  function setWaypoint(position, radius, horizontal) {
    waypoint = position;
    marker.visible = Boolean(position);
    if (!position) return;
    marker.position.copy(position);
    if (horizontal) marker.position.y += 0.12;
    marker.scale.setScalar(radius);
    marker.rotation.set(horizontal ? -Math.PI / 2 : 0, 0, 0);
  }

  function setGate(route, origin) {
    setWaypoint(route[step], 4.5, false);
    marker.lookAt(route[step].clone().multiplyScalar(2).sub(route[step - 1] || origin));
  }

  function spawnWave(wave) {
    const positions = wave === 0
      ? [[-12, 14, -17], [17, 16, -13], [0, 18, -25]]
      : [[-16, 18, 13], [16, 19, 13], [-20, 22, -17], [20, 24, -17]];
    positions.forEach(position => combat.spawn(...position));
  }

  function start(kind) {
    combat.clear();
    combat.equip(progress);
    selected = kind;
    resetFlight(kind === "siege" ? roofs[0] : pad);
    previousPosition.copy(suit.position);
    active = MISSIONS[kind] ? kind : null;
    step = 0;
    phase = 0;
    remainingTime = active ? MISSIONS[active].duration : 0;
    outcome = "";
    setWaypoint(null);
    if (active === "rescue") setWaypoint(roofs[0], 4, true);
    if (active === "race") setGate(course, pad);
    if (active === "siege") {
      phase = -1;
      setGate(training, roofs[0]);
    }
    if (active === "invasion") spawnWave(0);
    announce(active ? `${MISSIONS[active].name} started.` : "Free flight.");
    refreshMenu();
  }

  function finish(success) {
    const mission = MISSIONS[active];
    outcome = success ? `${mission.name} complete. +${mission.reward} credits.`
      : `${mission.name} failed. Select the mission to retry.`;
    if (success) {
      progress.credits += mission.reward;
      if (!save()) outcome += " Rewards could only be saved for this session.";
    }
    active = null;
    combat.clear(success);
    setWaypoint(null);
    announce(outcome);
    refreshMenu();
  }

  function crossGate(route, origin) {
    const center = route[step];
    const position = suit.position.clone().add(new THREE.Vector3(0, 1.15, 0));
    const start = previousPosition.clone().add(new THREE.Vector3(0, 1.15, 0));
    const direction = position.clone().sub(start);
    const normal = center.clone().sub(route[step - 1] || origin).normalize();
    const travel = direction.dot(normal);
    if (travel <= 0) return false;
    const fraction = center.clone().sub(start).dot(normal) / travel;
    return fraction >= 0 && fraction <= 1
      && start.addScaledVector(direction, fraction).distanceTo(center) <= 4.5;
  }

  function indicate(camera, target) {
    navigation.hidden = !target;
    if (!target) return;
    cameraSpace.copy(target).applyMatrix4(camera.matrixWorldInverse);
    projection.copy(target).project(camera);
    const inFront = cameraSpace.z < -0.001;
    const x = inFront ? projection.x : Math.sign(cameraSpace.x || 1);
    const y = inFront ? projection.y : Math.sign(cameraSpace.y || 1);
    const overflow = Math.max(1, Math.abs(x) / 0.86, Math.abs(y) / 0.82);
    navigation.style.left = `${50 + 50 * x / overflow}%`;
    navigation.style.top = `${50 - 50 * y / overflow}%`;
    navigation.textContent = `${Math.round(suit.position.distanceTo(target))} m`;
  }

  function update(dt, grounded, camera) {
    let detail = outcome || "Select a mission or explore the city.";
    if (active === "rescue") {
      const target = roofs[step] || pad;
      if (grounded && Math.abs(target.y - suit.position.y) < 0.5
          && Math.hypot(target.x - suit.position.x, target.z - suit.position.z) <= 4) {
        step++;
        if (step > roofs.length) finish(true);
        else {
          setWaypoint(roofs[step] || pad, 4, true);
          announcement.textContent = step === roofs.length
            ? "Both civilians secured. Return to the launch pad."
            : "Civilian secured. Proceed to the next rooftop.";
        }
      }
      if (active) {
        detail = step === roofs.length ? "Return both civilians to the launch pad"
          : `Land inside the marked rooftop ring · Civilian ${step + 1}/${roofs.length}`;
      }
    } else if (active === "race") {
      remainingTime = Math.max(0, remainingTime - dt);
      if (remainingTime <= 0) finish(false);
      else if (crossGate(course, pad)) {
        step++;
        if (step === course.length) finish(true);
        else setGate(course, pad);
      }
      if (active) detail = `Fly through gate ${step + 1}/${course.length} · ${Math.ceil(remainingTime)} s`;
    } else if (active === "siege" && phase === -1) {
      if (crossGate(training, roofs[0])) {
        step++;
        if (step < training.length) setGate(training, roofs[0]);
        else {
          phase = 0;
          setWaypoint(null);
          spawnWave(0);
          announce("Hostile drones detected. Right-click to lock a target.");
        }
      }
      detail = phase === -1
        ? "Systems online · Press F to take off · Training gate " + (step + 1) + "/3"
        : "Drone attack detected";
    } else if (active === "siege" && phase === 3) {
      const roof = roofs[0];
      if (grounded && Math.abs(suit.position.y - roof.y) < 0.5
          && Math.hypot(suit.position.x - roof.x, suit.position.z - roof.z) <= 4) finish(true);
      detail = "Commander down · Land at the marked rooftop";
    } else if (active === "invasion" || active === "siege") {
      if (combat.armor <= 0) finish(false);
      else if (!combat.remaining) {
        phase++;
        if (phase === 1) {
          spawnWave(1);
          announce("Reinforcement wave incoming.");
        } else if (phase === 2) {
          combat.spawn(0, 21, -22, true);
          announce("Heavy commander incoming. Watch for spread fire and heavy shots.");
        } else if (active === "siege") {
          combat.clear(true);
          setWaypoint(roofs[0], 4, true);
          announce("Commander defeated. Return to the launch rooftop.");
        } else finish(true);
      }
      if (active && phase < 3) {
        const enemy = combat.primary;
        detail = phase === 2
          ? `Heavy Commander · ${Math.ceil(100 * enemy.hp / enemy.maxHp)}% integrity · ${enemy.state}`
          : `Wave ${phase + 1}/2 · ${combat.remaining} drones · ${enemy.state}`;
      }
    }
    if (outcome) detail = outcome;
    if (objective.textContent !== detail) objective.textContent = detail;
    const stats = combat.telemetry();
    if (telemetry.textContent !== stats) telemetry.textContent = stats;
    const health = combat.bossHealth;
    bossMeter.hidden = health === null;
    if (health !== null) bossMeter.querySelector("progress").value = health;
    const threat = combat.incoming ? "Incoming heavy projectile" : active && combat.armorLow ? "Armor critical" : "";
    if (threat !== lastWarning) {
      warning.textContent = threat;
      if (threat) announce(threat);
      lastWarning = threat;
    }
    indicate(camera, waypoint || combat.primary?.mesh.position);
    previousPosition.copy(suit.position);
  }

  for (const button of missionButtons) {
    button.addEventListener("click", () => {
      start(button.dataset.cityMission);
      canvas.focus();
    });
    button.disabled = false;
  }
  for (const button of upgrades) {
    button.addEventListener("click", () => {
      const kind = button.dataset.cityUpgrade;
      const cost = price(progress[kind]);
      if (active || progress[kind] >= MAX_LEVEL || progress.credits < cost) return;
      progress[kind]++;
      progress.credits -= cost;
      const saved = save();
      combat.equip(progress);
      refreshMenu();
      announcement.textContent = `${button.dataset.label} upgraded.${saved ? "" : " Saved for this session only."}`;
      canvas.focus();
    });
  }
  arena.setAttribute("aria-busy", "false");
  combat.equip(progress);
  refreshMenu();
  return {
    update,
    restart() { start(selected); },
    get boostLevel() { return progress.boost; }
  };
}
