// Mobilier și obiecte realiste pentru o casă modernă. Fiecare constructor primește un context
// { g, w, d, h, it, c (culoarea aleasă), c2 (a doua culoare), on (lumini aprinse), seed, rnd }
// și adaugă piesele în grupul g. Originea e în centrul bazei, obiectul „privește” spre +z.
import * as THREE from 'three';
import { FURN2 } from './furniture2.js';
import { FURN8 } from './furniture8.js';
import { BUILD9 } from './furniture9.js';
import { FURN3 } from './furniture3.js';
import { FURN4 } from './furniture4.js';
import { FURN5 } from './furniture5.js';
import { FURN6 } from './furniture6.js';
import { FURN7 } from './furniture7.js';
import { FURN_NATURAL } from './natural.js';
import { FURN_ALEI } from './alei.js';
import { M, sbox, pillow, cylinder, ball, lathe, tube, taperLeg, squareLeg, softBoxGeo, leafGeometry, leafMaterial, artTexture, rugTexture, lighten, darken } from './realism.js';

const mulberry = (a) => () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
function tint(color, dh = 0, ds = 0, dl = 0) {
  const c = new THREE.Color(color), o = {}; c.getHSL(o);
  c.setHSL((o.h + dh + 1) % 1, Math.max(0, Math.min(1, o.s + ds)), Math.max(0.03, Math.min(0.97, o.l + dl)));
  return '#' + c.getHexString();
}
const BOOKS = ['#7a2e2e', '#2e4f7a', '#d9b25f', '#3b6b4b', '#6b4a7a', '#c95f3f', '#2d2d2d', '#e6e0d2', '#5b7f95', '#b4875a', '#8c9a6b'];
const add = (g, ...ms) => { for (const m of ms) g.add(m); return g; };
const woodTone = (c) => ({ color: c });

// ---------- piese mici refolosite (decor) ----------
function bookStack(g, x, y, z, rnd, n = 3, maxW = 0.24, rotY = 0) {
  const grp = new THREE.Group(); let yy = 0;
  for (let i = 0; i < n; i++) {
    const bw = maxW * (0.78 + rnd() * 0.22), bd = bw * (0.7 + rnd() * 0.12), bh = 0.022 + rnd() * 0.02;
    const col = BOOKS[Math.floor(rnd() * BOOKS.length)], b = new THREE.Group(); b.position.set((rnd() - 0.5) * 0.015, yy, (rnd() - 0.5) * 0.015); b.rotation.y = (rnd() - 0.5) * 0.35;
    b.add(sbox(bw, bh, bd, 0.002, M.matte(col, { roughness: 0.7 }), 0, 0, 0, { seg: 1 }));
    b.add(sbox(bw - 0.012, bh - 0.008, bd - 0.004, 0.001, M.paper(), 0.004, 0.004, 0.003, { seg: 1 }));
    grp.add(b); yy += bh;
  }
  grp.position.set(x, y, z); grp.rotation.y = rotY; g.add(grp); return yy;
}
export function vase(g, x, y, z, color, hgt = 0.26, r = 0.07, kind = 0) {
  const prof = kind === 0
    ? [[0.001, 0], [r * 0.55, 0], [r * 0.8, hgt * 0.1], [r, hgt * 0.45], [r * 0.7, hgt * 0.8], [r * 0.38, hgt * 0.95], [r * 0.42, hgt], [r * 0.34, hgt], [r * 0.3, hgt * 0.9]]
    : [[0.001, 0], [r * 0.7, 0], [r, hgt * 0.15], [r * 0.95, hgt * 0.6], [r * 0.75, hgt * 0.9], [r * 0.8, hgt], [r * 0.7, hgt], [r * 0.66, hgt * 0.92]];
  g.add(lathe(prof, M.glazed(color), x, y, z));
}
export function stems(g, x, y, z, rnd, n, height, flowerColor, leafColor = '#4f7d46') {
  const stemM = M.matte('#5f7a3c'), fl = M.velvet(flowerColor, { roughness: 0.8 }), lf = leafMaterial(leafColor);
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, sp = 0.02 + rnd() * 0.07, hh = height * (0.75 + rnd() * 0.45), tx = Math.cos(a) * sp, tz = Math.sin(a) * sp;
    g.add(tube([[0, 0, 0], [tx * 0.4, hh * 0.5, tz * 0.4], [tx, hh, tz]], 0.0028, stemM, x, y, z, 10, 5));
    const f = new THREE.Group(); f.position.set(x + tx, y + hh, z + tz);
    for (let p = 0; p < 7; p++) { const pa = p / 7 * Math.PI * 2, pet = ball(0.017, fl, Math.cos(pa) * 0.016, 0, Math.sin(pa) * 0.016, 1, 0.55, 1); f.add(pet); }
    f.add(ball(0.011, M.matte('#e8b733'), 0, 0.008, 0)); g.add(f);
    if (i % 2 === 0) { const l = new THREE.Mesh(leafGeometry(0.1, 0.04, 0.2), lf); l.position.set(x + tx * 0.5, y + hh * 0.35, z + tz * 0.5); l.rotation.set(-0.7, a, 0); l.castShadow = true; g.add(l); }
  }
}
function bowl(g, x, y, z, r, color, fruit) {
  const m = M.glazed(color);
  g.add(lathe([[0.001, 0], [r * 0.5, 0], [r * 0.8, r * 0.18], [r, r * 0.5], [r * 0.97, r * 0.52], [r * 0.76, r * 0.2], [r * 0.45, 0.012]], m, x, y, z));
  if (fruit) { const fr = [M.matte('#d9a62e', { roughness: 0.55 }), M.matte('#c0392b', { roughness: 0.45 }), M.matte('#7aa63a', { roughness: 0.5 })]; for (let i = 0; i < 5; i++) { const a = i * 1.26, rr = r * 0.34 * (i ? 1 : 0); g.add(ball(r * 0.27, fr[i % 3], x + Math.cos(a) * rr, y + r * 0.3 + (i ? 0 : 0.03), z + Math.sin(a) * rr)); } }
}
function candle(g, x, y, z, color = '#efe6d6', h = 0.1, on) {
  g.add(cylinder(0.028, 0.028, h, M.matte(color, { roughness: 0.6 }), x, y, z, 20));
  if (on) g.add(ball(0.007, new THREE.MeshStandardMaterial({ color: '#ffd9a0', emissive: '#ffb347', emissiveIntensity: 3 }), x, y + h + 0.012, z, 0.8, 1.7, 0.8));
}
function mug(g, x, y, z, color) {
  const m = M.ceramic(color); g.add(lathe([[0.001, 0], [0.03, 0], [0.036, 0.01], [0.04, 0.08], [0.037, 0.082], [0.032, 0.02]], M.glazed(color), x, y, z, 24));
  const h = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.005, 8, 14, Math.PI), m); h.position.set(x + 0.04, y + 0.045, z); h.rotation.z = -Math.PI / 2; h.castShadow = true; g.add(h);
}

