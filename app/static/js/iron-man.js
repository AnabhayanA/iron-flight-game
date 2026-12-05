import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { createIronManAnimator } from "./iron-man-animation.js";
import { createSuitEffects } from "./iron-man-effects.js";
import { applyArmorFinish } from "./armor-finish.js";
import { PHYSICS, updateSuitAttitude } from "./iron-man-motion.js";

export const IRON_MAN_URL = new URL("../models/mark3-v004/iron-man-mark3-v004.glb", import.meta.url);
let master;

export function fitModel(asset, parent, targetHeight, rotation) {
  const bounds = new THREE.Box3().setFromObject(asset);
  const center = bounds.getCenter(new THREE.Vector3());
  const height = bounds.max.y - bounds.min.y;
  if (!Number.isFinite(height) || height <= 0) throw new Error("Invalid model bounds");
  const model = new THREE.Group();
  model.add(asset);
  asset.position.sub(new THREE.Vector3(center.x, bounds.min.y, center.z));
  model.rotation.y = rotation;
  model.scale.setScalar(targetHeight / height);
  parent.add(model);
}

async function loadModel(url, onProgress) {
  if (url !== IRON_MAN_URL.href) return new GLTFLoader().loadAsync(url, onProgress);
  master ??= new GLTFLoader().loadAsync(url, onProgress).catch(error => {
    master = undefined;
    throw error;
  });
  return master;
}

export async function createIronManModel({
  forward = -1, onProgress, url = IRON_MAN_URL.href, preview = false
} = {}) {
  const asset = await loadModel(url, onProgress);
  const armor = clone(asset.scene);
  const alignment = new THREE.Group();
  fitModel(armor, alignment, PHYSICS.halfHeight * 2, forward < 0 ? Math.PI : 0);
  const materials = new Map();
  armor.traverse(node => {
    if (!node.isMesh) return;
    if (node.isSkinnedMesh) node.frustumCulled = false;
    node.castShadow = node.receiveShadow = true;
    const local = material => {
      if (!materials.has(material)) {
        const copy = material.clone();
        // The export has no authored tangents for anisotropic highlights.
        if (copy.isMeshPhysicalMaterial) copy.anisotropy = 0;
        if (preview && /Arc reactor|Cool lens|Palm and boot/i.test(copy.name)) copy.emissiveIntensity = 0;
        materials.set(material, copy);
      }
      return materials.get(material);
    };
    node.material = Array.isArray(node.material) ? node.material.map(local) : local(node.material);
  });
  return {
    armor, alignment, animations: asset.animations,
    setFinish(finish) { applyArmorFinish(materials, finish); },
    setPreviewGlow(strength) {
      if (!preview) return;
      for (const material of materials.values()) {
        if (/Arc reactor|Cool lens/i.test(material.name)) material.emissiveIntensity = strength * 1.8;
      }
    },
    dispose() {
      alignment.removeFromParent();
      const skeletons = new Set();
      armor.traverse(node => { if (node.isSkinnedMesh) skeletons.add(node.skeleton); });
      for (const skeleton of skeletons) skeleton.dispose();
      for (const material of materials.values()) material.dispose();
      // The shared V004 asset may still be used by the active player.
      if (url === IRON_MAN_URL.href) return;
      const resources = new Set();
      asset.scene.traverse(node => {
        if (!node.isMesh) return;
        resources.add(node.geometry);
        for (const material of [].concat(node.material)) {
          resources.add(material);
          for (const value of Object.values(material)) {
            if (value?.isTexture) resources.add(value);
          }
        }
      });
      for (const resource of resources) resource.dispose();
    }
  };
}

export async function createIronMan(scene, { suit = new THREE.Group(), ...options } = {}) {
  const { armor, alignment, animations, setFinish } = await createIronManModel(options);
  const forward = options.forward ?? -1;
  suit.add(alignment);
  if (!suit.parent) scene.add(suit);
  const animate = createIronManAnimator(armor, animations);
  const effects = createSuitEffects(armor, scene);
  return {
    suit, setFinish,
    socket: name => armor.getObjectByName(name),
    attack: animate.attack,
    transitioning: animate.transitioning,
    flash: effects.flash,
    fire: (name, trace, aim, onShot) => effects.fire(name, suit.rotation.y + (forward > 0 ? Math.PI : 0), trace, aim, onShot),
    update(dt, physics, { ready = false, charging = false, autoHeading = false, bank } = {}) {
      const { x, z } = physics.velocity;
      const moving = autoHeading && Math.hypot(x, z) > 0.25;
      const heading = moving ? Math.atan2(x * forward, z * forward) : undefined;
      const speed = updateSuitAttitude(dt, suit, alignment, physics, heading, bank, forward);
      animate(dt, physics, speed, ready && charging);
      effects(dt, physics, ready, ready && charging, alignment.rotation.z);
    },
    reset() {
      animate.reset();
      effects.reset();
      alignment.rotation.set(0, 0, 0);
    }
  };
}
