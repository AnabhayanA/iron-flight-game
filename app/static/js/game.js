
"use strict";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const W = canvas.width;
const H = canvas.height;
const TAU = Math.PI * 2;
const keys = new Set();

const ui = {
  armor: document.getElementById("armor-fill"),
  value: document.getElementById("armor-value"),
  kills: document.getElementById("kills-value"),
  dash: document.getElementById("dash-value")
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rnd = (a, b) => a + Math.random() * (b - a);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const hash = n => {
  const x = Math.sin(n * 127.1 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};

let hero, drones, shots, missiles, enemyShots, particles, texts;
let boss, kills, spawnTimer, shootTimer, missileTimer;
let shake, state, elapsed, bossWarning, cameraX;

function box(x, y, w, h, color, outline = null, sw = 2) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
  if (outline) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = sw;
    ctx.strokeRect(x, y, w, h);
  }
}

function disk(x, y, r, color, outline = null, sw = 2) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = color;
  ctx.fill();
  if (outline) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = sw;
    ctx.stroke();
  }
}

function poly(points, color, outline = "#10152b", sw = 2) {
  ctx.beginPath();
  points.forEach(([x, y], i) => {
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  if (outline) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = sw;
    ctx.lineJoin = "round";
    ctx.stroke();
  }
}

function line(x, y, x2, y2, color, sw = 2) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x2, y2);
  ctx.strokeStyle = color;
  ctx.lineWidth = sw;
  ctx.lineCap = "round";
  ctx.stroke();
}

function words(message, x, y, size, color = "#fff") {
  ctx.save();
  ctx.font = `900 ${size}px Impact, "Arial Black", sans-serif`;
  ctx.textAlign = "center";
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(3, size * .11);
  ctx.strokeStyle = "#10152b";
  ctx.strokeText(message, x, y);
  ctx.fillStyle = color;
  ctx.fillText(message, x, y);
  ctx.restore();
}

function burst(x, y, color, count = 15, power = 190) {
  for (let i = 0; i < count; i++) {
    const angle = rnd(0, TAU);
    const speed = rnd(35, power);
    const life = rnd(.2, .65);
    particles.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life,
      max: life,
      size: rnd(2, 5),
      color
    });
  }
}

function popup(message, x, y, color = "#ffe05c") {
  texts.push({ message, x, y, color, life: .8 });
}

function reset() {
  window.ironMan.reset();
  hero = {
    x: 180, y: 265,
    vx: 0, vy: 0,
    hp: 100, face: 1,
    inv: 0, dash: 0, dashTime: 0,
    aim: 0, recoil: 0, flash: 0,
    arm: 0, tilt: 0
  };

  drones = [];
  shots = [];
  missiles = [];
  enemyShots = [];
  particles = [];
  texts = [];
  boss = null;
  kills = 0;
  spawnTimer = 1;
  shootTimer = 0;
  missileTimer = 0;
  shake = 0;
  elapsed = 0;
  bossWarning = 0;
  cameraX = 0;
  state = "playing";
  keys.clear();
  updateHUD();
}

function updateHUD() {
  ui.value.textContent = `${Math.ceil(hero.hp)}%`;
  ui.armor.style.width = `${hero.hp}%`;
  ui.armor.style.background =
    hero.hp > 50 ? "#39d58a" :
    hero.hp > 25 ? "#ffd347" : "#f04d4c";

  ui.kills.textContent = boss
    ? `BOSS ${Math.ceil(boss.hp)}%`
    : `${kills}/5`;

  ui.dash.textContent =
    hero.dash <= 0 ? "READY" : `${hero.dash.toFixed(1)}s`;
}

function spawnDrone() {
  if (kills >= 5 || drones.length >= 3) return;

  const fast = Math.random() < .3;
  drones.push({
    x: W + 45,
    y: rnd(145, H - 115),
    hp: fast ? 2 : 3,
    r: fast ? 21 : 26,
    speed: fast ? 140 : 95,
    fire: rnd(1.1, 2.1),
    phase: rnd(0, TAU),
    fast,
    flash: 0
  });
}

