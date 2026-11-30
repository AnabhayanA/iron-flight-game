import * as THREE from 'three';
import { GLTFLoader } from '/three/GLTFLoader.js';

const status = document.querySelector('#status');
const enter = document.querySelector('#enter');
const reticle = document.querySelector('#reticle');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9eb4c6);
scene.fog = new THREE.FogExp2(0x9eb4c6, 0.012);

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true });
} catch (error) {
  status.textContent = 'Could not start WebGL. Check browser hardware acceleration.';
  throw error;
}
const quality = document.querySelector('#quality');
const renderScales = { low: [0.75, 950_000], standard: [1.25, 2_300_000], high: [1.65, 4_000_000] };
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
quality.addEventListener('change', resize);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.94;
document.body.append(renderer.domElement);

const camera = new THREE.PerspectiveCamera(60, 1, 0.08, 110);
function resize() {
  renderer.shadowMap.enabled = quality.value !== 'low';
  renderer.shadowMap.needsUpdate = true;
  const [scale, budget] = renderScales[quality.value] ?? renderScales.standard;
  const fit = Math.sqrt(budget / Math.max(1, innerWidth * innerHeight));
  renderer.setPixelRatio(Math.min((window.devicePixelRatio || 1) * scale, fit, 1.75));
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight, false);
}
addEventListener('resize', resize);
resize();

scene.add(new THREE.HemisphereLight(0xe0ebf7, 0x847d76, 1.55));
for (const [color, intensity, x, y, z] of [
  [0xffe9d4, 2.65, -15, 19, -5],
  [0xd9eaff, 0.8, 8, 9, 11],
]) {
  const light = new THREE.DirectionalLight(color, intensity);
  light.position.set(x, y, z);
  if (x < 0) {
    light.position.multiplyScalar(2);
    light.target.position.set(0, 0, 9);
    scene.add(light.target);
    light.castShadow = true;
    light.shadow.mapSize.set(1024, 1024);
    Object.assign(light.shadow.camera, { left: -27, right: 27, top: 29, bottom: -29, far: 85 });
    light.shadow.normalBias = 0.065;
    light.shadow.intensity = 0.64;
    light.shadow.bias = -0.00015;
  }
  scene.add(light);
}

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(180, 180),
  new THREE.MeshStandardMaterial({ color: 0x34424d, roughness: 0.95 }),
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const arenaStart = scene.children.length;
let mapBounds = new THREE.Box3(new THREE.Vector3(-39,0,-39), new THREE.Vector3(39,22,39));
const obstacles = [];
const sidewalks = [];
const blockers = [];
const targets = [];
const targetFaces = [];
const trim = new THREE.MeshStandardMaterial({ color: 0x324553 });

function box(x, y, z, width, height, depth, material, solid = false) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
  mesh.position.set(x, y, z);
  scene.add(mesh);
  if (solid) {
    mesh.castShadow = mesh.receiveShadow = true;
    blockers.push(mesh);
    obstacles.push(new THREE.Box3().setFromObject(mesh));
  }
  return mesh;
}

// Batch street and facade details while keeping collision on simple solid meshes.
const details = new Map();
function detail(color, x, y, z, width, height, depth) {
  if (!details.has(color)) details.set(color, []);
  details.get(color).push([x, y, z, width, height, depth]);
}

const asphalt = ground.material;
asphalt.color.setHex(0x41464b);
const grit = new Uint8Array(64 * 64 * 4);
let seed = 179;
for (let i = 0; i < grit.length; i += 4) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  grit[i] = grit[i + 1] = grit[i + 2] = 205 + (seed >>> 27);
  grit[i + 3] = 255;
}
const roadTexture = new THREE.DataTexture(grit, 64, 64);
roadTexture.wrapS = roadTexture.wrapT = THREE.RepeatWrapping;
roadTexture.repeat.set(92, 92);
roadTexture.anisotropy = Math.min(renderer.capabilities?.getMaxAnisotropy() ?? 1, 4);
roadTexture.magFilter = THREE.LinearFilter;
roadTexture.minFilter = THREE.LinearMipmapLinearFilter;
roadTexture.generateMipmaps = true;
roadTexture.needsUpdate = true;
asphalt.map = roadTexture;

const lanePaint = 0xc9a55d, crossingPaint = 0xb7b5a6;
for (const x of [-12, 12]) {
  for (const [center, depth] of [[-8, 8], [9.5, 24], [33.5, 11]]) {
    const curb = Math.sign(x) * 7;
    detail(0x9f9d94, x, 0.055, center, 10, 0.11, depth);
    detail(0xb6b0a0, curb, 0.059, center, 0.22, 0.118, depth);
    sidewalks.push(new THREE.Box3(
      new THREE.Vector3(x - 5, 0, center - depth / 2),
      new THREE.Vector3(x + 5, 0.11, center + depth / 2),
    ));
    for (let dz = center - depth / 2 + 1.7; dz < center + depth / 2; dz += 1.7) {
      detail(0x878681, x, 0.111, dz, 9.8, 0.003, 0.018);
    }
    for (const offset of [1.6, 3.4]) {
      detail(0x878681, curb + Math.sign(x) * offset, 0.111, center, 0.018, 0.003, depth);
    }
    for (let z = center - depth / 2 + 1; z < center + depth / 2; z += 1.7) {
      detail(0x777b7b, Math.sign(x) * 7.8, 0.114, z, 1.45, 0.004, 0.022);
    }
  }
  for (const z of [-1, 10, 21, 29]) {
    const side = Math.sign(x);
    const pole = side * 7.48;
    box(pole, 0.33, z, 0.26, 0.66, 0.26, trim, true);
    box(pole, 2.42, z, 0.095, 4.8, 0.095, trim, true);
    detail(0x353a3b, pole - side * 0.5, 4.79, z, 1.1, 0.1, 0.1);
    detail(0x30393e, pole - side * 1.05, 4.74, z, 0.42, 0.14, 0.25);
    detail(0xeee0ba, pole - side * 1.05, 4.665, z, 0.35, 0.025, 0.19);
    detail(0x313537, side * 6.63, 0.004, z + 1, 0.34, 0.008, 0.65);
    for (let slat = -2; slat <= 2; slat++) {
      detail(0x6e7475, side * 6.63, 0.009, z + 1 + slat * 0.09, 0.24, 0.004, 0.018);
    }
  }
}
for (let z = -18; z <= 32; z += 4) {
  if (z > -4 && z < 3 || z > 22 && z < 28) continue;
  for (const x of [-0.11, 0.11]) detail(lanePaint, x, 0.007, z, 0.075, 0.01, 2.3);
}
for (const z of [-2, 24]) {
  for (let x = -6; x <= 6; x++) detail(crossingPaint, x, 0.009, z, 0.45, 0.009, 1.7);
}
for (const x of [-5.75, 5.75]) {
  for (const z of [4, 10, 16, 21]) detail(0xa6a39a, x, 0.008, z, 0.065, 0.008, 3);
}

