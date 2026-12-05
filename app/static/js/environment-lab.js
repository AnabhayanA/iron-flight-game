import * as THREE from "three";
import { asphaltMaterial, BLOCK_BUILDINGS } from "./architecture-lab-block.js";
import { addPhotographicStreetTrees, projectedSurface } from "./environment-lab-assets.js";

const intersections = [-153, -51, 51, 153];
const blocks = [-102, 0, 102];
const cylinder = new THREE.CylinderGeometry(.5,.5,1,8);
const disc = new THREE.CylinderGeometry(.5,.5,1,12);
const plane = new THREE.PlaneGeometry();
plane.rotateX(-Math.PI / 2);
const matrix = new THREE.Matrix4();
const colorValue = new THREE.Color();

export const ENVIRONMENT_LAYOUT = [
  ...BLOCK_BUILDINGS,
  ...blocks.filter(x => x !== 0).flatMap((offset, side) => BLOCK_BUILDINGS.map((building, i) => ({
    ...building, x: building.x + offset,
    height: [27, 69 + side*18, 61 + side*14, 21][i],
    floors: [6, 15 + side*4, 14 + side*3, 5][i],
    bays: [[5,4],[7,6],[7,6],[5,4]][i],
    color: (side ? [0x9d5647,0x698b89,0x988b76,0xbc947d] : [0x95513d,0x688695,0x9fa4a8,0xaf836e])[i],
    roofEquipment: ["tank","plant","ducts","ducts"][i]
  }))),
  ...blocks.filter(x => x !== 0).map((x, i) => ({
    ...BLOCK_BUILDINGS[0], x, width: 28, height: 33+i*5, floors: 8+i,
    color: i ? 0x986c58 : 0x936252, bays: [6,5]
  }))
];

function noise(seed) {
  const n = Math.sin(seed * 29.371 + 18.49) * 7182.59;
  return n - Math.floor(n);
}

function makeCanvas(width, height, paint, srgb = true) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext("2d"));
  const texture = new THREE.CanvasTexture(canvas);
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function radialTexture() {
  return makeCanvas(64,64,ctx => {
    const gradient=ctx.createRadialGradient(32,32,1,32,32,32);
    gradient.addColorStop(0,"rgba(255,255,255,.93)");
    gradient.addColorStop(.48,"rgba(255,255,255,.38)");
    gradient.addColorStop(1,"rgba(255,255,255,0)");
    ctx.fillStyle=gradient;
    ctx.fillRect(0,0,64,64);
  });
}

function canopyTexture() {
  return makeCanvas(256,256,ctx => {
    for (let i=0;i<2200;i++) {
      const a=noise(i+21)*Math.PI*2;
      const r=Math.sqrt(noise(i+2100))*(102+12*Math.sin(a*5)+8*Math.cos(a*7));
      const x=128+Math.cos(a)*r, y=133+Math.sin(a)*r*.88;
      const shade=noise(i+4400);
      ctx.fillStyle=`rgb(${37+shade*45},${58+shade*59},${24+shade*25})`;
      ctx.beginPath();
      ctx.ellipse(x,y,2.0+noise(i+783)*3.5,1.1+noise(i+39)*2.0,a,0,Math.PI*2);
      ctx.fill();
    }
  });
}

function sidewalkMaterial() {
  const material = new THREE.MeshStandardMaterial({roughness:.96});
  material.onBeforeCompile = shader => {
    shader.vertexShader = "varying vec2 slabPoint;\n" + shader.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\n slabPoint=(instanceMatrix*vec4(position,1.0)).xz;");
    shader.fragmentShader = "varying vec2 slabPoint;\n" + shader.fragmentShader.replace("#include <color_fragment>", `
      #include <color_fragment>
      vec2 p=slabPoint;
      vec2 local=fract(p/vec2(1.8,1.9));
      float seam=smoothstep(.001,.015,min(min(local.x,1.0-local.x),min(local.y,1.0-local.y)));
      float speckle=fract(sin(dot(floor(p*42.0),vec2(14.9,27.5)))*2974.1);
      float stain=sin(p.x*.29+sin(p.y*1.3))*sin(p.y*.64);
      diffuseColor.rgb *= (.65+.35*seam)*(.93+.10*speckle+.08*stain);
    `);
  };
  return material;
}

