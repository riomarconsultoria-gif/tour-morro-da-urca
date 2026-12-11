// WebXR: sessão immersive-vr, controles com raio, mãos (pinça) e gaze pelo mesmo evento select,
// menu 3D dentro da cena.
import * as THREE from 'three';
import { XRHandModelFactory } from 'three/addons/webxr/XRHandModelFactory.js';
import { labelCanvas } from './textures.js';

export function setupXR({ renderer, scene, dolly, camera, buttons, pick, hover, onStart, onEnd }) {
  const raycaster = new THREE.Raycaster();
  const menu = new THREE.Group(); menu.name = 'menu-vr'; menu.visible = false; scene.add(menu);
  const W = 0.2, Hh = 0.07, gap = 0.015;
  buttons.forEach((b, i) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(W, Hh), new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false, depthTest: false }));
    m.renderOrder = 1010; m.userData.button = b;
    m.position.x = (i - (buttons.length - 1) / 2) * (W + gap);
    b.mesh = m; menu.add(m);
  });
  function refreshMenu(hovered) {
    for (const b of buttons) {
      const on = b.isActive?.(), hot = hovered === b.mesh;
      const c = labelCanvas(b.label, { size: 52, w: 400, bg: on ? 'rgba(236,226,204,0.96)' : hot ? 'rgba(60,54,46,0.95)' : 'rgba(24,22,19,0.9)', fg: on ? '#1d1b18' : '#f3eee4' });
      const old = b.mesh.material.map; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      b.mesh.material.map = t; b.mesh.material.needsUpdate = true; old?.dispose();
    }
  }
  refreshMenu();

  // Menu na frente da cabeça, um pouco abaixo da linha dos olhos.
  const tmp = new THREE.Vector3(), q = new THREE.Quaternion();
  function placeMenu() {
    const cam = renderer.xr.getCamera();
    cam.getWorldPosition(tmp); cam.getWorldQuaternion(q);
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q); fwd.y = 0; fwd.normalize();
    menu.position.copy(tmp).addScaledVector(fwd, 0.7); menu.position.y = tmp.y - 0.42;
    menu.lookAt(tmp.x, menu.position.y + 0.35, tmp.z);
  }

  const controllers = [];
  const handFactory = new XRHandModelFactory();
  const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]);
  for (let i = 0; i < 2; i++) {
    const c = renderer.xr.getController(i);
    const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0xf3eee4, transparent: true, opacity: 0.75 }));
    line.scale.z = 5; c.add(line); c.userData.line = line;
    c.addEventListener('connected', (e) => { c.userData.mode = e.data.targetRayMode; line.visible = e.data.targetRayMode !== 'screen'; });
    c.addEventListener('disconnected', () => { c.userData.mode = null; });
    c.addEventListener('select', () => {
      raycaster.setFromXRController(c); raycaster.camera = renderer.xr.getCamera(); // sprites (cotas) exigem câmera no raycast
      const hit = menu.visible && raycaster.intersectObjects(menu.children, false)[0];
      if (hit) { hit.object.userData.button.onSelect(); refreshMenu(); placeMenuSoon = false; return; }
      pick(raycaster);
      refreshMenu();
    });
    c.addEventListener('squeeze', placeMenu);
    dolly.add(c); controllers.push(c);
    const grip = renderer.xr.getControllerGrip(i);
    grip.add(new THREE.Mesh(new THREE.SphereGeometry(0.018, 16, 10), new THREE.MeshStandardMaterial({ color: 0xd9c7a0, roughness: 0.4 })));
    dolly.add(grip);
    const hand = renderer.xr.getHand(i);
    hand.add(handFactory.createHandModel(hand, 'spheres')); // primitivas, sem download
    dolly.add(hand);
  }

  let placeMenuSoon = false, lastHover = null;
  renderer.xr.addEventListener('sessionstart', () => { menu.visible = true; placeMenuSoon = true; onStart?.(); });
  renderer.xr.addEventListener('sessionend', () => { menu.visible = false; onEnd?.(); });

  return {
    refreshMenu: () => refreshMenu(lastHover),
    placeMenu: () => { placeMenuSoon = true; },
    update() {
      if (!renderer.xr.isPresenting) return;
      if (placeMenuSoon) { placeMenu(); placeMenuSoon = false; }
      let hov = null;
      for (const c of controllers) {
        if (!c.userData.mode) continue;
        raycaster.setFromXRController(c); raycaster.camera = renderer.xr.getCamera(); // sprites (cotas) exigem câmera no raycast
        const hit = raycaster.intersectObjects(menu.children, false)[0];
        if (hit) hov = hit.object;
        c.userData.line.scale.z = hit ? hit.distance : 5;
        if (!hit) hover?.(raycaster);
      }
      if (hov !== lastHover) { lastHover = hov; refreshMenu(hov); }
    },
  };
}

// Botão "Entrar em VR": pede immersive-vr e liga a sessão ao renderer.
export async function vrSupport() {
  if (!('xr' in navigator)) return window.isSecureContext ? 'sem-webxr' : 'sem-https';
  try { return (await navigator.xr.isSessionSupported('immersive-vr')) ? 'ok' : 'sem-vr'; } catch { return 'sem-vr'; }
}
export async function enterVR(renderer) {
  const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] });
  renderer.xr.setReferenceSpaceType('local-floor');
  await renderer.xr.setSession(session);
  return session;
}