const brickColors = [0x937666, 0x9b7866, 0x8c6256, 0xa6a192, 0x96766a, 0x78838a];
function masonryTexture(stone) {
  const size = 128;
  const pixels = new Uint8Array(size * size * 4);
  const courseHeight = stone ? 32 : 16;
  for (let y = 0; y < size; y++) {
    const row = Math.floor(y / courseHeight);
    for (let x = 0; x < size; x++) {
      const staggered = x + (row % 2) * 16;
      const mortar = y % courseHeight < 2 || staggered % 32 < 2;
      const tone = 217 + ((Math.floor(staggered / 32) % 4 * 13 + row * 17) % 30);
      const grain = (x * 73 ^ y * 137) % 11;
      const i = (y * size + x) * 4;
      pixels[i] = pixels[i + 1] = pixels[i + 2] = (mortar ? 143 : tone) - grain;
      pixels[i + 3] = 255;
    }
  }
  const map = new THREE.DataTexture(pixels, size, size);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = Math.min(renderer.capabilities?.getMaxAnisotropy() ?? 1, 4);
  map.needsUpdate = true;
  return map;
}
const brickMap = masonryTexture(false);
const stoneMap = masonryTexture(true);
const wallFinishes = brickColors.map((color, index) => {
  const map = index % 2 ? stoneMap : brickMap;
  return new THREE.MeshStandardMaterial({ color, map, bumpMap: map, bumpScale: 0.012, roughness: 0.94 });
});

function masonry(x, z, width, height, depth, material, base = 0) {
  const wall = box(x, base + height / 2, z, width, height, depth, material, true);
  const uv = wall.geometry.attributes.uv;
  const faces = [[depth, height], [depth, height], [width, depth], [width, depth], [width, height], [width, height]];
  faces.forEach(([u, v], face) => {
    for (let vertex = face * 4; vertex < face * 4 + 4; vertex++) {
      uv.setXY(vertex, uv.getX(vertex) * u / 2.65, uv.getY(vertex) * v / 1.85);
    }
  });
}
const storefrontColors = [0x345c4e, 0x875040, 0x304c61, 0x6f5439];
const signs = ['DELI', 'COFFEE', 'MARKET', 'BOOKS'];
const signMaterials = new Map();
const signGeometry = new THREE.PlaneGeometry(2.05, 0.51);
function shopSign(text, color, x, z, facing) {
  if (!signMaterials.has(text)) {
    const canvas = document.createElement('canvas');
    canvas.width = 192;
    canvas.height = 48;
    const context = canvas.getContext('2d');
    context.fillStyle = '#' + new THREE.Color(color).getHexString();
    context.fillRect(0, 0, 192, 48);
    context.fillStyle = '#efe4cc';
    context.font = 'bold 29px Georgia';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(text, 96, 25);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    signMaterials.set(text, new THREE.MeshBasicMaterial({ map }));
  }
  const sign = new THREE.Mesh(signGeometry, signMaterials.get(text));
  sign.position.set(x, 2.63, z);
  sign.rotation.y = facing * Math.PI / 2;
  scene.add(sign);
}

const buildings = [
  [-12, -8, 8, 7, 8], [12, -8, 9, 10, 7], [-12, 7, 9, 12, 9],
  [12, 7, 8, 6, 8], [-12, 19, 8, 8, 8], [12, 19, 9, 14, 8],
  [-8, 34, 10, 10, 8], [8, 34, 10, 7, 8],
];
buildings.forEach(([x, z, width, height, depth], index) => {
  const brick = brickColors[index % brickColors.length];
  const stone = index % 2 ? 0xa29b92 : 0x93877c;
  const side = -Math.sign(x);
  const frontage = x + side * width / 2;
  const wall = wallFinishes[index % wallFinishes.length];
  masonry(x, z, width, height, depth, wall);
  box(x, height + 0.12, z, width, 0.24, depth, trim, true);
  box(x, height + 0.64, z, 2.5, 0.8, 2, trim, true);

  for (const y of [0.22, 2.97, height - 0.24, height + 0.19]) {
    detail(stone, x, y, z, width + 0.2, 0.13, depth + 0.2);
  }
  for (const sign of [-1, 1]) {
    detail(stone, frontage, height / 2, z + sign * (depth / 2 - 0.16), 0.24, height, 0.28);
    box(x, height + 0.43, z + sign * (depth / 2 - 0.09), width, 0.38, 0.18, trim, true);
    box(x + sign * (width / 2 - 0.09), height + 0.43, z, 0.18, 0.38, depth, trim, true);
    detail(stone, x, height + 0.64, z + sign * (depth / 2 - 0.09), width, 0.04, 0.22);
    detail(stone, x + sign * (width / 2 - 0.09), height + 0.64, z, 0.22, 0.04, depth);
  }

  if ([2, 4, 5].includes(index)) {
    const setback = x - side * 2.4;
    const upperHeight = index === 5 ? 3.3 : 2;
    masonry(setback, z + 1.25, width * 0.44, upperHeight, depth * 0.45, wall, height + 0.24);
    box(setback, height + 0.33 + upperHeight, z + 1.25, width * 0.46, 0.18, depth * 0.47, trim, true);
    for (const offset of [-0.8, 0.8]) {
      detail(0x455965, setback + side * (width * 0.22 + 0.02), height + 1.23, z + 1.25 + offset, 0.04, 1.06, 0.68);
    }
  } else if (index % 2) {
    const tankX = x - side * 2.1, tankZ = z + 1.7;
    box(tankX, height + 0.71, tankZ, 1.56, 0.94, 1.56, trim, true);
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.79, 0.79, 1.33, 14), wall);
    tank.position.set(tankX, height + 1.83, tankZ);
    tank.castShadow = tank.receiveShadow = true;
    scene.add(tank);
    blockers.push(tank);
    obstacles.push(new THREE.Box3().setFromObject(tank));
    const lid = new THREE.Mesh(new THREE.ConeGeometry(0.86, 0.38, 14), trim);
    lid.position.set(tankX, height + 2.67, tankZ);
    scene.add(lid);
  }

  for (let y = 3.9; y < height - 0.65; y += 1.78) {
    for (let dz = -depth / 2 + 0.95; dz < depth / 2 - 0.6; dz += 1.5) {
      for (const edge of [-1, 1]) {
        const wx = x + edge * (width / 2 + 0.012);
        detail(stone, wx, y, z + dz, 0.08, 1.31, 1);
        detail(0x303c42, wx + edge * 0.047, y, z + dz, 0.02, 1.12, 0.82);
        detail((Math.round(y + dz) + index) % 6 === 0 ? 0xa69576 : 0x546d7f,
          wx + edge * 0.06, y, z + dz, 0.023, 1.01, 0.69);
        detail(0x393f41, wx + edge * 0.075, y - 0.12, z + dz, 0.03, 0.042, 0.73);
        detail(stone, wx + edge * 0.07, y - 0.65, z + dz, 0.22, 0.11, 1.08);
      }
    }
    for (let dx = -width / 2 + 0.95; dx < width / 2 - 0.6; dx += 1.5) {
      for (const edge of [-1, 1]) {
        const wz = z + edge * (depth / 2 + 0.015);
        detail(stone, x + dx, y, wz, 0.94, 1.3, 0.08);
        detail(0x526878, x + dx, y, wz + edge * 0.052, 0.73, 1.09, 0.028);
        detail(stone, x + dx, y - 0.65, wz + edge * 0.055, 1.02, 0.12, 0.2);
      }
    }
  }

  for (const offset of [-1.55, 1.55]) {
    const sz = z + offset;
    const color = storefrontColors[(index + Number(offset > 0)) % storefrontColors.length];
    detail(color, frontage + side * 0.03, 1.56, sz, 0.12, 2.7, 2.85);
    detail(0x333f44, frontage + side * 0.11, 1.35, sz, 0.06, 2.14, 2.65);
    detail(0x8a8570, frontage + side * 0.15, 1.43, sz - 0.55, 0.025, 1.58, 1.2);
    detail(0x52636c, frontage + side * 0.15, 1.4, sz + 0.77, 0.025, 1.86, 0.67);
    detail(0xb3a486, frontage + side * 0.175, 1.15, sz + 0.53, 0.03, 0.19, 0.04);
    detail(color, frontage + side * 0.28, 2.34, sz, 0.55, 0.12, 2.8);
    for (let stripe = -4; stripe <= 4; stripe += 2) {
      detail(0xc8bfa8, frontage + side * 0.29, 2.35, sz + stripe * 0.26, 0.56, 0.125, 0.18);
    }
    shopSign(signs[(index + Number(offset > 0)) % signs.length], color, frontage + side * 0.103, sz, side);
  }
  for (const offset of [-0.72, 0, 0.72]) {
    detail(0x59666a, x + offset, height + 0.59, z + 1.012, 0.47, 0.39, 0.036);
    for (let slat = -2; slat <= 2; slat++) {
      detail(0x899393, x + offset, height + 0.59 + slat * 0.06, z + 1.036, 0.39, 0.017, 0.018);
    }
  }
  for (const offset of [-2.45, 2.45]) {
    detail(stone, x + offset, height + 0.36, z - 1.65, 0.59, 0.24, 0.65);
    detail(0x515d60, x + offset, height + 0.53, z - 1.65, 0.49, 0.12, 0.53);
  }
  detail(brick, x - side * 2.75, height + 0.7, z + 0.8, 0.46, 0.92, 0.5);
  detail(0x4e5557, x - side * 2.75, height + 1.19, z + 0.8, 0.59, 0.095, 0.63);
});

