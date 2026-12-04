// Grădină: copaci, flori, piscine, porți, garduri, bănci, umbrare. Origine în centrul bazei, privește spre +z.
import * as THREE from 'three';
import { M, sbox, cylinder, ball, lathe, tube, leafMaterial, darken } from './realism.js';
import { rnd, blob, trunk, waterMat, glowM, light } from './furniture3.js';

// ---------- COPACI ----------
function copac_magnolie({ g, w, h, c, c2 }) {
  const r = rnd(21), lm = leafMaterial(c), fl = new THREE.MeshStandardMaterial({ color: c2 || '#f7eef0', roughness: 0.7 });
  trunk(g, h * 0.38, 0.12, '#6a5a4a');
  for (let i = 0; i < 9; i++) blob(g, w * (0.17 + r() * 0.07), lm, (r() - 0.5) * w * 0.65, h * (0.5 + r() * 0.35), (r() - 0.5) * w * 0.65, 0.8);
  for (let i = 0; i < 30; i++) { const a = r() * 6.28, rad = w * (0.15 + r() * 0.3), f = ball(0.07, fl, Math.cos(a) * rad, h * (0.5 + r() * 0.42), Math.sin(a) * rad, 1, 0.8, 1); g.add(f); }
}
function copac_cedru({ g, w, h, c }) {
  const lm = leafMaterial(c), r = rnd(31); trunk(g, h * 0.9, 0.2, '#4a3a2c');
  for (let i = 0; i < 6; i++) { const y = h * (0.3 + i * 0.11), rad = w * (0.5 - i * 0.055); const t = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, 0.22, 14), lm); t.position.set((r() - 0.5) * 0.3, y, (r() - 0.5) * 0.3); t.scale.set(1, 1, 0.8 + r() * 0.3); t.castShadow = true; g.add(t); }
}
function copac_cipres({ g, w, h, c }) {
  const lm = leafMaterial(c);
  g.add(cylinder(0.04, 0.06, h * 0.12, M.wood('#4a3a2c', 'nuc'), 0, 0, 0, 8));
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.03, w * 0.4, h * 0.9, 14, 4), lm); cone.position.y = h * 0.1 + h * 0.45; cone.scale.set(1, 1, 1); cone.castShadow = true; g.add(cone);
  for (let i = 0; i < 6; i++) blob(g, w * 0.3 * (1 - i * 0.12), lm, 0, h * (0.2 + i * 0.14), 0, 1.6);
}
function copac_bambus({ g, w, h, c }) {
  const r = rnd(41), cm = M.matte(c || '#6f9a45', { roughness: 0.5 }), lm = leafMaterial('#5f9a3c');
  for (let i = 0; i < 16; i++) {
    const a = r() * 6.28, rad = r() * w * 0.4, hh = h * (0.7 + r() * 0.3), x = Math.cos(a) * rad, z = Math.sin(a) * rad;
    g.add(cylinder(0.018, 0.022, hh, cm, x, 0, z, 6));
    for (let k = 0; k < 4; k++) { const l = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.06), lm); l.position.set(x + (r() - 0.5) * 0.3, hh * (0.6 + k * 0.1), z + (r() - 0.5) * 0.3); l.rotation.set(r(), r() * 6, r() * 0.5); g.add(l); }
  }
}
function copac_stejar({ g, w, h, c }) {
  const lm = leafMaterial(c), r = rnd(51); trunk(g, h * 0.4, 0.3, '#5a4632');
  for (let i = 0; i < 14; i++) blob(g, w * (0.16 + r() * 0.1), lm, (r() - 0.5) * w * 0.8, h * (0.55 + r() * 0.3), (r() - 0.5) * w * 0.8, 0.75);
  for (const s of [-1, 1]) g.add(tube([[0, h * 0.3, 0], [s * w * 0.15, h * 0.42, 0], [s * w * 0.3, h * 0.5, 0.05]], 0.06, M.wood('#5a4632', 'nuc'), 0, 0, 0, 12, 6));
}

