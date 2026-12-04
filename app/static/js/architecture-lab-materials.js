import * as THREE from "three";

// Original, locally generated maps. One 256² set is shared by all limestone instances.
export function limestoneMaps(renderer) {
  const size = 256;
  const field = new Float32Array(size * size);
  const seam = new Float32Array(field.length);
  const tones = new Float32Array(field.length);
  let seed = 77123;
  for (let y = 0; y < size; y++) {
    const row = Math.floor(y / 64);
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const noise = (seed >>> 24) / 255 - .5;
      const ax = x * Math.PI / 128;
      const ay = y * Math.PI / 128;
      const cloud = Math.sin(ax * 3 + Math.cos(ay * 2)) * Math.cos(ay * 3 - ax) * .42
        + Math.sin(ax * 11 - ay * 13) * .16 + noise * .36;
      const joint = y % 64;
      const head = (x + (row % 2) * 64) % 128;
      seam[i] = Math.min(joint, 64 - joint, head, 128 - head) < 1 ? 1 : 0;
      const runoff = Math.pow(Math.max(0, Math.sin(ax * 7 + Math.cos(ax * 4))), 13) * Math.exp(-joint / 18);
      tones[i] = cloud * 12 - runoff * 15 - seam[i] * 21;
      field[i] = cloud * .16 - seam[i] * .10;
    }
  }
  function map(sample, color = false) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d");
    const pixels = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = y * size + x;
      pixels.data.set([...sample(i, x, y), 255], i * 4);
    }
    ctx.putImageData(pixels, 0, 0);
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    if (color) texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }
  const height = (x, y) => field[((y+size)%size)*size + (x+size)%size];
  return {
    map: map(i => [222 + tones[i], 215 + tones[i], 201 + tones[i]], true),
    normalMap: map((i, x, y) => {
      const normal = new THREE.Vector3(height(x-1,y)-height(x+1,y), height(x,y+1)-height(x,y-1), 1).normalize();
      return [normal.x*127+128, normal.y*127+128, normal.z*127+128];
    }),
    roughnessMap: map(i => [0, 225 + tones[i]*.65 + seam[i]*16, 0])
  };
}

export function projectMasonry(material, refined) {
  material.onBeforeCompile = shader => {
    shader.vertexShader = "varying vec2 stoneUV;\n" + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      vec3 p = (instanceMatrix * vec4(position, 1.0)).xyz;
      stoneUV = ${refined ? "vec2(p.x + p.z, p.y) * vec2(.32, .41)" : "vec2(p.x + p.z, p.y) * .55"};
    `);
    shader.fragmentShader = "varying vec2 stoneUV;\n" + shader.fragmentShader
      .replace("#include <map_fragment>", "diffuseColor *= texture2D(map, stoneUV);");
    if (refined) shader.fragmentShader = shader.fragmentShader
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = roughness * texture2D(roughnessMap, stoneUV).g;")
      .replace("#include <normal_fragment_begin>", "#define vNormalMapUv stoneUV\n#include <normal_fragment_begin>")
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n#undef vNormalMapUv");
  };
}

export function fitWindowInteriors(material, storefront = false, parallax = false) {
  material.onBeforeCompile = shader => {
    const roomVaryings=parallax?"varying vec3 panePoint; varying vec3 paneRight; varying vec3 paneNormal;\n":"";
    shader.vertexShader = roomVaryings + "varying vec2 paneUV;\nvarying vec3 paneSeed;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\npaneUV = uv; paneSeed = instanceMatrix[3].xyz;" +
      (parallax ? "\npanePoint=(modelMatrix*instanceMatrix*vec4(position,1.0)).xyz; paneRight=normalize(instanceMatrix[0].xyz); paneNormal=normalize(instanceMatrix[2].xyz);" : "")
    );
    shader.fragmentShader = roomVaryings + "varying vec2 paneUV;\nvarying vec3 paneSeed;\n" + shader.fragmentShader
      .replace("#include <color_fragment>", `
        #include <color_fragment>
        float panePattern = fract(sin(dot(floor(paneSeed * .8), vec3(19.21,37.17,53.25))) * 1974.23);
        vec2 q = paneUV;
        ${parallax ? `
          vec3 ray=normalize(cameraPosition-panePoint);
          float facing=max(.22,abs(dot(ray,paneNormal)));
          vec2 recessed=q-vec2(dot(ray,paneRight),ray.y)*${storefront?".26":".18"}/facing;
          float reveal=smoothstep(-.04,.08,min(min(recessed.x,recessed.y),1.0-max(recessed.x,recessed.y)));
          q=clamp(recessed,vec2(.02),vec2(.98));
        ` : ""}
        float jamb = smoothstep(0.0, .12, min(q.x, 1.0-q.x));
        float ceiling = smoothstep(0.0, .22, 1.0-q.y);
        float floorLine = smoothstep(.12, .30, q.y);
        float blind = step(.55, panePattern) * step(.61 + panePattern*.18, q.y);
        float curtain = step(panePattern,.25) * (1.0-smoothstep(.08,.24,min(q.x,1.0-q.x)));
        float slat = .66 + fract(q.y*44.0)*.22;
        float folds = .62 + .28*sin(q.x*105.0);
        float furnishings = ${storefront ? "(1.0-step(.47,q.y)) * step(.35,fract(q.x*3.0 + panePattern))" : "0.0"};
        float interior = (.18 + .65*jamb*ceiling*floorLine) * (1.0-.55*furnishings);
        float shade = mix(interior, slat, blind)${parallax ? " * mix(.46,1.0,reveal)" : ""};
        shade = mix(shade, folds, curtain*.85);
        diffuseColor.rgb *= shade;
      `)
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n totalEmissiveRadiance *= shade * (.64+.36*panePattern);");
  };
  material.customProgramCacheKey = () => `lab-interior-${storefront}-${parallax}`;
}