const detailCube = new THREE.BoxGeometry(1, 1, 1);
const instance = new THREE.Object3D();
const cityDetails = new THREE.InstancedMesh(detailCube,
  new THREE.MeshStandardMaterial({ roughness: 0.87 }),
  Array.from(details.values()).reduce((count, group) => count + group.length, 0));
let detailIndex = 0;
for (const [color, group] of details) {
  const tint = new THREE.Color(color);
  for (const [x, y, z, width, height, depth] of group) {
    instance.position.set(x, y, z);
    instance.scale.set(width, height, depth);
    instance.updateMatrix();
    cityDetails.setMatrixAt(detailIndex, instance.matrix);
    cityDetails.setColorAt(detailIndex++, tint);
  }
}
cityDetails.receiveShadow = true;
scene.add(cityDetails);
const arenaMeshes = scene.children.slice(arenaStart);

for (const [x, z, width, height, depth] of [[-5, 6, 2, 1, 2], [5, 14, 2, 1.4, 2], [-4, 26, 2, 1.1, 2]]) {
  box(x, height / 2, z, width, height, depth, trim, true);
}

const standMaterial = new THREE.MeshStandardMaterial({ color: 0x283945 });
for (const [x, z, height] of [[0, 12, 1.45], [-4, 19, 1.55], [4, 27, 2]]) {
  const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.16, height, 10), standMaterial);
  stand.position.set(x, height / 2, z);
  const rim = new THREE.Mesh(new THREE.SphereGeometry(0.65, 24, 16), standMaterial);
  rim.scale.z = 0.3;
  rim.position.set(x, height, z);
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.53, 24, 16),
    new THREE.MeshStandardMaterial({ color: 0xf0a548, emissive: 0xb4480b, emissiveIntensity: 0.4 }));
  face.scale.z = 0.38;
  face.position.copy(rim.position);
  face.userData.target = targets.length;
  targets.push({ face, hit: false });
  targetFaces.push(face);
  scene.add(stand, rim, face);
}

const enemies = [];
const enemyHitMeshes = [];
const metal = new THREE.MeshStandardMaterial({ color: 0x263947, metalness: 0.33, roughness: 0.52 });
const plating = new THREE.MeshStandardMaterial({ color: 0x82939c, metalness: 0.28, roughness: 0.48 });
const rotor = new THREE.CylinderGeometry(0.26, 0.3, 0.18, 10);
const armorPlate = new THREE.BoxGeometry(1, 1, 1);
const healthPlate = new THREE.PlaneGeometry(1, 0.09);
const healthBack = new THREE.MeshBasicMaterial({ color: 0x111c24 });
const healthFill = new THREE.MeshBasicMaterial({ color: 0xff9b59 });
const boltGeometry = new THREE.CylinderGeometry(0.045, 0.085, 0.57, 6);
const boltMaterial = new THREE.MeshBasicMaterial({ color: 0xffa04f });
const projectilePool = Array.from({ length: 18 }, () => {
  const mesh = new THREE.Mesh(boltGeometry, boltMaterial);
  mesh.visible = false;
  scene.add(mesh);
  return { mesh, velocity: new THREE.Vector3(), ttl: 0 };
});
const enemyStep = new THREE.Vector3();
const playerCenter = new THREE.Vector3();
const strikeDirection = new THREE.Vector3();
const shotAxis = new THREE.Vector3(0, 1, 0);
const hitSphere = new THREE.Sphere(new THREE.Vector3(), 0.58);
const boltHit = new THREE.Vector3();
const combatRay = new THREE.Raycaster();
const enemyOrigin = new THREE.Vector3();
const dodgeHeading = new THREE.Vector3();
const defense = { block: 0, blockCooldown: 0, dodge: 0, dodgeCooldown: 0, dodgeRequested: false };
let health = 100, damageFlash = 0, blockFlash = 0, hitFlash = 0;
const damage = document.querySelector('#damage');
const combatStatus = document.querySelector('#combat-state');

