// Natura din jurul casei: cer cu nori și soare, pădurea de la orizont, iarbă cu fire, copaci și plante mai naturale.
import * as THREE from 'three';

function rng(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }
const matCache = new Map();
function m(color, opts = {}) {
  const k = color + JSON.stringify(opts);
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...opts }));
  return matCache.get(k);
}
const shade = (hex, a) => '#' + new THREE.Color(hex).offsetHSL(0, 0, a).getHexString();

// ---------- cerul ----------
// textură echirectangulară: gradient, nori moi și strălucirea soarelui; dir = direcția soarelui (vector unitar)
let cloudLayer = null;
function clouds(W, H) {
  if (cloudLayer) return cloudLayer;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
  const r = rng(4242);
  for (let i = 0; i < 70; i++) {
    const cx = r() * W, v = 0.06 + Math.pow(r(), 1.6) * 0.36, cy = H * v, s = (30 + r() * 120) * (1 - v * 1.2) * (W / 2048);
    const n = 5 + Math.floor(r() * 8);
    for (let k = 0; k < n; k++) {
      const x = cx + (r() - 0.5) * s * 3.2, y = cy + (r() - 0.5) * s * 0.5, rr = s * (0.5 + r() * 0.7);
      for (const dx of [-W, 0, W]) {
        const gr = g.createRadialGradient(x + dx, y, 0, x + dx, y, rr);
        gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.beginPath(); g.ellipse(x + dx, y, rr, rr * 0.45, 0, 0, Math.PI * 2); g.fill();
      }
    }
  }
  return (cloudLayer = cv);
}
export function skyTexture({ top, mid, bottom, sunDir, sunColor, day, cloudiness = 1 }) {
  const W = 2048, H = 1024, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, top); gr.addColorStop(0.42, mid); gr.addColorStop(0.5, mid); gr.addColorStop(0.505, bottom); gr.addColorStop(1, bottom);
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  // strălucirea soarelui
  if (sunDir && sunDir.y > -0.15) {
    const u = Math.atan2(sunDir.z, sunDir.x) / (2 * Math.PI) + 0.5, v = Math.asin(Math.max(-1, Math.min(1, sunDir.y))) / Math.PI + 0.5;
    const sx = (1 - u) * W, sy = (1 - v) * H, c = new THREE.Color(sunColor);
    for (const dx of [-W, 0, W]) {
      const glow = g.createRadialGradient(sx + dx, sy, 0, sx + dx, sy, H * 0.45);
      glow.addColorStop(0, `rgba(${c.r * 255 | 0},${c.g * 255 | 0},${c.b * 255 | 0},${0.55 * (0.4 + 0.6 * day)})`);
      glow.addColorStop(0.15, `rgba(${c.r * 255 | 0},${c.g * 255 | 0},${c.b * 255 | 0},0.18)`); glow.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = glow; g.fillRect(0, 0, W, H);
      if (sunDir.y > 0) { g.fillStyle = 'rgba(255,252,240,0.95)'; g.beginPath(); g.arc(sx + dx, sy, 9, 0, Math.PI * 2); g.fill(); }
    }
  }
  // norii: albi ziua, aurii la apus, gri-albăstrui noaptea
  if (cloudiness > 0) {
    g.globalAlpha = Math.min(1, cloudiness) * (0.25 + 0.75 * day);
    g.drawImage(clouds(W, H), 0, 0);
    g.globalAlpha = 1;
  }
  const t = new THREE.CanvasTexture(cv); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- pădurea de la orizont ----------
