import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CONFIG as C } from './config.js';
import { buildRoom, boxProjectMaterial } from './room.js';
import { buildDecor } from './decor.js';
import { Dimensions, Measurer, fmt, sprite } from './measure.js';
import { setupXR, vrSupport, enterVR } from './xr.js';

const $ = (s) => document.querySelector(s);
const mobile = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 600;
const deg = THREE.MathUtils.degToRad;
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

// ---------- textos de interface vindos da config ----------
$('#titulo').textContent = C.projeto.titulo; $('#assinatura').textContent = C.projeto.assinatura;
$('#selo').textContent = C.projeto.selo; $('#rodape').textContent = C.projeto.rodape;

// ---------- renderer / cena ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.xr.enabled = true;
$('#app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xc9dcec);
const camera = new THREE.PerspectiveCamera(mobile ? 70 : 62, innerWidth / innerHeight, 0.03, 400);
const dolly = new THREE.Group(); dolly.add(camera); scene.add(dolly);
camera.position.set(0, C.alturaOlhos, 0);

await nextFrame(); // deixa a tela de carregamento aparecer antes das texturas procedurais

// ---------- arquitetura, decoração, camadas ----------
const room = buildRoom(C, { mobile });
const world = new THREE.Group(); world.name = 'mundo-3d'; world.add(room.root); scene.add(world);
const decor = buildDecor(C); decor.visible = false; world.add(decor);
let metric = room.metric; metric.visible = false; scene.add(metric);
const probePos = new THREE.Vector3(0, 1.5, 0);
boxProjectMaterial(room.floorMat, room.bounds.min, room.bounds.max, probePos);

// ---------- luz natural ----------
RectAreaLightUniformsLib.init();
const sol = new THREE.DirectionalLight(0xfff1dc, C.sol.intensidade);
{
  const az = deg(C.sol.azimute), el = deg(C.sol.elevacao);
  sol.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).multiplyScalar(22).add(new THREE.Vector3(0, 0, -2));
  sol.target.position.set(0, 0, -2);
  sol.castShadow = true;
  sol.shadow.mapSize.setScalar(mobile ? 2048 : 4096);
  Object.assign(sol.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 50 });
  sol.shadow.bias = -0.0002; sol.shadow.normalBias = 0.025;
  scene.add(sol, sol.target);
}
const [ww, wh] = room.windowSize;
const winLight = new THREE.RectAreaLight(0xe4edf7, 5, ww, wh);
winLight.position.copy(room.windowCenter); winLight.lookAt(room.windowCenter.x, room.windowCenter.y, 0);
scene.add(winLight);
const hemi = new THREE.HemisphereLight(0xdfe8f2, 0x6b4a33, 0.08); scene.add(hemi);

// ---------- sobreposições (hotspots, cotas, medições) ----------
const overlays = new THREE.Group(); overlays.name = 'sobreposicoes'; scene.add(overlays);
const dims = new Dimensions(C); overlays.add(dims.group);
const meas = new Measurer(() => metric); overlays.add(meas.group);

const hotspots = new THREE.Group(); overlays.add(hotspots);
for (const p of C.pontos) {
  const g = new THREE.Group(); g.position.set(p.pos[0], 0.015, p.pos[1]); g.userData.ponto = p.id;
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.235, 64).rotateX(-Math.PI / 2), ringMat);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.2, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, depthWrite: false }));
  const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 1.9, 16).translate(0, 0.95, 0), new THREE.MeshBasicMaterial({ visible: false }));
  hit.userData.ponto = p.id;
  // navegação: anel branco no piso e etiqueta escura com seta (cotas são douradas, medições marfim)
  const lab = sprite(`→  ${p.nome}`, { size: 40, bg: 'rgba(12,11,10,0.62)', border: 'rgba(255,255,255,0.8)', fg: '#ffffff' }, 0.13, 'nav'); lab.position.y = 0.32;
  g.add(ring, disc, hit, lab); hotspots.add(g);
}

