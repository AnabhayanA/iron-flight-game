import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";

const COUNTS = { off: 0, low: 6, medium: 12, high: 18 };
const HEIGHTS = [1.65, 1.73, 1.68, 1.78, 1.71, 1.88];
// Existing bench at Blender (-103.03, -49.20), transformed by the Midtown export origin.
const PARK_SEAT = { x: -44.03, z: 4.64, heading: 1.0645 };
const CLOTHING = [0xffffff, 0xb5c5dc, 0xd2bea9, 0xaebfa9];
const RIGHT = new THREE.Vector3(1, 0, 0);
const DEPTH = new THREE.Vector3(0, 0, 1);
const CLEARANCE_AXES = [RIGHT, DEPTH, RIGHT.clone().negate(), DEPTH.clone().negate()];
const turn = new THREE.Quaternion();
const swingRotation = new THREE.Quaternion();
const aim = new THREE.Vector3();
const contact = new THREE.Vector3();
const neutral = new THREE.Quaternion();
const PHONE_GEOMETRY = new THREE.BoxGeometry(0.065, 0.115, 0.012);
const PHONE_MATERIAL = new THREE.MeshStandardMaterial({ color: 0x29343c, roughness: 0.42, metalness: 0.12 });

function findBone(model, name) {
  const source = "Bip01 " + name;
  return model.getObjectByName(source) || model.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(source));
}

function joint(model, name, axis, swingAxis) {
  const bone = findBone(model, name);
  if (!bone) return () => {};
  const rest = bone.quaternion.clone();
  const inverse = bone.getWorldQuaternion(neutral).invert();
  const local = axis.clone().applyQuaternion(inverse);
  const swing = swingAxis?.clone().applyQuaternion(inverse);
  return (amount, bend = 0) => {
    bone.quaternion.copy(rest);
    if (swing && bend) bone.quaternion.multiply(swingRotation.setFromAxisAngle(swing, bend));
    bone.quaternion.multiply(turn.setFromAxisAngle(local, amount));
  };
}

function createCivilian(asset, index, appearance) {
  const model = clone(asset.scene);
  const root = new THREE.Group();
  const normalization = new THREE.Group();
  root.name = "Midtown civilian " + (index + 1);
  root.add(normalization);
  normalization.add(model);
  // SkinnedMesh updates its inverse bind matrix during this traversal.
  root.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model, true);
  const height = HEIGHTS[index];
  const scale = height / (bounds.max.y - bounds.min.y);
  normalization.scale.setScalar(scale);
  normalization.position.y = -bounds.min.y * scale;
  model.traverse(node => {
    if (!node.isSkinnedMesh) return;
    node.frustumCulled = false;
    node.receiveShadow = true;
    const vary = material => {
      if (!/_body$/i.test(material.name)) return material;
      const copy = material.clone();
      copy.color.setHex(CLOTHING[appearance % CLOTHING.length]);
      return copy;
    };
    node.material = Array.isArray(node.material) ? node.material.map(vary) : vary(node.material);
  });
  const hand = findBone(model, "R Hand");
  const phoneProp = new THREE.Mesh(PHONE_GEOMETRY, PHONE_MATERIAL);
  phoneProp.name = "Civilian phone";
  phoneProp.visible = false;
  root.add(phoneProp);
  root.updateMatrixWorld(true);
  const sides = ["L", "R"].map(side => {
    const arm = findBone(model, side + " UpperArm");
    const shoulderX = Math.sign(arm?.getWorldPosition(aim).x || (side === "L" ? -1 : 1));
    const elbowAxis = RIGHT.clone().applyAxisAngle(DEPTH, shoulderX * 1.32);
    return {
      drop: joint(model, side + " UpperArm", DEPTH, RIGHT),
      shoulderX,
      elbow: joint(model, side + " Forearm", elbowAxis),
      thigh: joint(model, side + " Thigh", RIGHT),
      shin: joint(model, side + " Calf", RIGHT),
      foot: joint(model, side + " Foot", RIGHT)
    };
  });
  const head = joint(model, "Head", RIGHT);
  const spine = joint(model, "Spine1", RIGHT);
  return {
    root,
    pose(age, stride, gait, glance, phone, seated = false) {
      spine(Math.sin(age * 1.5) * 0.024 + gait * 0.045);
      head(glance + (phone ? 0.24 : 0));
      normalization.position.y = -bounds.min.y * scale + (seated ? 0.42 - height * 0.51 : Math.abs(Math.sin(stride)) * gait * 0.021);
      sides.forEach(({ drop, shoulderX, elbow, thigh, shin, foot }, side) => {
        const phase = stride + side * Math.PI;
        const swing = Math.sin(phase);
        const usingPhone = side === 1 && phone;
        drop(-shoulderX * 1.32, usingPhone ? -0.19 : -swing * gait * 0.23);
        elbow(usingPhone ? -1.05 : -0.11 - Math.max(0, swing) * 0.18 * gait);
        thigh(seated ? -1.48 : swing * gait * 0.40);
        const bend = Math.max(0, -Math.cos(phase)) * gait;
        shin(seated ? 1.36 : bend * 0.68);
        foot(-swing * 0.13 * gait - bend * 0.21);
      });
      phoneProp.visible = Boolean(hand && phone);
      if (phoneProp.visible) {
        root.worldToLocal(hand.getWorldPosition(phoneProp.position));
        phoneProp.position.z += 0.035;
        phoneProp.rotation.x = -0.5;
      }
    }
  };
}