// ---------- FLORI ----------
function bed(g, w, d) { g.add(sbox(w, 0.12, d, 0.03, M.soil(), 0, 0, 0, { seg: 2 })); }
function flori_hortensii({ g, w, d, h, c, c2 }) {
  bed(g, w, d); const r = rnd(61), lm = leafMaterial('#3f6b35'), n = Math.max(3, Math.round(w * d * 4));
  for (let i = 0; i < n; i++) {
    const x = (r() - 0.5) * (w - 0.3), z = (r() - 0.5) * (d - 0.3);
    blob(g, 0.2, lm, x, 0.35, z, 0.9);
    for (let k = 0; k < 6; k++) g.add(ball(0.09, new THREE.MeshStandardMaterial({ color: r() > 0.4 ? c : (c2 || c), roughness: 0.8 }), x + (r() - 0.5) * 0.25, h * 0.7 + r() * 0.1, z + (r() - 0.5) * 0.25, 1, 0.8, 1));
  }
}
function flori_floarea_soarelui({ g, w, d, h, c }) {
  bed(g, w, d); const r = rnd(71), sm = M.matte('#4c7a3a');
  for (let i = 0; i < Math.round(w * d * 5); i++) {
    const x = (r() - 0.5) * (w - 0.2), z = (r() - 0.5) * (d - 0.2), hh = h * (0.7 + r() * 0.3);
    g.add(cylinder(0.012, 0.016, hh, sm, x, 0.1, z, 6));
    const f = new THREE.Group(); f.position.set(x, 0.1 + hh, z); f.rotation.x = -0.4;
    const pm = new THREE.MeshStandardMaterial({ color: c || '#f4b400', roughness: 0.6 });
    for (let k = 0; k < 14; k++) { const a = k / 14 * 6.28; f.add(ball(0.035, pm, Math.cos(a) * 0.075, Math.sin(a) * 0.075, 0, 1.6, 0.5, 0.4).rotateZ(a)); }
    f.add(cylinder(0.055, 0.055, 0.02, M.matte('#4a2f1b'), 0, 0, 0, 14).rotateX(Math.PI / 2)); g.add(f);
  }
}
function flori_pajiste({ g, w, d, h, c, c2 }) {
  bed(g, w, d); const r = rnd(81), cols = [c, c2 || '#f4c430', '#ffffff', '#7a5cd0', '#e8382a'], sm = M.matte('#6a8a45');
  for (let i = 0; i < Math.round(w * d * 36); i++) {
    const x = (r() - 0.5) * (w - 0.1), z = (r() - 0.5) * (d - 0.1), hh = h * (0.5 + r() * 0.5);
    g.add(cylinder(0.003, 0.003, hh, sm, x, 0.1, z, 4));
    if (r() > 0.45) g.add(ball(0.02, new THREE.MeshStandardMaterial({ color: cols[Math.floor(r() * cols.length)], roughness: 0.7 }), x, 0.1 + hh, z, 1, 0.6, 1));
  }
}