// patru tipuri de copaci (două foioase, două rășinoase), fiecare dintr-o singură geometrie cu zeci de smocuri neregulate,
// multiplicate cu InstancedMesh: silueta e cu goluri și cu margini zimțate, nu bile sau conuri perfecte.
function mergeGeos(list) {
  const pos = [], nrm = [], uv = [], col = [], idx = []; let off = 0;
  for (const { geo, color } of list) {
    const p = geo.attributes.position, n = geo.attributes.normal, u = geo.attributes.uv, c = new THREE.Color();
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nrm.push(n.getX(i), n.getY(i), n.getZ(i)); uv.push(u.getX(i), u.getY(i)); const k = Array.isArray(color) ? color[i] : color; c.set(k); col.push(c.r, c.g, c.b); }
    if (geo.index) for (let i = 0; i < geo.index.count; i++) idx.push(geo.index.getX(i) + off); else for (let i = 0; i < p.count; i++) idx.push(i + off);
    off += p.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  return g;
}
function lumpy(geo, seed, amp) {
  const p = geo.attributes.position, v = new THREE.Vector3(), r = rng(seed);
  const bumps = Array.from({ length: 7 }, () => [new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), 0.08 + r() * amp]);
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = v.clone().normalize(); let k = 1; for (const [b, a] of bumps) k += a * Math.max(0, n.dot(b)) ** 2; v.multiplyScalar(k); p.setXYZ(i, v.x, v.y, v.z); }
  geo.computeVertexNormals(); return geo;
}
function forestProto(kind, seed) {
  const r = rng(seed), parts = [], tint = (l, jit = 0.04) => '#' + new THREE.Color().setHSL(0.27 + (r() - 0.5) * jit, 0.32, l).getHexString();
  const trunk = new THREE.CylinderGeometry(0.018, 0.03, 0.55, 6); trunk.translate(0, 0.275, 0);
  parts.push({ geo: trunk, color: '#4a3b2b' });
  if (kind === 'broad') {
    for (let i = 0; i < 11; i++) {
      const a = r() * 6.28, d = Math.sqrt(r()) * 0.24, y = 0.62 + (r() - 0.35) * 0.3, rr = 0.1 + r() * 0.1;
      const gg = lumpy(new THREE.SphereGeometry(1, 10, 7), seed * 17 + i, 0.35); gg.scale(rr, rr * 0.82, rr); gg.translate(Math.cos(a) * d, y, Math.sin(a) * d);
      parts.push({ geo: gg, color: tint(0.07 + (y - 0.4) * 0.22 + r() * 0.04) });
    }
  } else {
    const tiers = 9;
    for (let i = 0; i < tiers; i++) {
      const k = 1 - i / tiers, ch = 0.2, y = 0.14 + i * 0.095, rad = 0.2 * (0.18 + k * 0.82), geo = new THREE.ConeGeometry(rad, ch, 14, 1, true), p = geo.attributes.position, v = new THREE.Vector3(), ph = r() * 6;
      for (let j = 0; j < p.count; j++) { v.fromBufferAttribute(p, j); const t = (ch / 2 - v.y) / ch, ang = Math.atan2(v.z, v.x), f = 1 + t * (0.28 * Math.sin(ang * 7 + ph) + 0.12 * Math.sin(ang * 13 + ph)); v.x *= f; v.z *= f; v.y -= t * t * ch * 0.3; p.setXYZ(j, v.x, v.y, v.z); }
      geo.computeVertexNormals(); geo.translate(0, y + ch / 2, 0); geo.rotateY(r() * 6);
      parts.push({ geo, color: tint(0.05 + (1 - k) * 0.012 + r() * 0.02, 0.06) });
    }
  }
  return mergeGeos(parts);
}
export function treeLine(center, radius = 95, count = 340) {
  const grp = new THREE.Group(); grp.userData.treeLine = true;
  const r = rng(77), protos = [['broad', 3], ['broad', 8], ['conifer', 5], ['conifer', 12]].map(([k, s]) => forestProto(k, s));
  const lm = new THREE.MeshStandardMaterial({ roughness: 1, color: '#ffffff', vertexColors: true, map: leafMap(), bumpMap: leafMap(), bumpScale: 2 });
  const per = protos.map(() => []);
  for (let i = 0; i < count; i++) { const a = r() * Math.PI * 2, d = radius * (0.75 + r() * 0.55), h = 7 + r() * 11, pick = r() < 0.38 ? 2 + (r() < 0.5 ? 0 : 1) : (r() < 0.5 ? 0 : 1); per[pick].push([center.x + Math.cos(a) * d, center.z + Math.sin(a) * d, h, r()]); }
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), col = new THREE.Color();
  protos.forEach((geo, k) => {
    const list = per[k], im = new THREE.InstancedMesh(geo, lm, Math.max(1, list.length)); im.count = list.length;
    list.forEach(([x, z, h, rv], i) => {
      const wd = h * (k < 2 ? 1.0 + rv * 0.5 : 0.7 + rv * 0.3);
      M.compose(p.set(x, 0, z), q.setFromEuler(new THREE.Euler(0, rv * 40, 0)), s.set(wd, h, wd)); im.setMatrixAt(i, M);
      im.setColorAt(i, col.setHSL(0.24 + rv * 0.12, 0.35, 0.8 + (rv - 0.5) * 0.4));
    });
    im.castShadow = false; im.receiveShadow = false; im.frustumCulled = false; grp.add(im);
  });
  return grp;
}