function spawnBoss() {
  if (boss || kills < 5) return;

  boss = {
    x: W + 135,
    y: 265,
    hp: 100,
    r: 75,
    phase: 0,
    fire: 1.7,
    flash: 0
  };

  drones = [];
  enemyShots = [];
  bossWarning = 3;
  shake = 12;
}

function palm() {
  const a = hero.arm;
  return {
    x: hero.x + hero.face * (44 + a * 21 - hero.recoil * 6),
    y: hero.y + 10 - a * 35
  };
}

function shoot() {
  if (state !== "playing" || shootTimer > 0) return;

  shootTimer = .18;
  hero.aim = .35;
  hero.arm = 1;
  hero.flash = .13;
  window.ironMan.attack("right");
  hero.recoil = 1;

  const p = palm();

  shots.push({
    x: p.x + hero.face * 13,
    y: p.y,
    vx: hero.face * 800,
    r: 9,
    life: 1.5
  });

  burst(p.x, p.y, "#86f5ff", 8, 120);
  shake = Math.max(shake, 2);
}

function missile() {
  if (state !== "playing" || missileTimer > 0) return;

  missileTimer = 3.5;

  const target = boss || drones.reduce((best, d) => {
    if (!best || dist(hero, d) < dist(hero, best)) return d;
    return best;
  }, null);

  missiles.push({
    x: hero.x + hero.face * 20,
    y: hero.y - 32,
    vx: hero.face * 330,
    vy: -100,
    angle: hero.face === 1 ? 0 : Math.PI,
    target,
    life: 4,
    trail: []
  });

  window.ironMan.attack("forearm");
  burst(hero.x, hero.y - 32, "#ffd05e", 12, 145);
  popup("MISSILE!", hero.x, hero.y - 100);
}

function dash() {
  if (state !== "playing" || hero.dash > 0) return;

  hero.dash = 2.4;
  hero.dashTime = .19;
  hero.inv = Math.max(hero.inv, .25);

  if (keys.has("a") || keys.has("arrowleft")) hero.face = -1;
  if (keys.has("d") || keys.has("arrowright")) hero.face = 1;

  hero.vx = hero.face * 870;
  burst(hero.x, hero.y, "#6eeaff", 25, 280);
  popup("BOOST!", hero.x, hero.y - 105, "#83f6ff");
}

function hurt(amount) {
  if (state !== "playing" || hero.inv > 0) return;

  hero.hp = Math.max(0, hero.hp - amount);
  hero.inv = .75;
  shake = 9;
  burst(hero.x, hero.y, "#ff6c56", 20, 230);
  popup("HIT!", hero.x, hero.y - 95, "#ff6868");

  if (hero.hp <= 0) {
    state = "lost";
    burst(hero.x, hero.y, "#ffcf50", 55, 340);
  }
}

function damageEnemy(target, amount) {
  if (!target || target.hp <= 0) return;

  target.hp = Math.max(0, target.hp - amount);
  target.flash = .12;
  burst(target.x, target.y, "#8af4ff", 9, 130);

  if (target.hp > 0) return;

  shake = 8;
  burst(target.x, target.y, "#ffd14f", 36, 300);
  burst(target.x, target.y, "#f4564d", 18, 220);
  popup("KABOOM!", target.x, target.y - 55);

  if (target === boss) {
    state = "won";
    boss = null;
    enemyShots = [];
    burst(W - 170, H / 2, "#fff0a0", 55, 400);
  } else {
    kills++;
    drones = drones.filter(d => d.hp > 0);
    if (kills >= 5) spawnBoss();
  }
}

function fireEnemy(x, y, speed, offset = 0) {
  const a = Math.atan2(hero.y - y, hero.x - x) + offset;
  enemyShots.push({
    x, y,
    vx: Math.cos(a) * speed,
    vy: Math.sin(a) * speed,
    r: 7,
    life: 4
  });
}

