// Dormitor: paturi, dulapuri (inclusiv „dulap în jurul patului”) și noptiere.
// Convenție: origine în centrul bazei, obiectul privește spre +z; tăblia / spatele sunt la −z.
import * as THREE from 'three';
import { M, sbox, pillow, cylinder, darken } from './realism.js';
import { glowM } from './furniture3.js';

// saltea + lenjerie + perne, comune tuturor paturilor
function bedTop(g, w, d, my, c, headZ) {
  const sheet = M.fabric('#f4f1ea'), lin = M.fabric(c || '#e9e4da'), wool = M.wool(darken(c || '#e9e4da', 0.3));
  const md = d - 0.16, mz = 0.08;
  g.add(sbox(w - 0.08, 0.24, md, 0.05, sheet, 0, my, mz, { seg: 3 }));
  g.add(pillow(w - 0.06, 0.1, md * 0.7, lin, 0, my + 0.2, mz + md * 0.14, 0, 0, 0, 0.04));
  g.add(pillow(w - 0.14, 0.06, 0.4, wool, 0, my + 0.29, d / 2 - 0.34, 0, 0, 0, 0.02));
  const pw = (w - 0.2) / 2, pz = headZ + 0.34;
  for (const sx of [-1, 1]) g.add(pillow(pw, 0.14, 0.42, sheet, sx * (pw / 2 + 0.03), my + 0.22, pz, -0.1, sx * 0.03, 0, 0.05));
}
const rail = (g, w, h, d, m, y, z) => g.add(sbox(w, h, d, 0.01, m, 0, y, z, { seg: 1 }));

