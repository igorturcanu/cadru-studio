// Copaci și flori mai naturale: trunchiuri cu scoarță și rădăcini, ramuri care se despart, frunziș din mii de frunze,
// flori cu petale, tulpini și frunze (multiplicate cu InstancedMesh). Convenție: origine în centrul bazei, spre +z.
import * as THREE from 'three';
import { M, sbox, cylinder, ball, leafGeometry, leafMaterial } from './realism.js';
import { foliage } from './nature.js';

const rng = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ---------- scoarță ----------
let barkTexture;
function barkTex() {
  if (barkTexture) return barkTexture;
  const W = 256, H = 128, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d'), r = rng(404);
  g.fillStyle = '#c9c9c9'; g.fillRect(0, 0, W, H);
  // crăpături lungi (pe direcția trunchiului) și plăci mai deschise
  for (let i = 0; i < 150; i++) {
    const y = r() * H, x = r() * W, len = 30 + r() * 120, th = 1 + r() * 3.2;
    g.strokeStyle = `rgba(0,0,0,${0.25 + r() * 0.35})`; g.lineWidth = th; g.beginPath(); g.moveTo(x, y);
    g.bezierCurveTo(x + len * 0.3, y + (r() - 0.5) * 6, x + len * 0.6, y + (r() - 0.5) * 6, x + len, y + (r() - 0.5) * 4); g.stroke();
  }
  for (let i = 0; i < 90; i++) { const l = 215 + r() * 40 | 0; g.fillStyle = `rgba(${l},${l},${l},0.45)`; g.fillRect(r() * W, r() * H, 20 + r() * 60, 2 + r() * 5); }
  barkTexture = new THREE.CanvasTexture(cv); barkTexture.wrapS = barkTexture.wrapT = THREE.RepeatWrapping; barkTexture.repeat.set(3, 2); barkTexture.colorSpace = THREE.SRGBColorSpace; barkTexture.anisotropy = 4;
  return barkTexture;
}
const barkMats = {};
export const barkMat = (color) => barkMats[color] || (barkMats[color] = new THREE.MeshStandardMaterial({ color, map: barkTex(), bumpMap: barkTex(), bumpScale: 2.5, roughness: 1 }));

// tub curbat care se îngroașă la bază (rădăcini) și are mici denivelări
function taperTube(pts, r0, r1, mat, { seg = 16, radial = 10, flare = 0, lump = 0.05 } = {}) {
  const curve = new THREE.CatmullRomCurve3(pts), geo = new THREE.TubeGeometry(curve, seg, 1, radial, false);
  const p = geo.attributes.position, cols = radial + 1, c = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    const t = i / seg; curve.getPointAt(t, c);
    const rad = r0 + (r1 - r0) * t + flare * r0 * Math.exp(-t * 14);
    for (let j = 0; j < cols; j++) {
      const k = i * cols + j, a = (j / radial) * Math.PI * 2;
      v.fromBufferAttribute(p, k).sub(c).multiplyScalar(rad * (1 + lump * Math.sin(a * 3 + t * 9) + flare * 0.25 * Math.max(0, Math.sin(a * 5)) * Math.exp(-t * 14)));
      p.setXYZ(k, c.x + v.x, c.y + v.y, c.z + v.z);
    }
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; return m;
}

// ramură recursivă: la capăt se desparte în 2–3 ramuri mai subțiri; vârfurile rămân pentru frunziș
function grow(g, r, mat, p0, dir, len, rad, depth, tips, spread, up = 0.18) {
  const bend = len * 0.14, mid = p0.clone().addScaledVector(dir, len * 0.5).add(V((r() - 0.5) * bend, (r() - 0.5) * bend * 0.6, (r() - 0.5) * bend));
  const p1 = p0.clone().addScaledVector(dir, len).add(V((r() - 0.5) * bend, (r() - 0.3) * bend * 0.5, (r() - 0.5) * bend));
  g.add(taperTube([p0, mid, p1], rad, rad * 0.62, mat, { seg: 6, radial: 6, lump: 0.03 }));
  if (depth === 0) { tips.push(p1); return; }
  const n = depth >= 2 ? 3 : 2;
  for (let i = 0; i < n; i++) {
    const axis = V(r() - 0.5, r() - 0.5, r() - 0.5).cross(dir).normalize(), d2 = dir.clone().applyAxisAngle(axis, spread * (0.6 + r() * 0.7));
    d2.y += up; d2.normalize();
    grow(g, r, mat, p1, d2, len * (0.6 + r() * 0.16), rad * 0.62, depth - 1, tips, spread, up);
  }
}

