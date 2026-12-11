// Decoração do casamento (grupo separado): mesa de doces, bolo, compoteiras, cascata de flores,
// mesas laterais caneladas, palmeiras kentia, orquídeas e tapete claro.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as T from './textures.js';

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const jitter = (a) => (rnd() - 0.5) * 2 * a;
const UP = new THREE.Vector3(0, 1, 0);

function shadow(m) { m.castShadow = m.receiveShadow = true; return m; }

// Instâncias com posição/escala/cor individuais.
function instanced(geo, mat, items) {
  const im = new THREE.InstancedMesh(geo, mat, items.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), c = new THREE.Color();
  items.forEach((it, i) => {
    e.set(it.rx ?? jitter(0.6), it.ry ?? rnd() * 6.28, it.rz ?? jitter(0.6));
    q.setFromEuler(e); s.setScalar(it.s); if (it.sy) s.y *= it.sy;
    m.compose(new THREE.Vector3(...it.p), q, s); im.setMatrixAt(i, m);
    if (it.c) im.setColorAt(i, c.set(it.c));
  });
  return shadow(im);
}

// Botão de rosa: pétalas em camadas (lathe ondulado) — lê como rosa a 2–5 m.
function roseGeometry() {
  const parts = [];
  for (let layer = 0; layer < 3; layer++) {
    const r = 0.45 + layer * 0.28, h = 0.9 - layer * 0.18, pts = [];
    for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push(new THREE.Vector2(r * Math.sin(t * Math.PI * 0.62) * (1 + 0.12 * layer), h * t - 0.15 * layer)); }
    const g = new THREE.LatheGeometry(pts, 14 + layer * 4, layer * 0.7, Math.PI * 2);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) { const a = Math.atan2(pos.getZ(i), pos.getX(i)), w = 1 + 0.12 * Math.sin(a * (5 + layer)); pos.setX(i, pos.getX(i) * w); pos.setZ(i, pos.getZ(i) * w); }
    g.computeVertexNormals(); parts.push(g);
  }
  parts.push(new THREE.SphereGeometry(0.62, 16, 10).scale(1, 0.75, 1).translate(0, 0.2, 0)); // miolo fechado
  return mergeGeometries(parts).scale(0.05, 0.05, 0.05);
}

