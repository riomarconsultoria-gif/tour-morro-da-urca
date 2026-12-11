// Arquitetura do Morro da Urca + varanda + sala vizinha, a partir de CONFIG.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as T from './textures.js';

const UP = new THREE.Vector3(0, 1, 0);
const V = (x, y, z) => new THREE.Vector3(x, y, z);

function boxGeo(w, h, d, cx, cy, cz, m) {
  const g = new THREE.BoxGeometry(w, h, d); g.translate(cx, cy, cz);
  if (m) g.applyMatrix4(m);
  return g;
}
function mesh(geo, mat, { cast = true, receive = true } = {}) {
  const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = receive; return m;
}
// Remove intervalos [a,b] de um segmento [s0,s1].
function subtract([s0, s1], cuts) {
  let segs = [[s0, s1]];
  for (const [a, b] of cuts) segs = segs.flatMap(([x0, x1]) => {
    if (b <= x0 || a >= x1) return [[x0, x1]];
    return [[x0, a], [b, x1]].filter(([p, q]) => q - p > 0.05);
  });
  return segs;
}

// Reflexo do piso com projeção em caixa: o cubemap capturado no centro da sala
// é corrigido pela posição do fragmento, então a janela reflete no lugar certo do taco.
export function boxProjectMaterial(mat, boxMin, boxMax, probePos) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.bpMin = { value: boxMin }; sh.uniforms.bpMax = { value: boxMax }; sh.uniforms.bpPos = { value: probePos };
    sh.vertexShader = 'varying vec3 vBpWorld;\n' + sh.vertexShader.replace('#include <worldpos_vertex>',
      '#include <worldpos_vertex>\nvBpWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    const chunk = THREE.ShaderChunk.envmap_physical_pars_fragment;
    if (!chunk.includes('reflectVec = inverseTransformDirection( reflectVec, viewMatrix );')) console.warn('box projection: trecho do shader não encontrado');
    sh.fragmentShader = `varying vec3 vBpWorld; uniform vec3 bpMin, bpMax, bpPos;
      vec3 bpCorrect(vec3 v) {
        vec3 rmax = (bpMax - vBpWorld) / v, rmin = (bpMin - vBpWorld) / v;
        vec3 r = vec3(v.x > 0.0 ? rmax.x : rmin.x, v.y > 0.0 ? rmax.y : rmin.y, v.z > 0.0 ? rmax.z : rmin.z);
        float t = min(min(r.x, r.y), r.z);
        return normalize(vBpWorld + v * t - bpPos);
      }\n` + sh.fragmentShader.replace('#include <envmap_physical_pars_fragment>',
      THREE.ShaderChunk.envmap_physical_pars_fragment.replace(
        'reflectVec = inverseTransformDirection( reflectVec, viewMatrix );',
        'reflectVec = bpCorrect( inverseTransformDirection( reflectVec, viewMatrix ) );'));
  };
  mat.customProgramCacheKey = () => 'boxproj';
}

