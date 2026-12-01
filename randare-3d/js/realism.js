// Realism: geometrie cu muchii rotunjite, perne bombate, texturi procedurale (țesătură, piele, lemn, lână, tencuială)
// și materiale fizice (fibră cu „sheen”, lac, metal periat, ceramică, sticlă). Totul se generează în cod, fără fișiere.
import * as THREE from 'three';

// ---------- zgomot ----------
function hash2(x, y, s) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
// zgomot de valori, periodic pe `per` celule (ca textura să se repete fără cusătură)
function vnoise(x, y, s, per) {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const w = (a) => (per ? ((a % per) + per) % per : a);
  const a = hash2(w(x0), w(y0), s), b = hash2(w(x0 + 1), w(y0), s), c = hash2(w(x0), w(y0 + 1), s), d = hash2(w(x0 + 1), w(y0 + 1), s);
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y, s, per, oct = 4) {
  let sum = 0, amp = 0.5, tot = 0, p = per;
  for (let i = 0; i < oct; i++) { sum += amp * vnoise(x, y, s + i * 17, p); tot += amp; amp *= 0.5; x *= 2; y *= 2; p *= 2; }
  return sum / tot;
}

// ---------- texturi ----------
const texCache = new Map();
function cachedTex(key, make) { if (!texCache.has(key)) texCache.set(key, make()); return texCache.get(key); }
function canvasOf(size) { const cv = document.createElement('canvas'); cv.width = cv.height = size; return cv; }
function finishTex(cv, tileMeters, srgb) {
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (tileMeters) t.repeat.set(1 / tileMeters, 1 / tileMeters); // UV-urile sunt în metri
  return t;
}
// hartă de normale dintr-o hartă de înălțimi (cu înfășurare, deci se repetă fără cusături)
function normalFrom(h, size, strength) {
  const cv = canvasOf(size), g = cv.getContext('2d'), img = g.createImageData(size, size), d = img.data;
  const at = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1), i = (y * size + x) * 4;
    d[i] = (-dx / l * 0.5 + 0.5) * 255; d[i + 1] = (dy / l * 0.5 + 0.5) * 255; d[i + 2] = (1 / l * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return cv;
}
function grayFrom(h, size, lo = 0, hi = 1) {
  const cv = canvasOf(size), g = cv.getContext('2d'), img = g.createImageData(size, size), d = img.data;
  for (let i = 0; i < size * size; i++) { const v = (lo + (hi - lo) * h[i]) * 255; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
  g.putImageData(img, 0, 0);
  return cv;
}

// țesătură simplă (pânză): fire care trec alternativ pe deasupra și pe dedesubt
export function fabricNormal() {
  return cachedTex('fabricN', () => {
    const N = 128, h = new Float32Array(N * N), th = 4;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x / th, v = y / th, p = (Math.floor(u) + Math.floor(v)) & 1, fu = u - Math.floor(u), fv = v - Math.floor(v);
      h[y * N + x] = (p ? Math.sin(Math.PI * fu) : Math.sin(Math.PI * fv)) * 0.8 + (hash2(x, y, 3) - 0.5) * 0.35;
    }
    return finishTex(normalFrom(h, N, 1.1), 0.045, false);
  });
}
// piele: celule neregulate (Worley) cu șanțuri subțiri între ele
export function leatherNormal() {
  return cachedTex('leatherN', () => {
    const N = 256, h = new Float32Array(N * N), cells = 34, pts = [];
    for (let i = 0; i < cells * cells; i++) { const cx = i % cells, cy = (i / cells) | 0; pts.push([(cx + hash2(cx, cy, 1)) / cells * N, (cy + hash2(cx, cy, 2)) / cells * N]); }
    const cs = N / cells;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const gx = Math.floor(x / cs), gy = Math.floor(y / cs); let f1 = 1e9, f2 = 1e9;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const xx = gx + i, yy = gy + j, wx = ((xx % cells) + cells) % cells, wy = ((yy % cells) + cells) % cells, p = pts[wy * cells + wx];
        const px = p[0] + (xx - wx) * cs, py = p[1] + (yy - wy) * cs, d = Math.hypot(x - px, y - py);
        if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
      }
      const e = Math.min(1, (f2 - f1) / (cs * 0.5));
      h[y * N + x] = Math.pow(e, 0.7) + fbm(x / N * 8, y / N * 8, 5, 8, 3) * 0.25;
    }
    return finishTex(normalFrom(h, N, 2.2), 0.32, false);
  });
}
// fibre de lână / covor: puf des, neregulat
export function pileNormal() {
  return cachedTex('pileN', () => {
    const N = 256, h = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) h[y * N + x] = hash2(x, y, 9) * 0.7 + fbm(x / N * 24, y / N * 24, 4, 24, 2) * 0.5;
    return finishTex(normalFrom(h, N, 1.6), 0.22, false);
  });
}
// tencuială fină (pereți, tavan)
export function plasterNormal() {
  return cachedTex('plasterN', () => {
    const N = 256, h = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) h[y * N + x] = fbm(x / N * 40, y / N * 40, 6, 40, 3) + hash2(x, y, 7) * 0.25;
    return finishTex(normalFrom(h, N, 0.9), 1.2, false);
  });
}
// lemn: fibre lungi, inele deformate și pori. Culoarea vine din material (textura e aproape gri).
const WOOD = {
  stejar: { freq: 18, warp: 0.12, pore: 0.35, lo: 0.74 },
  nuc: { freq: 22, warp: 0.1, pore: 0.25, lo: 0.66 },
  fag: { freq: 8, warp: 0.15, pore: 0.2, lo: 0.78 },
  furnir: { freq: 16, warp: 0.1, pore: 0.1, lo: 0.78 },
};
export function woodMaps(kind = 'stejar') {
  const o = WOOD[kind] || WOOD.stejar;
  return cachedTex('wood' + kind, () => {
    const N = 512, col = new Float32Array(N * N), hh = new Float32Array(N * N), rough = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x / N, v = y / N;
      const warp = (fbm(u * 3, v * 14, 11, 0, 3) - 0.5) * o.warp * 6;
      const ring = 0.5 + 0.5 * Math.sin((v * o.freq + warp + fbm(u * 2, v * 6, 21, 0, 2) * 2.4) * Math.PI * 2);
      const streak = fbm(u * 2, v * 120, 31, 0, 3);
      const pore = hash2(x >> 0, (y * 0.6) >> 0, 41) > 0.93 - o.pore * 0.05 ? 1 : 0;
      let c = o.lo + (1 - o.lo) * (0.6 + 0.4 * (1 - Math.pow(ring, 1.5))) * (0.86 + 0.28 * streak) + (fbm(u * 1.5, v * 1.5, 51, 0, 2) - 0.5) * 0.08;
      c -= pore * 0.16;
      col[y * N + x] = Math.max(0, Math.min(1, c));
      hh[y * N + x] = ring * 0.25 + streak * 0.35 - pore * 0.5;
      rough[y * N + x] = 0.55 + 0.3 * streak + pore * 0.2;
    }
    return { map: finishTex(grayFrom(col, N, 0, 1), 1.0, true), normal: finishTex(normalFrom(hh, N, 0.8), 1.0, false), rough: finishTex(grayFrom(rough, N, 0, 1), 1.0, false) };
  });
}
// metal periat: linii fine într-o singură direcție
export function brushedNormal() {
  return cachedTex('brushedN', () => {
    const N = 256, h = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) h[y * N + x] = fbm(x / N * 4, y / N * 220, 8, 0, 2) * 0.9 + hash2(0, y, 3) * 0.3;
    return finishTex(normalFrom(h, N, 0.7), 0.5, false);
  });
}
// marmură albă cu vene fine
export function marbleMaps() {
  return cachedTex('marble', () => {
    const N = 512, col = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x / N, v = y / N, w = fbm(u * 4, v * 4, 3, 4, 4);
      const vein = Math.pow(1 - Math.abs(Math.sin((u * 5 + v * 3 + w * 4) * Math.PI)), 14);
      const vein2 = Math.pow(1 - Math.abs(Math.sin((u * 9 - v * 6 + w * 6) * Math.PI)), 28);
      col[y * N + x] = 0.94 - vein * 0.32 - vein2 * 0.2 - (w - 0.5) * 0.08;
    }
    return finishTex(grayFrom(col, N, 0, 1), 1.4, true);
  });
}
// beton / piatră turnată
export function stoneMaps() {
  return cachedTex('stone', () => {
    const N = 256, col = new Float32Array(N * N), hh = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const f = fbm(x / N * 10, y / N * 10, 12, 10, 4); col[y * N + x] = 0.6 + f * 0.4 - (hash2(x, y, 2) > 0.985 ? 0.15 : 0); hh[y * N + x] = f + hash2(x, y, 5) * 0.2; }
    return { map: finishTex(grayFrom(col, N, 0, 1), 1.0, true), normal: finishTex(normalFrom(hh, N, 0.8), 1.0, false) };
  });
}

