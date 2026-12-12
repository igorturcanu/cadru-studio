// Uși de intrare moderne, uși de interior, uși de garaj, ferestre și perdele.
// Fiecare funcție adaugă geometria în grupul g, în sistemul de coordonate al golului:
// x de la a la b (de-a lungul peretelui), y în sus, z prin grosimea peretelui (t).
import * as THREE from 'three';
import { M, sbox, cylinder } from './realism.js';

const DEG = Math.PI / 180;
const mesh = (g, geo, m, x, y, z, rz = 0) => { const k = new THREE.Mesh(geo, m); k.position.set(x, y, z); k.rotation.z = rz; k.castShadow = true; k.receiveShadow = true; g.add(k); return k; };
const bx = (g, w, h, d, m, x, y, z, rz = 0) => mesh(g, new THREE.BoxGeometry(w, h, d), m, x, y, z, rz);
// bară între două puncte (în planul x–y), pe ambele fețe ale foii
function bar(g, m, x1, y1, x2, y2, th, depth, z = 0) {
  const L = Math.hypot(x2 - x1, y2 - y1); bx(g, L, th, depth, m, (x1 + x2) / 2, (y1 + y2) / 2, z, Math.atan2(y2 - y1, x2 - x1));
}

export const ENTRANCE_STYLES = ['ent_orizontal', 'ent_labirint', 'ent_vertical', 'ent_jaluzele', 'ent_hexagon', 'ent_unghiular', 'ent_grila', 'ent_chevron', 'ent_curba_vert', 'ent_curba_oriz', 'ent_perforata', 'ent_vitraj'];
export const ROLE_STYLES = ['role_moderna', 'role_panouri', 'role_cover_sticla', 'role_japandi', 'role_otel_sticla', 'role_in_perete', 'role_skytta'];
export const INTERIOR_NEW = ['moderna', 'franceza', 'granar', 'loft', 'shaker', 'rustica', ...ROLE_STYLES];
export const GARAGE_STYLES = ['garaj', 'garaj_lamele', 'garaj_vitrat', 'garaj_rulou', 'garaj_batant', 'garaj_panouri'];
export const WINDOW_NEW = ['fixa', 'colonial', 'tripla', 'inalta', 'rulou'];
export const CURTAINS = { none: 'Fără perdea', voal: 'Voal transparent', draperie: 'Draperii laterale', jaluzele: 'Jaluzele albe', roleta: 'Rolă (storuri)', lemn: 'Jaluzele din lemn', duo: 'Rolă duo (zebra)', plisse: 'Plisse', verduisterend: 'Rolă opacă (blackout)' };
export const isGarage = (s) => !!s && String(s).startsWith('garaj');

