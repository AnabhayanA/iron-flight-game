import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";

const asset = name => new URL("../environment-assets/living-city/"+name+".glb",import.meta.url).href;
export const PEOPLE=["casual-walker","hiker","dog-walker","road-worker"];
export const VEHICLES=["taxi","sedan","suv","van","bus"];
const wheelName=/^(?:front|rear|bus_wheel)_(?:tire|rim|hub|brake|spoke)/i;
const tireName=/^(?:front|rear|bus_wheel)_tire/i;
const box=new THREE.Box3(), temporary=new THREE.Vector3();
const solid=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.48,metalness:.14});
const windows=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.27,metalness:.12,envMapIntensity:.28});
const tires=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.77,metalness:.05});
const yellow=new THREE.Color(0xf5b526);

export async function loadLivingCityAssets(renderer) {
  const textures=new KTX2Loader()
    .setTranscoderPath(new URL("../vendor/three-0.179.1/examples/jsm/libs/basis/",import.meta.url).href)
    .setWorkerLimit(2).detectSupport(renderer);
  const loader=new GLTFLoader().setKTX2Loader(textures).setMeshoptDecoder(MeshoptDecoder);
  try {
    const [near,far,people]=await Promise.all([
      Promise.all(VEHICLES.slice(1).map(name=>loader.loadAsync(asset(name)))),
      Promise.all(VEHICLES.map(name=>loader.loadAsync(asset(name+"-far")))),
      Promise.all(PEOPLE.map(name=>Promise.all([1,2].map(lod=>loader.loadAsync(asset(name+"-"+lod))))))
    ]);
    return {
      cars:VEHICLES.map((name,i)=>({
        near:prepareVehicle(near[Math.max(0,i-1)].scene,name,false),
        far:prepareVehicle(far[i].scene,name,true)
      })),
      people:people.map(levels=>({levels,stride:walkStride(levels[0])}))
    };
  } finally {
    textures.dispose();
  }
}

function remember(batch, key, geometry) {
  if(!batch.has(key))batch.set(key,[]);
  batch.get(key).push(geometry);
}

function centeredGeometry(node,color,pivot) {
  const geometry=node.geometry.clone().applyMatrix4(node.matrixWorld);
  if(pivot)geometry.translate(-pivot.x,-pivot.y,-pivot.z);
  for(const name of Object.keys(geometry.attributes)){
    if(name!=="position"&&name!=="normal")geometry.deleteAttribute(name);
  }
  // Consistent index types let the imported pieces share a material draw.
  const count=geometry.attributes.position.count;
  if(!geometry.index)geometry.setIndex(Array.from({length:count},(_,i)=>i));
  const colors=new Float32Array(count*3);
  for(let i=0;i<colors.length;i+=3){colors[i]=color.r;colors[i+1]=color.g;colors[i+2]=color.b;}
  geometry.setAttribute("color",new THREE.BufferAttribute(colors,3));
  return geometry;
}

function nodeCenter(node) {
  node.geometry.computeBoundingBox();
  return node.geometry.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(node.matrixWorld);
}

function prepareVehicle(scene,style,far) {
  scene.updateMatrixWorld(true);
  const bounds=new THREE.Box3().setFromObject(scene);
  const size=bounds.getSize(new THREE.Vector3());
  const pivot=bounds.getCenter(new THREE.Vector3());
  pivot.y=bounds.min.y;
  const parts=[], hubs=[];
  scene.traverse(node=>{
    if(!node.isMesh)return;
    parts.push(node);
    if(!far&&tireName.test(node.name))hubs.push({p:nodeCenter(node),radius:0,parts:[]});
  });
  const batch=new Map();
  let face=0;
  if(far){
    const front=scene.getObjectByName("Wheel_FL"),rear=scene.getObjectByName("Wheel_RL");
    if(front&&rear){
      const a=front.getWorldPosition(new THREE.Vector3()),b=rear.getWorldPosition(new THREE.Vector3());
      face=Math.atan2(a.x-b.x,a.z-b.z);
    }
  }
  for(const node of parts){
    const name=node.material.name.toLowerCase();
    const color=node.material.color.clone();
    if(style==="taxi"&&!far&&name==="blue")color.copy(yellow);
    if(style==="bus"&&far&&name==="paint")color.setHex(0xe4e3dd);
    if(!far&&wheelName.test(node.name)&&hubs.length){
      temporary.copy(nodeCenter(node));
      const hub=hubs.reduce((best,entry)=>entry.p.distanceToSquared(temporary)<best.p.distanceToSquared(temporary)?entry:best);
      const geometry=centeredGeometry(node,color,hub.p);
      if(tireName.test(node.name)){
        geometry.computeBoundingBox();
        hub.radius=(geometry.boundingBox.max.y-geometry.boundingBox.min.y)/2;
      }
      hub.parts.push(geometry);
      continue;
    }
    const role=/^(lamp|headlight)$/.test(name)?"head":/^(tail|taillight)$/.test(name)?"tail":name==="glass"?"glass":"body";
    if(role==="glass")color.multiplyScalar(.49);
    const key=far&&role==="glass"?"body":role;
    const geometry=centeredGeometry(node,color,pivot);
    if(face)geometry.rotateY(-face);
    remember(batch,key,geometry);
  }
  const merge=pieces=>{
    const geometry=mergeGeometries(pieces);
    pieces.forEach(piece=>piece.dispose());
    if(!geometry)throw new Error("Vehicle geometry could not be batched");
    geometry.computeBoundingSphere();
    return geometry;
  };
  return {
    size:face?new THREE.Vector3(Math.min(size.x,size.z),size.y,Math.max(size.x,size.z)):size,
    body:[...batch].map(([key,pieces])=>[key,merge(pieces)]),
    hubs:hubs.map(hub=>({p:hub.p.sub(pivot),radius:hub.radius||.34,geometry:merge(hub.parts)}))
  };
}