// ---------- PISCINE ----------
const POOL_BLUE = '#0e5f7e';
function poolLight(g, on) { if (on) { const l = new THREE.PointLight('#5fd0ff', 4, 6, 2); l.position.y = 0.1; g.add(l); } }
function poolOval({ g, w, d, h, c, c2, on }, shape) {
  const cp = M.stone(c2 || '#d9d3c7'), b = 0.28;
  const out = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, h, 64), cp); out.scale.set(w, 1, d); out.position.y = h / 2; out.castShadow = true; out.receiveShadow = true; g.add(out);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.04, 64), M.matte(POOL_BLUE)); base.scale.set(w - 2 * b, 1, d - 2 * b); base.position.y = h + 0.0; g.add(base);
  const wt = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.02, 64), waterMat(c)); wt.scale.set(w - 2 * b, 1, d - 2 * b); wt.position.y = h + 0.012; g.add(wt);
  if (shape === 'fasole') { const wt2 = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, h + 0.03, 40), M.matte('#ffffff')); wt2.visible = false; g.add(wt2); }
  poolLight(g, on);
}
function piscina_ovala(o) { poolOval(o, 'oval'); }
function piscina_infinity({ g, w, d, h, c, c2, on }) {
  const cp = M.stone(c2 || '#d9d3c7'), deck = M.wood('#a0703f', 'stejar'), b = 0.28;
  g.add(sbox(w, 0.04, d, 0.005, M.matte(POOL_BLUE), 0, 0, 0, { seg: 1 }));
  for (const [x, z, ww, dd] of [[0, -d / 2 + b / 2, w, b], [-w / 2 + b / 2, 0, b, d - 2 * b], [w / 2 - b / 2, 0, b, d - 2 * b]]) g.add(sbox(ww, h, dd, 0.008, cp, x, 0, z, { seg: 1 }));
  g.add(sbox(w, h * 0.5, b * 0.6, 0.006, cp, 0, 0, d / 2 - b * 0.3, { seg: 1 }));                                   // marginea joasă (debordare)
  const wt = new THREE.Mesh(new THREE.BoxGeometry(w - 2 * b, 0.02, d - b - 0.1), waterMat(c)); wt.position.set(0, h * 0.7, (-b + 0.1) / 2 + 0.0); g.add(wt);
  g.add(sbox(w, 0.01, 0.2, 0.004, waterMat(c), 0, 0.04, d / 2 + 0.12, { seg: 1 }));                                 // jgheab de preaplin
  for (let i = 0; i < 6; i++) g.add(sbox(w * 0.9 / 6 - 0.02, 0.05, 0.6, 0.008, deck, -w * 0.45 + (i + 0.5) * w * 0.9 / 6, 0, -d / 2 - 0.5, { seg: 1 }));
  poolLight(g, on);
}
function piscina_trepte({ g, w, d, h, c, c2, on }) {
  const cp = M.stone(c2 || '#d9d3c7'), b = 0.3;
  g.add(sbox(w, 0.04, d, 0.005, M.matte(POOL_BLUE), 0, 0, 0, { seg: 1 }));
  for (const [x, z, ww, dd] of [[0, d / 2 - b / 2, w, b], [0, -d / 2 + b / 2, w, b], [-w / 2 + b / 2, 0, b, d - 2 * b], [w / 2 - b / 2, 0, b, d - 2 * b]]) g.add(sbox(ww, h, dd, 0.008, cp, x, 0, z, { seg: 1 }));
  const wt = new THREE.Mesh(new THREE.BoxGeometry(w - 2 * b, 0.02, d - 2 * b), waterMat(c)); wt.position.y = h * 0.7; g.add(wt);
  for (let i = 0; i < 4; i++) { const r = (d - 2 * b) / 2 * (1 - i * 0.18); const s = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.07, 28, 1, false, 0, Math.PI), cp); s.rotation.y = -Math.PI / 2; s.position.set(w / 2 - b - 0.0 - 0.0, 0.04 + i * 0.07, 0); s.scale.set(0.8 + i * 0.0, 1, 1); s.castShadow = true; g.add(s); }
  poolLight(g, on);
}
function piscina_jacuzzi({ g, w, h, c, c2, on }) {
  const wood = M.wood(c2 || '#8a5a35', 'nuc'), r = w / 2;
  g.add(lathe([[r - 0.1, 0], [r, 0], [r, h], [r - 0.1, h]], wood, 0, 0, 0, 40));
  g.add(lathe([[0.001, h - 0.0], [r - 0.1, h - 0.0], [r - 0.14, h * 0.95]], M.matte('#e9e7e2'), 0, 0, 0, 40));
  const wt = new THREE.Mesh(new THREE.CylinderGeometry(r - 0.14, r - 0.14, 0.02, 40), waterMat(c || '#2bb3d6')); wt.position.y = h * 0.82; g.add(wt);
  const cov = cylinder(r + 0.02, r + 0.02, 0.06, M.matte('#2b2d30'), 0, h, 0, 40); cov.visible = false; g.add(cov);
  for (let i = 0; i < 12; i++) { const a = i / 12 * 6.28; g.add(ball(0.02, glowM(on, 3), Math.cos(a) * (r - 0.12), h * 0.8, Math.sin(a) * (r - 0.12))); }
  poolLight(g, on);
}

