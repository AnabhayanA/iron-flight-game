import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { moveAlong } from "./iron-man-motion.js";
import { createIronMan } from "./iron-man.js";

export async function createCanvasIronMan() {
  const scene = new THREE.Scene();
  const suit = await createIronMan(scene, { forward: 1 });
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setSize(256, 256);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.91;
  const room = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(room, 0.05).texture;
  scene.environmentIntensity = 0.5;
  pmrem.dispose();
  room.dispose();
  scene.add(new THREE.HemisphereLight(0xe2ecfb, 0x8f8271, 1.12));
  const sun = new THREE.DirectionalLight(0xffebd6, 2.55);
  sun.position.set(-3, 5, 4);
  scene.add(sun);
  const camera = new THREE.OrthographicCamera(-1.6, 1.6, 1.6, -1.6, 0.1, 20);
  camera.position.set(0, 1.25, 5);
  camera.lookAt(0, 0.63, 0);
  const flight = {
    velocity: new THREE.Vector3(), flightMotion: new THREE.Vector3(),
    flying: true, grounded: false, landing: false, boosting: false
  };
  let previous;
  return {
    draw(ctx, hero, time, boosting, size, charging = false) {
      const dt = previous === undefined ? 0 : Math.min(0.05, (time - previous) / 1000);
      previous = time;
      suit.suit.rotation.y = hero.face * 0.9;
      flight.velocity.set(hero.vx / 34, -hero.vy / 50, 0);
      flight.boosting = boosting;
      suit.update(dt, flight, { ready: charging, charging, bank: hero.tilt || 0 });
      renderer.render(scene, camera);
      ctx.drawImage(renderer.domElement, hero.x - size / 2, hero.y - size * 0.61, size, size);
    },
    attack(name) {
      const palm = name === "right" || name === "dual" || name === "left";
      suit.attack(name, palm ? suit.flash : undefined, { atCue: true });
    },
    moveAlong,
    reset() {
      previous = undefined;
      suit.reset();
    }
  };
}
