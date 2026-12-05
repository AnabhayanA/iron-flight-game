import * as THREE from "three";

export function createSuitEffects(armor, scene) {
  const groups = { core: [], hands: [], boots: [] };
  armor.traverse(node => {
    if (!node.isMesh) return;
    const location = node.name + " " + (node.parent?.name || "");
    const apply = material => {
      if (!material.emissive) return material;
      const name = material.name;
      const group = /Arc reactor|Cool lens/i.test(name) ? "core"
        : /Palm and boot/i.test(name) ? (/Leg|Boot/i.test(location) ? "boots" : "hands") : null;
      if (!group) return material;
      const local = material.clone();
      groups[group].push({ material: local, intensity: local.emissiveIntensity });
      local.emissiveIntensity = 0;
      return local;
    };
    node.material = Array.isArray(node.material) ? node.material.map(apply) : apply(node.material);
  });
  const ribbon = new THREE.BufferGeometry();
  const vertices = [], uv = [], indices = [];
  for (let plane = 0; plane < 2; plane++) {
    const start = vertices.length / 3;
    for (let row = 0; row <= 8; row++) {
      const y = row / 8;
      const radius = 0.065 * Math.pow(1 - y, 0.74);
      for (const sign of [-1, 1]) {
        vertices.push(plane ? 0 : radius * sign, y, plane ? radius * sign : 0);
        uv.push(sign > 0 ? 1 : 0, y);
      }
      if (row) {
        const i = start + 2 * row;
        indices.push(i - 2, i - 1, i, i, i - 1, i + 1);
      }
    }
  }
  ribbon.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  ribbon.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  ribbon.setIndex(indices);
  const up = new THREE.Vector3(0, 1, 0);
  const thrust = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const socketDirection = new THREE.Vector3();
  const jets = [];
  for (const side of ["L", "R"]) {
    for (const [prefix, kind] of [["Boot", "boot"], ["Palm", "palm"], ["Calf_Stabilizer", "calf"]]) {
      const socket = armor.getObjectByName("FX_" + prefix + "_" + side);
      if (!socket) continue;
      const material = new THREE.MeshBasicMaterial({ color: 0x8ad0ff, transparent: true,
        depthWrite: false, opacity: 0, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        forceSinglePass: true });
      material.onBeforeCompile = shader => {
        shader.vertexShader = "varying vec2 jetUV;\n" + shader.vertexShader.replace(
          "#include <begin_vertex>", "#include <begin_vertex>\n jetUV=uv;");
        shader.fragmentShader = "varying vec2 jetUV;\n" + shader.fragmentShader.replace(
          "#include <color_fragment>", "#include <color_fragment>\n float core=pow(1.0-abs(jetUV.x*2.0-1.0),2.5); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.88,.97,1.0),core*(1.0-jetUV.y)); diffuseColor.a*=core*pow(1.0-jetUV.y,1.75);");
      };
      const mesh = new THREE.Mesh(ribbon, material);
      mesh.visible = false;
      scene.add(mesh);
      jets.push({ mesh, socket, kind });
    }
  }
  const power = { core: 0, hands: 0, boots: 0, stabilize: 0 };
  const bolts = Array.from({ length: 2 }, () => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 1, 8),
      new THREE.MeshBasicMaterial({ color: 0xb2e4ff, transparent: true, depthWrite: false }));
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, origin: new THREE.Vector3(), direction: new THREE.Vector3(), age: 0, length: 0 };
  });
  let flash = 0;
  const update = (dt, physics, ready, charging, bank) => {
    flash = Math.max(0, flash - dt * 4);
    const speed = Math.hypot(physics.velocity.x, physics.velocity.z);
    const acceleration = physics.flightMotion.length();
    const active = physics.flying;
    const ease = 1 - Math.exp(-6.5 * dt);
    const targets = {
      core: active || ready ? 1 : 0,
      hands: Math.max(ready && charging ? 0.88 : 0, flash),
      boots: active ? Math.min(1, 0.42 + Math.max(0, physics.velocity.y) * 0.032 +
        speed * 0.009 + acceleration * 0.013 + (physics.boosting ? 0.22 : 0)) : 0,
      stabilize: active ? Math.min(0.78, 0.32 + 0.9 * Math.abs(bank) + acceleration * 0.013 + (physics.landing ? 0.2 : 0)) : 0
    };
    for (const key of Object.keys(power)) {
      power[key] = THREE.MathUtils.lerp(power[key], targets[key], ease);
      if (targets[key] === 0 && power[key] < 0.001) power[key] = 0;
    }
    for (const [key, materials] of Object.entries(groups)) {
      const value = key === "hands" ? Math.max(power.hands, power.stabilize) : power[key];
      for (const { material, intensity } of materials) material.emissiveIntensity = intensity * value;
    }
    thrust.set(-physics.velocity.x * 0.037, -1, -physics.velocity.z * 0.037).normalize();
    for (const { mesh, socket, kind } of jets) {
      const level = kind === "boot" ? power.boots : kind === "palm" ? power.stabilize : power.stabilize * 0.6;
      mesh.visible = level > 0.026;
      if (!mesh.visible) continue;
      socket.getWorldPosition(mesh.position);
      socket.getWorldQuaternion(rotation);
      socketDirection.set(0, -1, 0).applyQuaternion(rotation);
      if (socketDirection.dot(thrust) < 0) socketDirection.negate();
      socketDirection.lerp(thrust, kind === "palm" ? 0.65 : 0.84).normalize();
      mesh.quaternion.setFromUnitVectors(up, socketDirection);
      mesh.scale.set(0.95 + level, level * (kind === "boot" ? 1.65 : 0.92), 0.95 + level);
      mesh.material.opacity = level * 0.53;
    }
    for (const bolt of bolts) {
      if (!bolt.mesh.visible) continue;
      bolt.age += dt;
      const travel = bolt.age * 82;
      const length = Math.min(2.6, bolt.length - travel);
      bolt.mesh.visible = length > 0;
      if (!bolt.mesh.visible) continue;
      bolt.mesh.scale.y = length;
      bolt.mesh.position.copy(bolt.origin).addScaledVector(bolt.direction, travel + length / 2);
      bolt.mesh.material.opacity = Math.max(0.16, 1 - bolt.age * 1.7);
    }
  };
  update.flash = () => { flash = 1; };
  update.fire = (name, yaw, trace, aim, onShot) => {
    const sockets = name === "dual" ? ["FX_Palm_L", "FX_Palm_R"]
      : [name === "chest" ? "chest" : name === "left" ? "FX_Palm_L" : "FX_Palm_R"];
    if (["dual", "left", "right"].includes(name)) flash = 1;
    sockets.forEach((id, index) => {
      const socket = armor.getObjectByName(id);
      if (!socket) return;
      const bolt = bolts[index];
      socket.getWorldPosition(bolt.origin);
      bolt.direction.set(-Math.sin(yaw), 0, -Math.cos(yaw));
      if (aim && bolt.origin.distanceToSquared(aim) > .01) bolt.direction.subVectors(aim,bolt.origin).normalize();
      if (name === "chest") bolt.origin.addScaledVector(bolt.direction, 0.23);
      bolt.length = trace(bolt.origin, bolt.direction, name === "chest" ? 58 : 45);
      bolt.age = 0;
      bolt.mesh.position.copy(bolt.origin);
      bolt.mesh.quaternion.setFromUnitVectors(up, bolt.direction);
      bolt.mesh.scale.set(name === "chest" ? 2.5 : 1, 1, name === "chest" ? 2.5 : 1);
      bolt.mesh.material.color.setHex(name === "forearm" ? 0xf4bb77 : 0xb2e4ff);
      bolt.mesh.visible = true;
      onShot?.(bolt.origin,bolt.direction);
    });
  };
  update.reset = () => {
    flash = 0;
    for (const key of Object.keys(power)) power[key] = 0;
    for (const materials of Object.values(groups)) {
      for (const { material } of materials) material.emissiveIntensity = 0;
    }
    for (const { mesh } of jets) mesh.visible = false;
    for (const { mesh } of bolts) mesh.visible = false;
  };
  return update;
}