// ============ USI DE INTRARE (12 modele, după panourile moderne din oțel negru) ============
export function entranceDoor(g, o, a, b, top, t, ctx) {
  const FC = ctx.FRAME_COLORS, GLASS = ctx.GLASS, col = (FC[o.frame || 'negru'] || FC.negru)[1];
  const dk = M.blackMetal({ color: col, roughness: 0.5 }), glowM = M.glow('#fff3d6', '#ffe2b0', true, 1.5);
  const wood = M.wood('#a0643a', 'nuc'), steel = M.brushed('#c4c7cb', { roughness: 0.3 });
  const mid = (a + b) / 2, fw = 0.06, w = b - a - 2 * fw, x0 = a + fw, x1 = b - fw, hy = top - fw, cz = 0.0;
  // toc
  bx(g, fw, top, t + 0.02, dk, a + fw / 2, top / 2, 0); bx(g, fw, top, t + 0.02, dk, b - fw / 2, top / 2, 0); bx(g, b - a, fw, t + 0.02, dk, mid, top - fw / 2, 0);
  const inner = (x, y, ww, hh) => ({ x, y, w: ww, h: hh });
  const glass = (R) => bx(g, R.w, R.h, 0.012, GLASS, R.x + R.w / 2, R.y + R.h / 2, 0);
  const solidLeaf = () => bx(g, w, hy, 0.06, dk, mid, hy / 2, 0);
  const frameLeaf = (R) => {                           // foaie cu gol: cadru în jurul zonei R
    bx(g, R.x - x0, hy, 0.06, dk, (x0 + R.x) / 2, hy / 2, 0);                                       // stânga
    bx(g, x1 - (R.x + R.w), hy, 0.06, dk, (x1 + R.x + R.w) / 2, hy / 2, 0);                         // dreapta
    bx(g, R.w, R.y, 0.06, dk, R.x + R.w / 2, R.y / 2, 0); bx(g, R.w, hy - (R.y + R.h), 0.06, dk, R.x + R.w / 2, (hy + R.y + R.h) / 2, 0);
    glass(R);
  };
  const handle = (x, y0 = 0.55, len = 1.15) => {
    for (const sd of [-1, 1]) { bx(g, 0.028, len, 0.028, steel, x, y0 + len / 2, sd * 0.1); for (const yy of [y0 + 0.08, y0 + len - 0.08]) bx(g, 0.02, 0.02, 0.07, steel, x, yy, sd * 0.065); }
  };
  const th = 0.022, dep = 0.075;
  const s = o.style;
  if (s === 'ent_orizontal') {
    solidLeaf(); const n = 7;
    for (let i = 1; i <= n; i++) for (const sd of [-1, 1]) bx(g, w - 0.24, 0.012, 0.008, M.glow('#fff1d0', '#ffd9a0', true, 0.9), mid - 0.06, i * hy / (n + 1), sd * 0.032);
    for (const sd of [-1, 1]) bx(g, 0.05, 1.2, 0.03, wood, x1 - 0.14, 0.55 + 0.6, sd * 0.07);
  } else if (s === 'ent_labirint') {
    const R = inner(x0 + 0.1, 0.25, w - 0.2, hy - 0.45); frameLeaf(R);
    const P = (u, v) => [R.x + u * R.w, R.y + v * R.h], seg = (u1, v1, u2, v2) => { const A = P(u1, v1), B = P(u2, v2); bar(g, dk, A[0], A[1], B[0], B[1], 0.04, 0.05); };
    seg(0.0, 0.88, 0.7, 0.88); seg(0.7, 0.88, 0.7, 0.62); seg(0.7, 0.62, 0.2, 0.62); seg(0.2, 0.62, 0.2, 0.4); seg(0.2, 0.4, 0.62, 0.4); seg(0.62, 0.4, 0.62, 0.2); seg(0.62, 0.2, 0.0, 0.2); seg(0.9, 1.0, 0.9, 0.2); seg(0.4, 0.88, 0.4, 0.74); seg(0.0, 0.5, 0.1, 0.5);
    handle(x1 - 0.08, 0.6, 1.0);
  } else if (s === 'ent_vertical') {
    const R = inner(x0 + 0.06, 0.2, w - 0.12, hy - 0.4), gw = R.w * 0.66; frameLeaf(R);
    const n = Math.round(gw / 0.07);
    for (let i = 0; i <= n; i++) bx(g, 0.026, R.h, 0.05, dk, R.x + i * gw / n, R.y + R.h / 2, 0);
    const tri = new THREE.Shape(); tri.moveTo(R.x + R.w, R.y + R.h); tri.lineTo(R.x + R.w * 0.36, R.y + R.h * 0.5); tri.lineTo(R.x + R.w, R.y); tri.closePath();
    const tg = new THREE.ExtrudeGeometry(tri, { depth: 0.07, bevelEnabled: false }); tg.translate(0, 0, -0.035); mesh(g, tg, dk, 0, 0, 0);
    handle(x1 - 0.1, 0.6, 1.0);
  } else if (s === 'ent_jaluzele') {
    const R = inner(x0 + 0.08, 0.2, w - 0.42, hy - 0.4); frameLeaf(R);
    const n = Math.round(R.h / 0.075); for (let i = 0; i <= n; i++) bx(g, R.w, 0.035, 0.06, dk, R.x + R.w / 2, R.y + i * R.h / n, 0, 0.35);
    for (const sd of [-1, 1]) bx(g, 0.1, hy - 0.3, 0.03, wood, x1 - 0.2, hy / 2, sd * 0.045);
    handle(x1 - 0.06, 0.55, 1.1);
  } else if (s === 'ent_hexagon') {
    const R = inner(x0 + 0.06, 0.2, w - 0.12, hy - 0.4), gw = R.w * 0.58; frameLeaf(R);
    const r = 0.075, dx = r * 1.73, dy = r * 1.5; let row = 0;
    for (let y = R.y + r; y < R.y + R.h - r * 0.5; y += dy, row++) for (let x = R.x + r + (row % 2) * dx / 2; x < R.x + gw - r * 0.5; x += dx) mesh(g, new THREE.TorusGeometry(r * 0.95, 0.011, 4, 6), dk, x, y, 0);
    bx(g, R.w - gw, R.h, 0.06, dk, R.x + gw + (R.w - gw) / 2, R.y + R.h / 2, 0);
    handle(x1 - 0.08, 0.6, 1.0);
  } else if (s === 'ent_unghiular') {
    const R = inner(x0 + 0.06, 0.18, w - 0.12, hy - 0.36); frameLeaf(R);
    const P = (u, v) => [R.x + u * R.w, R.y + v * R.h];
    for (const [u1, v1, u2, v2] of [[0, 0.1, 1, 0.65], [0, 0.65, 1, 0.12], [0.15, 0, 0.9, 1], [0.85, 0, 0.1, 0.92], [0, 0.4, 0.6, 1], [0.4, 0, 1, 0.55]]) { const A = P(u1, v1), B = P(u2, v2); bar(g, dk, A[0], A[1], B[0], B[1], 0.03, 0.045); }
    handle(x1 - 0.08, 0.6, 1.0);
  } else if (s === 'ent_grila') {
    const R = inner(x0 + 0.1, 0.2, w - 0.2, hy - 0.4); frameLeaf(R);
    const cols = 5, rows = 11; for (let i = 0; i <= cols; i++) bx(g, 0.024, R.h, 0.05, dk, R.x + i * R.w / cols, R.y + R.h / 2, 0);
    for (let j = 0; j <= rows; j++) bx(g, R.w, 0.024, 0.05, dk, R.x + R.w / 2, R.y + j * R.h / rows, 0);
    handle(x1 - 0.06, 0.6, 1.0);
  } else if (s === 'ent_chevron') {
    const R = inner(x0 + 0.08, 0.2, w - 0.16, hy - 0.4); frameLeaf(R);
    const n = Math.round(R.h / 0.1), hw = R.w / 2;
    for (let i = 0; i <= n; i++) { const y = R.y + i * R.h / n; bar(g, dk, R.x, y, R.x + hw, y + hw * 0.55, 0.03, 0.05); bar(g, dk, R.x + hw, y + hw * 0.55, R.x + R.w, y, 0.03, 0.05); }
    bx(g, 0.02, R.h, 0.05, dk, R.x + hw, R.y + R.h / 2, 0); handle(x1 - 0.06, 0.6, 1.0);
  } else if (s === 'ent_curba_vert' || s === 'ent_curba_oriz') {
    const R = inner(x0 + 0.06, 0.2, w - 0.12, hy - 0.4), sx = x0 + w * 0.36; frameLeaf(R);
    const bw = R.x + R.w - sx;
    if (s === 'ent_curba_vert') { const n = Math.round(bw / 0.06); for (let i = 1; i < n; i++) bx(g, 0.022, R.h, 0.05, dk, sx + i * bw / n, R.y + R.h / 2, 0); }
    else { const n = Math.round(R.h / 0.09); for (let i = 0; i <= n; i++) bx(g, bw, 0.03, 0.05, dk, sx + bw / 2, R.y + i * R.h / n, 0); }
    const sh = new THREE.Shape(); sh.moveTo(x0, hy); sh.lineTo(sx + 0.02, hy); sh.lineTo(sx + 0.02, hy * 0.82); sh.quadraticCurveTo(x0 + w * 0.02, hy * 0.5, sx + 0.02, hy * 0.18); sh.lineTo(sx + 0.02, 0); sh.lineTo(x0, 0); sh.closePath();
    const sg = new THREE.ExtrudeGeometry(sh, { depth: 0.07, bevelEnabled: false, curveSegments: 16 }); sg.translate(0, 0, -0.035); mesh(g, sg, dk, 0, 0, 0);
    handle(x0 + w * 0.2, 0.6, 1.0);
  } else if (s === 'ent_perforata') {
    solidLeaf(); const dots = [], cx = (a, b2) => (a + b2) / 2; void cx;
    for (let y = 0.25; y < hy - 0.25; y += 0.045) { const wc = mid + Math.sin(y * 3.1) * w * 0.2, half = 0.04 + (1 + Math.sin(y * 5)) * 0.07; for (let k = -2; k <= 2; k++) dots.push([wc + k * half / 2, y]); }
    const dgeo = new THREE.CircleGeometry(0.0085, 8), im = new THREE.InstancedMesh(dgeo, glowM, dots.length * 2), dm = new THREE.Object3D();
    let i = 0; for (const sd of [-1, 1]) for (const [x, y] of dots) { dm.position.set(x, y, sd * 0.0305); dm.rotation.y = sd > 0 ? 0 : Math.PI; dm.updateMatrix(); im.setMatrixAt(i++, dm.matrix); }
    g.add(im); handle(x1 - 0.1, 0.55, 1.1);
  } else {                                              // ent_vitraj: grooves + dungă luminoasă verticală
    solidLeaf(); const n = 6;
    for (let i = 1; i <= n; i++) for (const sd of [-1, 1]) bx(g, w - 0.04, 0.008, 0.006, M.matte('#0c0c0d'), mid, i * hy / (n + 1), sd * 0.031);
    for (const sd of [-1, 1]) bx(g, 0.09, hy * 0.62, 0.012, glowM, x0 + w * 0.34, hy * 0.5, sd * 0.032);
    handle(x1 - 0.1, 0.55, 1.1);
  }
  void th; void dep; void cz;
}

