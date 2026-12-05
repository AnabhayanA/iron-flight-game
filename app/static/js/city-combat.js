import { buildMidtownDrone } from "./midtown-drone.js";
import * as THREE from "three";

const vector = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const up = vector(0, 1, 0);
const ARMOR_RADIUS = 1.15;

export function createCityCombat(scene, suit, obstacles, roofAt, onDamage, options = {}) {
  const enemies = [];
  const shots = [];
  const projectilePool = [];
  const blasts = [];
  const sphere = new THREE.SphereGeometry(1, 12, 8);
  const body = new THREE.IcosahedronGeometry(1, 1);
  const ring = new THREE.TorusGeometry(1, 0.05, 8, 32);
  const material = color => new THREE.MeshBasicMaterial({ color });
  const blue = material(0x79f5ff);
  const orange = material(0xff743d);
  const red = material(0xff355b);
  const gold = material(0xffe06c);
  const steel = new THREE.MeshStandardMaterial({ color: 0x393747, metalness: 0.5 });
  const shield = new THREE.Mesh(sphere, new THREE.MeshBasicMaterial({
    color: 0x54ceff, transparent: true, opacity: 0.22, depthWrite: false
  }));
  shield.position.y = 1.15;
  shield.scale.setScalar(1.55);
  shield.visible = false;
  suit.add(shield);
  const reticle = new THREE.Mesh(ring, gold);
  reticle.visible = false;
  scene.add(reticle);

  const ray = new THREE.Ray();
  const hit = vector();
  const hitSphere = new THREE.Sphere();
  let lock = null;
  let repulsorCooldown = 0;
  let missileCooldown = 0;
  let rechargeDelay = 0;
  let missiles = 0;
  let maximumArmor = 100;
  let armor = 100;
  let shieldEnergy = 100;
  let shieldExhausted = false;
  let damageMultiplier = 1;

  function discard(items, index, disposeMaterial = false) {
    const [{ mesh }] = items.splice(index, 1);
    scene.remove(mesh);
    if (items === shots) projectilePool.push(mesh);
    if (disposeMaterial) mesh.material.dispose();
  }

  function clear(keepBlasts = false) {
    for (const items of keepBlasts ? [enemies, shots] : [enemies, shots, blasts]) {
      while (items.length) discard(items, items.length - 1, items === blasts);
    }
    lock = null;
    reticle.visible = false;
    shield.visible = false;
  }

  function equip(upgrades) {
    maximumArmor = 100 + upgrades.armor * 25;
    armor = maximumArmor;
    damageMultiplier = 1 + upgrades.power * 0.25;
    missiles = 5 + upgrades.power;
    shieldEnergy = 100;
    shieldExhausted = false;
    rechargeDelay = repulsorCooldown = missileCooldown = 0;
  }

  function spawn(x, y, z, boss = false, type) {
    const model = type ? buildMidtownDrone(type) : null;
    const mesh = model?.mesh ?? new THREE.Group();
    if (!model) {
    const hull = new THREE.Mesh(body, steel);
    hull.scale.set(1.45, 0.55, 1);
    mesh.add(hull);
    const core = new THREE.Mesh(sphere, boss ? red : orange);
    core.position.z = -0.86;
    core.scale.setScalar(0.4);
    mesh.add(core);
    for (const side of [-1, 1]) {
      const pod = new THREE.Mesh(body, boss ? gold : red);
      pod.position.x = side * 1.3;
      pod.scale.set(0.4, 0.26, 0.58);
      mesh.add(pod);
    }
    }
    mesh.position.set(x, Math.max(y, roofAt(x, z) + 3), z);
    if (!model) mesh.scale.setScalar(boss ? 2 : 1);
    scene.add(mesh);
    enemies.push({
      mesh, model, type, home: mesh.position.clone(), boss, radius: boss ? 3 : type === "assault" ? 1.75 : 1.35,
      hp: boss ? 390 : type === "assault" ? 88 : 54, maxHp: boss ? 390 : type === "assault" ? 88 : 54,
      state: "Patrol",
      animationTime: 0, damageTime: 0, telegraph:0,
      elapsed: 0, cooldown: 0, angle: 0, pattern: 0, side: enemies.length % 2 ? -1 : 1
    });
  }

  function wallDistance(origin, direction, limit) {
    if (options.trace) return options.trace(origin,direction,limit);
    ray.set(origin, direction);
    let distance = limit;
    for (const obstacle of obstacles) {
      if (ray.intersectBox(obstacle, hit)) {
        distance = Math.min(distance, origin.distanceTo(hit));
      }
    }
    return distance;
  }

  function visible(from, to) {
    const direction = to.clone().sub(from);
    const distance = direction.length();
    return distance < 0.001 || wallDistance(from, direction.normalize(), distance) >= distance;
  }

  function launch(origin, direction, { hostile = false, missile = false, damage, speed, target = null, visual = true }) {
    const mesh = projectilePool.pop() || new THREE.Mesh(sphere);
    mesh.visible = visual;
    mesh.material = hostile ? red : missile ? gold : blue;
    mesh.rotation.set(0, 0, 0);
    mesh.position.copy(origin);
    mesh.scale.set(missile ? 0.24 : 0.19, missile ? 0.24 : 0.19, missile ? 0.85 : 0.45);
    scene.add(mesh);
    shots.push({ mesh, direction: direction.clone().normalize(), hostile, missile, damage, speed, target, life: 3.5 });
  }

  function explode(position, radius, friendly, damage = 0) {
    const mesh = new THREE.Mesh(sphere, new THREE.MeshBasicMaterial({
      color: friendly ? 0xffb349 : 0xff5961, transparent: true, opacity: 0.55, depthWrite: false
    }));
    mesh.position.copy(position);
    scene.add(mesh);
    blasts.push({ mesh, radius, life: 0.42 });
    if (friendly && damage) {
      for (const enemy of enemies) {
        const target = enemy.mesh.position;
        if (target.distanceTo(position) <= radius + enemy.radius && visible(position, target)) {
          enemy.hp -= damage;
        }
      }
    }
  }

  function lockTarget(camera) {
    if (lock) { lock = null; return; }
    const facing = camera.getWorldDirection(vector());
    const origin = suit.position.clone().add(vector(0, 1.3, 0));
    let best = Infinity;
    lock = null;
    for (const enemy of enemies) {
      const target = enemy.mesh.position;
      const offset = target.clone().sub(origin);
      const distance = offset.length();
      const alignment = facing.dot(offset.normalize());
      const score = distance + (1 - alignment) * 90;
      if (distance <= 77 && (alignment >= .3 || (options.trace && distance < 25)) && score < best && visible(origin, target)) {
        best = score;
        lock = enemy;
      }
    }
  }

  function receiveDamage(damage, direction) {
    if (shield.visible) {
      const absorbed = Math.min(shieldEnergy, damage);
      shieldEnergy -= absorbed;
      damage -= absorbed;
      if (shieldEnergy <= 0) {
        shieldExhausted = true;
        shield.visible = false;
      }
    }
    armor = Math.max(0, armor - damage);
    if (damage > 0) onDamage(direction, damage);
    rechargeDelay = 1;
  }

  function updateShots(dt, player) {
    for (let index = shots.length - 1; index >= 0; index--) {
      const shot = shots[index];
      const position = shot.mesh.position;
      shot.life -= dt;
      if (shot.target && shot.target.hp > 0 && enemies.includes(shot.target)) {
        const toTarget = shot.target.mesh.position.clone().sub(position).normalize();
        shot.direction.lerp(toTarget, 1 - Math.exp(-7 * dt)).normalize();
      }
      const step = shot.speed * dt;
      const limit = wallDistance(position, shot.direction, step);
      ray.set(position, shot.direction);
      let victim = null;
      let travel = limit;
      for (const target of shot.hostile ? [null] : enemies) {
        if (target && target.hp <= 0) continue;
        hitSphere.center.copy(target ? target.mesh.position : player);
        hitSphere.radius = target ? target.radius : ARMOR_RADIUS;
        const impact = hitSphere.containsPoint(position) ? position : ray.intersectSphere(hitSphere, hit);
        if (impact && position.distanceTo(impact) < travel) {
          travel = position.distanceTo(impact);
          victim = target || player;
        }
      }
      position.addScaledVector(shot.direction, travel);
      shot.mesh.quaternion.setFromUnitVectors(vector(0, 0, 1), shot.direction);
      const stopped = victim || travel < step || position.y <= 0;
      if (stopped || shot.life <= 0) {
        if (victim === player) receiveDamage(shot.damage, shot.direction);
        else if (victim) { victim.hp -= shot.damage; victim.damageTime = .22; }
        if (shot.missile) explode(position, 5, !shot.hostile, shot.damage * 0.45);
        else if (victim) explode(position, 0.75, !shot.hostile);
        discard(shots, index);
      }
    }
  }

  function changeState(enemy, state) {
    enemy.state = state;
    enemy.elapsed = 0;
  }

  function updateEnemy(enemy, dt, player) {
    const pos = enemy.mesh.position;
    const offset = player.clone().sub(pos);
    const distance = offset.length();
    const seesPlayer = distance < 58 && visible(pos, player);
    const assault = enemy.type === "assault";
    const range = enemy.boss ? 34 : assault ? 28 : 23;
    enemy.animationTime += dt;
    enemy.damageTime = Math.max(0,enemy.damageTime-dt);
    enemy.elapsed += dt;
    enemy.cooldown = Math.max(0, enemy.cooldown - dt);
    switch (enemy.state) {
      case "Patrol":
        if (seesPlayer) changeState(enemy, "Detect");
        break;
      case "Detect":
        if (!seesPlayer) changeState(enemy, "Patrol");
        else if (enemy.elapsed >= 0.55) changeState(enemy, "Pursue");
        break;
      case "Pursue":
        if (distance > 85) changeState(enemy, "Patrol");
        else if (seesPlayer && distance < range) changeState(enemy, "Attack");
        break;
      case "Attack":
        if (enemy.elapsed > (enemy.boss ? 3.1 : 2.4)) changeState(enemy, "Evade");
        else if (!seesPlayer || distance > range + 7) changeState(enemy, "Pursue");
        break;
      case "Evade":
        if (enemy.elapsed > 1.2) {
          enemy.side *= -1;
          changeState(enemy, distance > 85 ? "Patrol" : "Pursue");
        }
        break;
    }

    let target = pos;
    let speed = enemy.boss || assault ? 10 : 13;
    let bank = 0;
    if (enemy.state === "Patrol") {
      enemy.angle += dt * 0.8;
      target = enemy.home.clone().add(vector(Math.cos(enemy.angle) * 7, 0, Math.sin(enemy.angle) * 7));
    } else if (enemy.state === "Pursue") {
      target = player.clone();
      target.y += seesPlayer ? 2 : 12;
    } else if (enemy.state === "Evade") {
      const lateral = offset.clone().cross(up).normalize().multiplyScalar(enemy.side * 11);
      target = pos.clone().add(lateral).add(vector(0, 4, 0));
      speed *= 1.45;
    } else if (enemy.state === "Attack") {
      const spacing = offset.clone();
      spacing.y = 0;
      target = player.clone().addScaledVector(spacing.normalize(), -range * 0.65);
      target.y += 3;
      if (enemy.model) {
        target.addScaledVector(spacing.cross(up),enemy.side*2.4);
        bank = enemy.side;
        if (seesPlayer && enemy.cooldown<=0) enemy.telegraph += dt;
        else enemy.telegraph=0;
      }
      if (!enemy.cooldown && seesPlayer && (!enemy.model || enemy.telegraph >= (assault ? .52 : .35))) {
        const direction = offset.clone().normalize();
        const pattern = enemy.boss ? enemy.pattern++ % 3 : 0;
        const offsets = pattern === 1 ? [-0.32, -0.16, 0, 0.16, 0.32] : assault ? [-.08,.08] : [0];
        for (const angle of offsets) {
          launch(pos, direction.clone().applyAxisAngle(up, angle), {
            hostile: true, damage: pattern === 2 ? 29 : enemy.boss ? 11 : enemy.model ? (assault ? 5 : 4) : 10,
            speed: pattern === 2 ? 19 : 32, missile: pattern === 2
          });
        }
        enemy.cooldown = pattern === 2 ? 1.25 : enemy.boss ? 0.8 : assault ? 1.45 : 1.25;
        enemy.telegraph=0;
      }
    }
    if (target !== pos) {
      const edge=options.boundary ?? 107;
      target.clamp(vector(-edge, 3, -edge), vector(edge, 88, edge));
      const step = target.clone().sub(pos).clampLength(0, speed * dt);
      const next = pos.clone().add(step);
      const floor = roofAt(next.x, next.z) + enemy.radius;
      if (options.trace && step.lengthSq() > 0) {
        const direction=step.clone().normalize();
        const margin=enemy.radius+.15;
        const side=direction.clone().cross(up).normalize().multiplyScalar(enemy.radius*.75);
        const blocked = [pos,pos.clone().add(side),pos.clone().sub(side)]
          .some(origin=>wallDistance(origin,direction,step.length()+margin)<step.length()+margin);
        if (!blocked && next.y >= floor) pos.copy(next);
        else if (wallDistance(pos,up,margin+speed*dt)>=margin+speed*dt) pos.y+=speed*dt;
      } else if (next.y >= floor) pos.copy(next);
      else pos.y = Math.min(pos.y + speed * dt, floor);
    }
    enemy.model?.animate(enemy.animationTime,bank,Math.min(1,enemy.telegraph*2),enemy.damageTime>0);
    const facing = enemy.state === "Patrol" ? target.clone().sub(pos) : offset;
    if (facing.lengthSq() > 0.01) enemy.mesh.rotation.y = Math.atan2(-facing.x, -facing.z);
  }

  function update(dt, keys, camera) {
    const player = suit.position.clone().add(vector(0, 1.15, 0));
    repulsorCooldown = Math.max(0, repulsorCooldown - dt);
    missileCooldown = Math.max(0, missileCooldown - dt);
    rechargeDelay = Math.max(0, rechargeDelay - dt);
    if (lock && (!enemies.includes(lock) || lock.mesh.position.distanceTo(player) > 90)) lock = null;
    shield.visible = armor > 0 && keys.has(options.blockKey ?? "KeyE") && !shieldExhausted;
    if (shield.visible) {
      shieldEnergy = Math.max(0, shieldEnergy - 22 * dt);
      if (!shieldEnergy) shieldExhausted = true;
    } else if (!rechargeDelay) {
      shieldEnergy = Math.min(100, shieldEnergy + 18 * dt);
      if (shieldEnergy >= 30) shieldExhausted = false;
    }
    if (options.inputFire !== false && armor > 0 && enemies.length && !shield.visible) {
      const direction = lock
        ? lock.mesh.position.clone().sub(player).normalize()
        : camera.getWorldDirection(vector());
      if (keys.has("Fire") && !repulsorCooldown) {
        launch(player, direction, { damage: 19 * damageMultiplier, speed: 72 });
        repulsorCooldown = 0.22;
      }
      if (keys.has("KeyQ") && lock && missiles > 0 && !missileCooldown) {
        launch(player, direction, {
          missile: true, damage: 52 * damageMultiplier, speed: 46, target: lock
        });
        missiles--;
        missileCooldown = 0.85;
      }
    }
    if (armor > 0) enemies.forEach(enemy => updateEnemy(enemy, dt, player));
    updateShots(dt, player);
    for (let index = enemies.length - 1; index >= 0; index--) {
      const enemy = enemies[index];
      if (enemy.hp <= 0) {
        if (lock === enemy) lock = null;
        explode(enemy.mesh.position, enemy.boss ? 9 : 3.3, true);
        discard(enemies, index);
      }
    }
    for (let index = blasts.length - 1; index >= 0; index--) {
      const blast = blasts[index];
      blast.life -= dt;
      if (blast.life <= 0) discard(blasts, index, true);
      else {
        blast.mesh.scale.setScalar(blast.radius * (1 - blast.life / 0.42));
        blast.mesh.material.opacity = blast.life / 0.75;
      }
    }
    reticle.visible = Boolean(lock && visible(player, lock.mesh.position));
    if (reticle.visible) {
      reticle.position.copy(lock.mesh.position);
      reticle.scale.setScalar(lock.radius + 0.55);
      reticle.quaternion.copy(camera.quaternion);
    }
  }

  return {
    spawn, clear, equip, lockTarget, update,
    repulsor(origin,direction) {
      if (armor > 0 && enemies.length) launch(origin,direction,{damage:24,speed:82,visual:false,target:lock});
    },
    get locked() { return lock?.mesh.position; },
    get targetStatus() {
      if (!lock) return "X to lock a drone";
      const name=lock.type === "assault" ? "Assault" : "Scout";
      return `${name} locked · ${Math.ceil(lock.hp/lock.maxHp*100)}% target armor`;
    },
    get remaining() { return enemies.length; },
    get primary() { return lock || enemies.find(enemy => enemy.boss) || enemies[0]; },
    get armor() { return armor; },
    get bossHealth() {
      const boss = enemies.find(enemy => enemy.boss);
      return boss ? boss.hp / boss.maxHp : null;
    },
    get incoming() { return shots.some(shot => shot.hostile && shot.missile); },
    get armorLow() { return armor > 0 && armor / maximumArmor < 0.3; },
    telemetry() {
      return `Armor ${Math.ceil(armor)}/${maximumArmor} · Shield ${Math.ceil(shieldEnergy)}% · Missiles ${missiles}${lock ? " · Locked" : ""}`;
    }
  };
}