export function buildRoom(C, { mobile = false } = {}) {
  const { largura: L, profundidade: P, peDireito: H, espParedeEntrada: tE, espParedeJanela: tJ } = C.sala;
  const zJan = -P / 2, zEnt = P / 2;
  const jan = C.aberturas.janela, ent = C.aberturas.entrada, ac = C.acabamentos;

  const root = new THREE.Group(); root.name = 'arquitetura';
  const metric = new THREE.Group(); metric.name = 'camada-metrica-procedural';
  const outdoor = new THREE.Group(); outdoor.name = 'varanda';
  const neighbor = new THREE.Group(); neighbor.name = 'sala-vizinha';
  root.add(outdoor, neighbor);

  // ---------- materiais PBR ----------
  const pq = T.parquet(mobile ? 1024 : 2048);
  const plaster = T.plaster();
  const paint = new THREE.MeshStandardMaterial({ color: 0xf2efe9, roughness: 0.9, bumpMap: plaster, bumpScale: 0.25 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xf6f4ef, roughness: 0.38 }); // esmalte acetinado
  const floorMat = new THREE.MeshPhysicalMaterial({
    map: pq.map, roughnessMap: pq.roughnessMap, bumpMap: pq.bumpMap, bumpScale: 0.6, roughness: 1,
    clearcoat: 0.65, clearcoatRoughness: 0.07, envMapIntensity: 1,
  });
  const darkWood = new THREE.MeshPhysicalMaterial({ map: T.wood([84, 42, 26], 1024, 3), roughness: 0.42, clearcoat: 0.4, clearcoatRoughness: 0.2 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xc8a050, metalness: 1, roughness: 0.28 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: 0.02, transparent: true, opacity: 0.1, envMapIntensity: 1.4, depthWrite: false });
  const darkGrey = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.8 });
  const metricMat = new THREE.MeshBasicMaterial({ color: 0x00ff88, wireframe: true, transparent: true, opacity: 0.35, side: THREE.DoubleSide });

  // ---------- piso e teto ----------
  const floorGeo = new THREE.PlaneGeometry(L, P + tE).rotateX(-Math.PI / 2).translate(0, 0, tE / 2);
  const floor = mesh(floorGeo, floorMat, { cast: false });
  pq.map.repeat.set(L / pq.tile, (P + tE) / pq.tile);
  for (const t of [pq.roughnessMap, pq.bumpMap]) t.repeat.copy(pq.map.repeat);
  root.add(floor);
  const ceilGeo = new THREE.PlaneGeometry(L, P).rotateX(Math.PI / 2).translate(0, H, 0);
  const ceil = mesh(ceilGeo, paint); ceil.material = paint; root.add(ceil);
  metric.add(new THREE.Mesh(floorGeo, metricMat), new THREE.Mesh(ceilGeo, metricMat));

  // ---------- paredes ----------
  const doorHole = { x0: -ent.largura / 2 - 0.03, x1: ent.largura / 2 + 0.03, y0: 0, y1: ent.altura + 0.03 };
  const winHole = { x0: -jan.largura / 2, x1: jan.largura / 2, y0: jan.peitoril, y1: jan.topo };
  const walls = [
    { id: 'janela', o: V(0, 0, zJan), dx: V(1, 0, 0), n: V(0, 0, 1), len: L, holes: [winHole], cas: jan.guarnicao[0] + jan.guarnicao[1] },
    { id: 'entrada', o: V(0, 0, zEnt), dx: V(-1, 0, 0), n: V(0, 0, -1), len: L, holes: [doorHole], cas: ent.guarnicao },
    { id: 'esquerda', o: V(-L / 2, 0, 0), dx: V(0, 0, -1), n: V(1, 0, 0), len: P, holes: [] },
    { id: 'direita', o: V(L / 2, 0, 0), dx: V(0, 0, 1), n: V(-1, 0, 0), len: P, holes: [] },
  ];
  const trimGeos = [];
  for (const w of walls) {
    w.m = new THREE.Matrix4().makeBasis(w.dx, UP, w.n).setPosition(w.o);
    const h = w.len / 2, s = new THREE.Shape();
    const floorHole = w.holes.find((o) => o.y0 <= 0.001);
    s.moveTo(-h, 0);
    if (floorHole) { s.lineTo(floorHole.x0, 0); s.lineTo(floorHole.x0, floorHole.y1); s.lineTo(floorHole.x1, floorHole.y1); s.lineTo(floorHole.x1, 0); }
    s.lineTo(h, 0); s.lineTo(h, H); s.lineTo(-h, H); s.lineTo(-h, 0);
    for (const o of w.holes) if (o !== floorHole) {
      const p = new THREE.Path(); p.moveTo(o.x0, o.y0); p.lineTo(o.x0, o.y1); p.lineTo(o.x1, o.y1); p.lineTo(o.x1, o.y0); p.lineTo(o.x0, o.y0); s.holes.push(p);
    }
    const g = new THREE.ShapeGeometry(s); g.applyMatrix4(w.m);
    const wm = mesh(g, paint); wm.material = paint.clone(); wm.material.shadowSide = THREE.DoubleSide; wm.name = 'parede-' + w.id;
    root.add(wm); metric.add(new THREE.Mesh(g, metricMat));

    // zonas ocupadas por aberturas + guarnições (no eixo local x)
    const cuts = w.holes.map((o) => [o.x0 - (w.cas || 0) - 0.02, o.x1 + (w.cas || 0) + 0.02]);
    const full = [-h, h];
    // rodapé
    for (const [a, b] of subtract(full, w.holes.filter((o) => o.y0 <= 0.001).map((o) => [o.x0 - w.cas, o.x1 + w.cas])))
      trimGeos.push(boxGeo(b - a, ac.rodape, 0.018, (a + b) / 2, ac.rodape / 2, 0.009, w.m), boxGeo(b - a, 0.02, 0.026, (a + b) / 2, ac.rodape - 0.01, 0.013, w.m));
    // rodameio
    for (const [a, b] of subtract(full, cuts))
      trimGeos.push(boxGeo(b - a, 0.055, 0.022, (a + b) / 2, ac.rodameio, 0.011, w.m), boxGeo(b - a, 0.02, 0.034, (a + b) / 2, ac.rodameio + 0.02, 0.017, w.m));
    // sanca simples em degraus
    const sc = ac.sanca;
    trimGeos.push(boxGeo(w.len, sc, 0.025, 0, H - sc / 2, 0.0125, w.m), boxGeo(w.len, sc * 0.55, 0.06, 0, H - sc * 0.275, 0.03, w.m), boxGeo(w.len, sc * 0.22, 0.1, 0, H - sc * 0.11, 0.05, w.m));
    // boiserie: quadros de moldura acima e abaixo do rodameio
    const rows = [[ac.rodape + 0.1, ac.rodameio - 0.12], [ac.rodameio + 0.16, H - sc - 0.2]];
    const inner = [-h + 0.16, h - 0.16];
    for (const [y0, y1] of rows) for (const [a, b] of subtract(inner, cuts.map(([p, q]) => [p - 0.1, q + 0.1]))) {
      const len = b - a, gap = 0.14, n = Math.max(1, Math.round((len + gap) / (1.05 + gap))), pw = (len - (n - 1) * gap) / n;
      if (pw < 0.25) continue;
      for (let i = 0; i < n; i++) {
        const x0 = a + i * (pw + gap), x1 = x0 + pw, mw = 0.028, md = 0.01, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; // moldura rasa, como a boiserie discreta das fotos
        trimGeos.push(
          boxGeo(pw, mw, md, cx, y0 + mw / 2, md / 2, w.m), boxGeo(pw, mw, md, cx, y1 - mw / 2, md / 2, w.m),
          boxGeo(mw, y1 - y0 - 2 * mw, md, x0 + mw / 2, cy, md / 2, w.m), boxGeo(mw, y1 - y0 - 2 * mw, md, x1 - mw / 2, cy, md / 2, w.m),
          // filete interno, dá a leitura de moldura perfilada
          boxGeo(pw - 0.09, 0.012, 0.008, cx, y0 + 0.05, 0.004, w.m), boxGeo(pw - 0.09, 0.012, 0.008, cx, y1 - 0.05, 0.004, w.m),
          boxGeo(0.012, y1 - y0 - 0.112, 0.008, x0 + 0.05, cy, 0.004, w.m), boxGeo(0.012, y1 - y0 - 0.112, 0.008, x1 - 0.05, cy, 0.004, w.m));
      }
    }
  }

  // ---------- janela ----------
  const wJ = walls[0].m, jh = jan.largura / 2, [g1, g2] = jan.guarnicao;
  // guarnição escalonada (lados e topo) + peitoril interno e avental
  for (const sgn of [-1, 1]) {
    trimGeos.push(boxGeo(g1 + g2, jan.topo - jan.peitoril + g1 + g2 - 0.04, 0.02, sgn * (jh + (g1 + g2) / 2), (jan.topo + g1 + g2 + jan.peitoril - 0.04) / 2, 0.01, wJ));
    trimGeos.push(boxGeo(g2, jan.topo - jan.peitoril + g2 - 0.04, 0.04, sgn * (jh + g2 / 2), (jan.topo + g2 + jan.peitoril - 0.04) / 2, 0.02, wJ));
  }
  trimGeos.push(boxGeo(jan.largura + 2 * (g1 + g2), g1 + g2, 0.02, 0, jan.topo + (g1 + g2) / 2, 0.01, wJ));
  trimGeos.push(boxGeo(jan.largura + 2 * g2, g2, 0.04, 0, jan.topo + g2 / 2, 0.02, wJ));
  trimGeos.push(boxGeo(jan.largura + 0.36, 0.035, tJ + 0.07, 0, jan.peitoril - 0.0175, 0.07 - (tJ + 0.07) / 2, wJ)); // peitoril
  trimGeos.push(boxGeo(jan.largura + 0.2, 0.12, 0.02, 0, jan.peitoril - 0.095, 0.01, wJ)); // avental
  // revestimento do vão (espessura da parede)
  const rev = [
    boxGeo(0.02, jan.topo - jan.peitoril, tJ, -jh - 0.01, (jan.topo + jan.peitoril) / 2, -tJ / 2, wJ),
    boxGeo(0.02, jan.topo - jan.peitoril, tJ, jh + 0.01, (jan.topo + jan.peitoril) / 2, -tJ / 2, wJ),
    boxGeo(jan.largura, 0.02, tJ, 0, jan.topo + 0.01, -tJ / 2, wJ),
  ];
  trimGeos.push(...rev);
  for (const g of rev) metric.add(new THREE.Mesh(g, metricMat));
  metric.add(new THREE.Mesh(boxGeo(jan.largura + 0.36, 0.035, tJ + 0.07, 0, jan.peitoril - 0.0175, 0.07 - (tJ + 0.07) / 2, wJ), metricMat));

  // caixilho branco no meio da espessura
  const zc = -tJ * 0.45, fw = 0.07, yT = jan.topo - jan.bandeira;
  const sash = [];
  sash.push(boxGeo(jan.largura, fw, 0.08, 0, jan.peitoril + fw / 2, zc), boxGeo(jan.largura, fw, 0.08, 0, jan.topo - fw / 2, zc));
  sash.push(boxGeo(fw, jan.topo - jan.peitoril, 0.08, -jh + fw / 2, (jan.topo + jan.peitoril) / 2, zc), boxGeo(fw, jan.topo - jan.peitoril, 0.08, jh - fw / 2, (jan.topo + jan.peitoril) / 2, zc));
  sash.push(boxGeo(jan.largura, 0.06, 0.08, 0, yT, zc)); // travessa da bandeira
  // bandeira: treliça de arcos semicirculares entrelaçados
  const innerW = jan.largura - 2 * fw, k = 10, R = innerW / k, yb = yT + 0.03;
  for (let i = 1; i < k; i++) {
    const tor = new THREE.TorusGeometry(R, 0.011, 6, 40, Math.PI); tor.translate(-innerW / 2 + i * R, yb, zc);
    sash.push(tor);
  }
  sash.push(boxGeo(innerW, 0.018, 0.03, 0, yb + R * 0.5, zc)); // fio horizontal discreto
  const sashGeo = mergeGeometries(sash.map((g) => { if (!g.index) return g; return g.toNonIndexed(); }).map((g) => g.applyMatrix4(wJ)), false);
  root.add(mesh(sashGeo, trim));
  // vidros fixos
  const gl1 = new THREE.Mesh(new THREE.PlaneGeometry(innerW, yT - jan.peitoril - fw).translate(0, (yT + jan.peitoril + fw) / 2, zJan + zc), glass); // vidro fixo único, como na foto
  const gl2 = new THREE.Mesh(new THREE.PlaneGeometry(innerW, jan.bandeira - fw - 0.03).translate(0, yT + (jan.bandeira - fw) / 2, zJan + zc), glass);
  root.add(gl1, gl2);

  // ---------- porta de entrada ----------
  const wE = walls[1].m, eh = ent.largura / 2, b = ent.batente, gc = ent.guarnicao;
  const doorParts = [];
  for (const face of [0, -tE]) {
    const dz = face === 0 ? 0.02 : -0.02, zz = face + dz;
    for (const sgn of [-1, 1]) doorParts.push(boxGeo(gc, ent.altura + gc, 0.04, sgn * (eh + 0.03 + gc / 2), (ent.altura + gc) / 2, zz, wE));
    doorParts.push(boxGeo(ent.largura + 0.06 + 2 * gc, gc, 0.04, 0, ent.altura + 0.03 + gc / 2, zz, wE));
  }
  // batente grosso (revestimento do vão)
  doorParts.push(boxGeo(0.03, ent.altura + 0.03, tE, -eh - 0.015, (ent.altura + 0.03) / 2, -tE / 2, wE));
  doorParts.push(boxGeo(0.03, ent.altura + 0.03, tE, eh + 0.015, (ent.altura + 0.03) / 2, -tE / 2, wE));
  doorParts.push(boxGeo(ent.largura + 0.06, 0.03, tE, 0, ent.altura + 0.015, -tE / 2, wE));
  doorParts.push(boxGeo(0.06, ent.altura - 0.05, 0.05, -eh + 0.03, ent.altura / 2, -tE + 0.03, wE), boxGeo(0.06, ent.altura - 0.05, 0.05, eh - 0.03, ent.altura / 2, -tE + 0.03, wE)); // batente de encosto
  root.add(mesh(mergeGeometries(doorParts), darkWood));
  for (const g of doorParts.slice(-5, -2)) metric.add(new THREE.Mesh(g, metricMat));
  // folhas abertas a 90° para dentro da sala vizinha
  for (const sgn of [-1, 1]) {
    const lw2 = eh, lh2 = ent.altura - 0.01, th = 0.05;
    const parts = [boxGeo(th, lh2, lw2, 0, lh2 / 2, lw2 / 2)];
    for (const side of [-1, 1]) for (const [y0, y1] of [[0.25, 1.15], [1.35, lh2 - 0.2]]) {
      parts.push(boxGeo(0.012, y1 - y0, lw2 - 0.36, side * (th / 2 + 0.006), (y0 + y1) / 2, lw2 / 2));
    }
    const door = mesh(mergeGeometries(parts), darkWood);
    door.position.set(sgn * (eh - 0.03), 0, zEnt + tE);
    neighbor.add(door);
    const handle = new THREE.Group();
    handle.add(mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.012, 24).rotateZ(Math.PI / 2), brass));
    handle.add(mesh(new THREE.BoxGeometry(0.02, 0.022, 0.13).translate(0.03, 0, -0.06), brass));
    handle.position.set(sgn * (eh - 0.03) - sgn * (th / 2 + 0.006), 1.05, zEnt + tE + lw2 - 0.09);
    handle.scale.x = -sgn;
    neighbor.add(handle);
  }

  // ---------- grelha de ar, tomadas, ponto de luz ----------
  const wD = walls[3].m, gA = ac.grelhaAr;
  const grill = [boxGeo(gA.largura + 0.04, gA.altura + 0.04, 0.012, gA.z, gA.y, 0.006, wD)];
  for (let i = 0; i < 7; i++) grill.push(boxGeo(gA.largura, 0.008, 0.018, gA.z, gA.y - gA.altura / 2 + 0.02 + i * (gA.altura - 0.04) / 6, 0.016, wD));
  root.add(mesh(boxGeo(gA.largura, gA.altura, 0.004, gA.z, gA.y, 0.013, wD), darkGrey, { cast: false }));
  trimGeos.push(...grill);
  for (const t of ac.tomadas) {
    const w = walls.find((q) => q.id === t.parede), lx = t.parede === 'esquerda' ? -t.z : t.parede === 'direita' ? t.z : t.parede === 'entrada' ? -t.x : t.x;
    trimGeos.push(boxGeo(0.08, 0.12, 0.01, lx, 0.32, 0.005, w.m));
    root.add(mesh(boxGeo(0.028, 0.028, 0.004, lx, 0.32, 0.011, w.m), darkGrey, { cast: false }));
  }
  root.add(mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.025, 40).translate(0, H - 0.0125, 0), trim));
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, emissive: 0xfff3e0, emissiveIntensity: 0.2 });
  root.add(mesh(new THREE.SphereGeometry(0.13, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI).translate(0, H - 0.025, 0), bulbMat));

  root.add(mesh(mergeGeometries(trimGeos.map((g) => (g.index ? g.toNonIndexed() : g))), trim));

  // ---------- sala vizinha ----------
  const nz0 = zEnt + tE, nd = 4.5, nw = 6.2;
  const nFloor = new THREE.PlaneGeometry(nw, nd).rotateX(-Math.PI / 2).translate(0, 0, nz0 + nd / 2);
  neighbor.add(mesh(nFloor, floorMat, { cast: false }));
  neighbor.add(mesh(new THREE.PlaneGeometry(nw, nd).rotateX(Math.PI / 2).translate(0, H, nz0 + nd / 2), paint));
  neighbor.add(mesh(new THREE.PlaneGeometry(nw, H).rotateY(Math.PI).translate(0, H / 2, nz0 + nd), paint));
  neighbor.add(mesh(new THREE.PlaneGeometry(nd, H).rotateY(Math.PI / 2).translate(-nw / 2, H / 2, nz0 + nd / 2), paint));
  neighbor.add(mesh(new THREE.PlaneGeometry(nd, H).rotateY(-Math.PI / 2).translate(nw / 2, H / 2, nz0 + nd / 2), paint));
  const back = new THREE.Shape(); back.moveTo(-nw / 2, 0); back.lineTo(doorHole.x0, 0); back.lineTo(doorHole.x0, doorHole.y1); back.lineTo(doorHole.x1, doorHole.y1); back.lineTo(doorHole.x1, 0); back.lineTo(nw / 2, 0); back.lineTo(nw / 2, H); back.lineTo(-nw / 2, H);
  neighbor.add(mesh(new THREE.ShapeGeometry(back).translate(0, 0, nz0), paint));
  neighbor.add(mesh(boxGeo(nw, 0.15, 0.018, 0, 0.075, nz0 + nd - 0.009), trim), mesh(boxGeo(nd, 0.15, 0.018, 0, 0.075, 0).rotateY(Math.PI / 2).translate(-nw / 2 + 0.009, 0, nz0 + nd / 2), trim), mesh(boxGeo(nd, 0.15, 0.018, 0, 0.075, 0).rotateY(Math.PI / 2).translate(nw / 2 - 0.009, 0, nz0 + nd / 2), trim));
  // arandelas-lanterna de latão dos dois lados do vão
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff1d6, emissive: 0xffd9a0, emissiveIntensity: 2.2 });
  const lanternGlass = new THREE.MeshPhysicalMaterial({ color: 0xfff6e6, roughness: 0.15, transparent: true, opacity: 0.35, depthWrite: false });
  for (const sgn of [-1, 1]) {
    const lan = new THREE.Group();
    lan.add(mesh(new THREE.BoxGeometry(0.12, 0.2, 0.025), brass));
    lan.add(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.16).rotateX(Math.PI / 2).translate(0, 0.02, 0.09), brass));
    const cage = [];
    for (const [x, z] of [[-0.07, -0.07], [0.07, -0.07], [-0.07, 0.07], [0.07, 0.07]]) cage.push(boxGeo(0.012, 0.3, 0.012, x, 0, z));
    cage.push(boxGeo(0.17, 0.02, 0.17, 0, 0.16, 0), boxGeo(0.16, 0.02, 0.16, 0, -0.15, 0), new THREE.ConeGeometry(0.11, 0.09, 4).rotateY(Math.PI / 4).translate(0, 0.21, 0).toNonIndexed());
    const cg = mergeGeometries(cage.map((g) => (g.index ? g.toNonIndexed() : g))); cg.translate(0, 0, 0.17);
    lan.add(mesh(cg, brass));
    lan.add(new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.28, 0.13).translate(0, 0, 0.17), lanternGlass));
    lan.add(new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 8).translate(0, -0.02, 0.17), lampMat));
    const pl = new THREE.PointLight(0xffc98a, 1.6, 4.5, 2); pl.position.set(0, -0.02, 0.17); lan.add(pl);
    lan.position.set(sgn * (eh + 0.55), 2.05, nz0 + 0.013);
    neighbor.add(lan);
  }

  // ---------- varanda ----------
  const vz0 = zJan - tJ, vd = 4.3, vw = 15;
  const stoneTex = T.stone(); stoneTex.repeat.set(vw / 1.2, vd / 1.2);
  const stoneMat = new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.78 });
  outdoor.add(mesh(new THREE.PlaneGeometry(vw, vd).rotateX(-Math.PI / 2).translate(0, -0.03, vz0 - vd / 2), stoneMat, { cast: false }));
  const extWall = new THREE.Shape(); extWall.moveTo(-vw / 2, -0.03); extWall.lineTo(vw / 2, -0.03); extWall.lineTo(vw / 2, H + 0.6); extWall.lineTo(-vw / 2, H + 0.6);
  const eh2 = new THREE.Path(); eh2.moveTo(winHole.x0, winHole.y0); eh2.lineTo(winHole.x0, winHole.y1); eh2.lineTo(winHole.x1, winHole.y1); eh2.lineTo(winHole.x1, winHole.y0); extWall.holes.push(eh2);
  const ew = mesh(new THREE.ShapeGeometry(extWall).rotateY(Math.PI).translate(0, 0, vz0), new THREE.MeshStandardMaterial({ color: 0xece6da, roughness: 0.9 }));
  outdoor.add(ew);
  // guarda-corpo de balaústres bojudos cor de pedra
  const balMat = new THREE.MeshStandardMaterial({ color: 0xd6c09a, roughness: 0.85, map: T.stone(256, 1) });
  const zB = vz0 - vd + 0.25;
  outdoor.add(mesh(boxGeo(vw, 0.16, 0.32, 0, 0.08, zB), balMat), mesh(boxGeo(vw, 0.1, 0.34, 0, 0.98, zB), balMat), mesh(boxGeo(vw, 0.05, 0.28, 0, 0.92, zB), balMat));
  const prof = [[0.0, 0.0], [0.07, 0.0], [0.07, 0.04], [0.05, 0.06], [0.045, 0.1], [0.075, 0.2], [0.08, 0.28], [0.06, 0.4], [0.035, 0.52], [0.03, 0.56], [0.05, 0.6], [0.05, 0.64], [0.065, 0.66], [0.065, 0.7], [0, 0.7]].map(([r, y]) => new THREE.Vector2(r, y));
  const balGeo = new THREE.LatheGeometry(prof, 20);
  const nBal = Math.floor(vw / 0.22);
  const bal = new THREE.InstancedMesh(balGeo, balMat, nBal); bal.castShadow = bal.receiveShadow = true;
  const mtx = new THREE.Matrix4();
  for (let i = 0; i < nBal; i++) bal.setMatrixAt(i, mtx.makeTranslation(-vw / 2 + 0.11 + i * 0.22, 0.16, zB));
  outdoor.add(bal);
  for (let x = -vw / 2 + 0.2; x <= vw / 2; x += 3.2) outdoor.add(mesh(boxGeo(0.34, 1.05, 0.38, x, 0.525, zB), balMat));
  // pérgola de vigas brancas com cobertura translúcida
  const pergW = new THREE.MeshStandardMaterial({ color: 0xf3f1ec, roughness: 0.55 });
  const perg = [boxGeo(vw, 0.24, 0.14, 0, H + 0.1, zB + 0.1)];
  for (let x = -vw / 2 + 0.3; x <= vw / 2; x += 0.75) perg.push(boxGeo(0.08, 0.2, vd + 0.4, x, H + 0.32, vz0 - vd / 2 + 0.1));
  for (const x of [-6.5, 6.5]) perg.push(boxGeo(0.22, H + 0.2, 0.22, x, (H + 0.2) / 2, zB + 0.1));
  outdoor.add(mesh(mergeGeometries(perg), pergW));
  const cover = new THREE.Mesh(new THREE.PlaneGeometry(vw, vd + 0.4).rotateX(Math.PI / 2).translate(0, H + 0.43, vz0 - vd / 2 + 0.1),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }));
  outdoor.add(cover);
  // vista distante
  const vt = T.vista(mobile ? 2048 : 4096); vt.repeat.x = -1;
  const hc = 80, theta = THREE.MathUtils.degToRad(200);
  const sky = new THREE.Mesh(new THREE.CylinderGeometry(120, 120, hc, 96, 1, true, Math.PI - theta / 2, theta),
    new THREE.MeshBasicMaterial({ map: vt, side: THREE.BackSide, color: new THREE.Color(1.25, 1.25, 1.25), fog: false })); // abaixo de ~1,3 a vista não estoura e o Pão continua legível, como no render Cycles
  sky.position.set(0, 1.6 + 0.1 * hc, zJan);
  sky.name = 'vista-externa';
  outdoor.add(sky);

  return {
    root, metric, floorMat, windowCenter: V(0, (jan.peitoril + jan.topo) / 2, zJan - 0.02),
    windowSize: [jan.largura, jan.topo - jan.peitoril],
    bounds: { min: V(-L / 2, 0, zJan), max: V(L / 2, H, zEnt) },
  };
}