// ---------- PORȚI ----------
function post(g, x, h, m, cap) { g.add(sbox(0.22, h, 0.22, 0.01, m, x, 0, 0, { seg: 1 })); g.add(sbox(0.28, 0.06, 0.28, 0.01, cap, x, h, 0, { seg: 1 })); }
function poarta_batanta({ g, w, d, h, c, c2 }) {
  const m = M.blackMetal({ color: c }), pm = M.stone(c2 || '#b9a48a'), cap = M.stone('#cfc8bd');
  post(g, -w / 2 + 0.11, h + 0.2, pm, cap); post(g, w / 2 - 0.11, h + 0.2, pm, cap);
  for (const s of [-1, 1]) {
    const lw = (w - 0.5) / 2, cx = s * (lw / 2 + 0.02);
    g.add(sbox(lw, 0.05, 0.05, 0.004, m, cx, 0.2, 0, { seg: 1 })); g.add(sbox(lw, 0.05, 0.05, 0.004, m, cx, h - 0.1, 0, { seg: 1 }));
    const n = Math.round(lw / 0.12); for (let i = 0; i <= n; i++) g.add(sbox(0.02, h - 0.3, 0.02, 0.003, m, cx - lw / 2 + i * lw / n, 0.2, 0, { seg: 1 }));
  }
  void d;
}
function poarta_lemn({ g, w, d, h, c, c2 }) {
  const wood = M.wood(c || '#9b6a42', 'stejar'), fr = M.wood(darken(c || '#9b6a42', 0.25), 'nuc'), pm = M.stone(c2 || '#b9a48a');
  post(g, -w / 2 + 0.11, h + 0.15, pm, M.stone('#cfc8bd')); post(g, w / 2 - 0.11, h + 0.15, pm, M.stone('#cfc8bd'));
  const lw = w - 0.44, n = Math.round(lw / 0.14);
  for (let i = 0; i < n; i++) g.add(sbox(lw / n - 0.01, h - 0.1 - Math.abs(i - n / 2) * 0.012, 0.035, 0.004, wood, -lw / 2 + (i + 0.5) * lw / n, 0.05, 0, { seg: 1 }));
  for (const y of [0.25, h - 0.3]) g.add(sbox(lw, 0.1, 0.045, 0.006, fr, 0, y, 0.0, { seg: 1 }));
  void d;
}
function poarta_lamele({ g, w, d, h, c, c2 }) {
  const wood = M.wood(c || '#a06a3c', 'nuc'), met = M.blackMetal(), pm = M.matte(c2 || '#3a3d42');
  post(g, -w / 2 + 0.1, h + 0.1, pm, met); post(g, w / 2 - 0.1, h + 0.1, pm, met);
  const lw = w - 0.4, n = Math.round(h / 0.1);
  for (let i = 0; i < n; i++) g.add(sbox(lw, 0.075, 0.04, 0.005, wood, 0, 0.05 + i * (h - 0.1) / n, 0, { seg: 1 }));
  g.add(sbox(0.02, h - 0.1, 0.05, 0.004, met, -lw / 2 + 0.05, 0.05, 0, { seg: 1 })); g.add(sbox(0.02, h - 0.1, 0.05, 0.004, met, lw / 2 - 0.05, 0.05, 0, { seg: 1 })); void d;
}
function poarta_arcada({ g, w, d, h, c, c2 }) {
  const m = M.blackMetal({ color: c }), pm = M.stone(c2 || '#b9a48a'), cap = M.stone('#cfc8bd');
  post(g, -w / 2 + 0.11, h + 0.35, pm, cap); post(g, w / 2 - 0.11, h + 0.35, pm, cap);
  const iw = w - 0.44, n = Math.round(iw / 0.11);
  for (let i = 0; i <= n; i++) { const x = -iw / 2 + i * iw / n, top = h - 0.1 + 0.25 * (1 - Math.pow(x / (iw / 2), 2)); g.add(sbox(0.018, top - 0.2, 0.018, 0.003, m, x, 0.2, 0, { seg: 1 })); g.add(ball(0.02, m, x, top, 0)); }
  g.add(sbox(iw, 0.04, 0.04, 0.004, m, 0, 0.2, 0, { seg: 1 })); g.add(sbox(iw, 0.04, 0.04, 0.004, m, 0, h * 0.55, 0, { seg: 1 }));
  const rg = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.012, 8, 28), m); rg.position.set(0, h * 0.75, 0); g.add(rg); void d;
}
function poarta_corten({ g, w, d, h, c, c2 }) {
  const rust = M.matte(c || '#8a4a2a', { roughness: 0.85, metalness: 0.4 }), pm = M.matte(c2 || '#3a3d42');
  post(g, -w / 2 + 0.1, h + 0.1, pm, M.blackMetal()); post(g, w / 2 - 0.1, h + 0.1, pm, M.blackMetal());
  const lw = w - 0.4; g.add(sbox(lw, h, 0.04, 0.004, rust, 0, 0.05, 0, { seg: 1 }));
  for (let i = 0; i < 9; i++) for (let k = 0; k < 4; k++) g.add(sbox(0.05, 0.05, 0.05, 0.002, M.matte('#1a1410'), -lw / 2 + 0.2 + i * (lw - 0.4) / 8, h * 0.5 + k * 0.1 - 0.15, 0.0, { seg: 1 }));
  void d;
}