// ---------- LIVING ----------
function sofa({ g, w, d, h, c, rnd, on }) {
  const fab = M.fabric(c), dk = M.fabric(darken(c, 0.35)), wood = M.wood('#5a3b24', 'nuc');
  const arm = Math.min(0.17, w * 0.085), legH = 0.13, seatY = legH + 0.09, cushH = 0.17;
  // picioare conice din lemn, înclinate puțin spre exterior
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(taperLeg(sx * (w / 2 - 0.12), sz * (d / 2 - 0.12), legH + 0.02, 0.022, 0.014, wood, sx * 0.07, sz * 0.07));
  g.add(sbox(w - 0.02, 0.11, d - 0.04, 0.03, dk, 0, legH - 0.01, 0));                        // cadrul de jos (în umbră)
  // brațe
  for (const sx of [-1, 1]) g.add(sbox(arm, h * 0.74 - legH, d - 0.02, 0.055, fab, sx * (w / 2 - arm / 2), legH, 0, { seg: 3 }));
  // spătar (carcasă) și perne de spate
  const inner = w - 2 * arm;
  g.add(sbox(inner + 0.02, h - legH - 0.05, 0.2, 0.06, fab, 0, legH, -d / 2 + 0.1, { seg: 3 }));
  const n = inner > 1.45 ? 3 : 2, cw = inner / n;
  for (let i = 0; i < n; i++) {
    const x = -inner / 2 + cw * (i + 0.5);
    g.add(pillow(cw - 0.012, h - seatY - 0.12, 0.2, fab, x, seatY + 0.07, -d / 2 + 0.3, -0.2, 0, 0, 0.032));
    g.add(pillow(cw - 0.012, cushH, d - 0.3, fab, x, seatY - 0.01, 0.1, 0, 0, 0, 0.022));  // perna de ședere
  }
  // perne decorative (reazemă de spătar) și o pătură aruncată peste braț
  const a1 = tint(c, 0.5, 0.05, 0.22), a2 = '#e9dfcf', a3 = tint(c, -0.08, 0.2, -0.05), pz = -d / 2 + 0.3 + 0.12;
  g.add(pillow(0.46, 0.14, 0.46, M.fabric(a1), -inner / 2 + 0.3, seatY + 0.2, pz, -1.15, 0.12, 0.12, 0.045));
  g.add(pillow(0.4, 0.13, 0.4, M.fabric(a2), -inner / 2 + 0.62, seatY + 0.19, pz + 0.04, -1.05, -0.16, -0.05, 0.045));
  if (w > 1.7) g.add(pillow(0.46, 0.14, 0.46, M.fabric(a3), inner / 2 - 0.3, seatY + 0.2, pz, -1.15, -0.2, -0.1, 0.045));
  const th = M.wool('#d8c9ae'), ax = w / 2 - arm / 2, aTop = h * 0.74;
  g.add(sbox(arm + 0.04, 0.04, d * 0.5, 0.018, th, ax, aTop - 0.005, 0.12, { seg: 2 }));
  g.add(sbox(0.04, 0.34, d * 0.5, 0.018, th, ax + arm / 2 + 0.01, aTop - 0.31, 0.12, { seg: 2 }));
  g.add(sbox(arm + 0.042, 0.012, d * 0.5 - 0.02, 0.005, M.wool('#9b8466'), ax, aTop + 0.034, 0.12, { seg: 1 }));
}
function fotoliu({ g, w, d, h, c }) {
  const fab = M.fabric(c), wood = M.wood('#6a4428', 'nuc'), seatY = 0.3;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(taperLeg(sx * (w / 2 - 0.1), sz * (d / 2 - 0.1), seatY, 0.024, 0.014, wood, sx * 0.1, sz * 0.1));
  g.add(sbox(w - 0.04, 0.1, d - 0.06, 0.03, M.fabric(darken(c, 0.3)), 0, seatY - 0.05, 0));
  g.add(sbox(0.15, 0.3, d - 0.04, 0.06, fab, -w / 2 + 0.075, seatY, 0, { seg: 3 })); g.add(sbox(0.15, 0.3, d - 0.04, 0.06, fab, w / 2 - 0.075, seatY, 0, { seg: 3 }));
  g.add(sbox(w - 0.2, h - seatY, 0.2, 0.07, fab, 0, seatY - 0.02, -d / 2 + 0.11, { seg: 3 }));
  g.add(pillow(w - 0.26, 0.17, d - 0.26, fab, 0, seatY + 0.03, 0.06, 0, 0, 0, 0.028));
  g.add(pillow(w - 0.34, 0.4, 0.17, fab, 0, seatY + 0.16, -d / 2 + 0.3, -0.22, 0, 0, 0.032));
  g.add(pillow(0.36, 0.12, 0.3, M.fabric(tint(c, 0.45, 0, 0.25)), 0.08, seatY + 0.2, -0.06, -0.5, 0.4, 0.08, 0.04));
}
function masuta({ g, w, d, h, c, rnd, on }) {
  const oak = M.wood(c, 'stejar'), dark = M.blackMetal();
  g.add(sbox(w, 0.04, d, 0.012, oak, 0, h - 0.04, 0, { seg: 3 }));
  g.add(sbox(w - 0.14, 0.022, d - 0.14, 0.006, oak, 0, 0.1, 0, { seg: 2 }));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(squareLeg(sx * (w / 2 - 0.06), sz * (d / 2 - 0.06), h - 0.04, 0.045, 0.026, dark));
  g.add(sbox(w - 0.08, 0.05, 0.012, 0.004, dark, 0, h - 0.09, d / 2 - 0.05, { seg: 1 })); g.add(sbox(w - 0.08, 0.05, 0.012, 0.004, dark, 0, h - 0.09, -d / 2 + 0.05, { seg: 1 }));
  const r = rnd; bookStack(g, -w * 0.22, h, -d * 0.05, r, 3, 0.26, 0.2);
  bowl(g, w * 0.2, h, d * 0.08, 0.1, '#e9e2d4', false); candle(g, w * 0.34, h, -d * 0.12, '#e9dfcf', 0.08, on);
  const lowBook = BOOKS[Math.floor(r() * BOOKS.length)]; g.add(sbox(0.2, 0.025, 0.28, 0.003, M.matte(lowBook), 0, 0.122, 0.0, { seg: 1 }));
}
function comoda_tv({ g, w, d, h, c, on }) {
  const body = M.wood(c, 'nuc'), dk = M.blackMetal(), legH = 0.12, bodyH = 0.42;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(taperLeg(sx * (w / 2 - 0.1), sz * (d / 2 - 0.08), legH, 0.02, 0.012, dk, sx * 0.05, sz * 0.05));
  g.add(sbox(w, bodyH, d, 0.012, body, 0, legH, 0, { seg: 2 }));
  // uși cu lamele verticale
  const n = Math.max(3, Math.round(w / 0.6)), dw = (w - 0.04) / n;
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + 0.02 + dw * (i + 0.5);
    g.add(sbox(dw - 0.008, bodyH - 0.04, 0.014, 0.003, M.wood(c, 'nuc'), x, legH + 0.02, d / 2 - 0.005, { seg: 1 }));
    const slats = Math.floor(dw / 0.028);
    for (let s = 0; s < slats; s++) g.add(sbox(0.014, bodyH - 0.06, 0.012, 0.004, body, x - dw / 2 + 0.014 + s * (dw / slats), legH + 0.03, d / 2 + 0.006, { seg: 1 }));
  }
  const top = legH + bodyH;
  const tvW = Math.min(w * 0.75, 1.45), tvH = tvW * 0.565, ty = Math.max(top + 0.06, h - tvH);
  g.add(sbox(tvW, tvH, 0.03, 0.008, dk, 0, ty, -d * 0.1, { seg: 1 }));
  g.add(new THREE.Mesh(new THREE.PlaneGeometry(tvW - 0.016, tvH - 0.016), M.screen(on)));
  const sc = g.children[g.children.length - 1]; sc.position.set(0, ty + tvH / 2, -d * 0.1 + 0.0155); sc.receiveShadow = true;
  g.add(sbox(0.34, 0.012, 0.18, 0.004, M.brushed('#2a2b2e'), 0, top, -d * 0.1, { seg: 1 })); g.add(sbox(0.06, ty - top, 0.02, 0.004, dk, 0, top, -d * 0.1 - 0.005, { seg: 1 }));
  // bară de sunet, vază și bol decorativ
  g.add(sbox(Math.min(0.9, tvW * 0.7), 0.06, 0.09, 0.02, M.fabric('#2c2d30'), 0, top, d * 0.1, { seg: 2 }));
  vase(g, w / 2 - 0.2, top, -0.02, '#e4dccf', 0.3, 0.075, 0); bowl(g, -w / 2 + 0.22, top, 0.0, 0.09, '#2f3a44', false);
}
function raft({ g, w, d, h, c, rnd }) {
  const wood = M.wood(c, 'stejar'), t = 0.024, shelves = Math.max(3, Math.round(h / 0.4));
  g.add(sbox(t, h, d, 0.003, wood, -w / 2 + t / 2, 0, 0, { seg: 1 })); g.add(sbox(t, h, d, 0.003, wood, w / 2 - t / 2, 0, 0, { seg: 1 }));
  g.add(sbox(w - 2 * t, h - 0.04, 0.01, 0.002, M.wood(darken(c, 0.1), 'furnir'), 0, 0.04, -d / 2 + 0.005, { seg: 1 }));
  g.add(sbox(w - 2 * t, 0.07, d - 0.02, 0.003, M.wood(darken(c, 0.25), 'stejar'), 0, 0, -0.005, { seg: 1 }));  // soclu
  const step = (h - t - 0.07) / shelves;
  for (let s = 0; s <= shelves; s++) {
    const y = 0.07 + s * step - (s === shelves ? t : 0); if (s > 0) g.add(sbox(w - 2 * t, t, d, 0.003, wood, 0, y, 0, { seg: 1 }));
    if (s === shelves) break;
    let x = -w / 2 + t + 0.02; const avail = step - t - 0.03; let k = rnd();
    const mode = Math.floor(rnd() * 3);
    while (x < w / 2 - t - 0.1) {
      if (rnd() < 0.1) { x += 0.12 + rnd() * 0.15; continue; }
      if (mode === 2 && rnd() < 0.12 && x < w / 2 - 0.4) { // obiect decorativ în loc de cărți
        const pick = rnd();
        if (pick < 0.4) vase(g, x + 0.08, y + t, 0, ['#e4dccf', '#c9b79c', '#3b5a6e'][Math.floor(rnd() * 3)], 0.22 + rnd() * 0.06, 0.06, rnd() < 0.5 ? 0 : 1);
        else if (pick < 0.7) { g.add(sbox(0.2, 0.2, 0.012, 0.003, M.wood('#2a2a2a', 'furnir'), x + 0.1, y + t, -d * 0.15, { seg: 1 })); const pic = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), new THREE.MeshStandardMaterial({ map: artTexture(['#c0663a', '#3b6a8a', '#7a9a5a'][Math.floor(rnd() * 3)], Math.floor(rnd() * 99)), roughness: 0.8 })); pic.position.set(x + 0.1, y + t + 0.1, -d * 0.15 + 0.0075); g.add(pic); }
        else { const pot = lathe([[0.001, 0], [0.04, 0], [0.055, 0.1], [0.05, 0.105], [0.035, 0.02]], new THREE.MeshPhysicalMaterial({ color: '#b5714b', roughness: 0.8, side: THREE.DoubleSide }), x + 0.07, y + t, 0, 24); g.add(pot); const lf = leafMaterial('#4f7d46'); for (let i = 0; i < 9; i++) { const l = new THREE.Mesh(leafGeometry(0.16, 0.05, 0.3), lf); l.position.set(x + 0.07, y + t + 0.1, 0); l.rotation.set(-0.5 - rnd() * 0.6, i * 0.7, 0); l.castShadow = true; g.add(l); } }
        x += 0.22; continue;
      }
      const bw = 0.022 + rnd() * 0.03, bh = Math.min(avail, 0.17 + rnd() * 0.12), col = BOOKS[Math.floor(rnd() * BOOKS.length)], lean = rnd() < 0.05 ? 0.25 : 0;
      const b = sbox(bw, bh, d * 0.72, 0.002, M.matte(col, { roughness: 0.65 }), x + bw / 2, y + t, -0.01, { seg: 1 }); if (lean) { b.rotation.z = lean; b.position.x += 0.02; }
      g.add(b); x += bw + 0.003 + (lean ? 0.06 : 0);
    }
  }
}
function covor({ g, w, d, c, it }) {
  const m = M.rug(c);
  g.add(sbox(w, 0.02, d, 0.007, m, 0, 0, 0, { seg: 2, uv: 'norm' }));
}
function lampa({ g, w, d, h, c, on }) {
  const wood = M.wood('#8a5a35', 'fag'), br = M.brass(), shadeR = 0.22, shadeH = 0.3, top = h - 0.02;
  // trepied din lemn
  for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + 0.4, lx = Math.cos(a) * 0.17, lz = Math.sin(a) * 0.17; g.add(tube([[lx, 0, lz], [lx * 0.5, 0.45, lz * 0.5], [0, 0.95, 0]], 0.013, wood, 0, 0, 0, 20, 8)); }
  g.add(cylinder(0.03, 0.03, 0.05, br, 0, 0.9, 0, 16)); g.add(cylinder(0.011, 0.011, top - 0.95 - shadeH * 0.2, br, 0, 0.95, 0, 10));
  const shMat = new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.95, side: THREE.DoubleSide, emissive: on ? '#ffd9a0' : '#000000', emissiveIntensity: on ? 1.1 : 0, transparent: false });
  const sh = new THREE.Mesh(new THREE.CylinderGeometry(shadeR * 0.88, shadeR, shadeH, 40, 1, true), shMat); sh.position.y = top - shadeH / 2; sh.castShadow = false; g.add(sh);
  for (const yy of [top, top - shadeH]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(yy === top ? shadeR * 0.88 : shadeR, 0.003, 6, 40), br); ring.rotation.x = Math.PI / 2; ring.position.y = yy; g.add(ring); }
  g.add(ball(0.045, M.glow('#fff8e8', '#ffd9a0', on, 3), 0, top - shadeH * 0.55, 0));
  if (on) { const L = new THREE.PointLight('#ffcf8a', 6, 7, 2); L.position.y = top - shadeH * 0.55; g.add(L); }
}
function lustra({ g, w, h, c, on }) {
  const dome = lathe([[0.001, 0.25], [w * 0.1, 0.25], [w * 0.35, 0.22], [w * 0.47, 0.13], [w * 0.5, 0.0]], new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.5, metalness: 0.05, side: THREE.DoubleSide }), 0, 0, 0, 48);
  g.add(dome);
  const inner = lathe([[0.001, 0.235], [w * 0.1, 0.235], [w * 0.34, 0.205], [w * 0.46, 0.12], [w * 0.485, 0.005]], M.glow('#fff4de', '#ffe2b0', on, 1.8), 0, 0, 0, 48); g.add(inner);
  g.add(ball(0.05, M.glow('#fff8e8', '#ffe2b0', on, 3), 0, 0.1, 0));
  g.add(tube([[0, 0.25, 0], [0, 0.25 + h * 0.5, 0], [0, 0.25 + h, 0]], 0.004, M.blackMetal(), 0, 0, 0, 4, 6));
  g.add(cylinder(0.06, 0.06, 0.02, M.blackMetal(), 0, 0.25 + h - 0.01, 0, 24));
  if (on) { const L = new THREE.PointLight('#ffd8a0', 10, 9, 2); L.position.y = 0.05; g.add(L); }
}