// copac cu trunchi, ramuri și coroană din frunziș; o: parametrii speciei
function tree(g, w, h, c, o) {
  const r = rng(o.seed || 7), mat = barkMat(o.bark || '#6b5a48'), th = h * (o.trunk ?? 0.4), R = w / 2, tr = o.trunkR ?? 0.16;
  const sx = (r() - 0.5) * (o.sway ?? 0.25), sz = (r() - 0.5) * (o.sway ?? 0.25);
  const trunkPts = [V(0, 0, 0), V(sx * 0.4, th * 0.4, sz * 0.4), V(sx, th, sz)];
  g.add(taperTube(trunkPts, tr, tr * (o.taper ?? 0.62), mat, { seg: 18, radial: 12, flare: o.flare ?? 0.7, lump: 0.05 }));
  const tips = [], limbs = o.limbs ?? 5, len0 = Math.min(R * 0.62, (h - th) * 0.62) * (o.lenK ?? 1), elev = o.elev ?? 0.95;
  for (let i = 0; i < limbs; i++) {
    const a = (i / limbs) * Math.PI * 2 + r() * 0.8, e = elev * (0.75 + r() * 0.5), start = V(sx, th * (0.8 + r() * 0.2), sz);
    grow(g, r, mat, start, V(Math.sin(e) * Math.cos(a), Math.cos(e), Math.sin(e) * Math.sin(a)).normalize(), len0 * (0.8 + r() * 0.4), tr * 0.62, o.depth ?? 2, tips, o.spread ?? 0.7, o.up ?? 0.18);
  }
  return { tips, th, r, sx, sz };
}
function crown(g, tips, w, h, th, c, o, r) {
  const tipR = (o.tipR ?? 0.2) * w, cl = tips.map((p) => { const k = 0.8 + r() * 0.45; return [p.x, p.y + tipR * 0.15, p.z, tipR * k, tipR * k * (o.flat ?? 0.82), tipR * k]; });
  const topY = th + (h - th) * 0.5; cl.push([0, topY, 0, w * (o.core ?? 0.22), (h - th) * 0.2, w * (o.core ?? 0.22)]);
  foliage(g, cl, c, o.seed || 7, { kind: o.kind || 'frunze', size: o.size ?? Math.max(0.45, Math.min(0.85, w * 0.14)), dens: o.dens ?? 10, droop: o.droop ?? 0 });
  return cl;
}

