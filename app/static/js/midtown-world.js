import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { createMidtownTraffic } from "./midtown-traffic.js";

const FACADE = [0x8b786c, 0x765949, 0xb9aa93, 0x668391, 0x757c81, 0x46657d, 0xa48c78, 0x726f69];
const CAPITAL = { empire: 0xd6c2a0, chrysler: 0xbac8d0, terminal: 0xc5ad89, avengers: 0x548cae };
const center = points => points.reduce((sum, p) => [sum[0] + p[0] / points.length, sum[1] + p[1] / points.length], [0, 0]);

function surfaceTexture(renderer, facade, seed) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  const image = ctx.createImageData(128, 128);
  let state = 1427 + seed * 7919;
  const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < image.data.length; i += 4) {
    const value = (facade ? 224 : 194) + (random() - 0.5) * (facade ? 25 : 52);
    image.data.set([value, value, value, 255], i);
  }
  ctx.putImageData(image, 0, 0);
  if (facade) {
    const glass = seed === 3 || seed === 5;
    if (!glass) {
      ctx.strokeStyle = "rgba(64,55,51,0.20)";
      ctx.lineWidth = 1;
      for (let y = 6; y < 128; y += 9) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(128, y);
        const offset = y % 2 ? 0 : 17;
        for (let x = offset; x < 128; x += 34) {
          ctx.moveTo(x, y);
          ctx.lineTo(x, y + 9);
        }
        ctx.stroke();
      }
    }
    for (const x of glass ? [9, 68] : [19, 77]) {
      const width = glass ? 51 : 33;
      ctx.fillStyle = "#96938b";
      ctx.fillRect(x - 3, 17, width + 6, 91);
      const sky = ctx.createLinearGradient(0, 21, 0, 104);
      sky.addColorStop(0, "#909fa7");
      sky.addColorStop(0.30, "#566a75");
      sky.addColorStop(0.48, "#404b56");
      sky.addColorStop(1, "#2b333b");
      ctx.fillStyle = sky;
      ctx.fillRect(x, 21, width, 83);
      if (seed % 3 === 0) {
        ctx.fillStyle = "#8a8171";
        ctx.fillRect(x + 3, 27, width - 6, 12);
      }
      ctx.fillStyle = "#58616a";
      ctx.fillRect(x + width / 2, 21, 2, 83);
      ctx.fillRect(x, 51, width, 2);
      ctx.fillStyle = "#c5c0b7";
      ctx.fillRect(x - 4, 105, width + 8, 3);
    }
    ctx.fillStyle = "#b9b4a8";
    ctx.fillRect(0, 0, 128, 4);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return texture;
}

