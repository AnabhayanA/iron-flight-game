import * as THREE from "three";
import { environmentSignal } from "./environment-lab.js";
import { buildPedestrian, buildVehicle, VEHICLES } from "./living-city-assets.js";

const junctions=[-153,-51,51,153];
const east=21.0,west=15.35;
const lanes=[
  {kind:"taxi", speed:10, start:169, points:[[-226,east],[226,east]], junctions, direction:1},
  {kind:"sedan", speed:9.4, start:182, points:[[226,west],[-226,west]], junctions:[...junctions].reverse(), direction:-1},
  {kind:"suv", speed:8.7, start:65, points:[[-226,east],[-54,east],[-54,110]], junctions:[-153,-51], direction:1},
  {kind:"van", speed:8.2, start:42, points:[[226,west],[54,west],[54,-79]], junctions:[153,51], direction:-1},
  {kind:"bus", speed:7.7, start:145, points:[[226,west],[-226,west]], junctions:[...junctions].reverse(), direction:-1},
  {kind:"taxi", speed:9.8, start:121, points:[[150.2,-84],[150.2,east],[226,east]], junctions:[153], direction:1, sideStreet:true}
];
const pedestrianPaths=[
  {x:-43.3, end:9, start:3, side:0}, {x:43.3,end:-13,start:25,side:1},
  {x:-58.7,end:-106,start:30,side:1}, {x:58.7,end:115,start:26,side:0},
  {x:-145.3,end:-89,start:37,side:0}, {x:145.3,end:102,start:32,side:1},
  {x:43.3,end:1,start:15,side:0,sidewalk:true}, {x:-43.3,end:10,start:12,side:1,sidewalk:true}
];
const vector=(x,z)=>new THREE.Vector3(x,0,z);

function lanePath(waypoints) {
  const path=new THREE.CurvePath();
  const points=waypoints.map(([x,z])=>vector(x,z));
  let start=points[0];
  for(let i=1;i<points.length-1;i++){
    const corner=points[i];
    const incoming=corner.clone().sub(points[i-1]).normalize();
    const outgoing=points[i+1].clone().sub(corner).normalize();
    const entry=corner.clone().addScaledVector(incoming,-7.4);
    const exit=corner.clone().addScaledVector(outgoing,7.4);
    path.add(new THREE.LineCurve3(start,entry));
    const inner=corner.clone().addScaledVector(incoming,-2.2).addScaledVector(outgoing,2.2);
    path.add(new THREE.CubicBezierCurve3(entry,inner,inner.clone(),exit));
    start=exit;
  }
  path.add(new THREE.LineCurve3(start,points.at(-1)));
  return path;
}

function nearestDistance(path,x,z) {
  let closest=Infinity,offset=0;
  const length=path.getLength(),n=Math.ceil(length/.33);
  for(let i=0;i<=n;i++){
    const p=path.getPoint(i/n);
    const distance=Math.hypot(p.x-x,p.z-z);
    if(distance<closest){closest=distance;offset=length*i/n;}
  }
  return offset;
}

function createCar(spec, assets) {
  const vehicle=buildVehicle(assets[VEHICLES.indexOf(spec.kind)],spec.kind);
  const path=lanePath(spec.points);
  const half=vehicle.length*.5;
  const last=spec.points.at(-1);
  const laneZ=spec.points[0][1];
  const gates=spec.junctions.map((x,index)=>{
    const turning=spec.points.length===3&&index===spec.junctions.length-1;
    const raw=spec.sideStreet?nearestDistance(path,spec.points[0][0],8.4)
      : nearestDistance(path,x-spec.direction*10.35,laneZ);
    const zoneExit=spec.sideStreet?nearestDistance(path,x+10.5,east)
      : turning?nearestDistance(path,last[0],last[1]>22?27.6:8.3)
      : nearestDistance(path,x+spec.direction*10.5,laneZ);
    return {x,entry:raw-half-.38,exit:zoneExit+half+.4,turning};
  });
  return {...vehicle,spec,path,gates,lengthOnRoad:path.getLength(),s:spec.start,speed:0,
    p:new THREE.Vector3(),dir:new THREE.Vector3(),look:new THREE.Vector3(),spin:0,steer:0,admitted:null,hold:0,brake:false};
}

function lanePosition(car) {
  const t=THREE.MathUtils.clamp(car.s/car.lengthOnRoad,0,1);
  car.path.getPoint(t,car.p);
  car.look.copy(car.path.getPoint(Math.min(1,t+0.007)));
  car.dir.copy(car.look).sub(car.p).normalize();
  if(car.dir.lengthSq()===0)car.dir.set(car.spec.direction,0,0);
}