// ---------- mapa de ambiente capturado da própria sala ----------
const cubeRT = new THREE.WebGLCubeRenderTarget(mobile ? 128 : 256, { type: THREE.HalfFloatType });
const cubeCam = new THREE.CubeCamera(0.05, 300, cubeRT); cubeCam.position.copy(probePos); scene.add(cubeCam);
const pmrem = new THREE.PMREMGenerator(renderer);
const envs = {};
function captureEnv(key) {
  overlays.visible = false;
  envs[key]?.dispose();
  scene.environment = envs.vazio?.texture || null;
  let rt = null;
  for (let pass = 0; pass < 2; pass++) { // 2 passes: a segunda já inclui a luz rebatida da primeira
    cubeCam.update(renderer, scene);
    const next = pmrem.fromCubemap(cubeRT.texture);
    if (rt) rt.dispose();
    rt = next; scene.environment = rt.texture;
  }
  envs[key] = rt; overlays.visible = true;
}
decor.visible = false; captureEnv('vazio');
decor.visible = true; captureEnv('decorado');
decor.visible = false; scene.environment = envs.vazio.texture;

// ---------- pós (AO) só no desktop ----------
let composer = null, gtao = null;
if (!mobile) {
  const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 });
  composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(innerWidth, innerHeight);
  composer.addPass(new RenderPass(scene, camera));
  gtao = new GTAOPass(scene, camera, innerWidth, innerHeight);
  gtao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.6, thickness: 1.2, scale: 1, samples: 16 });
  gtao.blendIntensity = 0.85;
  composer.addPass(gtao);
  composer.addPass(new OutputPass());
}

// ---------- estado ----------
// Com panoramas Cycles, só os pontos que têm panorama nas duas versões são navegáveis:
// o visitante nunca cai no modelo procedural no meio do tour.
const temPano = (id) => !!(C.panoramas[id]?.vazio && C.panoramas[id]?.decorado);
const modoPano = C.pontos.some((p) => temPano(p.id));
const navegavel = (id) => !modoPano || temPano(id);
const state = { ponto: navegavel(C.pontoInicial) ? C.pontoInicial : C.pontos.find((p) => navegavel(p.id)).id, config: 'vazio', yaw: 0, pitch: -0.04 };
function syncHotspots() { hotspots.children.forEach((h) => (h.visible = h.userData.ponto !== state.ponto && navegavel(h.userData.ponto) && !meas.active)); }
let xr = null; // atribuído na seção WebXR
function applyLook() { camera.rotation.set(state.pitch, state.yaw, 0, 'YXZ'); }

function fade(fn) {
  if (renderer.xr.isPresenting) { fn(); return; }
  const f = $('#fade'); f.classList.add('on');
  setTimeout(() => { fn(); requestAnimationFrame(() => requestAnimationFrame(() => f.classList.remove('on'))); }, 290); // 2 quadros: a textura nova já desenhada antes de clarear
}
let destino = null; // ponto para onde o visitante está indo: suas texturas não são liberadas
async function goTo(id, animate = true) {
  const p = C.pontos.find((q) => q.id === id); if (!p || !navegavel(id)) return;
  // o panorama de destino carrega antes do fade: o panorama atual fica na tela e o modelo 3D nunca aparece
  if (temPano(id) && id !== state.ponto) {
    destino = id;
    const pronta = urlPano(id, state.config);
    try { await loadPano(prontas.has(pronta) ? pronta : urlPano(id, state.config, false)); } catch { /* refreshPano trata */ }
    if (destino !== id) return; // outro clique chegou antes
  }
  const run = () => {
    destino = null;
    state.ponto = id;
    dolly.position.set(p.pos[0], 0, p.pos[1]);
    // como no Street View: ao andar pelos hotspots, a direção do olhar continua a mesma; o yaw do ponto vale só na abertura
    if (renderer.xr.isPresenting) { if (!animate) dolly.rotation.y = deg(p.yaw); xr.placeMenu(); }
    else { if (!animate) { state.yaw = deg(p.yaw); state.pitch = -0.04; } applyLook(); }
    syncHotspots();
    refreshPano().then(() => { limpar(); preCarregar(id); }); // o ponto anterior sai da GPU assim que o novo está na tela
  };
  animate ? fade(run) : run();
}
function setConfig(cfg) {
  if (cfg === state.config) return;
  const run = () => {
    state.config = cfg;
    decor.visible = cfg === 'decorado';
    scene.environment = envs[cfg].texture;
    document.querySelectorAll('#seg-config button').forEach((b) => b.classList.toggle('on', b.dataset.config === cfg));
    refreshPano(); xr?.refreshMenu();
  };
  // fade curto no desktop; instantâneo em VR. Posição, orientação e medições não mudam.
  fade(run);
}