// ---------- specii ----------
export function copac_stejar({ g, w, h, c }) {
  const { tips, th, r } = tree(g, w, h, c, { seed: 51, trunk: 0.34, trunkR: Math.max(0.24, w * 0.06), limbs: 5, elev: 1.1, spread: 0.8, bark: '#5a4a3a', flare: 0.9, up: 0.1, sway: 0.35, lenK: 1.15 });
  crown(g, tips, w, h, th, c, { seed: 51, tipR: 0.2, flat: 0.78, dens: 11, core: 0.26 }, r);
}
export function copac_artar({ g, w, h, c }) {
  const { tips, th, r } = tree(g, w, h, c, { seed: 11, trunk: 0.42, trunkR: Math.max(0.16, w * 0.045), limbs: 5, elev: 0.75, spread: 0.65, bark: '#6a5a4c', up: 0.3 });
  crown(g, tips, w, h, th, c, { seed: 11, tipR: 0.18, flat: 0.95, dens: 11, core: 0.2 }, r);
}
export function copac_cires({ g, w, h, c, c2 }) {
  const { tips, th, r } = tree(g, w, h, c, { seed: 3, trunk: 0.36, trunkR: Math.max(0.12, w * 0.04), limbs: 5, elev: 1.0, spread: 0.85, bark: '#4a3b32', sway: 0.4, up: 0.12 });
  const tipR = w * 0.16, cl = tips.map((p) => { const k = 0.8 + r() * 0.5; return [p.x, p.y + tipR * 0.1, p.z, tipR * k, tipR * k * 0.8, tipR * k]; });
  foliage(g, cl.map((a) => a.map((v, i) => (i > 2 ? v * 0.8 : v))), c || '#4f7f3a', 3, { size: 0.42, dens: 4, core: 0.45 });
  foliage(g, cl, c2 || '#f2b5c8', 4, { kind: 'floare', size: 0.5, dens: 9, core: 0 });
  void th;
}
export function copac_magnolie({ g, w, h, c, c2 }) {
  const { tips, th, r } = tree(g, w, h, c, { seed: 21, trunk: 0.34, trunkR: Math.max(0.12, w * 0.04), limbs: 5, elev: 0.9, spread: 0.7, bark: '#7a6a5a', up: 0.22 });
  const cl = crown(g, tips, w, h, th, c || '#3f6f3a', { seed: 21, tipR: 0.17, dens: 9, core: 0.2, flat: 0.9 }, r);
  foliage(g, cl.map(([x, y, z, rx, ry, rz]) => [x, y + ry * 0.35, z, rx * 0.9, ry * 0.7, rz * 0.9]), c2 || '#f7eef0', 22, { kind: 'floare', size: 0.46, dens: 3.2, core: 0 });
}
export function copac_maslin({ g, w, h, c }) {
  const r = rng(9), mat = barkMat('#6b5d4b');
  // trunchi noduros, răsucit, uneori despicat în două
  const th = h * 0.3;
  g.add(taperTube([V(0, 0, 0), V(0.1, th * 0.35, 0.06), V(-0.08, th * 0.7, -0.04), V(0.05, th, 0.02)], 0.2, 0.12, mat, { seg: 20, radial: 12, flare: 0.5, lump: 0.14 }));
  g.add(taperTube([V(0.02, th * 0.4, 0), V(-0.28, th * 0.8, 0.1), V(-0.4, th * 1.3, 0.12)], 0.1, 0.06, mat, { seg: 10, radial: 8, lump: 0.1 }));
  const tips = [];
  for (let i = 0; i < 7; i++) { const a = r() * 6.28, e = 0.7 + r() * 0.6; grow(g, r, mat, V(0.05, th * (0.9 + r() * 0.2), 0.02), V(Math.sin(e) * Math.cos(a), Math.cos(e), Math.sin(e) * Math.sin(a)), w * 0.3, 0.05, 2, tips, 0.8, 0.12); }
  const tipR = w * 0.12;
  foliage(g, tips.map((p) => { const k = 0.8 + r() * 0.5; return [p.x, p.y, p.z, tipR * k, tipR * k * 0.7, tipR * k]; }), c || '#8a9a6a', 9, { size: 0.24, dens: 30, core: 0.4 });
}
// fire de salcie: fâșii verticale cu frunze înguste pe ambele părți, curbate spre exterior
let strandTex;
function strandMat(color) {
  if (!strandTex) {
    const W = 128, H = 512, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d'), r = rng(88);
    g.clearRect(0, 0, W, H);
    for (const x0 of [W * 0.3, W * 0.7]) {
      g.strokeStyle = 'rgb(120,110,70)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x0, 0); g.quadraticCurveTo(x0 + (r() - 0.5) * 14, H * 0.5, x0 + (r() - 0.5) * 10, H); g.stroke();
      for (let i = 0; i < 46; i++) {
        const y = (i + r()) / 46 * H, x = x0 + Math.sin(y / 60 + x0) * 3;
        for (const sd of [-1, 1]) { const l = 175 + r() * 80 | 0; g.save(); g.translate(x, y); g.rotate(sd * (0.55 + r() * 0.5)); g.fillStyle = `rgb(${l},${l},${l})`; g.beginPath(); g.ellipse(0, 9, 2.6, 11, 0, 0, 6.3); g.fill(); g.restore(); }
      }
    }
    strandTex = new THREE.CanvasTexture(cv); strandTex.colorSpace = THREE.SRGBColorSpace; strandTex.anisotropy = 4;
  }
  return new THREE.MeshStandardMaterial({ map: strandTex, color, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.8 });
}
export function copac_salcie({ g, w, h, c }) {
  const { tips, th, r } = tree(g, w, h, c, { seed: 5, trunk: 0.38, trunkR: 0.2, limbs: 5, elev: 0.8, spread: 0.6, depth: 1, bark: '#5a4a3a', up: 0.35, lenK: 0.9 });
  foliage(g, [[0, th + (h - th) * 0.6, 0, w * 0.26, (h - th) * 0.2, w * 0.26]], c, 5, { size: 0.5, dens: 10 });
  const pts = tips.map((p) => p.clone());
  for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.28 + r(), rad = w * (0.22 + r() * 0.18); pts.push(V(Math.cos(a) * rad, th + (h - th) * (0.55 + r() * 0.3), Math.sin(a) * rad)); }
  const mats = [strandMat(c), strandMat(new THREE.Color(c).offsetHSL(0, 0, 0.06).getStyle()), strandMat(new THREE.Color(c).offsetHSL(0.01, 0, -0.07).getStyle())];
  for (const p of pts) for (let k = 0; k < 4; k++) {
    const L = Math.min(p.y * 0.96, h * (0.4 + r() * 0.14)), geo = new THREE.PlaneGeometry(0.55, L, 1, 8), pp = geo.attributes.position;
    for (let i = 0; i < pp.count; i++) { const t = 1 - (pp.getY(i) + L / 2) / L; pp.setZ(i, 0.12 * Math.sin(t * Math.PI * 0.9) * (1 - t * 0.3) + t * t * 0.05); pp.setX(i, pp.getX(i) * (1 - t * 0.25)); }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mats[k % 3]), a = Math.atan2(p.z, p.x) + (r() - 0.5) * 0.9;
    m.position.set(p.x + (r() - 0.5) * 0.5, p.y - L / 2, p.z + (r() - 0.5) * 0.5); m.rotation.y = Math.PI / 2 - a + (r() - 0.5) * 0.5; m.castShadow = true; g.add(m);
  }
}
export function copac_cedru({ g, w, h, c }) {
  const r = rng(31), mat = barkMat('#4a3a2c'), th = h * 0.12;
  g.add(taperTube([V(0, 0, 0), V(0.03, h * 0.4, 0.02), V(0, h * 0.95, 0)], 0.22, 0.05, mat, { seg: 16, radial: 10, flare: 0.5 }));
  const cl = [];
  for (let i = 0; i < 7; i++) {
    const k = 1 - i / 7.6, y = h * (0.26 + i * 0.1), rad = w * 0.5 * (0.35 + k * 0.65);
    for (let j = 0; j < 4 + (i < 4 ? 2 : 0); j++) { const a = j * 6.28 / 5 + i + r(), d = rad * 0.55; cl.push([Math.cos(a) * d, y + (r() - 0.5) * 0.1, Math.sin(a) * d, rad * 0.5, h * 0.045, rad * 0.5]); }
    cl.push([0, y + 0.05, 0, rad * 0.6, h * 0.05, rad * 0.6]);
  }
  cl.push([0, h * 0.97, 0, w * 0.1, h * 0.05, w * 0.1]);
  foliage(g, cl, c, 31, { kind: 'ac', size: Math.max(0.4, w * 0.12), dens: 14, droop: 0.2 }); void th;
}
export function copac_cipres({ g, w, h, c }) {
  const r = rng(17), cl = [];
  g.add(taperTube([V(0, 0, 0), V(0, h * 0.1, 0)], 0.06, 0.05, barkMat('#4a3a2c'), { seg: 3, radial: 8 }));
  for (let i = 0; i < 9; i++) { const t = i / 8, prof = Math.sin(Math.PI * Math.min(1, 0.22 + t * 0.85)) ** 0.7, rad = w * 0.5 * prof; cl.push([(r() - 0.5) * 0.04, h * (0.12 + t * 0.82), (r() - 0.5) * 0.04, Math.max(0.08, rad * 0.9), h * 0.085, Math.max(0.08, rad * 0.9)]); }
  foliage(g, cl, c, 17, { kind: 'ac', size: Math.max(0.28, w * 0.35), dens: 18, droop: 0.1, core: 0.5 });
}
export function copac_bambus({ g, w, h, c }) {
  const r = rng(41), cm = new THREE.MeshStandardMaterial({ color: c || '#6f9a45', roughness: 0.45 }), nodeM = new THREE.MeshStandardMaterial({ color: '#4f6f32', roughness: 0.6 }), cl = [];
  for (let i = 0; i < 16; i++) {
    const a = r() * 6.28, rad = Math.sqrt(r()) * w * 0.42, hh = h * (0.72 + r() * 0.28), x = Math.cos(a) * rad, z = Math.sin(a) * rad, lean = (r() - 0.5) * 0.18, rc = 0.016 + r() * 0.01;
    const n = 8; for (let k = 0; k < n; k++) {
      const y0 = (k / n) * hh, y1 = ((k + 1) / n) * hh, seg = new THREE.Mesh(new THREE.CylinderGeometry(rc * (1 - (k + 1) / n * 0.4), rc * (1 - k / n * 0.4), y1 - y0 - 0.01, 8), cm);
      seg.position.set(x + lean * y0 * 0.5, (y0 + y1) / 2, z); seg.rotation.z = -lean * 0.5; seg.castShadow = true; g.add(seg);
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(rc * 1.25, rc * 1.25, 0.012, 8), nodeM); ring.position.set(x + lean * y1 * 0.5, y1, z); g.add(ring);
    }
    cl.push([x + lean * hh * 0.5, hh * 0.86, z, 0.42, 0.55, 0.42]);
  }
  foliage(g, cl, '#5f9a3c', 41, { size: 0.34, dens: 16, droop: 0.4, core: 0 });
}