function createWalker(spec,kit,index) {
  const walker=buildPedestrian(kit,index);
  const a=10.68,b=26.24;
  const z=spec.side?b:a;
  const other=spec.side?a:b;
  const offset=index%2?.24:-.24;
  const crossX=spec.x+offset;
  const points=spec.sidewalk
    ? [[spec.end,z],[crossX,z]]
    : [[spec.end,z],[crossX,z],[crossX,other],[spec.end,other],[crossX+.56,other],[crossX+.56,z]];
  const legs=points.map(([x,y],i)=>{
    const [nextX,nextY]=points[(i+1)%points.length];
    const from=vector(x,y),to=vector(nextX,nextY),delta=to.clone().sub(from);
    return {from,to,length:delta.length(),dir:delta.normalize(),cross:Math.abs(nextY-y)>4};
  });
  const junction=junctions.reduce((best,x)=>Math.abs(x-spec.x)<Math.abs(best-spec.x)?x:best);
  return {...walker,index,legs,junction,leg:0,progress:Math.min(spec.start,legs[0].length-.5),
    speed:0,wait:index%4===2?3.1:0,walkTime:index*.13,blend:0,activeLOD:-1,sample:0,
    yaw:Math.atan2(legs[0].dir.x,legs[0].dir.z),
    p:legs[0].from.clone().addScaledVector(legs[0].dir,Math.min(spec.start,legs[0].length-.5))};
}

const pointSphere=new THREE.Sphere(), viewFrustum=new THREE.Frustum(), projection=new THREE.Matrix4();
const angular=(current,next)=>Math.atan2(Math.sin(next-current),Math.cos(next-current));

function contactBatch(capacity) {
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=64;
  const ctx=canvas.getContext("2d");
  const gradient=ctx.createRadialGradient(32,32,7,32,32,32);
  gradient.addColorStop(0,"rgba(30,26,24,.76)");
  gradient.addColorStop(.48,"rgba(30,26,24,.40)");
  gradient.addColorStop(1,"rgba(30,26,24,0)");
  ctx.fillStyle=gradient;ctx.fillRect(0,0,64,64);
  const geometry=new THREE.PlaneGeometry();
  geometry.rotateX(-Math.PI/2);
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  const mesh=new THREE.InstancedMesh(geometry,
    new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false,opacity:.68}),capacity);
  mesh.frustumCulled=false;
  mesh.renderOrder=3;
  mesh.count=0;
  return mesh;
}

function overlaps(a,b) {
  const dx=b.p.x-a.p.x,dz=b.p.z-a.p.z;
  if(Math.hypot(dx,dz)>(a.length+b.length)*.7)return false;
  const aligned=a.dir.dot(b.dir);
  const across=a.dir.x*b.dir.z-a.dir.z*b.dir.x;
  for(const [owner,other] of [[a,b],[b,a]]){
    const along=Math.abs(dx*owner.dir.x+dz*owner.dir.z);
    const lateral=Math.abs(dx*owner.dir.z-dz*owner.dir.x);
    if(along>(owner.length+Math.abs(aligned)*other.length+Math.abs(across)*other.width)*.5-.13||
      lateral>(owner.width+Math.abs(aligned)*other.width+Math.abs(across)*other.length)*.5-.13)return false;
  }
  return true;
}