// ---------- DORMITOR ----------
function pat({ g, w, d, h, c, c2, rnd }) {
  const frame = M.wood(c2 || '#8a5a35', 'nuc'), sheet = M.fabric('#f4f1ea'), lin = M.fabric(c), wool = M.wool(darken(c, 0.32));
  const head = M.fabric(tint(c2 || '#8a5a35', 0, -0.25, 0.12));
  // soclu retras (umbră) și cadru din lemn
  g.add(sbox(w - 0.14, 0.09, d - 0.14, 0.02, M.matte('#1d1b19'), 0, 0.01, 0.02, { seg: 1 }));
  g.add(sbox(w, 0.2, d - 0.06, 0.03, frame, 0, 0.1, 0.03, { seg: 2 }));
  // tăblie capitonată
  g.add(sbox(w + 0.1, h - 0.06, 0.07, 0.025, frame, 0, 0.0, -d / 2 + 0.035, { seg: 2 }));
  g.add(sbox(w - 0.1, h - 0.38, 0.07, 0.035, head, 0, 0.33, -d / 2 + 0.1, { seg: 3, puff: 0.012 }));
  // saltea, cearceaf și plapumă
  const my = 0.3, md = d - 0.18, mz = 0.1;
  g.add(sbox(w - 0.08, 0.24, md, 0.05, sheet, 0, my, mz, { seg: 3 }));
  g.add(pillow(w - 0.06, 0.1, md * 0.7, lin, 0, my + 0.2, mz + md * 0.14, 0, 0, 0, 0.04));
  g.add(sbox(w - 0.06, 0.115, 0.3, 0.045, M.fabric(tint(c, 0, -0.1, -0.08)), 0, my + 0.2, -d / 2 + 0.64, { seg: 3 }));  // marginea răsfrântă
  for (const sx of [-1, 1]) g.add(sbox(0.06, 0.26, md * 0.62, 0.028, lin, sx * (w / 2 - 0.035), my - 0.02, mz + md * 0.16, { seg: 2 }));  // plapuma atârnă pe margini
  g.add(sbox(w - 0.06, 0.24, 0.06, 0.028, lin, 0, my - 0.02, d / 2 - 0.06 - 0.02, { seg: 2 }));
  g.add(pillow(w - 0.14, 0.06, 0.4, wool, 0, my + 0.29, d / 2 - 0.34, 0, 0, 0, 0.02));                              // pled la picioare
  // perne
  const pw = (w - 0.2) / 2, pz = -d / 2 + 0.34;
  for (const sx of [-1, 1]) g.add(pillow(pw, 0.14, 0.42, sheet, sx * (pw / 2 + 0.03), my + 0.22, pz, -0.1, sx * 0.03, 0, 0.05));
  g.add(pillow(0.44, 0.12, 0.44, M.fabric(tint(c, 0.5, 0.05, 0.2)), 0.0, my + 0.34, pz + 0.17, -0.95, 0.1, 0, 0.04));
  g.add(pillow(0.38, 0.1, 0.24, M.fabric('#b9a58a'), 0.08, my + 0.38, pz + 0.3, -0.7, -0.2, 0, 0.03));
}
function noptiera({ g, w, d, h, c, on }) {
  const wd = M.wood(c, 'nuc'), br = M.brass();
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(taperLeg(sx * (w / 2 - 0.04), sz * (d / 2 - 0.04), 0.14, 0.014, 0.009, br, 0, 0));
  g.add(sbox(w, h - 0.14, d, 0.01, wd, 0, 0.14, 0, { seg: 2 }));
  g.add(sbox(w - 0.04, (h - 0.14) / 2 - 0.03, 0.014, 0.003, M.wood(c, 'nuc'), 0, 0.17, d / 2, { seg: 1 })); g.add(sbox(w - 0.04, (h - 0.14) / 2 - 0.03, 0.014, 0.003, M.wood(c, 'nuc'), 0, 0.17 + (h - 0.14) / 2, d / 2, { seg: 1 }));
  for (const yy of [0.17 + (h - 0.14) / 4 - 0.01, 0.17 + 3 * (h - 0.14) / 4 - 0.01]) g.add(sbox(0.12, 0.012, 0.014, 0.004, br, 0, yy, d / 2 + 0.014, { seg: 1 }));
  // veioză
  g.add(lathe([[0.001, 0], [0.05, 0], [0.06, 0.04], [0.05, 0.1], [0.018, 0.16], [0.012, 0.19]], M.glazed('#e8dfcf'), 0.08, h, -0.04, 24));
  const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.1, 0.13, 28, 1, true), new THREE.MeshPhysicalMaterial({ color: '#f3e7cf', roughness: 0.9, side: THREE.DoubleSide, emissive: on ? '#ffd9a0' : '#000', emissiveIntensity: on ? 1.2 : 0 }));
  sh.position.set(0.08, h + 0.26, -0.04); g.add(sh);
  if (on) { const L = new THREE.PointLight('#ffcf8a', 1.8, 3.5, 2); L.position.set(0.08, h + 0.25, -0.04); g.add(L); }
  bookStack(g, -0.1, h, 0.04, mulberry(5), 2, 0.17, 0.3);
}
function dulap({ g, w, d, h, c }) {
  const body = M.lacquer(c, { roughness: 0.5, clearcoat: 0.3 }), br = M.brushed('#a9adb2');
  g.add(sbox(w - 0.06, 0.08, d - 0.08, 0.01, M.matte('#1b1b1c'), 0, 0, -0.01, { seg: 1 }));
  g.add(sbox(w, h - 0.09, d, 0.006, body, 0, 0.08, 0, { seg: 1 }));
  const doors = Math.max(2, Math.round(w / 0.55)), dw = (w - 0.02) / doors;
  for (let i = 0; i < doors; i++) {
    const x = -w / 2 + 0.01 + dw * (i + 0.5);
    g.add(sbox(dw - 0.006, h - 0.12, 0.018, 0.004, M.lacquer(c, { roughness: 0.42, clearcoat: 0.45 }), x, 0.1, d / 2 + 0.002, { seg: 1 }));
    const hx = x + (i % 2 ? -1 : 1) * (dw / 2 - 0.04); g.add(sbox(0.012, 0.4, 0.016, 0.005, br, hx, h * 0.45, d / 2 + 0.02, { seg: 1 }));
  }
}
function scaun_birou({ g, c, h }) {
  const fab = M.fabric(c), dk = M.blackMetal(), plastic = M.rubber('#202225'), mesh = M.fabric(darken(c, 0.1), { roughness: 1 });
  for (let i = 0; i < 5; i++) { const q = i / 5 * Math.PI * 2, arm = sbox(0.3, 0.025, 0.04, 0.01, dk, 0, 0.07, 0, { seg: 1 }); arm.rotation.y = -q + Math.PI / 2; arm.position.set(Math.sin(q) * 0.14, 0.085, Math.cos(q) * 0.14); g.add(arm); g.add(cylinder(0.026, 0.026, 0.05, plastic, Math.sin(q) * 0.29, 0.0, Math.cos(q) * 0.29, 12)); g.add(ball(0.022, plastic, Math.sin(q) * 0.29, 0.025, Math.cos(q) * 0.29)); }
  g.add(cylinder(0.03, 0.03, 0.34, M.chrome(), 0, 0.1, 0, 12)); g.add(cylinder(0.045, 0.045, 0.1, plastic, 0, 0.1, 0, 16));
  g.add(sbox(0.2, 0.05, 0.22, 0.015, plastic, 0, 0.42, 0.0, { seg: 1 }));
  g.add(pillow(0.5, 0.09, 0.48, fab, 0, 0.45, 0.02, 0, 0, 0, 0.02));
  const back = new THREE.Group(); back.position.set(0, 0.5, -0.22); back.rotation.x = -0.12;
  back.add(sbox(0.46, 0.5, 0.04, 0.02, mesh, 0, 0.1, 0.0, { seg: 2, puff: 0.012 })); back.add(sbox(0.05, 0.4, 0.04, 0.015, dk, 0, -0.04, -0.015, { seg: 1 })); back.add(sbox(0.38, 0.08, 0.06, 0.03, fab, 0, 0.58, 0.0, { seg: 2 }));
  g.add(back);
  for (const sx of [-1, 1]) { g.add(sbox(0.03, 0.2, 0.03, 0.01, dk, sx * 0.27, 0.45, -0.04, { seg: 1 })); g.add(sbox(0.06, 0.03, 0.26, 0.012, plastic, sx * 0.27, 0.64, 0.04, { seg: 1 })); }
}
function monitor(g, x, y, z, w, on, laptop = false) {
  const dk = M.blackMetal(), h = w * 0.57;
  if (laptop) {
    g.add(sbox(w, 0.015, w * 0.7, 0.006, M.brushed('#aeb2b7'), x, y, z, { seg: 1 })); const lid = new THREE.Group(); lid.position.set(x, y + 0.01, z - w * 0.35); lid.rotation.x = -0.28;
    lid.add(sbox(w, h * 0.78, 0.01, 0.004, M.brushed('#aeb2b7'), 0, 0, 0, { seg: 1 }));
    const sc = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.02, h * 0.78 - 0.02), M.screen(on)); sc.position.set(0, h * 0.39, 0.0055); lid.add(sc); g.add(lid); return;
  }
  g.add(sbox(w, h, 0.025, 0.006, dk, x, y + 0.12, z, { seg: 1 }));
  const sc = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.014, h - 0.014), M.screen(on)); sc.position.set(x, y + 0.12 + h / 2, z + 0.0132); g.add(sc);
  g.add(sbox(0.05, 0.12, 0.03, 0.004, dk, x, y, z - 0.01, { seg: 1 })); g.add(sbox(0.22, 0.012, 0.16, 0.004, dk, x, y, z, { seg: 1 }));
}
function deskTop(c, kind) { return M.wood(c, kind || 'stejar'); }
function birou({ g, w, d, h, c, c2, on, rnd }) {
  const top = deskTop(c), mt = M.blackMetal();
  g.add(sbox(w, 0.035, d, 0.01, top, 0, h - 0.035, 0, { seg: 2 }));
  for (const sx of [-1, 1]) { const f = new THREE.Group(); f.position.x = sx * (w / 2 - 0.08); f.add(sbox(0.025, h - 0.035, 0.025, 0.006, mt, 0, 0, -d / 2 + 0.06, { seg: 1 })); f.add(sbox(0.025, h - 0.035, 0.025, 0.006, mt, 0, 0, d / 2 - 0.06, { seg: 1 })); f.add(sbox(0.02, 0.02, d - 0.1, 0.005, mt, 0, h - 0.07, 0, { seg: 1 })); g.add(f); }
  g.add(sbox(w - 0.2, 0.02, 0.02, 0.005, mt, 0, h - 0.07, -d / 2 + 0.07, { seg: 1 }));
  monitor(g, -w * 0.12, h, -d / 2 + 0.2, 0.55, on);
  g.add(sbox(0.42, 0.014, 0.13, 0.005, M.matte('#d6d6d6'), -w * 0.12, h, d * 0.1, { seg: 1 })); g.add(sbox(0.06, 0.02, 0.1, 0.01, M.matte('#d6d6d6'), w * 0.14, h, d * 0.1, { seg: 1 }));
  mug(g, w / 2 - 0.16, h, -0.05, '#e8e0d0'); bookStack(g, w / 2 - 0.2, h, d * 0.2, rnd, 2, 0.2, 0.2);
}
function birou_mare({ g, w, d, h, c, c2, on, rnd }) {
  const top = deskTop(c, 'nuc'), cab = M.lacquer('#ece8e0', { roughness: 0.5 }), mt = M.blackMetal(c2 ? {} : {});
  g.add(sbox(w, 0.04, d, 0.012, top, 0, h - 0.04, 0, { seg: 2 }));
  g.add(sbox(0.45, h - 0.04, d - 0.05, 0.008, cab, w / 2 - 0.26, 0, 0, { seg: 1 }));
  for (let i = 0; i < 3; i++) { g.add(sbox(0.41, 0.2, 0.012, 0.004, M.lacquer('#f3f0e9', { roughness: 0.45 }), w / 2 - 0.26, 0.05 + i * 0.22, d / 2 - 0.02, { seg: 1 })); g.add(sbox(0.14, 0.012, 0.014, 0.005, M.brushed('#a9adb2'), w / 2 - 0.26, 0.17 + i * 0.22, d / 2 - 0.005, { seg: 1 })); }
  g.add(sbox(0.04, h - 0.04, d - 0.08, 0.006, mt, -w / 2 + 0.05, 0, 0, { seg: 1 })); g.add(sbox(w - 0.5, 0.02, 0.02, 0.005, mt, -0.2, h - 0.06, -d / 2 + 0.06, { seg: 1 }));
  monitor(g, -0.15, h, -d / 2 + 0.22, 0.6, on); g.add(sbox(0.44, 0.014, 0.13, 0.005, M.matte('#d6d6d6'), -0.15, h, d * 0.12, { seg: 1 }));
  g.add(sbox(0.2, 0.012, 0.3, 0.003, M.matte('#e9e2d2'), -0.8 > -w / 2 ? -0.62 : 0, h, d * 0.08, { seg: 1 }));
  // lampă de birou
  const lx = -w / 2 + 0.2, lz = -d / 2 + 0.15; g.add(cylinder(0.07, 0.08, 0.015, mt, lx, h, lz, 20)); g.add(tube([[0, 0, 0], [0.02, 0.2, 0.01], [0.09, 0.36, 0.02]], 0.006, mt, lx, h + 0.012, lz, 20, 6));
  const hood = lathe([[0.001, 0.1], [0.025, 0.1], [0.07, 0.0], [0.065, -0.005]], new THREE.MeshPhysicalMaterial({ color: '#e9e5dd', roughness: 0.5, side: THREE.DoubleSide }), lx + 0.09, h + 0.28, lz + 0.02, 24); hood.rotation.z = -0.2; g.add(hood);
  g.add(ball(0.018, M.glow('#fff', '#ffe2b0', on, 3), lx + 0.1, h + 0.3, lz + 0.02));
  bookStack(g, w / 2 - 0.65, h, -d / 2 + 0.2, rnd, 3, 0.24, 0.15); mug(g, 0.35, h, -0.1, '#3b5a6e');
}
function mobila_birou({ g, w, d, h, c, c2, rnd }) {
  const fr = M.lacquer(c, { roughness: 0.5 }), sh = M.wood(c2 || '#8a5a35', 'stejar'), br = M.brushed('#a9adb2'), t = 0.025;
  g.add(sbox(w - 0.04, 0.07, d - 0.04, 0.005, M.matte('#1c1c1d'), 0, 0, 0, { seg: 1 }));
  g.add(sbox(w, 0.78, d, 0.006, fr, 0, 0.07, 0, { seg: 1 }));
  const n = Math.max(2, Math.round(w / 0.6)), dw = w / n;
  for (let i = 0; i < n; i++) { g.add(sbox(dw - 0.008, 0.74, 0.016, 0.004, M.lacquer(c, { roughness: 0.42, clearcoat: 0.4 }), -w / 2 + dw * (i + 0.5), 0.09, d / 2 + 0.002, { seg: 1 })); g.add(sbox(0.012, 0.3, 0.016, 0.005, br, -w / 2 + dw * (i + 0.5) + (i % 2 ? -1 : 1) * (dw / 2 - 0.05), 0.45, d / 2 + 0.018, { seg: 1 })); }
  g.add(sbox(w, 0.03, d + 0.012, 0.008, sh, 0, 0.85, 0, { seg: 1 }));
  g.add(sbox(w - 0.02, h - 0.88, 0.014, 0.002, M.wood(darken(c2 || '#8a5a35', 0.1), 'furnir'), 0, 0.88, -d / 2 + 0.007, { seg: 1 }));
  for (const x of [-w / 2 + t / 2, w / 2 - t / 2]) g.add(sbox(t, h - 0.88, d, 0.003, sh, x, 0.88, 0, { seg: 1 }));
  const levels = [0.88, 1.38, 1.88, h - t]; for (const y of levels) g.add(sbox(w - 2 * t, t, d, 0.003, sh, 0, y, 0, { seg: 1 }));
  for (const y of [0.88 + t, 1.38 + t, 1.88 + t]) {
    let x = -w / 2 + 0.06; const lim = Math.min(0.42, h - 0.02);
    while (x < w / 2 - 0.15) {
      if (rnd() < 0.2) { x += 0.15 + rnd() * 0.25; continue; }
      if (rnd() < 0.12) { vase(g, x + 0.07, y, 0, ['#e4dccf', '#b56a45', '#3b5a6e'][Math.floor(rnd() * 3)], 0.22, 0.06, rnd() < 0.5 ? 0 : 1); x += 0.2; continue; }
      const bw = 0.022 + rnd() * 0.03, bh = 0.2 + rnd() * 0.17; g.add(sbox(bw, Math.min(bh, 0.44), d * 0.72, 0.002, M.matte(BOOKS[Math.floor(rnd() * BOOKS.length)], { roughness: 0.65 }), x + bw / 2, y, -0.01, { seg: 1 })); x += bw + 0.003;
    }
  }
}