// ---------- materiale ----------
const matCache = new Map();
function cm(key, make) { if (!matCache.has(key)) matCache.set(key, make()); return matCache.get(key); }
const lighten = (c, k) => '#' + new THREE.Color(c).lerp(new THREE.Color('#ffffff'), k).getHexString();
const darken = (c, k) => '#' + new THREE.Color(c).lerp(new THREE.Color('#000000'), k).getHexString();
export { lighten, darken };
const V2 = (a) => new THREE.Vector2(a, a);

export const M = {
  // textil (canapele, perne, draperii): fibră cu strălucire moale pe margini
  fabric: (color, o = {}) => cm('fab' + color + JSON.stringify(o), () => new THREE.MeshPhysicalMaterial({ color, roughness: 0.95, sheen: 1, sheenRoughness: 0.45, sheenColor: lighten(color, 0.45), normalMap: fabricNormal(), normalScale: V2(0.9), ...o })),
  velvet: (color, o = {}) => cm('vel' + color + JSON.stringify(o), () => new THREE.MeshPhysicalMaterial({ color, roughness: 0.7, sheen: 1, sheenRoughness: 0.25, sheenColor: lighten(color, 0.6), ...o })),
  leather: (color, o = {}) => cm('lea' + color + JSON.stringify(o), () => new THREE.MeshPhysicalMaterial({ color, roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.45, normalMap: leatherNormal(), normalScale: V2(0.9), ...o })),
  wool: (color, o = {}) => cm('wool' + color + JSON.stringify(o), () => new THREE.MeshPhysicalMaterial({ color, roughness: 1, sheen: 1, sheenRoughness: 0.9, sheenColor: lighten(color, 0.3), normalMap: pileNormal(), normalScale: V2(1.2), ...o })),
  wood: (color, kind = 'stejar', o = {}) => cm('wd' + color + kind + JSON.stringify(o), () => { const w = woodMaps(kind); return new THREE.MeshPhysicalMaterial({ color, map: w.map, normalMap: w.normal, normalScale: V2(0.55), roughnessMap: w.rough, roughness: 0.85, clearcoat: 0.12, clearcoatRoughness: 0.5, ...o }); }),
  // lemn vopsit / lăcuit: neted, cu reflexie moale
  lacquer: (color, o = {}) => cm('lq' + color + JSON.stringify(o), () => new THREE.MeshPhysicalMaterial({ color, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.18, ...o })),
  matte: (color, o = {}) => cm('mt' + color + JSON.stringify(o), () => new THREE.MeshPhysicalMaterial({ color, roughness: 0.82, ...o })),
  plaster: (color, o = {}) => cm('pl' + color + JSON.stringify(o), () => new THREE.MeshPhysicalMaterial({ color, roughness: 0.95, normalMap: plasterNormal(), normalScale: V2(0.35), ...o })),
  metal: (color = '#b9bdc2', o = {}) => cm('me' + color + JSON.stringify(o), () => new THREE.MeshPhysicalMaterial({ color, metalness: 1, roughness: 0.32, ...o })),
  brushed: (color = '#c4c7cb', o = {}) => cm('br' + color + JSON.stringify(o), () => new THREE.MeshPhysicalMaterial({ color, metalness: 1, roughness: 0.42, normalMap: brushedNormal(), normalScale: V2(0.5), ...o })),
  chrome: (o = {}) => cm('cr' + JSON.stringify(o), () => new THREE.MeshPhysicalMaterial({ color: '#e8eaed', metalness: 1, roughness: 0.06, ...o })),
  brass: (o = {}) => cm('bs' + JSON.stringify(o), () => new THREE.MeshPhysicalMaterial({ color: '#c9a45c', metalness: 1, roughness: 0.28, ...o })),
  blackMetal: (o = {}) => cm('bm' + JSON.stringify(o), () => new THREE.MeshPhysicalMaterial({ color: '#1d1e21', metalness: 0.85, roughness: 0.45, ...o })),
  ceramic: (color = '#f6f5f2', o = {}) => cm('ce' + color + JSON.stringify(o), () => new THREE.MeshPhysicalMaterial({ color, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, ...o })),
  stone: (color = '#d9d6d0', o = {}) => cm('st' + color + JSON.stringify(o), () => { const s = stoneMaps(); return new THREE.MeshPhysicalMaterial({ color, map: s.map, normalMap: s.normal, normalScale: V2(0.3), roughness: 0.55, clearcoat: 0.2, clearcoatRoughness: 0.4, ...o }); }),
  marble: (color = '#ffffff', o = {}) => cm('ma' + color + JSON.stringify(o), () => new THREE.MeshPhysicalMaterial({ color, map: marbleMaps(), roughness: 0.18, clearcoat: 0.7, clearcoatRoughness: 0.12, ...o })),
  glass: (color = '#d8ecf2', o = {}) => cm('gl' + color + JSON.stringify(o), () => new THREE.MeshPhysicalMaterial({ color, transparent: true, opacity: 0.22, roughness: 0.03, metalness: 0, clearcoat: 1, clearcoatRoughness: 0, depthWrite: false, ...o })),
  mirror: () => cm('mirror', () => new THREE.MeshStandardMaterial({ color: '#dfe6ea', metalness: 1, roughness: 0.03 })),
  screen: (on) => cm('scr' + on, () => new THREE.MeshPhysicalMaterial({ color: '#06080b', roughness: 0.08, metalness: 0.4, clearcoat: 1, clearcoatRoughness: 0.03, emissive: on ? '#274a73' : '#000', emissiveIntensity: on ? 0.9 : 0 })),
  rug: (color) => cm('rug' + color, () => new THREE.MeshPhysicalMaterial({ color: '#ffffff', map: rugTexture(color), roughness: 1, sheen: 1, sheenRoughness: 0.9, sheenColor: '#ffffff', normalMap: pileNormal(), normalScale: V2(1.0) })),
  // ceramică smălțuită, vizibilă și pe dinăuntru (vaze, boluri, căni)
  glazed: (color) => cm('gz' + color, () => new THREE.MeshPhysicalMaterial({ color, roughness: 0.22, clearcoat: 0.9, clearcoatRoughness: 0.08, side: THREE.DoubleSide })),
  rubber: (color = '#1b1b1d') => cm('ru' + color, () => new THREE.MeshStandardMaterial({ color, roughness: 0.9 })),
  paper: (color = '#f4efe4') => cm('pa' + color, () => new THREE.MeshStandardMaterial({ color, roughness: 0.9 })),
  soil: () => cm('soil', () => new THREE.MeshStandardMaterial({ color: '#3a2a1e', roughness: 1 })),
  // lumină: material luminos (abajur, bec, bandă LED); intensitatea depinde de ora zilei
  glow: (color = '#fff3d6', emissive = '#ffcf8a', on = true, k = 1.6) => new THREE.MeshStandardMaterial({ color, emissive: on ? emissive : '#000', emissiveIntensity: on ? k : 0, roughness: 0.7, side: THREE.DoubleSide }),
};