function poarta_led({ g, w, d, h, c, c2 }) {
  // poartă modernă: panou negru cu benzi orizontale de alamă și margini luminoase (ca în poza de inspirație)
  const dk = M.blackMetal({ color: c || '#1f2124' }), br = M.brass({ roughness: 0.3 }), pm = M.matte(c2 || '#2b2d31'), gl = glowM(true, 2.2);
  post(g, -w / 2 + 0.1, h + 0.12, pm, dk); post(g, w / 2 - 0.1, h + 0.12, pm, dk);
  const lw = w - 0.4; g.add(sbox(lw, h, 0.045, 0.004, dk, 0, 0.05, 0, { seg: 1 }));
  const n = Math.max(4, Math.round(h / 0.17));
  for (let i = 0; i < n; i++) { const y = 0.14 + i * (h - 0.28) / (n - 1); g.add(sbox(lw - 0.1, 0.028, 0.012, 0.002, br, 0, y, 0.027, { seg: 1 })); g.add(sbox(lw - 0.1, 0.028, 0.012, 0.002, br, 0, y, -0.027, { seg: 1 })); }
  for (const sx of [-1, 1]) for (const sd of [-1, 1]) g.add(sbox(0.012, h - 0.2, 0.01, 0.002, gl, sx * (lw / 2 - 0.02), 0.1, sd * 0.026, { seg: 1 }));
  for (const sd of [-1, 1]) g.add(sbox(0.025, 0.9, 0.025, 0.004, br, lw / 2 - 0.12, h * 0.4, sd * 0.07, { seg: 1 }));
  void d;
}
function poarta_auto_led(ctx) {
  const { g, w, h, c, c2 } = ctx; const dk = M.blackMetal({ color: c || '#1f2124' }), br = M.brass({ roughness: 0.3 }), pm = M.matte(c2 || '#2b2d31'), gl = glowM(true, 2.2);
  post(g, -w / 2 + 0.1, h + 0.12, pm, dk); post(g, w / 2 - 0.1, h + 0.12, pm, dk);
  const lw = w - 0.4, n = Math.max(5, Math.round(h / 0.17));
  g.add(sbox(lw / 2 - 0.01, h, 0.045, 0.004, dk, -lw / 4, 0.05, 0, { seg: 1 })); g.add(sbox(lw / 2 - 0.01, h, 0.045, 0.004, dk, lw / 4, 0.05, 0, { seg: 1 }));
  for (let i = 0; i < n; i++) { const y = 0.14 + i * (h - 0.28) / (n - 1); for (const sd of [-1, 1]) g.add(sbox(lw - 0.1, 0.028, 0.012, 0.002, br, 0, y, sd * 0.027, { seg: 1 })); }
  for (const x of [-lw / 2 + 0.03, -0.012, 0.012, lw / 2 - 0.03]) for (const sd of [-1, 1]) g.add(sbox(0.012, h - 0.2, 0.01, 0.002, gl, x, 0.1, sd * 0.026, { seg: 1 }));
  for (const sd of [-1, 1]) for (const x of [-0.09, 0.09]) g.add(sbox(0.025, 0.8, 0.025, 0.004, br, x, h * 0.4, sd * 0.07, { seg: 1 }));
}