// ============ USI NOI DE INTERIOR (foaie deschisă pe balamale) ============
function swingLeaf(g, a, leafW, t, angle) {
  const pv = new THREE.Group(); pv.position.set(a, 0, t / 2 - 0.03); pv.rotation.y = -angle * DEG; g.add(pv); return pv;
}

// ---------- uși glisante (pe role), după modelele din magazinele din Olanda (vezi usi-magazin.js) ----------
// foaia stă pe fața peretelui și alunecă spre partea „sg”; o.rail = tipul șinei, o.glass = tipul geamului
const GLASS_KIND = { clar: () => M.glass('#d8ecf2'), mat: () => M.glass('#eef2f3', { opacity: 0.82, roughness: 0.85, clearcoat: 0 }), fumuriu: () => M.glass('#4d5459', { opacity: 0.6 }) };
function slidingRail(g, kind, mid, dw, dh, z, sg, blk) {
  if (kind === 'ascuns' || kind === 'podea') return;
  if (kind === 'modern') { bx(g, dw * 2.05, 0.07, 0.06, M.lacquer('#eeeeec', { roughness: 0.35 }), mid + sg * dw * 0.52, dh + 0.06, z - 0.005); return; }
  bx(g, dw * 1.9, 0.04, 0.03, blk, mid + sg * dw * 0.45, dh + 0.14, z - 0.02);
  for (const sx of [-0.3, 0.3]) {
    bx(g, 0.04, 0.16, 0.03, blk, mid + sx * dw, dh + 0.06, z);
    const wheel = mesh(g, new THREE.CylinderGeometry(kind === 'spaak' ? 0.06 : 0.04, kind === 'spaak' ? 0.06 : 0.04, 0.02, 20), blk, mid + sx * dw, dh + 0.14, z + 0.025); wheel.rotation.x = Math.PI / 2;
    if (kind === 'spaak') for (let k = 0; k < 3; k++) { const sp = mesh(g, new THREE.BoxGeometry(0.11, 0.008, 0.008), M.brushed('#c4c7cb'), mid + sx * dw, dh + 0.14, z + 0.037); sp.rotation.z = (k * Math.PI) / 3; }
  }
}
function slidingDoor(g, o, s, a, b, top, t, { leafM, blk, steel, col }) {
  const mid = (a + b) / 2, w = b - a, sg = o.flip ? -1 : 1;
  const glass = (GLASS_KIND[o.glass] || GLASS_KIND.clar)();
  if (s === 'role_in_perete') {
    // ușa intră în perete: foaia e în planul peretelui, cu baghete de finisaj și mâner îngropat; nu se vede nicio șină
    bx(g, w - 0.02, top - 0.01, 0.04, leafM, mid, (top - 0.01) / 2, 0);
    for (const sd of [-1, 1]) { bx(g, 0.02, 0.22, 0.008, blk, mid - sg * (w / 2 - 0.06), 1.0, sd * 0.024); }
    for (const sd of [-1, 1]) for (const x of [a + 0.01, b - 0.01]) bx(g, 0.07, top + 0.04, 0.012, M.lacquer('#f4f2ed'), x, (top + 0.04) / 2, sd * (t / 2 + 0.006));
    return;
  }
  if (s === 'role_skytta') {
    // ramă de aluminiu cu două panouri, șină pe tavan și pe podea (IKEA SKYTTA)
    const z = t / 2 + 0.05, dw = w + 0.06, dh = top + 0.05, fr = col === '#1f2124' || col === '#3a3d42' ? blk : M.lacquer('#ececea', { roughness: 0.3 });
    const x0 = mid - dw / 2;
    bx(g, 0.03, dh, 0.027, fr, x0 + 0.015, dh / 2, z); bx(g, 0.03, dh, 0.027, fr, x0 + dw - 0.015, dh / 2, z);
    for (const yy of [0.02, dh * 0.5, dh - 0.02]) bx(g, dw, 0.03, 0.027, fr, mid, yy, z);
    bx(g, dw - 0.06, dh * 0.5 - 0.05, 0.006, glass, mid, dh * 0.75, z);
    bx(g, dw - 0.06, dh * 0.5 - 0.05, 0.012, o.glass === 'clar' ? glass : M.lacquer('#f5f5f2', { roughness: 0.5 }), mid, dh * 0.25, z);
    bx(g, dw * 2.05, 0.03, 0.08, fr, mid + sg * dw * 0.52, dh + 0.015, z); bx(g, dw * 2.05, 0.012, 0.08, fr, mid + sg * dw * 0.52, 0.006, z);
    return;
  }
  const z = t / 2 + 0.04, dw = w + 0.1, dh = top + 0.03, x0 = mid - dw / 2;
  const rail = o.rail || (s === 'role_otel_sticla' || s === 'role_cover_sticla' ? 'basic' : 'modern');
  if (s === 'role_moderna') {
    bx(g, dw, dh, 0.04, leafM, mid, dh / 2, z);
  } else if (s === 'role_panouri') {
    bx(g, dw, dh, 0.04, leafM, mid, dh / 2, z);
    const groove = M.matte('#000000', { roughness: 0.9, transparent: true, opacity: 0.18 });
    for (const [y0, y1] of [[0.18, dh * 0.42], [dh * 0.48, dh - 0.18]]) for (const sd of [-1, 1]) {
      const pw = dw - 0.3, ph = y1 - y0, zz = z + sd * 0.0205;
      bx(g, pw, 0.006, 0.003, groove, mid, y0, zz); bx(g, pw, 0.006, 0.003, groove, mid, y1, zz); bx(g, 0.006, ph, 0.003, groove, x0 + 0.15, (y0 + y1) / 2, zz); bx(g, 0.006, ph, 0.003, groove, x0 + dw - 0.15, (y0 + y1) / 2, zz);
    }
  } else if (s === 'role_cover_sticla') {
    // ramă lată lăcuită, trei geamuri orizontale despărțite de traverse
    const st = 0.13; bx(g, st, dh, 0.04, leafM, x0 + st / 2, dh / 2, z); bx(g, st, dh, 0.04, leafM, x0 + dw - st / 2, dh / 2, z);
    for (const yy of [0.1, dh - 0.08]) bx(g, dw, yy < 1 ? 0.2 : 0.16, 0.04, leafM, mid, yy, z);
    const g0 = 0.2, g1 = dh - 0.16, ph = (g1 - g0) / 3;
    for (let i = 1; i < 3; i++) bx(g, dw - 2 * st, 0.06, 0.04, leafM, mid, g0 + i * ph, z);
    bx(g, dw - 2 * st, g1 - g0, 0.008, glass, mid, (g0 + g1) / 2, z);
  } else if (s === 'role_japandi') {
    // geam mare cu colțuri rotunjite și baghete curbe
    bx(g, dw, 0.35, 0.04, leafM, mid, 0.175, z); bx(g, dw, 0.15, 0.04, leafM, mid, dh - 0.075, z);
    bx(g, 0.12, dh, 0.04, leafM, x0 + 0.06, dh / 2, z); bx(g, 0.12, dh, 0.04, leafM, x0 + dw - 0.06, dh / 2, z);
    bx(g, dw - 0.24, dh - 0.5, 0.008, glass, mid, 0.35 + (dh - 0.5) / 2, z);
    const ring = mesh(g, new THREE.TorusGeometry((dw - 0.24) / 2 - 0.02, 0.012, 8, 40, Math.PI), leafM, mid, dh - 0.15 - (dw - 0.24) / 2, z); void ring;
    bx(g, 0.024, dh - 0.5, 0.024, leafM, mid, 0.35 + (dh - 0.5) / 2 - (dw - 0.24) / 4, z);
  } else if (s === 'role_otel_sticla') {
    // oțel negru: montanți de 32 mm, baghete de 20 mm, geam de 5 mm
    const st = 0.032, bar2 = 0.02;
    bx(g, st, dh, 0.035, blk, x0 + st / 2, dh / 2, z); bx(g, st, dh, 0.035, blk, x0 + dw - st / 2, dh / 2, z);
    bx(g, dw, st, 0.035, blk, mid, st / 2, z); bx(g, dw, st, 0.035, blk, mid, dh - st / 2, z);
    for (const f of [0.33, 0.66]) bx(g, dw, bar2, 0.03, blk, mid, dh * f, z);
    bx(g, dw - 2 * st, dh - 2 * st, 0.005, glass, mid, dh / 2, z);
  }
  // mâner: îngropat la ușile netede, bară la cele cu geam
  if (s === 'role_moderna' || s === 'role_panouri') bx(g, 0.025, 0.32, 0.012, blk, mid - sg * (dw / 2 - 0.08), 1.0, z + 0.022);
  else bx(g, 0.022, 0.4, 0.022, s === 'role_otel_sticla' ? blk : steel, mid - sg * (dw / 2 - 0.1), 1.0, z + 0.04);
  slidingRail(g, rail, mid, dw, dh, z, sg, blk);
  bx(g, 0.02, 0.04, 0.02, blk, mid, 0.02, z - 0.035); // ghidajul de podea
}