export function createLivingCity(scene,assets,vehiclesEnabled,peopleEnabled) {
  const cars=lanes.map(spec=>createCar(spec,assets.cars));
  const walkers=pedestrianPaths.map((spec,index)=>createWalker(spec,assets.people[index%assets.people.length],index));
  const traffic=new THREE.Group(), crowd=new THREE.Group();
  traffic.name="Living City traffic pool";
  crowd.name="Living City pedestrian pool";
  traffic.add(...cars.map(car=>car.root)); crowd.add(...walkers.map(walker=>walker.root)); scene.add(traffic,crowd);
  const contacts=contactBatch(cars.length+walkers.length);
  const stamp=new THREE.Object3D();
  scene.add(contacts);
  cars.forEach(lanePosition);
  const regions=new Map();
  let gateStops=0,crossings=0,overlapFrames=0;
  const reportedStops=new Set();
  const nearby=(p,radius)=>viewFrustum.intersectsSphere(pointSphere.set(p,radius));
  function carsOccupy(x) {
    return traffic.visible&&cars.some(car=>car.admitted?.x===x);
  }

  function advanceWalkers(dt,signal) {
    if(!crowd.visible)return;
    for(const walker of walkers){
      const leg=walker.legs[walker.leg];
      walker.wait=Math.max(0,walker.wait-dt);
      const pace=1.29+(walker.index%4)*.16;
      const launchWindow=Math.max(.48,12.7-leg.length/pace);
      const pauseAtCurb=leg.cross&&walker.progress===0&&(signal.axis!==1||signal.part>=launchWindow||carsOccupy(walker.junction));
      const target=walker.wait>0||pauseAtCurb?0:pace;
      walker.speed=THREE.MathUtils.damp(walker.speed,target,7,dt);
      const step=target===0&&walker.progress===0?0:Math.min(leg.length-walker.progress,walker.speed*dt);
      walker.progress+=step;
      walker.walkTime+=step/walker.stride;
      walker.blend=THREE.MathUtils.damp(walker.blend,Math.min(1,step/Math.max(.001,dt*pace)),9,dt);
      walker.p.copy(leg.from).addScaledVector(leg.dir,walker.progress);
      if(!leg.cross){
        const taper=Math.min(1,walker.progress/.50,(leg.length-walker.progress)/.50);
        walker.p.z+=leg.dir.x*.27*taper;
      }
      walker.yaw+=angular(walker.yaw,Math.atan2(leg.dir.x,leg.dir.z))*Math.min(1,dt*9);
      if(walker.progress>=leg.length-.001){
        if(leg.cross)crossings++;
        walker.leg=(walker.leg+1)%walker.legs.length;
        walker.progress=0;
        const next=walker.legs[walker.leg];
        if(next.cross||walker.leg===0){walker.speed=0;walker.wait=walker.leg===0?1.1+(walker.index%3)*.62:.31;}
      }
    }
  }

  function advanceCars(dt,signal) {
    if(!traffic.visible)return;
    regions.clear();
    for(const car of cars){
      if(car.admitted&&car.s>=car.admitted.exit)car.admitted=null;
      if(car.admitted)regions.set(car.admitted.x,car);
    }
    for(const car of cars){
      if(car.hold>0){
        car.hold-=dt;
        if(car.hold<=0&&cars.some(other=>other!==car&&other.hold<=0&&
          other.p.distanceTo(car.p)<(other.length+car.length)/2+3.2))car.hold=.35;
        continue;
      }
      const gate=car.gates.find(gate=>car.s<=gate.exit);
      let limit=Infinity;
      if(gate&&car.s<gate.exit&&!car.admitted){
        const crossing=crowd.visible&&walkers.some(w=>w.junction===gate.x&&w.legs[w.leg].cross&&w.progress>0);
        const green=signal.axis===(car.spec.sideStreet?1:0)&&!signal.amber&&!signal.clearance;
        const blocked=!green||crossing||regions.has(gate.x);
        const distance=gate.entry-car.s;
        if(blocked&&distance>=-.15) {
          limit=Math.max(0,distance);
          if(!green&&limit<.23&&car.speed<.3&&!reportedStops.has(car)){
            gateStops++;reportedStops.add(car);
          }
        }else if(distance<Math.max(.12,car.speed*dt+.08)){
          regions.set(gate.x,car);
          car.admitted=gate;
          reportedStops.delete(car);
        }
      }
      for(const other of cars){
        if(other===car||other.hold>0)continue;
        const dx=other.p.x-car.p.x,dz=other.p.z-car.p.z;
        const along=dx*car.dir.x+dz*car.dir.z;
        const across=Math.abs(dx*car.dir.z-dz*car.dir.x);
        if(along>0&&along<28&&across<2.25&&car.dir.dot(other.dir)>.60){
          limit=Math.min(limit,Math.max(0,along-(car.length+other.length)/2-2.75-other.speed*.18));
        }
      }
      const turn=gate?.turning&&car.s>gate.entry-8&&car.s<gate.exit+1;
      const cap=turn?(car.spec.kind==="bus"?4:5.2):car.spec.speed;
      const wanted=Math.min(cap,Math.sqrt(2*2.30*limit));
      const previous=car.speed;
      car.speed+=THREE.MathUtils.clamp(wanted-car.speed,-3.4*dt,1.75*dt);
      const step=Math.min(limit,car.speed*dt);
      car.brake=previous-car.speed>dt*.55||limit<.30;
      if(limit<.06)car.speed=0;
      car.s+=step;
      car.spin+=step;
      if(car.s>=car.lengthOnRoad-.04){
        car.s=0;car.speed=0;car.hold=1.6;car.admitted=null;
      }
      lanePosition(car);
    }
  }

  return {
    update(dt,time,camera,night,signalTime=time) {
      traffic.visible=vehiclesEnabled.checked;
      crowd.visible=peopleEnabled.checked;
      const signal=environmentSignal(signalTime);
      if(dt>0){advanceWalkers(dt,signal);advanceCars(dt,signal);}
      if(dt>0&&traffic.visible&&cars.some((a,i)=>a.hold<=0&&cars.slice(i+1).some(b=>b.hold<=0&&overlaps(a,b))))overlapFrames++;
      camera.updateMatrixWorld();
      viewFrustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      let stampCount=0, detailed=0;
      const carOrder=traffic.visible?[...cars].sort((a,b)=>camera.position.distanceToSquared(a.p)-camera.position.distanceToSquared(b.p)):[];
      function stampContact(x,y,z,w,d,yaw){
        stamp.position.set(x,y,z);
        stamp.rotation.y=yaw;
        stamp.scale.set(w,1,d);
        stamp.updateMatrix();
        contacts.setMatrixAt(stampCount++,stamp.matrix);
      }
      for(const car of carOrder){
        if(!traffic.visible)break;
        const distance=camera.position.distanceTo(car.p);
        car.root.visible=distance<277&&car.hold<=0&&nearby(car.p,car.length*.66+1.5);
        if(!car.root.visible)continue;
        car.root.position.copy(car.p);
        car.root.position.y=.028;
        const yaw=Math.atan2(car.dir.x,car.dir.z);
        car.root.rotation.y=yaw;
        car.near.visible=distance<42&&detailed<3;
        if(car.near.visible)detailed++;
        car.far.visible=!car.near.visible;
        if(distance<66)stampContact(car.p.x,.037,car.p.z,car.width*1.29,car.length*1.15,yaw);
        car.head.emissiveIntensity=night?1.50:.19;
        car.tail.emissiveIntensity=car.brake?1.85:night?.52:.075;
        if(!car.near.visible)continue;
        const ahead=car.path.getPoint(Math.min(1,(car.s+4.2)/car.lengthOnRoad));
        const bend=Math.atan2(ahead.x-car.p.x,ahead.z-car.p.z);
        car.steer=THREE.MathUtils.damp(car.steer,THREE.MathUtils.clamp(angular(yaw,bend)*2.8,-.48,.48),9,dt);
        for(const wheel of car.wheels){
          wheel.spin.rotation.x=car.spin/wheel.radius;
          wheel.steer.rotation.y=wheel.front?car.steer:0;
        }
      }
      for(const walker of walkers){
        if(!crowd.visible)break;
        const distance=camera.position.distanceTo(walker.p);
        walker.root.visible=distance<118&&nearby(walker.p,2.3);
        if(!walker.root.visible)continue;
        walker.root.position.copy(walker.p);
        const crossing=walker.legs[walker.leg].cross&&walker.p.z>12.6&&walker.p.z<24.3;
        const curbHeight=crossing?.018:.16;
        walker.root.position.y=THREE.MathUtils.damp(walker.root.position.y,curbHeight,22,dt||.05);
        walker.root.rotation.y=walker.yaw;
        if(distance<34)stampContact(walker.p.x,curbHeight+.013,walker.p.z,.81,.69,0);
        const level=distance<(walker.activeLOD===0?23:19)?0:1;
        const switched=level!==walker.activeLOD;
        if(switched){
          walker.activeLOD=level;
          walker.levels.forEach(({model},i)=>{model.visible=i===level;});
        }
        if(!switched&&time<walker.sample)continue;
        walker.sample=time+(distance<22?0:distance<55?1/18:1/9);
        const pose=walker.levels[level];
        pose.walk.setEffectiveWeight(walker.blend);
        pose.idle.setEffectiveWeight(1-walker.blend);
        pose.walk.time=walker.walkTime%pose.walk.getClip().duration;
        pose.idle.time=(time+walker.index*.79)%pose.idle.getClip().duration;
        pose.mixer.update(0);
      }
      contacts.count=stampCount;
      contacts.instanceMatrix.needsUpdate=true;
    },
    counts(){
      return `${traffic.visible?cars.length:0} vehicles · ${crowd.visible?walkers.length:0} pedestrians\n${gateStops} red-light stops · ${crossings} completed crossings\n${overlapFrames} vehicle overlap frames`;
    }
  };
}