// ---------- iarbă cu fire ----------
// area = {x1, z1, x2, z2}; skip(x, z) = true unde nu crește iarbă (casă, alei, piscină)
export function grassField(area, skip, density = 14, seed = 9) {
  const r = rng(seed);
  // un smoc: 5 fire subțiri, ușor aplecate
  const pos = [], nrm = [];
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + 0.3, ox = Math.cos(a) * 0.025, oz = Math.sin(a) * 0.025, w = 0.005, h = 0.045 + (k % 3) * 0.02, lean = 0.02;
    const px = -Math.sin(a) * w, pz = Math.cos(a) * w, tx = ox + Math.cos(a) * lean, tz = oz + Math.sin(a) * lean;
    pos.push(ox - px, 0, oz - pz, ox + px, 0, oz + pz, tx, h, tz);
    for (let i = 0; i < 3; i++) nrm.push(0, 1, 0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, side: THREE.DoubleSide });
  const A = (area.x2 - area.x1) * (area.z2 - area.z1), max = Math.min(220000, Math.round(A * density));
  const mesh = new THREE.InstancedMesh(geo, mat, max);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), col = new THREE.Color(), e = new THREE.Euler();
  let n = 0;
  for (let i = 0; i < max; i++) {
    const x = area.x1 + r() * (area.x2 - area.x1), z = area.z1 + r() * (area.z2 - area.z1);
    if (skip(x, z)) continue;
    const sc = 0.7 + r() * 0.9;
    M.compose(p.set(x, 0, z), q.setFromEuler(e.set(0, r() * 6.28, 0)), s.set(sc, sc * (0.8 + r() * 0.6), sc));
    mesh.setMatrixAt(n, M); mesh.setColorAt(n, col.setHSL(0.22 + r() * 0.05, 0.4 + r() * 0.15, 0.17 + r() * 0.1)); n++;
  }
  mesh.count = n; mesh.receiveShadow = true; mesh.castShadow = false; mesh.userData.grass = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