// ---------- geometrie ----------
// cutie cu muchii rotunjite (ca RoundedBoxGeometry din three.js) cu normale netede și UV în metri
export function softBoxGeo(w, h, d, r, seg = 2, opts = {}) {
  r = Math.max(0.0005, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4));
  const n = seg * 2 + 1, g = new THREE.BoxGeometry(1, 1, 1, n, n, n);
  const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv, half = 0.5 / n;
  const bx = w / 2 - r, by = h / 2 - r, bz = d / 2 - r, v = new THREE.Vector3(), q = new THREE.Vector3();
  const puff = opts.puff || 0;
  for (let i = 0; i < pos.count; i++) {
    v.set(pos.getX(i), pos.getY(i), pos.getZ(i));
    q.set(v.x - Math.sign(v.x) * half, v.y - Math.sign(v.y) * half, v.z - Math.sign(v.z) * half).normalize();
    let x = bx * Math.sign(v.x) + q.x * r, y = by * Math.sign(v.y) + q.y * r, z = bz * Math.sign(v.z) + q.z * r;
    let nx = q.x, ny = q.y, nz = q.z;
    if (puff) {
      // perna se bombează la mijloc, pe fața de sus și de jos
      const u = Math.max(-1, Math.min(1, x / (w / 2))), t = Math.max(-1, Math.min(1, z / (d / 2))), f = (1 - u * u) * (1 - t * t);
      const s = Math.sign(y) || 1; y += s * puff * f;
      const dfx = -2 * u / (w / 2) * (1 - t * t), dfz = -2 * t / (d / 2) * (1 - u * u), k = Math.abs(ny);
      nx -= s * puff * dfx * k; nz -= s * puff * dfz * k;
      const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    }
    pos.setXYZ(i, x, y, z); nor.setXYZ(i, nx, ny, nz);
    if (opts.uv === 'norm') { // 0..1 pe suprafața de sus/jos (covoare, tablouri)
      const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
      if (ay >= ax && ay >= az) uv.setXY(i, x / w + 0.5, z / d + 0.5); else if (ax >= az) uv.setXY(i, z / d + 0.5, y / h + 0.5); else uv.setXY(i, x / w + 0.5, y / h + 0.5);
    } else { // în metri, proiecție pe axa dominantă (textura are aceeași densitate pe orice față)
      const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
      if (ay >= ax && ay >= az) uv.setXY(i, x, z); else if (ax >= az) uv.setXY(i, z, y); else uv.setXY(i, x, y);
    }
  }
  pos.needsUpdate = true; nor.needsUpdate = true; uv.needsUpdate = true;
  g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}
