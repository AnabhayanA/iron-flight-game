import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RGBELoader } from "three/addons/loaders/RGBELoader.js";

const local = name => new URL("../environment-assets/"+name,import.meta.url).href;
const midtown = name => new URL("../midtown/"+name,import.meta.url).href;

export async function loadEnvironmentAssets(renderer) {
  const loader=new THREE.TextureLoader();
  async function texture(url, srgb=false) {
    const map=await loader.loadAsync(url);
    map.wrapS=map.wrapT=THREE.RepeatWrapping;
    if(srgb)map.colorSpace=THREE.SRGBColorSpace;
    map.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
    return map;
  }
  const [asphalt,asphaltRough,concrete,concreteNormal,stone,stoneNormal,stoneRough,
    brick,brickNormal,brickRough,daylight,model]=await Promise.all([
    texture(local("asphalt.jpg"),true), texture(local("asphalt-rough.jpg")),
    texture(local("concrete.jpg"),true), texture(local("concrete-normal.jpg")),
    texture(local("stone.jpg"),true), texture(local("stone-normal.jpg")), texture(local("stone-rough.jpg")),
    texture(midtown("brick-diff.jpg"),true),texture(midtown("brick-nor_gl.jpg")),texture(midtown("brick-rough.jpg")),
    new RGBELoader().loadAsync(local("daylight.hdr")), new GLTFLoader().loadAsync(local("plane-tree.glb"))
  ]);
  daylight.mapping=THREE.EquirectangularReflectionMapping;
  return {
    asphalt:{map:asphalt,roughnessMap:asphaltRough},
    concrete:{map:concrete,normalMap:concreteNormal},
    stone:{map:stone,normalMap:stoneNormal,roughnessMap:stoneRough},
    brick:{map:brick,normalMap:brickNormal,roughnessMap:brickRough},
    daylight, tree:model.scene
  };
}

export function projectedSurface(maps, horizontal, tileSize, strength) {
  const material=new THREE.MeshStandardMaterial({
    ...maps,roughness:.96,normalScale:new THREE.Vector2(strength,strength)
  });
  material.onBeforeCompile=shader=>{
    shader.vertexShader="varying vec2 surfaceUV;\n"+shader.vertexShader.replace("#include <begin_vertex>",`
      #include <begin_vertex>
      vec3 point=(instanceMatrix*vec4(position,1.0)).xyz;
      surfaceUV=${horizontal?"point.xz":"vec2(point.x+point.z,point.y)"}/${tileSize.toFixed(3)};
    `);
    shader.fragmentShader="varying vec2 surfaceUV;\n"+shader.fragmentShader
      .replace("#include <map_fragment>",`
      diffuseColor.rgb *= mix(vec3(1.0), texture2D(map,surfaceUV).rgb, ${horizontal?".78":".68"});
    `);
    if(maps.roughnessMap)shader.fragmentShader=shader.fragmentShader.replace(
      "#include <roughnessmap_fragment>","float roughnessFactor=roughness*texture2D(roughnessMap,surfaceUV).g;");
    if(maps.normalMap)shader.fragmentShader=shader.fragmentShader
      .replace("#include <normal_fragment_begin>","#define vNormalMapUv surfaceUV\n#include <normal_fragment_begin>")
      .replace("#include <normal_fragment_maps>","#include <normal_fragment_maps>\n#undef vNormalMapUv");
  };
  material.customProgramCacheKey=()=>`environment-photo-${horizontal}-${tileSize}`;
  return material;
}