// ---------- copaci și plante ----------
// un nor de frunze: icosaedru deformat, ca să nu arate ca o bilă perfectă
const clumpCache = new Map();
function clumpGeo(seed) {
  if (clumpCache.has(seed)) return clumpCache.get(seed);
  const g = new THREE.SphereGeometry(1, 18, 12), p = g.attributes.position, r = rng(seed * 31 + 7), v = new THREE.Vector3();
  const bumps = Array.from({ length: 9 }, () => [new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), 0.1 + r() * 0.2]);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const n = v.clone().normalize();
    // deformare din direcție (nu aleatoare pe vârf), ca marginile să rămână lipite
    let k = 1 + 0.05 * Math.sin(n.x * 9 + seed) * Math.sin(n.y * 7) * Math.sin(n.z * 8 + seed * 2); for (const [b, a] of bumps) k += a * Math.max(0, n.dot(b)) ** 3;
    v.multiplyScalar(k); v.y *= 0.85; p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals(); clumpCache.set(seed, g); return g;
}
// textura de frunziș: mii de frunze mici, deschise și închise, ca să nu pară plastic
let leafTex = null;
function leafMap() {
  if (leafTex) return leafTex;
  const n = 256, cv = document.createElement('canvas'); cv.width = cv.height = n; const g = cv.getContext('2d'), r = rng(321);
  g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, n, n);
  for (let i = 0; i < 2600; i++) { const l = 150 + r() * 105; g.fillStyle = `rgb(${l},${l},${l})`; g.save(); g.translate(r() * n, r() * n); g.rotate(r() * 6.28); g.beginPath(); g.ellipse(0, 0, 2 + r() * 3, 1 + r() * 1.5, 0, 0, 6.28); g.fill(); g.restore(); }
  leafTex = new THREE.CanvasTexture(cv); leafTex.wrapS = leafTex.wrapT = THREE.RepeatWrapping; leafTex.repeat.set(3, 2); leafTex.colorSpace = THREE.SRGBColorSpace;
  return leafTex;
}
function clump(seed, color, r, x, y, z) {
  const o = new THREE.Mesh(clumpGeo(seed % 6), m(color, { roughness: 0.95, map: leafMap(), bumpMap: leafMap(), bumpScale: 2 }));
  o.scale.setScalar(r); o.position.set(x, y, z); o.rotation.y = seed; o.castShadow = o.receiveShadow = true; return o;
}
// ---------- frunziș din „cărți” de frunze ----------
// în loc de bile netede: sute de pătrate mici cu frunze desenate (transparente pe margini), întoarse în toate direcțiile.
// Normalele arată în afara coroanei, ca lumina să cadă ca pe un volum de frunze și nu ca pe foi plate.
const cardTex = {};
function leafCardMap(kind) {
  if (cardTex[kind]) return cardTex[kind];
  const n = 512, cv = document.createElement('canvas'); cv.width = cv.height = n; const g = cv.getContext('2d'), r = rng(kind === 'ac' ? 911 : 517);
  g.clearRect(0, 0, n, n);
  if (kind === 'ac') {
    // crenguță de brad: o tulpină și ace dese pe ambele părți
    for (let b = 0; b < 3; b++) {
      const x0 = n * (0.2 + b * 0.3), y0 = n * 0.95, x1 = x0 + (r() - 0.5) * n * 0.2, y1 = n * 0.06;
      g.strokeStyle = 'rgb(90,80,70)'; g.lineWidth = 4; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
      for (let i = 0; i < 70; i++) {
        const t = i / 70, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, len = n * 0.11 * (1 - t * 0.5);
        for (const sd of [-1, 1]) { const l = 170 + r() * 85 | 0; g.strokeStyle = `rgb(${l},${l},${l})`; g.lineWidth = 5; g.beginPath(); g.moveTo(x, y); g.lineTo(x + sd * len * (0.8 + r() * 0.3), y - len * 0.45); g.stroke(); }
      }
    }
  } else if (kind === 'floare') {
    // ciorchini de flori cu 5 petale (se colorează din culoarea vârfurilor) și câteva frunze mici
    g.strokeStyle = 'rgb(70,55,45)'; g.lineWidth = 3;
    for (let b = 0; b < 4; b++) { g.beginPath(); g.moveTo(n / 2, n); g.quadraticCurveTo(n * (0.2 + r() * 0.6), n * 0.55, n * (0.1 + r() * 0.8), n * (0.08 + r() * 0.3)); g.stroke(); }
    for (let i = 0; i < 14; i++) { const x = n * (0.1 + r() * 0.8), y = n * (0.1 + r() * 0.8), rot = r() * 6.28; g.save(); g.translate(x, y); g.rotate(rot); g.fillStyle = 'rgb(120,120,120)'; g.beginPath(); g.ellipse(0, 0, 16, 7, 0, 0, 6.3); g.fill(); g.restore(); }
    for (let i = 0; i < 70; i++) {
      const x = n * (0.06 + r() * 0.88), y = n * (0.05 + r() * 0.88), R = 9 + r() * 9, rot = r() * 6.28, l = 215 + r() * 40 | 0;
      g.save(); g.translate(x, y); g.rotate(rot);
      for (let p = 0; p < 5; p++) { g.rotate(Math.PI * 2 / 5); g.fillStyle = `rgb(${l},${l - 6},${l - 4})`; g.beginPath(); g.ellipse(R * 0.55, 0, R * 0.55, R * 0.42, 0, 0, 6.3); g.fill(); }
      g.fillStyle = 'rgb(150,110,60)'; g.beginPath(); g.arc(0, 0, R * 0.16, 0, 6.3); g.fill(); g.restore();
    }
  } else if (kind === 'salcie') {
    // fire lungi, atârnate, cu frunze înguste pe ambele părți
    for (let b = 0; b < 7; b++) {
      const x0 = n * (0.06 + b * 0.14 + r() * 0.04), sway = (r() - 0.5) * n * 0.06;
      g.strokeStyle = 'rgb(110,95,70)'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x0, 0); g.quadraticCurveTo(x0 + sway, n * 0.5, x0 - sway * 0.5, n); g.stroke();
      for (let i = 0; i < 52; i++) {
        const t = (i + r()) / 52, y = t * n, x = x0 + sway * 2 * t * (1 - t) * 2 - sway * 0.5 * t * t;
        for (const sd of [-1, 1]) { const l = 160 + r() * 95 | 0; g.save(); g.translate(x, y); g.rotate(sd * (0.7 + r() * 0.5)); g.fillStyle = `rgb(${l},${l},${l})`; g.beginPath(); g.ellipse(0, n * 0.03, n * 0.012, n * 0.034, 0, 0, 6.3); g.fill(); g.restore(); }
      }
    }
  } else {
    // ramură cu frunze ovale, fiecare cu altă nuanță și cu nervura din mijloc
    g.strokeStyle = 'rgb(95,80,65)'; g.lineWidth = 3;
    for (let b = 0; b < 5; b++) { g.beginPath(); g.moveTo(n / 2, n); g.quadraticCurveTo(n * (0.2 + r() * 0.6), n * 0.5, n * (0.1 + r() * 0.8), n * (0.05 + r() * 0.3)); g.stroke(); }
    for (let i = 0; i < 150; i++) {
      const x = n * (0.08 + r() * 0.84), y = n * (0.05 + r() * 0.85), rot = r() * 6.28, L = n * (0.035 + r() * 0.03), W = L * (0.45 + r() * 0.2), l = 150 + r() * 105 | 0;
      g.save(); g.translate(x, y); g.rotate(rot);
      g.fillStyle = `rgb(${l},${l},${l})`; g.beginPath(); g.moveTo(-L, 0); g.quadraticCurveTo(0, -W * 1.4, L, 0); g.quadraticCurveTo(0, W * 1.4, -L, 0); g.fill();
      g.strokeStyle = `rgba(0,0,0,0.25)`; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-L, 0); g.lineTo(L, 0); g.stroke(); g.restore();
    }
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true;
  return (cardTex[kind] = t);
}
const cardMats = {};
function cardMaterial(kind) {
  if (cardMats[kind]) return cardMats[kind];
  const mt = new THREE.MeshStandardMaterial({ map: leafCardMap(kind), alphaTest: 0.45, side: THREE.DoubleSide, vertexColors: true, roughness: 0.82, metalness: 0 });
  // normalele nu se întorc pe spatele foii: coroana se luminează ca un volum
  mt.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replaceAll('normal *= faceDirection;', '').replaceAll('normal = normal * faceDirection;', '')); };
  mt.customProgramCacheKey = () => 'leafcard';
  return (cardMats[kind] = mt);
}
// clumps: [[x, y, z, rx, ry, rz], ...]; size = latura unei cărți (m); dens = cărți pe m² de suprafață
export function foliage(g, clumps, color, seed, { kind = 'frunze', size = 0.7, dens = 9, droop = 0, core: coreK = 0.62 } = {}) {
  const r = rng(seed * 13 + 1), pos = [], nrm = [], uv = [], col = [], idx = [];
  const base = new THREE.Color(color), c = new THREE.Color(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), o = new THREE.Vector3(), nn = new THREE.Vector3();
  const corners = [[-0.5, -0.5, 0, 0], [0.5, -0.5, 1, 0], [0.5, 0.5, 1, 1], [-0.5, 0.5, 0, 1]];
  for (const [cx, cy, cz, rx, ry, rz] of clumps) {
    const area = 4 * Math.PI * Math.pow((rx * ry + rx * rz + ry * rz) / 3, 1), count = Math.max(12, Math.min(700, Math.round(area * dens)));
    for (let i = 0; i < count; i++) {
      // punct aproape de suprafața elipsoidului (frunzele sunt mai ales pe exterior)
      o.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1); if (o.lengthSq() < 1e-4) o.set(0, 1, 0); o.normalize();
      const k = 0.55 + 0.45 * Math.pow(r(), 0.35); const px = cx + o.x * rx * k, py = cy + o.y * ry * k, pz = cz + o.z * rz * k;
      const sz = size * (0.7 + r() * 0.6);
      q.setFromEuler(e.set((r() - 0.5) * 2.4 - droop, r() * 6.28, (r() - 0.5) * 2.4));
      // culoare: mai închis spre interior și jos, mai deschis sus
      const lift = 0.16 * o.y + 0.12 * (k - 0.8) + (r() - 0.5) * 0.09;
      c.copy(base).offsetHSL((r() - 0.5) * 0.03, (r() - 0.5) * 0.08, lift);
      const b0 = pos.length / 3;
      for (const [ux, uy, tu, tv] of corners) {
        v.set(ux * sz, uy * sz, 0).applyQuaternion(q); pos.push(px + v.x, py + v.y, pz + v.z);
        nn.set((px + v.x - cx) / rx, (py + v.y - cy) / ry + 0.15, (pz + v.z - cz) / rz).normalize(); nrm.push(nn.x, nn.y, nn.z);
        uv.push(tu, tv); col.push(c.r, c.g, c.b);
      }
      idx.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, cardMaterial(kind)); mesh.castShadow = mesh.receiveShadow = true; g.add(mesh);
  // miez închis, ca prin coroană să nu se vadă cerul ca printr-o sită
  const core = m(shade(color, kind === 'ac' ? -0.02 : -0.08), { roughness: 1 });
  if (coreK > 0) for (const [cx, cy, cz, rx, ry, rz] of clumps) { const s2 = new THREE.Mesh(clumpGeo(seed % 6), core); s2.scale.set(rx * coreK, ry * coreK, rz * coreK); s2.position.set(cx, cy, cz); s2.castShadow = true; s2.receiveShadow = true; g.add(s2); }
}
export function limb(r0, r1, a, b, material) {
  const len = a.distanceTo(b), o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len, 7), material);
  o.position.copy(a).add(b).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); o.castShadow = true; return o;
}
// foios: trunchi, ramuri și 12–18 nori de frunze în mai multe nuanțe
export function deciduous(g, w, h, color, seed = 1, bark = '#5b4630') {
  const r = rng(seed * 97 + 13), bm = m(bark, { roughness: 1 });
  const th = h * 0.42, top = new THREE.Vector3(0, th, 0);
  g.add(limb(Math.max(0.1, w * 0.06), Math.max(0.07, w * 0.04), new THREE.Vector3(0, 0, 0), top, bm));
  const R = w * 0.5, cy = h * 0.62, n = 12 + Math.floor(r() * 6);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + r(), end = new THREE.Vector3(Math.cos(a) * R * 0.55, th + h * (0.15 + r() * 0.2), Math.sin(a) * R * 0.55);
    g.add(limb(w * 0.03, w * 0.015, top.clone().setY(th - 0.2), end, bm));
  }
  const cl = [];
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * R * 0.7, y = cy + (r() - 0.35) * h * 0.38;
    const rr = R * (0.32 + r() * 0.2) * (1 - Math.abs(y - cy) / h * 0.8);
    cl.push([Math.cos(a) * d, y, Math.sin(a) * d, rr, rr * 0.85, rr]);
    // ramuri până în fiecare smoc
    if (i % 2 === 0) g.add(limb(w * 0.018, w * 0.008, new THREE.Vector3(Math.cos(a) * d * 0.3, th + h * 0.08, Math.sin(a) * d * 0.3), new THREE.Vector3(Math.cos(a) * d * 0.9, y - rr * 0.2, Math.sin(a) * d * 0.9), bm));
  }
  foliage(g, cl, color, seed, { size: Math.max(0.45, Math.min(0.9, w * 0.13)) });
}
// conifer: trunchi și 7–9 etaje de „crengi” care se îngustează
export function conifer(g, w, h, color, seed = 1) {
  const r = rng(seed * 53 + 3);
  g.add(limb(0.14, 0.05, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, h * 0.95, 0), m('#4e3b2a', { roughness: 1 })));
  // etaje de ramuri cu margini zimțate care atârnă, nu conuri netede
  const tiers = [];
  const n = 13, needles = m(color, { roughness: 0.95, side: THREE.DoubleSide, map: leafMap(), bumpMap: leafMap(), bumpScale: 3 });
  for (let i = 0; i < n; i++) {
    const k = 1 - i / n, ch = h * 0.17, y = h * 0.1 + i * (h * 0.84 / n), rad = w / 2 * (0.12 + k * 0.92);
    const geo = new THREE.ConeGeometry(rad, ch, 28, 3, true);
    const p = geo.attributes.position, v = new THREE.Vector3(), ph = r() * 6, sp = 7 + Math.floor(r() * 4);
    for (let j = 0; j < p.count; j++) {
      v.fromBufferAttribute(p, j); const t = (ch / 2 - v.y) / ch, a = Math.atan2(v.z, v.x);
      const f = 1 + t * (0.22 * Math.sin(a * sp + ph) + 0.1 * Math.sin(a * 17 + ph * 2));
      v.x *= f; v.z *= f; v.y -= t * t * ch * 0.25 * (1 + Math.sin(a * sp + ph)); p.setXYZ(j, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    const mt = i % 3 === 0 ? needles : m(shade(color, -0.03 + i * 0.004), { roughness: 0.95, side: THREE.DoubleSide, map: leafMap(), bumpMap: leafMap(), bumpScale: 3 });
    const c = new THREE.Mesh(geo, mt);
    c.scale.setScalar(0.86); c.position.y = y + ch / 2; c.rotation.y = r() * 6; c.castShadow = c.receiveShadow = true; g.add(c);
    tiers.push([0, y + ch * 0.45, 0, rad * 0.95, ch * 0.42, rad * 0.95]);
  }
  foliage(g, tiers, shade(color, 0.03), seed, { kind: 'ac', size: Math.max(0.4, w * 0.16), dens: 7, droop: 0.5 });
}
// mesteacăn: trunchi alb cu dungi, coroană aerisită
export function birch(g, w, h, color, seed = 1) {
  const r = rng(seed * 11 + 5);
  const cv = document.createElement('canvas'); cv.width = 32; cv.height = 128; const x = cv.getContext('2d');
  x.fillStyle = '#eae7df'; x.fillRect(0, 0, 32, 128);
  for (let i = 0; i < 26; i++) { x.fillStyle = 'rgba(30,30,30,0.8)'; x.fillRect(r() * 32, r() * 128, 6 + r() * 14, 1 + r() * 3); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  const bm = new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 });
  g.add(limb(0.09, 0.05, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.1, h * 0.85, 0), bm));
  // coroană ovală, aerisită: ramuri subțiri și multe smocuri mici de frunze pe ele
  const tw = m('#3d3a36', { roughness: 1 }), cls = [];
  for (let i = 0; i < 16; i++) {
    const t = r(), y = h * (0.4 + t * 0.52), env = Math.sin(Math.PI * Math.min(1, (y / h - 0.35) / 0.62)), a = r() * Math.PI * 2, d = w * 0.42 * env * (0.4 + r() * 0.6);
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (i % 3 === 0) g.add(limb(0.03, 0.012, new THREE.Vector3(0.05, y - h * 0.12, 0), new THREE.Vector3(x * 0.8, y, z * 0.8), tw));
    const rr = w * (0.13 + r() * 0.08); cls.push([x, y, z, rr, rr * 1.2, rr]);
  }
  foliage(g, cls, color, seed, { size: 0.45, dens: 11, droop: 0.4 });
}
// tuia: coloană verde închis
export function thuja(g, w, h, color, seed = 1) {
  const r = rng(seed + 9);
  const cl = [];
  for (let i = 0; i < 5; i++) { const k = 1 - i / 6, rw = w / 2 * (0.55 + k * 0.45); cl.push([(r() - 0.5) * 0.05, h * (0.18 + i * 0.16), (r() - 0.5) * 0.05, rw, h * 0.17, rw]); }
  foliage(g, cl, color, seed, { kind: 'ac', size: 0.35, dens: 22 });
}
// iarbă decorativă: smoc de frunze lungi, arcuite
export function ornamentalGrass(g, w, h, color, plume, seed = 1) {
  const r = rng(seed + 21), lm = m(color, { roughness: 0.9, side: THREE.DoubleSide }), pm = m(plume, { roughness: 1 });
  for (let i = 0; i < 38; i++) {
    const a = r() * Math.PI * 2, lean = 0.2 + r() * 0.5, len = h * (0.6 + r() * 0.5);
    const geo = new THREE.PlaneGeometry(0.025, len, 1, 4); const p = geo.attributes.position;
    for (let j = 0; j < p.count; j++) { const y = p.getY(j) + len / 2, f = y / len; p.setXYZ(j, p.getX(j) * (1 - f * 0.8), y * (1 - lean * f * f * 0.3), lean * f * f * len * 0.5); }
    geo.computeVertexNormals();
    const b = new THREE.Mesh(geo, lm); b.rotation.y = a; b.position.set(Math.cos(a) * w * 0.08, 0, Math.sin(a) * w * 0.08); b.castShadow = true; g.add(b);
    if (i % 4 === 0) { const s = new THREE.Mesh(new THREE.CapsuleGeometry(0.02, 0.18, 2, 6), pm); s.position.set(Math.cos(a) * lean * len * 0.45, len * 0.92, Math.sin(a) * lean * len * 0.45); s.rotation.z = lean * 0.6; g.add(s); }
  }
}
// bolovan decorativ: piatră rotunjită, neregulată
export function boulder(g, w, h, d, color, seed = 1) {
  const geo = new THREE.IcosahedronGeometry(0.5, 2), p = geo.attributes.position, r = rng(seed * 7 + 1), v = new THREE.Vector3();
  const bumps = Array.from({ length: 6 }, () => [new THREE.Vector3(r() - 0.5, r() * 0.6 - 0.2, r() - 0.5).normalize(), (r() - 0.4) * 0.25]);
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = v.clone().normalize(); let k = 1; for (const [b, a] of bumps) k += a * Math.max(0, n.dot(b)) ** 2; v.multiplyScalar(k); if (v.y < -0.1) v.y = -0.1 - (v.y + 0.1) * 0.1; p.setXYZ(i, v.x * w, (v.y + 0.12) * h * 1.6, v.z * d); }
  geo.computeVertexNormals();
  const o = new THREE.Mesh(geo, m(color, { roughness: 0.95, flatShading: false })); o.castShadow = o.receiveShadow = true; g.add(o);
}
// lavandă: tufe mici cu spice mov
export function lavender(g, w, d, h, color, seed = 1) {
  const r = rng(seed + 3), gm = m('#7b8f6a', { roughness: 0.95 }), fm = m(color, { roughness: 0.9 });
  const n = Math.max(3, Math.round(w * d * 10));
  for (let i = 0; i < n; i++) {
    const x = (r() - 0.5) * w * 0.9, z = (r() - 0.5) * d * 0.9, s = 0.12 + r() * 0.06;
    g.add(clump(i, '#7b8f6a', s, x, s * 0.7, z));
    for (let k = 0; k < 6; k++) { const a = r() * 6.28, o = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.07, 2, 5), fm); o.position.set(x + Math.cos(a) * s * 0.6, s * 1.4 + r() * h * 0.3, z + Math.sin(a) * s * 0.6); g.add(o); }
  }
  void gm;
}
// tufiș: 3–5 nori de frunze lipiți, ușor turtiți
export function shrub(g, w, h, color, seed = 1) {
  const r = rng(seed + 41), n = 3 + Math.floor(r() * 3), cls = [];
  for (let i = 0; i < n; i++) {
    const a = r() * 6.28, d = r() * w * 0.2, rr = w * (0.28 + r() * 0.12);
    cls.push([Math.cos(a) * d, h * 0.45, Math.sin(a) * d, rr, h * 0.5, rr]);
  }
  foliage(g, cls, color, seed, { size: 0.28, dens: 26 });
}