function part(parent, geometry, material, x, y, z, sx = 1, sy = 1, sz = 1) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.scale.set(sx, sy, sz);
  parent.add(mesh);
  return mesh;
}

for (const [id, x, y, z] of [[0, 3.4, 3.2, 13], [1, -4, 4.4, 22], [2, 3, 5.6, 29], [3, -3.6, 0, 18]]) {
  const flying = id < 3;
  const group = new THREE.Group();
  const shell = part(group, armorPlate, metal, 0, flying ? 0 : 0.84, 0, 0.96, flying ? 0.34 : 0.72, 0.7);
  const maxHealth = flying ? 3 : 4;
  const enemy = { id, flying, group, home: new THREE.Vector3(x, y, z), maxHealth, hp: maxHealth,
    alert: false, time: 0, cooldown: 0.65 + id * 0.38, windup: 0, flash: 0, fall: 0, fallSpeed: 0 };
  enemy.shell = shell;
  const eyeMaterial = new THREE.MeshBasicMaterial({ color: flying ? 0xeda064 : 0xff754f });
  enemy.eye = part(group, armorPlate, eyeMaterial, 0, flying ? 0.035 : 1.14, 0.38, 0.42, 0.095, 0.11);
  for (const side of [-1, 1]) {
    if (flying) {
      part(group, armorPlate, plating, side * 0.59, 0, -0.025, 0.38, 0.14, 0.38);
      part(group, rotor, metal, side * 0.87, 0, -0.02);
      part(group, rotor, eyeMaterial, side * 0.87, -0.12, -0.02, 0.73, 0.28, 0.73);
    } else {
      part(group, armorPlate, plating, side * 0.55, 0.85, 0.03, 0.25, 0.58, 0.29);
      part(group, armorPlate, metal, side * 0.31, 0.27, 0.04, 0.28, 0.53, 0.36);
    }
  }
  part(group, armorPlate, plating, 0, flying ? 0.20 : 1.29, -0.05, 0.59, 0.12, 0.43);
  enemy.hitMeshes = [...group.children];
  for (const mesh of enemy.hitMeshes) mesh.userData.enemy = enemy;
  enemyHitMeshes.push(...enemy.hitMeshes);
  const bar = new THREE.Group();
  bar.position.set(0, flying ? 0.53 : 1.58, 0);
  part(bar, healthPlate, healthBack, 0, 0, 0, 1.12, 1.55, 1);
  enemy.fill = part(bar, healthPlate, healthFill, 0, 0, 0.012);
  group.add(bar);
  enemy.bar = bar;
  group.position.copy(enemy.home);
  scene.add(group);
  enemies.push(enemy);
}

const player = new THREE.Group();
scene.add(player);
const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.48, 24),
  new THREE.MeshBasicMaterial({ color: 0x13202b, transparent: true, opacity: 0.3, depthWrite: false }));
shadow.rotation.x = -Math.PI / 2;
shadow.visible = false;
scene.add(shadow);

const keys = new Set();
const movementKeys = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight',
  'ShiftLeft', 'ShiftRight', 'Space', 'ControlLeft', 'ControlRight', 'KeyF', 'KeyR', 'KeyQ', 'KeyE', 'KeyV',
]);
const state = { mode: 'ground', heightSpeed: 0, floor: 0, grounded: true, jump: false, flight: false };
const velocity = new THREE.Vector3();
const forward = new THREE.Vector3();
const right = new THREE.Vector3();
const move = new THREE.Vector3();
let zoom = 4.7, cameraDistance = 3.65, clearDistance = 3.65;
let bank = 0, groundFraming = 1;
const cameraRay = new THREE.Vector3();
const focus = new THREE.Vector3();
const lookAt = new THREE.Vector3();
const cameraOffset = new THREE.Vector3();
const cameraGoal = new THREE.Vector3();
const shotPoint = new THREE.Vector3();
const muzzle = new THREE.Vector3();
const shotDirection = new THREE.Vector3();
const ray = new THREE.Raycaster();
const center = new THREE.Vector2();
const shotGeometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
const shotMaterial = new THREE.LineBasicMaterial({ color: 0xb9f6ff, transparent: true, depthWrite: false });
const beam = new THREE.Line(shotGeometry, shotMaterial);
beam.frustumCulled = false;
beam.visible = false;
scene.add(beam);
const flash = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8),
  new THREE.MeshBasicMaterial({ color: 0xb9f6ff, transparent: true }));
flash.visible = false;
scene.add(flash);

const actions = new Map();
const oneShots = new Set(['Flight Takeoff', 'Landing', 'Repulsor Right', 'Arm Raise']);
let mixer, palm, action, animation, shot, melee, ready = false, locked = false;
let yaw = 0, pitch = 0.23, viewYaw = yaw, viewPitch = pitch, beamTime = 0, hits = 0;

function play(name) {
  if (animation === name) return;
  const next = actions.get(name);
  if (action && action !== next) action.fadeOut(0.14);
  const playbackRate = name === 'Repulsor Right' ? 2.15 : name === 'Arm Raise' ? 3.1 : name === 'Flight Takeoff' ? 1.35 : 1;
  next.reset().setEffectiveWeight(1).setEffectiveTimeScale(playbackRate)
    .fadeIn(0.14).play();
  action = next;
  animation = name;
}

function updateStatus() {
  const labels = { ground: 'Ground', takeoff: 'Taking off', flight: 'Flight', landing: 'Landing' };
  const threat = 'Hostiles ' + enemies.filter(enemy => enemy.hp > 0).length + '/4';
  status.textContent = health ? labels[state.mode] + '  |  Armor ' + health + '%  |  ' + threat +
    '  |  Targets ' + hits + '/' + targets.length : 'Armor offline. Press R to retry.';
}

