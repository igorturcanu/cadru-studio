// Familii de modele schimbabile: lămpi, stâlpi de iluminat, copaci, flori, piscine.
// Convenție: origine în centrul bazei, obiectul privește spre +z.
import * as THREE from 'three';
import { M, sbox, cylinder, ball, lathe, tube, taperLeg, leafGeometry, leafMaterial, darken } from './realism.js';

export const glowM = (on, k = 2) => M.glow('#fff4de', '#ffdca0', on, k);
export const light = (g, on, y, i = 6, dist = 8, col = '#ffd8a0') => { if (on) { const l = new THREE.PointLight(col, i, dist, 2); l.position.y = y; g.add(l); } };
export const rnd = (seed) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
export const blob = (g, r, mat, x, y, z, sy = 0.85) => { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 2), mat); m.position.set(x, y, z); m.scale.y = sy; m.castShadow = true; m.receiveShadow = true; g.add(m); };

// ---------- STÂLPI DE ILUMINAT (grădină, alee, poartă) ----------
function stalp_modern({ g, h, c, on }) {
  const m = M.blackMetal({ color: c });
  g.add(cylinder(0.04, 0.05, h, m, 0, 0, 0, 16)); g.add(cylinder(0.12, 0.12, 0.03, m, 0, 0, 0, 20));
  g.add(sbox(0.34, 0.06, 0.1, 0.02, m, 0.12, h - 0.02, 0, { seg: 2 })); g.add(sbox(0.3, 0.012, 0.08, 0.004, glowM(on, 3), 0.12, h - 0.03, 0, { seg: 1 }));
  light(g, on, h - 0.1, 14, 14);
}
function stalp_clasic({ g, h, c, on }) {
  const m = M.blackMetal({ color: c });
  g.add(cylinder(0.1, 0.13, 0.25, m, 0, 0, 0, 12)); g.add(cylinder(0.035, 0.05, h - 0.55, m, 0, 0.25, 0, 12));
  g.add(cylinder(0.07, 0.07, 0.05, m, 0, h - 0.32, 0, 12));
  g.add(cylinder(0.11, 0.08, 0.26, new THREE.MeshPhysicalMaterial({ color: '#fff4d8', emissive: on ? '#ffd38a' : '#000', emissiveIntensity: on ? 2 : 0, transparent: true, opacity: 0.88 }), 0, h - 0.3, 0, 8));
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; g.add(cylinder(0.006, 0.006, 0.28, m, Math.cos(a) * 0.095, h - 0.3, Math.sin(a) * 0.095, 6)); }
  g.add(cylinder(0.14, 0.02, 0.07, m, 0, h - 0.06, 0, 8)); g.add(ball(0.025, m, 0, h - 0.0, 0));
  light(g, on, h - 0.2, 12, 12);
}
function stalp_glob({ g, h, c, on }) {
  const m = M.blackMetal({ color: c });
  g.add(cylinder(0.035, 0.045, h - 0.3, m, 0, 0, 0, 14)); g.add(cylinder(0.1, 0.1, 0.025, m, 0, 0, 0, 18));
  g.add(ball(0.17, new THREE.MeshPhysicalMaterial({ color: '#f6f1e6', roughness: 0.3, emissive: on ? '#ffe2b0' : '#000', emissiveIntensity: on ? 1.6 : 0 }), 0, h - 0.15, 0));
  light(g, on, h - 0.15, 12, 12);
}
function stalp_ciuperca({ g, h, c, on }) {
  const m = M.blackMetal({ color: c });
  g.add(cylinder(0.035, 0.04, h - 0.12, m, 0, 0, 0, 14));
  g.add(lathe([[0.001, 0.1], [0.12, 0.085], [0.2, 0.0]], new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.45, metalness: 0.6, side: THREE.DoubleSide }), 0, h - 0.1, 0, 28));
  g.add(cylinder(0.14, 0.14, 0.01, glowM(on, 3), 0, h - 0.108, 0, 24)); light(g, on, h - 0.2, 10, 10);
}
function stalp_led({ g, h, c, on }) {
  const m = M.brushed(c);
  g.add(sbox(0.08, h, 0.08, 0.012, m, 0, 0, 0, { seg: 1 }));
  g.add(sbox(0.084, h * 0.5, 0.012, 0.002, glowM(on, 3), 0, h * 0.3, 0.044, { seg: 1 }));
  light(g, on, h * 0.55, 8, 9);
}
function bolard_cub({ g, w, h, c, on }) {
  g.add(sbox(w, h, w, 0.01, M.stone(c), 0, 0, 0, { seg: 1 }));
  g.add(sbox(w - 0.04, 0.05, 0.01, 0.002, glowM(on, 3), 0, h - 0.12, w / 2 + 0.002, { seg: 1 })); g.add(sbox(0.01, 0.05, w - 0.04, 0.002, glowM(on, 3), w / 2 + 0.002, h - 0.12, 0, { seg: 1 }));
  light(g, on, h - 0.1, 3, 5);
}