export function interiorDoor(g, o, a, b, top, t, ctx) {
  const FC = ctx.FRAME_COLORS, col = (FC[o.frame] || FC.alb)[1], isWood = o.frame === 'lemn';
  const lacq = M.lacquer(col, { roughness: 0.4, clearcoat: 0.3 }), wood = M.wood('#b98b5a', 'stejar'), blk = M.blackMetal(), steel = M.brushed('#c4c7cb', { roughness: 0.3 });
  const leafM = isWood ? wood : lacq, fw = 0.05, mid = (a + b) / 2, w = b - a;
  const frame = M.lacquer('#f4f2ed', { roughness: 0.45 });
  bx(g, fw, top, t + 0.02, frame, a + fw / 2, top / 2, 0); bx(g, fw, top, t + 0.02, frame, b - fw / 2, top / 2, 0); bx(g, w, fw, t + 0.02, frame, mid, top - fw / 2, 0);
  const s = o.style;
  if (s === 'granar') {
    // ușă glisantă „de hambar”: scânduri verticale + brațe în Z, pe șină neagră deasupra golului
    const z = t / 2 + 0.05, dw = w + 0.12, dh = top + 0.03, ph = isWood ? wood : M.wood(col === '#f7f7f5' ? '#9a6b43' : col, 'nuc');
    const n = Math.round(dw / 0.14); for (let i = 0; i < n; i++) bx(g, dw / n - 0.004, dh, 0.035, ph, mid - dw / 2 + (i + 0.5) * dw / n, dh / 2, z);
    for (const yy of [0.25, dh - 0.25]) bx(g, dw, 0.1, 0.02, ph, mid, yy, z + 0.03);
    bar(g, ph, mid - dw / 2 + 0.1, 0.25, mid + dw / 2 - 0.1, dh - 0.25, 0.1, 0.02, z + 0.03);
    const sg = o.flip ? -1 : 1; // șina se prelungește în partea în care alunecă ușa
    bx(g, dw * 1.9, 0.04, 0.03, blk, mid + sg * dw * 0.45, dh + 0.14, z - 0.02);
    for (const sx of [-0.3, 0.3]) { bx(g, 0.04, 0.16, 0.03, blk, mid + sx * dw, dh + 0.06, z); mesh(g, new THREE.CylinderGeometry(0.04, 0.04, 0.02, 20), blk, mid + sx * dw, dh + 0.14, z + 0.025).rotation.x = Math.PI / 2; }
    bx(g, 0.03, 0.3, 0.03, blk, mid + sg * dw * 0.4, 1.0, z + 0.035); return;
  }
  if (s.startsWith('role_')) { slidingDoor(g, o, s, a, b, top, t, { leafM, blk, steel, col }); return; }
  const pv = swingLeaf(g, a + fw, w - 2 * fw, t, s === 'franceza' ? 40 : 28); const lw = w - 2 * fw - 0.01, hh = top - fw - 0.01;
  const addL = (x, y, ww, hh2, d, m, z = 0, group = pv) => bx(group, ww, hh2, d, m, x, y, z);
  if (s === 'moderna') {
    addL(lw / 2, hh / 2, lw, hh, 0.04, leafM);
    for (const sd of [-1, 1]) for (const f of [0.28, 0.5, 0.72]) addL(lw * f, hh / 2, 0.008, hh - 0.2, 0.006, M.matte('#000000', { roughness: 0.9 }), sd * 0.021);
    for (const sd of [-1, 1]) addL(lw - 0.07, 1.0, 0.022, 1.0, 0.022, steel, sd * 0.06);
  } else if (s === 'shaker') {
    addL(lw / 2, hh / 2, lw, hh, 0.04, leafM);
    const st = 0.13, pw = lw - 2 * st, ph2 = (hh - 3 * st) / 2 * 0.62, deep = M.lacquer(col, { roughness: 0.5 });
    for (const sd of [-1, 1]) for (const [yy, hh3] of [[hh * 0.74, ph2 * 0.85], [hh * 0.26, ph2 * 1.1]]) { addL(lw / 2, yy, pw, hh3, 0.01, deep, sd * 0.022); bx(pv, pw + 0.03, 0.02, 0.014, leafM, lw / 2, yy + hh3 / 2, sd * 0.028); bx(pv, pw + 0.03, 0.02, 0.014, leafM, lw / 2, yy - hh3 / 2, sd * 0.028); }
    for (const sd of [-1, 1]) { addL(lw - 0.07, 1.0, 0.03, 0.03, 0.05, M.brass(), sd * 0.06); }
  } else if (s === 'rustica') {
    const ph = M.wood(isWood ? '#8a5a35' : col === '#f7f7f5' ? '#9a6b43' : col, 'nuc'), n = Math.max(4, Math.round(lw / 0.14));
    for (let i = 0; i < n; i++) addL((i + 0.5) * lw / n, hh / 2, lw / n - 0.004, hh, 0.04, ph);
    for (const sd of [-1, 1]) { for (const yy of [0.3, hh - 0.3]) addL(lw / 2, yy, lw - 0.06, 0.1, 0.014, ph, sd * 0.027); const br = new THREE.Group(); pv.add(br); bar(br, ph, 0.08, 0.3, lw - 0.08, hh - 0.3, 0.1, 0.014, sd * 0.027); for (const yy of [0.4, hh - 0.4]) addL(0.22, yy, 0.4, 0.035, 0.012, blk, sd * 0.036); addL(lw - 0.08, 1.0, 0.03, 0.14, 0.02, blk, sd * 0.045); }
  } else if (s === 'loft') {
    const g2 = 0.035, cols = 3, rows = 7, gl = ctx.GLASS;
    addL(g2 / 2, hh / 2, g2, hh, 0.045, blk); addL(lw - g2 / 2, hh / 2, g2, hh, 0.045, blk);
    for (let j = 0; j <= rows; j++) addL(lw / 2, j === rows ? hh - g2 / 2 : j * hh / rows + (j === 0 ? g2 / 2 : 0), lw, g2, 0.045, blk);
    for (let i = 1; i < cols; i++) addL(i * lw / cols, hh / 2, 0.02, hh, 0.04, blk);
    addL(lw / 2, hh / 2, lw - 0.03, hh - 0.03, 0.008, gl); addL(lw - 0.1, 1.0, 0.022, 0.5, 0.022, steel, 0.06); addL(lw - 0.1, 1.0, 0.022, 0.5, 0.022, steel, -0.06);
  } else {                                              // franceza: două canaturi cu geam și sprosuri
    pv.rotation.y = 0; pv.parent.remove(pv);
    const lw2 = (w - 2 * fw) / 2 - 0.005, gl = ctx.GLASS, bar2 = M.lacquer(col, { roughness: 0.4 });
    for (const [px, sgn] of [[a + fw, 1], [b - fw, -1]]) {
      const p = new THREE.Group(); p.position.set(px, 0, t / 2 - 0.03); p.rotation.y = -sgn * 45 * DEG; g.add(p);
      const L = new THREE.Group(); if (sgn < 0) L.scale.x = -1; p.add(L);
      const st = 0.07; addL(st / 2, hh / 2, st, hh, 0.04, bar2, 0, L); addL(lw2 - st / 2, hh / 2, st, hh, 0.04, bar2, 0, L); addL(lw2 / 2, hh - st / 2, lw2, st, 0.04, bar2, 0, L); addL(lw2 / 2, st / 2 + 0.02, lw2, st + 0.04, 0.04, bar2, 0, L);
      addL(lw2 / 2, hh / 2, lw2 - 2 * st, hh - 2 * st, 0.008, gl, 0, L);
      for (let i = 1; i < 3; i++) addL(st + i * (lw2 - 2 * st) / 3, hh / 2, 0.016, hh - 2 * st, 0.03, bar2, 0, L);
      for (let j = 1; j < 6; j++) addL(lw2 / 2, st + j * (hh - 2 * st) / 6, lw2 - 2 * st, 0.016, 0.03, bar2, 0, L);
      addL(lw2 - 0.04, 1.05, 0.02, 0.12, 0.02, M.brass(), 0.05, L);
    }
  }
}