function pat_platforma({ g, w, d, h, c, c2 }) {
  const wd = M.wood(c2 || '#c49a6c', 'stejar');
  g.add(sbox(w + 0.2, 0.12, d + 0.2, 0.02, wd, 0, 0.0, 0.0, { seg: 2 }));
  g.add(sbox(w - 0.02, 0.16, d - 0.02, 0.02, wd, 0, 0.12, 0, { seg: 2 }));
  g.add(sbox(w + 0.2, h * 0.5, 0.05, 0.02, wd, 0, 0.12, -d / 2 - 0.05, { seg: 2 }));
  bedTop(g, w - 0.06, d - 0.06, 0.28, c, -d / 2 + 0.03);
}
function pat_sertare({ g, w, d, h, c, c2 }) {
  const body = M.lacquer(c2 || '#9aa597', { roughness: 0.5 }), br = M.brushed('#b7bbbf');
  g.add(sbox(w, 0.36, d - 0.04, 0.012, body, 0, 0.03, 0.02, { seg: 1 }));
  for (const sx of [-1, 1]) { g.add(sbox(w / 2 - 0.05, 0.22, 0.016, 0.004, M.lacquer(c2 || '#9aa597', { roughness: 0.4, clearcoat: 0.4 }), sx * (w / 4), 0.1, d / 2 - 0.01, { seg: 1 })); g.add(sbox(0.2, 0.015, 0.02, 0.004, br, sx * (w / 4), 0.27, d / 2 + 0.005, { seg: 1 })); }
  g.add(sbox(w, h * 0.7, 0.07, 0.015, body, 0, 0.03, -d / 2 + 0.035, { seg: 1 }));
  bedTop(g, w - 0.02, d - 0.06, 0.38, c, -d / 2 + 0.07);
}
function pat_boxspring({ g, w, d, h, c, c2 }) {
  const fab = M.fabric(c2 || '#cfc6b8'), dk = M.blackMetal();
  g.add(sbox(w, 0.36, d - 0.02, 0.05, fab, 0, 0.12, 0.0, { seg: 3, puff: 0.012 }));
  g.add(sbox(w + 0.04, h - 0.18, 0.12, 0.04, fab, 0, 0.12, -d / 2 + 0.04, { seg: 3, puff: 0.02 }));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(sbox(0.05, 0.12, 0.05, 0.01, dk, sx * (w / 2 - 0.1), 0, sz * (d / 2 - 0.1), { seg: 1 }));
  bedTop(g, w - 0.02, d - 0.04, 0.48, c, -d / 2 + 0.1);
}
function pat_fier({ g, w, d, h, c, c2 }) {
  const met = M.blackMetal({ color: c2 || '#1f2124' }), br = M.brass();
  for (const z of [-d / 2 + 0.02, d / 2 - 0.02]) {
    const hh = z < 0 ? h : 0.55;
    for (const sx of [-1, 1]) g.add(sbox(0.04, hh, 0.04, 0.006, met, sx * (w / 2 + 0.02), 0, z, { seg: 1 }));
    g.add(sbox(w + 0.08, 0.03, 0.03, 0.004, met, 0, hh - 0.03, z, { seg: 1 }));
    const n = Math.round(w / 0.1); if (z < 0) for (let i = 1; i < n; i++) g.add(sbox(0.014, hh - 0.35, 0.014, 0.003, met, -w / 2 + i * w / n, 0.3, z, { seg: 1 }));
    for (const sx of [-1, 1]) g.add(sbox(0.05, 0.05, 0.05, 0.02, br, sx * (w / 2 + 0.02), hh - 0.01, z, { seg: 1 }));
  }
  for (const sx of [-1, 1]) g.add(sbox(0.03, 0.03, d - 0.04, 0.004, met, sx * (w / 2 + 0.02), 0.3, 0, { seg: 1 }));
  g.add(sbox(w, 0.06, d - 0.04, 0.01, met, 0, 0.26, 0, { seg: 1 }));
  bedTop(g, w - 0.02, d - 0.08, 0.3, c, -d / 2 + 0.04);
}
function pat_capitonat({ g, w, d, h, c, c2 }) {
  const fab = M.fabric(c2 || '#a99f92'), n = Math.round(w / 0.2), nz = M.matte('#2a2622');
  g.add(sbox(w + 0.3, 0.3, d, 0.03, fab, 0, 0.08, 0.0, { seg: 3, puff: 0.012 }));
  for (let i = 0; i < n; i++) g.add(sbox((w + 0.3) / n - 0.012, h - 0.2, 0.09, 0.035, fab, -(w + 0.3) / 2 + (i + 0.5) * (w + 0.3) / n, 0.18, -d / 2 + 0.05, { seg: 3, puff: 0.03 }));
  g.add(sbox(w + 0.3, 0.025, 0.02, 0.004, glowM(true, 1.2), 0, 0.03, d / 2 - 0.0, { seg: 1 })); void nz;
  bedTop(g, w + 0.1, d - 0.12, 0.38, c, -d / 2 + 0.12);
}
function pat_simplu({ g, w, d, h, c, c2 }) {
  const wd = M.wood(c2 || '#8a5a35', 'nuc');
  g.add(sbox(w, 0.22, d - 0.04, 0.02, wd, 0, 0.1, 0.02, { seg: 2 }));
  g.add(sbox(w + 0.06, h * 0.7, 0.05, 0.02, wd, 0, 0.1, -d / 2 + 0.03, { seg: 2 }));
  bedTop(g, w - 0.04, d - 0.1, 0.32, c, -d / 2 + 0.06);
}