// ---------- GARDURI ----------
function gard_sipci({ g, w, d, h, c }) {
  const m = M.lacquer(c || '#f6f4ee'), n = Math.round(w / 0.1);
  g.add(sbox(w, 0.06, 0.04, 0.004, m, 0, 0.2, -0.03, { seg: 1 })); g.add(sbox(w, 0.06, 0.04, 0.004, m, 0, h - 0.3, -0.03, { seg: 1 }));
  for (let i = 0; i <= n; i++) { const x = -w / 2 + i * w / n; g.add(sbox(0.07, h - 0.1, 0.02, 0.004, m, x, 0.0, 0.0, { seg: 1 })); const t = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.07, 4), m); t.position.set(x, h - 0.1 + 0.035, 0); t.rotation.y = Math.PI / 4; g.add(t); }
  void d;
}
function gard_gabion({ g, w, d, h, c }) {
  const st = M.stone(c || '#8b8780'), mesh = M.blackMetal();
  g.add(sbox(w, h, d, 0.01, M.matte('#6a665f'), 0, 0, 0, { seg: 1 }));
  const r = rnd(91); for (let i = 0; i < Math.round(w * h * 28); i++) blob(g, 0.07 + r() * 0.04, st, (r() - 0.5) * (w - 0.1), 0.05 + r() * (h - 0.1), (r() - 0.5) * d + (r() > 0.5 ? d * 0.35 : -d * 0.35), 0.8);
  for (const sx of [-1, 1]) g.add(sbox(0.04, h, d + 0.02, 0.004, mesh, sx * (w / 2), 0, 0, { seg: 1 }));
  g.add(sbox(w, 0.03, d + 0.02, 0.004, mesh, 0, h - 0.015, 0, { seg: 1 }));
}
function gard_plasa({ g, w, d, h, c }) {
  const m = M.matte(c || '#3a4a3a'), wire = M.metal('#6b6f75'), n = Math.round(w / 2.5) + 1;
  for (let i = 0; i < n; i++) g.add(cylinder(0.03, 0.03, h, m, -w / 2 + i * w / (n - 1), 0, 0, 10));
  const rows = Math.round(h / 0.1), cols = Math.round(w / 0.1);
  for (let j = 1; j < rows; j++) g.add(sbox(w, 0.004, 0.004, 0.0, wire, 0, j * h / rows, 0, { seg: 1 }));
  for (let i = 1; i < cols; i++) g.add(sbox(0.004, h, 0.004, 0.0, wire, -w / 2 + i * w / cols, 0, 0, { seg: 1 }));
  g.add(sbox(w, 0.04, 0.04, 0.004, m, 0, h - 0.02, 0, { seg: 1 })); void d;
}
function gard_bambus({ g, w, d, h, c }) {
  const cm = M.matte(c || '#c9a65a', { roughness: 0.5 }), n = Math.round(w / 0.07);
  for (let i = 0; i < n; i++) g.add(cylinder(0.03, 0.03, h - (i % 3) * 0.04, cm, -w / 2 + (i + 0.5) * w / n, 0, 0, 8));
  for (const y of [0.3, h - 0.3]) { const b = cylinder(0.02, 0.02, w, M.matte(darken(c || '#c9a65a', 0.3)), 0, y, 0.04, 8); b.rotation.z = Math.PI / 2; b.position.y = y + 0.01; g.add(b); } void d;
}