// ---------- DINING ----------
function masa({ g, w, d, h, c, c2, rnd, on }) {
  const top = M.wood(c, 'stejar'), leg = M.wood(c2 || c, 'stejar');
  g.add(sbox(w, 0.04, d, 0.012, top, 0, h - 0.04, 0, { seg: 3 }));
  g.add(sbox(w - 0.2, 0.07, d - 0.2, 0.008, leg, 0, h - 0.11, 0, { seg: 1 }));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(squareLeg(sx * (w / 2 - 0.1), sz * (d / 2 - 0.1), h - 0.04, 0.07, 0.04, leg));
  g.add(sbox(w * 0.5, 0.004, 0.2, 0.002, M.fabric('#cdbfa6'), 0, h, 0, { seg: 1 }));                                // napron
  bowl(g, -w * 0.06, h + 0.004, 0, 0.11, '#e8e1d3', true); candle(g, w * 0.12, h + 0.004, 0.06, '#efe6d6', 0.12, on); candle(g, w * 0.17, h + 0.004, -0.05, '#d9c9ae', 0.09, on);
  vase(g, w * 0.26, h + 0.004, 0.02, '#4a6a7a', 0.2, 0.05, 1);
}
function scaun({ g, w, d, h, c, c2 }) {
  const wood = M.wood(c2 || '#c49a6c', 'fag'), seatM = M.fabric(c), seat = 0.46;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(taperLeg(sx * (w / 2 - 0.04), sz * (d / 2 - 0.04), seat - 0.04, 0.018, 0.011, wood, sx * 0.06, sz * 0.06));
  g.add(sbox(w - 0.02, 0.035, d - 0.02, 0.01, wood, 0, seat - 0.075, 0, { seg: 1 }));
  g.add(pillow(w, 0.06, d - 0.02, seatM, 0, seat - 0.055, 0, 0, 0, 0, 0.012));
  // spătar curbat: două lamele din segmente așezate pe un arc, între doi montanți
  const bk = new THREE.Group(); bk.position.set(0, seat, -d / 2 + 0.03); bk.rotation.x = -0.1;
  const R = 0.34, half = w / 2 - 0.035, span = Math.asin(Math.min(0.95, half / R)), N = 8;
  for (const [y, hh] of [[0.17, 0.1], [0.32, 0.1]]) for (let i = 0; i < N; i++) {
    const a0 = -span + (2 * span) * (i + 0.5) / N, segW = 2 * R * Math.sin(span / N) + 0.004, m = sbox(segW, hh, 0.016, 0.004, wood, 0, y, 0, { seg: 1 });
    m.position.x = R * Math.sin(a0); m.position.z = R * (Math.cos(a0) - 1) * -1 * -1 + 0; m.position.z = -R * (1 - Math.cos(a0)) * -1; m.rotation.y = -a0; bk.add(m);
  }
  for (const sx of [-1, 1]) bk.add(taperLeg(sx * (w / 2 - 0.03), 0.0, h - seat, 0.015, 0.012, wood, 0, 0, 0));
  g.add(bk);
}