function shadowed(m) { m.castShadow = true; m.receiveShadow = true; return m; }
// cutie rotunjită cu baza la y (ca box() din catalog)
export function sbox(w, h, d, r, material, x = 0, y = 0, z = 0, opts) {
  const m = shadowed(new THREE.Mesh(softBoxGeo(w, h, d, r, opts && opts.seg || 2, opts), material));
  m.position.set(x, y + h / 2, z);
  return m;
}
// pernă / pat de pernă: cutie rotunjită și bombată
export function pillow(w, h, d, material, x, y, z, rx = 0, ry = 0, rz = 0, puff = 0.03) {
  const m = shadowed(new THREE.Mesh(softBoxGeo(w, h, d, Math.min(h * 0.45, 0.06), 3, { puff }), material));
  m.position.set(x, y + h / 2, z); m.rotation.set(rx, ry, rz);
  return m;
}
export function cylinder(rTop, rBot, h, material, x = 0, y = 0, z = 0, seg = 28) {
  const m = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), material));
  m.position.set(x, y + h / 2, z); return m;
}
export function ball(r, material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const m = shadowed(new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), material));
  m.position.set(x, y, z); m.scale.set(sx, sy, sz); return m;
}
// corp de revoluție dintr-un profil [[raza, înălțimea], ...] (vaze, ghivece, abajururi, boluri)
export function lathe(profile, material, x = 0, y = 0, z = 0, seg = 40) {
  const pts = profile.map(([r, h]) => new THREE.Vector2(r, h));
  const m = shadowed(new THREE.Mesh(new THREE.LatheGeometry(pts, seg), material));
  m.position.set(x, y, z); m.material = material; return m;
}
// tub neted pe o curbă (cabluri, țevi de robinet, ramuri, brațe de lampă)
export function tube(points, radius, material, x = 0, y = 0, z = 0, seg = 40, radial = 8) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const m = shadowed(new THREE.Mesh(new THREE.TubeGeometry(curve, seg, radius, radial, false), material));
  m.position.set(x, y, z); return m;
}
// picior conic (mijlocul secolului): se subțiază spre podea și poate fi înclinat spre exterior
export function taperLeg(x, z, h, rTop, rBot, material, splayX = 0, splayZ = 0, y0 = 0) {
  const m = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, 14), material));
  m.position.set(x, y0 + h / 2, z); m.rotation.set(splayZ, 0, -splayX);
  return m;
}
export function squareLeg(x, z, h, tTop, tBot, material, y0 = 0) {
  const geo = new THREE.CylinderGeometry(tTop * 0.7071, tBot * 0.7071, h, 4, 1); geo.rotateY(Math.PI / 4);
  const m = shadowed(new THREE.Mesh(geo, material)); m.position.set(x, y0 + h / 2, z); return m;
}

