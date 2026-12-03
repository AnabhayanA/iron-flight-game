import * as THREE from "three";

const LIMIT = 30;

export function createMidtownPedestrians(scene, signals) {
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 });
  const torso = new THREE.BoxGeometry(0.39, 0.60, 0.24);
  const head = new THREE.SphereGeometry(0.13, 7, 5);
  const leg = new THREE.BoxGeometry(0.12, 0.69, 0.14);
  const parts = [torso, head, leg, leg].map(geometry => {
    const mesh = new THREE.InstancedMesh(geometry, material, LIMIT);
    mesh.frustumCulled = false;
    mesh.count = 0;
    scene.add(mesh);
    return mesh;
  });
  parts[0].name = "Midtown pedestrians";
  const palette = [0x405368, 0x82603f, 0x873f44, 0x5c6c52, 0x72817d, 0x3d3f48];
  const skin = [0xb87652, 0xd39a7b, 0x80523a, 0xe4b692];
  const color = new THREE.Color();
  const dummy = new THREE.Object3D();
  const locations = [...signals.junctions.values()];
  const walkers = [];
  let lastX = Infinity, lastZ = Infinity;

  function populate(player) {
    for (let i = walkers.length - 1; i >= 0; i--) {
      if (Math.hypot(walkers[i].junction.x - player.x, walkers[i].junction.z - player.z) < 200) continue;
      signals.endCrossing(walkers[i].junction, walkers[i]);
      walkers.splice(i, 1);
    }
    const near = locations.filter(junction => Math.hypot(junction.x - player.x, junction.z - player.z) < 160);
    near.sort((a,b) => Math.hypot(a.x-player.x,a.z-player.z) - Math.hypot(b.x-player.x,b.z-player.z));
    for (const junction of near) {
      if (walkers.length + 2 > LIMIT) break;
      if (walkers.some(walker => walker.junction === junction)) continue;
      const first = junction.approaches[0];
      for (const side of [-1, 1]) {
        const width = first.width / 2 + 1.15;
        const fx = junction.x + first.dx * (6.5 + side * .45), fz = junction.z + first.dz * (6.5 + side * .45);
        const pace = 1.24 + walkers.length % 4 * 0.12;
        walkers.push({
          junction, side, first, width, fx, fz, pace, phase: "approach",
          route: 14 + walkers.length % 8, cross: 0, stride: 0, shirt: palette[walkers.length % palette.length],
          face: skin[walkers.length % skin.length]
        });
      }
    }
  }

  return (dt, player) => {
    if (player.y > 90) {
      for (const part of parts) part.count = 0;
      for (const walker of walkers) signals.endCrossing(walker.junction, walker);
      walkers.length = 0;
      lastX = lastZ = Infinity;
      return;
    }
    if (Math.hypot(player.x-lastX, player.z-lastZ) > 35) {
      populate(player);
      lastX = player.x;
      lastZ = player.z;
    }
    for (const part of parts) part.count = walkers.length;
    walkers.forEach((walker, i) => {
      const { first: {dx,dz}, width, fx, fz, side, pace } = walker;
      let travelX = -dx, travelZ = -dz;
      let moving = false;
      if (walker.phase === "approach") {
        walker.route = Math.max(0, walker.route - dt * pace);
        moving = walker.route > 0;
        if (!moving && signals.beginCrossing(walker.junction, walker)) walker.phase = "cross";
      }
      if (walker.phase === "cross") {
        moving = true;
        travelX = -dz * side; travelZ = dx * side;
        walker.cross = Math.min(width * 2, walker.cross + dt * (pace + 0.47));
        if (walker.cross >= width * 2) {
          signals.endCrossing(walker.junction, walker);
          walker.phase = "exit";
        }
      } else if (walker.phase === "exit") {
        moving = true;
        travelX = dx; travelZ = dz;
        walker.route += pace * dt;
        if (walker.route >= 16) {
          walker.phase = "approach";
          walker.side *= -1;
          walker.cross = 0;
        }
      }
      if (moving) walker.stride += dt * pace * 10;
      const x = fx + dx * walker.route + dz * (walker.width - walker.cross) * walker.side;
      const z = fz + dz * walker.route - dx * (walker.width - walker.cross) * walker.side;
      const heading = Math.atan2(-travelX,-travelZ);
      const swing = moving ? Math.sin(walker.stride) * 0.32 : 0;
      const bob = moving ? Math.abs(Math.sin(walker.stride)) * 0.023 : 0;
      for (let n = 0; n < parts.length; n++) {
        const step = n === 2 ? -1 : n === 3 ? 1 : 0;
        dummy.position.set(x + Math.cos(heading) * step * 0.09, [1.12,1.58,0.53,0.53][n] + bob,
          z - Math.sin(heading) * step * 0.09);
        dummy.rotation.set(0, heading, 0);
        dummy.rotateX(swing * step);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        parts[n].setMatrixAt(i, dummy.matrix);
        parts[n].setColorAt(i, color.setHex([walker.shirt, walker.face, 0x303c49, 0x303c49][n]));
      }
    });
    for (const part of parts) {
      part.instanceMatrix.needsUpdate = true;
      if (part.instanceColor) part.instanceColor.needsUpdate = true;
    }
  };
}