let taxiSign;
function signMaterial() {
  if(taxiSign)return taxiSign;
  const canvas=document.createElement("canvas");
  canvas.width=128;canvas.height=40;
  const ctx=canvas.getContext("2d");
  ctx.fillStyle="#f0b728";ctx.fillRect(0,0,128,40);
  ctx.fillStyle="#222019";ctx.font="800 26px system-ui";
  ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText("NYC TAXI",64,20);
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  taxiSign=new THREE.MeshBasicMaterial({map,side:THREE.DoubleSide});
  return taxiSign;
}

export function buildVehicle(kit,kind) {
  const root=new THREE.Group();
  const near=new THREE.Group(),far=new THREE.Group();
  const head=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.29,emissive:0xffe8c5});
  const tail=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.35,emissive:0xf52a22});
  for(const [model,group] of [[kit.near,near],[kit.far,far]]){
    for(const [role,geometry] of model.body){
      const mat=role==="head"?head:role==="tail"?tail:role==="glass"?windows:solid;
      group.add(new THREE.Mesh(geometry,mat));
    }
  }
  far.scale.set(kit.near.size.x/kit.far.size.x,kit.near.size.y/kit.far.size.y,kit.near.size.z/kit.far.size.z);
  const wheels=kit.near.hubs.map(({p,radius,geometry})=>{
    const steer=new THREE.Group();
    steer.position.copy(p);
    const spin=new THREE.Mesh(geometry,tires);
    steer.add(spin);
    near.add(steer);
    return {steer,spin,radius,front:p.z>0};
  });
  if(kind==="taxi"){
    const topper=new THREE.Mesh(new THREE.BoxGeometry(.66,.19,.25),solid.clone());
    topper.material.vertexColors=false;
    topper.material.color.setHex(0xe6a921);
    topper.position.set(0,kit.near.size.y+.095,-.13);
    near.add(topper);
    const label=new THREE.PlaneGeometry(.61,.155);
    for(const side of [-1,1]){
      const face=new THREE.Mesh(label,signMaterial());
      face.position.copy(topper.position);
      face.position.z+=side*.127;
      face.rotation.y=side<0?Math.PI:0;
      near.add(face);
    }
  }
  root.add(near,far);
  return {root,near,far,wheels,head,tail,length:kit.near.size.z,width:kit.near.size.x};
}

function walkStride(asset) {
  const model=clone(asset.scene);
  const mixer=new THREE.AnimationMixer(model);
  const clip=asset.animations.find(clip=>clip.name==="walk");
  const feet=[model.getObjectByName("foot_L"),model.getObjectByName("foot_R")].filter(Boolean);
  if(!clip||feet.length!==2)return 1.22;
  mixer.clipAction(clip).play();
  const samples=[];
  for(let i=0;i<=32;i++){
    mixer.setTime(i*clip.duration/32);
    model.updateMatrixWorld(true);
    samples.push(feet.map(foot=>foot.getWorldPosition(new THREE.Vector3())));
  }
  const velocities=[];
  const lowest=Math.min(...samples.flat().map(point=>point.y));
  for(let i=1;i<32;i++)for(let side=0;side<2;side++){
    const from=samples[i-1][side],to=samples[i][side];
    if(from.y<lowest+.075&&to.y<lowest+.075&&from.z>to.z)velocities.push((from.z-to.z)*32);
  }
  velocities.sort((a,b)=>a-b);
  return THREE.MathUtils.clamp(velocities[Math.floor(velocities.length*.5)]||1.22,.72,1.8);
}

export function buildPedestrian(kit,index) {
  const root=new THREE.Group();
  root.scale.setScalar(.94+(index%4)*.033);
  const levels=kit.levels.map(asset=>{
    const model=clone(asset.scene);
    model.traverse(node=>{
      if(node.isSkinnedMesh)node.frustumCulled=false;
    });
    const mixer=new THREE.AnimationMixer(model);
    const action=name=>mixer.clipAction(asset.animations.find(clip=>clip.name===name)).play();
    root.add(model);
    return {model,mixer,walk:action("walk"),idle:action(index%3===1?"look_around":"idle")};
  });
  return {root,levels,stride:kit.stride*root.scale.x};
}