enter.addEventListener('click', async () => {
  try {
    await renderer.domElement.requestPointerLock();
  } catch {
    enter.textContent = 'Mouse capture failed. Click to retry.';
  }
});
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === renderer.domElement;
  enter.hidden = !ready || locked;
  reticle.hidden = !locked;
  keys.clear();
  state.jump = state.flight = false;
});
document.addEventListener('mousemove', (event) => {
  if (!locked) return;
  yaw -= event.movementX * 0.0025;
  pitch = THREE.MathUtils.clamp(pitch + event.movementY * 0.0025, -0.28, 0.85);
});
document.addEventListener('wheel', event => {
  if (!locked) return;
  event.preventDefault();
  zoom = THREE.MathUtils.clamp(zoom + Math.sign(event.deltaY) * 0.45, 3.7, 8);
}, { passive: false });
document.addEventListener('keydown', (event) => {
  if (!locked || !movementKeys.has(event.code)) return;
  event.preventDefault();
  if (event.code === 'KeyR' && !event.repeat) resetEncounter();
  if (!health) return;
  keys.add(event.code);
  if (event.repeat) return;
  if (event.code === 'KeyF') state.flight = true;
  if (event.code === 'Space') state.jump = true;
  if (state.mode !== 'ground' && state.mode !== 'flight') return;
  if (event.code === 'KeyQ' && !defense.blockCooldown && !defense.dodge && !shot && !melee) {
    defense.block = 0.44;
    defense.blockCooldown = 0.95;
    if (animation === 'Arm Raise') animation = undefined;
  }
  if (event.code === 'KeyE' && !defense.dodgeCooldown) defense.dodgeRequested = true;
  if (event.code === 'KeyV' && !shot && !melee && !defense.block && !defense.dodge) {
    melee = { time: 0.44, hit: false, yaw: viewYaw };
    if (animation === 'Arm Raise') animation = undefined;
  }
});
document.addEventListener('keyup', (event) => keys.delete(event.code));
window.addEventListener('blur', () => {
  keys.clear();
  state.jump = state.flight = false;
});
document.addEventListener('mousedown', (event) => {
  if (!locked || !health || event.button !== 0 || shot || melee || defense.block || defense.dodge || state.mode === 'takeoff' || state.mode === 'landing') return;
  shot = { fired: false, yaw: viewYaw };
});

function setMode(mode) {
  state.mode = mode;
  updateStatus();
}

function overlaps(box, position, radius = 0.36) {
  if (box.edges) {
    const {x,z}=position;
    if (x<box.min.x-radius || x>box.max.x+radius || z<box.min.z-radius || z>box.max.z+radius) return false;
    let inside=false;
    for (const [a,b,c,d] of box.edges) {
      if ((b>z)!==(d>z) && x<a+(c-a)*(z-b)/(d-b)) inside=!inside;
      const dx=c-a, dz=d-b;
      const length=dx*dx+dz*dz;
      if (!length) continue;
      const t=THREE.MathUtils.clamp(((x-a)*dx+(z-b)*dz)/length,0,1);
      if ((x-a-t*dx)**2+(z-b-t*dz)**2<radius**2) return true;
    }
    return inside;
  }
  const x = position.x - THREE.MathUtils.clamp(position.x, box.min.x, box.max.x);
  const z = position.z - THREE.MathUtils.clamp(position.z, box.min.z, box.max.z);
  return x * x + z * z < radius ** 2;
}

function moveAxis(axis, dt) {
  const position = player.position;
  const previous = position[axis];
  position[axis] = THREE.MathUtils.clamp(previous + velocity[axis] * dt, mapBounds.min[axis], mapBounds.max[axis]);
  if (obstacles.some(box => position.y + 1.84 > box.min.y && position.y < box.max.y - 0.015 && overlaps(box, position))) {
    position[axis] = previous;
    velocity[axis] = 0;
  }
}

function updateMovement(dt) {
  const position = player.position;
  if (state.flight && !defense.dodge && !defense.dodgeRequested) {
    if (state.mode === 'ground' || state.mode === 'landing') {
      setMode(state.grounded ? 'takeoff' : 'flight');
      state.grounded = false;
      state.heightSpeed = 0;
    } else {
      setMode('landing');
    }
  }
  state.flight = false;

  forward.set(Math.sin(viewYaw), 0, Math.cos(viewYaw));
  right.set(-forward.z, 0, forward.x);
  const along = Number(keys.has('KeyW') || keys.has('ArrowUp')) - Number(keys.has('KeyS') || keys.has('ArrowDown'));
  const across = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'));
  const fast = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const flying = state.mode === 'flight';
  const onGround = state.mode === 'ground';
  move.copy(forward).multiplyScalar(along).addScaledVector(right, across).normalize();
  const speed = flying ? (fast ? 19 : 9) : state.mode === 'takeoff' ? 3 : (fast ? 5.5 : 2.65);
  const response = flying ? 4.2 : 18;
  const drive = onGround || flying || state.mode === 'takeoff';
  if (defense.dodgeRequested && (onGround || flying)) {
    defense.dodge = 0.21;
    defense.dodgeCooldown = 0.85;
    defense.block = 0;
    shot = melee = null;
    dodgeHeading.copy(move.lengthSq() ? move : forward);
    if (!move.lengthSq()) dodgeHeading.negate();
  }
  defense.dodgeRequested = false;
  const pace = defense.block ? 0.55 : 1;
  if (defense.dodge) {
    velocity.copy(dodgeHeading).multiplyScalar(11);
  } else {
    velocity.x = THREE.MathUtils.damp(velocity.x, drive ? move.x * speed * pace : 0, response, dt);
    velocity.z = THREE.MathUtils.damp(velocity.z, drive ? move.z * speed * pace : 0, response, dt);
  }
  moveAxis('x', dt);
  moveAxis('z', dt);

  if (onGround) {
    if (state.jump && state.grounded) {
      state.heightSpeed = 5.8;
      state.grounded = false;
    }
    state.heightSpeed -= 15 * dt;
  } else if (flying) {
    const vertical = Number(keys.has('Space')) - Number(keys.has('ControlLeft') || keys.has('ControlRight'));
    state.heightSpeed = THREE.MathUtils.damp(state.heightSpeed, vertical * (fast ? 7 : 4), 6, dt);
  } else if (state.mode === 'takeoff') {
    state.heightSpeed = THREE.MathUtils.damp(state.heightSpeed, 1.35, 4, dt);
  } else {
    state.heightSpeed = THREE.MathUtils.damp(state.heightSpeed, -4, 5, dt);
  }
  state.jump = false;

  const previousY = position.y;
  state.floor = 0;
  for (const box of obstacles) {
    if (previousY >= box.max.y - 0.015 && overlaps(box, position)) state.floor = Math.max(state.floor, box.max.y);
  }
  for (const sidewalk of sidewalks) {
    const canStepUp = state.grounded && previousY + 0.12 >= sidewalk.max.y;
    const above = previousY >= sidewalk.max.y - 0.015;
    if ((canStepUp || above) &&
        position.x >= sidewalk.min.x && position.x <= sidewalk.max.x &&
        position.z >= sidewalk.min.z && position.z <= sidewalk.max.z) {
      state.floor = Math.max(state.floor, sidewalk.max.y);
    }
  }
  position.y = Math.min(mapBounds.max.y, previousY + state.heightSpeed * dt);
  state.grounded = position.y <= state.floor && state.heightSpeed <= 0;
  if (state.grounded) {
    position.y = state.floor;
    state.heightSpeed = 0;
    if (state.mode === 'flight') setMode('landing');
  }
  if (position.y >= mapBounds.max.y && state.heightSpeed > 0) state.heightSpeed = 0;

  const facing = (shot ?? melee)?.yaw ?? (move.lengthSq() && drive ? Math.atan2(move.x, move.z) : player.rotation.y);
  const delta = Math.atan2(Math.sin(facing - player.rotation.y), Math.cos(facing - player.rotation.y));
  player.rotation.y += delta * (1 - Math.exp(-15 * dt));

  bank = THREE.MathUtils.damp(bank, flying && !shot ? across * 0.28 - delta * 0.19 : 0, 8, dt);
  const dodgeLean = defense.dodge ? 0.25 * dodgeHeading.dot(right) : 0;
  player.rotation.z = THREE.MathUtils.clamp(bank + dodgeLean, -0.48, 0.48);
  const moving = velocity.lengthSq() > 0.12;
  if (shot) play('Repulsor Right');
  else if (melee || defense.block) play('Arm Raise');
  else if (state.mode === 'takeoff') play('Flight Takeoff');
  else if (state.mode === 'landing') play(state.grounded ? 'Landing' : 'Hover');
  else if (flying) play(moving ? 'Forward Flight' : 'Hover');
  else play(state.grounded && moving ? (fast ? 'Run' : 'Walk') : 'Idle');
}