// ---------- dulapuri ----------
const body = (c) => M.lacquer(c, { roughness: 0.45, clearcoat: 0.35 });
function plinth(g, w, d) { g.add(sbox(w - 0.06, 0.08, d - 0.08, 0.01, M.matte('#1b1b1c'), 0, 0, -0.01, { seg: 1 })); }
function dulap_lucios({ g, w, d, h, c }) {
  plinth(g, w, d); g.add(sbox(w, h - 0.08, d, 0.006, body(c), 0, 0.08, 0, { seg: 1 }));
  const n = Math.max(2, Math.round(w / 0.5)), dw = w / n, br = M.brushed('#b9bdc2');
  for (let i = 0; i < n; i++) { const x = -w / 2 + dw * (i + 0.5); g.add(sbox(dw - 0.006, h - 0.11, 0.02, 0.004, M.lacquer(c, { roughness: 0.15, clearcoat: 1 }), x, 0.09, d / 2 + 0.003, { seg: 1 }));
    g.add(sbox(0.014, 0.9, 0.02, 0.006, br, x + (i % 2 ? -1 : 1) * (dw / 2 - 0.04), h * 0.4, d / 2 + 0.03, { seg: 1 })); }
}
function dulap_glisant({ g, w, d, h, c, c2 }) {
  plinth(g, w, d); g.add(sbox(w, h - 0.08, d - 0.1, 0.006, body(c || '#3a3d42'), 0, 0.08, -0.05, { seg: 1 }));
  const n = Math.max(2, Math.round(w / 0.8)), pw = w / n + 0.03, al = M.brushed('#a9adb2'), cols = [M.lacquer(c || '#3a3d42', { roughness: 0.5 }), M.wood(c2 || '#c49a6c', 'stejar')];
  for (let i = 0; i < n; i++) { const x = -w / 2 + (i + 0.5) * w / n, z = d / 2 - 0.05 + (i % 2) * 0.035;
    g.add(sbox(pw - 0.02, h - 0.14, 0.025, 0.004, cols[i % 2], x, 0.1, z, { seg: 1 })); g.add(sbox(pw - 0.02, 0.05, 0.03, 0.004, al, x, h * 0.48, z + 0.004, { seg: 1 }));
    g.add(sbox(0.012, h - 0.14, 0.03, 0.003, al, x - pw / 2 + 0.02, 0.1, z, { seg: 1 })); g.add(sbox(0.012, h - 0.14, 0.03, 0.003, al, x + pw / 2 - 0.02, 0.1, z, { seg: 1 })); }
  g.add(sbox(w, 0.03, 0.08, 0.004, al, 0, h - 0.03, d / 2 - 0.03, { seg: 1 }));
}
function dulap_sticla({ g, w, d, h, c }) {
  const al = M.blackMetal({ color: c || '#3b2f28' }), glass = new THREE.MeshPhysicalMaterial({ color: '#2a2724', roughness: 0.05, metalness: 0, transmission: 0.35, transparent: true, opacity: 0.55, thickness: 0.02 });
  plinth(g, w, d); g.add(sbox(w, h - 0.08, d, 0.006, M.wood('#5a4332', 'nuc'), 0, 0.08, 0, { seg: 1 }));
  const cm = [M.fabric('#d8cfc2'), M.fabric('#6d6258'), M.fabric('#b8b1a6'), M.fabric('#3d3a37')];
  for (const x of [-w * 0.33, 0, w * 0.33]) { for (let k = 0; k < 4; k++) g.add(sbox(w * 0.28, 0.4, 0.05, 0.01, cm[(k + (x > 0 ? 1 : 0)) % 4], x, 0.5 + k * 0.45, 0.05, { seg: 1 })); g.add(sbox(w * 0.3, 0.012, d - 0.1, 0.003, al, x, 0.45 + 0.2, 0, { seg: 1 })); }
  g.add(sbox(w - 0.1, 0.012, 0.02, 0.003, glowM(true, 1.5), 0, h - 0.12, d / 2 - 0.08, { seg: 1 }));
  const n = Math.max(2, Math.round(w / 0.5)), dw = w / n;
  for (let i = 0; i < n; i++) { const x = -w / 2 + dw * (i + 0.5); g.add(sbox(dw - 0.008, h - 0.12, 0.016, 0.003, glass, x, 0.1, d / 2 + 0.004, { seg: 1 }));
    for (const sx of [-1, 1]) g.add(sbox(0.02, h - 0.12, 0.022, 0.003, al, x + sx * (dw / 2 - 0.012), 0.1, d / 2 + 0.006, { seg: 1 })); g.add(sbox(0.012, 0.5, 0.02, 0.004, M.brass(), x + (i % 2 ? -1 : 1) * (dw / 2 - 0.05), h * 0.45, d / 2 + 0.025, { seg: 1 })); }
}
function dulap_lemn_mere({ g, w, d, h, c, c2 }) {
  plinth(g, w, d); g.add(sbox(w, h - 0.08, d, 0.006, body(c), 0, 0.08, 0, { seg: 1 }));
  const n = Math.max(2, Math.round(w / 0.5)), dw = w / n, wd = M.wood(c2 || '#b98b5a', 'stejar');
  for (let i = 0; i < n; i++) { const x = -w / 2 + dw * (i + 0.5); g.add(sbox(dw - 0.006, h - 0.11, 0.02, 0.004, M.lacquer(c, { roughness: 0.5 }), x, 0.09, d / 2 + 0.003, { seg: 1 }));
    g.add(sbox(0.022, 0.95, 0.024, 0.008, wd, x + (i % 2 ? -1 : 1) * (dw / 2 - 0.05), h * 0.35, d / 2 + 0.02, { seg: 1 })); }
}
function dulap_deschis({ g, w, d, h, c, c2 }) {
  const wd = M.wood(c || '#9a7551', 'nuc'), wd2 = M.wood(c2 || '#b98b5a', 'stejar'), al = M.brushed('#a9adb2'), led = glowM(true, 1.4);
  g.add(sbox(w, h, 0.03, 0.004, wd, 0, 0, -d / 2 + 0.015, { seg: 1 }));
  const cols = Math.max(3, Math.round(w / 0.9)), cw = w / cols, cm = [M.fabric('#d8d2c8'), M.fabric('#6a7a8c'), M.fabric('#3d3a37'), M.fabric('#c9b79c')];
  for (let i = 0; i <= cols; i++) g.add(sbox(0.025, h, d - 0.03, 0.004, wd2, -w / 2 + i * cw, 0, 0.0, { seg: 1 }));
  g.add(sbox(w + 0.025, 0.03, d - 0.03, 0.004, wd2, 0, h - 0.03, 0, { seg: 1 })); g.add(sbox(w + 0.025, 0.06, d - 0.03, 0.004, wd2, 0, 0, 0, { seg: 1 }));
  for (let i = 0; i < cols; i++) {
    const x = -w / 2 + (i + 0.5) * cw, kind = i % 3;
    if (kind === 0) { g.add(sbox(cw - 0.03, 0.02, d - 0.05, 0.003, wd2, x, 1.9, 0.0, { seg: 1 })); g.add(cylinder(0.012, 0.012, cw - 0.04, al, x, 1.8, 0, 8).rotateZ(0)); for (let k = 0; k < 7; k++) g.add(sbox(0.03, 0.8, 0.28, 0.01, cm[k % 4], x - cw / 2 + 0.1 + k * (cw - 0.2) / 7, 1.0, 0.0, { seg: 1 })); for (const y of [0.45, 0.9]) g.add(sbox(cw - 0.03, 0.02, d - 0.05, 0.003, wd2, x, y - 0.4, 0, { seg: 1 })); }
    else if (kind === 1) { for (let k = 0; k < 5; k++) g.add(sbox(cw - 0.03, 0.02, d - 0.05, 0.003, wd2, x, 0.5 + k * 0.38, 0.0, { seg: 1 })); for (let k = 0; k < 4; k++) for (let j = 0; j < 3; j++) g.add(sbox(0.28, 0.16, 0.3, 0.02, cm[(k + j) % 4], x - 0.28 + j * 0.28, 0.52 + k * 0.38, 0.0, { seg: 1 })); }
    else { for (let k = 0; k < 4; k++) { g.add(sbox(cw - 0.04, 0.2, 0.02, 0.004, wd, x, 0.1 + k * 0.22, d / 2 - 0.04, { seg: 1 })); g.add(sbox(0.14, 0.012, 0.02, 0.004, al, x, 0.28 + k * 0.22, d / 2 - 0.02, { seg: 1 })); } for (let k = 0; k < 3; k++) { g.add(sbox(cw - 0.03, 0.02, d - 0.05, 0.003, wd2, x, 1.05 + k * 0.4, 0.0, { seg: 1 })); for (let j = 0; j < 3; j++) g.add(sbox(0.22, 0.12, 0.28, 0.02, M.fabric('#25201c'), x - 0.26 + j * 0.26, 1.07 + k * 0.4, 0.0, { seg: 1 })); } }
    g.add(sbox(cw - 0.06, 0.012, 0.012, 0.002, led, x, 2.05, d / 2 - 0.08, { seg: 1 }));
  }
}
// pat cu dulapuri în jurul lui: turnuri laterale + dulapuri deasupra + panou cu lamele și LED (ca în pozele de inspirație)
function dulap_pat({ g, w, d, h, c, c2 }) {
  const bd = body(c || '#e6e3dc'), wd = M.wood(c2 || '#b98b5a', 'stejar'), br = M.brushed('#b9bdc2'), led = glowM(true, 1.8), dk = M.wood('#8a5a35', 'nuc');
  const t = 0.72, bw = w - 2 * t, depth = 0.6, bedD = d - depth + 0.0;
  for (const sx of [-1, 1]) { g.add(sbox(t, h, depth, 0.006, bd, sx * (w / 2 - t / 2), 0, -d / 2 + depth / 2, { seg: 1 })); const n = 2; for (let i = 0; i < n; i++) { g.add(sbox(t / n - 0.006, h - 0.1, 0.018, 0.004, M.lacquer(c || '#e6e3dc', { roughness: 0.4 }), sx * (w / 2 - t / 2) + (i - 0.5) * t / n, 0.05, -d / 2 + depth + 0.003, { seg: 1 })); g.add(sbox(0.012, 0.6, 0.02, 0.004, br, sx * (w / 2 - t / 2) + (i - 0.5) * t / n * 0.4 - sx * 0.0, h * 0.4, -d / 2 + depth + 0.025, { seg: 1 })); } }
  const bh = 0.62, by = h - bh;
  g.add(sbox(bw + 0.02, bh, depth, 0.006, bd, 0, by, -d / 2 + depth / 2, { seg: 1 }));
  const nn = Math.max(3, Math.round(bw / 0.55)); for (let i = 0; i < nn; i++) g.add(sbox(bw / nn - 0.008, bh - 0.04, 0.018, 0.004, M.lacquer(c || '#e6e3dc', { roughness: 0.4 }), -bw / 2 + (i + 0.5) * bw / nn, by + 0.02, -d / 2 + depth + 0.003, { seg: 1 }));
  const sl = Math.round((bw - 0.2) / 0.06), ph = by - 1.0;
  g.add(sbox(bw, ph, 0.02, 0.004, dk, 0, 1.0, -d / 2 + 0.01, { seg: 1 }));
  for (let i = 0; i < sl; i++) g.add(sbox(0.032, ph - 0.1, 0.02, 0.004, wd, -bw / 2 + 0.1 + i * (bw - 0.2) / (sl - 1), 1.05, -d / 2 + 0.03, { seg: 1 }));
  g.add(sbox(bw - 0.1, 0.014, 0.02, 0.003, led, 0, by - 0.03, -d / 2 + 0.05, { seg: 1 }));
  g.add(sbox(bw - 0.2, 0.5, 0.06, 0.03, M.fabric('#c9bfae'), 0, 0.45, -d / 2 + 0.07, { seg: 3, puff: 0.02 }));
  const bedW = Math.min(1.8, bw - 0.4), BD = 2.0, bg = new THREE.Group(); bg.position.z = -d / 2 + 0.1 + BD / 2; g.add(bg);
  bg.add(sbox(bedW + 0.04, 0.32, BD, 0.03, M.fabric('#cfc6b8'), 0, 0.06, 0, { seg: 3, puff: 0.01 }));
  bedTop(bg, bedW, BD, 0.38, '#e9e4da', -BD / 2 + 0.02);
  for (const sx of [-1, 1]) { g.add(sbox(0.36, 0.05, 0.34, 0.008, wd, sx * (bedW / 2 + 0.24), 0.55, -d / 2 + 0.2, { seg: 1 })); g.add(sbox(0.34, 0.2, 0.34, 0.008, bd, sx * (bedW / 2 + 0.24), 0.3, -d / 2 + 0.2, { seg: 1 })); }
}