export async function loadMidtown(scene, url, renderer) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Midtown data HTTP " + response.status);
  const data = await response.json();
  if (data.version !== 1) throw new Error("Unsupported Midtown data version");
  const palette = new Map();
  const material = color => {
    if (!palette.has(color)) palette.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.82 }));
    return palette.get(color);
  };
  FACADE.forEach((color, index) => { material(color).map = surfaceTexture(renderer, true, index); });
  for (const color of [0x363b40, 0xb0a99e, 0x858177]) material(color).map = surfaceTexture(renderer, false, color);
  const base = new THREE.Mesh(new THREE.PlaneGeometry(data.edge * 2 + 4, data.edge * 2 + 4), material(0x858177));
  const groundUV = base.geometry.attributes.uv;
  for (let i = 0; i < groundUV.count; i++) groundUV.setXY(i, groundUV.getX(i) * 210, groundUV.getY(i) * 210);
  base.rotation.x = -Math.PI / 2;
  base.receiveShadow = true;
  scene.add(base);
  const cube = new THREE.BoxGeometry();
  const leaf = new THREE.IcosahedronGeometry(1, 1);
  const trunk = new THREE.CylinderGeometry(0.12, 0.21, 1, 7);
  const bark = material(0x675449);
  const tint = new THREE.Color();
  const leafMat = material(0x3a653b);
  const rooftopMaterial = material(0x656b6a);
  const boxes = new THREE.Object3D();
  const visuals = new Map();
  const physicsChunks = new Set();

  function prism(points, height, y = 0) {
    const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 1 });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, y, 0);
    const { position, normal, uv } = geo.attributes;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), z = position.getZ(i);
      const u = Math.abs(normal.getY(i)) > 0.5 ? x : x * normal.getZ(i) - z * normal.getX(i);
      const v = Math.abs(normal.getY(i)) > 0.5 ? z : position.getY(i);
      uv.setXY(i, u / 5.6, v / 3.55);
    }
    geo.clearGroups();
    return geo;
  }

  function panel(x, y, z, width, height, depth, yaw = 0) {
    const geo = cube.clone();
    geo.scale(width, height, depth);
    geo.rotateY(yaw);
    geo.translate(x, y, z);
    const flat = geo.toNonIndexed();
    geo.dispose();
    const { position, uv } = flat.attributes;
    for (let i = 0; i < position.count; i++) {
      uv.setXY(i, position.getX(i) / 4, position.getZ(i) / 4);
    }
    flat.clearGroups();
    return flat;
  }

  function sign(group, text, x, y, z, width, color) {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 96;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#111c2b";
    ctx.fillRect(0, 0, 512, 96);
    ctx.fillStyle = color;
    ctx.fillRect(0, 88, 512, 8);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 36px system-ui";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 256, 46, 480);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture }));
    sprite.position.set(x, y, z);
    sprite.scale.set(width, width * 0.1875, 1);
    group.add(sprite);
  }

  function tiers(points, roof, kind) {
    if (!kind || kind === "terminal") return [];
    const [x, z] = center(points);
    const specs = kind === "empire" ? [[0.66, 43], [0.38, 34], [0.17, 35], [0.039, 27]]
      : kind === "chrysler" ? [[0.69, 30], [0.48, 28], [0.29, 28], [0.09, 22]]
      : [[0.67, 39], [0.39, 28], [0.17, 21]];
    return specs.map(([scale, height]) => {
      const footprint = points.map(p => [x + (p[0] - x) * scale, z + (p[1] - z) * scale]);
      const tier = { points: footprint, base: roof, height };
      roof += height;
      return tier;
    });
  }

  const footprints = Object.values(data.chunks).flatMap(chunk => chunk.buildings.map(([points]) => ({
    points,
    minX: Math.min(...points.map(point => point[0])),
    maxX: Math.max(...points.map(point => point[0])),
    minZ: Math.min(...points.map(point => point[1])),
    maxZ: Math.max(...points.map(point => point[1]))
  })));
  const plants = new Map();
  function hitsBuilding(x, z) {
    return footprints.some(box => x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ);
  }

  function sidewalk(width, x, z, ex, ez, side) {
    const length = Math.hypot(ex - x, ez - z);
    const dx = (ex - x) / length, dz = (ez - z) / length;
    const offset = side * (width / 2 + 1.06);
    return [(x + ex) / 2 + dz * offset, (z + ez) / 2 - dx * offset, dx, dz, length - 5];
  }

  function treesFor(chunk) {
    if (plants.has(chunk)) return plants.get(chunk);
    const trees = [];
    for (const [x, z, ex, ez, width, narrow] of chunk.roads) {
      if (narrow || width < 9 || Math.hypot(ex - x, ez - z) < 26) continue;
      const side = Math.round(x - ez) % 2 ? -1 : 1;
      const [cx, cz, dx, dz, length] = sidewalk(width, x, z, ex, ez, side);
      for (let offset = -length / 2 + 7; offset < length / 2 - 6; offset += 17) {
        if (Math.abs(offset) < 3 && width >= 11 && length > 27) continue;
        const tx = cx + dx * offset, tz = cz + dz * offset;
        if (!hitsBuilding(tx, tz) && !trees.some(([a, b]) => Math.hypot(tx - a, tz - b) < 6)) trees.push([tx, tz]);
      }
    }
    for (const points of chunk.parks) {
      const [x, z] = center(points);
      for (let i = 0; i < 24; i++) {
        const side = i % 2 ? -1 : 1;
        const row = Math.floor(i / 2) - 5.5;
        const off = side * 24;
        trees.push([x + row * 5.6 * 0.88 + off * 0.47, z + row * 5.6 * 0.47 - off * 0.88]);
      }
    }
    plants.set(chunk, trees);
    return trees;
  }

  function solids(chunk) {
    const buildings = chunk.buildings.flatMap(([points, height, , kind]) => [
      { points, height, base: 0 }, ...tiers(points, height, kind)
    ]);
    for (const [x, z, ex, ez, width, narrow] of chunk.roads) {
      if (narrow || Math.hypot(ex - x, ez - z) < 11) continue;
      for (const side of [-1, 1]) {
        const [cx, cz, dx, dz, length] = sidewalk(width, x, z, ex, ez, side);
        const points = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b]) =>
          [cx + dx * a * length / 2 + dz * b, cz + dz * a * length / 2 - dx * b]);
        buildings.push({ points, height: 0.13, base: 0 });
      }
    }
    for (const [x, z] of treesFor(chunk)) {
      buildings.push({ points: [[x-.15,z-.15],[x+.15,z-.15],[x+.15,z+.15],[x-.15,z+.15]], height: 3.4, base: 0 });
    }
    return buildings;
  }

  function makeChunk(chunk) {
    const group = new THREE.Group();
    const detail = new THREE.Group();
    group.add(detail);
    const geometry = new Map();
    const rooftopUnits = [];
    const trees = treesFor(chunk);
    function add(color, geo) {
      if (!geometry.has(color)) geometry.set(color, []);
      geometry.get(color).push(geo);
    }
    const intersections = new Map();
    for (const [x, z, ex, ez, width, narrow] of chunk.roads) {
      const length = Math.hypot(ex - x, ez - z);
      const angle = Math.atan2(x - ex, z - ez);
      const mx = (x + ex) / 2, mz = (z + ez) / 2;
      add(0xb0a99e, panel(mx, 0.011, mz, width + (narrow ? 1.4 : 4), 0.04, length + width / 2, angle));
      if (!narrow && length > 11) {
        for (const side of [-1, 1]) {
          const [sx, sz, , , sidewalkLength] = sidewalk(width, x, z, ex, ez, side);
          add(0xb0a99e, panel(sx, 0.065, sz, 2, 0.13, sidewalkLength, angle));
        }
      }
      add(0x363b40, panel(mx, 0.055, mz, width, 0.035, length + width / 2, angle));
      if (!narrow && width >= 11 && length > 32) {
        const dx = (ex - x) / length;
        const dz = (ez - z) / length;
        for (const side of [-1, 1]) {
          const lx = mx + dz * side * (width / 2 + 1.15);
          const lz = mz - dx * side * (width / 2 + 1.15);
          add(0x41484a, panel(lx, 2.45, lz, 0.11, 4.9, 0.11));
          add(0x545454, panel(lx, 0.17, lz, 0.31, 0.34, 0.31));
          add(0x41484a, panel(lx - dz * side * 0.38, 4.82, lz + dx * side * 0.38,
            0.12, 0.1, 0.84, angle + Math.PI * 0.5));
          add(0xe1d5ae, panel(lx - dz * side * 0.78, 4.77, lz + dx * side * 0.78,
            0.24, 0.1, 0.47, angle + Math.PI * 0.5));
        }
      }
      if (!narrow && length > 23) {
        const dx = (ex - x) / length;
        const dz = (ez - z) / length;
        for (const side of [-1, 1]) {
          add(0xbda36e, panel(mx + dz * 0.17 * side, 0.081, mz - dx * 0.17 * side,
            0.12, 0.014, length - 16, angle));
        }
        if (width >= 11 && length > 35) {
          for (const [sx, sz, direction] of [[x, z, 1], [ex, ez, -1]]) {
            for (let stripe = -width * 0.34; stripe <= width * 0.34; stripe += 1.15) {
              add(0xdedbd0, panel(sx + dx * 5.7 * direction + dz * stripe, 0.098,
                sz + dz * 5.7 * direction - dx * stripe, 0.51, 0.012, 2.3, angle));
            }
          }
        }
        for (const endpoint of [[x, z], [ex, ez]]) {
          const key = endpoint.join(",");
          intersections.set(key, (intersections.get(key) || 0) + 1);
        }
      }
    }
    for (const [key, count] of intersections) {
      if (count < 3) continue;
      const [x, z] = key.split(",").map(Number);
      add(0x363b40, panel(x, 0.080, z, 9, 0.015, 9));
    }
    for (const [points, height, style, kind] of chunk.buildings) {
      const [x, z] = center(points);
      add(FACADE[style], prism(points, height));
      const cap = points.map(p => [x + (p[0] - x) * 0.89, z + (p[1] - z) * 0.89]);
      add(0x777472, prism(cap, 0.65, height));
      for (const tier of tiers(points, height, kind)) {
        add(CAPITAL[kind], prism(tier.points, tier.height, tier.base));
      }
      if (kind === "terminal") {
        add(0x947c63, panel(x, height + 2, z, 33, 4, 20, 0.49));
        for (let n = -2; n <= 2; n++) add(0xcebe9f, panel(x + n * 5, 6, z + 13, 1.3, 12, 1.3));
      }
      if (!kind && height > 12) rooftopUnits.push([x, height + 1.08, z, style]);
    }
    for (const points of chunk.parks) {
      add(0x779254, prism(points, 0.12));
      const [x, z] = center(points);
      add(0xc9bda3, panel(x, 0.14, z, 7, 0.04, 70, -0.49));

    }
    for (const [name, x, z, kind] of chunk.landmarks) {
      const labelHeight = { square: 12, park: 5, empire: 245, chrysler: 203, terminal: 31, avengers: 177 }[kind];
      sign(group, name, x, labelHeight, z, kind === "park" ? 19 : 38, kind === "avengers" ? "#6fcaff" : "#f6cb8c");
      if (kind === "square") {
        const boards = [[-12, -8, "#f15e8d"], [10, -13, "#70caff"], [9, 12, "#ffb85c"], [-9, 11, "#8ad8bd"]];
        for (let i = 0; i < boards.length; i++) {
          const [dx, dz, color] = boards[i];
          const y = 7 + i * 2;
          sign(detail, ["MIDTOWN", "BROADWAY", "IRON FLIGHT", "42ND STREET"][i], x + dx, y, z + dz, 14, color);
        }
      }
    }

    for (const [color, parts] of geometry) {
      const merged = mergeGeometries(parts);
      for (const part of parts) part.dispose();
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, material(color));
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    if (rooftopUnits.length) {
      const mesh = new THREE.InstancedMesh(cube, rooftopMaterial, rooftopUnits.length);
      rooftopUnits.forEach(([x, y, z, style], index) => {
        boxes.position.set(x, y, z);
        boxes.scale.set(2.3 + style * 0.26, 0.86, 2.2);
        boxes.rotation.set(0, 0.49, 0);
        boxes.updateMatrix();
        mesh.setMatrixAt(index, boxes.matrix);
      });
      detail.add(mesh);
    }
    if (trees.length) {
      const trunks = new THREE.InstancedMesh(trunk, bark, trees.length);
      const canopy = new THREE.InstancedMesh(leaf, leafMat, trees.length * 3);
      trees.forEach(([x, z], i) => {
        const height = 3.4 + Math.abs(Math.sin(x * 73 + z)) * 1.3;
        boxes.position.set(x, height * 0.48, z);
        boxes.scale.set(1, height * 0.96, 1);
        boxes.rotation.set(0, 0, 0);
        boxes.updateMatrix();
        trunks.setMatrixAt(i, boxes.matrix);
        for (let branch = 0; branch < 3; branch++) {
          const angle = branch * Math.PI * 2 / 3 + z;
          boxes.position.set(x + Math.cos(angle) * 0.79, height + branch * 0.31, z + Math.sin(angle) * 0.79);
          boxes.scale.set(1.58, branch === 0 ? 2.07 : 1.58, 1.49);
          boxes.rotation.set(0, angle, 0);
          boxes.updateMatrix();
          canopy.setMatrixAt(i * 3 + branch, boxes.matrix);
          canopy.setColorAt(i * 3 + branch, tint.setScalar(0.72 + 0.12 * branch + 0.17 * Math.abs(Math.sin(x))));
        }
      });
      trunks.name = "Midtown tree trunks";
      canopy.name = "Midtown tree crowns";
      trunks.castShadow = canopy.castShadow = true;
      detail.add(trunks, canopy);
    }
    scene.add(group);
    return { group, detail };
  }

  const chunks = Object.entries(data.chunks).map(([key, value]) => {
    const [x, z] = key.split(",").map(i => (Number(i) + 0.5) * data.chunkSize);
    return { key, x, z, value };
  });
  const traffic = createMidtownTraffic(scene, data.chunks);
  let lastX = Infinity, lastZ = Infinity, lastY = Infinity;
  return {
    edge: data.edge, spawn: new THREE.Vector3(data.spawn[0], 0.13, data.spawn[1]),
    animate(dt, position) { traffic.update(dt, position); },
    update(position, physics) {
      if (Math.hypot(position.x - lastX, position.z - lastZ) < 12 && Math.abs(position.y - lastY) < 20) return;
      lastX = position.x; lastZ = position.z; lastY = position.y;
      const horizon = Math.min(870, 480 + position.y * 1.1);
      for (const { key, x, z, value } of chunks) {
        const distance = Math.hypot(position.x - x, position.z - z);
        let built = visuals.get(key);
        if (distance < horizon) {
          if (!built) {
            built = makeChunk(value);
            visuals.set(key, built);
          }
          built.detail.visible = distance < 245 && position.y < 140;
        } else if (built && distance > horizon + 95) {
          scene.remove(built.group);
          built.group.traverse(object => {
            if (object.isSprite) {
              object.material.map.dispose();
              object.material.dispose();
            } else if (object.geometry && object.geometry !== cube && object.geometry !== leaf && object.geometry !== trunk) object.geometry.dispose();
          });
          visuals.delete(key);
        }
        if (distance < 330 && !physicsChunks.has(key)) {
          physics.setChunkSolids(key, solids(value));
          physicsChunks.add(key);
        } else if (distance > 425 && physicsChunks.delete(key)) physics.setChunkSolids(key, []);
      }
    }
  };
}