export function addPhotographicStreetTrees(scene, renderer, asset, locations) {
  asset.updateMatrixWorld(true);
  const bounds=new THREE.Box3().setFromObject(asset);
  const center=bounds.getCenter(new THREE.Vector3());
  const dimensions=bounds.getSize(new THREE.Vector3());
  const basis=new THREE.Vector3(center.x,bounds.min.y,center.z);
  const photoScene=new THREE.Scene();
  photoScene.add(asset,new THREE.HemisphereLight(0xe5f0fc,0x797361,2.35));
  const key=new THREE.DirectionalLight(0xffe7c8,1.1);
  key.position.set(-3,8,7);
  photoScene.add(key);
  const rim=Math.max(dimensions.x,dimensions.z,dimensions.y)*.57;
  const camera=new THREE.OrthographicCamera(-rim,rim,rim,-rim,.1,90);
  const savedColor=renderer.getClearColor(new THREE.Color()), savedAlpha=renderer.getClearAlpha();
  const probes=[0,Math.PI/2].map(angle=>{
    const target=new THREE.WebGLRenderTarget(192,192);
    target.texture.generateMipmaps=true;
    target.texture.minFilter=THREE.LinearMipmapLinearFilter;
    camera.position.copy(center).add(new THREE.Vector3(Math.sin(angle)*29,0,Math.cos(angle)*29));
    camera.lookAt(center);
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000,0);
    renderer.render(photoScene,camera);
    return target;
  });
  renderer.setRenderTarget(null);
  renderer.setClearColor(savedColor,savedAlpha);

  const clock={value:0};
  const meshes=[];
  asset.traverse(node=>{
    if(!node.isMesh)return;
    const material=node.material;
    const foliage=material.alphaTest>0;
    if(foliage){
      material.onBeforeCompile=shader=>{
        shader.uniforms.treeWind=clock;
        shader.vertexShader="uniform float treeWind;\n"+shader.vertexShader.replace("#include <begin_vertex>",`
          #include <begin_vertex>
          float sway=sin(treeWind*1.6+instanceMatrix[3].x*.16)*.075;
          transformed.x+=sway*max(position.y,0.0)*.43;
        `);
      };
    }
    const mesh=new THREE.InstancedMesh(node.geometry,material,locations.length);
    mesh.frustumCulled=false;
    mesh.receiveShadow=true;
    mesh.count=0;
    meshes.push([mesh,node.matrixWorld.clone()]);
    scene.add(mesh);
  });
  const cards=probes.map(({texture})=>{
    const material=new THREE.MeshBasicMaterial({map:texture,color:0xd5d7ca,side:THREE.DoubleSide,alphaTest:.38});
    const mesh=new THREE.InstancedMesh(new THREE.PlaneGeometry(),material,locations.length);
    mesh.frustumCulled=false;
    mesh.count=0;
    scene.add(mesh);
    return mesh;
  });
  const transform=new THREE.Object3D();
  const combined=new THREE.Matrix4();
  const last=new THREE.Vector3(Infinity,Infinity,Infinity);
  return (time,viewer)=>{
    clock.value=time;
    if(last.distanceToSquared(viewer.position)<9)return;
    last.copy(viewer.position);
    const near=locations.map(([x,z],index)=>({x,z,index,distance:Math.hypot(x-last.x,z-last.z,last.y-3)}))
      .sort((a,b)=>a.distance-b.distance);
    let full=0, distant=0;
    for(const {x,z,index,distance} of near){
      const scale=(5.2+(index%5)*.38)/dimensions.y;
      const angle=index*2.4;
      if(distance<32&&full<4){
        transform.rotation.set(0,angle,0);
        transform.scale.setScalar(scale);
        transform.position.copy(basis).multiplyScalar(-scale).applyEuler(transform.rotation).add(new THREE.Vector3(x,.16,z));
        transform.updateMatrix();
        for(const [mesh,source] of meshes)mesh.setMatrixAt(full,combined.multiplyMatrices(transform.matrix,source));
        full++;
      }else{
        if(distance>320)continue;
        transform.position.set(x,.16+dimensions.y*scale/2,z);
        transform.scale.set(rim*2*scale,rim*2*scale,1);
        cards.forEach((mesh,i)=>{
          transform.rotation.set(0,angle+i*Math.PI/2,0);
          transform.updateMatrix();
          mesh.setMatrixAt(distant,transform.matrix);
        });
        distant++;
      }
    }
    for(const [mesh] of meshes){mesh.count=full;mesh.instanceMatrix.needsUpdate=true;}
    for(const mesh of cards){mesh.count=distant;mesh.instanceMatrix.needsUpdate=true;}
  };
}
