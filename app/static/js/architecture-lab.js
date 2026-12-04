import { addLimestoneBuilding, makeBuildingSigns } from "./architecture-lab-building.js";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { fitWindowInteriors, limestoneMaps, projectMasonry } from "./architecture-lab-materials.js";
import { addBlockArchitecture } from "./architecture-lab-block.js";
import { addEnvironment, ENVIRONMENT_LAYOUT } from "./environment-lab.js";
import { loadEnvironmentAssets, projectedSurface } from "./environment-lab-assets.js";
import { createTraversalBenchmark } from "./environment-lab-benchmark.js";

const viewport = document.querySelector("#viewport");
const params = new URLSearchParams(location.search);
const environment = params.get("scene") === "environment";
const environmentV2 = environment && params.get("environment") !== "1";
const environmentV3 = environmentV2 && params.get("environment") !== "2";
const block = environment || params.get("scene") === "block";
const refined = block || params.get("revision") !== "1";
const requested = Number(params.get("count"));
const count = [1, 5, 10, 20, 50].includes(requested) ? requested : 1;
const stressMode = !block && params.has("count");
const resolutionChoice = params.get("resolution") ?? (environment ? "adaptive" : "");
const adaptive = environment && resolutionChoice === "adaptive";
const blockResolution = block ? ({720:[1280,720], 1080:[1920,1080], adaptive:[1280,720]})[resolutionChoice] : undefined;
const fixedResolution = stressMode ? [960,640] : blockResolution;
const columns = stressMode ? Math.ceil(Math.sqrt(count)) : 1;
const offsets = Array.from({ length: stressMode ? count : 1 }, (_, index) => new THREE.Vector3(
  (index % columns) * 39, 0, -Math.floor(index / columns) * 31
));
const benchTarget = new THREE.Box3().setFromPoints(offsets).getCenter(new THREE.Vector3());
benchTarget.y = 10;
function reloadWith(key, value) {
  params.set("view", document.querySelector("[data-view][aria-pressed=true]").dataset.view);
  params.set("light", document.querySelector("#lighting").value);
  if (value) params.set(key, value);
  else params.delete(key);
  location.search = params.toString();
}
const revision = document.querySelector("#revision");
revision.value = refined ? "2" : "1";
revision.onchange = () => reloadWith("revision", revision.value);
const stress = document.querySelector("#stress");
stress.value = stressMode ? String(count) : "";
stress.onchange = () => reloadWith("count", stress.value);
const shadowToggle = document.querySelector("#block-shadows");
if (block) {
  document.querySelector("#study-title").textContent = "City Block Preview";
  document.querySelector("#study-description").textContent = "001 Limestone · 002 Brick loft · 003 Glass tower · 004 Art Deco · 005 Mixed-use";
  document.querySelector("#block-performance").hidden = false;
  revision.closest("label").hidden = stress.closest("label").hidden = true;
  const resolution = document.querySelector("#block-resolution");
  if (environment) {
    revision.replaceChildren(new Option("Environment V3 · Living City","3"),new Option("Environment V2","2"),new Option("Environment V1","1"));
    revision.value=environmentV3?"3":environmentV2?"2":"1";
    revision.closest("label").hidden=false;
    revision.onchange=()=>reloadWith("environment",revision.value);
    const startTraversal=document.querySelector("#traversal-start");
    startTraversal.hidden=false;
    startTraversal.onclick=()=>reloadWith("benchmark","1");
    resolution.prepend(new Option("Adaptive · up to 720p","adaptive"));
    const fullscreen = document.querySelector("#lab-fullscreen");
    fullscreen.hidden = !document.fullscreenEnabled;
    fullscreen.onclick = async () => {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await viewport.requestFullscreen();
      viewport.focus();
    };
    viewport.tabIndex = 0;
    viewport.classList.add("environment-viewport");
    document.title = "Iron Flight Environment Lab";
    document.querySelector("#lab-title").textContent = "Environment Lab";
    document.querySelector("#study-title").textContent = "West 40th Street Study";
    document.querySelector("#study-description").textContent =
      `Environment V${environmentV3?3:environmentV2?2:1} · three connected blocks · free camera`;
    document.querySelector("#environment-assets-credit").hidden=!environmentV2;
    document.querySelector("#lab-gestures").textContent =
      "WASD move · Q/E change height · Shift faster · Drag to orbit · Scroll to zoom";
  }
  resolution.value = resolutionChoice;
  resolution.onchange = () => reloadWith("resolution", resolution.value);
  shadowToggle.checked = (params.get("shadows") ?? (environment ? "off" : "on")) !== "off";
  shadowToggle.onchange = () => reloadWith("shadows", shadowToggle.checked ? "on" : "off");
}
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(fixedResolution ? 1 : Math.min(devicePixelRatio, 1.25));
if (fixedResolution) renderer.domElement.style.objectFit = "contain";
renderer.shadowMap.enabled = !stressMode && (!block || shadowToggle.checked);
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
viewport.prepend(renderer.domElement);
renderer.domElement.setAttribute("aria-label", environment ? "Three-block Manhattan environment" : block ? "Five-building city block" : "Limestone commercial building");
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 300);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true;
orbit.maxPolarAngle = Math.PI * (block ? .55 : .495);
orbit.minDistance = 2.8;
orbit.maxDistance = stressMode || block ? 950 : 145;
const pmrem = new THREE.PMREMGenerator(renderer);
const population=environmentV3?Promise.all([
  import("./living-city-assets.js"),import("./living-city.js")
]).then(async ([assetModule,cityModule])=>{
  const vehicles=document.querySelector("#living-vehicles"), people=document.querySelector("#living-people");
  document.querySelector("#population-controls").hidden=false;
  for(const [control,key] of [[vehicles,"vehicles"],[people,"people"]]){
    control.checked=params.get(key)!=="off";
    control.onchange=()=>{
      params.set(key,control.checked?"on":"off");
      history.replaceState(null,"",location.pathname+"?"+params.toString());
      viewport.focus({preventScroll:true});
    };
  }
  return cityModule.createLivingCity(scene,await assetModule.loadLivingCityAssets(renderer),vehicles,people);
}):null;
const [assets,living]=await Promise.all([environmentV2?loadEnvironmentAssets(renderer):null,population]);
const room = new RoomEnvironment();
const roomProbe=pmrem.fromScene(room, 0.03).texture;
const daylightProbe=assets?pmrem.fromEquirectangular(assets.daylight).texture:null;
scene.environment = roomProbe;
room.dispose();
pmrem.dispose();
const ambient = new THREE.HemisphereLight(0xc6ddf1, 0x767061);
const sun = new THREE.DirectionalLight(0xffebce);
sun.position.set(-30, 49, 36);
sun.target.position.y = 12;
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 31, bottom: -30, near: 1, far: 100 });
sun.shadow.normalBias = 0.035;
sun.shadow.bias = -0.00018;
if (block) {
  sun.position.set(-70,132,105);
  sun.target.position.set(0,40,21);
  Object.assign(sun.shadow.camera,{left:-76,right:76,top:90,bottom:-90,far:270});
}
if (environment) {
  sun.position.set(-110,150,100);
  sun.target.position.set(0,32,21);
  Object.assign(sun.shadow.camera,{left:-157,right:157,top:107,bottom:-107,far:380});
  renderer.shadowMap.autoUpdate=false;
  renderer.shadowMap.needsUpdate=renderer.shadowMap.enabled;
}
scene.add(sun, sun.target, ambient);
const fill = new THREE.DirectionalLight(0x6e8ec2);
fill.position.set(4, 19, 25);
scene.add(fill);