function updateHero(dt) {
  let dx = Number(keys.has("d") || keys.has("arrowright")) -
           Number(keys.has("a") || keys.has("arrowleft"));
  let dy = Number(keys.has("s") || keys.has("arrowdown")) -
           Number(keys.has("w") || keys.has("arrowup"));

  const length = Math.hypot(dx, dy) || 1;
  dx /= length;
  dy /= length;

  if (dx) hero.face = dx;

  hero.inv = Math.max(0, hero.inv - dt);
  hero.dash = Math.max(0, hero.dash - dt);
  hero.dashTime = Math.max(0, hero.dashTime - dt);
  hero.aim = Math.max(0, hero.aim - dt);
  hero.flash = Math.max(0, hero.flash - dt);
  hero.recoil = Math.max(0, hero.recoil - dt * 7);
  shootTimer = Math.max(0, shootTimer - dt);
  missileTimer = Math.max(0, missileTimer - dt);

  const targetArm = hero.aim > 0 || keys.has(" ") ? 1 : 0;
  hero.arm += (targetArm - hero.arm) * Math.min(1, dt * 16);

  if (hero.dashTime <= 0) {
    const friction = Math.exp(-6 * dt);
    hero.vx = (hero.vx + dx * 1400 * dt) * friction;
    hero.vy = (hero.vy + dy * 1400 * dt) * friction;
  }

  window.ironMan.moveAlong(hero, "x", hero.vx * dt, 75, W - 85);
  window.ironMan.moveAlong(hero, "y", hero.vy * dt, 125, H - 115);

  const desiredTilt = clamp(hero.vx / 950, -.14, .14);
  hero.tilt += (desiredTilt - hero.tilt) * Math.min(1, dt * 8);

  if (keys.has(" ")) shoot();

  if (hero.dashTime > 0) {
    burst(hero.x - hero.face * 25, hero.y + 22,
      "#70ecff", 2, 100);
  }

  cameraX += (Math.abs(hero.vx) * .18 + 16) * dt;
}

function updateDrones(dt) {
  if (!boss && kills < 5) {
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnDrone();
      spawnTimer = rnd(1.4, 2.1);
    }
  }

  for (const d of drones) {
    d.phase += dt * (d.fast ? 4 : 2);
    d.flash = Math.max(0, d.flash - dt);

    if (d.x > W - 150) {
      d.x -= d.speed * dt;
    } else {
      const targetX = clamp(hero.x + 190, 245, W - 110);
      d.x += clamp(targetX - d.x, -90, 90) * dt;
    }

    const desiredY =
      hero.y + Math.sin(d.phase) * (d.fast ? 75 : 45);

    d.y += clamp(desiredY - d.y, -110, 110) * dt;
    d.y = clamp(d.y, 125, H - 95);

    d.fire -= dt;
    if (d.fire <= 0) {
      d.fire = rnd(1.2, 2.2);
      fireEnemy(d.x, d.y, d.fast ? 300 : 250);
    }

    if (dist(hero, d) < d.r + 25) hurt(14);
  }
}

function updateBoss(dt) {
  if (!boss) return;

  boss.phase += dt;
  boss.flash = Math.max(0, boss.flash - dt);

  if (boss.x > W - 165) boss.x -= 100 * dt;
  boss.y = 265 + Math.sin(boss.phase * 1.3) * 100;
  boss.fire -= dt;

  if (boss.fire <= 0) {
    boss.fire = 1.3;
    for (const offset of [-.23, 0, .23]) {
      fireEnemy(boss.x - 50, boss.y, 300, offset);
    }
    burst(boss.x - 50, boss.y, "#ff7373", 9, 120);
  }

  if (dist(hero, boss) < boss.r + 25) hurt(22);
}

function updateShots(dt) {
  for (const s of shots) {
    const oldX = s.x;
    s.x += s.vx * dt;
    s.life -= dt;

    const targets = boss ? [boss] : drones.slice();

    for (const target of targets) {
      if (s.life <= 0 || target.hp <= 0) continue;

      if (
        target.x + target.r >= Math.min(oldX, s.x) &&
        target.x - target.r <= Math.max(oldX, s.x) &&
        Math.abs(target.y - s.y) < target.r + s.r
      ) {
        s.life = 0;
        damageEnemy(target, target === boss ? 4 : 1);
        break;
      }
    }
  }

  shots = shots.filter(s =>
    s.life > 0 && s.x > -40 && s.x < W + 40);
}