function makeSky(scene, daylight) {
  const bands = makeCanvas(512,128,ctx => {
    for (let i=0;i<120;i++) {
      const x=noise(i+1)*512, y=noise(i+934)*102;
      const w=16+noise(i+56)*46, h=5+noise(i+916)*17;
      for (const shift of [-512,0,512]) {
        ctx.save();
        ctx.translate(x+shift,y);
        ctx.scale(w,h);
        const g=ctx.createRadialGradient(0,0,0,0,0,1);
        g.addColorStop(0,`rgba(255,255,255,${.14+noise(i+15)*.28})`);
        g.addColorStop(1,"rgba(255,255,255,0)");
        ctx.fillStyle=g;
        ctx.fillRect(-1,-1,2,2);
        ctx.restore();
      }
    }
  });
  bands.wrapS=THREE.RepeatWrapping;
  const shader = new THREE.ShaderMaterial({
    side:THREE.BackSide, depthWrite:false, fog:false,
    uniforms:{ cloudMap:{value:bands}, daylight:{value:daylight}, clock:{value:0}, night:{value:0} },
    vertexShader:`varying vec3 skyDirection;
      void main(){skyDirection=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader:`varying vec3 skyDirection; uniform sampler2D cloudMap, daylight; uniform float clock, night;
      void main(){
        vec3 d=normalize(skyDirection);
        float h=clamp(d.y,0.0,1.0);
        vec3 day=mix(vec3(.57,.66,.72),vec3(.15,.33,.58),pow(h,.55));
        vec3 dark=mix(vec3(.046,.062,.105),vec3(.011,.021,.055),pow(h,.45));
        vec2 uv=vec2(atan(d.z,d.x)*.15915494+clock*.0018,h*1.65);
        float cloud=texture2D(cloudMap,uv).a*smoothstep(.025,.14,h)*(1.0-smoothstep(.52,.61,h));
        ${daylight ? `vec2 photoUV=vec2(atan(d.z,d.x)*.15915494+.5-clock*.0007,asin(clamp(d.y,-1.0,1.0))*.31831+.5);
          vec3 photo=texture2D(daylight,photoUV).rgb;
          day=mix(day,min(photo*.48,vec3(4.0)),smoothstep(-.04,.12,d.y)*.92);` : ""}
        vec3 color=mix(day+cloud*.24,dark+cloud*.033,night);
        gl_FragColor=vec4(color,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const dome=new THREE.Mesh(new THREE.SphereGeometry(1,24,12),shader);
  dome.frustumCulled=false;
  dome.renderOrder=-20;
  scene.add(dome);
  return (camera,time,night) => {
    dome.position.copy(camera.position);
    dome.scale.setScalar(camera.far*.79);
    shader.uniforms.clock.value=time;
    shader.uniforms.night.value=night?1:0;
  };
}

function trees(scene, locations) {
  const trunkGeo = new THREE.CylinderGeometry(.31,.5,1,8);
  const bark = new THREE.MeshStandardMaterial({color:0x55483a,roughness:1});
  const limbPairs = [[.1,2.05,0,-.62,3.77,.4],[0,2.45,0,.71,4.05,-.19],[0,2.45,0,.27,3.81,.62],[-.15,3,0,-.75,4.49,-.23]];
  const branches = new THREE.InstancedMesh(trunkGeo,bark,locations.length*(limbPairs.length+1));
  const atlas=canopyTexture();
  const leaf=new THREE.MeshStandardMaterial({map:atlas,alphaTest:.48,side:THREE.DoubleSide,roughness:.95});
  const clock={value:0};
  leaf.onBeforeCompile=shader => {
    shader.uniforms.windClock=clock;
    shader.vertexShader="uniform float windClock;\n"+shader.vertexShader.replace("#include <begin_vertex>",`
      #include <begin_vertex>
      float gust=sin(windClock*1.6+instanceMatrix[3].x*.18)+sin(windClock*.73+instanceMatrix[3].z*.31)*.46;
      transformed.x+=gust*.048*(uv.y+.3);
      transformed.z+=sin(windClock*1.12+instanceMatrix[3].z)*.047*uv.y;
    `);
  };
  const foliage=new THREE.InstancedMesh(new THREE.PlaneGeometry(),leaf,locations.length*7);
  const axis=new THREE.Vector3(0,1,0), start=new THREE.Vector3(), end=new THREE.Vector3();
  const heading=new THREE.Vector3(), midpoint=new THREE.Vector3(), scale=new THREE.Vector3(), q=new THREE.Quaternion();
  const card=new THREE.Object3D();
  locations.forEach(([x,z],index)=>{
    const s=.86+noise(index+120)*.39;
    [[0,.13,0,0,4.37,0],...limbPairs].forEach(([ax,ay,az,bx,by,bz], limb)=>{
      start.set(x+ax*s,ay*s,z+az*s); end.set(x+bx*s,by*s,z+bz*s);
      heading.subVectors(end,start);
      midpoint.copy(start).lerp(end,.5);
      q.setFromUnitVectors(axis,heading.clone().normalize());
      scale.set(limb?.11*s:.34*s,heading.length(),limb?.11*s:.34*s);
      branches.setMatrixAt(index*5+limb,matrix.compose(midpoint,q,scale));
    });
    for(let cluster=0;cluster<7;cluster++){
      const angle=cluster*2.39996+index*.5;
      const radius=cluster<3?.42:.90;
      card.position.set(x+Math.cos(angle)*radius*s,(4.0+(cluster%4)*.36)*s,z+Math.sin(angle)*radius*s);
      card.rotation.set((cluster%3-1)*.48,angle,Math.sin(angle)*.28);
      card.scale.set((3.4+noise(cluster+index*7)*.65)*s,3.2*s,1);
      card.updateMatrix();
      foliage.setMatrixAt(index*7+cluster,card.matrix);
      foliage.setColorAt(index*7+cluster,colorValue.setHSL(.24+noise(cluster+index)*.06,.23,.65+noise(index)*.19));
    }
  });
  branches.receiveShadow=foliage.receiveShadow=true;
  scene.add(branches,foliage);
  return time=>{clock.value=time;};
}

function pedestrianTexture(walking) {
  return makeCanvas(32,32,ctx => {
    ctx.fillStyle=walking?"#e9f1dc":"#f28c52";
    ctx.strokeStyle=ctx.fillStyle;
    ctx.lineWidth=3;
    ctx.lineCap="round";
    if (walking) {
      ctx.beginPath();ctx.arc(17,6,2.7,0,Math.PI*2);ctx.fill();
      ctx.beginPath();
      for (const [ax,ay,bx,by] of [[16,10,14,19],[14,19,8,28],[14,19,21,28],[16,11,11,16],[16,11,22,16]]) {
        ctx.moveTo(ax,ay);ctx.lineTo(bx,by);
      }
      ctx.stroke();
    } else {
      ctx.fillRect(10,13,13,13);
      for(let i=0;i<4;i++)ctx.fillRect(10+i*3,5+Math.abs(i-1)*2,2,12);
      ctx.fillRect(7,13,4,8);
    }
  });
}

export function environmentSignal(time) {
  const phase=time%30;
  const part=phase%15;
  return { axis:phase<15?0:1, part, amber:part>=11&&part<13, clearance:part>=13, flashing:part>=8&&part<13 };
}

function signals(scene, heads) {
  const bulbs=new THREE.InstancedMesh(new THREE.PlaneGeometry(.145,.145),
    new THREE.MeshBasicMaterial({side:THREE.DoubleSide}),heads.length*3);
  const walks=[true,false].map(walking=>new THREE.InstancedMesh(new THREE.PlaneGeometry(.27,.27),
    new THREE.MeshBasicMaterial({ map:pedestrianTexture(walking),alphaTest:.18,side:THREE.DoubleSide }),heads.length));
  const object=new THREE.Object3D();
  heads.forEach(({x,z,yaw},i)=>{
    object.rotation.y=yaw;
    for(let lamp=0;lamp<3;lamp++){
      object.position.set(x+Math.sin(yaw)*.14,4.68-lamp*.20,z+Math.cos(yaw)*.14);
      object.updateMatrix();
      bulbs.setMatrixAt(i*3+lamp,object.matrix);
    }
  });
  walks.forEach(mesh=>{mesh.frustumCulled=false;});
  scene.add(bulbs,...walks);
  let previous="";
  return time=>{
    const {axis,amber,clearance,flashing}=environmentSignal(time);
    const blink=flashing&&Math.floor(time*2)%2===0;
    const state=`${axis}/${amber}/${clearance}/${flashing}/${blink}`;
    if(previous===state)return;
    previous=state;
    const counts=[0,0];
    heads.forEach(({x,z,yaw,direction},i)=>{
      const open=direction===axis&&!clearance;
      const active=open?(amber?1:2):0;
      for(let lamp=0;lamp<3;lamp++) bulbs.setColorAt(i*3+lamp,colorValue.setHex(
        active===lamp?[0xff4234,0xffbf38,0x6af36a][lamp]:[0x561611,0x493821,0x203a24][lamp]));
      if(open&&blink)return;
      const icon=open&&!flashing?0:1;
      object.rotation.y=yaw;
      object.position.set(x+Math.sin(yaw)*.16,2.67,z+Math.cos(yaw)*.16);
      object.updateMatrix();
      walks[icon].setMatrixAt(counts[icon]++,object.matrix);
    });
    bulbs.instanceColor.needsUpdate=true;
    walks.forEach((mesh,i)=>{mesh.count=counts[i];mesh.instanceMatrix.needsUpdate=true;});
  };
}

export function addEnvironment({ scene, part, metal, ground, roof, renderer, assets, solid = () => {}, infill }) {
  const asphalt=assets ? projectedSurface(assets.asphalt,true,4.8,0) : asphaltMaterial();
  const sidewalk=assets ? projectedSurface(assets.concrete,true,2.7,.23) : sidewalkMaterial();
  const paint=new THREE.MeshStandardMaterial({roughness:.91});
  const shade=radialTexture();
  const contact=new THREE.MeshBasicMaterial({map:shade,transparent:true,depthWrite:false,opacity:.66,color:0x242322});
  const warm=new THREE.MeshBasicMaterial({map:shade,transparent:true,depthWrite:false,opacity:.55,color:0xec9b4d,
    blending:THREE.AdditiveBlending});
  const lamp=new THREE.MeshStandardMaterial({color:0xc6bda8,emissive:0xffa453,emissiveIntensity:0});
  const heads=[], treesAt=[];
  const curb=0x9f988d, iron=0x3e4540, pole=0x555950;
  const backdropPart = (material,tint,x,y,z,w,h,d,...options) => {
    if (!infill?.add(x,z,w,h,d,y-h/2)) part(material,tint,x,y,z,w,h,d,...options);
    if (h >= 4) solid(x,z,w,d,y-h/2,h);
  };
  // Road top is y=0; continuous east–west avenue, four cross streets and separated sidewalk runs.
  const roadColor=assets?0x777a7e:0x494b4c;
  part(asphalt,roadColor,0,-.045,18.3,assets?460:365,.09,11.3);
  for(const x of intersections)part(asphalt,roadColor,x,-.047,16,12.6,.09,assets?197:133);
  for(const cx of blocks){
    for(const [z,edge] of [[10.55,12.63],[27.00,24.25]]){
      solid(cx,z,89.3,5.5,0,.153);
      part(sidewalk,0xa6a298,cx,.033,z,89.3,.24,5.5);
      part(ground,curb,cx,.048,edge,89.3,.23,.24);
      part(contact,0xffffff,cx,.157,z<20?9.2:28.05,88,1,2.6,0,plane);
      for(const dx of [-34,-13,10,32]){
        const x=cx+dx;
        const rootZ=z<20?11.43:25.58;
        treesAt.push([x,rootZ]);
        part(ground,0x494034,x,.165,rootZ,1.42,.045,1.42);
        part(contact,0xffffff,x,.191,rootZ,4.1,1,2.8,0,plane);
        for(const side of [-1,1]) {
          part(metal,iron,x+side*.70,.21,rootZ,.045,.08,1.44,0,undefined,true);
        }
      }
      for(const dx of [-26,18]){
        const x=cx+dx, tz=z<20?11.75:24.96, sign=z<20?1:-1;
        part(metal,pole,x,3.21,tz,.15,6.3,.15,0,cylinder);
        part(metal,pole,x,6.23,tz+sign*.82,.11,.11,1.67);
        part(metal,iron,x,6.16,tz+sign*1.63,.40,.15,.61);
        part(lamp,0xffffff,x,6.07,tz+sign*1.68,.31,.05,.43);
        part(warm,0xffffff,x,.018,tz+sign*2.12,8.2,1,7.4,0,plane);
      }
      const furnitureZ=z<20?9.9:26.95;
      const bench=cx+(z<20?4:-7);
      for(const [y,d] of [[.62,.22],[.94,.10],[1.07,.10]]) {
        part(roof,0x856b4d,bench,y,furnitureZ-.14,1.85,.10,d);
      }
      for(const dx of [-.65,.65])part(metal,iron,bench+dx,.41,furnitureZ,.10,.54,.44);
      part(metal,0x4e564d,bench+2.6,.57,furnitureZ,.55,.87,.55,0,disc);
      part(metal,iron,bench+2.6,1.02,furnitureZ,.58,.10,.58,0,disc);
      part(ground,0x6c6a61,cx+35,.79,furnitureZ,1.10,1.25,.72);
      part(metal,0x3b4440,cx+35,1.10,furnitureZ+.369,.79,.23,.031);
      part(ground,0x8c8275,cx-21,.48,furnitureZ,1.85,.64,.79);
      part(roof,0x52493c,cx-21,.81,furnitureZ,1.68,.049,.60);
      for(const dx of [-.58,0,.58])part(ground,0x596342,cx-21+dx,1.00,furnitureZ,.42,.36,.46,0,disc);
      for(const dx of [-40,40])part(metal,0x50534d,cx+dx,.58,edge+(z<20?-.4:.4),.17,.91,.17,0,cylinder);
      for(const dx of [-29,28]){
        const x=cx+dx;
        part(metal,0x303431,x,.011,edge+(z<20?.37:-.39),.81,.02,.40);
        for(let slot=-3;slot<=3;slot++)part(metal,0x5e5c52,x+slot*.10,.022,edge+(z<20?.37:-.39),.027,.02,.37,0,undefined,true);
      }
    }
    for(let dx=-39;dx<=39;dx+=8){
      part(paint,0xb7a468,cx+dx,.012,18.22,3.75,.018,.084);
      part(paint,0xa6965e,cx+dx,.012,18.38,3.75,.018,.072);
    }
    for(const dx of [-21,20])part(metal,0x4d4c46,cx+dx,.017,20.9,.60,.034,.60,0,disc);
  }
  const streetNames=["7 AV","6 AV","5 AV","MADISON AV"];
  const signMap=makeCanvas(256,256,ctx=>{
    ctx.font="600 29px system-ui";ctx.textAlign="center";ctx.textBaseline="middle";
    streetNames.forEach((name,i)=>{
      ctx.fillStyle="#285144";ctx.fillRect(0,i*64,256,64);
      ctx.strokeStyle="#bcc6ac";ctx.strokeRect(3,i*64+3,250,58);
      ctx.fillStyle="#f2f2e5";ctx.fillText(name,128,i*64+32);
    });
  });
  const signPositions=[],signUV=[],signIndices=[];
  for(const [index,x] of intersections.entries()){
    for(const turn of [-1,1]){
      const at=x+turn*8.15;
      part(sidewalk,0x9e998f,at,.031,10.55,3.6,.21,4.1);
      part(sidewalk,0x9e998f,at,.031,26.85,3.6,.21,4.1);
      part(paint,0xb9b8a8,x+turn*10.3,.013,18.23,.23,.021,10.5);
      for(let i=0;i<8;i++)part(paint,0xc0bcb0,x+turn*7.7,.014,13.68+i*1.28,2.30,.018,.54);
      const z=turn<0?11.01:26.33;
      for(let i=0;i<8;i++)part(paint,0xbdb9ad,x-4.9+i*1.40,.014,turn<0?10.45:26.05,.56,.018,2.15);
      part(ground,0x977c63,at,.15,z,.96,.16,.68);
      const yaw=turn<0?Math.PI/2:-Math.PI/2;
      for(const [direction,angle] of [[0,yaw],[1,turn<0?0:Math.PI]]){
        const hx=at+(direction?.41:0), hz=z+(direction?0:.37);
        heads.push({x:hx,z:hz,yaw:angle,direction});
        part(metal,0x4e4834,hx,4.48,hz,.27,.72,.25,angle);
        part(metal,iron,hx,2.67,hz,.39,.39,.28,angle);
      }
      part(metal,pole,at,2.69,z,.16,5.25,.16,0,cylinder);
      if(turn<0){
        const i=signPositions.length/3;
        for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){
          signPositions.push(at+(u-.5)*1.57,5.57+(v-.5)*.37,z+.04);
          signUV.push(u,1-(index+1-v)/4);
        }
        signIndices.push(i,i+1,i+2,i,i+2,i+3);
      }
    }
  }
  const signGeo=new THREE.BufferGeometry();
  signGeo.setAttribute("position",new THREE.Float32BufferAttribute(signPositions,3));
  signGeo.setAttribute("uv",new THREE.Float32BufferAttribute(signUV,2));
  signGeo.setIndex(signIndices);
  scene.add(new THREE.Mesh(signGeo,new THREE.MeshBasicMaterial({map:signMap,side:THREE.DoubleSide})));

  const backdrop=new THREE.MeshStandardMaterial({roughness:.97});
  backdrop.onBeforeCompile=shader=>{
    shader.vertexShader="varying vec3 skylinePoint; varying float skyWall;\n"+shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\n skylinePoint=(instanceMatrix*vec4(position,1.0)).xyz; skyWall=1.0-abs(normal.y);");
    shader.fragmentShader="varying vec3 skylinePoint; varying float skyWall;\n"+shader.fragmentShader.replace("#include <color_fragment>",`
      #include <color_fragment>
      vec2 grid=fract(vec2((skylinePoint.x+skylinePoint.z)*.51,skylinePoint.y*.32));
      float aperture=smoothstep(.16,.23,grid.x)*(1.0-smoothstep(.72,.80,grid.x))
        *smoothstep(.20,.28,grid.y)*(1.0-smoothstep(.73,.81,grid.y));
      diffuseColor.rgb*=mix(.70,1.0-aperture*.37,skyWall);
    `);
  };
  for(let row=0;row<4;row++)for(let cell=0;cell<17;cell++){
    const x=(cell-8)*31+(row%2)*11;
    const z=row<2?-62-row*53:108+(row-2)*62;
    const height=17+noise(row*51+cell)*((row===1||row===3)?85:37);
    const tint=colorValue.setHSL(.56+(noise(cell+130)-.5)*.08,.09+row*.023,.38+noise(row*19+cell+621)*.15).getHex();
    backdropPart(backdrop,tint,x,height/2,z,19+noise(cell+50)*10,height,19+noise(row+cell*6)*8);
    if(height>71)backdropPart(backdrop,tint,x,height+5,z,14,10,13);
  }
  for(const [x,z,h,w] of [[-105,-190,138,26],[23,-204,191,29],[146,-188,154,24],[-35,220,162,26],[121,229,129,27]]){
    backdropPart(backdrop,0x697483,x,h*.44,z,w,h*.88,w*.82);
    backdropPart(backdrop,0x75808f,x,h*.91,z,w*.73,h*.14,w*.57);
    backdropPart(backdrop,0x7b8591,x,h*.995,z,w*.46,h*.057,w*.41);
    backdropPart(backdrop,0x939ba5,x,h*1.075,z,.51,h*.12,.51,0,cylinder);
  }
  for(const [x,z,h] of [[-213,18,42],[-234,47,61],[218,20,39],[246,36,76]]) {
    backdropPart(backdrop,0x70716b,x,h/2,z,22,h,25);
    backdropPart(backdrop,0x6d706e,x,h+2,z,16,4,18);
  }
  if(assets){
    // Street-facing infill closes both ends of cross streets. The outer ring stays silhouettes.
    for(const z of [-31,76])for(let i=0;i<12;i++){
      const x=(i-5.5)*31.5;
      if(intersections.some(street=>Math.abs(x-street)<12))continue;
      const h=21+noise(i+(z<0?128:256))*35;
      const tint=[0x818078,0x6d7577,0x928a7b,0x81858c][i%4];
      backdropPart(backdrop,tint,x,h/2,z,25,h,22);
      backdropPart(backdrop,tint,x,h+2,z,17,4,15);
    }
    for(let i=0;i<27;i++){
      const x=(i-13)*29,z=i%2?293:-285;
      const h=27+noise(i+921)*55;
      backdropPart(backdrop,0x6e7784,x,h/2,z,18+noise(i)*10,h,21);
    }
  }
  const sky=makeSky(scene,assets?.daylight);
  const animateTrees=assets?addPhotographicStreetTrees(scene,renderer,assets.tree,treesAt):trees(scene,treesAt);
  const animateSignals=signals(scene,heads);
  return {
    setNight(night){
      warm.visible=night;
      warm.opacity=night?.58:0;
      lamp.emissiveIntensity=night?2.2:0;
      scene.fog=new THREE.FogExp2(night?0x272f45:assets?0xb3c5d4:0x9ca9b5,night?.00285:assets?.0013:.00175);
    },
    update(camera,time,night){
      sky(camera,time,night);
      animateTrees(time,camera);
      animateSignals(time);
    },
    noShadowMaterials:new Set([contact,warm,paint,backdrop,asphalt,sidewalk,lamp])
  };
}