// ---------- LĂMPI DE MASĂ ȘI DE PODEA ----------
function veioza_ceramica({ g, h, c, c2, on }) {
  g.add(lathe([[0.001, 0], [0.07, 0.01], [0.1, 0.1], [0.085, 0.22], [0.04, 0.3], [0.025, 0.34]], M.glazed(c), 0, 0, 0, 32));
  g.add(lathe([[0.06, 0.0], [0.13, 0.0], [0.19, 0.2], [0.17, 0.2]].map(([r, y]) => [r, y]), new THREE.MeshPhysicalMaterial({ color: c2 || '#f3ecde', roughness: 0.9, side: THREE.DoubleSide, emissive: on ? '#ffd9a0' : '#000', emissiveIntensity: on ? 0.9 : 0 }), 0, h - 0.22, 0, 36));
  light(g, on, h - 0.1, 2.5, 4);
}
function veioza_sfera({ g, h, c, on }) {
  g.add(cylinder(0.09, 0.1, 0.02, M.brass(), 0, 0, 0, 24)); g.add(cylinder(0.01, 0.01, h - 0.2, M.brass(), 0, 0.02, 0, 8));
  g.add(ball(0.1, new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.2, emissive: on ? '#ffe2b0' : '#000', emissiveIntensity: on ? 1.5 : 0 }), 0, h - 0.1, 0)); light(g, on, h - 0.1, 2.5, 4);
}
function veioza_birou({ g, h, c, on }) {
  const m = M.blackMetal({ color: c });
  g.add(cylinder(0.08, 0.09, 0.02, m, 0, 0, 0, 20));
  g.add(tube([[0, 0.02, 0], [0.0, h * 0.55, -0.04], [0.09, h * 0.85, 0.02], [0.18, h * 0.95, 0.1]], 0.007, m, 0, 0, 0, 24, 6));
  g.add(sbox(0.16, 0.025, 0.05, 0.01, m, 0.2, h - 0.06, 0.1, { seg: 2 })); g.add(sbox(0.14, 0.008, 0.04, 0.003, glowM(on, 3), 0.2, h - 0.068, 0.1, { seg: 1 })); light(g, on, h - 0.1, 2, 4);
}
function lampa_arc({ g, w, h, c, on }) {
  const m = M.brushed(c);
  g.add(sbox(0.34, 0.05, 0.34, 0.02, M.marble(), 0, 0, 0, { seg: 2 }));
  g.add(tube([[0, 0.05, 0], [0, h * 0.65, 0], [w * 0.2, h * 0.95, 0], [w * 0.45, h * 0.9, 0], [w * 0.52, h * 0.78, 0]], 0.014, m, 0, 0, 0, 40, 8));
  g.add(lathe([[0.001, 0.0], [0.08, 0.0], [0.16, 0.2], [0.001, 0.2]], new THREE.MeshPhysicalMaterial({ color: '#f1ece2', side: THREE.DoubleSide, emissive: on ? '#ffd9a0' : '#000', emissiveIntensity: on ? 0.9 : 0 }), w * 0.52, h * 0.58, 0, 28));
  light(g, on, h * 0.7, 5, 6);
}
function lampa_trepied({ g, h, c, on }) {
  const wd = M.wood(c, 'stejar');
  for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3; g.add(taperLeg(Math.cos(a) * 0.2, Math.sin(a) * 0.2, h - 0.35, 0.014, 0.01, wd, -Math.cos(a) * 0.14, -Math.sin(a) * 0.14)); }
  g.add(lathe([[0.1, 0.0], [0.23, 0.0], [0.2, 0.3], [0.12, 0.3]], new THREE.MeshPhysicalMaterial({ color: '#f1ece2', side: THREE.DoubleSide, emissive: on ? '#ffd9a0' : '#000', emissiveIntensity: on ? 0.9 : 0 }), 0, h - 0.34, 0, 32)); light(g, on, h - 0.2, 6, 7);
}
function lampa_torchiera({ g, h, c, on }) {
  const m = M.blackMetal({ color: c });
  g.add(cylinder(0.14, 0.15, 0.03, m, 0, 0, 0, 24)); g.add(cylinder(0.015, 0.015, h - 0.25, m, 0, 0.03, 0, 8));
  g.add(lathe([[0.03, 0], [0.12, 0.18], [0.14, 0.26], [0.125, 0.26], [0.1, 0.18], [0.03, 0.02]], new THREE.MeshPhysicalMaterial({ color: '#f4efe4', side: THREE.DoubleSide, emissive: on ? '#ffe2b0' : '#000', emissiveIntensity: on ? 1.2 : 0 }), 0, h - 0.26, 0, 28)); light(g, on, h - 0.1, 6, 7);
}