// ---------- DECOR ----------
function planta({ g, w, h, c, rnd }) {
  const pot = M.glazed('#d9d2c4'); g.add(lathe([[0.001, 0], [0.09, 0], [0.13, 0.28], [0.145, 0.3], [0.13, 0.3], [0.1, 0.27]], pot, 0, 0, 0, 32));
  g.add(cylinder(0.12, 0.12, 0.02, M.soil(), 0, 0.26, 0, 20));
  const lm = leafMaterial(c);
  const n = 16; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + rnd() * 0.4, len = (h - 0.3) * (0.55 + rnd() * 0.45), wid = 0.055 + rnd() * 0.03; const l = new THREE.Mesh(leafGeometry(len, wid, 0.08 + rnd() * 0.12), lm); l.position.set(Math.cos(a) * 0.05, 0.28, Math.sin(a) * 0.05); l.rotation.set(-0.1 - rnd() * 0.22, -a + Math.PI / 2, 0, 'YXZ'); l.rotation.order = 'YXZ'; l.castShadow = true; g.add(l); }
}
function planta_mare({ g, w, h, c, c2, rnd }) {
  const pot = M.matte(c2 || '#d8d2c6', { roughness: 0.55 }); g.add(lathe([[0.001, 0], [w * 0.2, 0], [w * 0.3, 0.38], [w * 0.31, 0.42], [w * 0.27, 0.42], [w * 0.25, 0.38]], new THREE.MeshPhysicalMaterial({ color: c2 || '#d8d2c6', roughness: 0.55, side: THREE.DoubleSide }), 0, 0, 0, 36));
  g.add(cylinder(w * 0.26, w * 0.26, 0.02, M.soil(), 0, 0.36, 0, 20));
  const bark = M.matte('#6b5236', { roughness: 0.9 }), lm = leafMaterial(c);
  const pts = [[0, 0.38, 0], [0.02, h * 0.38, 0.02], [-0.01, h * 0.62, -0.02], [0.03, h * 0.82, 0.01]]; g.add(tube(pts, 0.017, bark, 0, 0, 0, 24, 7));
  const leaves = 38;
  for (let i = 0; i < leaves; i++) {
    const t = 0.38 + (i / leaves) * 0.62, y = 0.55 + t * (h - 0.6), a = i * 2.4 + rnd() * 0.5, off = 0.05 + rnd() * w * 0.32 * (1 - Math.abs(t - 0.7));
    const sc = 0.8 + rnd() * 0.5, l = new THREE.Mesh(leafGeometry(0.26 * sc, 0.17 * sc, 0.25), lm); l.position.set(Math.cos(a) * 0.02, y, Math.sin(a) * 0.02);
    l.rotation.order = 'YXZ'; l.rotation.set(-0.9 + rnd() * 0.45, -a + Math.PI / 2, 0); l.castShadow = true;
    const stem = tube([[0, 0, 0], [Math.cos(a) * off * 0.5, 0.03, Math.sin(a) * off * 0.5], [Math.cos(a) * off, 0.0, Math.sin(a) * off]], 0.004, bark, 0, y - 0.02, 0, 6, 4);
    l.position.set(Math.cos(a) * off, y - 0.02, Math.sin(a) * off); g.add(l); g.add(stem);
  }
}
function perdea({ g, w, h, c }) {
  // draperie în falduri cu inele pe bară; se prinde la capete
  const folds = Math.max(8, Math.round(w / 0.1)), segs = folds * 8, geo = new THREE.PlaneGeometry(w, h - 0.06, segs, 12), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), t = (y + (h - 0.06) / 2) / (h - 0.06); p.setZ(i, Math.sin(x / w * folds * Math.PI * 2) * (0.028 + 0.02 * (1 - t))); }
  geo.computeVertexNormals();
  const cur = new THREE.Mesh(geo, M.fabric(c, { side: THREE.DoubleSide, roughness: 1 })); cur.position.set(0, (h - 0.06) / 2, 0); cur.castShadow = true; cur.receiveShadow = true; g.add(cur);
  const rod = M.blackMetal(); g.add(sbox(w + 0.2, 0.02, 0.02, 0.008, rod, 0, h - 0.04, -0.03, { seg: 1 })); for (const sx of [-1, 1]) g.add(ball(0.025, rod, sx * (w / 2 + 0.1), h - 0.03, -0.03));
  const rings = Math.round(w / 0.1); for (let i = 0; i <= rings; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.003, 6, 14), rod); r.position.set(-w / 2 + i * w / rings, h - 0.05, -0.03); r.rotation.y = Math.PI / 2; g.add(r); }
}
function vaza({ g, w, h, c, c2, rnd }) {
  vase(g, 0, 0, 0, c, h * 0.55, w * 0.34, 0); stems(g, 0, h * 0.5, 0, rnd, 9, h * 0.55, c2 || '#e86a8a');
}
function carti({ g, w, d, h, c, rnd }) {
  bookStack(g, -w * 0.12, 0, 0, rnd, 4, Math.min(w * 0.7, 0.28), 0.25);
  g.add(ball(0.045, M.brass({ roughness: 0.2 }), w / 2 - 0.1, 0.045, 0.02)); g.add(cylinder(0.025, 0.03, 0.02, M.matte('#3a3a3a'), w / 2 - 0.1, 0, 0.02, 14));
}
function oglinda({ g, w, h, c }) {
  const fr = new THREE.Mesh(new THREE.TorusGeometry(w / 2 - 0.012, 0.014, 12, 64), M.brass()); fr.position.y = h / 2; fr.castShadow = true; g.add(fr);
  const m = new THREE.Mesh(new THREE.CircleGeometry(w / 2 - 0.02, 64), M.mirror()); m.position.set(0, h / 2, 0.006); g.add(m);
  const back = new THREE.Mesh(new THREE.CylinderGeometry(w / 2 - 0.01, w / 2 - 0.01, 0.014, 48), M.matte('#2a2a2a')); back.rotation.x = Math.PI / 2; back.position.set(0, h / 2, -0.004); g.add(back);
}
function tablou({ g, w, h, d, c, it }) {
  const fr = M.wood('#2a2622', 'furnir'); const t = 0.03;
  for (const [x, y, ww, hh] of [[0, h - t, w, t], [0, 0, w, t], [-w / 2 + t / 2, t, t, h - 2 * t], [w / 2 - t / 2, t, t, h - 2 * t]]) g.add(sbox(ww, hh, d, 0.004, fr, x, y, 0, { seg: 1 }));
  g.add(sbox(w - 2 * t + 0.004, h - 2 * t + 0.004, 0.006, 0.001, M.paper('#f1ece2'), 0, t, -d * 0.1, { seg: 1 }));
  const mt = 0.05, art = new THREE.Mesh(new THREE.PlaneGeometry(w - 2 * t - 2 * mt, h - 2 * t - 2 * mt), new THREE.MeshStandardMaterial({ map: artTexture(c, (it.id || 'x').length * 7 + 3), roughness: 0.75 }));
  art.position.set(0, h / 2, -d * 0.1 + 0.004); art.receiveShadow = true; g.add(art);
}

