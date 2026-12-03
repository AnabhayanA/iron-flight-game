import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createMidtownTraffic } from "./midtown-traffic.js";
import { createMidtownSignals, signalPlacement } from "./midtown-signals.js";
import { addBryantRoofDetails } from "./midtown-rooftops.js";
import { createBryantTrees, replaceBryantCanopies } from "./midtown-trees.js";
import { createMidtownPedestrians } from "./midtown-pedestrians.js";

const ORIGIN_X = -27.3;
const ORIGIN_Z = -160.1;
const CELL = 160;

function addFacadeVariation(material, kind, brickMaps) {
  const glazing = kind === "glass";
  const brick = kind === "brick" && brickMaps;
  if (brick) {
    material.normalMap = brickMaps.normal;
    material.normalScale.set(0.62, 0.62);
    material.roughnessMap = brickMaps.roughness;
  }
  material.onBeforeCompile = shader => {
    shader.vertexShader = "varying vec3 facadeWorld;\n" + shader.vertexShader.replace(
      "#include <worldpos_vertex>",
      "#include <worldpos_vertex>\n facadeWorld=(modelMatrix*vec4(transformed,1.0)).xyz;" +
      (brick ? "\n vec3 face=abs(mat3(modelMatrix)*normal); vec2 brickUV=vec2(face.x>face.z?facadeWorld.z:facadeWorld.x,facadeWorld.y)/3.0; vNormalMapUv=brickUV; vRoughnessMapUv=brickUV;" : ""));
    const shade = glazing
      ? "float bay=fract(sin(dot(floor(facadeWorld*vec3(.37,.31,.37)),vec3(23.1,47.3,73.2)))*15731.7); diffuseColor.rgb *= .78 + bay*.31;"
      : kind === "roof"
        ? "vec2 seam=abs(fract(facadeWorld.xz/4.0)-.5); float tar=smoothstep(.47,.50,max(seam.x,seam.y)); diffuseColor.rgb *= .87-.17*tar+.12*sin(facadeWorld.x*.31)*sin(facadeWorld.z*.28);"
        : "float grain=fract(sin(dot(floor(facadeWorld*24.0),vec3(13.1,27.7,51.3)))*19713.6); float stain=sin(facadeWorld.x*.32+facadeWorld.z*.37)*sin(facadeWorld.y*.33); float district=sin(facadeWorld.x*.043)*sin(facadeWorld.z*.039)*.5+.5; diffuseColor.rgb *= mix(vec3(.64,.59,.55),vec3(.98,1.04,1.12),district)*(.94+grain*.15+stain*.10);";
    if (brick) shader.uniforms.midtownBrick = { value: brickMaps.albedo };
    const windowTint = kind === "brick" || kind === "stone"
      ? "\n float atlasPane=0.0;\n#ifdef USE_MAP\n vec3 atlas=texture2D(map,vMapUv).rgb; atlasPane=(1.0-smoothstep(.026,.085,max(max(atlas.r,atlas.g),atlas.b)))*(1.0-smoothstep(.10,.66,abs(normalize(cross(dFdx(facadeWorld),dFdy(facadeWorld))).y)));\n#endif\n"
      : "";
    shader.fragmentShader = "varying vec3 facadeWorld;\n" + (brick ? "uniform sampler2D midtownBrick;\n" : "") +
      shader.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\n" + shade + windowTint +
      (brick ? "\n vec3 baseBrick=texture2D(midtownBrick,vNormalMapUv).rgb; diffuseColor.rgb *= mix(vec3(1.0),baseBrick*2.0,.52*(1.0-atlasPane));" : "") +
      (windowTint ? "\n diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.085,.13,.175)*(0.83+.19*sin(facadeWorld.y*.71)),atlasPane*.80);" : ""));
    if (brick) shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_maps>",
      "vec3 atlasBaseNormal=normal;\n#include <normal_fragment_maps>\n normal=normalize(mix(normal,atlasBaseNormal,atlasPane));");
  };
  material.customProgramCacheKey = () => "midtown-" + kind + (brick ? "-mapped" : "");
}