// ---------- panoramas equirretangulares por ponto ----------
const panoSphere = new THREE.Mesh(new THREE.SphereGeometry(30, 96, 48).scale(-1, 1, 1), new THREE.MeshBasicMaterial({ toneMapped: false })); // escala −1: vista de dentro sem espelhar
panoSphere.visible = false; scene.add(panoSphere);
// Resolução adaptativa: 8K só com textura máxima ≥ 8192, fora do celular e com ≥ 4 GB de RAM (quando o navegador informa).
// ?res=4k ou ?res=8k força para testes (8K continua exigindo o limite de textura).
const maxAniso = renderer.capabilities.getMaxAnisotropy();
const maxTex = renderer.capabilities.maxTextureSize;
const resForcada = new URLSearchParams(location.search).get('res');
const usa8k = resForcada ? resForcada === '8k' && maxTex >= 8192 : !mobile && maxTex >= 8192 && (navigator.deviceMemory ?? 8) >= 4;
const urlPano = (id, cfg, alta = usa8k) => (alta && C.panoramas[id]?.[cfg + '8k']) || C.panoramas[id]?.[cfg] || '';

// JPEG decodificado fora da thread principal (ImageBitmap): o 8K não trava a tela ao chegar.
const bmpLoader = new THREE.ImageBitmapLoader(); bmpLoader.setOptions({ imageOrientation: 'flipY' });
const panoCache = new Map(), prontas = new Map(), bytesGPU = new Map();
function loadPano(url) { // uma promessa por arquivo; a textura sobe para a GPU na pré-carga, então a troca é instantânea
  if (!panoCache.has(url)) panoCache.set(url, bmpLoader.loadAsync(url).then((bmp) => {
    const t = new THREE.Texture(bmp); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso; t.needsUpdate = true;
    renderer.initTexture(t); // sRGB direto, sem tone mapping (material toneMapped: false)
    bytesGPU.set(url, bmp.width * bmp.height * 4 * 4 / 3); // RGBA8 + mipmaps
    t.userData.px = [bmp.width, bmp.height];
    bmp.close(); // shortcut: libera a cópia decodificada da RAM; se o contexto WebGL for perdido, é preciso recarregar a página
    prontas.set(url, t); return t;
  }, (e) => { panoCache.delete(url); throw e; })); // falha não fica em cache: nova tentativa na próxima troca
  return panoCache.get(url);
}
function liberar(url) { // tira da GPU uma textura que não está na tela
  const t = prontas.get(url); if (!t || panoSphere.material.map === t) return;
  t.dispose(); prontas.delete(url); panoCache.delete(url); bytesGPU.delete(url);
}
function mostrar(t, id) {
  panoSphere.material.map = t; panoSphere.material.needsUpdate = true;
  panoSphere.position.set(dolly.position.x, C.alturaOlhos, dolly.position.z);
  panoSphere.rotation.y = deg(C.panoramas[id].yaw || 0) - Math.PI / 2; // centro da equirretangular em −z
  panoSphere.visible = true; world.visible = false; // o modelo 3D fica só como camada invisível de medição
}
let pedido = 0;
function refreshPano() {
  const id = state.ponto, cfg = state.config, baixa = urlPano(id, cfg, false), alta = urlPano(id, cfg);
  if (!baixa) { panoSphere.visible = false; world.visible = true; return Promise.resolve(); }
  const meu = ++pedido, vale = (t) => { if (meu === pedido) mostrar(t, id); return t; };
  if (prontas.has(alta)) { vale(prontas.get(alta)); return Promise.resolve(); }
  // mostra a 4K e troca pela 8K quando ela chegar; se a 8K falhar, fica na 4K (nunca no modelo procedural)
  return loadPano(baixa).then((t) => {
    vale(t);
    if (alta !== baixa) loadPano(alta).then((t8) => { vale(t8); limpar(); }, () => console.warn('8K não carregou; mantendo 4K:', alta));
  }, () => { // único caso em que o modelo procedural aparece: arquivo 4K ausente ou corrompido
    if (meu !== pedido) return;
    panoSphere.visible = false; world.visible = true;
    toast('Panorama não encontrado; exibindo o modelo 3D'); console.warn('Panorama não carregou:', baixa);
  });
}
// Memória: na GPU só ficam as texturas do ponto atual (e do destino, durante a troca), as duas versões,
// e só a melhor resolução já pronta de cada uma. O resto sai da GPU.
function limpar() {
  const manter = new Set();
  for (const id of [state.ponto, destino]) for (const cfg of ['vazio', 'decorado']) {
    const alta = urlPano(id, cfg);
    manter.add(prontas.has(alta) ? alta : urlPano(id, cfg, false));
  }
  for (const url of [...prontas.keys()]) if (!manter.has(url)) liberar(url);
}
// Pré-carga em fila, só do ponto atual (um JPEG 8K por vez): 4K da outra versão, 8K da atual, 8K da outra.
// Dos outros pontos, só o 4K da versão atual vai para o cache HTTP (sem ocupar GPU), para a troca de ponto ser rápida.
async function preCarregar(id = state.ponto) {
  if (!temPano(id)) return;
  const outra = state.config === 'vazio' ? 'decorado' : 'vazio';
  const fila = usa8k ? [[outra, false], [state.config, true], [outra, true]] : [[outra, false]]; // celular: nunca baixa o 8K
  for (const [cfg, alta] of fila) {
    try { await loadPano(urlPano(id, cfg, alta)); } catch { console.warn('Pré-carga falhou:', urlPano(id, cfg, alta)); }
    if (state.ponto !== id) break; // o visitante mudou de ponto: para a fila deste
  }
  limpar();
  if (state.ponto === id) for (const p of C.pontos) if (p.id !== id && temPano(p.id)) fetch(urlPano(p.id, state.config, false)).catch(() => {});
}