// frunză: elipsă curbată cu nervură mediană, geometrie ușoară care se poate multiplica cu InstancedMesh
export function leafGeometry(len = 0.2, wid = 0.09, bend = 0.25) {
  const g = new THREE.PlaneGeometry(wid, len, 4, 8); const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const t = (p.getY(i) + len / 2) / len, x = p.getX(i) / wid;
    const w = Math.max(0, Math.sin(Math.PI * Math.min(1, Math.pow(Math.max(0, t), 0.8)))) ** 0.7; // contur de frunză
    p.setX(i, x * wid * w);
    p.setZ(i, -bend * len * t * t + Math.abs(x) * wid * 0.25 * w); // arcuire pe lungime și șănțuire pe nervură
    p.setY(i, t * len);
  }
  g.computeVertexNormals(); return g;
}
export function leafTexture() {
  return cachedTex('leaf', () => {
    const cv = canvasOf(128), g = cv.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, '#e8f5df'); gr.addColorStop(1, '#ffffff');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    g.strokeStyle = 'rgba(0,0,0,0.18)'; g.lineWidth = 3; g.beginPath(); g.moveTo(64, 0); g.lineTo(64, 128); g.stroke();
    g.lineWidth = 1.2; for (let i = 0; i < 9; i++) { const y = 14 + i * 13; g.beginPath(); g.moveTo(64, y); g.lineTo(8, y - 20); g.moveTo(64, y); g.lineTo(120, y - 20); g.stroke(); }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  });
}
export function leafMaterial(color) {
  return cm('leafm' + color, () => new THREE.MeshPhysicalMaterial({ color, map: leafTexture(), roughness: 0.55, side: THREE.DoubleSide, sheen: 0.5, sheenColor: lighten(color, 0.4), sheenRoughness: 0.5 }));
}