function updateCamera(dt) {
  viewYaw = THREE.MathUtils.damp(viewYaw, yaw, 24, dt);
  viewPitch = THREE.MathUtils.damp(viewPitch, pitch, 24, dt);
  focus.copy(player.position).y += 1.15;
  lookAt.lerp(focus, 1 - Math.exp(-14 * dt));
  groundFraming = THREE.MathUtils.damp(groundFraming, Number(state.mode === 'ground'), 5.5, dt);
  cameraDistance = THREE.MathUtils.damp(cameraDistance, Math.max(3.4, zoom - 1.05 * groundFraming), 8, dt);
  const distance = cameraDistance * Math.max(1, 0.65 / camera.aspect);
  cameraOffset.set(
    -Math.sin(viewYaw) * Math.cos(viewPitch) * distance - Math.cos(viewYaw) * 0.75,
    Math.sin(viewPitch) * distance + 0.55 - 0.3 * groundFraming,
    -Math.cos(viewYaw) * Math.cos(viewPitch) * distance + Math.sin(viewYaw) * 0.75,
  );
  cameraGoal.copy(lookAt).add(cameraOffset);
  cameraGoal.y = Math.max(cameraGoal.y, 0.3);
  cameraOffset.subVectors(cameraGoal, lookAt);
  const length = cameraOffset.length();
  cameraRay.copy(cameraOffset).divideScalar(length);
  ray.set(lookAt, cameraRay);
  ray.far = length;
  const obstacle = ray.intersectObjects(blockers, false)[0];
  const available = obstacle ? Math.max(0.12, obstacle.distance - 0.19) : length;
  clearDistance = Math.min(available, THREE.MathUtils.damp(clearDistance, available, 11, dt));
  camera.position.copy(lookAt).addScaledVector(cameraRay, clearDistance);
  focus.copy(lookAt).addScaledVector(right, 0.62 * Math.min(1, clearDistance / 3.8));
  const aimHeight = THREE.MathUtils.lerp(0.85, 1.25, THREE.MathUtils.smoothstep(viewPitch, -0.28, 0.23));
  const orbitDistance = Math.min(distance, clearDistance);
  focus.y += aimHeight * Math.min(1, orbitDistance / 3.8) - 0.3 * groundFraming;
  camera.lookAt(focus);
  camera.updateMatrixWorld();
}

function resetEncounter() {
  health = 100;
  damageFlash = blockFlash = hitFlash = 0;
  Object.assign(defense, { block: 0, blockCooldown: 0, dodge: 0, dodgeCooldown: 0, dodgeRequested: false });
  shot = melee = null;
  for (const enemy of enemies) {
    Object.assign(enemy, { hp: enemy.maxHealth, alert: false, time: 0, cooldown: 0.65 + enemy.id * 0.38,
      windup: 0, flash: 0, fall: 0, fallSpeed: 0 });
    enemy.group.position.copy(enemy.home);
    enemy.group.rotation.set(0, 0, 0);
    enemy.group.visible = enemy.bar.visible = true;
    enemy.shell.material = metal;
    enemy.fill.scale.x = 1;
    enemy.fill.position.x = 0;
    enemy.group.updateMatrixWorld(true);
    for (const mesh of enemy.hitMeshes) {
      if (!rayTargets.includes(mesh)) rayTargets.push(mesh);
    }
  }
  for (const bolt of projectilePool) {
    bolt.ttl = 0;
    bolt.mesh.visible = false;
  }
  updateStatus();
}

function damagePlayer(amount) {
  if (!health || defense.dodge) return;
  const guarded = defense.block > 0;
  health = Math.max(0, health - (guarded ? Math.ceil(amount * 0.25) : amount));
  if (guarded) blockFlash = 0.28;
  else damageFlash = 0.55;
  if (!health) {
    keys.clear();
    shot = melee = null;
  }
  updateStatus();
}

function damageEnemy(enemy) {
  if (!enemy.hp) return;
  enemy.hp--;
  hitFlash = 0.21;
  enemy.alert = true;
  enemy.flash = 0.17;
  enemy.fill.scale.x = enemy.hp / enemy.maxHealth;
  enemy.fill.position.x = (enemy.fill.scale.x - 1) * 0.5;
  if (!enemy.hp) {
    enemy.windup = 0;
    enemy.shell.material = plating;
    enemy.bar.visible = false;
    for (const mesh of enemy.hitMeshes) {
      const index = rayTargets.indexOf(mesh);
      if (index !== -1) rayTargets.splice(index, 1);
    }
  }
  updateStatus();
}

function clearShot(origin, direction, distance) {
  combatRay.set(origin, direction);
  combatRay.far = distance;
  return !combatRay.intersectObjects(blockers, false).length;
}

function launchBolt(origin, direction) {
  const bolt = projectilePool.find(projectile => !projectile.ttl);
  if (!bolt) return;
  bolt.ttl = 2.5;
  bolt.velocity.copy(direction).multiplyScalar(15);
  bolt.mesh.position.copy(origin).addScaledVector(direction, 0.65);
  bolt.mesh.quaternion.setFromUnitVectors(shotAxis, direction);
  bolt.mesh.visible = true;
}