// ---------- camada métrica GLB (LiDAR) ----------
const metricWire = new THREE.MeshBasicMaterial({ color: 0x55ffaa, wireframe: true, transparent: true, opacity: 0.35, side: THREE.DoubleSide }); // LiDAR pode vir com normais invertidas
const gltfLoader = new GLTFLoader();
function applyMetric(gltfScene) {
  const m = C.camadaMetrica, g = new THREE.Group(); g.name = 'camada-metrica-glb';
  gltfScene.scale.setScalar(m.escala);
  gltfScene.rotation.set(deg(m.rotacao[0]), deg(m.rotacao[1]), deg(m.rotacao[2]));
  gltfScene.position.set(...m.offset);
  gltfScene.traverse((o) => { if (o.isMesh) o.material = metricWire; });
  g.add(gltfScene); g.visible = metric.visible;
  scene.remove(metric); metric = g; scene.add(metric);
  toast('Camada métrica substituída pela malha importada');
}
if (C.camadaMetrica.source === 'glb' && C.camadaMetrica.url)
  gltfLoader.load(C.camadaMetrica.url, (g) => applyMetric(g.scene), undefined, (e) => { console.warn('GLB métrico não carregou', e); toast('Malha LiDAR não carregou; usando a camada procedural'); });
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', async (e) => {
  e.preventDefault();
  const f = [...e.dataTransfer.files].find((x) => /\.glb$/i.test(x.name)); if (!f) return;
  gltfLoader.parse(await f.arrayBuffer(), '', (g) => applyMetric(g.scene), (err) => { console.warn(err); toast('Arquivo GLB inválido'); });
});