// ---------- flori ----------
const ori = (yaw, pitch, roll = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ'));
function bag(geo, mat) {
  const ms = [], cs = [];
  return {
    add(x, y, z, q, sx, sy, sz, col) { ms.push(new THREE.Matrix4().compose(V(x, y, z), q, V(sx, sy, sz))); cs.push(new THREE.Color(col)); },
    build(g) {
      if (!ms.length) return; const im = new THREE.InstancedMesh(geo, mat, ms.length);
      ms.forEach((m, i) => { im.setMatrixAt(i, m); im.setColorAt(i, cs[i]); }); im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true;
      im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; g.add(im);
    },
  };
}
const shadeOf = (hex, r, k = 0.12) => '#' + new THREE.Color(hex).offsetHSL((r() - 0.5) * 0.02, (r() - 0.5) * 0.1, (r() - 0.5) * k).getHexString();
let kit;
function flowerKit() {
  if (kit) return kit;
  const stem = new THREE.CylinderGeometry(0.0035, 0.005, 1, 5); stem.translate(0, 0.5, 0);
  const sph = new THREE.SphereGeometry(1, 8, 6), disc = new THREE.CylinderGeometry(1, 1, 1, 14);
  const flat = new THREE.MeshStandardMaterial({ roughness: 0.7, side: THREE.DoubleSide });
  kit = { stem, sph, disc, petal: leafGeometry(0.1, 0.06, 0.45), leaf: leafGeometry(0.18, 0.06, 0.4), blade: leafGeometry(0.34, 0.02, 0.9), flat,
    stemM: new THREE.MeshStandardMaterial({ roughness: 0.8 }), leafM: leafMaterial('#ffffff'), soft: new THREE.MeshStandardMaterial({ roughness: 0.55 }) };
  return kit;
}
function newBags() {
  const k = flowerKit();
  return { stem: bag(k.stem, k.stemM), leaf: bag(k.leaf, k.leafM), petal: bag(k.petal, k.flat), ball: bag(k.sph, k.soft), disc: bag(k.disc, k.soft), blade: bag(k.blade, k.leafM), tiny: bag(k.sph, k.flat) };
}
const buildBags = (g, b) => Object.values(b).forEach((x) => x.build(g));
function bedSoil(g, w, d) { g.add(sbox(w, 0.12, d, 0.03, M.soil(), 0, 0, 0, { seg: 2 })); }
// inel de petale în jurul unui punct; q = orientarea florii; elev = unghiul petalei față de plan (0 = orizontală, 1.5 = verticală)
function ring(b, x, y, z, q, n, elev, sx, sy, colFn, r) {
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + r() * 0.25; b.petal.add(x, y, z, q.clone().multiply(ori(a, Math.PI / 2 - elev + (r() - 0.5) * 0.15)), sx * (0.9 + r() * 0.2), sy * (0.9 + r() * 0.2), 1, colFn(i)); }
}
// tulpină + frunze pe tulpină; întoarce vârful tulpinii și orientarea
function stalk(b, x, y0, z, hh, r, leafCol, { leaves = 2, leafS = 1, thick = 1 } = {}) {
  const q = ori(r() * 6.28, (r() - 0.5) * 0.25, (r() - 0.5) * 0.25), sc = shadeOf(leafCol, r, 0.1);
  b.stem.add(x, y0, z, q, thick, hh, thick, sc);
  const top = V(0, hh, 0).applyQuaternion(q).add(V(x, y0, z));
  for (let i = 0; i < leaves; i++) { const t = 0.2 + (i + r() * 0.5) / leaves * 0.55, p = V(0, hh * t, 0).applyQuaternion(q).add(V(x, y0, z)); b.leaf.add(p.x, p.y, p.z, ori(r() * 6.28, 0.9 + r() * 0.5), leafS * (0.7 + r() * 0.4), leafS * (0.7 + r() * 0.4), 1, shadeOf(leafCol, r, 0.2)); }
  return { top, q };
}
function basal(b, x, z, n, s, leafCol, r, y = 0.1) { for (let i = 0; i < n; i++) b.leaf.add(x + (r() - 0.5) * 0.04, y, z + (r() - 0.5) * 0.04, ori(r() * 6.28, 0.7 + r() * 0.6), s * (0.7 + r() * 0.6), s * (0.8 + r() * 0.5), 1, shadeOf(leafCol, r, 0.25)); }
const GREEN = '#4f8038';