function makeSignals(scene, signals) {
  const locations = [...signals.junctions.values()];
  const capacity = 28;
  const geometry = new THREE.BoxGeometry();
  const create = color => {
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.76 }), capacity);
    mesh.count = 0;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  };
  const poles = create(0x404746);
  const boxes = create(0x534b32);
  const lenses = create(0xffffff);
  lenses.name = "Midtown signal lamps";
  lenses.material = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const turnLenses = create(0xffffff);
  const pedestrianLenses = create(0xffffff);
  const matrix = new THREE.Object3D();
  const color = new THREE.Color();
  let elapsed = 0, lastSecond = -1, selected = [];
  return (dt, player) => {
    elapsed += dt;
    const second = Math.floor(elapsed);
    if (second === lastSecond) return;
    lastSecond = second;
    selected = player.y > 110 ? [] : locations.map(item => ({
      item, distance: Math.hypot(item.x - player.x, item.z - player.z)
    })).filter(entry => entry.distance < 160).sort((a,b) => a.distance - b.distance).slice(0, capacity);
    for (const mesh of [poles, boxes, lenses, turnLenses, pedestrianLenses]) mesh.count = selected.length;
    selected.forEach(({item}, index) => {
      const approach = item.approaches[0];
      const { x, z, heading } = signalPlacement(item, approach);
      const state = signals.indication(item, approach.dx, approach.dz);
      const turn = signals.indication(item, approach.dx, approach.dz, "left");
      const lamp = { red: 0xe84639, yellow: 0xffbb35, green: 0x4abe79 };
      const lampHeight = value => ({ red: 4.48, yellow: 4.29, green: 4.10 })[value];
      for (const [mesh, y, width, height, depth] of [[poles, 2.15, 0.12, 4.3, 0.12], [boxes,4.26,0.3,0.72,0.26],
        [lenses,lampHeight(state),0.23,0.16,0.27],
        [turnLenses, lampHeight(turn), 0.13, 0.15, 0.26], [pedestrianLenses, 2.36, 0.24, 0.23, 0.2]]) {
        const side = mesh === turnLenses ? 0.23 : mesh === pedestrianLenses ? 0.1 : 0;
        matrix.position.set(x+Math.cos(heading)*side,y,z-Math.sin(heading)*side);
        matrix.rotation.y = heading;
        matrix.scale.set(width,height,depth);
        matrix.updateMatrix();
        mesh.setMatrixAt(index,matrix.matrix);
      }
      lenses.setColorAt(index,color.setHex(lamp[state]));
      turnLenses.setColorAt(index,color.setHex(lamp[turn]));
      pedestrianLenses.setColorAt(index,color.setHex(signals.pedestrian(item) ? 0xe6f9e6 : 0xe95b34));
    });
    for (const mesh of [poles, boxes, lenses, turnLenses, pedestrianLenses]) mesh.instanceMatrix.needsUpdate = true;
    for (const mesh of [lenses, turnLenses, pedestrianLenses]) {
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  };
}

