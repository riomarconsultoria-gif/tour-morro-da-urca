// Cotas predefinidas espacializadas + medição livre por raycast na camada métrica.
import * as THREE from 'three';
import { labelCanvas } from './textures.js';

// 'm': metros a partir de 1 m, centímetros abaixo disso. 'cm': sempre centímetros.
export const fmt = (m, unit) => unit === 'cm' || m < 1 ? `${Math.round(m * 100)} cm` : `${m.toFixed(2).replace('.', ',')} m`;

const toSprite = (c, height, kind) => {
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, depthWrite: false, transparent: true, toneMapped: false }));
  s.scale.set(height * c.width / c.height, height, 1); s.renderOrder = 1001;
  s.userData.base = s.scale.clone(); // main.js amplia com a distância para manter legível
  s.userData.kind = kind;            // main.js usa para a prioridade no anti-sobreposição
  return s;
};
function sprite(text, opts, height = 0.15, kind = 'nav') { return toSprite(labelCanvas(text, opts), height, kind); }

// Etiqueta de cota em duas linhas: valor em destaque, nome discreto embaixo.
const THEMES = {
  cota: { bg: 'rgba(20,18,16,0.86)', border: 'rgba(217,199,160,0.85)', fg: '#f6efe0', sub: 'rgba(226,212,182,0.85)' },
  medida: { bg: 'rgba(250,248,243,0.95)', border: 'rgba(30,28,25,0.25)', fg: '#1b1916', sub: 'rgba(27,25,22,0.6)' },
};
function tag(value, caption, theme) {
  const th = THEMES[theme], S = 2, c = document.createElement('canvas'), g = c.getContext('2d');
  const vf = `600 ${30 * S}px "Helvetica Neue", "Segoe UI", Arial, sans-serif`, cf = `500 ${15 * S}px "Helvetica Neue", "Segoe UI", Arial, sans-serif`;
  g.font = vf; const vw = g.measureText(value).width; g.font = cf; const cw = caption ? g.measureText(caption.toUpperCase()).width + caption.length * 1.2 * S : 0;
  c.width = Math.ceil(Math.max(vw, cw) + 28 * S); c.height = (caption ? 62 : 44) * S;
  g.fillStyle = th.bg; g.beginPath(); g.roundRect(S, S, c.width - 2 * S, c.height - 2 * S, 10 * S); g.fill();
  g.strokeStyle = th.border; g.lineWidth = 1.5 * S; g.stroke();
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = th.fg; g.font = vf;
  g.fillText(value, c.width / 2, (caption ? 24 : 23) * S);
  if (caption) { g.font = cf; g.fillStyle = th.sub; g.letterSpacing = `${1.2 * S}px`; g.fillText(caption.toUpperCase(), c.width / 2, 47 * S); }
  return c;
}
const overlayMat = (color) => new THREE.MeshBasicMaterial({ color, depthTest: false, depthWrite: false, transparent: true, opacity: 0.95, toneMapped: false });

// Linha de cota: haste, traços nas pontas e etiqueta sobre a própria linha (main.js pode deslizá-la ao longo dela).
function dimLine(a, b, value, caption, color, theme) {
  const g = new THREE.Group(), mat = overlayMat(color), dir = b.clone().sub(a), len = dir.length();
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, len, 6), mat);
  rod.position.copy(a).add(b).multiplyScalar(0.5);
  rod.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  rod.renderOrder = 1000; g.add(rod);
  const nd = dir.clone().normalize();
  const perp = Math.abs(nd.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : (Math.abs(nd.x) > Math.abs(nd.z) ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 1, 0));
  for (const p of [a, b]) {
    const tick = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.14, 6), mat);
    tick.position.copy(p); tick.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), perp); tick.renderOrder = 1000; g.add(tick);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.014, 12, 8), mat); dot.position.copy(p); dot.renderOrder = 1000; g.add(dot);
  }
  const lab = toSprite(tag(value, caption, theme), caption ? 0.17 : 0.12, theme);
  lab.position.copy(rod.position); lab.userData.a = a.clone(); lab.userData.b = b.clone(); g.add(lab);
  g.userData.label = lab;
  return g;
}