function moveEnemy(enemy, dx, dy, dz, dt) {
  const position = enemy.group.position;
  const speed = enemy.alert ? (enemy.flying ? 4.5 : 2.6) : 1.9;
  const heading = Math.atan2(dx, dz);
  const distance = Math.min(Math.hypot(dx, dz), speed * dt);
  const height = THREE.MathUtils.clamp(position.y + dy * dt, 1.4, 17);
  const radius = enemy.flying ? 0.86 : 0.62;
  for (const offset of [0, 0.78, -0.78, 1.48, -1.48]) {
    enemyStep.set(position.x + Math.sin(heading + offset) * distance, enemy.flying ? height : 0,
      position.z + Math.cos(heading + offset) * distance);
    if (obstacles.some(box => box.min.y < enemyStep.y + 1.15 &&
        box.max.y > enemyStep.y - 0.4 && overlaps(box, enemyStep, radius))) continue;
    position.copy(enemyStep);
    return;
  }
}

function updateEnemies(dt) {
  if (!locked) return;
  playerCenter.copy(player.position).y += 0.92;
  for (const enemy of enemies) {
    const group = enemy.group;
    if (!enemy.hp) {
      enemy.fall += dt;
      enemy.fallSpeed += dt * 12;
      if (enemy.flying) group.position.y = Math.max(0.2, group.position.y - enemy.fallSpeed * dt);
      group.rotation.z = Math.min(1.55, group.rotation.z + dt * 4);
      enemy.eye.material.color.setHex(enemy.fall < 0.2 ? 0xffb35e : 0x44352e);
      group.visible = enemy.fall < 1.25;
      continue;
    }
    enemy.time += dt;
    enemy.cooldown = Math.max(0, enemy.cooldown - dt);
    enemy.flash = Math.max(0, enemy.flash - dt);
    const position = group.position;
    const dx = playerCenter.x - position.x, dz = playerCenter.z - position.z;
    const range = Math.hypot(dx, dz);
    enemyOrigin.copy(position).y += enemy.flying ? 0 : 0.87;
    strikeDirection.subVectors(playerCenter, enemyOrigin);
    const distance = strikeDirection.length();
    strikeDirection.normalize();
    const visible = health && distance < 25 && clearShot(enemyOrigin, strikeDirection, distance);
    if (visible && distance < 20) enemy.alert = true;
    const canAttack = enemy.flying ? visible && distance < 18 : visible && distance < 1.95;
    if (enemy.windup > 0) {
      enemy.windup = Math.max(0, enemy.windup - dt);
      if (!enemy.windup && canAttack) {
        if (enemy.flying) launchBolt(enemyOrigin, strikeDirection);
        else damagePlayer(18);
      }
    } else if (enemy.alert && canAttack && !enemy.cooldown) {
      enemy.windup = enemy.flying ? 0.38 : 0.46;
      enemy.cooldown = enemy.flying ? 2.25 + enemy.id * 0.27 : 1.5;
    } else if (enemy.alert && health && distance < 31) {
      const strafe = Math.sin(enemy.time * 1.8 + enemy.id) * (enemy.flying ? 3.6 : 0.2);
      const approach = enemy.flying ? THREE.MathUtils.clamp((range - 10) * 0.68, -4.5, 4.5) : (range > 1.4 ? 3 : 0);
      const scale = Math.max(0.1, range);
      const lift = enemy.flying ? THREE.MathUtils.clamp((playerCenter.y + 2 + enemy.id * 0.52 - position.y) * 2, -3, 3) : 0;
      moveEnemy(enemy, (dx * approach - dz * strafe) / scale * dt, lift,
        (dz * approach + dx * strafe) / scale * dt, dt);
    } else {
      if (distance >= 31) enemy.alert = false;
      const phase = enemy.time * 0.55 + enemy.id;
      const px = enemy.home.x + Math.cos(phase) * (enemy.flying ? 1.3 : 1.5);
      const pz = enemy.home.z + Math.sin(phase) * 2;
      moveEnemy(enemy, px - position.x, (enemy.home.y + Math.sin(phase) * 0.35 - position.y) * 2, pz - position.z, dt);
    }
    group.rotation.y = Math.atan2(dx, dz);
    enemy.eye.material.color.setHex(enemy.flash ? 0xfff2c4 : enemy.windup ? 0xff411a : 0xefa062);
    enemy.shell.material = enemy.flash ? plating : metal;
    group.updateMatrixWorld(true);
  }
  for (const bolt of projectilePool) {
    if (!bolt.ttl) continue;
    const position = bolt.mesh.position;
    const travel = bolt.velocity.length() * dt;
    strikeDirection.copy(bolt.velocity).normalize();
    combatRay.set(position, strikeDirection);
    combatRay.far = travel;
    hitSphere.center.copy(playerCenter);
    const contact = combatRay.ray.intersectSphere(hitSphere, boltHit);
    const playerHit = health && contact && boltHit.distanceToSquared(position) <= travel * travel;
    const wall = combatRay.intersectObjects(blockers, false)[0];
    if (playerHit && (!wall || boltHit.distanceToSquared(position) < wall.distance ** 2)) damagePlayer(12);
    bolt.ttl = wall || playerHit ? 0 : Math.max(0, bolt.ttl - dt);
    bolt.mesh.visible = bolt.ttl > 0;
    if (bolt.ttl) position.addScaledVector(bolt.velocity, dt);
  }
}

function updateDefense(dt) {
  for (const key of ['block', 'blockCooldown', 'dodge', 'dodgeCooldown']) {
    defense[key] = Math.max(0, defense[key] - dt);
  }
  if (melee) {
    melee.time -= dt;
    if (!melee.hit && melee.time < 0.31) {
      melee.hit = true;
      playerCenter.copy(player.position).y += 0.94;
      let nearest, range = 2.35;
      for (const enemy of enemies) {
        if (!enemy.hp) continue;
        enemyOrigin.copy(enemy.group.position).y += enemy.flying ? 0 : 0.84;
        strikeDirection.subVectors(enemyOrigin, playerCenter);
        const distance = strikeDirection.length();
        if (distance >= range) continue;
        strikeDirection.normalize();
        if (strikeDirection.x * Math.sin(melee.yaw) + strikeDirection.z * Math.cos(melee.yaw) > 0.35 &&
            clearShot(playerCenter, strikeDirection, distance)) {
          nearest = enemy;
          range = distance;
        }
      }
      if (nearest) damageEnemy(nearest);
    }
    if (melee.time <= 0) melee = null;
  }
  hitFlash = Math.max(0, hitFlash - dt);
  damageFlash = Math.max(0, damageFlash - dt * 2.8);
  blockFlash = Math.max(0, blockFlash - dt);
  damage.style.opacity = damageFlash;
  reticle.style.borderColor = hitFlash ? '#ffc778' : defense.block || blockFlash ? '#86e8ff' : '';
  const message = blockFlash ? 'BLOCKED' : defense.block ? 'GUARD' : defense.dodge ? 'DODGE' : hitFlash ? 'HIT' : '';
  if (combatStatus.textContent !== message) combatStatus.textContent = message;
}

