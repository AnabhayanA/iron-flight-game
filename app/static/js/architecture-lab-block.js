import * as THREE from "three";

export const BLOCK_BUILDINGS = [
  { id: "002", style: "loft", x: -27, z: 0, width: 23, depth: 19, height: 25, floors: 6,
    bays: [5, 4], color: 0xa35540, roofEquipment: "tank" },
  { id: "003", style: "curtainWall", x: -20, z: 42, width: 34, depth: 29, height: 105, floors: 25,
    bays: [11, 9], color: 0x62858c, roofEquipment: "plant" },
  { id: "004", style: "deco", x: 25, z: 42, width: 34, depth: 28, height: 121, floors: 27,
    bays: [9, 7], color: 0xaf9a78, roofEquipment: "spire" },
  { id: "005", style: "mercantile", x: 29, z: 0, width: 26, depth: 19, height: 20, floors: 5,
    bays: [5, 4], color: 0xba8969, roofEquipment: "ducts" }
];

const drum = new THREE.CylinderGeometry(.5, .5, 1, 12);
const crownTier = new THREE.CylinderGeometry(.36, .5, 1, 8);
const tankCap = new THREE.ConeGeometry(.5, 1, 12);

function brickMaterial() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ad9a87";
  ctx.fillRect(0, 0, 128, 128);
  for (let row = 0; row < 8; row++) for (let column = -1; column < 4; column++) {
    const gray = 211 + ((row * 17 + column * 11 + 23) % 23);
    ctx.fillStyle = `rgb(${gray},${gray-6},${gray-13})`;
    ctx.fillRect(column * 32 + (row % 2) * 16 + 1, row * 16 + 1, 30, 14);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const brick = new THREE.MeshStandardMaterial({ map, roughness: .89 });
  brick.onBeforeCompile = shader => {
    shader.vertexShader = "varying vec2 brickUV;\n" + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      vec3 p = (instanceMatrix * vec4(position, 1.0)).xyz;
      brickUV = vec2(p.x-p.z,p.y)*vec2(.92,1.39);
    `);
    shader.fragmentShader = "varying vec2 brickUV;\n" + shader.fragmentShader.replace(
      "#include <map_fragment>", "diffuseColor *= texture2D(map,brickUV);"
    );
  };
  return brick;
}

export function asphaltMaterial() {
  const asphalt = new THREE.MeshStandardMaterial({ roughness: .96 });
  asphalt.onBeforeCompile = shader => {
    shader.vertexShader = "varying vec2 streetPoint;\n" + shader.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\n streetPoint=(instanceMatrix*vec4(position,1.0)).xz;");
    shader.fragmentShader = "varying vec2 streetPoint;\n" + shader.fragmentShader.replace("#include <color_fragment>", `
      #include <color_fragment>
      vec2 p = streetPoint;
      float g = fract(sin(dot(floor(p*39.0),vec2(41.7,17.7)))*2784.3);
      float repairs = sin(p.x*.28+sin(p.y*.51))*sin(p.y*.62);
      vec2 tracks = (p.yy-vec2(15.8,20.8))*1.9;
      vec2 wear = exp(-tracks*tracks);
      float laneWear = wear.x+wear.y;
      diffuseColor.rgb *= .86 + .21*g + .07*repairs + .045*laneWear;
    `);
  };
  return asphalt;
}

export function addBlockArchitecture({ part, stone, metal, roof, glass, retailGlass, litGlass, ground, signs,
  layouts = BLOCK_BUILDINGS, streets = true, addFan = () => {}, brickSurface, detailedRoofs = false, solid = () => {} }) {
  const brick = brickSurface ?? brickMaterial();
  const trim = 0xbfa488;
  const iron = 0x363635;
  const slate = 0x44474a;
  const paint = new THREE.MeshStandardMaterial({ roughness: .94 });
  const put = (mat, color, ...args) => part(mat, color, ...args);
  const details = (mat, color, x, y, z, w, h, d, yaw = 0, geometry) =>
    part(mat, color, x, y, z, w, h, d, yaw, geometry, true);

  for (const spec of layouts) {
    const { x, z, width, depth, height, floors, bays, color, style, roofEquipment } = spec;
    const loft = style === "loft";
    const retail = style === "mercantile";
    const modern = style === "curtainWall";
    const deco = style === "deco";
    const faceSide = z > 20 ? Math.PI : 0;
    const baseY = modern ? 6.5 : deco ? 5.9 : 4.4;
    const tiers = deco
      ? [[0, .35, 1, 1, ...bays], [.35, .76, .77, .75, bays[0]-2, bays[1]-2],
        [.76, .93, .56, .61, bays[0]-4, bays[1]-4]]
      : [[0, 1, 1, 1, ...bays]];

    for (const [from, to, scaleX, scaleZ, nx, nz] of tiers) {
      const w = width * scaleX, d = depth * scaleZ;
      const bottom = Math.round(from*floors)*height/floors;
      const topFloor = Math.round(to*floors);
      const firstFloor = Math.round(from*floors);
      const top = topFloor*height/floors;
      const floorCount = topFloor-firstFloor;
      const podium = bottom === 0 ? baseY : bottom;
      const pitchY = (top-podium) / Math.max(1, floorCount - (bottom === 0 ? 1 : 0));
      const shell = loft || retail ? brick : stone;
      solid(x,z,w,d,bottom,top+.02-bottom);
      put(roof, slate, x, top-.12, z, w+.14, .28, d+.14);
      for (const [yaw, length, depthToFace, count] of [
        [0,w,d/2,nx], [Math.PI/2,d,w/2,nz], [Math.PI,w,d/2,nx], [-Math.PI/2,d,w/2,nz]
      ]) {
        const sin = Math.sin(yaw), cos = Math.cos(yaw);
        const frontage = yaw === faceSide;
        const piece = (mat, tint, along, y, offset, a, b, c, detail = false) =>
          (detail ? details : put)(mat,tint,x+along*cos+(depthToFace+offset)*sin,y,z-along*sin+(depthToFace+offset)*cos,a,b,c,yaw);
        const bay = length / count;
        piece(modern ? metal : shell, modern ? 0x2b3839 : color, 0,(bottom+top)/2,-.78,length,top-bottom,.22);
        if (bottom === 0) {
          const shop = frontage && (retail || loft);
          const shopNames = ["BAKER & BEAN","WEST 40 BOOKS","TRATTORIA","CORNER PROVISIONS","ATELIER"];
          for (let i = 0; i < count; i++) {
            const mid = (i+.5-count/2)*bay;
            const frame = shop ? [0x434e42,0x51413a,0x343e46,0x655749,0x48504a][i%5] : iron;
            const bayGlass = shop ? retailGlass : modern ? glass : litGlass;
            piece(bayGlass, shop ? 0x888578 : modern ? 0x6c9194 : 0x5c6361,mid,baseY*.45,-.34,bay*.83,baseY*.77,.08);
            piece(modern ? metal : stone, modern ? iron : trim,mid-bay/2,.5*baseY,-.05,bay*.17,baseY,.54);
            piece(metal,frame,mid,baseY*.43,-.18,.09,baseY*.71,.14,true);
            piece(metal,frame,mid,baseY*.78,-.13,bay*.85,.12,.13,true);
            if (shop) {
              piece(metal,frame,mid,3.67,.04,bay*.91,.44,.23);
              piece(metal,0x9b754c,mid+.19,1.08,-.12,.045,.25,.12,true);
              if (retail) {
                const awning = [0x714a3c,0x48584e,0x344e58,0x8c6b46,0x684b44][i];
                // Layered sections approximate a pitched canopy and its hanging valance.
                for (let step=0; step<4; step++) piece(paint,awning,mid,3.39-step*.10,.25+step*.25,bay*.92,.14,.28,true);
                piece(paint,awning,mid,2.99,1.03,bay*.92,.22,.07,true);
                for (let stripe=-2; stripe<=2; stripe++) piece(paint,0xc5ac82,mid+stripe*bay*.16,2.99,1.075,.09,.22,.025,true);
                signs.push({ x: x+mid, y: 3.67, z: z+depthToFace+.16, width: bay*.79, label: shopNames[i] });
              }
            }
          }
          piece(modern ? metal : stone, modern ? 0x565c5b : trim,0,baseY-.14,.08,length+.10,.44,.60);
        }
        for (let i=0; i<count; i++) {
          const mid = (i+.5-count/2)*bay;
          const paneWidth = bay * (modern ? .92 : deco ? .53 : retail ? .57 : .65);
          piece(modern || deco ? metal : shell, modern ? 0x414a4c : deco ? 0x9a896c : color,
            mid-bay/2,(top+podium)/2,0,bay-paneWidth,top-podium,modern ? .28 : .45);
          if (deco) piece(stone,trim,mid-bay/2,(top+podium)/2,.21,.23,top-podium,.27,true);
          for (let row=0; row<Math.round((top-podium)/pitchY); row++) {
            const y=podium+(row+.5)*pitchY;
            const paneHeight=pitchY*(modern ? .80 : loft ? .70 : .61);
            const pane = (row*7+i*3)%13 < 3 ? litGlass : glass;
            const tint = modern ? [color,0x6e8e96,0x4d707d,0x76949b][(i+row*3)%4] : [0x596970,0x637370,0x646050][(i+row)%3];
            piece(pane,tint,mid,y,-.34,paneWidth,paneHeight,.085);
            if (!modern) {
              piece(stone,trim,mid,y-paneHeight/2-.02,.08,paneWidth+.19,.12,.52,true);
              piece(stone,loft ? 0xc09a78 : trim,mid,y+paneHeight/2,.02,paneWidth+.20,.19,.35,true);
              piece(metal,iron,mid,y,-.26,.065,paneHeight,.09,true);
            }
          }
        }
        for (let row=0; row<Math.round((top-podium)/pitchY); row++) {
          const y=podium+row*pitchY;
          piece(modern ? metal : shell,modern ? 0x515c61 : color,0,y,-.09,length,pitchY*(modern ? .19 : .28),.35);
        }
        piece(modern ? metal : stone,modern ? 0x677277 : trim,0,top+.27,.03,length+.29,modern ? .40 : .60,.46);
        if (loft && frontage) {
          const landingWidth = bay*2.6;
          for (let floor=1; floor<floorCount; floor++) {
            const y=podium+(floor-1)*pitchY+.04;
            piece(metal,iron,0,y,.78,landingWidth,.09,1.37);
            for (const railY of [.23,.92]) piece(metal,iron,0,y+railY,1.41,landingWidth,.052,.08);
            for (let post=-5;post<=5;post++) piece(metal,iron,post*landingWidth/11,y+.49,1.41,.047,.89,.052,true);
            if (floor<floorCount-1) {
              const run = 11*landingWidth/13;
              const rise = 11*pitchY/12;
              const slope = (floor%2 ? 1 : -1)*Math.atan2(rise,run);
              for (const offset of [.87,1.38]) {
                part(metal,iron,x,y+pitchY/2,z+depthToFace+offset,
                  Math.hypot(run,rise),.09,.07,0,undefined,true,slope);
              }
              for (let step=0;step<12;step++) piece(metal,iron,(floor%2 ? 1 : -1)*(step-5.5)*landingWidth/13,
                y+(step+.5)*pitchY/12,1.13,.32,.07,.49,true);
            }
          }
        }
      }
    }

    const top = Math.round(tiers.at(-1)[1]*floors)*height/floors;
    if (roofEquipment === "tank") {
      for (const dx of [-1,1]) for (const dz of [-1,1]) put(metal,iron,x+3+dx*.95,top+.65,z-2+dz*.95,.11,1.3,.11);
      put(roof,0x755740,x+3,top+2.45,z-2,2.85,2.25,2.85,0,drum);
      for (const y of [1.55,2.18,2.85,3.42]) put(metal,iron,x+3,top+y,z-2,2.89,.08,2.89,0,drum);
      put(roof,slate,x+3,top+3.83,z-2,3.04,.59,3.04,0,tankCap);
    } else if (roofEquipment === "spire") {
      for (const [y, h, w] of [[1.5,3,15],[4.7,3.4,12.5],[7.8,3.0,9.8],[10.35,2.1,6.9]]) {
        put(metal,0x999c99,x,top+y,z,w,h,w*.88,Math.PI/8,crownTier);
        put(metal,0x666558,x,top+y-h*.44,z,w*1.022,.14,w*.90,Math.PI/8,drum);
      }
      put(metal,0x9fa5a3,x,top+15.0,z,.33,8,.33,0,drum);
      for (let i=0;i<8;i++) {
        const yaw=i*Math.PI/4;
        put(metal,0x645c4c,x+Math.sin(yaw)*5,top+4,z+Math.cos(yaw)*4.3,.22,3.7,.22,yaw);
      }
    } else if (roofEquipment !== "none") {
      put(roof,modern ? 0x505b5b : 0xb39d84,x-3,top+1.25,z-2,modern ? 10 : 3.2,2.5,4.1);
      for (let i=0;i<3;i++) {
        const unitX = x-1+i*2.2;
        put(metal,0x727777,unitX,top+.55,z+2,1.6,1.08,1.18);
        details(metal,iron,unitX,top+1.10,z+2,.81,.026,.81,0,drum);
        addFan(unitX,top+1.13,z+2);
      }
      put(metal,slate,x+1,top+.25,z+.96,5.9,.48,.42);
    }
    if (detailedRoofs && roofEquipment !== "spire") {
      for (const [dx,dz] of [[-width*.24,depth*.29],[width*.29,-depth*.30]]) {
        details(metal,0x5d5d56,x+dx,top+.055,z+dz,.35,.08,.35,0,drum);
        put(metal,0x776d60,x+dx+.55,top+1.02,z+dz+.42,.28,1.89,.28,0,drum);
        put(metal,0x474a48,x+dx+.55,top+1.99,z+dz+.42,.41,.13,.41,0,drum);
      }
      put(roof,0x595550,x-1,top+.029,z-depth*.31,width*.5,.026,1.20);
    }
  }

  if (!streets) return { brick };
  // Two crossing streets interrupt the straight curb lines.
  const asphalt = asphaltMaterial();
  put(asphalt,0x575652,1,-.064,18.26,126,.043,9.5);
  for (const x of [-49,51]) put(asphalt,0x575652,x,-.066,17.5,10.8,.043,111);
  for (const z of [11.25, 25.1]) {
    put(ground,0x9a968c,1,.01,z,85,.18,4.15);
    put(stone,0xa9a295,1,.064,z+(z<20?2.04:-2.04),85,.23,.24);
    for (let x=-41;x<44;x+=1.72) details(ground,0xa9a39a,x,.108,z,1.69,.019,3.77);
  }
  for (const x of [-49,51]) {
    for (const z of [3.1,34.1]) {
      put(ground,0x9b978d,x,.01,z,2.9,.18,14.6);
      put(stone,0xa49e90,x+(x<0?.95:-.95),.075,z, .28,.2,14.6);
    }
    const stop=x+(x<0?4:-4);
    put(paint,0xbab9a9,stop+(x<0?2:-2),-.041,18.3,.24,.014,9.1);
    for (let i=0;i<8;i++) put(paint,0xc0bdb0,stop,-.041,14.25+i*1.08,2.75,.014,.50);
    for (const side of [13.7,22.7]) put(paint,0xbdb9aa,x,-.041,side,.76,.014,1.75);
  }
  for (let x=-35;x<=37;x+=8) put(paint,0xb59557,x,-.042,18.2,3.25,.014,.094);
  for (const x of [-31,0,28]) put(metal,0x51514a,x,-.034,20.2,.60,.022,.60,0,drum);
  return { brick, paint };
}
