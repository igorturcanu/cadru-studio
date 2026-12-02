// Garduri noi și 10 alei iluminate gata făcute (schimbabile între ele din „Schimbă modelul”).
// Convenție: origine în centrul bazei, obiectul privește spre +z; w = lungimea pe x, d = lățimea.
import * as THREE from 'three';
import { M, sbox, cylinder, ball, lathe, darken } from './realism.js';
import { rnd, glowM, light } from './furniture3.js';

// ---------- GARDURI NOI ----------
function gard_forjat({ g, w, d, h, c }) {
  const m = M.blackMetal({ color: c || '#1c1d20' }), br = M.stone('#9b6a52'), n = Math.max(2, Math.round(w / 0.13));
  for (const sx of [-1, 1]) g.add(sbox(0.3, h + 0.1, 0.3, 0.01, br, sx * (w / 2 - 0.15), 0, 0, { seg: 1 }));
  for (const sx of [-1, 1]) g.add(sbox(0.36, 0.06, 0.36, 0.006, M.stone('#cfc9bd'), sx * (w / 2 - 0.15), h + 0.1, 0, { seg: 1 }));
  for (const y of [0.18, h - 0.2]) g.add(sbox(w - 0.5, 0.03, 0.03, 0.004, m, 0, y, 0, { seg: 1 }));
  for (let i = 0; i <= n; i++) {
    const x = -w / 2 + 0.3 + i * (w - 0.6) / n;
    g.add(cylinder(0.011, 0.011, h - 0.08, m, x, 0.04, 0, 8));
    const t = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.07, 6), m); t.position.set(x, h - 0.01, 0); g.add(t);
  }
  void d;
}
function gard_corten({ g, w, d, h, c }) {
  const m = M.metal(c || '#8a4b2a', { roughness: 0.75, metalness: 0.5 }), post = M.blackMetal();
  const n = Math.max(2, Math.round(w / 0.16));
  g.add(sbox(w, 0.12, 0.06, 0.004, m, 0, 0, 0, { seg: 1 }));
  for (let i = 0; i < n; i++) { const x = -w / 2 + (i + 0.5) * w / n, hh = (h - 0.12) * (0.7 + 0.3 * ((i * 7) % 5) / 4); g.add(sbox(w / n - 0.03, hh, 0.025, 0.002, m, x, 0.12, 0, { seg: 1 })); }
  for (const sx of [-1, 1]) g.add(sbox(0.06, h, 0.08, 0.004, post, sx * (w / 2), 0, 0, { seg: 1 }));
  void d;
}
function gard_beton({ g, w, d, h, c }) {
  const m = M.stone(c || '#b9b6af'), post = M.stone(darken(c || '#b9b6af', 0.08));
  g.add(sbox(w, 0.25, 0.1, 0.01, post, 0, 0, 0, { seg: 1 }));
  const n = Math.max(1, Math.round(w / 1.0));
  for (let i = 0; i < n; i++) g.add(sbox(w / n - 0.04, h - 0.25, 0.07, 0.006, m, -w / 2 + (i + 0.5) * w / n, 0.25, 0, { seg: 1 }));
  for (let i = 0; i <= n; i++) g.add(sbox(0.12, h, 0.14, 0.01, post, -w / 2 + i * w / n, 0, 0, { seg: 1 }));
  void d;
}

// ---------- ALEI ILUMINATE ----------
const slab = (g, mat, w, d, x, z, h = 0.05) => g.add(sbox(w, h, d, 0.006, mat, x, 0, z, { seg: 1 }));
const ledLine = (g, on, w, x, z, rot = false) => { const m = sbox(rot ? 0.025 : w, 0.02, rot ? w : 0.025, 0.002, glowM(on, 3), x, 0.03, z, { seg: 1 }); g.add(m); };
const spotDisc = (g, on, x, z) => { g.add(cylinder(0.04, 0.04, 0.012, M.blackMetal(), x, 0.04, z, 16)); g.add(cylinder(0.028, 0.028, 0.006, glowM(on, 3.5), x, 0.05, z, 16)); };