function updateMissiles(dt) {
  for (const m of missiles) {
    m.life -= dt;

    if (!m.target || m.target.hp <= 0) {
      m.target = boss ||
        drones.find(d => d.hp > 0) || null;
    }

    if (m.target) {
      const a = Math.atan2(
        m.target.y - m.y, m.target.x - m.x
      );
      const blend = Math.min(1, dt * 5);
      m.vx += (Math.cos(a) * 430 - m.vx) * blend;
      m.vy += (Math.sin(a) * 430 - m.vy) * blend;
    }

    m.x += m.vx * dt;
    m.y += m.vy * dt;
    m.angle = Math.atan2(m.vy, m.vx);

    m.trail.push({ x: m.x, y: m.y });
    if (m.trail.length > 15) m.trail.shift();

    if (m.target && m.target.hp > 0 &&
        dist(m, m.target) < m.target.r + 10) {
      m.life = 0;
      damageEnemy(m.target, m.target === boss ? 22 : 3);
      burst(m.x, m.y, "#ffbb52", 27, 250);
      shake = 9;
    }
  }

  missiles = missiles.filter(m =>
    m.life > 0 &&
    m.x > -60 && m.x < W + 60 &&
    m.y > -60 && m.y < H + 60);
}

function updateEnemyShots(dt) {
  for (const s of enemyShots) {
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.life -= dt;

    if (dist(s, hero) < s.r + 25) {
      s.life = 0;
      hurt(boss ? 12 : 10);
    }
  }

  enemyShots = enemyShots.filter(s =>
    s.life > 0 &&
    s.x > -30 && s.x < W + 30 &&
    s.y > -30 && s.y < H + 30);
}

function updateEffects(dt) {
  for (const p of particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= Math.exp(-2 * dt);
    p.vy *= Math.exp(-2 * dt);
    p.life -= dt;
  }
  particles = particles.filter(p => p.life > 0);

  for (const t of texts) {
    t.y -= 37 * dt;
    t.life -= dt;
  }
  texts = texts.filter(t => t.life > 0);

  shake = Math.max(0, shake - 30 * dt);
}

function update(dt) {
  elapsed += dt;
  updateEffects(dt);

  if (state !== "playing") return;

  bossWarning = Math.max(0, bossWarning - dt);

  updateHero(dt);
  updateDrones(dt);
  updateBoss(dt);
  updateShots(dt);

  if (state === "playing") updateMissiles(dt);
  if (state === "playing") updateEnemyShots(dt);

  updateHUD();
}