// ---------- PLAFONIERE ----------
function plafoniera_rotunda({ g, w, h, c, on }) {
  g.add(cylinder(w / 2, w / 2, h * 0.5, M.matte('#f4f4f2'), 0, 0, 0, 40)); g.add(cylinder(w / 2 - 0.02, w / 2 - 0.02, 0.004, glowM(on, 2.2), 0, -0.003, 0, 40)); light(g, on, -0.1, 6, 8);
}
function plafoniera_patrata({ g, w, h, on }) {
  g.add(sbox(w, h * 0.5, w, 0.012, M.matte('#f4f4f2'), 0, 0, 0, { seg: 1 })); g.add(sbox(w - 0.04, 0.004, w - 0.04, 0.002, glowM(on, 2.2), 0, -0.003, 0, { seg: 1 })); light(g, on, -0.1, 6, 8);
}
function ventilator_tavan({ g, w, h, on }) {
  const m = M.matte('#f4f4f2'); g.add(cylinder(0.05, 0.05, 0.08, m, 0, h - 0.08, 0, 18)); g.add(cylinder(0.01, 0.01, h - 0.2, m, 0, 0.12, 0, 8)); g.add(cylinder(0.11, 0.09, 0.1, m, 0, 0.05, 0, 24));
  for (let i = 0; i < 4; i++) { const b = sbox(w / 2 - 0.1, 0.008, 0.11, 0.003, M.wood('#c9a77c', 'stejar'), w / 4 + 0.05, 0.14, 0, { seg: 1 }); const gr = new THREE.Group(); gr.add(b); gr.rotation.y = i * Math.PI / 2; g.add(gr); }
  g.add(cylinder(0.085, 0.085, 0.01, glowM(on, 2), 0, 0.045, 0, 20)); light(g, on, 0.0, 4, 7);
}