// ---------- toast ----------
let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 1800); }

// ---------- seleção (desktop, toque e VR usam o mesmo caminho) ----------
function pick(raycaster) {
  // só os cilindros de alvo: sprites não podem ser testados sem câmera (raio de controle VR)
  const targets = hotspots.children.filter((h) => h.visible).map((h) => h.children.find((c) => c.userData.ponto));
  const hs = raycaster.intersectObjects(targets, false)[0];
  if (hs && !meas.active) { goTo(hs.object.userData.ponto); return; }
  if (meas.active) {
    const r = meas.click(raycaster);
    if (r === 'indisponivel') toast('Medição indisponível');
    if (r === 'medida') renderList();
    return;
  }
  if (hs) goTo(hs.object.userData.ponto);
}

// ---------- olhar por arraste (mouse e toque) ----------
const el = renderer.domElement, ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
let drag = null;
el.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, moved: 0, id: e.pointerId }; el.setPointerCapture(e.pointerId); });
el.addEventListener('pointermove', (e) => {
  if (drag && drag.id === e.pointerId) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
    const k = (camera.fov / 62) * (e.pointerType === 'touch' ? 0.006 : 0.0042);
    state.yaw += dx * k; state.pitch = THREE.MathUtils.clamp(state.pitch + dy * k, -1.35, 1.35); applyLook();
  } else if (meas.active) {
    ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera); meas.hover(ray);
  }
});
el.addEventListener('pointerup', (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  const click = drag.moved < 6; drag = null;
  if (!click) return;
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera); pick(ray);
});
el.addEventListener('pointercancel', () => (drag = null));
addEventListener('keydown', (e) => {
  if (e.target.closest('input,select,button')) return;
  const s = 0.06;
  if (e.key === 'ArrowLeft') state.yaw += s; else if (e.key === 'ArrowRight') state.yaw -= s;
  else if (e.key === 'ArrowUp') state.pitch = Math.min(1.35, state.pitch + s); else if (e.key === 'ArrowDown') state.pitch = Math.max(-1.35, state.pitch - s);
  else if (e.key === 'm' || e.key === 'M') { metric.visible = !metric.visible; toast(metric.visible ? 'Camada métrica visível' : 'Camada métrica oculta'); }
  else return;
  applyLook();
});

// ---------- interface ----------
const sel = $('#sel-ambiente');
for (const a of C.ambientes) {
  const o = document.createElement('option'); o.value = a.id;
  o.textContent = a.status === 'em-producao' ? `${a.nome} — em produção` : a.nome;
  o.disabled = a.status !== 'pronto'; o.selected = a.id === C.ambienteAtual; sel.appendChild(o);
}
sel.addEventListener('change', () => { sel.value = C.ambienteAtual; toast('Ambiente em produção'); });
document.querySelectorAll('#seg-config button').forEach((b) => b.addEventListener('click', () => setConfig(b.dataset.config)));