// ---------- BUCĂTĂRIE ----------
export const KIT_HANDLES = { bara_inox: ['Bară inox', 'bar', 'brushed'], bara_neagra: ['Bară neagră', 'bar', 'black'], bara_alama: ['Bară alamă', 'bar', 'brass'], buton_alama: ['Buton alamă', 'knob', 'brass'], buton_negru: ['Buton negru', 'knob', 'black'], buton_inox: ['Buton inox', 'knob', 'brushed'], profil: ['Profil aluminiu pe muchie', 'edge', 'brushed'], gola: ['Fără mâner (gola / push)', 'gola', 'black'] };
let curKit = KIT_HANDLES.bara_inox;
let curFront = 'plat';
export const KIT_FRONTS = { plat: 'Plat, lăcuit', shaker: 'Shaker cu ramă', striat: 'Striat (canelat)', lemn: 'Furnir de lemn', retro: 'Retro cu muchii rotunde' };
const kitMat = (k) => k === 'black' ? M.blackMetal() : k === 'brass' ? M.brass() : M.brushed('#aeb2b7');
function drawers(g, x, w, hh, y, z, front, handle, vertical) {
  const fc = front.color ? '#' + front.color.getHexString() : '#e8e4dc';
  if (curFront === 'lemn') front = M.wood(fc, 'stejar', { roughness: 0.5 });
  g.add(sbox(w - 0.006, hh, 0.018, curFront === 'retro' ? 0.008 : 0.004, front, x, y, z, { seg: 1 }));
  if (curFront === 'shaker' && w > 0.2 && hh > 0.2) {
    const dm = M.lacquer(darken(fc, 0.07), { roughness: 0.4, clearcoat: 0.3 });
    g.add(sbox(w - 0.12, hh - 0.12, 0.006, 0.002, dm, x, y + 0.06, z + 0.011, { seg: 1 }));
  } else if (curFront === 'striat' && w > 0.2) {
    const gm = M.matte(darken(fc, 0.25)), n = Math.max(4, Math.round(w / 0.035));
    for (let i = 1; i < n; i++) g.add(sbox(0.004, hh - 0.02, 0.004, 0.001, gm, x - w / 2 + i * w / n, y + 0.01, z + 0.011, { seg: 1 }));
  } else if (curFront === 'retro') {
    g.add(sbox(w - 0.02, 0.01, 0.006, 0.002, M.chrome(), x, y + 0.012, z + 0.011, { seg: 1 }));
  }
  const [, kind, mk] = curKit, hm = kitMat(mk), px = vertical ? x + w / 2 - 0.04 : x, py = vertical ? y + hh * 0.5 : y + hh - 0.05;
  if (kind === 'knob') { g.add(ball(0.016, hm, px, py, z + 0.03)); g.add(cylinder(0.006, 0.006, 0.02, hm, px, py - 0.003, z + 0.012, 8).rotateX(Math.PI / 2)); return; }
  if (kind === 'edge') { g.add(sbox(w - 0.02, 0.012, 0.02, 0.003, hm, x, y + hh - 0.014, z + 0.012, { seg: 1 })); return; }
  if (kind === 'gola') { g.add(sbox(w - 0.02, 0.01, 0.004, 0.001, handle ? M.matte('#111') : M.matte('#111'), x, y + hh - 0.012, z + 0.011, { seg: 1 })); return; }
  if (kind === 'bar' && false) return;
  void handle;
  if (vertical) g.add(sbox(0.012, Math.min(0.3, hh * 0.6), 0.016, 0.005, hm, x + w / 2 - 0.04, y + hh * 0.2, z + 0.017, { seg: 1 }));
  else g.add(sbox(Math.min(0.4, w * 0.6), 0.012, 0.016, 0.005, hm, x, y + hh - 0.05, z + 0.017, { seg: 1 }));
}
function bucatarie({ g, w, d, h, c, c2, on, rnd, it }) {
  const front = M.lacquer(c, { roughness: 0.45, clearcoat: 0.35 }), carcass = M.matte(darken(c, 0.1)), br = M.brushed('#aeb2b7'), top = M.stone(c2 || '#3a3a3a', { clearcoat: 0.5 });
  g.add(sbox(w - 0.04, 0.1, d - 0.08, 0.01, M.matte('#1a1a1b'), 0, 0, -0.03, { seg: 1 }));
  g.add(sbox(w, h - 0.14 - 0.03, d - 0.04, 0.004, carcass, 0, 0.1, -0.02, { seg: 1 }));
  const n = Math.max(2, Math.round(w / 0.6)), dw = w / n;
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + dw * (i + 0.5), fh = h - 0.14 - 0.03 - 0.01;
    if (i === 0 || i === n - 1 || n < 3) drawers(g, x, dw, fh, 0.11, d / 2 - 0.01, front, br, true);
    else { const th = fh / 3; for (let k = 0; k < 3; k++) drawers(g, x, dw, th - 0.004, 0.11 + k * th, d / 2 - 0.01, front, br, false); }
  }
  g.add(sbox(w + 0.02, 0.03, d + 0.02, 0.006, top, 0, h - 0.03, 0.0, { seg: 2 }));
  if (!it || it.sink !== false) {
  // chiuvetă din inox și robinet
  const sx = -w / 4; g.add(sbox(0.52, 0.004, 0.4, 0.004, br, sx, h, 0.02, { seg: 1 })); g.add(sbox(0.44, 0.003, 0.32, 0.01, M.matte('#2d3033'), sx, h + 0.004, 0.02, { seg: 1 })); g.add(cylinder(0.022, 0.022, 0.003, M.chrome(), sx + 0.08, h + 0.007, 0.02, 14));
  g.add(cylinder(0.022, 0.026, 0.05, M.chrome(), sx, h, -0.17, 14)); g.add(tube([[0, 0, 0], [0, 0.2, 0], [0, 0.26, 0.05], [0, 0.22, 0.14]], 0.011, M.chrome(), sx, h + 0.04, -0.17, 24, 8));
  }
  if (!it || it.hob !== false) {
  // plită cu inducție
  const hx = w / 4; g.add(sbox(0.58, 0.008, 0.5, 0.006, M.screen(false), hx, h, 0.02, { seg: 1 }));
  for (const [dx, dz, r] of [[-0.14, -0.1, 0.09], [0.14, -0.1, 0.07], [-0.14, 0.12, 0.07], [0.14, 0.12, 0.09]]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0018, 4, 40), M.matte('#6a6e75')); ring.rotation.x = Math.PI / 2; ring.position.set(hx + dx, h + 0.0095, 0.02 + dz); g.add(ring); }
  }
  // fâșie de faianță și corpuri suspendate cu LED dedesubt
  g.add(sbox(w, 0.5, 0.014, 0.002, M.ceramic('#efede8', { roughness: 0.2 }), 0, h + 0.0, -d / 2 + 0.007, { seg: 1 }));
  if (!it || it.uppers !== false) {
  const wy = 1.45; g.add(sbox(w, 0.7, 0.35, 0.006, carcass, 0, wy, -d / 2 + 0.175, { seg: 1 }));
  const wn = Math.max(2, Math.round(w / 0.6)), ww = w / wn;
  for (let i = 0; i < wn; i++) drawers(g, -w / 2 + ww * (i + 0.5), ww, 0.69, wy + 0.005, -d / 2 + 0.35, front, br, true);
  g.add(sbox(w - 0.06, 0.012, 0.025, 0.004, M.glow('#fff3d6', '#ffcf8a', true, on ? 2.4 : 0.9), 0, wy - 0.012, -d / 2 + 0.3, { seg: 1 }));
  }
  if (!it || it.deco !== false) {
  // mărunțișuri pe blat
  mug(g, w / 2 - 0.12, h + 0.0, -0.15, '#e8e0d0');
  g.add(sbox(0.34, 0.02, 0.22, 0.006, M.wood('#b98b5a', 'fag'), -w / 2 + 0.3, h, -0.08, { seg: 1 }));
  const kt = lathe([[0.001, 0], [0.07, 0], [0.085, 0.07], [0.06, 0.16], [0.035, 0.19], [0.001, 0.2]], M.brushed('#cfd2d6', { roughness: 0.3 }), w / 2 - 0.3, h, -0.14, 24); g.add(kt);
  }
}
function insula({ g, w, d, h, c, c2, on }) {
  const front = M.lacquer(c, { roughness: 0.45, clearcoat: 0.35 }), carcass = M.matte(darken(c, 0.1)), br = M.brushed('#aeb2b7'), top = M.stone(c2 || '#ece9e3', { clearcoat: 0.5 }), slat = M.wood('#a8754a', 'nuc'), ov = 0.28;
  g.add(sbox(w - 0.04, 0.1, d - ov - 0.06, 0.01, M.matte('#1a1a1b'), 0, 0, -ov / 2, { seg: 1 }));
  g.add(sbox(w, h - 0.04 - 0.1, d - ov, 0.004, carcass, 0, 0.1, -ov / 2, { seg: 1 }));
  const n = Math.max(2, Math.round(w / 0.6)), dw = w / n;
  for (let i = 0; i < n; i++) { const th = (h - 0.16) / 2; for (let k = 0; k < 2; k++) drawers(g, -w / 2 + dw * (i + 0.5), dw, th - 0.004, 0.11 + k * th, -d / 2 + 0.0 - 0.005, front, br, false); }
  g.add(sbox(w + 0.04, 0.04, d + 0.0, 0.008, top, 0, h - 0.04, 0, { seg: 2 }));
  g.add(sbox(0.04, h - 0.04, d - 0.0, 0.006, top, w / 2 + 0.01, 0, 0, { seg: 1 }));  // cascadă de blat pe o margine
  const ns = Math.floor(w / 0.07); for (let i = 0; i < ns; i++) g.add(sbox(0.034, h - 0.2, 0.026, 0.004, slat, -w / 2 + (i + 0.5) * w / ns, 0.12, d / 2 - ov + 0.013, { seg: 1 }));
  g.add(sbox(w - 0.06, 0.012, 0.02, 0.004, M.glow('#fff3d6', '#ffcf8a', true, on ? 2.4 : 0.9), 0, 0.03, d / 2 - ov + 0.045, { seg: 1 }));
  const k = Math.max(2, Math.floor(w / 0.6));
  for (let i = 0; i < k; i++) { const x = -w / 2 + (i + 0.5) * w / k, z = d / 2 + 0.14; g.add(cylinder(0.01, 0.01, 0.62, M.chrome({ roughness: 0.15 }), x, 0.02, z, 10)); g.add(cylinder(0.17, 0.17, 0.012, M.brushed('#9aa0a6'), x, 0.0, z, 28)); g.add(pillow(0.34, 0.06, 0.34, M.leather(darken(c, 0.15) === c ? '#2b2b2e' : '#3a3a3d'), x, 0.64, z, 0, 0, 0, 0.012)); }
  bowl(g, w * 0.2, h, 0.0, 0.12, '#e8e1d3', true);
}
function suspendat({ g, w, d, h, c }) {
  const front = M.lacquer(c, { roughness: 0.45, clearcoat: 0.35 }), br = M.brushed('#aeb2b7');
  g.add(sbox(w, h, d, 0.006, M.matte(darken(c, 0.1)), 0, 0, 0, { seg: 1 }));
  const n = Math.max(1, Math.round(w / 0.6)), dw = w / n; for (let i = 0; i < n; i++) drawers(g, -w / 2 + dw * (i + 0.5), dw, h - 0.01, 0.005, d / 2 - 0.005, front, br, true);
}
function coloana({ g, w, d, h, c }) {
  const front = M.lacquer(c, { roughness: 0.45, clearcoat: 0.35 }), br = M.brushed('#aeb2b7'), glass = M.screen(false);
  g.add(sbox(w, h, d, 0.006, M.matte(darken(c, 0.1)), 0, 0, 0, { seg: 1 }));
  g.add(sbox(w - 0.02, 0.62, 0.018, 0.004, front, 0, 0.08, d / 2 - 0.005, { seg: 1 })); g.add(sbox(w - 0.02, 0.18, 0.018, 0.004, front, 0, 0.71, d / 2 - 0.005, { seg: 1 }));
  g.add(sbox(w - 0.04, 0.5, 0.02, 0.012, M.blackMetal({ roughness: 0.3 }), 0, 0.92, d / 2 - 0.005, { seg: 1 })); g.add(sbox(w - 0.12, 0.3, 0.004, 0.01, glass, 0, 1.0, d / 2 + 0.006, { seg: 1 }));
  g.add(sbox(w - 0.08, 0.016, 0.02, 0.006, br, 0, 1.38, d / 2 + 0.016, { seg: 1 })); g.add(sbox(w - 0.04, 0.3, 0.018, 0.004, front, 0, 1.46, d / 2 - 0.005, { seg: 1 })); g.add(sbox(w - 0.02, h - 1.78, 0.018, 0.004, front, 0, 1.78, d / 2 - 0.005, { seg: 1 }));
}
function hota({ g, w, d, h, c }) {
  const st = M.brushed(c || '#b8bcc0', { roughness: 0.35 });
  g.add(sbox(w, 0.07, d, 0.015, st, 0, 0, 0, { seg: 2 })); g.add(sbox(w - 0.1, 0.012, d - 0.1, 0.004, M.matte('#2a2a2a'), 0, -0.001, 0, { seg: 1 }));
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.15, w * 0.46, 0.25, 4, 1), st); cone.rotation.y = Math.PI / 4; cone.scale.z = (d * 0.9) / (w * 0.9); cone.position.set(0, 0.195, -d * 0.05); cone.castShadow = true; g.add(cone);
  g.add(sbox(0.26, h - 0.32, 0.26, 0.01, st, 0, 0.32, -d / 2 + 0.14, { seg: 1 }));
}
function frigider({ g, w, d, h, c }) {
  const st = M.brushed(c || '#d8dcdf', { roughness: 0.38 }), br = M.brushed('#9ea3a8'), dk = M.matte('#2b2d30');
  g.add(sbox(w - 0.02, 0.06, d - 0.1, 0.01, dk, 0, 0, -0.02, { seg: 1 })); g.add(sbox(w, h - 0.06, d, 0.012, M.matte(darken(c || '#d8dcdf', 0.15)), 0, 0.06, -0.01, { seg: 1 }));
  const sp = h * 0.34;
  g.add(sbox(w - 0.016, sp - 0.07, 0.04, 0.012, st, 0, 0.065, d / 2 - 0.025, { seg: 2 })); g.add(sbox(w - 0.016, h - sp - 0.02, 0.04, 0.012, st, 0, 0.065 + sp - 0.065 + 0.006, d / 2 - 0.025, { seg: 2 }));
  g.add(sbox(0.018, 0.55, 0.03, 0.009, br, w / 2 - 0.07, sp + 0.5, d / 2 + 0.03, { seg: 1 })); g.add(sbox(0.018, 0.4, 0.03, 0.009, br, w / 2 - 0.07, 0.25, d / 2 + 0.03, { seg: 1 }));
}