// ---------- COPACI ----------
export function trunk(g, h, r, col) { g.add(cylinder(r * 0.7, r, h, M.wood(col, 'nuc'), 0, 0, 0, 10)); }
function copac_salcie({ g, w, h, c }) {
  const r = rnd(5), lm = leafMaterial(c); trunk(g, h * 0.5, 0.18, '#5a4632'); blob(g, w * 0.3, lm, 0, h * 0.62, 0, 0.5);
  for (let i = 0; i < 40; i++) { const a = r() * Math.PI * 2, rad = w * (0.18 + r() * 0.2), len = h * (0.3 + r() * 0.25); const l = new THREE.Mesh(new THREE.PlaneGeometry(0.06, len, 1, 4), new THREE.MeshStandardMaterial({ color: c, side: THREE.DoubleSide, roughness: 0.7 })); l.position.set(Math.cos(a) * rad, h * 0.62 - len / 2 + 0.1, Math.sin(a) * rad); l.rotation.y = a; l.castShadow = true; g.add(l); }
}
function copac_palmier({ g, w, h, c }) {
  const m = M.wood('#8a6b4a', 'nuc'), lm = leafMaterial(c);
  g.add(tube([[0, 0, 0], [0.12, h * 0.5, 0.05], [0.2, h * 0.92, 0]], 0.1, m, 0, 0, 0, 24, 10));
  for (let i = 0; i < 11; i++) { const f = new THREE.Mesh(leafGeometry(w * 0.55, 0.28, 0.8), lm); f.castShadow = true; const gr = new THREE.Group(); gr.position.set(0.2, h * 0.92, 0); gr.rotation.y = i * 2.4; f.rotation.x = -1.0 + (i % 3) * 0.25; f.position.set(0, 0, 0); gr.add(f); g.add(gr); }
}
function copac_maslin({ g, w, h, c }) {
  const lm = leafMaterial(c); g.add(tube([[0, 0, 0], [0.08, h * 0.25, 0.04], [-0.05, h * 0.45, 0]], 0.12, M.wood('#6b5a45', 'nuc'), 0, 0, 0, 20, 10));
  const r = rnd(9); for (let i = 0; i < 9; i++) blob(g, w * (0.16 + r() * 0.08), lm, (r() - 0.5) * w * 0.55, h * (0.55 + r() * 0.3), (r() - 0.5) * w * 0.55, 0.7);
}
function copac_cires({ g, w, h, c, c2 }) {
  const r = rnd(3), pm = new THREE.MeshStandardMaterial({ color: c2 || '#f2b5c8', roughness: 0.85 }); void c; trunk(g, h * 0.45, 0.13, '#4a3a30');
  for (let i = 0; i < 14; i++) blob(g, w * (0.14 + r() * 0.07), pm, (r() - 0.5) * w * 0.7, h * (0.55 + r() * 0.35), (r() - 0.5) * w * 0.7, 0.8);
}
function copac_artar({ g, w, h, c }) {
  const lm = leafMaterial(c), r = rnd(11); trunk(g, h * 0.45, 0.2, '#5c4a38');
  for (let i = 0; i < 12; i++) blob(g, w * (0.18 + r() * 0.08), lm, (r() - 0.5) * w * 0.6, h * (0.55 + r() * 0.35), (r() - 0.5) * w * 0.6, 0.85);
}

// ---------- FLORI ----------
function strat_flori({ g, w, d, h, c, c2, kind }) {
  g.add(sbox(w, 0.12, d, 0.03, M.soil(), 0, 0, 0, { seg: 2 }));
  const r = rnd(kind === 'lalele' ? 4 : kind === 'trandafiri' ? 8 : 6), n = Math.round(w * d * 22), sm = new THREE.MeshStandardMaterial({ color: '#4c7a3a', roughness: 0.8 });
  for (let i = 0; i < n; i++) {
    const x = (r() - 0.5) * (w - 0.1), z = (r() - 0.5) * (d - 0.1), hh = h * (0.5 + r() * 0.5), col = r() > 0.35 ? c : (c2 || c);
    g.add(cylinder(0.004, 0.004, hh, sm, x, 0.1, z, 4));
    if (kind === 'trandafiri') { const b = ball(0.045, new THREE.MeshStandardMaterial({ color: col, roughness: 0.6 }), x, 0.1 + hh, z, 1, 0.9, 1); g.add(b); blob(g, 0.07, sm, x, 0.1 + hh * 0.5, z, 0.4); }
    else if (kind === 'lalele') { const b = lathe([[0.001, 0], [0.03, 0.025], [0.025, 0.06], [0.001, 0.08]], new THREE.MeshStandardMaterial({ color: col, roughness: 0.6, side: THREE.DoubleSide }), x, 0.1 + hh - 0.01, z, 10); g.add(b); }
    else { for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, p = ball(0.012, new THREE.MeshStandardMaterial({ color: '#f7f7f2' }), x + Math.cos(a) * 0.028, 0.1 + hh, z + Math.sin(a) * 0.028, 1.4, 0.4, 0.8); g.add(p); } g.add(ball(0.016, new THREE.MeshStandardMaterial({ color: '#e8b923' }), x, 0.1 + hh + 0.004, z)); }
  }
}