// ---------- plante agățătoare și palmieri ----------
// iederă pe gard sau perete: ciorchini turtiți, cu frunze mici
export function climber(g, clumps, color = '#3f6b33', seed = 1) { foliage(g, clumps, color, seed, { size: 0.2, dens: 38 }); }
let frondTex;
function frondMap() {
  if (frondTex) return frondTex;
  // frunză de palmier: nervură în mijloc și foițe lungi, înclinate spre vârf, pe ambele părți
  const W = 128, H = 512, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d'), r = rng(77);
  g.clearRect(0, 0, W, H); g.strokeStyle = 'rgb(150,140,110)'; g.lineWidth = 4; g.beginPath(); g.moveTo(W / 2, H); g.lineTo(W / 2, 0); g.stroke();
  for (let i = 0; i < 64; i++) {
    const y = H * (0.04 + i / 66), t = 1 - i / 64, len = W * 0.47 * Math.sin(Math.PI * (0.15 + 0.85 * t)) + 4;
    for (const sd of [-1, 1]) { const l = 160 + r() * 90 | 0; g.strokeStyle = `rgb(${l},${l},${l})`; g.lineWidth = 3.2; g.beginPath(); g.moveTo(W / 2, y); g.quadraticCurveTo(W / 2 + sd * len * 0.6, y - 6, W / 2 + sd * len, y - 16 - r() * 8); g.stroke(); }
  }
  frondTex = new THREE.CanvasTexture(cv); frondTex.colorSpace = THREE.SRGBColorSpace; frondTex.anisotropy = 4;
  return frondTex;
}
export function palm(g, w, h, color = '#5b8a3a', seed = 1) {
  const r = rng(seed * 7 + 3), bark = m('#8a7a62', { roughness: 0.95 }), ring = m('#6f604c', { roughness: 1 });
  // trunchi ușor curbat, din inele
  const segs = 14, th = h * 0.86, lean = (r() - 0.5) * 0.5; let top = new THREE.Vector3();
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs, t1 = (i + 1) / segs, x0 = lean * t0 * t0 * th * 0.25, x1 = lean * t1 * t1 * th * 0.25, rad = 0.16 - 0.06 * t0;
    const s = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.92, rad, th / segs, 10), i % 2 ? bark : ring);
    s.position.set((x0 + x1) / 2, (t0 + t1) / 2 * th, 0); s.rotation.z = -Math.atan2(x1 - x0, th / segs); s.castShadow = true; g.add(s);
    top.set(x1, t1 * th, 0);
  }
  const fm = new THREE.MeshStandardMaterial({ map: frondMap(), color, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.75 });
  const n = 13, L = Math.max(1.2, w * 0.55);
  for (let i = 0; i < n; i++) {
    // fiecare frunză e o fâșie îndoită în jos, ca un arc
    const geo = new THREE.PlaneGeometry(L * 0.32, L, 1, 10), p = geo.attributes.position, droop = 0.5 + r() * 0.6;
    for (let k = 0; k < p.count; k++) { const v = (p.getY(k) + L / 2) / L; p.setZ(k, -droop * L * v * v * 0.8); p.setY(k, v * L * (1 - 0.15 * v)); }
    geo.computeVertexNormals();
    const f = new THREE.Mesh(geo, fm); f.castShadow = true;
    const holder = new THREE.Group(); holder.position.copy(top); holder.rotation.y = i / n * Math.PI * 2 + r() * 0.3;
    f.rotation.x = -Math.PI / 2 + 0.55 + r() * 0.35 - (i % 3 === 0 ? 0.5 : 0); holder.add(f); g.add(holder);
  }
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), m(shade(color, -0.15))); knot.position.copy(top); g.add(knot);
}
