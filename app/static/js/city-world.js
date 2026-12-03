import * as THREE from "three";

export function buildCity(scene) {
  const box = new THREE.BoxGeometry();
  const asphalt = new THREE.MeshStandardMaterial({ color: 0x202b36 });
  const markings = new THREE.MeshBasicMaterial({ color: 0xc5a568 });
  const concrete = new THREE.MeshStandardMaterial({ color: 0x99948d, roughness: 0.92 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x333f47, metalness: 0.42, roughness: 0.65 });
  const windows = new THREE.MeshStandardMaterial({ color: 0x395669, metalness: 0.7, roughness: 0.22 });
  const facades = [0x40566a, 0x526c7c, 0x33445b, 0x625b67].map(
    color => new THREE.MeshStandardMaterial({ color })
  );

  function block(material, x, y, z, width, height, depth) {
    const mesh = new THREE.Mesh(box, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(width, height, depth);
    mesh.castShadow = height > 0.2 && width < 60;
    mesh.receiveShadow = true;
    scene.add(mesh);
  }

  block(asphalt, 0, -0.5, 0, 240, 1, 240);
  const lanePositions = [];
  for (let road = -100; road <= 100; road += 40) {
    for (let segment = -108; segment <= 108; segment += 8) {
      lanePositions.push([road, segment, 0.16, 3], [segment, road, 3, 0.16]);
    }
  }

  const laneMarks = new THREE.InstancedMesh(box, markings, lanePositions.length);
  const laneTransform = new THREE.Object3D();
  lanePositions.forEach(([x, z, width, depth], index) => {
    laneTransform.position.set(x, 0.01, z);
    laneTransform.scale.set(width, 0.02, depth);
    laneTransform.updateMatrix();
    laneMarks.setMatrixAt(index, laneTransform.matrix);
  });
  scene.add(laneMarks);

  const buildings = [];
  const sidewalks = [];
  const windowTransforms = [];
  const transform = new THREE.Object3D();
  for (let row = -2; row <= 2; row++) {
    for (let col = -2; col <= 2; col++) {
      const x = col * 40;
      const z = row * 40;
      if (row === 0 && col === 0) continue;

      const pattern = (row + 2) * 13 + (col + 2) * 7;
      const width = 18 + (pattern % 3) * 3;
      const depth = 18 + (pattern % 4) * 2;
      const height = 9 + (pattern % 14) * 3;
      block(concrete, x, 0.055, z, width + 5, 0.11, depth + 5);
      sidewalks.push({ minX: x - (width + 5) / 2, maxX: x + (width + 5) / 2,
        minZ: z - (depth + 5) / 2, maxZ: z + (depth + 5) / 2, height: 0.11 });
      block(facades[pattern % facades.length], x, height / 2, z, width, height, depth);
      buildings.push({
        minX: x - width / 2, maxX: x + width / 2,
        minZ: z - depth / 2, maxZ: z + depth / 2, height
      });

      for (const side of [-1, 1]) {
        block(trim, x + side * width * 0.38, 1.45, z + depth / 2, 1.7, 2.9, 0.11);
      }
      for (let y = 3; y < height - 1; y += 3) {
        for (const side of [-1, 1]) {
          transform.position.set(x, y, z + side * depth / 2);
          transform.scale.set(width * 0.8, 0.65, 0.08);
          transform.updateMatrix();
          windowTransforms.push(transform.matrix.clone());
          transform.position.set(x + side * width / 2, y, z);
          transform.scale.set(0.08, 0.65, depth * 0.8);
          transform.updateMatrix();
          windowTransforms.push(transform.matrix.clone());
        }
      }
    }
  }
  const windowBands = new THREE.InstancedMesh(box, windows, windowTransforms.length);
  windowTransforms.forEach((matrix, index) => windowBands.setMatrixAt(index, matrix));
  scene.add(windowBands);

  return { buildings, solids: [...buildings, ...sidewalks] };
}