function alee_dale_led({ g, w, d, c, on }) {
  const m = M.stone(c || '#bdb8ae'), n = Math.round(w / 0.62);
  for (let i = 0; i < n; i++) slab(g, m, w / n - 0.03, d - 0.16, -w / 2 + (i + 0.5) * w / n, 0);
  for (const sz of [-1, 1]) { g.add(sbox(w, 0.05, 0.05, 0.004, M.blackMetal(), 0, 0, sz * (d / 2 - 0.04), { seg: 1 })); ledLine(g, on, w, 0, sz * (d / 2 - 0.04)); }
  light(g, on, 0.2, 2.5, 4);
}
function alee_pavele_bolarzi({ g, w, d, c, on }) {
  const m = M.stone(c || '#a3634a'), r = rnd(5);
  for (let i = 0; i < Math.round(w / 0.22); i++) for (let j = 0; j < Math.round(d / 0.11); j++) slab(g, M.stone(darken(c || '#a3634a', r() * 0.12)), 0.2, 0.1, -w / 2 + 0.11 + i * 0.22, -d / 2 + 0.06 + j * 0.11, 0.045);
  void m;
  for (const [x, z] of [[-w / 2 + 0.3, -d / 2 + 0.05], [w / 2 - 0.3, d / 2 - 0.05]]) {
    g.add(cylinder(0.05, 0.05, 0.6, M.blackMetal(), x, 0.04, z, 14)); g.add(cylinder(0.044, 0.044, 0.1, glowM(on, 3), x, 0.6, z, 14)); light(g, on, 0.62, 5, 5);
  }
}
function alee_pasi_spoturi({ g, w, d, c, on }) {
  const m = M.stone(c || '#d4d0c7'), n = 5;
  for (let i = 0; i < n; i++) { const x = -w / 2 + (i + 0.5) * w / n; slab(g, m, 0.5, 0.5, x, (i % 2 ? 0.06 : -0.06)); if (i < n - 1) spotDisc(g, on, x + w / n / 2, (i % 2 ? -0.28 : 0.28)); }
  light(g, on, 0.2, 2, 3.5);
}
function alee_pietris_ciuperca({ g, w, d, c, on }) {
  g.add(sbox(w, 0.04, d - 0.1, 0.01, M.stone(c || '#d8d2c4'), 0, 0, 0, { seg: 1 }));
  for (const sz of [-1, 1]) g.add(sbox(w, 0.08, 0.05, 0.006, M.blackMetal(), 0, 0, sz * (d / 2 - 0.03), { seg: 1 }));
  for (const [x, z] of [[-w / 4, -d / 2 + 0.12], [w / 4, d / 2 - 0.12]]) {
    g.add(cylinder(0.025, 0.03, 0.42, M.blackMetal(), x, 0.04, z, 12));
    g.add(lathe([[0.001, 0.07], [0.09, 0.055], [0.14, 0.0]], new THREE.MeshPhysicalMaterial({ color: '#2b2d31', roughness: 0.45, metalness: 0.6, side: THREE.DoubleSide }), x, 0.46, z, 24));
    g.add(cylinder(0.1, 0.1, 0.008, glowM(on, 3), x, 0.455, z, 20)); light(g, on, 0.4, 4, 4.5);
  }
}
function alee_deck_led({ g, w, d, c, on }) {
  const wood = M.wood(c || '#9b6a42', 'stejar'), n = Math.round(d / 0.14);
  for (let j = 0; j < n; j++) g.add(sbox(w, 0.05, 0.13, 0.004, wood, 0, 0.06, -d / 2 + (j + 0.5) * d / n, { seg: 1 }));
  g.add(sbox(w, 0.06, d - 0.1, 0.004, M.blackMetal(), 0, 0, 0, { seg: 1 }));
  for (const sz of [-1, 1]) ledLine(g, on, w - 0.05, 0, sz * (d / 2 - 0.005));
  light(g, on, 0.12, 2.5, 4);
}
function alee_beton_linie({ g, w, d, c, on }) {
  const m = M.stone(c || '#a9a69f'); g.add(sbox(w / 2 - 0.01, 0.05, d, 0.008, m, -w / 4, 0, 0, { seg: 1 })); g.add(sbox(w / 2 - 0.01, 0.05, d, 0.008, m, w / 4, 0, 0, { seg: 1 }));
  g.add(sbox(0.02, 0.03, d, 0.002, glowM(on, 3.5), 0, 0.02, 0, { seg: 1 })); ledLine(g, on, d, 0, 0, false);
  for (const sx of [-1, 1]) g.add(sbox(0.014, 0.014, d, 0.002, glowM(on, 3.2), sx * (w / 2 - 0.01), 0.05, 0, { seg: 1 }));
  light(g, on, 0.15, 2.5, 4);
}
function alee_piatra_felinar({ g, w, d, c, on }) {
  const r = rnd(17), base = c || '#8b8780';
  for (let i = 0; i < 9; i++) { const x = -w / 2 + 0.2 + (i % 5) * (w - 0.4) / 4 + (i > 4 ? (w - 0.4) / 8 : 0), z = (i > 4 ? 0.22 : -0.2) + (r() - 0.5) * 0.1; g.add(sbox(0.46 + r() * 0.1, 0.05, 0.4 + r() * 0.08, 0.02, M.stone(darken(base, r() * 0.12)), x, 0, z, { seg: 1 })); }
  for (const sx of [-1, 1]) {
    const x = sx * (w / 2 - 0.15), z = d / 2 - 0.05, m = M.blackMetal();
    g.add(cylinder(0.025, 0.03, 0.75, m, x, 0, z, 10)); g.add(cylinder(0.07, 0.05, 0.16, new THREE.MeshPhysicalMaterial({ color: '#fff4d8', emissive: on ? '#ffd38a' : '#000', emissiveIntensity: on ? 2 : 0, transparent: true, opacity: 0.9 }), x, 0.75, z, 6));
    g.add(cylinder(0.08, 0.08, 0.02, m, x, 0.91, z, 6)); light(g, on, 0.8, 4, 5);
  }
}
function alee_zen_tooro({ g, w, d, c, on }) {
  const m = M.stone(c || '#85817a'), r = rnd(29);
  for (let i = 0; i < 6; i++) { const x = -w / 2 + 0.25 + i * (w - 0.5) / 5; g.add(cylinder(0.2 + r() * 0.04, 0.22 + r() * 0.04, 0.05, M.stone(darken(c || '#85817a', r() * 0.1)), x, 0, (i % 2 ? 0.08 : -0.08), 14)); }
  const x = w / 2 - 0.25, z = d / 2 - 0.1, st = M.stone('#9a968e');
  g.add(cylinder(0.09, 0.1, 0.12, st, x, 0, z, 8)); g.add(cylinder(0.04, 0.04, 0.22, st, x, 0.12, z, 8)); g.add(cylinder(0.09, 0.09, 0.07, st, x, 0.34, z, 8));
  g.add(cylinder(0.055, 0.055, 0.09, glowM(on, 3), x, 0.41, z, 8)); const roof = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.1, 8), st); roof.position.set(x, 0.55, z); g.add(roof);
  light(g, on, 0.45, 3, 4); void m;
}
function alee_spoturi_sol({ g, w, d, c, on }) {
  const m = M.stone(c || '#c9c4ba'); g.add(sbox(w, 0.045, d - 0.2, 0.008, m, 0, 0, 0, { seg: 1 }));
  for (let j = 0; j < 4; j++) g.add(sbox(w, 0.003, 0.012, 0.001, M.blackMetal(), 0, 0.045, -d / 2 + 0.2 + j * (d - 0.4) / 3, { seg: 1 }));
  for (const sz of [-1, 1]) for (let i = 0; i < 6; i++) spotDisc(g, on, -w / 2 + 0.25 + i * (w - 0.5) / 5, sz * (d / 2 - 0.06));
  light(g, on, 0.2, 2.5, 4);
}
function alee_solar_globuri({ g, w, d, c, on }) {
  g.add(sbox(w, 0.04, d - 0.1, 0.01, M.stone(c || '#cfc8b8'), 0, 0, 0, { seg: 1 }));
  for (const sz of [-1, 1]) g.add(sbox(w, 0.1, 0.04, 0.006, M.stone('#8f8b84'), 0, 0, sz * (d / 2 - 0.03), { seg: 1 }));
  for (let i = 0; i < 3; i++) { const x = -w / 2 + 0.4 + i * (w - 0.8) / 2, z = (i % 2 ? 1 : -1) * (d / 2 - 0.1);
    g.add(cylinder(0.012, 0.012, 0.3, M.blackMetal(), x, 0.04, z, 8)); g.add(ball(0.09, new THREE.MeshPhysicalMaterial({ color: '#f6f1e6', roughness: 0.3, emissive: on ? '#ffe2b0' : '#000', emissiveIntensity: on ? 1.8 : 0 }), x, 0.42, z)); light(g, on, 0.42, 3, 4); }
}