export function buildDecor(C) {
  const D = C.decoracao, g = new THREE.Group(); g.name = 'decoracao';
  const honey = new THREE.MeshPhysicalMaterial({ map: T.wood([196, 136, 72], 1024, 9), roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.3 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xd8b25a, metalness: 1, roughness: 0.22 });
  const fondant = new THREE.MeshPhysicalMaterial({ color: 0xfbf8f2, roughness: 0.55, sheen: 0.5, sheenColor: new THREE.Color(0xffffff) });
  const petal = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65, side: THREE.DoubleSide });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x3d6230, roughness: 0.6, side: THREE.DoubleSide });
  const acrylic = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.03, transparent: true, opacity: 0.18, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide });
  const choco = new THREE.MeshStandardMaterial({ color: 0x3b2116, roughness: 0.75 });
  const potMat = new THREE.MeshPhysicalMaterial({ color: 0x222221, roughness: 0.32, clearcoat: 0.6 });

  // ---------- base canelada (instâncias de meia-cana) ----------
  const flute = new THREE.CylinderGeometry(0.022, 0.022, 1, 10);
  function flutedBox(w, d, h, x, z) {
    const items = [];
    const core = shadow(new THREE.Mesh(new THREE.BoxGeometry(w - 0.044, h, d - 0.044).translate(x, h / 2, z), honey)); g.add(core);
    for (let u = -w / 2 + 0.03; u <= w / 2 - 0.02; u += 0.046) for (const sz of [-1, 1]) items.push({ p: [x + u, h / 2, z + sz * (d / 2 - 0.022)], s: 1, sy: 1 });
    for (let v = -d / 2 + 0.07; v <= d / 2 - 0.06; v += 0.046) for (const sx of [-1, 1]) items.push({ p: [x + sx * (w / 2 - 0.022), h / 2, z + v], s: 1 });
    const im = new THREE.InstancedMesh(flute, honey, items.length), m = new THREE.Matrix4();
    items.forEach((it, i) => im.setMatrixAt(i, m.makeScale(1, h, 1).setPosition(...it.p)));
    g.add(shadow(im));
  }
  function flutedRound(r, h, x, z) {
    g.add(shadow(new THREE.Mesh(new THREE.CylinderGeometry(r - 0.02, r - 0.02, h, 48).translate(x, h / 2, z), honey)));
    const n = Math.round((2 * Math.PI * r) / 0.046), im = new THREE.InstancedMesh(flute, honey, n), m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; im.setMatrixAt(i, m.makeScale(1, h, 1).setPosition(x + Math.cos(a) * (r - 0.02), h / 2, z + Math.sin(a) * (r - 0.02))); }
    g.add(shadow(im));
  }

  // ---------- tapete ----------
  const rugTex = T.rug(); rugTex.repeat.set(D.tapete.comp / 1.5, D.tapete.prof / 1.5);
  const rug = new THREE.Mesh(new THREE.BoxGeometry(D.tapete.comp, 0.012, D.tapete.prof).translate(D.tapete.pos[0], 0.006, D.tapete.pos[1]),
    new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.96 }));
  rug.receiveShadow = true; g.add(rug);
  const fy = 0.012; // altura do tapete

  // ---------- mesa de doces ----------
  const M = D.mesaDoces, [mx, mz] = M.pos, top = fy + M.alt;
  flutedBox(M.comp - 0.12, M.prof - 0.1, M.alt - 0.05, mx, mz);
  g.children.slice(-2).forEach((o) => (o.position.y += fy));
  g.add(shadow(new THREE.Mesh(new THREE.BoxGeometry(M.comp, 0.05, M.prof).translate(mx, top - 0.025, mz), honey)));

  // bolo branco de 4 andares sobre suporte dourado
  const B = D.bolo, cakeZ = mz - 0.05;
  g.add(shadow(new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.16, 0], [0.16, 0.012], [0.05, 0.03], [0.035, 0.1], [0.24, 0.115], [0.24, 0.13], [0, 0.13]].map(([r, y]) => new THREE.Vector2(r, y)), 48).translate(mx, top, cakeZ), gold)));
  let y = top + 0.13;
  const sugar = [];
  B.raios.forEach((r, i) => {
    const h = B.alturaAndar - i * 0.01;
    g.add(shadow(new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 64).translate(mx, y + h / 2, cakeZ), fondant)));
    g.add(new THREE.Mesh(new THREE.TorusGeometry(r + 0.002, 0.006, 8, 64).rotateX(Math.PI / 2).translate(mx, y + 0.01, cakeZ), fondant));
    // flores de açúcar em meia-lua, descendo pela frente/esquerda do bolo
    const n = 10 - i * 2;
    for (let k = 0; k < n; k++) {
      const a = Math.PI * (0.35 + 0.7 * (k / n)) + jitter(0.08);
      sugar.push({ p: [mx + Math.cos(a) * (r + 0.01), y + h * (0.2 + 0.7 * rnd()), cakeZ + Math.sin(a) * (r + 0.01)], s: 0.55 + rnd() * 0.4, rx: 0.9, rz: jitter(0.3), ry: -a + Math.PI / 2, c: ['#fbf6f2', '#f6e5e3', '#efd7dc'][k % 3] });
    }
    y += h;
  });
  sugar.push({ p: [mx, y + 0.03, cakeZ], s: 1.1, c: '#fbf6f2' }, { p: [mx + 0.04, y + 0.02, cakeZ + 0.03], s: 0.8, c: '#f1dfe2' });
  const rose = roseGeometry();
  g.add(instanced(rose, petal, sugar));

  // compoteiras douradas com hortênsias brancas
  const compProfile = [[0, 0], [0.07, 0], [0.07, 0.01], [0.02, 0.03], [0.015, 0.16], [0.03, 0.18], [0.11, 0.22], [0.12, 0.24], [0, 0.24]].map(([r, h]) => new THREE.Vector2(r, h));
  const compGeo = new THREE.LatheGeometry(compProfile, 40);
  const floret = new THREE.IcosahedronGeometry(0.014, 0);
  const hydra = [];
  const compotes = [[-0.62, 0.12, 1.0], [0.62, 0.12, 1.0], [-1.02, -0.18, 0.8], [0.98, -0.2, 0.75]];
  for (const [dx, dz, sc] of compotes) {
    const cx = mx + dx, cz = mz + dz;
    const cm = shadow(new THREE.Mesh(compGeo, gold)); cm.scale.setScalar(sc); cm.position.set(cx, top, cz); g.add(cm);
    const cy = top + 0.24 * sc, R = 0.15 * sc;
    for (let i = 0; i < 260; i++) {
      const th = rnd() * Math.PI * 2, ph = Math.acos(1 - rnd() * 1.15), rr = R * (0.85 + rnd() * 0.2);
      hydra.push({ p: [cx + rr * Math.sin(ph) * Math.cos(th), cy + rr * Math.cos(ph) * 0.8, cz + rr * Math.sin(ph) * Math.sin(th)], s: 0.7 + rnd() * 0.6, c: rnd() < 0.15 ? '#e9efe0' : '#f7f6f1' });
    }
  }
  g.add(instanced(floret, petal, hydra));

  // bandejas douradas com doces + cilindros de acrílico
  const sweets = [];
  const brig = new THREE.SphereGeometry(0.014, 12, 8);
  for (const [dx, dz] of [[-0.32, 0.25], [0.32, 0.25], [-0.85, 0.22], [0.85, 0.22]]) {
    const tx = mx + dx, tz = mz + dz;
    g.add(shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.12, 0.015, 40).translate(tx, top + 0.008, tz), gold)));
    for (let i = 0; i < 18; i++) { const a = rnd() * 6.28, r = Math.sqrt(rnd()) * 0.1; sweets.push({ p: [tx + Math.cos(a) * r, top + 0.03, tz + Math.sin(a) * r], s: 1, c: i % 4 ? '#3b2116' : '#f0e6d8' }); }
  }
  for (const [dx, dz, h] of [[-0.3, -0.12, 0.34], [0.3, -0.12, 0.26], [-0.42, -0.25, 0.22], [0.42, -0.25, 0.3]]) {
    const tx = mx + dx, tz = mz + dz;
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, h, 40, 1, true).translate(tx, top + h / 2, tz), acrylic));
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.008, 40).translate(tx, top + h, tz), acrylic));
    for (let i = 0; i < 22; i++) { const a = rnd() * 6.28, r = Math.sqrt(rnd()) * 0.06; sweets.push({ p: [tx + Math.cos(a) * r, top + 0.015 + rnd() * h * 0.55, tz + Math.sin(a) * r], s: 1.1, c: ['#e9c7cf', '#f2ece2', '#cdb6d8'][i % 3] }); }
  }
  g.add(instanced(brig, new THREE.MeshStandardMaterial({ roughness: 0.6 }), sweets));

  // ---------- cascata de rosas rosa/lilás/brancas e orquídeas, da mesa até o chão ----------
  const left = D.cascata.lado === 'esquerda' ? -1 : 1;
  const casc = [], leaves = [], front = mz + M.prof / 2;
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(mx + left * 0.75, top + 0.05, mz + 0.05), new THREE.Vector3(mx + left * 0.95, top + 0.02, front + 0.02),
    new THREE.Vector3(mx + left * 1.05, top - 0.35, front + 0.1), new THREE.Vector3(mx + left * 1.12, 0.3, front + 0.22),
    new THREE.Vector3(mx + left * 1.2, fy + 0.04, front + 0.55),
  ]);
  const palette = ['#e8a5b3', '#f0c1cb', '#c9b2dc', '#b49cc9', '#f6f1ec', '#f9f6f1', '#e3909f'];
  for (let i = 0; i < 520; i++) {
    const t = Math.pow(rnd(), 0.85), p = curve.getPoint(t), spread = 0.1 + 0.34 * t;
    const off = new THREE.Vector3(jitter(spread), jitter(0.06 + 0.05 * t), jitter(spread * 0.7));
    p.add(off); if (p.y < fy + 0.03) p.y = fy + 0.03 + rnd() * 0.05;
    // rosas viradas para fora (frente/cima), como num arranjo real
    casc.push({ p: p.toArray(), s: 0.8 + rnd() * 0.6, rx: 0.5 + jitter(0.35), rz: jitter(0.35), c: palette[Math.floor(rnd() * palette.length)] });
    if (i % 2 === 0) leaves.push({ p: p.clone().add(new THREE.Vector3(jitter(0.05), -0.02, jitter(0.05))).toArray(), s: 1, sy: 1, c: '#3d6230' });
  }
  g.add(instanced(rose, petal, casc));
  const leafGeo = new THREE.SphereGeometry(0.035, 8, 6).scale(1, 0.18, 0.45);
  g.add(instanced(leafGeo, leafMat, leaves));
  // hastes de orquídea branca arqueadas na cascata
  const orchid = [];
  const orchidGeo = mergeGeometries([0, 1, 2, 3, 4].map((k) => new THREE.SphereGeometry(0.012, 8, 6).scale(1, 0.25, 1.8).translate(0, 0, 0.018).rotateY((k / 5) * Math.PI * 2)));
  function orchidSpray(x0, y0, z0, dx, dz, n = 9) {
    const stem = new THREE.QuadraticBezierCurve3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x0 + dx * 0.3, y0 + 0.35, z0 + dz * 0.3), new THREE.Vector3(x0 + dx, y0 + 0.18, z0 + dz));
    g.add(shadow(new THREE.Mesh(new THREE.TubeGeometry(stem, 20, 0.003, 5), leafMat)));
    for (let i = 0; i < n; i++) { const p = stem.getPoint(0.35 + 0.65 * (i / n)); orchid.push({ p: [p.x, p.y - 0.015, p.z], s: 0.9 + rnd() * 0.3, rx: -1.2 + jitter(0.3), c: '#fbfaf7' }); }
  }
  orchidSpray(mx + left * 0.7, top, mz + 0.1, left * 0.25, 0.3);
  orchidSpray(mx + left * 1.0, top - 0.2, front + 0.08, left * 0.2, 0.35);
  orchidSpray(mx - left * 0.98, top + 0.1, mz - 0.05, -left * 0.2, 0.25, 7);

  // ---------- mesas laterais redondas, base canelada, com orquídea ----------
  for (const t of D.mesasLaterais) {
    const [x, z] = t.pos;
    flutedRound(t.raio * 0.62, t.alt - 0.04, x, z);
    g.children.slice(-2).forEach((o) => (o.position.y += fy));
    g.add(shadow(new THREE.Mesh(new THREE.CylinderGeometry(t.raio, t.raio, 0.04, 64).translate(x, fy + t.alt - 0.02, z), honey)));
    const ty = fy + t.alt;
    g.add(shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.065, 0.14, 32).translate(x, ty + 0.07, z), new THREE.MeshPhysicalMaterial({ color: 0xf7f5f0, roughness: 0.2, clearcoat: 1 }))));
    for (let k = 0; k < 2; k++) orchidSpray(x + jitter(0.02), ty + 0.13, z, jitter(0.15), 0.12 + k * 0.05, 8);
    const pl = [];
    for (let k = 0; k < 4; k++) pl.push({ p: [x + jitter(0.05), ty + 0.15, z + jitter(0.05)], s: 1.4, sy: 1, rx: 0, c: '#3d6230' });
    g.add(instanced(new THREE.SphereGeometry(0.06, 10, 6).scale(1, 0.12, 0.4), leafMat, pl));
  }
  g.add(instanced(orchidGeo, petal, orchid));

  // ---------- palmeiras kentia em vasos altos escuros ----------
  const leafletTex = T.leaflet();
  const palmLeaf = new THREE.MeshStandardMaterial({ map: leafletTex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.55 });
  const rachisMat = new THREE.MeshStandardMaterial({ color: 0x5a6b33, roughness: 0.7 });
  for (const pd of D.palmeiras) {
    const [px, pz] = pd.pos, potH = 0.82;
    g.add(shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.2, potH, 48).translate(px, potH / 2, pz), potMat)));
    g.add(shadow(new THREE.Mesh(new THREE.TorusGeometry(0.265, 0.018, 8, 48).rotateX(Math.PI / 2).translate(px, potH, pz), potMat)));
    g.add(new THREE.Mesh(new THREE.CircleGeometry(0.25, 32).rotateX(-Math.PI / 2).translate(px, potH - 0.04, pz), new THREE.MeshStandardMaterial({ color: 0x2b1f17, roughness: 1 })));
    const leafGeos = [], stems = [];
    const nF = 13;
    for (let f = 0; f < nF; f++) {
      const az = (f / nF) * Math.PI * 2 + jitter(0.25), len = 1.2 + rnd() * 0.7, rise = 0.9 + rnd() * 0.9;
      const dir = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
      const base = new THREE.Vector3(px, potH - 0.05, pz);
      const curve = new THREE.QuadraticBezierCurve3(base,
        base.clone().add(dir.clone().multiplyScalar(len * 0.25)).add(new THREE.Vector3(0, rise + 0.3, 0)),
        base.clone().add(dir.clone().multiplyScalar(len)).add(new THREE.Vector3(0, rise * 0.55, 0)));
      stems.push(new THREE.TubeGeometry(curve, 24, 0.009, 5));
      const pairs = 34;
      for (let i = 4; i < pairs; i++) {
        const t = i / pairs, p = curve.getPoint(t), tg = curve.getTangent(t).normalize();
        const side0 = new THREE.Vector3().crossVectors(tg, UP).normalize();
        const ll = 0.42 * Math.sin(Math.PI * Math.min(1, t * 1.05)) + 0.08;
        for (const sd of [-1, 1]) {
          const d = side0.clone().multiplyScalar(sd * 0.8).add(tg.clone().multiplyScalar(0.5)).add(new THREE.Vector3(0, -0.45 - 0.3 * t, 0)).normalize();
          const x = tg.clone().sub(d.clone().multiplyScalar(tg.dot(d))).normalize(), z = new THREE.Vector3().crossVectors(x, d);
          const geo = new THREE.PlaneGeometry(0.045, ll).translate(0, ll / 2, 0);
          geo.applyMatrix4(new THREE.Matrix4().makeBasis(x, d, z).setPosition(p));
          leafGeos.push(geo);
        }
      }
    }
    g.add(shadow(new THREE.Mesh(mergeGeometries(leafGeos), palmLeaf)));
    g.add(shadow(new THREE.Mesh(mergeGeometries(stems), rachisMat)));
  }

  return g;
}