function position(walker, route = walker.route, cross = walker.cross) {
  const { dx, dz } = walker.first;
  return {
    x: walker.fx + dx * route + dz * (walker.width - cross) * walker.side,
    z: walker.fz + dz * route - dx * (walker.width - cross) * walker.side
  };
}

export function createMidtownPedestrians(scene, signals, treeRoots) {
  const locations = [...signals.junctions.values()];
  const walkers = [];
  // Inside the authored east-side path, offset from the existing bench row.
  const parkStart = { x: -47.5, z: 5.7 };
  const parkEnd = { x: -3.0, z: -74.3 };
  const pathLength = Math.hypot(parkEnd.x - parkStart.x, parkEnd.z - parkStart.z);
  const parkDirection = { dx: (parkEnd.x - parkStart.x) / pathLength, dz: (parkEnd.z - parkStart.z) / pathLength };
  const pool = [];
  let assets;
  let loading;
  let lastX = Infinity, lastZ = Infinity, cap = 0;
  let id = 0;
  const shadowTexture = document.createElement("canvas");
  shadowTexture.width = shadowTexture.height = 32;
  const ctx = shadowTexture.getContext("2d");
  const gradient = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
  gradient.addColorStop(0, "rgba(20,30,33,.36)");
  gradient.addColorStop(1, "rgba(20,30,33,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 32, 32);
  const shadowMap = new THREE.CanvasTexture(shadowTexture);
  const geometry = new THREE.PlaneGeometry(0.85, 0.69).rotateX(-Math.PI / 2);
  const shadows = new THREE.InstancedMesh(geometry,
    new THREE.MeshBasicMaterial({ map: shadowMap, transparent: true, depthWrite: false }), COUNTS.high);
  shadows.name = "Civilian contact shadows";
  shadows.count = 0;
  shadows.frustumCulled = false;
  scene.add(shadows);
  const marker = new THREE.Object3D();
  const frustum = new THREE.Frustum();
  const viewProjection = new THREE.Matrix4();
  const personBounds = new THREE.Sphere(new THREE.Vector3(), 1.45);

  function load() {
    loading ??= Promise.allSettled(HEIGHTS.map((_, i) => new GLTFLoader().loadAsync(
      new URL(`../models/civilians/civilian-${i + 1}.glb`, import.meta.url).href
    ))).then(results => {
      assets = results.flatMap((result, index) => result.status === "fulfilled" ? [{ asset: result.value, index }] : []);
      if (assets.length !== HEIGHTS.length) console.warn("Some Midtown civilians could not load.");
    });
  }

  function release(index) {
    const [walker] = walkers.splice(index, 1);
    if (!walker.park && walker.junction) signals.endCrossing(walker.junction, walker);
    walker.actor.root.visible = false;
    pool.push(walker.actor);
  }

  function populate(player, limit, blocked) {
    for (let i = walkers.length - 1; i >= 0; i--) {
      const { junction } = walkers[i];
      if (i >= limit || Math.hypot(junction.x - player.x, junction.z - player.z) > 178) release(i);
    }
    function add(walker, seed) {
      if (!walker.seated) Object.assign(walker, position(walker));
      if (blocked(walker, walker)) return;
      const choice = assets[seed % assets.length];
      walker.actor = pool.pop() || createCivilian(choice.asset, choice.index, seed % 4);
      if (!walker.actor.root.parent) scene.add(walker.actor.root);
      walker.actor.root.visible = true;
      walker.actor.root.position.set(walker.x, 0.13, walker.z);
      walker.actor.root.rotation.y = walker.heading;
      walker.actor.pose(walker.age, walker.stride, 0, 0, walker.phone, walker.seated);
      walkers.push(walker);
    }

    if (Math.hypot(parkStart.x - player.x, parkStart.z - player.z) < 137 && !walkers.some(walker => walker.park)) {
      for (let i = 0; i < 4 && walkers.length < limit; i++) {
        const seed = id++;
        const width = 0.63;
        const side = i % 2 ? -1 : 1;
        const route = i === 1 ? 17.1 : 16 + i * 18;
        if (i === 3) {
          add({
            park: true, seated: true, junction: { x: PARK_SEAT.x, z: PARK_SEAT.z }, x: PARK_SEAT.x, z: PARK_SEAT.z,
            phase: "parkSit", age: seed, stride: 0, gait: 0, glance: 0, poseTime: 0, phone: true,
            heading: PARK_SEAT.heading
          }, seed);
          continue;
        }
        add({
          park: true, junction: { x: parkStart.x, z: parkStart.z }, first: parkDirection,
          fx: parkStart.x, fz: parkStart.z, width, side, route, cross: 0,
          pace: 0.95 + i * 0.11, phase: i < 2 ? "parkSocial" : "parkWalk", direction: side,
          stride: seed * 1.8, age: seed * 0.37, gait: 0, glance: 0, poseTime: 0,
          stop: 0, phone: i === 1, yielding: 0, heading: Math.atan2(parkDirection.dx, parkDirection.dz)
        }, seed);
      }
    }
    const nearby = locations.filter(junction => Math.hypot(junction.x - player.x, junction.z - player.z) < 136);
    nearby.sort((a, b) => Math.hypot(a.x - player.x, a.z - player.z) - Math.hypot(b.x - player.x, b.z - player.z));
    for (const junction of nearby) {
      if (walkers.length >= limit) break;
      if (walkers.some(walker => walker.junction === junction)) continue;
      const approach = junction.approaches.find(entry => entry.width >= 7);
      if (!approach) continue;
      const { dx, dz } = approach;
      for (const side of [-1, 1]) {
        if (walkers.length >= limit) break;
        const seed = id++;
        const walker = {
          junction, side, first: approach, width: approach.width / 2 + 1.45,
          fx: junction.x + dx * (6.8 + side * 0.7), fz: junction.z + dz * (6.8 + side * 0.7),
          pace: 1.08 + seed % 6 * 0.095, phase: "approach", route: 7 + seed * 7 % 12,
          cross: 0, stride: seed * 1.8, age: seed * 0.37, gait: 0, glance: 0, poseTime: 0,
          stop: 0, phone: seed % 4 === 0, yielding: 0, heading: Math.atan2(-dx, -dz)
        };
        add(walker, seed);
      }
    }
  }

  return {
    get active() { return walkers.length; },
    alert(origin) {
      for (const walker of walkers) {
        if (Math.hypot(origin.x - walker.x, origin.z - walker.z, origin.y) > 15) continue;
        walker.alert = 2.2;
        if (walker.seated || walker.phase === "cross") continue;
        const { dx, dz } = walker.first;
        const away = Math.sign((walker.x - origin.x) * dx + (walker.z - origin.z) * dz) || 1;
        if (walker.park) {
          walker.phase = "parkWalk";
          walker.direction = away;
        } else if (away > 0) {
          walker.phase = "retreat";
        } else {
          walker.stop = Math.max(walker.stop, 0.8);
        }
      }
    },
    update(dt, player, { density, vehicleAt, trace, landed, camera }) {
      const limit = player.y > 85 ? 0 : COUNTS[density] ?? COUNTS.medium;
      if (!limit) {
        while (walkers.length) release(walkers.length - 1);
        shadows.count = 0;
        cap = 0;
        return;
      }
      if (!assets) { load(); return; }
      if (!assets.length) return;

      function blocked(next, walker) {
        if (treeRoots.some(tree => Math.hypot(next.x - tree.x, next.z - tree.z) < 0.83)) return true;
        if (vehicleAt(next.x, next.z)) return true;
        if (walkers.some(other => other !== walker && Math.hypot(next.x - other.x, next.z - other.z) < 0.56)) return true;
        contact.set(walker.x, 0.65, walker.z);
        const distance = aim.set(next.x - walker.x, 0, next.z - walker.z).length();
        if (distance < 0.001) {
          return CLEARANCE_AXES.some(direction => trace(contact, direction, 0.34) < 0.33);
        }
        return trace(contact, aim.normalize(), distance + 0.31) < distance + 0.27;
      }

      if (cap !== limit || Math.hypot(player.x - lastX, player.z - lastZ) > 30) {
        populate(player, limit, blocked);
        cap = limit;
        lastX = player.x;
        lastZ = player.z;
      }
      frustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      shadows.count = 0;
      function drawContact(walker) {
        const index = shadows.count++;
        marker.position.set(walker.x, 0.14, walker.z);
        marker.updateMatrix();
        shadows.setMatrixAt(index, marker.matrix);
      }
      walkers.forEach((walker, index) => {
        personBounds.center.set(walker.x, 1.0, walker.z);
        const distance = Math.hypot(player.x - walker.x, player.z - walker.z);
        const visible = distance < 115 && frustum.intersectsSphere(personBounds);
        walker.actor.root.visible = visible;
        if (walker.seated) {
          walker.age += dt;
          if (visible) {
            walker.actor.pose(walker.age, 0, 0, 0.04, true, true);
            drawContact(walker);
          }
          return;
        }
        const { first: { dx, dz }, width, side, actor } = walker;
        walker.alert = Math.max(0, (walker.alert || 0) - dt);
        const pace = walker.pace * (walker.alert ? 1.38 : 1);
        walker.age += dt;
        walker.stop = Math.max(0, walker.stop - dt);
        if (landed && distance < 12 && walker.phase !== "cross") walker.stop = 0.55 + index * 0.035;
        let route = walker.route;
        let cross = walker.cross;
        let heading = Math.atan2(-dx, -dz);
        const strolling = walker.stop === 0 && !(walker.age % 17 < 1.2 && walker.phase === "approach");
        if (walker.phase === "parkWalk" && strolling) {
          route = THREE.MathUtils.clamp(route + walker.direction * pace * dt, 5, pathLength - 5);
          heading = Math.atan2(dx * walker.direction, dz * walker.direction);
          if (route <= 5 || route >= pathLength - 5) walker.direction *= -1;
        } else if (walker.phase === "parkSocial") {
          const other = walkers.find(candidate => candidate !== walker && candidate.phase === "parkSocial");
          if (other) heading = Math.atan2(other.x - walker.x, other.z - walker.z);
        }
        if (walker.phase === "approach" && strolling) {
          route = Math.max(0, route - pace * dt);
          if (walker.route === 0 && !walker.alert && !vehicleAt(walker.x, walker.z) &&
              treeRoots.every(tree => {
                const along = (tree.x - walker.fx) * dx + (tree.z - walker.fz) * dz;
                const lateral = (tree.x - walker.fx) * dz - (tree.z - walker.fz) * dx;
                return Math.abs(along) > 0.9 || Math.abs(lateral) > width + 0.9;
              }) &&
              trace(contact.set(walker.x, 0.65, walker.z), aim.set(-dz * side, 0, dx * side), width * 2 + 0.3)
                >= width * 2 + 0.14 && signals.beginCrossing(walker.junction, walker)) {
            walker.phase = "cross";
          }
        }
        if (walker.phase === "cross") {
          heading = Math.atan2(-dz * side, dx * side);
          cross = Math.min(width * 2, cross + (pace + 0.35) * dt);
        } else if (walker.phase === "exit" || walker.phase === "retreat") {
          heading = Math.atan2(dx, dz);
          route = Math.min(16, route + pace * dt);
        }
        const next = position(walker, route, cross);
        const moved = Math.hypot(next.x - walker.x, next.z - walker.z) > 0.00001;
        const walking = moved && !blocked(next, walker);
        if (walking) {
          Object.assign(walker, next, { route, cross });
          walker.yielding = 0;
          if (walker.phase === "cross" && cross >= width * 2) {
            signals.endCrossing(walker.junction, walker);
            walker.phase = "exit";
            walker.side *= -1;
            walker.cross = 0;
          } else if (route >= 16 && (walker.phase === "exit" || walker.phase === "retreat")) {
            walker.phase = "approach";
          }
        } else if (moved && walker.phase === "parkWalk") {
          walker.yielding += dt;
          if (walker.yielding > 1.4) {
            walker.direction *= -1;
            walker.yielding = 0;
          }
        } else if (moved && walker.phase !== "cross") {
          walker.yielding += dt;
          if (walker.yielding > 2.4) {
            walker.phase = walker.phase === "approach" ? "retreat" : "approach";
            walker.yielding = 0;
          }
        }
        const notices = walker.phase !== "cross" && distance < (player.y > 4 ? 29 : 9) && player.y < 45;
        if (notices && !walking) heading = Math.atan2(player.x - walker.x, player.z - walker.z);
        if (walking) walker.stride += dt * pace * 6.3;
        const blend = 1 - Math.exp(-8 * dt);
        walker.gait = THREE.MathUtils.lerp(walker.gait, Number(walking), blend);
        walker.glance = THREE.MathUtils.lerp(walker.glance, notices ? -Math.min(0.57, player.y * 0.046) : 0, blend);
        const delta = heading - walker.heading;
        walker.heading += Math.atan2(Math.sin(delta), Math.cos(delta)) * blend;
        actor.root.position.set(walker.x, 0.13, walker.z);
        actor.root.rotation.y = walker.heading;
        walker.poseTime += dt;
        if (visible && walker.poseTime >= (distance < 28 ? 1 / 36 : distance < 64 ? 1 / 18 : 1 / 9)) {
          actor.pose(walker.age, walker.stride, walker.gait, walker.glance, walker.phone && !notices && !walking);
          walker.poseTime = 0;
        }
        if (visible) drawContact(walker);
      });
      shadows.instanceMatrix.needsUpdate = true;
    }
  };
}