const rayTargets = [ground, ...blockers, ...targetFaces, ...enemyHitMeshes];
function fire() {
  shot.fired = true;
  ray.setFromCamera(center, camera);
  ray.far = 65;
  const aim = ray.intersectObjects(rayTargets, false)[0];
  if (aim) shotPoint.copy(aim.point);
  else ray.ray.at(65, shotPoint);

  palm.getWorldPosition(muzzle);
  shotDirection.subVectors(shotPoint, muzzle);
  const distance = shotDirection.length();
  ray.set(muzzle, shotDirection.normalize());
  ray.far = distance + 0.06;
  const impact = ray.intersectObjects(rayTargets, false)[0];
  if (impact) {
    shotPoint.copy(impact.point);
    if (impact.object.userData.enemy) damageEnemy(impact.object.userData.enemy);
    const target = targets[impact.object.userData.target];
    if (target && !target.hit) {
      target.hit = true;
      hitFlash = 0.21;
      target.face.material.color.setHex(0x67e0be);
      target.face.material.emissive.setHex(0x149d7d);
      hits++;
      updateStatus();
    }
  }
  const positions = shotGeometry.getAttribute('position');
  positions.setXYZ(0, muzzle.x, muzzle.y, muzzle.z);
  positions.setXYZ(1, shotPoint.x, shotPoint.y, shotPoint.z);
  positions.needsUpdate = true;
  flash.position.copy(muzzle);
  beamTime = 0.14;
}

try {
  if (!new URLSearchParams(location.search).has('arena')) {
    const [district, response] = await Promise.all([
      new GLTFLoader().loadAsync('/midtown.glb'), fetch('/midtown-collision.json')
    ]);
    if (!response.ok) throw new Error('Midtown collision data unavailable');
    const footprints = await response.json();
    district.scene.updateMatrixWorld(true);
    mapBounds = new THREE.Box3().setFromObject(district.scene);
    mapBounds.max.y += 65;
    for (const o of arenaMeshes) scene.remove(o);
    scene.remove(ground);
    const stale = new Set([ground, ...blockers]);
    for (let i=rayTargets.length-1;i>=0;i--) if(stale.has(rayTargets[i])) rayTargets.splice(i,1);
    blockers.length = obstacles.length = sidewalks.length = 0;
    for (const {edges,height} of footprints) {
      const x=edges.flatMap(([a,,b])=>[a,b]), z=edges.flatMap(([,a,,b])=>[a,b]);
      obstacles.push({ edges, min:new THREE.Vector3(Math.min(...x),0,Math.min(...z)),
        max:new THREE.Vector3(Math.max(...x),height,Math.max(...z)) });
    }
    district.scene.traverse(o => {
      if (!o.isMesh) return;
      o.receiveShadow=true;
      blockers.push(o);
      rayTargets.push(o);
    });
    scene.add(district.scene);
    if (scene.fog) { scene.fog.near=120; scene.fog.far=920; }
    camera.far=1600;
    camera.updateProjectionMatrix();
    const credit=document.createElement('a');
    credit.href='/nyc-data';
    credit.textContent='NYC Open Data · © OpenStreetMap contributors';
    credit.style.color='inherit';
    document.getElementById('controls').append(document.createElement('br'),credit);
  }
  const { scene: armor, animations } = await new GLTFLoader().loadAsync('/armor.glb');
  const bounds = new THREE.Box3().setFromObject(armor, true);
  const scale = 1.84 / (bounds.max.y - bounds.min.y);
  armor.scale.setScalar(scale);
  armor.position.y = -bounds.min.y * scale;
  armor.traverse(object => {
    if (object.isSkinnedMesh) object.frustumCulled = false;
  });
  player.add(armor);
  palm = armor.getObjectByName('FX_Palm_R') ?? armor.getObjectByName('palm_flashR');
  if (!palm) throw new Error('Missing right palm attachment');
  mixer = new THREE.AnimationMixer(armor);
  for (const clip of animations) {
    const root = clip.tracks.find(track => track.name === 'root.position');
    // The controller owns altitude. Keep the baked hover bob around its baseline.
    if (root && ['Hover', 'Forward Flight', 'Flight Takeoff', 'Landing'].includes(clip.name)) {
      for (let i = 1; i < root.values.length; i += 3) {
        root.values[i] = oneShots.has(clip.name) ? 0 : root.values[i] - 0.36;
      }
    }
    const clipAction = mixer.clipAction(clip);
    if (oneShots.has(clip.name)) {
      clipAction.setLoop(THREE.LoopOnce, 1);
      clipAction.clampWhenFinished = true;
    }
    actions.set(clip.name, clipAction);
  }
  for (const name of ['Idle', 'Walk', 'Run', 'Hover', 'Forward Flight', ...oneShots]) {
    if (!actions.has(name)) throw new Error('Missing animation: ' + name);
  }
  mixer.addEventListener('finished', ({ action: ended }) => {
    if (ended !== action) return;
    if (animation === 'Flight Takeoff' && state.mode === 'takeoff') setMode('flight');
    if (animation === 'Landing' && state.mode === 'landing') setMode('ground');
    if (animation === 'Repulsor Right') shot = null;
  });
  scene.updateMatrixWorld(true);
  ready = true;
  shadow.visible = true;
  enter.hidden = false;
  updateStatus();
  play('Idle');
} catch (error) {
  status.textContent = 'Could not load Iron Flight: ' + error.message;
  console.error(error);
}

lookAt.set(0, 1.15, 0);
let previous = performance.now();
renderer.setAnimationLoop(now => {
  const dt = Math.min((now - previous) / 1000, 0.04);
  previous = now;
  if (ready) {
    updateMovement(dt);
    updateEnemies(dt);
    updateDefense(dt);
    mixer.update(dt);
    player.updateMatrixWorld(true);
    shadow.position.set(player.position.x, state.floor + 0.025, player.position.z);
    shadow.material.opacity = 0.3 / (1 + player.position.y - state.floor);
  }
  updateCamera(dt);
  for (const enemy of enemies) {
    if (enemy.hp) enemy.bar.quaternion.copy(enemy.group.quaternion).invert().multiply(camera.quaternion);
  }
  if (shot && !shot.fired && animation === 'Repulsor Right' && action.time >= 0.38) fire();
  beamTime = Math.max(0, beamTime - dt);
  beam.visible = flash.visible = beamTime > 0;
  shotMaterial.opacity = flash.material.opacity = beamTime / 0.14;
  renderer.render(scene, camera);
});

