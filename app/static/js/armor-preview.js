import * as THREE from "three";
import { createIronManModel } from "./iron-man.js";

export function createArmorPreview(renderer, environment, stage) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x111923);
  scene.environment = environment;
  scene.environmentIntensity = 0.75;
  scene.add(new THREE.HemisphereLight(0xeaf5ff, 0x84737d, 1.55));
  const key = new THREE.DirectionalLight(0xffead9, 3);
  key.position.set(3, 4, 4);
  const rim = new THREE.DirectionalLight(0x82c6ff, 2.5);
  rim.position.set(-3, 1.5, -2);
  scene.add(key, rim);
  const platform = new THREE.Mesh(
    new THREE.CylinderGeometry(1.05, 1.16, 0.18, 48),
    new THREE.MeshStandardMaterial({ color: 0x273443, metalness: 0.65, roughness: 0.46 })
  );
  platform.position.y = -0.09;
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.95, 0.97, 48),
    new THREE.MeshBasicMaterial({ color: 0x689ba9, side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.002;
  scene.add(platform, ring);
  const chamber = new THREE.Mesh(
    new THREE.CylinderGeometry(2.8, 2.8, 5, 12, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x15202b, roughness: 0.72, side: THREE.BackSide, flatShading: true })
  );
  chamber.position.y = 1.5;
  scene.add(chamber);
  const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 20);
  const size = new THREE.Vector2();
  const clear = new THREE.Color();
  const canvas = renderer.domElement;
  let model;
  let assetUrl;
  let yaw = -0.37;
  let pitch = 0.14;
  let request = 0;
  let drag;
  let mixer;
  let action;
  let lastFrame = 0;
  let glow = 0;
  let demoFrame = 0;

  function renderDemo() {
    demoFrame = 0;
    render();
    if (action?.isRunning() || glow > 0.01) demoFrame = requestAnimationFrame(renderDemo);
  }

  function render() {
    if (!stage.isConnected || !stage.getClientRects().length) return;
    const bounds = stage.getBoundingClientRect();
    const frame = canvas.getBoundingClientRect();
    const viewport = {
      x: Math.max(0, bounds.left - frame.left),
      y: Math.max(0, frame.bottom - bounds.bottom),
      width: Math.min(frame.right, bounds.right) - Math.max(frame.left, bounds.left),
      height: Math.min(frame.bottom, bounds.bottom) - Math.max(frame.top, bounds.top)
    };
    if (viewport.width <= 0 || viewport.height <= 0) return;
    const now = performance.now();
    const dt = lastFrame ? Math.min((now - lastFrame) / 1000, 0.05) : 0;
    lastFrame = now;
    mixer?.update(dt);
    glow = THREE.MathUtils.damp(glow, action?.isRunning() ? 1 : 0, 5, dt);
    model?.setPreviewGlow(glow);
    renderer.getSize(size);
    renderer.getClearColor(clear);
    const alpha = renderer.getClearAlpha();
    renderer.setViewport(0, 0, size.x, size.y);
    renderer.setClearColor(0x090c12);
    renderer.clear();
    renderer.setClearColor(clear, alpha);
    renderer.setScissorTest(true);
    renderer.setScissor(viewport.x, viewport.y, viewport.width, viewport.height);
    renderer.setViewport(viewport.x, viewport.y, viewport.width, viewport.height);
    camera.aspect = viewport.width / viewport.height;
    const radius = 3.9 * Math.max(1, 0.64 / camera.aspect);
    camera.position.set(Math.sin(yaw) * radius, 0.92 + pitch * radius, Math.cos(yaw) * radius);
    camera.lookAt(0, 0.92, 0);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, size.x, size.y);
  }

  stage.addEventListener("pointerdown", event => {
    if (!model || event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    stage.setPointerCapture(drag.id);
  });
  stage.addEventListener("pointermove", event => {
    if (drag?.id !== event.pointerId) return;
    yaw -= (event.clientX - drag.x) * 0.013;
    pitch = THREE.MathUtils.clamp(pitch + (event.clientY - drag.y) * 0.005, -0.15, 0.65);
    drag.x = event.clientX;
    drag.y = event.clientY;
    render();
  });
  stage.addEventListener("lostpointercapture", () => { drag = undefined; });
  stage.addEventListener("keydown", event => {
    if (!model || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    if (event.key === "ArrowLeft") yaw -= 0.2;
    if (event.key === "ArrowRight") yaw += 0.2;
    if (event.key === "ArrowUp") pitch = Math.min(0.65, pitch + 0.1);
    if (event.key === "ArrowDown") pitch = Math.max(-0.15, pitch - 0.1);
    render();
  });

  function clearModel() {
    request++;
    cancelAnimationFrame(demoFrame);
    demoFrame = 0;
    mixer?.stopAllAction();
    mixer = undefined;
    action = undefined;
    glow = 0;
    lastFrame = 0;
    model?.dispose();
    model = undefined;
    assetUrl = undefined;
  }

  return {
    render,
    close: clearModel,
    play(names) {
      const source = names.map(name => model?.animations.find(clip => clip.name === name)).find(Boolean);
      if (!source) return false;
      mixer ??= new THREE.AnimationMixer(model.armor);
      mixer.stopAllAction();
      const clip = source.clone();
      clip.tracks = clip.tracks.filter(track => track.name !== "root.position");
      if (action) mixer.uncacheClip(action.getClip());
      action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1);
      action.play();
      lastFrame = 0;
      if (!demoFrame) demoFrame = requestAnimationFrame(renderDemo);
      return true;
    },
    async show(url, finish) {
      if (url === assetUrl && model) {
        model.setFinish(finish);
        render();
        return;
      }
      clearModel();
      render();
      if (!url) return;
      const ticket = request;
      let next;
      try {
        next = await createIronManModel({ url, forward: 1, preview: true });
      } catch (error) {
        if (ticket !== request) return;
        throw error;
      }
      if (ticket !== request) {
        next.dispose();
        return;
      }
      model = next;
      assetUrl = url;
      model.setFinish(finish);
      scene.add(model.alignment);
      render();
    }
  };
}
