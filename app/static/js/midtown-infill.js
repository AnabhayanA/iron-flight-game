import * as THREE from "three";
import { projectedSurface } from "./environment-lab-assets.js";

export const INFILL_STYLES = [
  {tint:0x809396, glass:0x4a6774, frame:0x39484e, floor:3.75, bay:2.1, pane:.85, roof:"plant"},
  {tint:0x9b6651, glass:0x4c5760, frame:0xaa856d, floor:3.13, bay:2.65, pane:.56, roof:"tank"},
  {tint:0xbbb19e, glass:0x4e606a, frame:0xa59a83, floor:3.45, bay:2.76, pane:.55, roof:"access"},
  {tint:0xa88972, glass:0x575f68, frame:0x766452, floor:3.05, bay:2.18, pane:.62, roof:"plant"},
  {tint:0x8d9694, glass:0x49626e, frame:0x626768, floor:3.65, bay:2.55, pane:.74, roof:"access"}
];

export function intersectsDistrict(x,z,w,d,boundary=229) {
  return Math.abs(x)-w/2 < boundary && Math.abs(z)-d/2 < boundary;
}

export function infillStyleIndex(x,z) {
  return Math.abs(Math.round(x*.17)+Math.round(z*.21))%INFILL_STYLES.length;
}

function facade(maps, style, index) {
  const material = projectedSurface(maps,false,index===1 ? 2.25 : 3.1,.20);
  const project = material.onBeforeCompile;
  material.customProgramCacheKey = () => "midtown-infill-"+index;
  material.onBeforeCompile = shader => {
    project(shader);
    shader.uniforms.facadeGlass = {value:new THREE.Color(style.glass)};
    shader.uniforms.facadeFrame = {value:new THREE.Color(style.frame)};
    shader.uniforms.facadeRhythm = {value:new THREE.Vector3(style.floor,style.bay,style.pane)};
    shader.vertexShader = "varying vec4 buildingFace;\n"+shader.vertexShader.replace("#include <begin_vertex>",`
      #include <begin_vertex>
      vec3 size = vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
      float front = abs(normal.z);
      buildingFace = vec4((mix(position.z,position.x,front)+.5)*mix(size.z,size.x,front),
        (position.y+.5)*size.y,size.y,abs(normal.y));
    `);
    shader.fragmentShader = `
      varying vec4 buildingFace;
      uniform vec3 facadeGlass, facadeFrame, facadeRhythm;
    `+shader.fragmentShader.replace("#include <metalnessmap_fragment>",`
      vec2 facadeGrid = buildingFace.xy / facadeRhythm.yx;
      vec2 cell = fract(facadeGrid);
      float aa = clamp(max(fwidth(cell.x),fwidth(cell.y)),.012,.20);
      float width = facadeRhythm.z*.5;
      float aperture = (1.0-smoothstep(width-aa,width+aa,abs(cell.x-.5)))
        * (1.0-smoothstep(.33-aa,.33+aa,abs(cell.y-.51)));
      float mullion = 1.0-smoothstep(.018,.038,abs(cell.x-.5));
      float inside = (1.0-smoothstep(width-.055-aa,width-.055+aa,abs(cell.x-.5)))
        * (1.0-smoothstep(.28-aa,.28+aa,abs(cell.y-.51)))*(1.0-mullion*.83);
      float wall = 1.0-buildingFace.w;
      float cap = step(buildingFace.z-.47,buildingFace.y);
      float glass = inside * wall * (1.0-cap);
      float windowTint = fract(sin(dot(floor(facadeGrid),vec2(5.23,27.15)))*3719.97);
      vec3 reflected = facadeGlass * mix(.55,1.24,windowTint) * mix(.72,1.32,cell.y);
      diffuseColor.rgb = mix(diffuseColor.rgb,facadeFrame,aperture*wall*.88);
      diffuseColor.rgb = mix(diffuseColor.rgb,reflected,glass);
      diffuseColor.rgb *= mix(1.0,.69,cap*wall);
      roughnessFactor = mix(roughnessFactor,.22,glass);
      #include <metalnessmap_fragment>
      metalnessFactor = mix(metalnessFactor,.36,glass);
    `);
  };
  return material;
}

export function createMidtownInfill({assets,part,metal,roof,glass,retailGlass,solid,cylinder}) {
  const materials = INFILL_STYLES.map((style,index)=>facade(index===1 ? assets.brick : assets.stone,style,index));
  const buildings = [];
  function add(x,z,w,h,d,base) {
    if (h < 4 || Math.min(w,d) < 8 || !intersectsDistrict(x,z,w,d)) return false;
    const kind = infillStyleIndex(x,z);
    buildings.push({x,z,w,h,d,base,kind});
    part(materials[kind],INFILL_STYLES[kind].tint,x,base+h/2,z,w,h,d);
    return true;
  }

  function finish() {
    for (const {x,z,w,h,d,base,kind} of buildings) {
      const style = INFILL_STYLES[kind];
      const top = base+h;
      if (!base && h > 12) {
        const direction = z < 18 ? 1 : -1;
        const front = z+direction*(d/2+.11);
        const shops = kind === 3 || kind === 4;
        for (const side of [-1,0,1]) {
          const position = x+side*w*.26;
          const span = side ? w*.20 : 2.55;
          part(metal,style.frame,position,1.77,front,span+.22,3.47,.22,0,undefined,true);
          part(side && shops ? retailGlass : glass,style.glass,position,1.72,front+direction*.13,span,3.23,.06,0,undefined,true);
          part(metal,0x7d7463,position,1.71,front+direction*.18,.064,3.25,.08,0,undefined,true);
          if (!side || shops) part(metal,style.frame,position,3.58,front+direction*.53,span+.48,.17,1.01,0,undefined,true);
        }
      }
      if (buildings.some(other=>other.x===x && other.z===z && Math.abs(other.base-top)<.08)) continue;
      for (const side of [-1,1]) {
        part(metal,style.frame,x,top+.24,z+side*(d/2-.10),w,.48,.2,0,undefined,true);
        part(metal,style.frame,x+side*(w/2-.10),top+.24,z,.2,.48,d,0,undefined,true);
      }
      if (w < 12 || d < 12) continue;
      const px=x+w*.20,pz=z-d*.17;
      if (style.roof === "tank") {
        part(metal,0x3c3937,px,top+.59,pz,.32,1.18,.32,0,cylinder,true);
        part(roof,0x7f664f,px,top+1.99,pz,2.6,1.72,2.6,0,cylinder,true);
        part(metal,0x49474b,px,top+2.9,pz,2.78,.12,2.78,0,cylinder,true);
        solid(px,pz,2.5,2.5,top+1.13,1.85);
      } else {
        const width = style.roof === "plant" ? 4.15 : 2.75;
        const height = style.roof === "plant" ? 1.25 : 2.3;
        part(metal,0x717677,px,top+height/2,pz,width,height,2.5,0,undefined,true);
        part(roof,0x555758,px,top+height+.06,pz,width+.2,.13,2.7,0,undefined,true);
        if (style.roof === "plant") {
          for (const dx of [-1,1]) part(metal,0x363c3f,px+dx,top+height+.14,pz,.94,.05,.94,0,cylinder,true);
        }
        solid(px,pz,width,2.5,top,height+.12);
      }
    }
  }
  return {add,finish};
}