const panel = $('#dim-panel'), btnDim = $('#btn-dim');
// Fechar ou recolher o painel não apaga cotas nem medições; fechar só encerra o modo Medir.
btnDim.addEventListener('click', () => {
  panel.hidden = !panel.hidden; btnDim.setAttribute('aria-expanded', String(!panel.hidden));
  if (panel.hidden && meas.active) setMeasuring(false);
});
const btnRec = $('#btn-recolher');
btnRec.addEventListener('click', () => {
  const rec = panel.classList.toggle('recolhido'); btnRec.setAttribute('aria-expanded', String(!rec));
  btnRec.textContent = rec ? '+' : '–'; btnRec.title = rec ? 'Expandir painel' : 'Recolher painel (as medições continuam na tela)';
});
panel.querySelectorAll('input[data-cat]').forEach((cb) => cb.addEventListener('change', () => { dims.set(cb.dataset.cat, cb.checked); xr?.refreshMenu(); renderList(); }));
function syncDimChecks() { panel.querySelectorAll('input[data-cat]').forEach((cb) => (cb.checked = dims.on[cb.dataset.cat])); renderList(); }
function setMeasuring(v) {
  meas.setActive(v); $('#btn-medir').setAttribute('aria-pressed', String(v)); document.body.classList.toggle('measuring', v);
  $('#dim-hint').textContent = v ? 'Marque dois pontos. Arraste para olhar em volta.' : 'Ative Medir e marque dois pontos.';
  syncHotspots(); // durante a medição os pontos de navegação somem, para não teleportar por engano
  xr?.refreshMenu();
}
$('#btn-medir').addEventListener('click', () => setMeasuring(!meas.active));
document.querySelectorAll('#seg-modo button').forEach((b) => b.addEventListener('click', () => {
  meas.mode = b.dataset.modo; document.querySelectorAll('#seg-modo button').forEach((x) => x.classList.toggle('on', x === b));
}));
document.querySelectorAll('#seg-unid button').forEach((b) => b.addEventListener('click', () => {
  const u = b.dataset.unid; dims.setUnit(u); meas.setUnit(u); renderList();
  document.querySelectorAll('#seg-unid button').forEach((x) => x.classList.toggle('on', x === b));
}));
const MODO = { horizontal: 'Horizontal', vertical: 'Vertical', diagonal: 'Diagonal' };
function renderList() {
  const ol = $('#lista-medidas'); ol.innerHTML = '';
  for (const m of meas.list) {
    const li = document.createElement('li');
    li.innerHTML = `<span><b class="n">${m.id}</b> ${MODO[m.mode]}</span><strong>${fmt(m.dist, meas.unit)}</strong>`;
    const x = document.createElement('button'); x.textContent = '×'; x.setAttribute('aria-label', `Apagar medição ${m.id}`);
    x.addEventListener('click', () => { meas.remove(m.id); renderList(); });
    li.appendChild(x); ol.appendChild(li);
  }
  $('#btn-limpar').hidden = meas.list.length === 0;
  const n = meas.list.length, c = Object.values(dims.on).filter(Boolean).length;
  $('#dim-resumo').textContent = [c && `${c} cota${c > 1 ? 's' : ''}`, n && `${n} medida${n > 1 ? 's' : ''}`].filter(Boolean).join(' · ');
}
$('#btn-limpar').addEventListener('click', () => { meas.clear(); renderList(); });
renderList(); setMeasuring(false);

// ---------- WebXR ----------
xr = setupXR({
  renderer, scene, dolly, camera, pick, hover: (r) => meas.hover(r),
  buttons: [
    { label: 'Vazio', onSelect: () => setConfig('vazio'), isActive: () => state.config === 'vazio' },
    { label: 'Decorado', onSelect: () => setConfig('decorado'), isActive: () => state.config === 'decorado' },
    { label: 'Cotas', onSelect: () => { dims.setAll(!dims.anyOn()); syncDimChecks(); }, isActive: () => dims.anyOn() },
    { label: 'Medir', onSelect: () => setMeasuring(!meas.active), isActive: () => meas.active },
    { label: 'Limpar', onSelect: () => { meas.clear(); renderList(); } },
  ],
  onStart: () => { dolly.rotation.y = state.yaw; camera.rotation.set(0, 0, 0); },
  onEnd: () => { dolly.rotation.y = 0; camera.position.set(0, C.alturaOlhos, 0); applyLook(); onResize(); },
});
const btnVR = $('#btn-vr');
vrSupport().then((s) => {
  if (s === 'ok') return;
  btnVR.disabled = true;
  btnVR.title = { 'sem-https': 'VR exige HTTPS', 'sem-webxr': 'Navegador sem WebXR', 'sem-vr': 'Nenhum headset VR disponível' }[s];
});
btnVR.addEventListener('click', async () => {
  if (renderer.xr.isPresenting) { renderer.xr.getSession().end(); return; }
  try { await enterVR(renderer); } catch (e) { console.warn(e); toast('Não foi possível iniciar o VR'); }
});
renderer.xr.addEventListener('sessionstart', () => (btnVR.textContent = 'Sair do VR'));
renderer.xr.addEventListener('sessionend', () => (btnVR.textContent = 'Entrar em VR'));