export function flori_margarete({ g, w, d, h, c }) {
  bedSoil(g, w, d); const r = rng(6), b = newBags(), n = Math.round(w * d * 60);
  for (let i = 0; i < n; i++) {
    const x = (r() - 0.5) * (w - 0.12), z = (r() - 0.5) * (d - 0.12), hh = h * (0.55 + r() * 0.5);
    basal(b, x, z, 3, 0.9, GREEN, r);
    const { top, q } = stalk(b, x, 0.1, z, hh, r, GREEN, { leaves: 1, leafS: 0.5 });
    ring(b, top.x, top.y, top.z, q, 14, 0.12, 0.32, 0.3, () => shadeOf(c || '#f7f7f2', r, 0.06), r);
    b.ball.add(top.x, top.y + 0.004, top.z, q, 0.014, 0.008, 0.014, '#f0b400');
  }
  buildBags(g, b);
}
export function flori_lalele({ g, w, d, h, c, c2 }) {
  bedSoil(g, w, d); const r = rng(4), b = newBags(), n = Math.round(w * d * 48);
  for (let i = 0; i < n; i++) {
    const x = (r() - 0.5) * (w - 0.12), z = (r() - 0.5) * (d - 0.12), hh = h * (0.7 + r() * 0.4), col = r() > 0.35 ? c : (c2 || c);
    for (let k = 0; k < 3; k++) b.leaf.add(x, 0.1, z, ori(k * 2.1 + r(), 1.0 + r() * 0.3), 1.2, 1.7 + r() * 0.5, 1, shadeOf('#4a7d3a', r, 0.2));
    const { top, q } = stalk(b, x, 0.1, z, hh, r, '#4a7d3a', { leaves: 0 });
    ring(b, top.x, top.y - 0.01, top.z, q, 6, 1.25, 0.5, 0.58, () => shadeOf(col, r, 0.1), r);
    ring(b, top.x, top.y, top.z, q, 3, 1.35, 0.4, 0.45, () => shadeOf(col, r, 0.1), r);
  }
  buildBags(g, b);
}
export function flori_trandafiri({ g, w, d, h, c, c2 }) {
  bedSoil(g, w, d); const r = rng(8), b = newBags(), nb = Math.max(3, Math.round(w * d * 6));
  for (let i = 0; i < nb; i++) {
    const bx = (r() - 0.5) * (w - 0.35), bz = (r() - 0.5) * (d - 0.3);
    for (let k = 0; k < 7; k++) basal(b, bx + (r() - 0.5) * 0.25, bz + (r() - 0.5) * 0.2, 1, 1.4, '#3f6b33', r, 0.1 + r() * 0.12);
    for (let s = 0; s < 5; s++) {
      const x = bx + (r() - 0.5) * 0.3, z = bz + (r() - 0.5) * 0.25, hh = h * (0.55 + r() * 0.45), col = r() > 0.3 ? c : (c2 || c);
      const { top, q } = stalk(b, x, 0.1, z, hh, r, '#3f6b33', { leaves: 3, leafS: 0.7, thick: 1.5 });
      ring(b, top.x, top.y, top.z, q, 5, 0.9, 0.34, 0.4, () => shadeOf(col, r, 0.1), r);
      ring(b, top.x, top.y + 0.01, top.z, q, 7, 0.55, 0.42, 0.5, () => shadeOf(col, r, 0.1), r);
      ring(b, top.x, top.y + 0.02, top.z, q, 9, 0.25, 0.5, 0.6, () => shadeOf(col, r, 0.1), r);
      b.ball.add(top.x, top.y + 0.015, top.z, q, 0.02, 0.016, 0.02, shadeOf(col, r, -0.1));
    }
  }
  buildBags(g, b);
}
export function flori_hortensii({ g, w, d, h, c, c2 }) {
  bedSoil(g, w, d); const r = rng(61), b = newBags(), nb = Math.max(3, Math.round(w * d * 4.5));
  for (let i = 0; i < nb; i++) {
    const bx = (r() - 0.5) * (w - 0.4), bz = (r() - 0.5) * (d - 0.4);
    for (let k = 0; k < 14; k++) b.leaf.add(bx + (r() - 0.5) * 0.3, 0.12 + r() * h * 0.3, bz + (r() - 0.5) * 0.3, ori(r() * 6.28, 0.5 + r() * 0.5), 1.7, 2.1, 1, shadeOf('#3f6b35', r, 0.2));
    for (let s = 0; s < 6; s++) {
      const x = bx + (r() - 0.5) * 0.4, z = bz + (r() - 0.5) * 0.35, hh = h * (0.7 + r() * 0.3), R = 0.1 + r() * 0.04;
      const { top } = stalk(b, x, 0.1, z, hh, r, '#4a7a3c', { leaves: 0, thick: 1.6 });
      const base = r() > 0.4 ? c : (c2 || c);
      for (let f = 0; f < 46; f++) {
        const u = r(), a = r() * 6.28, el = Math.acos(1 - u * 0.9), nrm = V(Math.sin(el) * Math.cos(a), Math.cos(el), Math.sin(el) * Math.sin(a));
        const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), nrm), p = nrm.clone().multiplyScalar(R);
        b.ball.add(top.x + p.x, top.y + p.y * 0.8, top.z + p.z, q, 0.026, 0.008, 0.026, '#' + new THREE.Color(base).lerp(new THREE.Color(c2 || c), r() * 0.5).offsetHSL(0, 0, (r() - 0.5) * 0.12).getHexString());
      }
    }
  }
  buildBags(g, b);
}
export function flori_floarea_soarelui({ g, w, d, h, c }) {
  bedSoil(g, w, d); const r = rng(71), b = newBags(), n = Math.max(4, Math.round(w * d * 9));
  for (let i = 0; i < n; i++) {
    const x = (r() - 0.5) * (w - 0.25), z = (r() - 0.5) * (d - 0.25), hh = h * (0.72 + r() * 0.28);
    const { top, q } = stalk(b, x, 0.1, z, hh, r, '#4f7a38', { leaves: 6, leafS: 2.4, thick: 3 });
    const qh = q.clone().multiply(ori(r() * 6.28, 1.0 + r() * 0.3)), pc = c || '#f4b400';
    for (const [cnt, el, k] of [[20, 0.08, 1], [20, 0.3, 0.85]]) ring(b, top.x, top.y, top.z, qh, cnt, el, 0.8 * k, 1.5 * k, () => shadeOf(pc, r, 0.1), r);
    b.disc.add(top.x, top.y, top.z, qh, 0.09, 0.03, 0.09, '#3c2614');
    b.disc.add(top.x, top.y + 0.006, top.z, qh, 0.045, 0.034, 0.045, '#6a4a1c');
  }
  buildBags(g, b);
}
export function flori_pajiste({ g, w, d, h, c, c2 }) {
  bedSoil(g, w, d); const r = rng(81), b = newBags(), cols = [c || '#e8382a', c2 || '#f4c430', '#ffffff', '#7a5cd0', '#e8382a'];
  // iarbă înaltă, mai multe nuanțe
  const nb = Math.round(w * d * 110);
  for (let i = 0; i < nb; i++) { const x = (r() - 0.5) * (w - 0.05), z = (r() - 0.5) * (d - 0.05); b.blade.add(x, 0.1, z, ori(r() * 6.28, 0.15 + r() * 0.55), 0.8, 0.7 + r() * 1.4, 1, shadeOf(r() > 0.3 ? '#6f9a45' : '#a8b45a', r, 0.25)); }
  const n = Math.round(w * d * 40);
  for (let i = 0; i < n; i++) {
    const x = (r() - 0.5) * (w - 0.1), z = (r() - 0.5) * (d - 0.1), hh = h * (0.5 + r() * 0.55), kind = Math.floor(r() * 4), col = cols[Math.floor(r() * cols.length)];
    const { top, q } = stalk(b, x, 0.1, z, hh, r, '#5f8a3c', { leaves: 1, leafS: 0.45 });
    if (kind === 0) { ring(b, top.x, top.y, top.z, q, 4, 0.25, 0.42, 0.42, () => shadeOf('#e03020', r, 0.08), r); b.ball.add(top.x, top.y + 0.004, top.z, q, 0.009, 0.008, 0.009, '#2a1a16'); }
    else if (kind === 1) { ring(b, top.x, top.y, top.z, q, 8, 0.45, 0.24, 0.24, () => shadeOf('#5a78d8', r, 0.1), r); }
    else if (kind === 2) { ring(b, top.x, top.y, top.z, q, 5, 0.3, 0.26, 0.26, () => shadeOf('#f4c820', r, 0.08), r); }
    else { ring(b, top.x, top.y, top.z, q, 7, 0.2, 0.3, 0.3, () => shadeOf(col, r, 0.1), r); b.ball.add(top.x, top.y + 0.003, top.z, q, 0.009, 0.006, 0.009, '#f0c000'); }
  }
  buildBags(g, b);
}
// ---------- tufe, topiare și plante decorative (din pozele de inspirație) ----------
export function tufa_buxus({ g, w, h, c }) {
  const r = rng(w * 100 + 3), cl = [[0, h * 0.5, 0, w * 0.5, h * 0.5, w * 0.5]];
  for (let i = 0; i < 3; i++) { const a = r() * 6.28; cl.push([Math.cos(a) * w * 0.18, h * (0.4 + r() * 0.25), Math.sin(a) * w * 0.18, w * 0.34, h * 0.34, w * 0.34]); }
  foliage(g, cl, c || '#3f6f35', 77 + Math.round(w * 10), { size: Math.max(0.1, w * 0.2), dens: 46, core: 0.85 });
}
export function topiar_spirala({ g, w, h, c }) {
  const r = rng(19), cl = [], n = 6;
  g.add(taperTube([V(0, 0, 0), V(0, h * 0.15, 0)], 0.05, 0.04, barkMat('#5a4a3a'), { seg: 3, radial: 8 }));
  for (let i = 0; i < n; i++) { const t = i / (n - 1), rad = w * 0.5 * (1 - t * 0.78), a = i * 1.4; cl.push([Math.cos(a) * w * 0.07 * (1 - t), h * (0.2 + t * 0.72), Math.sin(a) * w * 0.07 * (1 - t), rad, h * 0.1, rad]); }
  foliage(g, cl, c || '#356a33', 19, { size: Math.max(0.12, w * 0.22), dens: 42, core: 0.85 }); void r;
}
export function copac_pom({ g, w, h, c }) {
  // copac tuns în „nori” (ca bonsaiul din poze): trunchi răsucit și 4–5 perne turtite de frunziș
  const r = rng(29), mat = barkMat('#7a6648'), cl = [];
  g.add(taperTube([V(0, 0, 0), V(w * 0.12, h * 0.25, w * 0.05), V(-w * 0.08, h * 0.5, -w * 0.04), V(w * 0.04, h * 0.7, 0)], 0.16, 0.07, mat, { seg: 20, radial: 10, flare: 0.5, lump: 0.1 }));
  const pads = [[-0.32, 0.55, 0.05, 0.34], [0.34, 0.62, -0.05, 0.32], [0.0, 0.82, 0.0, 0.36], [-0.12, 0.45, -0.3, 0.26], [0.15, 0.4, 0.3, 0.24]];
  for (const [dx, dy, dz, k] of pads) {
    g.add(taperTube([V(w * 0.03, h * (dy - 0.2), 0), V(dx * w * 0.5, h * (dy - 0.08), dz * w * 0.5), V(dx * w, h * dy - 0.05, dz * w)], 0.05, 0.03, mat, { seg: 6, radial: 6 }));
    cl.push([dx * w, h * dy, dz * w, w * k * (0.9 + r() * 0.2), w * k * 0.38, w * k * (0.9 + r() * 0.2)]);
  }
  foliage(g, cl, c || '#4f7a45', 29, { size: Math.max(0.2, w * 0.1), dens: 40, core: 0.8 });
}
function rosette(g, w, h, color, { n = [9, 8, 6], elev = [0.35, 0.8, 1.15], wid = 1.4, len = 1 } = {}, seed = 1) {
  const r = rng(seed), b = newBags(), s = (h / 0.18) * len;
  n.forEach((cnt, k) => { for (let i = 0; i < cnt; i++) { const a = (i / cnt) * 6.28 + k + r() * 0.3, e = elev[k] + (r() - 0.5) * 0.15; b.leaf.add(0, 0.02 + k * 0.03, 0, ori(a, Math.PI / 2 - e), s * wid * (0.85 + r() * 0.3) * (1 - k * 0.1), s * (0.8 + r() * 0.3) * (1 - k * 0.12), 1, shadeOf(color, r, 0.12)); } });
  void w; buildBags(g, b);
}
export const agave = ({ g, w, h, c }) => rosette(g, w, h, c || '#6f958b', { n: [10, 9, 7, 5], elev: [0.3, 0.65, 0.95, 1.25], wid: 1.7 }, 3);
export const planta_rosie = ({ g, w, h, c }) => rosette(g, w, h, c || '#8a2a46', { n: [8, 8, 7], elev: [0.5, 0.95, 1.3], wid: 0.55, len: 1.2 }, 5);
export const hosta = ({ g, w, h, c }) => rosette(g, w, h, c || '#4f8a4a', { n: [8, 7, 5], elev: [0.15, 0.4, 0.7], wid: 2.3, len: 0.9 }, 8);
void taperTube;