// ---------- BĂNCI ȘI MESE DE GRĂDINĂ ----------
function banca_moderna({ g, w, d, h, c, c2 }) {
  const conc = M.stone(c || '#bdb8ae'), wood = M.wood(c2 || '#a0703f', 'stejar');
  g.add(sbox(0.25, h - 0.05, d, 0.012, conc, -w / 2 + 0.2, 0, 0, { seg: 1 })); g.add(sbox(0.25, h - 0.05, d, 0.012, conc, w / 2 - 0.2, 0, 0, { seg: 1 }));
  for (let i = 0; i < 3; i++) g.add(sbox(w, 0.04, d / 3 - 0.012, 0.006, wood, 0, h - 0.05, -d / 2 + (i + 0.5) * d / 3, { seg: 1 }));
}
function banca_spatar({ g, w, d, h, c, c2 }) {
  const wood = M.wood(c || '#8a5a35', 'nuc'), met = M.blackMetal({ color: c2 || '#2b2d30' }), sh = 0.45;
  for (const sx of [-1, 1]) { g.add(sbox(0.04, sh, 0.04, 0.004, met, sx * (w / 2 - 0.1), 0, d / 2 - 0.08, { seg: 1 })); g.add(sbox(0.04, h, 0.04, 0.004, met, sx * (w / 2 - 0.1), 0, -d / 2 + 0.08, { seg: 1 })); g.add(sbox(0.05, 0.04, d - 0.1, 0.004, met, sx * (w / 2 - 0.1), 0.58 * sh + 0.1, 0, { seg: 1 })); }
  for (let i = 0; i < 4; i++) g.add(sbox(w, 0.035, 0.1, 0.006, wood, 0, sh + 0.0, -d / 2 + 0.15 + i * 0.12, { seg: 1 }));
  for (let i = 0; i < 3; i++) g.add(sbox(w, 0.09, 0.03, 0.006, wood, 0, sh + 0.2 + i * 0.12, -d / 2 + 0.06 - i * 0.02, { seg: 1 }));
}
function banca_circulara({ g, w, d, h, c, c2 }) {
  const wood = M.wood(c || '#a0703f', 'stejar'), met = M.blackMetal({ color: c2 || '#2b2d30' }), r = w / 2, n = 16;
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; const sl = sbox(2 * r * Math.sin(Math.PI / n) * 1.02, 0.04, 0.45, 0.008, wood, 0, h - 0.04, 0, { seg: 1 }); sl.position.set(Math.cos(a) * (r - 0.25), h - 0.04, Math.sin(a) * (r - 0.25)); sl.rotation.y = -a + Math.PI / 2; g.add(sl); if (i % 2 === 0) { const lg = sbox(0.05, h - 0.04, 0.05, 0.004, met, 0, 0, 0, { seg: 1 }); lg.position.set(Math.cos(a) * (r - 0.25), 0, Math.sin(a) * (r - 0.25)); g.add(lg); } }
  g.add(cylinder(r - 0.5, r - 0.5, 0.02, M.matte('#5a4630', { roughness: 1 }), 0, 0, 0, 28)); void d;
}
function masa_picnic({ g, w, d, h, c }) {
  const wood = M.wood(c || '#a0703f', 'stejar');
  for (let i = 0; i < 4; i++) g.add(sbox(w, 0.04, 0.17, 0.006, wood, 0, h - 0.04, -0.3 + i * 0.2, { seg: 1 }));
  for (const sz of [-1, 1]) { g.add(sbox(w, 0.04, 0.24, 0.006, wood, 0, 0.44, sz * (d / 2 - 0.12), { seg: 1 })); }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const l = sbox(0.05, h, 0.05, 0.004, wood, sx * (w / 2 - 0.25), 0, sz * 0.18, { seg: 1 }); l.rotation.x = sz * 0.0; g.add(l); }
  for (const sx of [-1, 1]) g.add(sbox(0.05, 0.05, d - 0.2, 0.004, wood, sx * (w / 2 - 0.25), 0.28, 0, { seg: 1 }));
}
function masa_gradina({ g, w, d, h, c, c2 }) {
  const top = M.matte(c || '#e9e7e2', { roughness: 0.5 }), met = M.blackMetal({ color: c2 || '#2b2d30' }), r = Math.min(w, d) * 0.3;
  g.add(cylinder(r, r, 0.03, top, 0, h - 0.03, 0, 40)); g.add(cylinder(0.04, 0.05, h - 0.03, met, 0, 0, 0, 12)); g.add(cylinder(0.24, 0.24, 0.02, met, 0, 0, 0, 24));
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4, cx = Math.cos(a) * (r + 0.35), cz = Math.sin(a) * (r + 0.35), ch = new THREE.Group(); ch.position.set(cx, 0, cz); ch.rotation.y = -a + Math.PI / 2 + Math.PI;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) ch.add(sbox(0.025, 0.45, 0.025, 0.003, met, sx * 0.2, 0, sz * 0.2, { seg: 1 }));
    ch.add(sbox(0.46, 0.05, 0.46, 0.015, M.fabric('#d9cdb8'), 0, 0.43, 0, { seg: 1 })); ch.add(sbox(0.46, 0.3, 0.03, 0.01, M.fabric('#d9cdb8'), 0, 0.5, -0.21, { seg: 1 })); g.add(ch);
  }
}