function stoneTexture() {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  const pixels = ctx.createImageData(size, size);
  let seed = 6209;
  for (let i = 0; i < size * size; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const x = i % size, y = Math.floor(i / size);
    const grain = 222 + (seed >>> 27) * 0.65 + 6 * Math.sin(x * Math.PI / 32) * Math.sin(y * Math.PI / 64);
    pixels.data.set([grain, grain - 2, grain - 5, 255], i * 4);
  }
  ctx.putImageData(pixels, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  return texture;
}

const stone = assets ? projectedSurface(assets.stone,false,3.0,.27) : new THREE.MeshStandardMaterial(refined
  ? { ...limestoneMaps(renderer), roughness: .97, normalScale: new THREE.Vector2(.43, .43) }
  : { map: stoneTexture(), roughness: .86 });
if (!assets) projectMasonry(stone, refined);
const glass = new THREE.MeshStandardMaterial({ metalness: .20, roughness: .25, envMapIntensity: .9 });
const litGlass = glass.clone();
litGlass.emissive.setHex(0xd79651);
const retailGlass = refined ? litGlass.clone() : litGlass;
if (refined) {
  glass.roughness = litGlass.roughness = .18;
  glass.envMapIntensity = litGlass.envMapIntensity = 1.15;
  fitWindowInteriors(glass,false,Boolean(assets));
  fitWindowInteriors(litGlass,false,Boolean(assets));
  fitWindowInteriors(retailGlass,true,Boolean(assets));
}
const metal = new THREE.MeshStandardMaterial({ metalness: .55, roughness: .39 });
const roof = assets?projectedSurface(assets.asphalt,true,3.7,0):new THREE.MeshStandardMaterial({ roughness: .94 });
const ground = new THREE.MeshStandardMaterial({ roughness: .95 });
const materials = new Map([["stone", [stone]], ["glass", [glass, litGlass, retailGlass]], ["metal", [metal]], ["roof", [roof]]]);
const box = new THREE.BoxGeometry();
const cylinder = new THREE.CylinderGeometry(.5, .5, 1, 12);
const sphere = new THREE.SphereGeometry(.5, 12, 8);
const batches = new Map();
const fineBatches = new Map();
const fineMeshes = [];
const transform = new THREE.Object3D();
const signs = [];
const fans = [];

function part(material, color, x, y, z, w, h, d, yaw = 0, geometry = box, fine = false, roll = 0) {
  const target = fine ? fineBatches : batches;
  let shapes = target.get(material);
  if (!shapes) target.set(material, shapes = new Map());
  let rows = shapes.get(geometry);
  if (!rows) shapes.set(geometry, rows = []);
  transform.position.set(x, y, z);
  transform.rotation.set(0, yaw, roll, "YXZ");
  transform.scale.set(w, h, d);
  transform.updateMatrix();
  rows.push([transform.matrix.clone(), color]);
}

addLimestoneBuilding({part, stone, metal, roof, glass, retailGlass, litGlass, signs, fans, refined, cylinder});
const span = environmentV2 ? 1500 : environment ? 760 : block ? 430 : stressMode ? 130 + columns * 48 : 180;
part(ground, refined ? 0x4d4f4e : 0x5c6062, benchTarget.x, -.17, benchTarget.z, span, .24, span);
part(ground, 0xb4ada0, 0, -.085, 0, 35.5, .24, 27);
for (let x = -17; x <= 17; x += 1.65) {
  for (let row = 0; row < 2; row++) part(ground, row ? 0xb1afa6 : 0xbdb5a7, x, .05, 10.15+1.5*row, 1.625, .07, 1.47);
}
if (refined) {
  for (let x = -17; x <= 17; x += 1.7) part(stone, 0x8e8779, x, .035, 13.31, 1.68, .18, .34);

}
// The isolated building previews retain their scale figure.
if (!environment) {
part(ground, 0x424b52, 1.75, 1.13, 11.4, .40, .64, .24, 0, cylinder);
part(ground, 0xa09481, 1.75, 1.64, 11.4, .23, .265, .23, 0, sphere);
for (const sign of [-1, 1]) {
  part(ground, 0x464441, 1.75+sign*.105, .49, 11.4, .15, .86, .16, 0, cylinder);
  part(ground, 0x424b52, 1.75+sign*.24, 1.1, 11.38, .10, .57, .13, 0, cylinder);
}
}

let world;
if (block) {
  const options = { part, stone, metal, roof, glass, retailGlass, litGlass, ground, signs };
  if (environment) {
    options.layouts=ENVIRONMENT_LAYOUT;
    options.streets=false;
    options.addFan=(...position)=>fans.push(position);
    if(assets){
      options.brickSurface=projectedSurface(assets.brick,false,2.25,.28);
      options.detailedRoofs=true;
    }
    world=addEnvironment({ scene, part, metal, ground, roof, renderer, assets });
  }
  const { brick } = addBlockArchitecture(options);
  materials.get("stone").push(brick);
}
const colorValue = new THREE.Color();
const translated = new THREE.Matrix4();
function retained(matrix, material, distance) {
  const e = matrix.elements;
  const width = Math.hypot(e[0], e[2]), height = e[5], depth = Math.hypot(e[8], e[10]);
  if (width >= span) return false;
  if (distance < 48) return true;
  if (material === glass || material === litGlass || material === retailGlass || material === roof) return true;
  if (distance < 95) return width > .20 && height > .10 && depth > .10;
  return (width > 1 && height > .16 && depth > .16) || (width > .34 && height > 2.8 && depth > .20);
}
for (const batch of [batches, fineBatches]) for (const [mat, shapes] of batch) for (const [geometry, rows] of shapes) {
  const copies = offsets.flatMap((offset, index) => rows
    .filter(([matrix]) => index === 0 || retained(matrix, mat, offset.length()))
    .map(row => [row, offset]));
  const mesh = new THREE.InstancedMesh(geometry, mat, copies.length);
  copies.forEach(([[matrix, color], offset], i) => {
    translated.copy(matrix);
    translated.elements[12] += offset.x;
    translated.elements[14] += offset.z;
    mesh.setMatrixAt(i, translated);
    mesh.setColorAt(i, colorValue.setHex(color));
  });
  mesh.castShadow = !stressMode && (!refined || !materials.get("glass").includes(mat))
    && (mat !== ground || geometry !== box) && !world?.noShadowMaterials.has(mat);
  mesh.receiveShadow = true;
  mesh.userData.inspectMaterial = mat;
  if (batch === fineBatches) fineMeshes.push(mesh);
  scene.add(mesh);
}
const signage = new THREE.Group();
if (signs.length) {
  signage.add(makeBuildingSigns(THREE, signs));
  scene.add(signage);
}
const fanBlades = fans.length ? new THREE.InstancedMesh(box, metal, fans.length*3) : null;
if (fanBlades) {
  fanBlades.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  fanBlades.frustumCulled = false;
  scene.add(fanBlades);
}
const entranceLight = new THREE.SpotLight(0xffbc78, 0, 12, .74, .64, 2);
entranceLight.position.set(0,3.33,10.01);
entranceLight.target.position.set(0,.12,10.40);
if (refined) scene.add(entranceLight, entranceLight.target);

const views = {
  street: [[25, 2.35, 46], [0, 13.2, 2]],
  entrance: [[5.1, 2.2, 16.1], [.15, 2.35, 8.9]],
  roof: [[20, 39, 19], [0, 29, 0]],
  aerial: [[40, 55, 43], [0, 16, 0]]
};
const blockViews = {
  street: [[-44, 2.4, 17.5], [8, 6, 17.8]],
  entrance: [[13, 2.1, 17.4], [34, 3.2, 9.5]],
  roof: [[-59, 48, -31], [6, 38, 34]],
  aerial: [[120, 166, -129], [0, 46, 22]]
};
const blockDetailCenter = new THREE.Vector3(0,25,18);
const environmentViews = {
  street: [[-61,2.35,16.9],[16,5.8,20]],
  entrance: [[14,2.3,17.75],[34,3.8,10]],
  roof: [[-69,46,-22],[13,40,29]],
  aerial: [[178,204,-208],[0,26,19]]
};
function view(name) {
  const [eye, target] = (environment ? environmentViews : block ? blockViews : views)[name];
  if (stressMode) {
    const radius = 43 + columns * 37;
    camera.position.copy(benchTarget).add(new THREE.Vector3(radius*.69,radius*.76,radius*.85));
    orbit.target.copy(benchTarget);
    camera.far = 950;
    camera.updateProjectionMatrix();
  } else {
    camera.position.fromArray(eye);
    orbit.target.fromArray(target);
    if (block) {
      camera.far = environment ? 920 : 780;
      camera.updateProjectionMatrix();
    }
  }
  orbit.update();
  document.querySelectorAll("[data-view]").forEach(button =>
    button.setAttribute("aria-pressed", String(button.dataset.view === name)));
}
document.querySelectorAll("[data-view]").forEach(button => button.onclick = () => {
  view(button.dataset.view);
  if (environment) viewport.focus({ preventScroll:true });
});
const lighting = document.querySelector("#lighting");
function setLighting() {
  const night = lighting.value === "night";
  scene.background = new THREE.Color(night ? 0x151f35 : 0xa6b9c8);
  scene.environmentIntensity = night ? .25 : .64;
  sun.color.setHex(night ? 0x7494d2 : 0xffe9cc);
  sun.intensity = night ? .62 : 3.2;
  ambient.intensity = night ? .65 : 1.17;
  fill.intensity = night ? .57 : .22;
  litGlass.emissiveIntensity = night ? 1.12 : .035;
  renderer.toneMappingExposure = night ? .82 : .98;
  if (refined) {
    sun.intensity = night ? .26 : 2.45;
    ambient.intensity = night ? .34 : .83;
    fill.intensity = night ? .27 : .15;
    scene.environmentIntensity = night ? .26 : .78;
    renderer.toneMappingExposure = night ? .78 : .89;
    retailGlass.emissiveIntensity = night ? 1.65 : .06;
    litGlass.emissiveIntensity = night ? 1.4 : .025;
    entranceLight.intensity = night ? 70 : 0;
  }
  if (world) {
    sun.intensity=night?.27:2.75;
    ambient.intensity=night?.53:1.08;
    scene.environmentIntensity=night?.30:.84;
    world.setNight(night);
    if(assets){
      scene.environment=night?roomProbe:daylightProbe;
      scene.environmentIntensity=night?.32:.37;
      sun.intensity=night?.27:2.42;
      ambient.intensity=night?.53:.97;
    }
  }
}
lighting.onchange = setLighting;
document.querySelector("#wireframe").onchange = event => {
  for (const material of new Set([...batches.keys(), ...fineBatches.keys()])) material.wireframe = event.target.checked;
};
const selection = document.querySelector("#material");
const info = document.querySelector("#material-info");
selection.onchange = () => {
  const active = materials.get(selection.value);
  scene.children.forEach(object => {
    if (object.isInstancedMesh) object.visible = !active || object.material === ground || active.includes(object.material);
  });
  signage.visible = !active;
  info.hidden = !active;
  if (active) info.textContent = `Roughness ${active[0].roughness.toFixed(2)} · Metalness ${active[0].metalness.toFixed(2)}`;
};
let adaptiveScale = 1;
function resize() {
  const { clientWidth: width, clientHeight: height } = viewport;
  const [renderWidth, renderHeight] = adaptive
    ? [Math.round(1280*adaptiveScale),Math.round(720*adaptiveScale)] : fixedResolution ?? [width,height];
  renderer.setSize(renderWidth, renderHeight, false);
  camera.aspect = renderWidth / Math.max(renderHeight, 1);
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(viewport);

const context = renderer.getContext();
const debug = context.getExtension("WEBGL_debug_renderer_info");
const adapter = debug ? context.getParameter(debug.UNMASKED_RENDERER_WEBGL) : context.getParameter(context.RENDERER);
document.querySelector("#adapter").textContent = adapter;
const stats = document.querySelector("#lab-stats");
let start, frames = 0;
const keys=new Set();
const movement=new THREE.Vector3(), forward=new THREE.Vector3(), strafe=new THREE.Vector3(), up=new THREE.Vector3(0,1,0);
if(environment){
  const tracked=new Set(["KeyW","KeyA","KeyS","KeyD","KeyQ","KeyE","ShiftLeft","ShiftRight"]);
  window.addEventListener("keydown",event=>{
    if(tracked.has(event.code)&&!event.target.matches("input,select,button,a,textarea")){
      event.preventDefault();
      keys.add(event.code);
    }
  });
  window.addEventListener("keyup",event=>keys.delete(event.code));
  window.addEventListener("blur",()=>keys.clear());
  renderer.domElement.addEventListener("pointerdown",()=>viewport.focus({preventScroll:true}));
}
let lastFrame=0, cityClock, cpuUpdate=0, cpuSubmit=0, windowFrames=0, lateFrames=0, slowWindows=0, fastWindows=0;
const gpuTimer=environment?context.getExtension("EXT_disjoint_timer_query_webgl2"):null;
let gpuQuery=null,gpuSamples=[];
const benchmark=environment&&params.get("benchmark")==="1"
  ? createTraversalBenchmark(document.querySelector("#traversal-report"),camera,orbit) : null;
view(Object.hasOwn(views, params.get("view")) ? params.get("view") : "street");
if (params.get("light") === "night") lighting.value = "night";
setLighting();
if (world) {
  world.update(camera,0,lighting.value==="night");
  await renderer.compileAsync(scene,camera);
}
document.querySelector("#load-status").hidden = true;
renderer.setAnimationLoop(time => {
  const tickStart=performance.now();
  const rawFrameTime=lastFrame?time-lastFrame:0;
  const dt=Math.min(.1,rawFrameTime/1000);
  lastFrame=time;
  benchmark?.pose(time);
  if(environment&&keys.size&&!benchmark?.active){
    camera.getWorldDirection(forward);
    forward.y=0;
    forward.normalize();
    strafe.crossVectors(forward,up);
    movement.copy(forward).multiplyScalar(Number(keys.has("KeyW"))-Number(keys.has("KeyS")));
    movement.addScaledVector(strafe,Number(keys.has("KeyD"))-Number(keys.has("KeyA")));
    movement.y=Number(keys.has("KeyE"))-Number(keys.has("KeyQ"));
    movement.normalize().multiplyScalar(dt*(keys.has("ShiftLeft")||keys.has("ShiftRight")?34:10));
    movement.y=Math.max(movement.y,1.55-camera.position.y);
    camera.position.add(movement);
    orbit.target.add(movement);
  }
  orbit.update();
  if (block) {
    const active = materials.get(selection.value);
    const showDetails = environment ? camera.position.y < 115 : camera.position.distanceToSquared(blockDetailCenter) < 145 ** 2;
    for (const mesh of fineMeshes) mesh.visible = showDetails && (!active || active.includes(mesh.material) || mesh.material === ground);
  }
  if (fanBlades) {
    fans.forEach(([x,y,z], index) => {
      for (let blade = 0; blade < 3; blade++) {
        const angle = time*.006 + blade*Math.PI*2/3;
        transform.position.set(x+Math.cos(angle)*.22,y,z+Math.sin(angle)*.22);
        transform.rotation.set(0,-angle,0);
        transform.scale.set(.39,.028,.11);
        transform.updateMatrix();
        fanBlades.setMatrixAt(index*3+blade,transform.matrix);
      }
    });
    fanBlades.instanceMatrix.needsUpdate = true;
  }
  cityClock??=time;
  const signalTime=living?(time-cityClock)/1000:time/1000;
  world?.update(camera,signalTime,lighting.value==="night");
  living?.update(dt,time/1000,camera,lighting.value==="night",signalTime);
  if(gpuQuery&&context.getQueryParameter(gpuQuery,context.QUERY_RESULT_AVAILABLE)){
    if(!context.getParameter(gpuTimer.GPU_DISJOINT_EXT)){
      const result=context.getQueryParameter(gpuQuery,context.QUERY_RESULT)/1e6;
      gpuSamples.push(result);
      benchmark?.gpu(result);
    }
    context.deleteQuery(gpuQuery);
    gpuQuery=null;
  }
  const measureGpu=gpuTimer&&!gpuQuery&&frames%16===0;
  if(measureGpu){gpuQuery=context.createQuery();context.beginQuery(gpuTimer.TIME_ELAPSED_EXT,gpuQuery);}
  const drawStart=performance.now();
  renderer.render(scene, camera);
  if(measureGpu)context.endQuery(gpuTimer.TIME_ELAPSED_EXT);
  const update=drawStart-tickStart,submit=performance.now()-drawStart;
  cpuUpdate+=update;
  cpuSubmit+=submit;
  benchmark?.frame(time,renderer.domElement.width,renderer.domElement.height,update,submit);
  windowFrames++;
  if(rawFrameTime>36)lateFrames++;
  start ??= time;
  frames++;
  const duration = time - start;
  if (duration < 1800) return;
  const { calls, triangles } = renderer.info.render;
  const { width, height } = renderer.domElement;
  const frameTime = duration / Math.max(1, frames - 1);
  const cpu = environment ? `\nCPU update ${(cpuUpdate/windowFrames).toFixed(2)} ms · submit ${(cpuSubmit/windowFrames).toFixed(2)} ms\nGPU ${gpuSamples.length ? (gpuSamples.reduce((a,b)=>a+b,0)/gpuSamples.length).toFixed(2)+" ms" : "timing unavailable"}` : "";
  stats.textContent = `${(1000 / frameTime).toFixed(1)} FPS · ${frameTime.toFixed(1)} ms/frame\n${triangles.toLocaleString()} triangles · ${calls} draws\n${width} × ${height}${cpu}`;
  if(living)document.querySelector("#population-count").textContent=living.counts();
  if(adaptive&&(!benchmark||benchmark.running)){
    const lateShare=lateFrames/windowFrames;
    slowWindows=frameTime>33||lateShare>.035?slowWindows+1:0;
    fastWindows=frameTime<21&&lateShare<.01?fastWindows+1:0;
    const scale=slowWindows>=2 ? Math.max(.65,adaptiveScale-.10)
      : fastWindows>=4 ? Math.min(1,adaptiveScale+.05) : adaptiveScale;
    if(scale!==adaptiveScale){adaptiveScale=scale;slowWindows=fastWindows=0;resize();}
  }
  start = time;
  frames = 1;
  cpuUpdate=cpuSubmit=windowFrames=lateFrames=0;
  gpuSamples=[];
});