// Premium comic environment: bright, layered, and readable.
function background(t) {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#3986c6");
  sky.addColorStop(.62, "#91d9ee");
  sky.addColorStop(1, "#ffcc83");
  box(0, 0, W, H, sky);

  // Soft sun halo.
  const halo = ctx.createRadialGradient(
    772, 150, 25, 772, 150, 220
  );
  halo.addColorStop(0, "rgba(255,240,171,.85)");
  halo.addColorStop(1, "rgba(255,240,171,0)");
  box(0, 0, W, H, halo);

  disk(772, 150, 64, "#ffe17a", "#263452", 4);
  disk(772, 150, 49, "#ffefac");

  // Controlled halftone texture in the sky.
  for (let y = 15; y < 300; y += 19) {
    for (let x = 15; x < W; x += 19) {
      disk(x, y, 1.25, "rgba(22,40,75,.12)");
    }
  }

  // Distant skyline.
  const far = cameraX * .16;
  for (let i = -2; i < 25; i++) {
    const x = i * 48 - (far % 48);
    const h = 100 + hash(i + 60) * 135;
    box(x, H - h, 44, h, "#83a8c3");
  }

  // Midground skyline.
  const mid = cameraX * .42;
  for (let i = -2; i < 19; i++) {
    const x = i * 65 - (mid % 65);
    const h = 135 + hash(i + 80) * 185;
    const y = H - h;

    box(x, y, 61, h,
      i % 3 === 0 ? "#3c567f" : "#4b6990",
      "#253450", 2);

    for (let wy = y + 16; wy < H - 10; wy += 23) {
      for (let wx = x + 10; wx < x + 54; wx += 18) {
        if (hash(i * 700 + wy * 9 + wx) > .35) {
          box(wx, wy, 8, 11, "#ffe8a5");
        }
      }
    }
  }

  // Foreground skyline.
  const near = cameraX * .85;
  for (let i = -2; i < 11; i++) {
    const x = i * 116 - (near % 116);
    const h = 105 + hash(i + 140) * 165;
    const y = H - h;

    box(x, y, 108, h,
      i % 2 ? "#25385e" : "#30466e",
      "#101a34", 3);

    box(x + 7, y + 6, 4, h - 6, "#4c6790");

    for (let wy = y + 18; wy < H - 10; wy += 24) {
      for (let wx = x + 20; wx < x + 98; wx += 22) {
        const lit = hash(i * 1300 + wy * 7 + wx) > .42;
        box(wx, wy, 10, 12,
          lit ? "#ffd48a" : "#405b80");
      }
    }
  }

  box(0, H - 29, W, 29, "#152440");
  box(0, H - 29, W, 5, "#101a34");

  // Sparse movement streaks.
  const speed = Math.abs(hero.vx) / 870;
  if (speed > .18) {
    ctx.save();
    ctx.globalAlpha = speed * .5;
    for (let i = 0; i < 8; i++) {
      const x = (hash(i + 10) * W + elapsed * 130) % W;
      const y = 155 + hash(i + 90) * 270;
      line(x, y, x + 45 + speed * 60, y, "#fff", 2);
    }
    ctx.restore();
  }
}

// Sleek red-and-gold armor with metallic highlights.
function drawHero(t) {
  if (hero.inv > 0 && Math.floor(t / 75) % 2 === 0) return;
  window.ironMan.draw(ctx, hero, t, hero.dashTime > 0, 214, hero.aim > 0 && !hero.flash);
}

function drawDrone(d, t) {
  ctx.save();
  ctx.translate(d.x, d.y + Math.sin(t*.005+d.phase)*3);

  const metal = d.fast ? "#77568b" : "#58677e";

  line(-35,-8,-12,-8,"#10152b",5);
  line(12,-8,35,-8,"#10152b",5);

  disk(-35,-8,10,"#58d9ed","#10152b",3);
  disk(35,-8,10,"#58d9ed","#10152b",3);

  poly([[-26,-15],[-14,-25],[14,-25],
    [26,-15],[26,15],[14,25],[-14,25],[-26,15]],
    d.flash>0?"#fff":metal,"#10152b",4);

  poly([[-18,-12],[18,-12],[14,14],[-14,14]],
    "#303d58");

  ctx.save();
  ctx.shadowColor = "#ff5867";
  ctx.shadowBlur = 14;
  disk(0,0,11,"#f34c57","#10152b",3);
  disk(0,0,5,"#ffb0a2");
  ctx.restore();

  for (let i=0; i<d.hp; i++) {
    box(-14+i*11,-38,8,4,"#ff6565");
  }

  ctx.restore();
}

