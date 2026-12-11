// Texturas procedurais (canvas), geradas no carregamento. Nenhum arquivo externo.
import * as THREE from 'three';

const canvas = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const mod = (a, n) => ((a % n) + n) % n;

function hash(a, b, s = 0) {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(s, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
// Ruído de valor periódico (período p em células).
function noise(x, y, p = 1e9, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const x0 = mod(xi, p), x1 = mod(xi + 1, p), y0 = mod(yi, p), y1 = mod(yi + 1, p);
  const a = hash(x0, y0, s), b = hash(x1, y0, s), c = hash(x0, y1, s), d = hash(x1, y1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y, p, s, oct = 4) {
  let t = 0, amp = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { t += amp * noise(x * f, y * f, p * f, s + i); amp *= 0.5; f *= 2; }
  return t;
}

function tex(c, srgb, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

// Taco em espinha de peixe a 45°, 7 × 42 cm, jatobá/cumaru encerado.
// Ladrilho sem costura de 4 × (k·W·√2) metros.
export function parquet(N = 2048) {
  const W = 0.07, k = 6, Lp = W * k, reps = 4, T = reps * k * W * Math.SQRT2, M = 2 * reps * k;
  const col = canvas(N), rgh = canvas(N), bmp = canvas(N);
  const ci = col.getContext('2d').createImageData(N, N), ri = rgh.getContext('2d').createImageData(N, N), bi = bmp.getContext('2d').createImageData(N, N);
  const pal = [[134, 60, 34], [142, 66, 38], [124, 54, 31], [148, 72, 42], [130, 62, 36], [118, 52, 30]];
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
    const x = (px + 0.5) / N * T, y = (py + 0.5) / N * T;
    const u = (x + y) / Math.SQRT2 / W, v = (y - x) / Math.SQRT2 / W;
    const a = Math.floor(u), b = Math.floor(v), fu = u - a, fv = v - b, s = mod(a + b, 2 * k);
    let a0, b0, along, across;
    if (s < k) { a0 = a - s; b0 = b; along = (s + fu) / k; across = fv; }
    else { a0 = a; b0 = b - (s - k); along = (s - k + fv) / k; across = fu; }
    const pm = mod(a0 + b0, M), qm = mod(a0 - b0, M);
    const r = hash(pm, qm, 7), r2 = hash(pm, qm, 11);
    const c0 = pal[Math.floor(r * pal.length)], c1 = pal[Math.floor(r2 * pal.length)];
    const m = 0.35 * hash(pm, qm, 3);
    // veios longitudinais com leve ondulação
    const gx = across * W * 900 + 6 * noise(along * Lp * 6 + r * 40, across * 3, 1e9, 5) + r * 30;
    const grain = 0.5 + 0.5 * Math.sin(gx) * Math.sin(gx * 0.37 + r2 * 9);
    const fleck = noise(along * Lp * 140 + r * 99, across * W * 220, 1e9, 9);
    const dEdge = Math.min(Math.min(across, 1 - across) * W, Math.min(along, 1 - along) * Lp);
    const gap = dEdge < 0.0006, bevel = Math.min(1, dEdge / 0.0025);
    let f = (0.78 + 0.22 * grain) * (0.9 + 0.2 * fleck) * (0.82 + 0.18 * bevel);
    if (gap) f = 0.18;
    const i = (py * N + px) * 4;
    for (let ch = 0; ch < 3; ch++) ci.data[i + ch] = Math.min(255, (c0[ch] * (1 - m) + c1[ch] * m) * f);
    ci.data[i + 3] = 255;
    const rv = gap ? 230 : 100 + 40 * r + 30 * (1 - grain) + 20 * fleck; // base acetinada; o brilho forte vem do clearcoat (cera)
    ri.data[i] = ri.data[i + 1] = ri.data[i + 2] = rv; ri.data[i + 3] = 255;
    const bv = gap ? 0 : 200 + 55 * bevel * (0.9 + 0.1 * grain);
    bi.data[i] = bi.data[i + 1] = bi.data[i + 2] = bv; bi.data[i + 3] = 255;
  }
  col.getContext('2d').putImageData(ci, 0, 0); rgh.getContext('2d').putImageData(ri, 0, 0); bmp.getContext('2d').putImageData(bi, 0, 0);
  return { map: tex(col, true), roughnessMap: tex(rgh, false), bumpMap: tex(bmp, false), tile: T };
}

// Reboco pintado: variação muito sutil para quebrar o branco "digital".
export function plaster(N = 512) {
  const c = canvas(N), g = c.getContext('2d'), im = g.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const v = fbm(x / 24, y / 24, N / 24, 1, 5), i = (y * N + x) * 4;
    im.data[i] = im.data[i + 1] = im.data[i + 2] = 110 + 120 * v; im.data[i + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  return tex(c, false);
}

// Madeira com veio (portas escuras, tampo mel). Veio ao longo de v.
export function wood(base, N = 1024, seed = 1) {
  const c = canvas(N), g = c.getContext('2d'), im = g.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const w = fbm(x / 60, y / 400, 1e9, seed, 3);
    const ring = 0.5 + 0.5 * Math.sin((x / N) * 90 + w * 14);
    const fine = noise(x / 2.5, y / 90, 1e9, seed + 5);
    const f = 0.8 + 0.16 * ring + 0.08 * fine, i = (y * N + x) * 4;
    im.data[i] = Math.min(255, base[0] * f); im.data[i + 1] = Math.min(255, base[1] * f); im.data[i + 2] = Math.min(255, base[2] * f); im.data[i + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  return tex(c, true);
}

// Tapete claro: trama fina + manchas suaves de pelo.
export function rug(N = 1024) {
  const c = canvas(N), g = c.getContext('2d'), im = g.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const weave = 0.5 + 0.25 * Math.sin(x * 1.6) * Math.sin(y * 1.6);
    const pile = fbm(x / 40, y / 40, N / 40, 3, 4), fib = hash(x, y, 4);
    const f = 0.82 + 0.08 * weave + 0.12 * pile + 0.05 * fib, i = (y * N + x) * 4;
    im.data[i] = 206 * f; im.data[i + 1] = 196 * f; im.data[i + 2] = 180 * f; im.data[i + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  return tex(c, true);
}

// Placas de pedra 60 × 60 cm (varanda), cor de areia.
export function stone(N = 1024, tiles = 2) {
  const c = canvas(N), g = c.getContext('2d'), im = g.createImageData(N, N), cell = N / tiles;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const tx = Math.floor(x / cell), ty = Math.floor(y / cell), r = hash(tx, ty, 21);
    const v = fbm(x / 30, y / 30, N / 30, 8, 5), joint = (x % cell) < 3 || (y % cell) < 3;
    const f = joint ? 0.55 : (0.86 + 0.1 * r + 0.18 * (v - 0.5)), i = (y * N + x) * 4;
    im.data[i] = 196 * f; im.data[i + 1] = 184 * f; im.data[i + 2] = 164 * f; im.data[i + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  return tex(c, true);
}

// Folíolo de palmeira com nervura central (alpha).
export function leaflet() {
  const c = canvas(64, 512), g = c.getContext('2d');
  g.clearRect(0, 0, 64, 512);
  const grd = g.createLinearGradient(0, 0, 64, 0);
  grd.addColorStop(0, '#2f5a22'); grd.addColorStop(0.5, '#4f7d33'); grd.addColorStop(1, '#2f5a22');
  g.fillStyle = grd;
  g.beginPath(); g.moveTo(32, 0);
  g.bezierCurveTo(62, 120, 60, 380, 32, 512); g.bezierCurveTo(4, 380, 2, 120, 32, 0); g.fill();
  g.strokeStyle = 'rgba(190,210,140,0.55)'; g.lineWidth = 2; g.beginPath(); g.moveTo(32, 4); g.lineTo(32, 508); g.stroke();
  return tex(c, true, false);
}

// Vista da varanda: céu, baía, Pão de Açúcar um pouco à direita do centro, Morro da Urca e prédios.
// Pintura procedural de referência: substituir pela captura 360° real da varanda.
export function vista(outW = 4096) {
  const Wd = 4096, Hd = 1024; // sempre pintado nesta escala; reduzido no fim se outW for menor
  const c = canvas(Wd, Hd), g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, Hd * 0.62);
  sky.addColorStop(0, '#6f9ccc'); sky.addColorStop(0.55, '#a9c6e0'); sky.addColorStop(1, '#dfe8ee');
  g.fillStyle = sky; g.fillRect(0, 0, Wd, Hd);
  // nuvens suaves
  for (let i = 0; i < 40; i++) {
    const x = hash(i, 1, 2) * Wd, y = Hd * (0.08 + 0.3 * hash(i, 2, 2)), r = 60 + 160 * hash(i, 3, 2);
    const cg = g.createRadialGradient(x, y, 0, x, y, r);
    cg.addColorStop(0, 'rgba(255,255,255,0.35)'); cg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = cg; g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  const horizon = Hd * 0.6;
  // baía
  const sea = g.createLinearGradient(0, horizon, 0, Hd);
  sea.addColorStop(0, '#9fb7c4'); sea.addColorStop(1, '#55788a');
  g.fillStyle = sea; g.fillRect(0, horizon, Wd, Hd - horizon);
  // morros distantes (Niterói), muito velados
  g.fillStyle = 'rgba(128,150,165,0.75)';
  g.beginPath(); g.moveTo(0, horizon);
  for (let x = 0; x <= Wd; x += 16) g.lineTo(x, horizon - 30 - 40 * fbm(x / 300, 0, 1e9, 31, 3));
  g.lineTo(Wd, horizon); g.fill();
  // Escala da textura no cilindro da vista (200° × 80 m a 120 m): ~20,5 px/grau na horizontal e ~26,8 px/grau na vertical.
  // Ângulos tirados da cena Blender em escala real (casa a +110 m; Pão a 5,5 km): f = 0,5 + azimute/200.
  const PXH = Wd / 200, PXV = 26.8, az = (graus) => Wd * (0.5 + graus / 200);
  const cx = az(5.9); // Pão de Açúcar: 5,9° à direita do eixo da janela, pico a ~3° acima do horizonte
  // morro: silhueta, mata na base, rocha nua no alto (rocha = 0..1), lado esquerdo iluminado
  const mountain = (x0, w, h, rocha, seedM) => {
    const path = new Path2D(); path.moveTo(x0 - w, horizon + 4);
    for (let t = -1; t <= 1.0001; t += 0.01) {
      const prof = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 2.4)), 0.55) * (1 + 0.03 * (noise(t * 9, 0, 1e9, seedM) - 0.5));
      path.lineTo(x0 + t * w, horizon + 4 - h * prof);
    }
    path.lineTo(x0 + w, horizon + 4); path.closePath();
    g.save(); g.clip(path);
    const top = horizon - h;
    for (let y = Math.floor(top); y < horizon + 4; y += 2) for (let x = Math.floor(x0 - w); x < x0 + w; x += 2) {
      const ry = (y - top) / h, side = (x - x0) / w;
      const n = fbm(x / 18, y / 18, 1e9, seedM, 4), streak = noise(x / 3, y / 60, 1e9, seedM + 3);
      const isRock = ry < rocha + 0.25 * (n - 0.5);
      const lit = 0.85 + 0.3 * (-side) * 0.5 + 0.15 * (n - 0.5);
      const c = isRock ? [118 + 30 * streak, 120 + 26 * streak, 118 + 20 * streak] : [58 + 30 * n, 84 + 30 * n, 60 + 18 * n];
      // névoa atmosférica: puxa para o azul do céu
      const haze = 0.42;
      g.fillStyle = `rgb(${(c[0] * lit) * (1 - haze) + 170 * haze},${(c[1] * lit) * (1 - haze) + 196 * haze},${(c[2] * lit) * (1 - haze) + 218 * haze})`;
      g.fillRect(x, y, 2, 2);
    }
    g.restore();
  };
  mountain(az(23.1), 7.3 * PXH, 1.45 * PXV + 4, 0.05, 47); // Babilônia
  mountain(az(12.4), 5.4 * PXH, 1.27 * PXV + 4, 0.05, 41); // Morro da Urca, à direita do Pão
  mountain(cx, 2.3 * PXH, 3.0 * PXV + 4, 0.72, 43);        // Pão de Açúcar: granito exposto até perto da base
  // prédios da orla (Botafogo/Flamengo), pequenos e velados pela distância
  for (let i = 0; i < 420; i++) {
    const x = hash(i, 5, 9) * Wd, w = 5 + 14 * hash(i, 6, 9), h = 8 + 34 * hash(i, 7, 9);
    if (Math.abs(x - cx) < 130) continue;
    const l = 190 + 45 * hash(i, 8, 9), yb = horizon + 22 + 10 * hash(i, 10, 9);
    g.fillStyle = `rgb(${l},${l - 3},${l - 9})`; g.fillRect(x, yb - h, w, h);
    g.fillStyle = 'rgba(90,100,110,0.25)';
    for (let wy = yb - h + 3; wy < yb - 2; wy += 4) g.fillRect(x + 1, wy, w - 2, 1);
  }
  // copas de árvores de Santa Teresa em primeiro plano
  for (let i = 0; i < 900; i++) {
    const x = hash(i, 11, 4) * Wd, y = Hd * (0.78 + 0.25 * hash(i, 12, 4)), r = 25 + 60 * hash(i, 13, 4);
    const l = 0.6 + 0.4 * hash(i, 14, 4);
    g.fillStyle = `rgb(${46 * l},${72 * l},${38 * l})`;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  let out = c;
  if (outW < Wd) { out = canvas(outW, outW / 4); out.getContext('2d').drawImage(c, 0, 0, outW, outW / 4); }
  const t = tex(out, true, false); t.wrapS = THREE.RepeatWrapping;
  return t;
}

// Texto em canvas para rótulos (cotas, menu VR, hotspots).
export function labelCanvas(text, { font = 500, size = 44, pad = 18, bg = 'rgba(22,20,18,0.82)', fg = '#f3eee4', border = 'rgba(217,199,160,0.7)', w } = {}) {
  const c = canvas(8, 8), g = c.getContext('2d');
  g.font = `${font} ${size}px "Helvetica Neue", Arial, sans-serif`;
  const tw = Math.ceil(g.measureText(text).width);
  c.width = w || tw + pad * 2; c.height = size + pad * 1.6;
  g.font = `${font} ${size}px "Helvetica Neue", Arial, sans-serif`;
  const r = c.height / 2;
  g.fillStyle = bg; g.beginPath(); g.roundRect(1, 1, c.width - 2, c.height - 2, r); g.fill();
  if (border) { g.strokeStyle = border; g.lineWidth = 2; g.stroke(); }
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, c.width / 2, c.height / 2 + 1);
  return c;
}