// ---------- noptiere ----------
function nopt_baza({ g, w, d, h, c, c2 }, kind) {
  const wd = M.wood(c || '#8a5a35', 'nuc'), br = M.brass(), bk = M.blackMetal();
  const legs = (m, hh) => { for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(sbox(0.025, hh, 0.025, 0.006, m, sx * (w / 2 - 0.03), 0, sz * (d / 2 - 0.03), { seg: 1 })); };
  if (kind === 'susp') { g.add(sbox(w, 0.17, d, 0.01, wd, 0, h - 0.2, 0, { seg: 1 })); g.add(sbox(w - 0.03, 0.12, 0.014, 0.004, M.lacquer(c2 || '#e6e3dc', { roughness: 0.4 }), 0, h - 0.18, d / 2, { seg: 1 })); g.add(sbox(w, 0.02, d, 0.006, bk, 0, h - 0.03, 0, { seg: 1 })); }
  else if (kind === 'usa') { legs(br, 0.12); g.add(sbox(w, h - 0.12, d, 0.01, wd, 0, 0.12, 0, { seg: 1 })); g.add(sbox(w - 0.04, h - 0.18, 0.014, 0.004, M.lacquer(c2 || '#e6e3dc', { roughness: 0.4 }), 0, 0.15, d / 2, { seg: 1 })); g.add(sbox(0.012, 0.1, 0.02, 0.004, br, w / 2 - 0.05, h * 0.55, d / 2 + 0.01, { seg: 1 })); }
  else if (kind === 'rotund') { g.add(cylinder(w / 2, w / 2, 0.03, wd, 0, h - 0.03, 0, 32)); g.add(cylinder(0.025, 0.025, h - 0.06, bk, 0, 0.0, 0, 12)); g.add(cylinder(w * 0.3, w * 0.3, 0.02, bk, 0, 0, 0, 24)); }
  else if (kind === 'etajera') { legs(bk, h); for (const y of [0.1, h * 0.5, h - 0.03]) g.add(sbox(w, 0.03, d, 0.006, wd, 0, y, 0, { seg: 1 })); }
  else { legs(wd, h - 0.12); g.add(sbox(w, 0.15, d, 0.01, wd, 0, h - 0.15, 0, { seg: 1 })); g.add(sbox(w, 0.02, d, 0.006, wd, 0, 0.2, 0, { seg: 1 })); }
  g.add(sbox(0.12, 0.012, 0.12, 0.006, M.matte('#e8dfcf'), 0.0, h, 0, { seg: 1 }));
}
export const FURN7 = {
  pat_platforma, pat_sertare, pat_boxspring, pat_fier, pat_capitonat, pat_simplu,
  dulap_lucios, dulap_glisant, dulap_sticla, dulap_lemn_mere, dulap_deschis, dulap_pat,
  noptiera_susp: (c) => nopt_baza(c, 'susp'), noptiera_usa: (c) => nopt_baza(c, 'usa'), noptiera_rotunda: (c) => nopt_baza(c, 'rotund'), noptiera_etajera: (c) => nopt_baza(c, 'etajera'), noptiera_sertar: (c) => nopt_baza(c, 'sertar'),
};
