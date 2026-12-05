import { createMidtownInfill } from "./midtown-infill.js";
import * as THREE from "three";
import { addLimestoneBuilding, makeBuildingSigns } from "./architecture-lab-building.js";
import { addBlockArchitecture } from "./architecture-lab-block.js";
import { fitWindowInteriors } from "./architecture-lab-materials.js";
import { addEnvironment, ENVIRONMENT_LAYOUT } from "./environment-lab.js";
import { loadEnvironmentAssets, projectedSurface } from "./environment-lab-assets.js";
import { loadLivingCityAssets } from "./living-city-assets.js";
import { createLivingCity } from "./living-city.js";

export async function loadMidtownV3(scene, renderer, progress) {
  const started = performance.now();
  const [assets, population] = await Promise.all([
    loadEnvironmentAssets(renderer).then(value => {
      for (const key of ["streets", "diff", "nor_gl", "rough"]) progress(key, 1);
      return value;
    }),
    loadLivingCityAssets(renderer)
  ]);
  const assetMs = performance.now() - started;
  const box = new THREE.BoxGeometry();
  const cylinder = new THREE.CylinderGeometry(.5, .5, 1, 12);
  const transform = new THREE.Object3D();
  const batches = new Map();
  const detailMeshes = [];
  const colliders = [];
  const signs = [], fans = [];
  const stone = projectedSurface(assets.stone, false, 3, .27);
  const roof = projectedSurface(assets.asphalt, true, 3.7, 0);
  const brickSurface = projectedSurface(assets.brick, false, 2.25, .28);
  const metal = new THREE.MeshStandardMaterial({metalness:.55, roughness:.39});
  const ground = new THREE.MeshStandardMaterial({roughness:.95});
  const glass = new THREE.MeshStandardMaterial({metalness:.20, roughness:.18, envMapIntensity:1.15});
  const litGlass = glass.clone();
  const retailGlass = glass.clone();
  litGlass.emissive.setHex(0xd79651);
  litGlass.emissiveIntensity = .025;
  retailGlass.emissive.setHex(0xd79651);
  retailGlass.emissiveIntensity = .06;
  fitWindowInteriors(glass, false, true);
  fitWindowInteriors(litGlass, false, true);
  fitWindowInteriors(retailGlass, true, true);

  function solid(x, z, w, d, base, height, yaw = 0) {
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    const points = [[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]]
      .map(([dx,dz]) => [x+dx*cos+dz*sin,z-dx*sin+dz*cos]);
    colliders.push({points, base, height});
  }

  function part(material, tint, x, y, z, w, h, d, yaw = 0, geometry = box, fine = false, roll = 0) {
    // Keep the skyline and street infrastructure batched across the district.
    const section = fine ? Math.round(x/102) : 0;
    const row = fine ? Math.round((z-18)/92) : 0;
    const key = [material.id, geometry.id, fine, section, row].join("/");
    let batch = batches.get(key);
    if (!batch) {
      batch = {material, geometry, fine, section, row, rows:[]};
      batches.set(key, batch);
    }
    transform.position.set(x,y,z);
    transform.rotation.set(0,yaw,roll,"YXZ");
    transform.scale.set(w,h,d);
    transform.updateMatrix();
    batch.rows.push([transform.matrix.clone(),tint]);
  }

  const options = {part,stone,metal,roof,glass,retailGlass,litGlass,ground,signs,fans};
  addLimestoneBuilding({...options,refined:true,cylinder});
  solid(0,0,28.2,18.2,0,22.425);
  solid(0,0,23.8,14,22.425,31.23-22.425);
  solid(-7.3,-2.45,3.72,4.02,31.23,2.4);
  for (const x of [2,5]) solid(x,2.8,2.35,1.45,31.23,1.28);
  for (const side of [-1,1]) {
    solid(side*11.8,0,.46,14,31.23,.895);
    solid(0,side*6.9,23.6,.46,31.23,.895);
  }
  addBlockArchitecture({...options,layouts:ENVIRONMENT_LAYOUT,streets:false,brickSurface,detailedRoofs:true,
    addFan:(...position)=>fans.push(position),solid});
  const infill = createMidtownInfill({assets,part,metal,roof,glass,retailGlass,solid,cylinder});
  const environment = addEnvironment({scene,part,metal,ground,roof,renderer,assets,solid,infill});
  infill.finish();
  part(ground,0x4d4f4e,0,-.17,0,1500,.24,1500);
  environment.setNight(false);

  const color = new THREE.Color();
  for (const {material, geometry, fine, section, row, rows} of batches.values()) {
    const mesh = new THREE.InstancedMesh(geometry,material,rows.length);
    rows.forEach(([matrix,tint],index) => {
      mesh.setMatrixAt(index,matrix);
      mesh.setColorAt(index,color.setHex(tint));
    });
    mesh.computeBoundingSphere();
    mesh.receiveShadow = !environment.noShadowMaterials.has(material);
    mesh.castShadow = mesh.receiveShadow && !fine && material !== ground;
    scene.add(mesh);
    if (fine) detailMeshes.push({mesh,x:section*102,z:18+row*92});
  }
  scene.add(makeBuildingSigns(THREE, signs));
  const blades = new THREE.InstancedMesh(box,metal,fans.length*3);
  blades.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  blades.frustumCulled = false;
  scene.add(blades);
  const citizenToggle = {checked:true};
  const living = createLivingCity(scene,population,{checked:true},citizenToggle);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const daylight = pmrem.fromEquirectangular(assets.daylight).texture;
  pmrem.dispose();
  const contactMap = new THREE.DataTexture(new Uint8Array(64*64*4),64,64);
  for (let i=0;i<64*64;i++) {
    const t = Math.max(0,1-Math.hypot((i%64-31.5)/31.5,(Math.floor(i/64)-31.5)/31.5));
    contactMap.image.data[i*4+3]=Math.round(130*t*t);
  }
  contactMap.magFilter = THREE.LinearFilter;
  contactMap.needsUpdate = true;
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(1.55,1.22),
    new THREE.MeshBasicMaterial({map:contactMap,transparent:true,depthWrite:false}));
  contact.rotation.x = -Math.PI/2;
  scene.add(contact);

  let time = 0, detailRange = 116, physicsReady = false;
  progress("city", 1);
  return {
    spawn:new THREE.Vector3(-4,0,14.3),
    heading:-Math.PI/2,
    assetMs,
    daylight,
    setRange(range) {
      // Keep shells visible while reducing small trim in lower graphics presets.
      detailRange = Math.min(155,range*.19);
    },
    setDensity(crowd) { citizenToggle.checked = crowd !== "off"; },
    get activePedestrians() { return citizenToggle.checked ? 8 : 0; },
    get population() { return living.counts(); },
    alertPedestrians() {},
    update(player, physics) {
      if (!physicsReady) {
        physics.setChunkSolids("environment-v3",colliders);
        physicsReady = true;
        progress("collision",1);
      }
    },
    animate(dt, position, physics, camera) {
      time += dt;
      environment.update(camera,time,false);
      living.update(dt,time,camera,false);
      for (const {mesh,x,z} of detailMeshes) {
        mesh.visible = Math.hypot(camera.position.x-x,camera.position.y-20,camera.position.z-z) < detailRange;
      }
      let count = 0;
      for (const [x,y,z] of fans) {
        if (camera.position.distanceToSquared(transform.position.set(x,y,z)) > 90**2) continue;
        for (let i=0;i<3;i++) {
          const angle = time*8+i*Math.PI*2/3;
          transform.position.set(x+Math.cos(angle)*.16,y,z-Math.sin(angle)*.16);
          transform.rotation.set(0,angle,0);
          transform.scale.set(.32,.022,.085);
          transform.updateMatrix();
          blades.setMatrixAt(count++,transform.matrix);
        }
      }
      blades.count = count;
      blades.instanceMatrix.needsUpdate = true;
      contact.visible = physics.grounded;
      if (contact.visible) contact.position.set(position.x,position.y+.009,position.z);
    }
  };
}
