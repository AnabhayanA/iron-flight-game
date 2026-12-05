import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const vendor = new URL("../app/static/vendor/three-0.179.1/build/three.module.js", import.meta.url);
const addons = new URL("../app/static/vendor/three-0.179.1/examples/jsm/", import.meta.url);
const hooks = registerHooks({
  resolve(name, context, next) {
    if (name==="three") return next(vendor.href,context);
    if (name.startsWith("three/addons/")) return next(new URL(name.slice(13),addons).href,context);
    return next(name,context);
  }
});
const THREE = await import(vendor.href);
const {createCityCombat} = await import("../app/static/js/city-combat.js");
const {createMidtownInfill,intersectsDistrict} = await import("../app/static/js/midtown-infill.js");
hooks.deregister();

test("infill preserves the approach boundary and adds a PBR façade and colliding rooftop equipment",()=>{
  assert.equal(intersectsDistrict(237,0,20,10),true);
  assert.equal(intersectsDistrict(250,0,20,10),false);
  const parts=[],solids=[];
  const mat=new THREE.MeshStandardMaterial();
  const infill=createMidtownInfill({assets:{brick:{},stone:{}},part:(...args)=>parts.push(args),
    solid:(...args)=>solids.push(args),metal:mat,roof:mat,glass:mat,retailGlass:mat,
    cylinder:new THREE.CylinderGeometry()});
  assert.ok(infill.add(-105,-111,22,26,20,0));
  assert.equal(infill.add(0,293,22,26,20,0),false);
  const shader={uniforms:{},vertexShader:"#include <begin_vertex>",fragmentShader:"#include <metalnessmap_fragment>"};
  parts[0][0].onBeforeCompile(shader);
  assert.match(shader.fragmentShader,/roughnessFactor = mix/);
  assert.match(shader.fragmentShader,/metalnessFactor = mix/);
  infill.finish();
  assert.equal(solids.length,1);
  assert.ok(parts.length>=15);
});

test("Scout and Assault use active AI, lock-on and damage in the shared encounter",()=>{
  const scene=new THREE.Scene(),suit=new THREE.Group(),camera=new THREE.PerspectiveCamera();
  scene.add(suit,camera);
  camera.lookAt(0,2,-10);
  let hit=0;
  const combat=createCityCombat(scene,suit,[],()=>0,()=>hit++,{
    trace:(_origin,_direction,dist)=>dist,blockKey:"KeyG",inputFire:false
  });
  combat.spawn(0,4,-12,false,"scout");
  combat.spawn(3,5,-18,false,"assault");
  const keys=new Set();
  for(let i=0;i<220;i++) combat.update(1/60,keys,camera);
  assert.ok(hit>0,"hostile projectiles reached the player");
  combat.equip({armor:0,power:0});
  camera.lookAt(combat.primary.mesh.position);
  combat.lockTarget(camera);
  assert.ok(combat.locked);
  for(let i=0;i<12 && combat.locked;i++){
    const origin=suit.position.clone().add(new THREE.Vector3(0,1.15,0));
    combat.repulsor(origin,combat.locked.clone().sub(origin));
    for(let j=0;j<35;j++) combat.update(1/60,keys,camera);
  }
  assert.ok(combat.remaining<2,"repulsor fire defeated a real target");
});


test("Blackout training gates require physical movement, altitude and a grounded return", async ()=>{
  const {blackoutGate}=await import("../app/static/js/operation-blackout.js");
  const origin={x:0,y:0,z:0};
  const physics={current:{x:4,y:0,z:0},flying:false,grounded:true};
  assert.ok(blackoutGate(0,origin,physics,false));
  assert.equal(blackoutGate(1,origin,physics,true),false);
  Object.assign(physics,{flying:true,grounded:false,current:{x:4,y:8,z:0}});
  assert.ok(blackoutGate(1,origin,physics,true));
  assert.equal(blackoutGate(2,origin,physics,true),false);
  Object.assign(physics,{flying:false,grounded:true,current:{x:4,y:0,z:0}});
  assert.equal(blackoutGate(2,origin,physics,false),false);
  assert.ok(blackoutGate(2,origin,physics,true));
  physics.current.x=9;
  assert.equal(blackoutGate(2,origin,physics,true),false);
});