export class Dimensions {
  constructor(C) {
    this.C = C; this.unit = 'm'; this.group = new THREE.Group(); this.group.name = 'cotas';
    this.on = { ambiente: false, aberturas: false, areasLivres: false };
    this.build();
  }
  build() {
    this.group.clear();
    this.cats = {};
    for (const [cat, list] of Object.entries(this.C.cotas)) {
      const g = new THREE.Group(); g.visible = this.on[cat];
      for (const c of list) {
        const a = new THREE.Vector3(...c.de), b = new THREE.Vector3(...c.ate);
        g.add(dimLine(a, b, fmt(a.distanceTo(b), this.unit), c.rotulo, 0xd9c7a0, 'cota'));
      }
      this.cats[cat] = g; this.group.add(g);
    }
  }
  set(cat, v) { this.on[cat] = v; this.cats[cat].visible = v; }
  anyOn() { return Object.values(this.on).some(Boolean); }
  setAll(v) { for (const k of Object.keys(this.on)) this.set(k, v); }
  setUnit(u) { this.unit = u; this.build(); }
}

export class Measurer {
  constructor(getMetric) {
    this.getMetric = getMetric; this.unit = 'm'; this.mode = 'diagonal'; this.active = false;
    this.list = []; this.pending = null; this.nextId = 1;
    this.group = new THREE.Group(); this.group.name = 'medicoes';
    this.reticle = new THREE.Mesh(new THREE.RingGeometry(0.02, 0.032, 32), overlayMat(0xffffff));
    this.reticle.renderOrder = 1002; this.reticle.visible = false; this.group.add(this.reticle);
    this.pendingDot = new THREE.Mesh(new THREE.SphereGeometry(0.02, 16, 10), overlayMat(0xffffff));
    this.pendingDot.visible = false; this.pendingDot.renderOrder = 1002; this.group.add(this.pendingDot);
    this.ray = new THREE.Raycaster();
  }
  hit(raycaster) {
    const m = this.getMetric(); if (!m) return null;
    const hits = raycaster.intersectObject(m, true);
    return hits.length ? hits[0] : null;
  }
  hover(raycaster) {
    if (!this.active) { this.reticle.visible = false; return; }
    const h = this.hit(raycaster);
    this.reticle.visible = !!h;
    if (h) {
      const n = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
      this.reticle.position.copy(h.point).addScaledVector(n, 0.004);
      this.reticle.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    }
  }
  // Retorna 'indisponivel' | 'primeiro' | 'medida'
  click(raycaster) {
    const h = this.hit(raycaster);
    if (!h) return 'indisponivel';
    const p = h.point.clone();
    if (!this.pending) { this.pending = p; this.pendingDot.position.copy(p); this.pendingDot.visible = true; return 'primeiro'; }
    const a = this.pending; let b = p;
    if (this.mode === 'horizontal') b = new THREE.Vector3(p.x, a.y, p.z);
    if (this.mode === 'vertical') b = new THREE.Vector3(a.x, p.y, a.z);
    this.pending = null; this.pendingDot.visible = false;
    if (a.distanceTo(b) < 0.005) return 'indisponivel';
    const m = { id: this.nextId++, a, b, mode: this.mode, dist: a.distanceTo(b) };
    this.list.push(m); this.draw(m);
    return 'medida';
  }
  draw(m) {
    if (m.obj) this.group.remove(m.obj);
    m.obj = dimLine(m.a, m.b, `${m.id} · ${fmt(m.dist, this.unit)}`, '', 0xf4f1ea, 'medida');
    this.group.add(m.obj);
  }
  remove(id) { const i = this.list.findIndex((m) => m.id === id); if (i < 0) return; this.group.remove(this.list[i].obj); this.list.splice(i, 1); }
  clear() { for (const m of this.list) this.group.remove(m.obj); this.list = []; this.pending = null; this.pendingDot.visible = false; }
  setUnit(u) { this.unit = u; this.list.forEach((m) => this.draw(m)); }
  setActive(v) { this.active = v; if (!v) { this.pending = null; this.pendingDot.visible = false; this.reticle.visible = false; } }
}

export { sprite };