// ---------- loop ----------
function onResize() {
  if (renderer.xr.isPresenting) return;
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer?.setSize(innerWidth, innerHeight); gtao?.setSize(innerWidth, innerHeight);
}
addEventListener('resize', onResize);
const camPos = new THREE.Vector3(), sPos = new THREE.Vector3();
function scaleLabels() {
  (renderer.xr.isPresenting ? renderer.xr.getCamera() : camera).getWorldPosition(camPos);
  overlays.traverseVisible((o) => {
    if (!o.isSprite || !o.userData.base) return;
    const k = THREE.MathUtils.clamp(o.getWorldPosition(sPos).distanceTo(camPos) / 3, 1, 2.4);
    o.scale.copy(o.userData.base).multiplyScalar(k);
  });
}
// Anti-sobreposição: medições > navegação > cotas; dentro do grupo, a mais próxima primeiro.
// Cada etiqueta de cota tenta o meio da linha e depois desliza ao longo dela; sem espaço livre, some até abrir espaço.
const PRIO = { medida: 0, nav: 1, cota: 2 }, SLIDE = [0.5, 0.32, 0.68, 0.18, 0.82];
const vA = new THREE.Vector3(), vB = new THREE.Vector3(), camR = new THREE.Vector3(), camU = new THREE.Vector3();
function declutter() {
  const labs = [];
  overlays.traverseVisible((o) => { if (o.isSprite && o.userData.kind) labs.push(o); });
  if (renderer.xr.isPresenting) { labs.forEach((s) => (s.material.opacity = 1)); return; } // shortcut: sem anti-sobreposição em VR; avaliar no headset
  camera.getWorldPosition(camPos);
  camR.setFromMatrixColumn(camera.matrixWorld, 0); camU.setFromMatrixColumn(camera.matrixWorld, 1);
  labs.sort((a, b) => PRIO[a.userData.kind] - PRIO[b.userData.kind] || a.getWorldPosition(vA).distanceTo(camPos) - b.getWorldPosition(vB).distanceTo(camPos));
  const W = innerWidth, H = innerHeight;
  const placed = [...document.querySelectorAll('.bar, .panel:not([hidden]), .brand, .seal')].map((e) => { // etiquetas não ficam sob a interface
    const r = e.getBoundingClientRect(); return { x0: r.left, x1: r.right, y0: r.top, y1: r.bottom };
  });
  const rectAt = (s, wp) => {
    vA.copy(wp).project(camera); if (vA.z > 1) return null; // atrás da câmera
    vB.copy(wp).addScaledVector(camR, s.scale.x / 2).addScaledVector(camU, s.scale.y / 2).project(camera);
    const cx = (vA.x + 1) * W / 2, cy = (1 - vA.y) * H / 2, hw = Math.abs(vB.x - vA.x) * W / 2 + 4, hh = Math.abs(vB.y - vA.y) * H / 2 + 3;
    return { x0: cx - hw, x1: cx + hw, y0: cy - hh, y1: cy + hh };
  };
  const free = (r) => r && placed.every((q) => r.x1 < q.x0 || r.x0 > q.x1 || r.y1 < q.y0 || r.y0 > q.y1);
  for (const s of labs) {
    const { a, b } = s.userData, parent = s.parent;
    let ok = null;
    for (const t of a ? SLIDE : [null]) {
      if (a) { s.position.lerpVectors(a, b, t); parent.updateMatrixWorld(); }
      const r = rectAt(s, s.getWorldPosition(sPos));
      if (free(r)) { ok = r; break; }
    }
    s.material.opacity = ok ? 1 : 0;
    if (ok) placed.push(ok); else if (a) s.position.lerpVectors(a, b, 0.5);
  }
}
// ?fps=1 mostra quadros por segundo no canto (teste no aparelho real; não aparece para o visitante)
const fpsEl = new URLSearchParams(location.search).has('fps') && document.body.appendChild(Object.assign(document.createElement('div'),
  { style: 'position:fixed;left:8px;top:8px;z-index:99;font:12px monospace;color:#fff;background:#0009;padding:4px 6px' }));
