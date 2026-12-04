import * as THREE from "three";

const RUN_MS=60_000;
const WARMUP_MS=6_000;
const points=[
  [-141,2.5,18.7],[-98,2.5,18.7],[-51,2.5,18.7],[-3,2.5,18.7],[47,2.5,18.7],[92,2.5,18.7],
  [131,5,18.7],[151,58,19],[127,110,16],[67,154,-18],[-22,153,-28],[-106,117,-13],[-143,60,18.7]
].map(value=>new THREE.Vector3(...value));
const targets=[
  [-100,6,18.7],[-49,7,17],[-7,6,20],[43,6,20],[90,7,18.7],[135,9,18.7],
  [151,20,18.7],[106,45,22],[52,42,33],[2,48,25],[-53,37,23],[-120,38,19],[-113,17,18.7]
].map(value=>new THREE.Vector3(...value));
const path=new THREE.CatmullRomCurve3(points);
const lookAt=new THREE.CatmullRomCurve3(targets);
const location=new THREE.Vector3(), target=new THREE.Vector3();
const mean=values=>values.reduce((sum,value)=>sum+value,0)/values.length;

export function createTraversalBenchmark(output, camera, orbit) {
  const frameTimes=[], gpuTimes=[];
  let lateFrames=0, lateCPU=0, precedingCPU=0;
  let boot, beginning, previous, complete=false;
  let minimumWidth=Infinity, minimumHeight=Infinity;
  let cpuUpdate=0,cpuSubmit=0;
  output.hidden=false;
  output.setAttribute("role","status");
  output.textContent="Warming up traversal…";
  return {
    get running(){return beginning!==undefined&&!complete;},
    get active(){return !complete;},
    pose(time){
      if(complete)return;
      boot??=time;
      if(time-boot>=WARMUP_MS)beginning??=time;
      const progress=beginning===undefined?0:Math.min((time-beginning)/RUN_MS,1);
      // Same time-parameterized path and look target in both revisions.
      path.getPoint(progress,location);
      location.y=Math.max(2.35,location.y);
      lookAt.getPoint(progress,target);
      camera.position.copy(location);
      orbit.target.copy(target);
    },
    gpu(duration){if(this.running)gpuTimes.push(duration);},
    frame(time,width,height, update, submit){
      if(!this.running)return;
      if(previous!==undefined){
        const interval=time-previous;
        frameTimes.push(interval);
        if(interval>34){lateFrames++;lateCPU+=precedingCPU;}
        minimumWidth=Math.min(minimumWidth,width);
        minimumHeight=Math.min(minimumHeight,height);
        cpuUpdate+=update;
        cpuSubmit+=submit;
      }
      previous=time;
      precedingCPU=update+submit;
      const elapsed=time-beginning;
      if(elapsed<RUN_MS){
        const status=`Traversal ${Math.floor(elapsed/1000)} / 60 s`;
        if(output.textContent!==status)output.textContent=status;
        return;
      }
      complete=true;
      const sorted=[...frameTimes].sort((a,b)=>a-b);
      const p=percent=>sorted[Math.ceil(sorted.length*percent)-1];
      const slowest=sorted.slice(-Math.max(1,Math.ceil(sorted.length*.01)));
      output.textContent=
        `Traversal complete · ${(elapsed/1000).toFixed(2)} s · ${sorted.length} frames\n`+
        `Average ${(1000/mean(sorted)).toFixed(1)} FPS · 1% low ${(1000/mean(slowest)).toFixed(1)} FPS\n`+
        `Mean ${mean(sorted).toFixed(2)} ms · p95 ${p(.95).toFixed(2)} ms · p99 ${p(.99).toFixed(2)} ms · max ${sorted.at(-1).toFixed(2)} ms\n`+
        `CPU update ${(cpuUpdate/sorted.length).toFixed(2)} ms · submit ${(cpuSubmit/sorted.length).toFixed(2)} ms\n`+
        `> 34 ms: ${lateFrames} frames · prior CPU ${lateFrames?(lateCPU/lateFrames).toFixed(2):"0.00"} ms\n`+
        `GPU ${gpuTimes.length ? mean(gpuTimes).toFixed(2)+" ms mean ("+gpuTimes.length+" samples)" : "timing unavailable"}\n`+
        `Minimum render size ${minimumWidth} × ${minimumHeight}`;
    }
  };
}