// ============ USI DE GARAJ (variante) ============
export function garageDoor(g, o, a, b, top, t, ctx) {
  const FC = ctx.FRAME_COLORS, col = (FC[o.frame] || FC.antracit)[1], mid = (a + b) / 2, w = b - a, wd = o.frame === 'lemn';
  const pm = wd ? M.wood('#c48a58', 'stejar') : M.lacquer(col, { roughness: 0.45, clearcoat: 0.25 }), dk = M.blackMetal(), alu = M.brushed('#9aa0a6', { roughness: 0.4 });
  const frm = (m) => { bx(g, 0.06, top, t + 0.02, m, a + 0.03, top / 2, 0); bx(g, 0.06, top, t + 0.02, m, b - 0.03, top / 2, 0); bx(g, w, 0.06, t + 0.02, m, mid, top - 0.03, 0); };
  const s = o.style;
  if (s === 'garaj_lamele') {
    frm(dk); const n = Math.round(top / 0.14), wood = M.wood(wd ? '#c48a58' : '#a06a3c', 'nuc');
    for (let i = 0; i < n; i++) { bx(g, w - 0.1, 0.11, 0.04, wood, mid, 0.07 + i * (top - 0.14) / (n - 1), 0); }
    bx(g, w - 0.1, top, 0.01, M.glow('#fff3d6', '#ffd9a0', true, 0.4), mid, top / 2, -0.03);
  } else if (s === 'garaj_vitrat') {
    frm(alu); const rows = 4, ph = (top - 0.12) / rows;
    for (let r = 0; r < rows; r++) { const y = 0.06 + r * ph; bx(g, w - 0.08, ph - 0.02, 0.03, r >= 2 ? ctx.GLASS : pm, mid, y + ph / 2, 0); bx(g, w - 0.06, 0.03, 0.045, alu, mid, y, 0); }
    const cols = Math.max(3, Math.round(w / 0.9)); for (let i = 1; i < cols; i++) bx(g, 0.03, top * 0.5, 0.045, alu, a + i * w / cols, top * 0.75 - 0.03, 0);
  } else if (s === 'garaj_rulou') {
    bx(g, w + 0.1, 0.34, t + 0.14, M.lacquer(col, { roughness: 0.5 }), mid, top - 0.05, 0.0);
    const n = Math.round((top - 0.3) / 0.07); for (let i = 0; i < n; i++) bx(g, w - 0.08, 0.062, 0.022, pm, mid, i * (top - 0.3) / n + 0.03, 0);
    bx(g, 0.06, top, t + 0.02, dk, a + 0.03, top / 2, 0); bx(g, 0.06, top, t + 0.02, dk, b - 0.03, top / 2, 0);
    bx(g, w - 0.1, 0.07, 0.04, dk, mid, 0.04, 0.0);
  } else if (s === 'garaj_batant') {
    frm(dk); const lw = (w - 0.1) / 2;
    for (const sg of [-1, 1]) {
      const p = new THREE.Group(); p.position.set(sg < 0 ? a + 0.05 : b - 0.05, 0, t / 2); p.rotation.y = -sg * 18 * DEG; g.add(p);
      const L = new THREE.Group(); if (sg < 0) L.scale.x = 1; p.add(L);
      const n = Math.round(lw / 0.12), ox = sg < 0 ? 0 : -lw;
      for (let i = 0; i < n; i++) bx(L, lw / n - 0.004, top - 0.1, 0.035, pm, ox + (i + 0.5) * lw / n, (top - 0.1) / 2 + 0.03, 0);
      bx(L, lw, 0.1, 0.05, dk, ox + lw / 2, 0.15, 0); bx(L, lw, 0.1, 0.05, dk, ox + lw / 2, top - 0.2, 0);
      bar(L, dk, ox + 0.05, 0.15, ox + lw - 0.05, top - 0.2, 0.09, 0.045, 0);
    }
  } else {                                              // garaj_panouri: panouri cu casete în relief
    frm(dk); const rows = 4, cols = Math.max(3, Math.round(w / 0.8)), ph = (top - 0.1) / rows, pw = (w - 0.1) / cols;
    bx(g, w - 0.08, top - 0.08, 0.04, pm, mid, top / 2, 0);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) for (const sd of [-1, 1]) bx(g, pw - 0.14, ph - 0.14, 0.012, M.lacquer(wd ? '#b98b5a' : col, { roughness: 0.35 }), a + 0.05 + (c + 0.5) * pw + 0.0, 0.05 + (r + 0.5) * ph, sd * 0.026);
  }
}

