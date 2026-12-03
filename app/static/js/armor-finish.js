function applyWear(shader) {
  shader.vertexShader = "varying vec3 armorLocal;\n" + shader.vertexShader.replace(
    "#include <begin_vertex>", "#include <begin_vertex>\narmorLocal=position;");
  shader.fragmentShader = `varying vec3 armorLocal;
    float wearNoise(vec3 p) {
      return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453);
    }
    ` + shader.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
      vec3 cuts=armorLocal*vec3(180.0, 580.0, 170.0);
      cuts.x+=cuts.y*0.35;
      float scratch=step(0.95,wearNoise(floor(cuts/vec3(18.0,1.0,5.0))));
      float scuff=wearNoise(floor(armorLocal*86.0));
      diffuseColor.rgb*=0.89+scuff*0.18;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.34,0.29,0.26),scratch*0.62);
    `).replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
      roughnessFactor=clamp(roughnessFactor+0.2*scuff-0.19*scratch,0.28,0.78);
    `);
}

export function applyArmorFinish(materials, finish) {
  for (const [authored, material] of materials) {
    const primary = /crimson/i.test(authored.name);
    if (!primary && !/gold faceplate/i.test(authored.name)) continue;
    if (finish?.shell) {
      material.color.set(primary ? finish.shell : finish.trim);
      if (/recessed/i.test(authored.name)) material.color.multiplyScalar(0.63);
      material.roughness = finish.roughness;
      material.metalness = finish.metalness;
    } else {
      material.color.copy(authored.color);
      material.roughness = authored.roughness;
      material.metalness = authored.metalness;
    }
    const shader = finish?.wear ? applyWear : authored.onBeforeCompile;
    if (material.onBeforeCompile !== shader) {
      material.onBeforeCompile = shader;
      material.needsUpdate = true;
    }
  }
}
