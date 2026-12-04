export function addLimestoneBuilding({part, stone, metal, roof, glass, retailGlass, litGlass, signs, fans, refined, cylinder}) {
  const limestone = 0xd2bda0, cap = 0xe0ceb0, base = 0xa69a85, bronze = 0x3b3429;
  function elevation(yaw, setback) {
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    return (mat, tint, x, y, offset, w, h, d) =>
      part(mat, tint, x * cos + (setback + offset) * sin, y, -x * sin + (setback + offset) * cos, w, h, d, yaw);
  }

  function buildElevation(yaw, face, width, count, upper = false) {
    const place = elevation(yaw, face);
    const front = yaw === 0;
    const pitch = (width - 1.1) / count;
    const masonryStart = upper ? 22.4 : 0;
    const masonryTop = upper ? 31.25 : 22.4;
    const colorAt = [0xcfb99b, 0xd6c1a4, 0xc9b497, 0xd2bda0];
    place(stone, limestone, 0, (masonryStart + masonryTop) / 2, -.64, width, masonryTop - masonryStart, .27);
    for (const edge of [-1, 1]) {
      place(stone, base, edge * (width/2 - .22), (masonryStart + masonryTop)/2, -.29, .56, masonryTop - masonryStart, .64);
    }
    const tiers = upper
      ? [[23.9, 2.04], [27.0, 2.04], [29.89, 1.76]]
      : [[6.36, 2.55], [9.8, 2.49], [13.0, 2.35], [16.2, 2.35], [19.4, 2.26]];
    for (let i = 0; i < count; i++) {
      const x = (i + .5 - count/2) * pitch;
      const opening = pitch * (i === 0 || i === count-1 ? .64 : .74);
      if (!upper) {
        const lobby = front && i === Math.floor(count / 2);
        const retail = front || yaw === Math.PI / 2;
        const w = lobby ? opening + .22 : opening;
        place(retail ? retailGlass : glass, lobby ? 0x68767a : refined ? [0x596970, 0x736653, 0x54625a][i%3] : 0x677771, x, 2.13, refined ? -.54 : -.44, w, 3.64, .1);
        place(stone, base, x, .29, -.18, w, .52, .34);
        place(metal, bronze, x, 3.12, -.29, w, .1, .16);
        place(metal, bronze, x, 1.82, -.32, .085, 3.19, .14);
        if (lobby) {
          place(metal, 0x544936, x, 3.49, .37, w + .55, .19, 1.48);
          place(stone, base, x, .13, .08, w + .28, .16, .63);
          for (const sign of [-1, 1]) {
            place(metal, 0x8f7150, x + sign*.15, 1.09, -.20, .045, .33, .075);
            place(stone, cap, x + sign*(w/2 + .10), 2.05, .05, .26, 3.82, .52);
            place(metal, 0x97815c, x + sign*w*.24, .59, -.34, w*.46, .17, .025);
          }
        } else if (retail) {
          place(metal, i % 2 ? 0x354640 : 0x494038, x, 3.8, -.19, w + .14, .40, .26);
        }
        if (refined && front) {
          if ([1,3,5].includes(i)) signs.push({ x, y: lobby ? 3.65 : 3.8, z: lobby ? 10.12 : 8.96, width: w*.88,
            label: { 1:"PARK BOOKS", 3:"BRYANT HOUSE", 5:"FORTIETH COFFEE" }[i] });
          if ([1,5].includes(i)) {
            place(metal, 0x514941, x+.58, 1.51, -.32, 1.02, 2.65, .13);
            place(retailGlass, 0x625e54, x+.58, 1.64, -.24, .84, 2.27, .025);
            place(metal, 0xab8c61, x+.27, 1.12, -.19, .054, .31, .09);
          }
        }
      }
      for (const [level, [y, h]] of tiers.entries()) {
        const pair = !upper && (i === 1 || i === count - 2) && level > 0;
        place((i + level * 2) % 5 === 0 ? litGlass : glass, i % 3 === 1 ? 0x637a82 : 0x586971, x, y, -.40, opening, h, .08);
        place(metal, bronze, x, y + h*.23, -.29, opening, .06, .10);
        for (const offset of (pair ? [-.18, .18] : [0])) {
          place(metal, bronze, x + offset * opening, y, -.29, .065, h, .10);
        }
        place(stone, cap, x, y - h/2 - .065, .06, opening + .32, .14, .58);
        place(stone, colorAt[(i+level)%4], x, y + h/2 + .10, -.06, opening + .13, .22, .43);
        for (const sign of [-1, 1]) {
          place(stone, colorAt[(i+level+1)%4], x + sign*(opening/2+.06), y, -.10, .15, h + .13, .49);
        }
        const nextBottom = tiers[level+1] ? tiers[level+1][0] - tiers[level+1][1]/2 : masonryTop;
        const top = y + h/2;
        if (nextBottom > top) place(stone, limestone, x, (top+nextBottom)/2, -.21, pitch+.05, nextBottom-top, .41);
      }
      const pierX = x - pitch/2;
      place(stone, colorAt[i%4], pierX, (masonryStart+masonryTop)/2, -.17, pitch-opening-.10, masonryTop-masonryStart, .46);
      if (!upper) {
        place(stone, cap, pierX, 2.15, -.02, pitch-opening+.05, 4.04, .67);
        for (const y of [.68, 1.24, 1.80, 2.36, 2.92, 3.48]) {
          place(stone, base, pierX, y, .32, pitch-opening+.05, .028, .021);
        }
      }
    }
    place(stone, limestone, width/2 - .55, (masonryStart+masonryTop)/2, -.17, .51, masonryTop-masonryStart, .46);
    const bands = upper
      ? [[22.48,.29,.5],[28.45,.16,.4],[30.94,.36,.63],[31.23,.22,.76],[31.68,.73,.33],[32.04,.17,.46]]
      : [[.13,.26,.56],[4.25,.31,.74],[4.55,.13,.84],[7.99,.24,.53],[21.36,.20,.56],[21.72,.45,.82],[22.1,.25,1.0]];
    for (const [y, h, depth] of bands) place(stone, cap, 0, y, 0, width + .18, h, depth);
    for (let x = -width/2+.57; x < width/2-.40; x += 1.18) {
      place(stone, limestone, x, upper ? 30.70 : 21.42, .16, .24, .33, .38);
    }
  }

  for (const [yaw, face, width, bays, topFace, topWidth, topBays] of [
    [0, 9, 28, 7, 6.9, 23.6, 6], [Math.PI/2, 14, 18, 5, 11.8, 13.8, 4],
    [Math.PI, 9, 28, 7, 6.9, 23.6, 6], [-Math.PI/2, 14, 18, 5, 11.8, 13.8, 4]
  ]) {
    buildElevation(yaw, face, width, bays);
    buildElevation(yaw, topFace, topWidth, topBays, true);
  }
  part(roof, 0x5d5a54, 0, 22.32, 0, 28.2, .21, 18.2);
  part(roof, 0x47494a, 0, 31.12, 0, 23.8, .22, 14.0);
  for (let x = -10; x <= 10; x += 2) part(roof, 0x3b3d3e, x, 31.24, 0, .026, .014, 13.5);
  part(stone, base, -7.3, 32.33, -2.45, 3.5, 2.35, 3.8);
  part(roof, 0x55534c, -7.3, 33.54, -2.45, 3.72, .18, 4.02);
  part(metal, 0x4b5151, -7.3, 32.24, -.54, .93, 2.0, .05);
  for (const x of [2, 5]) {
    part(metal, 0x848786, x, 31.85, 2.8, 2.35, 1.13, 1.45);
    part(metal, 0x454b4c, x, 32.43, 2.8, .94, .06, .94, 0, cylinder);
    for (let delta = -.88; delta < 1; delta += .16) part(metal, 0x393d3d, x+delta, 31.87, 3.54, .075, .63, .035);
    if (refined) {
      fans.push([x,32.48,2.8]);
      for (const offset of [-1, 1]) part(metal, 0x505655, x + offset*.78, 31.28, 2.8, .27, .15, 1.55);
      for (let z = 2.25; z < 3.40; z += .19) part(metal, 0x646b67, x, 32.51, z, .94, .025, .026);
    }
  }
  part(metal, 0x666c6b, 3.45, 31.5, .57, 4.7, .51, .62);
  if (refined) {
    part(metal, 0x554c3c, -7.3, 32.27, -.49, .83, 1.83, .035);
    part(metal, 0xa78d66, -7.59, 32.12, -.46, .061, .15, .06);
    for (const z of [-3.4, 4.1]) {
      part(metal, 0x565955, 8.5, 31.255, z, .29, .045, .29, 0, cylinder);
      part(metal, 0x858981, 9.7, 31.72, z, .22, .98, .22, 0, cylinder);
      part(metal, 0x666a65, 9.7, 32.25, z, .32, .11, .32, 0, cylinder);
    }
  }
}

export function makeBuildingSigns(THREE, signs) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = signs.length * 64;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#252925";
  ctx.fillRect(0,0,512,canvas.height);
  ctx.font = "32px Georgia";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const xyz = [], uv = [], indices = [];
  signs.forEach(({x,y,z,width,label}, row) => {
    ctx.fillStyle = "#d8bb88";
    ctx.fillText(label,256,row*64+32,460);
    for (const [u,v] of [[0,0],[1,0],[1,1],[0,1]]) {
      xyz.push(x+(u-.5)*width,y+(v-.5)*.25,z);
      uv.push(u,1-(row+1-v)/signs.length);
    }
    const i = row*4;
    indices.push(i,i+1,i+2,i,i+2,i+3);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(xyz,3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({map:texture}));
}