// pictură abstractă pentru tablouri (generată din culoarea aleasă)
export function artTexture(color, seed = 1) {
  return cachedTex('art' + color + seed, () => {
    const cv = canvasOf(256), g = cv.getContext('2d'), c = new THREE.Color(color), r = (n) => hash2(n, seed, 77);
    const hsl = {}; c.getHSL(hsl);
    const tone = (dh, ds, dl) => `hsl(${(hsl.h * 360 + dh + 360) % 360},${Math.max(8, Math.min(95, hsl.s * 100 + ds))}%,${Math.max(12, Math.min(92, hsl.l * 100 + dl))}%)`;
    g.fillStyle = tone(0, -15, 38); g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 6; i++) {
      g.fillStyle = tone((r(i) - 0.5) * 60, (r(i + 9) - 0.5) * 30, (r(i + 20) - 0.5) * 50);
      g.globalAlpha = 0.75; g.beginPath();
      g.ellipse(r(i + 3) * 256, r(i + 5) * 256, 30 + r(i + 7) * 90, 20 + r(i + 11) * 80, r(i) * 3, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1; g.fillStyle = tone(30, 10, -10); g.fillRect(0, 180 + r(3) * 30, 256, 3 + r(4) * 8);
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 2; g.beginPath(); g.arc(80 + r(5) * 100, 100 + r(6) * 50, 40 + r(7) * 30, 0, Math.PI * 2); g.stroke();
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  });
}
// covor: model cu bordură și romburi fine, pe baza culorii alese
export function rugTexture(color, style = 0) {
  return cachedTex('rug' + color + style, () => {
    const N = 512, cv = canvasOf(N), g = cv.getContext('2d'), c = new THREE.Color(color), dk = '#' + c.clone().lerp(new THREE.Color('#000'), 0.28).getHexString(), lt = '#' + c.clone().lerp(new THREE.Color('#fff'), 0.4).getHexString(), base = '#' + c.getHexString();
    g.fillStyle = base; g.fillRect(0, 0, N, N);
    g.strokeStyle = dk; g.lineWidth = 14; g.strokeRect(34, 34, N - 68, N - 68);
    g.strokeStyle = lt; g.lineWidth = 4; g.strokeRect(58, 58, N - 116, N - 116);
    if (style === 0) { // romburi
      g.strokeStyle = dk; g.lineWidth = 3;
      for (let i = -2; i < 12; i++) { g.beginPath(); g.moveTo(i * 60 + 80, 80); g.lineTo(i * 60 + 80 + 360, 440); g.moveTo(i * 60 + 80 + 400, 80); g.lineTo(i * 60 + 80 + 40, 440); g.stroke(); }
      g.fillStyle = base; g.fillRect(0, 0, N, 76); g.fillRect(0, N - 76, N, 76); g.fillRect(0, 0, 76, N); g.fillRect(N - 76, 0, 76, N);
      g.strokeStyle = dk; g.lineWidth = 14; g.strokeRect(34, 34, N - 68, N - 68); g.strokeStyle = lt; g.lineWidth = 4; g.strokeRect(58, 58, N - 116, N - 116);
    }
    for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${hash2(i, 1, 5) > 0.5 ? '255,255,255' : '0,0,0'},${0.035 + hash2(i, 2, 5) * 0.04})`; g.fillRect(hash2(i, 3, 5) * N, hash2(i, 4, 5) * N, 2 + hash2(i, 6, 5) * 5, 1.5); }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  });
}