// ---------- BAIE ----------
function cada({ g, w, d, h, c }) {
  const ce = M.glazed(c || '#f6f5f2'), prof = [[0.2, 0.0], [0.4, 0.02], [0.47, 0.18], [0.5, 0.45], [0.49, 0.56], [0.465, 0.58], [0.44, 0.565], [0.43, 0.45], [0.36, 0.2], [0.0, 0.13]];
  const tub = lathe(prof.map(([r, y]) => [r, y * h / 0.58]), ce, 0, 0, 0, 64); tub.scale.set(w * 1.0, 1, d * 1.0); g.add(tub);
  const cr = M.chrome(); const fx = 0, fz = -d / 2 + 0.12 - 0.12; g.add(cylinder(0.022, 0.022, 0.02, cr, w / 2 + 0.17, 0, fz, 16)); g.add(tube([[0, 0, 0], [0, 0.5, 0], [0, 0.78, 0], [-0.07, 0.82, 0], [-0.14, 0.78, 0]], 0.012, cr, w / 2 + 0.17, 0.02, fz, 36, 10));
}
function dus({ g, w, d, h, c }) {
  const glass = M.glass('#dff2f7', { opacity: 0.2 }), cr = M.blackMetal(), tray = M.stone('#e9e7e2');
  g.add(sbox(w, 0.05, d, 0.01, tray, 0, 0, 0, { seg: 1 }));
  const gl = (ww, hh, x, y, z, ry) => { const m = new THREE.Mesh(new THREE.BoxGeometry(ww, hh, 0.008), glass); m.position.set(x, y, z); m.rotation.y = ry; g.add(m); };
  gl(w - 0.02, h - 0.06, 0, 0.05 + (h - 0.06) / 2, d / 2 - 0.02, 0); gl(d - 0.02, h - 0.06, w / 2 - 0.02, 0.05 + (h - 0.06) / 2, 0, Math.PI / 2);
  g.add(sbox(w, 0.025, 0.025, 0.006, cr, 0, h - 0.02, d / 2 - 0.02, { seg: 1 })); g.add(sbox(0.025, 0.025, d, 0.006, cr, w / 2 - 0.02, h - 0.02, 0, { seg: 1 })); g.add(sbox(0.025, h - 0.04, 0.025, 0.006, cr, w / 2 - 0.02, 0.04, d / 2 - 0.02, { seg: 1 }));
  g.add(sbox(0.012, 0.6, 0.012, 0.004, cr, w / 4, 0.9, d / 2 - 0.0, { seg: 1 }));
  const cx = -w / 2 + 0.2, cz = -d / 2 + 0.12; g.add(tube([[0, 0, 0], [0, 0.25, 0], [0, 0.32, 0.12], [0, 0.32, 0.3]], 0.011, M.chrome(), cx, h - 0.35, cz, 20, 8)); g.add(cylinder(0.12, 0.12, 0.012, M.chrome(), cx, h - 0.33, cz + 0.32, 32));
  g.add(sbox(0.14, 0.14, 0.03, 0.01, M.chrome({ roughness: 0.15 }), cx + 0.3, 1.05, -d / 2 + 0.02, { seg: 1 }));
}
function wc({ g, w, d, h, c }) {
  const ce = M.glazed(c || '#f6f5f2'), bowlP = [[0.0, 0.0], [0.16, 0.0], [0.2, 0.12], [0.24, 0.34], [0.225, 0.4], [0.2, 0.4], [0.18, 0.34], [0.14, 0.14], [0.0, 0.1]];
  const bw = lathe(bowlP, ce, 0, 0, 0.08, 40); bw.scale.set(0.82, 1, 1.12); g.add(bw);
  g.add(sbox(0.3, 0.38, 0.3, 0.07, ce, 0, 0.0, -0.1, { seg: 2 }));
  const seat = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.022, 10, 36), M.matte('#f3f1ec', { roughness: 0.25 })); seat.rotation.x = Math.PI / 2; seat.scale.set(0.82, 1.12, 1); seat.position.set(0, 0.405, 0.08); seat.castShadow = true; g.add(seat);
  g.add(sbox(w - 0.02, h - 0.4 - 0.1 + 0.18, 0.2, 0.05, ce, 0, 0.4, -d / 2 + 0.1, { seg: 2 })); g.add(sbox(w - 0.0, 0.03, 0.22, 0.012, M.matte('#f6f5f2', { roughness: 0.25 }), 0, h - 0.03 + 0.0, -d / 2 + 0.1, { seg: 1 }));
  g.add(cylinder(0.025, 0.025, 0.008, M.chrome(), 0, h - 0.0, -d / 2 + 0.1, 16));
}
function lavoar({ g, w, d, h, c, c2 }) {
  const body = M.wood(c || '#c49a6c', 'stejar'), ce = M.glazed(c2 || '#f6f5f2'), br = M.brushed('#a9adb2');
  for (const sx of [-1, 1]) g.add(sbox(0.03, 0.14, d - 0.06, 0.006, M.blackMetal(), sx * (w / 2 - 0.05), 0, 0, { seg: 1 }));
  g.add(sbox(w, h - 0.14 - 0.03, d, 0.008, body, 0, 0.14, 0, { seg: 1 }));
  for (let k = 0; k < 2; k++) { g.add(sbox(w - 0.03, (h - 0.2) / 2 - 0.01, 0.016, 0.004, M.wood(c || '#c49a6c', 'stejar'), 0, 0.16 + k * ((h - 0.2) / 2), d / 2 - 0.004, { seg: 1 })); g.add(sbox(0.16, 0.012, 0.016, 0.005, br, 0, 0.16 + k * ((h - 0.2) / 2) + (h - 0.2) / 2 - 0.05, d / 2 + 0.014, { seg: 1 })); }
  g.add(sbox(w + 0.02, 0.03, d + 0.02, 0.008, M.marble('#ffffff'), 0, h - 0.03, 0, { seg: 1 }));
  const vs = lathe([[0.001, 0], [0.09, 0], [0.16, 0.05], [0.18, 0.12], [0.17, 0.125], [0.15, 0.115], [0.09, 0.03]], ce, 0, h, 0.0, 40); vs.scale.set(1, 1, 0.9); g.add(vs);
  g.add(tube([[0, 0, 0], [0, 0.2, 0], [0, 0.27, 0.03], [0, 0.22, 0.12]], 0.011, M.chrome(), 0, h, -d / 2 + 0.1, 20, 8));
  g.add(lathe([[0.001, 0], [0.025, 0], [0.027, 0.1], [0.012, 0.1]], M.glazed('#e8e1d3'), w / 2 - 0.1, h, 0.0, 16));
}