// ---------- PISCINE ----------
export function waterMat(c) { return new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.04, metalness: 0.0, clearcoat: 1, transmission: 0, emissive: c, emissiveIntensity: 0.18, transparent: true, opacity: 0.88 }); }
function piscina_dreapta({ g, w, d, h, c, c2, on }) {
  const cp = M.stone(c2 || '#d9d3c7'), b = 0.3;
  g.add(sbox(w, 0.04, d, 0.005, M.matte('#0e5f7e'), 0, 0, 0, { seg: 1 }));
  for (const [x, z, ww, dd] of [[0, d / 2 - b / 2, w, b], [0, -d / 2 + b / 2, w, b], [-w / 2 + b / 2, 0, b, d - 2 * b], [w / 2 - b / 2, 0, b, d - 2 * b]]) g.add(sbox(ww, h, dd, 0.008, cp, x, 0, z, { seg: 1 }));
  const wt = new THREE.Mesh(new THREE.BoxGeometry(w - 2 * b, 0.02, d - 2 * b), waterMat(c)); wt.position.y = h * 0.7; g.add(wt);
  if (on) { const l = new THREE.PointLight('#5fd0ff', 4, 6, 2); l.position.y = 0.1; g.add(l); }
}
function piscina_rotunda({ g, w, h, c, c2, on }) {
  const r = w / 2, cp = M.stone(c2 || '#d9d3c7');
  g.add(lathe([[r - 0.28, 0], [r, 0], [r, h], [r - 0.28, h]], cp, 0, 0, 0, 56)); g.add(cylinder(r - 0.28, r - 0.28, 0.04, M.matte('#0e5f7e'), 0, 0, 0, 56));
  const wt = new THREE.Mesh(new THREE.CylinderGeometry(r - 0.28, r - 0.28, 0.02, 56), waterMat(c)); wt.position.y = h * 0.7; g.add(wt);
  if (on) { const l = new THREE.PointLight('#5fd0ff', 4, 6, 2); l.position.y = 0.1; g.add(l); }
}
function piscina_l({ g, w, d, h, c, c2, on }) {
  const cp = M.stone(c2 || '#d9d3c7'), b = 0.28, a = w * 0.5, e = d * 0.5;
  const parts = [[-w / 2 + a / 2, 0, a, d], [w / 2 - (w - a) / 2, -d / 2 + e / 2, w - a, e]];
  for (const [x, z, ww, dd] of parts) { g.add(sbox(ww, 0.04, dd, 0.005, M.matte('#0e5f7e'), x, 0, z, { seg: 1 })); const wt = new THREE.Mesh(new THREE.BoxGeometry(ww - 0.04, 0.02, dd - 0.04), waterMat(c)); wt.position.set(x, h * 0.7, z); g.add(wt); }
  g.add(sbox(w + 2 * b, h * 0.6, b, 0.008, cp, 0, 0, d / 2 + b / 2, { seg: 1 })); g.add(sbox(w + 2 * b, h * 0.6, b, 0.008, cp, 0, 0, -d / 2 - b / 2, { seg: 1 }));
  if (on) { const l = new THREE.PointLight('#5fd0ff', 4, 6, 2); l.position.y = 0.1; g.add(l); }
}

const T = (fn, extra = {}) => (ctx) => fn({ ...ctx, ...extra });
export const FURN3 = {
  stalp_modern, stalp_clasic, stalp_glob, stalp_ciuperca, stalp_led, bolard_cub,
  veioza_ceramica, veioza_sfera, veioza_birou, lampa_arc, lampa_trepied, lampa_torchiera,
  plafoniera_rotunda, plafoniera_patrata, ventilator_tavan,
  copac_salcie, copac_palmier, copac_maslin, copac_cires, copac_artar,
  flori_trandafiri: T(strat_flori, { kind: 'trandafiri' }), flori_lalele: T(strat_flori, { kind: 'lalele' }), flori_margarete: T(strat_flori, { kind: 'margarete' }),
  piscina_dreapta, piscina_rotunda, piscina_l,
};
void darken; void ball;