// ============ FERESTRE ============
export function windowExtras(g, o, a, b, top, t, outSide, ctx, add) {
  const FC = ctx.FRAME_COLORS, frameM = ctx.mat((FC[o.frame] || FC.alb)[1], { roughness: 0.5 });
  const w = b - a, h = top - o.sill, mid = (a + b) / 2, s = o.style;
  if (s === 'colonial') {
    const cols = Math.max(2, Math.round(w / 0.5)), rows = Math.max(2, Math.round(h / 0.42));
    for (let i = 1; i < cols; i++) add(0.022, h - 0.05, 0.035, a + i * w / cols, o.sill + h / 2, frameM);
    for (let j = 1; j < rows; j++) add(w - 0.05, 0.022, 0.035, mid, o.sill + j * h / rows, frameM);
    add(w - 0.05, 0.05, 0.05, mid, o.sill + h / 2, frameM);
  } else if (s === 'tripla') {
    add(0.05, h * 0.78, t * 0.5, a + w * 0.28, o.sill + h * 0.39, frameM); add(0.05, h * 0.78, t * 0.5, a + w * 0.72, o.sill + h * 0.39, frameM);
    add(w - 0.04, 0.06, t * 0.5, mid, o.sill + h * 0.78, frameM);
  } else if (s === 'inalta') {
    for (let j = 1; j < 5; j++) add(w - 0.04, 0.025, 0.03, mid, o.sill + j * h / 5, frameM);
  } else if (s === 'rulou' && outSide) {
    const z = outSide * (t / 2 + 0.07), m = M.lacquer('#e9e7e2', { roughness: 0.5 }), sl = M.lacquer('#d9d6cf', { roughness: 0.5 });
    add(w + 0.1, 0.2, 0.14, mid, top + 0.1, m); const hg = o.sill; void hg;
    const n = Math.round(h * 0.55 / 0.045), grp = g; for (let i = 0; i < n; i++) { const k = new THREE.Mesh(new THREE.BoxGeometry(w - 0.02, 0.04, 0.018), sl); k.position.set(mid, top - 0.03 - i * 0.045, z - outSide * 0.02); grp.add(k); }
    for (const sx of [-1, 1]) { const k = new THREE.Mesh(new THREE.BoxGeometry(0.035, h, 0.05), m); k.position.set(mid + sx * (w / 2 + 0.01), o.sill + h / 2, z - outSide * 0.02); grp.add(k); }
  }
}
export function windowCurtain(g, o, a, b, top, t, outSide, ctx) {
  const k = o.curtain; if (!k || k === 'none') return;
  const w = b - a, mid = (a + b) / 2, sill = o.sill || 0, h = top - sill, z = -(outSide || 1) * (t / 2 + 0.07), zs = -(outSide || 1);
  const rod = M.brass({ roughness: 0.3 }), rodY = top + 0.12;
  const mkBox = (bw, bh, bd, m, x, y, zz) => bx(g, bw, bh, bd, m, x, y, zz);
  if (k === 'voal') {
    const fab = new THREE.MeshPhysicalMaterial({ color: '#f4f1ea', roughness: 0.95, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false });
    const n = Math.round((w + 0.3) / 0.07); for (let i = 0; i < n; i++) { const x = mid - (w + 0.3) / 2 + (i + 0.5) * (w + 0.3) / n; mkBox((w + 0.3) / n, h + 0.4, 0.008, fab, x, (top + 0.08 + sill - 0.1) / 2, z + zs * Math.sin(i * 1.7) * 0.025); }
    const r = cylinder(0.012, 0.012, w + 0.4, rod, 0, 0, 0, 10); r.rotation.z = Math.PI / 2; r.position.set(mid, rodY, z - zs * 0.02); g.add(r);
  } else if (k === 'draperie') {
    const fab = M.fabric(o.curtainColor || '#cfc3ae'), pw = Math.max(0.35, w * 0.28);
    for (const sx of [-1, 1]) { const n = 9; for (let i = 0; i < n; i++) mkBox(pw / n, h + 0.5, 0.03, fab, mid + sx * (w / 2 + 0.02 - pw / 2 + 0.0) + (i - n / 2 + 0.5) * pw / n * 1.0, (top + 0.1 + sill - 0.35) / 2, z + zs * (i % 2 ? 0.03 : -0.01)); }
    const r = cylinder(0.014, 0.014, w + 0.7, rod, 0, 0, 0, 10); r.rotation.z = Math.PI / 2; r.position.set(mid, rodY, z - zs * 0.04); g.add(r);
  } else if (k === 'jaluzele' || k === 'lemn') {
    const m = k === 'lemn' ? M.wood('#c79a63', 'stejar') : M.lacquer('#f1efea', { roughness: 0.4 }), n = Math.round(h * 0.82 / 0.05);
    for (let i = 0; i < n; i++) mkBox(w - 0.03, 0.035, 0.012, m, mid, top - 0.05 - i * 0.05, z - zs * 0.0).rotation.x = zs * 0.35;
    mkBox(w, 0.05, 0.05, M.matte('#d6d3cc'), mid, top - 0.02, z); mkBox(w - 0.03, 0.02, 0.03, M.matte('#d6d3cc'), mid, top - 0.05 - n * 0.05, z);
  } else if (k === 'duo') {
    // rolă duo: benzi transparente și opace alternate
    const m = M.fabric(o.curtainColor || '#ece7dd'), vo = new THREE.MeshPhysicalMaterial({ color: '#f4f1ea', roughness: 0.95, transparent: true, opacity: 0.4, depthWrite: false }), dropH = h * 0.7, n = Math.round(dropH / 0.1);
    for (let i = 0; i < n; i++) mkBox(w - 0.02, 0.05, 0.01, i % 2 ? vo : m, mid, top - 0.05 - i * 0.1 - 0.025, z);
    for (let i = 0; i < n; i++) mkBox(w - 0.02, 0.05, 0.01, i % 2 ? m : vo, mid, top - 0.05 - i * 0.1 - 0.075, z);
    mkBox(w, 0.08, 0.08, M.matte('#e2dfd8'), mid, top - 0.02, z - zs * 0.01); mkBox(w - 0.02, 0.03, 0.025, M.matte('#d6d3cc'), mid, top - 0.05 - dropH, z);
  } else if (k === 'plisse') {
    // plisse: material pliat în acordeon, prins pe tocul ferestrei
    const m = M.fabric(o.curtainColor || '#efe9de'), dropH = h * 0.55, n = Math.round(dropH / 0.025);
    for (let i = 0; i < n; i++) mkBox(w - 0.04, 0.026, 0.006, m, mid, top - 0.03 - i * 0.025, z + zs * (i % 2 ? 0.006 : -0.006)).rotation.x = (i % 2 ? 1 : -1) * 0.35;
    mkBox(w - 0.02, 0.025, 0.02, M.matte('#d6d3cc'), mid, top - 0.01, z); mkBox(w - 0.02, 0.025, 0.02, M.matte('#d6d3cc'), mid, top - 0.04 - dropH, z);
  } else if (k === 'verduisterend') {
    const m = M.fabric(o.curtainColor || '#3e4247'), dropH = h * 0.9;
    mkBox(w - 0.02, dropH, 0.012, m, mid, top - dropH / 2, z); mkBox(w, 0.07, 0.07, M.matte('#d6d3cc'), mid, top - 0.02, z - zs * 0.01);
  } else if (k === 'roleta') {
    const m = M.fabric(o.curtainColor || '#e4ddcf'), dropH = h * 0.62;
    mkBox(w - 0.02, dropH, 0.01, m, mid, top - dropH / 2, z); mkBox(w, 0.06, 0.06, M.matte('#d6d3cc'), mid, top - 0.02, z - zs * 0.01); mkBox(w - 0.02, 0.03, 0.025, M.brass(), mid, top - dropH - 0.01, z);
  }
}