// ---------- UMBRARE ----------
function pergola_bioclimatica({ g, w, d, h, c, c2 }) {
  const m = M.blackMetal({ color: c || '#2b2d30' }), lm = M.matte(c2 || '#e9e7e2', { roughness: 0.5 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(sbox(0.14, h, 0.14, 0.01, m, sx * (w / 2 - 0.07), 0, sz * (d / 2 - 0.07), { seg: 1 }));
  for (const sz of [-1, 1]) g.add(sbox(w, 0.18, 0.12, 0.008, m, 0, h - 0.18, sz * (d / 2 - 0.07), { seg: 1 }));
  const n = Math.round(d / 0.22); for (let i = 0; i < n; i++) { const l = sbox(w - 0.2, 0.02, 0.2, 0.006, lm, 0, h - 0.08, -d / 2 + 0.1 + i * (d - 0.2) / (n - 1), { seg: 1 }); l.rotation.x = -0.5; g.add(l); }
}
function foisor({ g, w, d, h, c, c2 }) {
  const wood = M.wood(c || '#8a5a35', 'nuc'), roof = M.matte(c2 || '#3a3d42', { roughness: 0.7 }), r = Math.min(w, d) / 2;
  g.add(cylinder(r, r, 0.12, M.wood('#a0703f', 'stejar'), 0, 0, 0, 6));
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28; g.add(sbox(0.1, h - 0.35, 0.1, 0.01, wood, Math.cos(a) * (r - 0.1), 0.12, Math.sin(a) * (r - 0.1), { seg: 1 })); }
  const cone = new THREE.Mesh(new THREE.ConeGeometry(r + 0.4, 0.55, 6), roof); cone.position.y = h - 0.22; cone.castShadow = true; g.add(cone);
  g.add(ball(0.06, M.brass(), 0, h + 0.08, 0));
}
function umbrela({ g, w, d, h, c, c2 }) {
  const fab = M.fabric(c || '#e9e2d4'), m = M.blackMetal({ color: c2 || '#2b2d30' });
  g.add(cylinder(0.35, 0.35, 0.1, M.stone('#8b8780'), -w * 0.3, 0, 0, 24)); g.add(cylinder(0.035, 0.035, h, m, -w * 0.3, 0.1, 0, 10));
  g.add(sbox(w * 0.7, 0.03, 0.04, 0.005, m, -w * 0.3 + w * 0.35, h - 0.1, 0, { seg: 1 }));
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(w * 0.85, 0.03, d * 0.95), fab); canopy.position.set(w * 0.08, h - 0.07, 0); canopy.castShadow = true; g.add(canopy);
  g.add(sbox(w * 0.85, 0.09, 0.015, 0.004, fab, w * 0.08, h - 0.15, d * 0.47, { seg: 1 }));
}
function copertina_auto({ g, w, d, h, c, c2 }) {
  const m = M.blackMetal({ color: c || '#2b2d30' }), roof = M.glass(c2 || '#cfe6f3', { opacity: 0.45 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(sbox(0.12, h, 0.12, 0.008, m, sx * (w / 2 - 0.06), 0, sz * (d / 2 - 0.06), { seg: 1 }));
  for (const sx of [-1, 1]) g.add(sbox(0.1, 0.16, d, 0.006, m, sx * (w / 2 - 0.06), h - 0.16, 0, { seg: 1 }));
  const p = new THREE.Mesh(new THREE.BoxGeometry(w, 0.03, d), roof); p.position.y = h; g.add(p);
  for (let i = 1; i < 6; i++) g.add(sbox(0.03, 0.04, d, 0.003, m, -w / 2 + i * w / 6, h - 0.04, 0, { seg: 1 }));
}

void light;
const alias = (f) => (ctx) => f(ctx);
export const FURN6 = {
  poarta_auto_lamele: alias(poarta_lamele), poarta_auto_lemn: alias(poarta_lemn), poarta_auto_corten: alias(poarta_corten),
  copac_magnolie, copac_cedru, copac_cipres, copac_bambus, copac_stejar,
  flori_hortensii, flori_floarea_soarelui, flori_pajiste,
  piscina_ovala, piscina_infinity, piscina_trepte, piscina_jacuzzi,
  poarta_led, poarta_auto_led,
  poarta_batanta, poarta_lemn, poarta_lamele, poarta_arcada, poarta_corten,
  gard_sipci, gard_gabion, gard_plasa, gard_bambus,
  banca_moderna, banca_spatar, banca_circulara, masa_picnic, masa_gradina,
  pergola_bioclimatica, foisor, umbrela, copertina_auto,
};