export const FURN_ALEI = {
  gard_forjat, gard_corten, gard_beton,
  alee_dale_led, alee_pavele_bolarzi, alee_pasi_spoturi, alee_pietris_ciuperca, alee_deck_led,
  alee_beton_linie, alee_piatra_felinar, alee_zen_tooro, alee_spoturi_sol, alee_solar_globuri,
};

// intrări de catalog (importate în catalog.js)
export const ALEI_CATALOG = [
  { type: 'gard_forjat', name: 'Gard din fier forjat cu stâlpi din cărămidă', cat: 'Porți și garduri', icon: '⛓️', w: 3.0, d: 0.3, h: 1.6, color: '#1c1d20' },
  { type: 'gard_corten', name: 'Gard din oțel corten (lamele)', cat: 'Porți și garduri', icon: '🟫', w: 3.0, d: 0.08, h: 1.6, color: '#8a4b2a' },
  { type: 'gard_beton', name: 'Gard din panouri de beton', cat: 'Porți și garduri', icon: '⬜', w: 3.0, d: 0.14, h: 1.8, color: '#b9b6af' },
  { type: 'alee_dale_led', name: 'Alee din dale cu LED pe margini', cat: 'Alei iluminate', icon: '💡', w: 3.0, d: 1.1, h: 0.2, color: '#bdb8ae', garden: true },
  { type: 'alee_pavele_bolarzi', name: 'Alee din pavele cu bolarzi', cat: 'Alei iluminate', icon: '🕯️', w: 3.0, d: 1.1, h: 0.65, color: '#a3634a', garden: true },
  { type: 'alee_pasi_spoturi', name: 'Pași de dale cu spoturi în sol', cat: 'Alei iluminate', icon: '🔆', w: 3.0, d: 0.9, h: 0.1, color: '#d4d0c7', garden: true },
  { type: 'alee_pietris_ciuperca', name: 'Alee de pietriș cu lămpi ciupercă', cat: 'Alei iluminate', icon: '🍄', w: 3.0, d: 1.1, h: 0.5, color: '#d8d2c4', garden: true },
  { type: 'alee_deck_led', name: 'Alee din lemn (deck) cu LED sub margine', cat: 'Alei iluminate', icon: '🪵', w: 3.0, d: 1.0, h: 0.12, color: '#9b6a42', garden: true },
  { type: 'alee_beton_linie', name: 'Alee din beton cu linie LED în mijloc', cat: 'Alei iluminate', icon: '➖', w: 3.0, d: 1.0, h: 0.1, color: '#a9a69f', garden: true },
  { type: 'alee_piatra_felinar', name: 'Alee din piatră naturală cu felinare', cat: 'Alei iluminate', icon: '🏮', w: 3.0, d: 1.1, h: 0.95, color: '#8b8780', garden: true },
  { type: 'alee_zen_tooro', name: 'Alee zen cu lanternă de piatră', cat: 'Alei iluminate', icon: '⛩️', w: 3.0, d: 0.9, h: 0.6, color: '#85817a', garden: true },
  { type: 'alee_spoturi_sol', name: 'Alee cu spoturi încastrate pe margini', cat: 'Alei iluminate', icon: '✨', w: 3.0, d: 1.1, h: 0.1, color: '#c9c4ba', garden: true },
  { type: 'alee_solar_globuri', name: 'Alee cu globuri luminoase (solare)', cat: 'Alei iluminate', icon: '⚪', w: 3.0, d: 1.1, h: 0.5, color: '#cfc8b8', garden: true },
];
export const ALEI_FAMILIES = [
  ['Alei iluminate', ['alee_dale_led', 'alee_pavele_bolarzi', 'alee_pasi_spoturi', 'alee_pietris_ciuperca', 'alee_deck_led', 'alee_beton_linie', 'alee_piatra_felinar', 'alee_zen_tooro', 'alee_spoturi_sol', 'alee_solar_globuri']],
];