let fpsN = 0, fpsT = performance.now();
renderer.setAnimationLoop(() => {
  if (fpsEl && ++fpsN && performance.now() - fpsT >= 1000) {
    fpsEl.textContent = `${fpsN} fps · ${panoSphere.material.map?.userData.px?.[0] ?? '-'} px`; fpsN = 0; fpsT = performance.now();
  }
  xr.update();
  scaleLabels();
  declutter();
  // panorama: foto já finalizada, sem AO nem tone mapping do pós
  if (renderer.xr.isPresenting || !composer || panoSphere.visible) renderer.render(scene, camera);
  else composer.render();
});

goTo(state.ponto, false);
// a tela de carregamento só sai quando o panorama inicial está na GPU; as outras versões vêm em seguida
const t0Carga = performance.now();
await refreshPano();
const tempoCarga = { primeira_imagem_ms: Math.round(performance.now() - t0Carga) };
$('#loading').classList.add('done');
preCarregar().then(() => { tempoCarga.tudo_pronto_ms = Math.round(performance.now() - t0Carga); });

// ---------- utilitários de produção (prévias PNG, teste de panorama) ----------
async function capture(name, w = 1920, h = 1080, { semSobreposicoes = false } = {}) {
  const pr = renderer.getPixelRatio(), hsVis = hotspots.visible, ovVis = overlays.visible;
  hotspots.visible = false; if (semSobreposicoes) overlays.visible = false;
  renderer.setPixelRatio(1); renderer.setSize(w, h, false); composer?.setPixelRatio(1); composer?.setSize(w, h); gtao?.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  // mesmo caminho da tela: panorama sem pós-processamento (antes a captura passava o panorama pelo OutputPass/ACES)
  if (!composer || panoSphere.visible) renderer.render(scene, camera); else composer.render();
  const blob = await new Promise((r) => renderer.domElement.toBlob(r, 'image/png'));
  renderer.setPixelRatio(pr); composer?.setPixelRatio(pr); hotspots.visible = hsVis; overlays.visible = ovVis; onResize();
  const res = await fetch(`/__preview?name=${encodeURIComponent(name)}`, { method: 'POST', body: blob });
  return res.ok ? `previews/${name}.png (${Math.round(blob.size / 1024)} KB)` : `erro ${res.status}`;
}
window.__alvite = {
  THREE, scene, camera, renderer, state, C, goTo, setConfig, dims, meas, capture, toast,
  setPanorama(ponto, cfg, url) { C.panoramas[ponto][cfg] = url; C.panoramas[ponto][cfg + '8k'] = url; refreshPano(); },
  pano: () => ({ usa8k, maxTex, deviceMemory: navigator.deviceMemory, carga: tempoCarga, naGPU: [...prontas.keys()].map((u) => u.split('/').pop()),
    gpuMB: Math.round([...bytesGPU.values()].reduce((a, b) => a + b, 0) / 1048576), naTela: panoSphere.material.map?.userData.px }),
  setLook(yawDeg, pitchDeg = 0) { state.yaw = deg(yawDeg); state.pitch = deg(pitchDeg); applyLook(); },
  setPose(x, z, yawDeg, pitchDeg = 0) { dolly.position.set(x, 0, z); this.setLook(yawDeg, pitchDeg); },
};
