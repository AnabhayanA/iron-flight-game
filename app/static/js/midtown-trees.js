import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

function rng(seed) {
  return () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function foliageTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d");
  const random = rng(271);
  for (let i = 0; i < 1550; i++) {
    const angle = random() * Math.PI * 2;
    const radius = 112 * Math.sqrt(random()) * (0.84 + 0.12 * Math.sin(angle * 5));
    const x = 128 + Math.cos(angle) * radius;
    const y = 128 + Math.sin(angle) * radius;
    const shade = random();
    ctx.fillStyle = `hsl(${80 + shade * 26} ${25 + shade * 16}% ${24 + shade * 28}%)`;
    ctx.beginPath();
    ctx.ellipse(x, y, 3 + random() * 5, 1.7 + random() * 2.7, angle, 0, Math.PI * 2);
    ctx.fill();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

function barkTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#706358";
  ctx.fillRect(0, 0, 64, 128);
  const random = rng(709);
  for (let i = 0; i < 380; i++) {
    ctx.fillStyle = random() < 0.52 ? "#3c3328" : "#9b8f79";
    ctx.globalAlpha = 0.15 + random() * 0.28;
    ctx.fillRect(random() * 64, random() * 128, 0.5 + random() * 2, 5 + random() * 36);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

function treeShape(seed, far) {
  const random = rng(seed);
  const wood = [];
  const leaves = [];
  const up = new THREE.Vector3(0, 1, 0);
  const matrix = new THREE.Matrix4();
  const unit = new THREE.Vector3(1, 1, 1);
  const rotation = new THREE.Quaternion();
  const object = new THREE.Object3D();
  function branch(start, end, base, tip) {
    const direction = end.clone().sub(start);
    const geometry = new THREE.CylinderGeometry(tip, base, direction.length(), far ? 5 : 7, 1);
    rotation.setFromUnitVectors(up, direction.normalize());
    matrix.compose(start.clone().lerp(end, 0.5), rotation, unit);
    wood.push(geometry.applyMatrix4(matrix));
  }
  function cluster(point, size, count) {
    for (let i = 0; i < count; i++) {
      object.position.copy(point);
      object.position.x += (random() - 0.5) * size * 0.36;
      object.position.z += (random() - 0.5) * size * 0.36;
      object.rotation.set((random() - 0.5) * 1.65, i * 2.399, (random() - 0.5) * 0.7);
      object.updateMatrix();
      leaves.push(new THREE.PlaneGeometry(size, size * (0.83 + random() * 0.2)).applyMatrix4(object.matrix));
    }
  }
  const base = new THREE.Vector3();
  const fork = new THREE.Vector3(0.09, 2.7, -0.09);
  const top = new THREE.Vector3(-0.19, 6.0, 0.2);
  branch(base, fork, 0.23, 0.17);
  branch(fork, top, 0.17, 0.035);
  if (far) {
    cluster(new THREE.Vector3(0, 5.25, 0), 6.8, 5);
  } else {
    for (let i = 0; i < 10; i++) {
      const angle = i * 2.399 + random() * 0.44;
      const height = 3.05 + i * 0.23;
      const radius = 1.35 + random() * 1.9 - i * 0.075;
      const start = new THREE.Vector3(0, height, 0);
      const end = new THREE.Vector3(Math.sin(angle) * radius, height + 0.88 + random() * 0.98, Math.cos(angle) * radius);
      const bend = start.clone().lerp(end, 0.54);
      bend.y -= 0.16;
      branch(start, bend, 0.095 - i * 0.004, 0.043);
      branch(bend, end, 0.043, 0.012);
      cluster(end, 2.7 + random() * 1.35, 3);
    }
    cluster(top, 3.0, 3);
  }
  const merge = pieces => {
    const result = mergeGeometries(pieces);
    for (const piece of pieces) piece.dispose();
    return result;
  };
  return [merge(wood), merge(leaves)];
}

export function replaceBryantCanopies(district) {
  const roots = new Map();
  const point = new THREE.Vector3();
  district.traverse(mesh => {
    if (!mesh.isMesh || mesh.material.name !== "Park canopy") return;
    const positions = mesh.geometry.getAttribute("position");
    const indices = mesh.geometry.index;
    for (let i = 0; i < positions.count; i++) {
      if (positions.getY(i) < 7.15) continue;
      mesh.localToWorld(point.fromBufferAttribute(positions, i));
      roots.set(`${point.x.toFixed(2)},${point.z.toFixed(2)}`, { x: point.x, z: point.z });
    }
    const flat = [];
    for (let i = 0; i < (indices?.count || positions.count); i += 3) {
      const triangle = [0, 1, 2].map(offset => indices ? indices.getX(i + offset) : i + offset);
      if (triangle.every(index => positions.getY(index) < 0.22)) flat.push(...triangle);
    }
    mesh.geometry.setIndex(flat);
    mesh.geometry.clearGroups();
    mesh.geometry.setDrawRange(0, flat.length);
    if (!flat.length) return;
    mesh.material = mesh.material.clone();
    mesh.material.color.set(0x5d7646);
    mesh.material.roughness = 0.97;
    mesh.material.onBeforeCompile = shader => {
      shader.vertexShader = "varying vec2 parkGround;\n" + shader.vertexShader.replace(
        "#include <begin_vertex>", "#include <begin_vertex>\n parkGround=position.xz;");
      shader.fragmentShader = "varying vec2 parkGround;\n" + shader.fragmentShader.replace(
        "#include <color_fragment>", `#include <color_fragment>
        float grain=fract(sin(dot(floor(parkGround*38.0),vec2(5.312,71.892)))*9183.513);
        float lawn=sin(parkGround.x*.64+sin(parkGround.y*.72))*sin(parkGround.y*.53);
        diffuseColor.rgb*=0.88+grain*.12+lawn*.12;`);
    };
  });
  return [...roots.values()].sort((a, b) => a.x - b.x || a.z - b.z);
}

export function createBryantTrees(scene, roots) {
  const bark = new THREE.MeshStandardMaterial({ map: barkTexture(), roughness: 0.91 });
  const leaf = new THREE.MeshStandardMaterial({
    map: foliageTexture(), alphaTest: 0.48, side: THREE.DoubleSide, roughness: 0.85
  });
  const wind = { value: 0 };
  leaf.onBeforeCompile = shader => {
    shader.uniforms.parkWind = wind;
    shader.vertexShader = "uniform float parkWind;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\n transformed.x += sin(parkWind + position.y * .7 + instanceMatrix[3].x * .2) * .013 * position.y;"
    );
  };

  const groups = [false, true].map((far, lod) => Array.from({ length: 3 }, (_, variant) =>
    treeShape(719 + variant * 379, far).map((geometry, part) => {
      const mesh = new THREE.InstancedMesh(geometry, part ? leaf : bark, roots.length);
      mesh.name = `Bryant trees ${lod ? "far" : "near"} ${variant} ${part ? "canopy" : "branches"}`;
      mesh.count = 0;
      mesh.castShadow = !far;
      mesh.receiveShadow = true;
      scene.add(mesh);
      return mesh;
    })
  ));
  const random = rng(893);
  const instances = roots.map((root, i) => ({
    ...root, variant: i % 3, scale: 0.89 + random() * 0.34,
    yaw: random() * Math.PI * 2, color: new THREE.Color().setHSL(0.16 + random() * 0.14, 0.12, 0.68 + random() * 0.17)
  }));
  const dummy = new THREE.Object3D();
  const edging = new THREE.InstancedMesh(
    new THREE.RingGeometry(0.72, 0.82, 12).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x817970, roughness: 0.92 }), roots.length);
  const beds = new THREE.InstancedMesh(
    new THREE.CircleGeometry(0.74, 12).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x544438, roughness: 0.98 }), roots.length);
  for (const mesh of [beds, edging]) {
    mesh.name = "Bryant tree planters";
    mesh.receiveShadow = true;
    mesh.count = 0;
    scene.add(mesh);
  }

  return {
    roots,
    animate(dt) { wind.value += dt * 1.3; },
    update(player, density) {
      for (const lod of groups) for (const pair of lod) for (const mesh of pair) mesh.count = 0;
      beds.count = edging.count = 0;
      for (let i = 0; i < instances.length; i++) {
        if (density === "low" && i % 3 === 1) continue;
        const { x, z, scale, yaw, variant, color } = instances[i];
        const distance = Math.hypot(x - player.x, z - player.z, player.y);
        if (distance > 550) continue;
        const pair = groups[distance > (density === "high" ? 155 : 105) ? 1 : 0][variant];
        dummy.position.set(x, 0.08, z);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(scale * (0.89 + variant * 0.12), scale, scale);
        dummy.updateMatrix();
        for (const mesh of pair) mesh.setMatrixAt(mesh.count++, dummy.matrix);
        pair[1].setColorAt(pair[1].count - 1, color);
        if (distance > 120) continue;
        dummy.scale.setScalar(1);
        dummy.position.y = 0.12;
        dummy.updateMatrix();
        beds.setMatrixAt(beds.count++, dummy.matrix);
        dummy.position.y = 0.128;
        dummy.updateMatrix();
        edging.setMatrixAt(edging.count++, dummy.matrix);
      }
      for (const mesh of [beds, edging]) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
      for (const lod of groups) for (const pair of lod) for (const mesh of pair) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
    }
  };
}