export async function loadAuthoredMidtown(scene, dataUrl, renderer, progress = () => {}) {
  const url = new URL(dataUrl, location.href);
  const getJSON = async input => {
    const response = await fetch(input);
    if (!response.ok) throw new Error("Midtown data unavailable: " + response.status);
    return response.json();
  };
  const textureLoader = new THREE.TextureLoader();
  const [{ scene: district }, shapes, osm, brickMaps] = await Promise.all([
    new GLTFLoader().loadAsync(new URL("authored.glb", url).href, event => {
      if (event.lengthComputable) progress("city", 0.95 * event.loaded / event.total);
    }).then(asset => { progress("city", 1); return asset; }),
    getJSON(new URL("authored-collision.json", url)).then(data => { progress("collision", 1); return data; }),
    getJSON(url).then(data => { progress("streets", 1); return data; }),
    Promise.all(["diff", "nor_gl", "rough"].map(name =>
      textureLoader.loadAsync(new URL("brick-" + name + ".jpg", url).href)
        .then(texture => { progress(name, 1); return texture; })
    )).then(([albedo, normal, roughness]) => {
      albedo.colorSpace = THREE.SRGBColorSpace;
      for (const texture of [albedo, normal, roughness]) {
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
      }
      return { albedo, normal, roughness };
    })
  ]);
  district.position.set(ORIGIN_X, 0, ORIGIN_Z);
  district.updateMatrixWorld(true);
  const trees = createBryantTrees(scene, replaceBryantCanopies(district));
  const meshes = [];
  const position = new THREE.Vector3();
  const point = new THREE.Vector3();
  const glass = new Set();
  const cheapMaterials = new Map();
  const asphalt = new Set();
  const facadeMaterials = new Set();
  for (const object of district.children) {
    object.traverse(node => {
      if (!node.isMesh) return;
      node.userData.detailMaterial = node.material;
      node.receiveShadow = true;
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      for (const material of materials) {
        if (material.map) material.map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        if (/Road asphalt/i.test(material.name) && !asphalt.has(material)) {
          asphalt.add(material);
          material.onBeforeCompile = shader => {
            shader.vertexShader = "varying vec2 roadWorld;\n" + shader.vertexShader.replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\n roadWorld=(modelMatrix*vec4(transformed,1.0)).xz;");
            shader.fragmentShader = "varying vec2 roadWorld;\n" + shader.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\n float aggregate=fract(sin(dot(floor(roadWorld*26.0),vec2(12.9898,78.233)))*43758.5453);\n float wear=sin(roadWorld.x*.23)*sin(roadWorld.y*.29);\n diffuseColor.rgb *= 0.91 + aggregate*0.15 + wear*0.075;");
          };
        }
        if (!facadeMaterials.has(material)) {
          facadeMaterials.add(material);
          if (/terracotta|brick/i.test(material.name)) {
            material.roughness = 0.87;
            material.color.setHex(/terracotta/i.test(material.name) ? 0xa47562 : 0xa0816b);
            addFacadeVariation(material, "brick", brickMaps);
          } else if (/limestone|precast|masonry|concrete/i.test(material.name) && !/sidewalk/i.test(material.name)) {
            material.roughness = 0.76;
            material.color.setHex(/limestone/i.test(material.name) ? 0xc7af91 : 0xa4a09a);
            addFacadeVariation(material, "stone");
          } else if (/bronze|painted steel/i.test(material.name)) {
            material.roughness = 0.45;
            material.metalness = 0.28;
          } else if (/roof membrane/i.test(material.name)) {
            material.roughness = 0.94;
            material.color.setHex(0x62676a);
            addFacadeVariation(material, "roof");
          }
        }
        if (/glass|glazing/i.test(material.name) && !glass.has(material)) {
          glass.add(material);
          material.roughness = 0.38;
          material.metalness = 0.24;
          material.color.lerp(new THREE.Color(0x7e9cae), 0.45);
          addFacadeVariation(material, "glass");
        }
      }
    });
    const bounds = new THREE.Box3().setFromObject(object);
    if (!bounds.isEmpty()) meshes.push({ object, bounds });
  }
  scene.add(district);
  const signs = new THREE.Group();
  scene.add(signs);
  for (const chunk of Object.values(osm.chunks)) {
    for (const [name, x, z, kind] of chunk.landmarks) {
      const canvas = document.createElement("canvas");
      canvas.width = 512;
      canvas.height = 80;
      const context = canvas.getContext("2d");
      context.fillStyle = kind === "park" ? "#274c3a" : "#273846";
      context.fillRect(0, 0, 512, 80);
      context.strokeStyle = "#b8c5b9";
      context.strokeRect(5, 5, 502, 70);
      context.fillStyle = "#f6edda";
      context.font = "600 33px system-ui";
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(name, 256, 40, 474);
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      const badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture }));
      badge.position.set(x, { square: 10, park: 5, empire: 265, chrysler: 260, terminal: 31, avengers: 205 }[kind], z);
      badge.scale.set(kind === "park" ? 14 : 25, kind === "park" ? 2.2 : 3.9, 1);
      signs.add(badge);
    }
  }
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1500, 1500),
    new THREE.MeshStandardMaterial({ color: 0x666b6c, roughness: 0.98 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.12;
  ground.receiveShadow = true;
  scene.add(ground);

  const collision = new Map();
  for (const { edges, height } of shapes) {
    const points = edges.map(([x, z]) => [x + ORIGIN_X, z + ORIGIN_Z]);
    if (points.length < 3 || height < 0.05) continue;
    const [x, z] = points.reduce(([cx, cz], [px, pz]) => [cx + px / points.length, cz + pz / points.length], [0, 0]);
    const key = Math.floor(x / CELL) + "," + Math.floor(z / CELL);
    if (!collision.has(key)) collision.set(key, []);
    collision.get(key).push({ points, height, base: 0 });
  }
  const park = Object.values(osm.chunks).flatMap(chunk => chunk.landmarks).find(landmark => landmark[3] === "park");
  const updateRoofs = addBryantRoofDetails(scene, collision, [park[1], park[2]]);
  const signals = createMidtownSignals(osm.chunks);
  const traffic = createMidtownTraffic(scene, osm.chunks, signals);
  const drawSignals = makeSignals(scene, signals);
  const pedestrians = createMidtownPedestrians(scene, signals, trees.roots);
  const active = new Set();
  let lastX = Infinity, lastZ = Infinity, lastY = Infinity;
  let range = 610;
  let crowd = "medium", planting = "medium";
  let wasAirborne = false;
  return {
    edge: 730, heading: -0.50, spawn: new THREE.Vector3(osm.spawn[0], 0.17, osm.spawn[1]),
    setRange(value) {
      range = value;
      lastX = Infinity;
    },
    alertPedestrians(position) { pedestrians.alert(position); },
    get activePedestrians() { return pedestrians.active; },
    setDensity(nextCrowd, nextPlanting) {
      crowd = nextCrowd;
      planting = nextPlanting;
      lastX = Infinity;
    },
    animate(dt, player, physics, camera) {
      signals.advance(dt);
      const airborne = physics.flying || !physics.grounded;
      const landed = wasAirborne && !airborne;
      wasAirborne = airborne;
      traffic.update(dt, player);
      pedestrians.update(dt, player, { density: crowd, vehicleAt: traffic.vehicleAt, trace: physics.trace, landed, camera });
      trees.animate(dt);
      drawSignals(dt, player);
    },
    update(player, physics) {
      if (Math.hypot(lastX - player.x, lastZ - player.z) < 14 && Math.abs(lastY - player.y) < 20) return;
      lastX = player.x; lastZ = player.z; lastY = player.y;
      position.set(player.x, 0, player.z);
      updateRoofs(player);
      trees.update(player, planting);
      for (const sign of signs.children) sign.visible = sign.position.distanceTo(player) < 195;
      for (const { object, bounds } of meshes) {
        bounds.clampPoint(position, point);
        const distance = Math.hypot(point.x - player.x, point.z - player.z);
        object.visible = distance < range + player.y * 0.8;
        object.traverse(node => {
          if (!node.isMesh) return;
          node.castShadow = distance <= 52 && bounds.max.y > 10;
          const original = node.userData.detailMaterial;
          const lowDetail = distance > 300 && bounds.max.y > 10;
          if (lowDetail && !node.userData.distanceMaterial) {
            const simplify = material => {
              if (!cheapMaterials.has(material)) cheapMaterials.set(material, new THREE.MeshLambertMaterial({
                color: material.color, side: material.side
              }));
              return cheapMaterials.get(material);
            };
            node.userData.distanceMaterial = Array.isArray(original) ? original.map(simplify) : simplify(original);
          }
          node.material = lowDetail ? node.userData.distanceMaterial : original;
        });
      }
      for (const [key, entries] of collision) {
        const [x, z] = key.split(",").map(index => (Number(index) + 0.5) * CELL);
        const distance = Math.hypot(x - player.x, z - player.z);
        if (distance < 325 && !active.has(key)) {
          physics.setChunkSolids(key, entries);
          active.add(key);
        } else if (distance > 430 && active.delete(key)) physics.setChunkSolids(key, []);
      }
    }
  };
}
