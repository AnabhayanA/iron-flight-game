import * as THREE from "three";

function contains(points, x, z) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, az] = points[i], [bx, bz] = points[j];
    if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside;
  }
  return inside;
}

export function addBryantRoofDetails(scene, collision, park) {
  const rows = [];
  const rooftops = [...collision.values()].flatMap(entries => entries.map(surface => ({ entries, surface })));
  const box = new THREE.BoxGeometry();
  const cylinder = new THREE.CylinderGeometry(1, 1, 1, 10);
  const cone = new THREE.ConeGeometry(1, 1, 10);
  const batches = new Map();
  const roofs = rooftops.map(({ entries, surface }) => {
    const { points } = surface;
    const x = points.reduce((v,p) => v + p[0], 0) / points.length;
    const z = points.reduce((v,p) => v + p[1], 0) / points.length;
    return { x, z, distance: Math.hypot(x - park[0], z - park[1]), entries, surface };
  }).filter(({ distance, surface }) => distance < 255 && surface.height > 15 && surface.height < 130);
  roofs.sort((a,b) => a.distance - b.distance);

  function part(geometry, color, x, y, z, w, h, d, yaw = 0) {
    let materials = batches.get(geometry);
    if (!materials) batches.set(geometry, materials = new Map());
    if (!materials.has(color)) materials.set(color, []);
    materials.get(color).push([x,y,z,w,h,d,yaw]);
  }

  for (const { x, z, entries, surface } of roofs) {
    if (rows.length >= 32) break;
    const type = Math.abs(Math.round(x * 13 + z * 19)) % 4;
    const radius = [1.65, 1.2, 1.34, 1.28][type];
    const y = surface.height;
    const corners = [[x-radius,z-radius],[x+radius,z-radius],[x+radius,z+radius],[x-radius,z+radius]];
    if (!corners.every(([a,b]) => contains(surface.points,a,b))) continue;
    if (rows.some(([a,b]) => Math.hypot(x-a,z-b) < 7)) continue;
    if (roofs.some(other => other.surface.height > y + 1 && contains(other.surface.points,x,z))) continue;
    rows.push([x,z]);
    let height;
    if (type === 0) {
      height = 4.10;
      for (const a of [-1,1]) for (const b of [-1,1]) {
        part(box,0x60504a,x+a*0.9,y+0.6,z+b*0.9,0.15,1.2,0.15);
      }
      part(cylinder,0x795944,x,y+2.5,z,1.38,2.6,1.38);
      part(cone,0x40494d,x,y+3.91,z,1.48,0.44,1.48);
      for (const band of [1.45,2.35,3.12]) part(cylinder,0x505350,x,y+band,z,1.405,0.09,1.405);
    } else if (type === 1) {
      height = 2.55;
      part(box,0x98856d,x,y+1.17,z,2.35,2.34,2.25);
      part(box,0x49494a,x,y+2.42,z,2.55,0.24,2.45);
      part(box,0x535b68,x,y+1.01,z+1.132,0.76,1.95,0.05);
    } else if (type === 2) {
      height = 1.22;
      part(box,0x8a9497,x,y+0.60,z,2.55,1.2,2.30);
      for (const a of [-0.65,0.65]) part(cylinder,0x424b51,x+a,y+1.23,z,0.47,0.09,0.47);
      for (let n = -3; n < 4; n++) part(box,0x566165,x+n*0.27,y+0.68,z+1.161,0.15,0.5,0.04);
      part(box,0x72797b,x+0.72,y+0.31,z-0.56,0.54,0.57,1.96);
    } else {
      height = 0.85;
      part(box,0x606e6f,x,y+0.20,z,2.55,0.4,2.45);
      part(box,0x59717e,x,y+0.51,z,2.25,0.23,2.16);
      for (const a of [-0.72,0,0.72]) part(box,0x778084,x+a,y+0.64,z,0.07,0.07,2.25);
      part(box,0x535e64,x+0.89,y+0.54,z+0.83,0.44,0.62,0.49);
      part(cylinder,0x72777a,x+0.89,y+1.86,z+0.83,0.045,2,0.045);
      part(box,0x72777a,x+0.89,y+2.55,z+0.83,1.15,0.055,0.055);
    }
    entries.push({ points: corners, height, base: y });
    if (type === 1) {
      for (let i = 0; i < surface.points.length; i++) {
        const [ax, az] = surface.points[i];
        const [bx, bz] = surface.points[(i + 1) % surface.points.length];
        const length = Math.hypot(bx-ax,bz-az);
        if (length < 5 || length > 48) continue;
        const dx = (bx-ax)/length, dz = (bz-az)/length;
        const mx = (ax+bx)/2, mz = (az+bz)/2;
        const side = contains(surface.points,mx-dz*.36,mz+dx*.36) ? 1 : -1;
        const wx = mx-dz*.36*side, wz = mz+dx*.36*side;
        if (!contains(surface.points,wx,wz)) continue;
        const half = length * 0.39;
        const points = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v]) =>
          [wx + dx*u*half - dz*v*.13, wz + dz*u*half + dx*v*.13]);
        if (!points.every(([px,pz]) => contains(surface.points,px,pz))) continue;
        part(box,0x9c8e7b,wx,y+.31,wz,2*half,.62,.26,-Math.atan2(dz,dx));
        part(box,0x766b60,wx,y-.11,wz,2*half,.27,.58,-Math.atan2(dz,dx));
        part(box,0xada093,wx,y+.64,wz,2*half+.06,.12,.38,-Math.atan2(dz,dx));
        entries.push({ points, height: .62, base: y });
        break;
      }
    }
  }

  const group = new THREE.Group();
  group.name = "Bryant Park rooftop equipment";
  const matrix = new THREE.Object3D();
  for (const [geometry, materials] of batches) {
    for (const [color, transforms] of materials) {
      const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: .77 }), transforms.length);
      transforms.forEach(([x,y,z,w,h,d,yaw], index) => {
        matrix.position.set(x,y,z);
        matrix.scale.set(w,h,d);
        matrix.rotation.y = yaw;
        matrix.updateMatrix();
        mesh.setMatrixAt(index,matrix.matrix);
      });
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
  scene.add(group);
  return player => { group.visible = Math.hypot(player.x - park[0], player.z - park[1]) < 405; };
}