// ---------- ȘEMINEU, CALORIFER ----------
function semineu({ g, w, d, h, c, on }) {
  const wall = M.plaster(c || '#e8e4dc'), st = M.stone('#cfc8bd');
  g.add(sbox(w, h, d, 0.006, wall, 0, 0, 0, { seg: 1 })); g.add(sbox(w + 0.12, 0.05, d + 0.1, 0.01, st, 0, h, 0.02, { seg: 1 }));
  g.add(sbox(w * 0.62, h * 0.46, 0.06, 0.01, M.blackMetal(), 0, 0.2, d / 2 - 0.03, { seg: 1 }));
  g.add(sbox(w * 0.56, h * 0.36, 0.02, 0.008, M.glass('#222', { opacity: 0.35 }), 0, 0.25, d / 2 + 0.0, { seg: 1 }));
  const log = M.wood('#3b2a1c', 'nuc', { roughness: 1 }); for (const [x, y, rz] of [[-0.18, 0.0, 0.15], [0.12, 0.0, -0.1], [0.0, 0.1, 0.0]]) { const l = cylinder(0.05, 0.05, w * 0.4, log, 0, 0, 0, 12); l.rotation.z = Math.PI / 2 + rz; l.position.set(x, 0.26 + y, d / 2 - 0.12); g.add(l); }
  const fm = new THREE.MeshStandardMaterial({ color: '#ffb347', emissive: on ? '#ff8a1e' : '#2a1a10', emissiveIntensity: on ? 2.4 : 0.1, transparent: true, opacity: 0.92 });
  for (let i = 0; i < 5; i++) { const f = new THREE.Mesh(new THREE.ConeGeometry(0.05 + (i % 3) * 0.015, 0.16 + (i % 2) * 0.08, 10), fm); f.position.set(-0.2 + i * 0.1, 0.38 + (i % 2) * 0.03, d / 2 - 0.12); g.add(f); }
  if (on) { const L = new THREE.PointLight('#ff9a40', 4, 5, 2); L.position.set(0, 0.4, d / 2 + 0.2); g.add(L); }
}
function calorifer({ g, w, d, h, c }) {
  const m = M.lacquer(c || '#f4f4f2', { roughness: 0.4 });
  g.add(sbox(w, h, 0.03, 0.01, m, 0, 0, -d / 2 + 0.03, { seg: 1 })); const n = Math.max(6, Math.round(w / 0.06));
  for (let i = 0; i < n; i++) g.add(sbox(w / n - 0.012, h - 0.04, 0.04, 0.012, m, -w / 2 + (i + 0.5) * w / n, 0.02, -d / 2 + 0.065, { seg: 1 }));
  g.add(sbox(w, 0.02, d - 0.02, 0.006, m, 0, h - 0.02, 0, { seg: 1 }));
}

// ---------- registru ----------
export const FURN = {
  canapea: sofa, fotoliu, masuta, comoda_tv, raft, covor, lampa, lustra,
  pat, noptiera, dulap, scaun_birou, birou, birou_mare, mobila_birou, masa, scaun,
  planta, planta_mare, perdea, vaza, carti, oglinda, tablou,
  bucatarie, insula, suspendat, coloana, hota, frigider, cada, dus, wc, lavoar, semineu, calorifer,
  ...FURN2, ...FURN8, ...BUILD9, ...FURN3, ...FURN4, ...FURN5, ...FURN6, ...FURN7, ...FURN_NATURAL, ...FURN_ALEI,
};

// punct de intrare folosit de catalog.js
export function buildFurniture(it, ctx) {
  const f = FURN[it.type]; if (!f) return false;
  curKit = KIT_HANDLES[it.handle] || KIT_HANDLES.bara_inox; curFront = KIT_FRONTS[it.front] ? it.front : 'plat';
  f({ ...ctx, c: it.color, c2: it.color2 || (ctx.def && ctx.def.c2), it, rnd: mulberry(ctx.seed || 7) });
  return true;
}