// strat de flori pentru zone: plante cu petale, frunze de bază și câteva rozete (în loc de bile)
export function flowerBedZone(g, pts, area, colors, within, seed = 7) {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const r = rng(seed), b = newBags(), want = Math.min(1500, Math.round(area * 22)), cols = colors && colors.length ? colors : ['#e0457b', '#f4c430', '#f7f2ea', '#9b59d0', '#ff7a3d'];
  let n = 0;
  for (let i = 0; i < want * 4 && n < want; i++) {
    const x = x0 + r() * (x1 - x0), z = y0 + r() * (y1 - y0); if (!within(x, z, pts)) continue; n++;
    const kind = r(), col = cols[Math.floor(r() * cols.length)];
    basal(b, x, z, 3, 0.9, '#3f7a35', r, 0.02);
    if (kind < 0.12) { for (let k = 0; k < 6; k++) b.leaf.add(x, 0.02, z, ori(k * 1.05 + r(), 0.3 + r() * 0.3), 2.4, 2.0, 1, shadeOf('#3e7a42', r, 0.2)); continue; }
    const hh = 0.18 + r() * 0.3, { top, q } = stalk(b, x, 0.02, z, hh, r, '#4a7d3a', { leaves: 1, leafS: 0.45 });
    if (kind < 0.6) ring(b, top.x, top.y, top.z, q, 9, 0.2, 0.34, 0.32, () => shadeOf(col, r, 0.08), r);
    else ring(b, top.x, top.y, top.z, q, 6, 1.0, 0.45, 0.5, () => shadeOf(col, r, 0.08), r);
    b.ball.add(top.x, top.y + 0.004, top.z, q, 0.011, 0.007, 0.011, '#f0c000');
  }
  buildBags(g, b);
}

void cylinder; void ball;

export const FURN_NATURAL = {
  copac_stejar, copac_artar, copac_cires, copac_magnolie, copac_maslin, copac_salcie, copac_cedru, copac_cipres, copac_bambus,
  flori_margarete, flori_lalele, flori_trandafiri, flori_hortensii, flori_floarea_soarelui, flori_pajiste,
  tufa_buxus, tufa_buxus_mare: (c) => tufa_buxus(c), topiar_spirala, copac_pom, agave, planta_rosie, hosta,
};