function drawBoss() {
  if (!boss) return;

  ctx.save();
  ctx.translate(boss.x, boss.y);

  poly([[-100,-20],[-50,-48],[-25,-25],
    [-40,35],[-100,55]],"#495575","#10152b",5);

  poly([[100,-20],[50,-48],[25,-25],
    [40,35],[100,55]],"#495575","#10152b",5);

  for (const x of [-85,85]) {
    disk(x,15,21,"#233454","#10152b",4);
    ctx.save();
    ctx.shadowColor="#6deaff";
    ctx.shadowBlur=17;
    disk(x,15,12,"#62eaff");
    ctx.restore();
  }

  poly([[-55,-55],[-20,-75],[20,-75],
    [55,-55],[65,15],[40,65],
    [-40,65],[-65,15]],
    boss.flash>0?"#fff":"#a22d45","#10152b",5);

  poly([[-38,-43],[38,-43],[46,20],
    [24,48],[-24,48],[-46,20]],"#303d58");

  poly([[-33,-62],[-13,-72],[13,-72],
    [33,-62],[20,-48],[-20,-48]],"#e6b74d");

  ctx.save();
  ctx.shadowColor="#ff5366";
  ctx.shadowBlur=23;
  disk(0,0,26,"#ff5965","#10152b",5);
  disk(0,0,14,"#ffd0aa");
  disk(0,0,7,"#fff");
  ctx.restore();

  ctx.restore();

  // Boss health bar stays below the normal top HUD.
  box(W/2-190,103,380,20,"#10152b");
  box(W/2-186,107,372*(boss.hp/100),12,"#ff5366");
  words("OMEGA DRONE",W/2,97,23,"#ffe15c");
}

function drawProjectiles() {
  for (const s of shots) {
    ctx.save();
    ctx.shadowColor="#56edff";
    ctx.shadowBlur=19;
    disk(s.x,s.y,13,"rgba(66,231,255,.3)");
    disk(s.x,s.y,9,"#42e7ff","#10152b",2);
    disk(s.x,s.y,4,"#fff");
    ctx.restore();

    line(s.x-Math.sign(s.vx)*36,s.y,
      s.x-Math.sign(s.vx)*12,s.y,"#a1f9ff",5);
  }

  for (const m of missiles) {
    m.trail.forEach((p,i) => {
      ctx.save();
      ctx.globalAlpha=(i+1)/m.trail.length*.8;
      disk(p.x,p.y,2+i*.3,
        i%2?"#ff9950":"#ffe3a3");
      ctx.restore();
    });

    ctx.save();
    ctx.translate(m.x,m.y);
    ctx.rotate(m.angle);

    poly([[-13,-5],[7,-5],[15,0],
      [7,5],[-13,5]],"#d9e0e8","#10152b",2);
    poly([[-11,-5],[-17,-11],[-6,-5]],"#f04d4c");
    poly([[-11,5],[-17,11],[-6,5]],"#f04d4c");
    poly([[-14,-4],[-25,0],[-14,4]],"#ffc05e",null);

    ctx.restore();
  }

  for (const s of enemyShots) {
    ctx.save();
    ctx.shadowColor="#ff5366";
    ctx.shadowBlur=14;
    disk(s.x,s.y,8,"#ff5366","#10152b",2);
    disk(s.x,s.y,3,"#ffe5a4");
    ctx.restore();
  }
}

function drawEffects() {
  for (const p of particles) {
    ctx.save();
    ctx.globalAlpha=clamp(p.life/p.max,0,1);
    disk(p.x,p.y,p.size,p.color);
    ctx.restore();
  }

  for (const t of texts) {
    ctx.save();
    ctx.globalAlpha=clamp(t.life/.8,0,1);
    words(t.message,t.x,t.y,29,t.color);
    ctx.restore();
  }
}

function drawTarget() {
  const target = boss || drones.reduce((best,d) => {
    if (!best || dist(hero,d)<dist(hero,best)) return d;
    return best;
  },null);

  if (!target || state!=="playing") return;

  const r=target.r+12;
  ctx.save();
  ctx.strokeStyle="rgba(110,244,255,.75)";
  ctx.lineWidth=2;
  ctx.setLineDash([12,8]);
  ctx.strokeRect(target.x-r,target.y-r,r*2,r*2);
  ctx.setLineDash([]);
  ctx.restore();
}

function drawCombatHUD() {
  // Missile cooldown.
  box(16,H-72,180,47,"rgba(16,21,43,.88)","#10152b",2);
  ctx.textAlign="left";
  ctx.font="bold 13px Arial";
  ctx.fillStyle=missileTimer<=0?"#8df5ff":"#e0e7ee";
  ctx.fillText("M  MISSILE",28,H-51);

  box(28,H-42,155,7,"#46516a");
  box(28,H-42,
    155*(1-missileTimer/3.5),7,"#76eaff");

  if (bossWarning>0) {
    ctx.save();
    ctx.globalAlpha=Math.min(1,bossWarning);
    box(0,H/2-66,W,115,"rgba(24,12,35,.85)");
    words("WARNING!",W/2,H/2-14,56,"#ff626b");
    words("OMEGA DRONE INCOMING",W/2,H/2+23,28,
      "#ffe05c");
    ctx.restore();
  }
}


function overlay() {
  if (state === "playing") return;

  ctx.save();

  // Darken the battlefield
  box(0, 0, W, H, "rgba(4, 9, 22, 0.88)");

  const won = state === "won";

  // Main mission panel
  const panelX = W / 2 - 265;
  const panelY = 143;
  const panelW = 530;
  const panelH = 257;

  box(panelX, panelY, panelW, panelH, "#101d32");

  ctx.strokeStyle = "#b53645";
  ctx.lineWidth = 4;
  ctx.strokeRect(panelX, panelY, panelW, panelH);

  // Gold accent
  box(panelX, panelY, panelW, 6, "#e8b761");

  // Panel header
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#74e7f2";
  ctx.font = "bold 15px Arial";

  ctx.fillText(
    "STARK INDUSTRIES / COMBAT SYSTEMS",
    W / 2,
    182
  );

  // Victory or defeat title
  ctx.fillStyle = won ? "#f4d185" : "#ff8181";
  ctx.font = "bold 41px Arial";

  ctx.fillText(
    won ? "MISSION COMPLETE" : "MISSION FAILED",
    W / 2,
    244
  );

  // Mission result
  ctx.fillStyle = "#f5f1e8";
  ctx.font = "bold 21px Arial";

  ctx.fillText(
    won ? "OMEGA DRONE DEFEATED" : "ARMOR SYSTEMS OFFLINE",
    W / 2,
    296
  );

  // High-contrast restart button
  ctx.shadowColor = "rgba(239, 72, 82, 0.55)";
  ctx.shadowBlur = 18;

  box(W / 2 - 155, 329, 310, 50, "#a82035");

  ctx.shadowBlur = 0;
  ctx.strokeStyle = "#f4cb78";
  ctx.lineWidth = 3;
  ctx.strokeRect(W / 2 - 155, 329, 310, 50);

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 21px Arial";

  ctx.fillText(
    "PRESS R TO RESTART",
    W / 2,
    354
  );

  ctx.restore();
}


function render(t) {
  ctx.clearRect(0,0,W,H);
  ctx.save();

  if (shake>0) {
    ctx.translate(rnd(-shake,shake),rnd(-shake,shake));
  }

  background(t);

  for (const d of drones) drawDrone(d,t);
  drawBoss();
  drawTarget();
  drawProjectiles();
  drawHero(t);
  drawEffects();

  ctx.restore();

  drawCombatHUD();
  overlay();
}

let lastTime=null;

function frame(t) {
  const dt=lastTime===null
    ? 0 : Math.min((t-lastTime)/1000,.04);

  lastTime=t;
  update(dt);
  render(t);
  requestAnimationFrame(frame);
}

window.addEventListener("keydown",event=>{
  const key=event.key.toLowerCase();

  if (["arrowup","arrowdown","arrowleft",
    "arrowright"," "].includes(key)) {
    event.preventDefault();
  }

  if (key==="r" && state!=="playing") {
    reset();
    return;
  }

  if (key==="shift" && !event.repeat) dash();
  if (key==="m" && !event.repeat) missile();

  keys.add(key);
});

window.addEventListener("keyup",event=>{
  keys.delete(event.key.toLowerCase());
});

window.addEventListener("blur",()=>keys.clear());

reset();
requestAnimationFrame(frame);
