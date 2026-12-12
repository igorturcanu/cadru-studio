// Familii noi după categoriile Altex (Smart Home, Electrice, Iluminat, Solare, Bricolaj, Sanitare, Mobilă,
// Decorațiuni, Mobilier grădină, Grădinărit): fiecare familie are cel puțin 5 modele (variante „v” din catalog).
// Convenție: origine în centrul bazei, obiectul privește spre +z; obiectele de perete au spatele la -d/2.
import * as THREE from 'three';
import { M, sbox, cylinder, ball, lathe, tube } from './realism.js';

const V = (def) => (def && def.v) || 0;
const W = (c, k = 'stejar') => M.wood(c || '#b8895a', k);
const cyl = (r, h, mat, x, y, z, rx = 0, rz = 0, seg = 24) => { const m = cylinder(r, r, h, mat, 0, 0, 0, seg); m.geometry.translate(0, h / 2, 0); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); return m; };
const glow = (color) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.4 });
const leds = (g, x, y, z, color = '#3ddc84') => g.add(ball(0.006, glow(color), x, y, z));
const fz = (d) => -d / 2; // spatele obiectelor de perete

// ---------- SMART HOME ----------
function camera({ g, w, d, h, c, def }) {
  const v = V(def), body = M.lacquer(c || '#f2f2f0', { roughness: 0.3 }), lens = M.glass('#0b0d10', { opacity: 0.95 });
  g.add(sbox(w * 0.6, h * 0.25, 0.02, 0.005, body, 0, h * 0.55, fz(d) + 0.01, { seg: 1 })); // placă de perete
  if (v === 0) { const dome = ball(w / 2, M.glass('#1a1d22', { opacity: 0.7 }), 0, h * 0.6, 0, 1, 0.7, 1); g.add(dome); }
  else if (v === 1 || v === 4) {
    g.add(tube([[0, h * 0.62, fz(d) + 0.02], [0, h * 0.62, fz(d) + 0.06]], 0.012, body));
    const b = cyl(0.045, d * 0.75, body, 0, h * 0.62, fz(d) + 0.05, Math.PI / 2); g.add(b);
    g.add(cyl(0.03, 0.01, lens, 0, h * 0.62, fz(d) + 0.05 + d * 0.75, Math.PI / 2));
    if (v === 4) { const p = sbox(0.22, 0.012, 0.16, 0.004, M.matte('#16243a', { roughness: 0.2 }), 0, h * 0.95, 0, { seg: 1 }); p.rotation.x = -0.4; g.add(p); }
  } else if (v === 2) { g.add(cyl(0.02, 0.12, body, 0, h * 0.4, 0)); g.add(ball(0.08, body, 0, h * 0.4, 0.02)); g.add(ball(0.05, M.glass('#1a1d22', { opacity: 0.8 }), 0, h * 0.35, 0.06)); }
  else { g.add(sbox(0.07, 0.09, 0.05, 0.02, body, 0, 0, 0, { seg: 2 })); g.add(cyl(0.02, 0.008, lens, 0, 0.055, 0.025, Math.PI / 2)); }
  leds(g, w * 0.15, h * 0.5, d / 2 - 0.01, '#ff4040');
}
function senzor({ g, w, h, d, c, def }) {
  const v = V(def), m = M.lacquer(c || '#f7f7f5', { roughness: 0.35 });
  if (v <= 1) { g.add(cyl(w / 2, h, m, 0, 0, 0)); for (let i = 0; i < 8; i++) g.add(sbox(w * 0.6, 0.004, 0.006, 0.001, M.matte('#d6d6d2'), 0, h, -w * 0.25 + i * w * 0.07, { seg: 1 })); leds(g, w * 0.3, h + 0.002, 0, v ? '#ffb020' : '#ff4040'); }
  else if (v === 2) { g.add(sbox(w, h, d, 0.01, m, 0, 0, 0, { seg: 2 })); g.add(ball(w * 0.3, M.glass('#f0f0ee', { opacity: 0.9 }), 0, h * 0.5, d / 2, 1, 1, 0.6)); }
  else if (v === 3) { g.add(sbox(w * 0.6, h, d, 0.004, m, -w * 0.25, 0, 0, { seg: 1 })); g.add(sbox(w * 0.25, h * 0.6, d, 0.004, m, w * 0.35, h * 0.2, 0, { seg: 1 })); }
  else { g.add(cyl(w / 2, h, m, 0, 0, 0)); for (const a of [0, 2.1, 4.2]) g.add(cyl(0.004, 0.006, M.chrome(), Math.cos(a) * w * 0.3, -0.004, Math.sin(a) * w * 0.3)); leds(g, 0, h + 0.002, 0, '#3fa9f5'); }
}
function interfon({ g, w, h, d, c, def }) {
  const v = V(def), m = (v === 1 || v === 4) ? M.matte(c || '#1f2124', { roughness: 0.35 }) : M.brushed(c || '#c4c7cb');
  g.add(sbox(w, h, d, 0.008, m, 0, 0, 0, { seg: 2 }));
  if (v === 0) { g.add(sbox(w * 0.8, h * 0.45, 0.004, 0.003, M.screen(true), 0, h * 0.45, d / 2, { seg: 1 })); for (let i = 0; i < 3; i++) g.add(cyl(0.008, 0.004, M.chrome(), -w * 0.25 + i * w * 0.25, h * 0.2, d / 2, Math.PI / 2)); }
  else if (v === 1) { g.add(cyl(0.012, 0.004, M.glass('#000', { opacity: 1 }), 0, h * 0.78, d / 2, Math.PI / 2)); g.add(cyl(w * 0.28, 0.006, M.chrome(), 0, h * 0.28, d / 2, Math.PI / 2)); leds(g, 0, h * 0.28, d / 2 + 0.007, '#3fa9f5'); }
  else if (v === 2) { g.add(cyl(w * 0.3, 0.012, M.brass(), 0, h * 0.5, d / 2, Math.PI / 2)); }
  else if (v === 3) { for (let i = 0; i < 12; i++) g.add(ball(0.003, M.matte('#333'), -w * 0.2 + (i % 4) * w * 0.13, h * 0.75 - Math.floor(i / 4) * 0.012, d / 2)); g.add(sbox(w * 0.6, h * 0.12, 0.004, 0.002, M.chrome(), 0, h * 0.25, d / 2, { seg: 1 })); }
  else { g.add(sbox(w * 0.85, h * 0.25, 0.004, 0.002, M.screen(true), 0, h * 0.68, d / 2, { seg: 1 })); for (let i = 0; i < 12; i++) g.add(sbox(w * 0.2, h * 0.07, 0.006, 0.003, M.matte('#d9d9d6'), -w * 0.27 + (i % 3) * w * 0.27, h * 0.06 + Math.floor(i / 3) * h * 0.12, d / 2, { seg: 1 })); }
}
function control_smart({ g, w, h, d, c, def }) {
  const v = V(def), m = M.lacquer(c || '#f4f4f2', { roughness: 0.3 });
  if (v === 0) { g.add(sbox(w, h, d, 0.01, M.lacquer(c || '#c62828'), 0, 0, 0, { seg: 2 })); for (let i = 0; i < 6; i++) g.add(sbox(w * 0.7, 0.004, 0.004, 0.001, M.matte('#7a1c1c'), 0, h * (0.2 + i * 0.1), d / 2, { seg: 1 })); leds(g, 0, h * 0.85, d / 2, '#ffd23f'); }
  else if (v === 1) { g.add(cyl(w / 2, d, m, 0, h / 2, 0, Math.PI / 2)); g.add(cyl(w * 0.3, 0.004, M.matte('#999'), 0, h / 2, d, Math.PI / 2)); }
  else if (v === 2) { g.add(sbox(w, h, d, 0.01, m, 0, 0, 0, { seg: 2 })); g.add(sbox(w * 0.8, h * 0.35, 0.004, 0.002, M.screen(true), 0, h * 0.55, d / 2, { seg: 1 })); }
  else if (v === 3) { g.add(cyl(w / 2, h, m, 0, 0, 0, 0, 0, 32)); g.add(new THREE.Mesh(new THREE.TorusGeometry(w * 0.42, 0.004, 6, 32), glow('#3fa9f5'))); g.children[g.children.length - 1].rotation.x = Math.PI / 2; g.children[g.children.length - 1].position.y = h; }
  else { g.add(cyl(w / 2, d, M.matte('#202225'), 0, h / 2, 0, Math.PI / 2)); g.add(new THREE.Mesh(new THREE.TorusGeometry(w * 0.42, 0.006, 6, 40), glow('#ff8a3d'))); const t = g.children[g.children.length - 1]; t.position.set(0, h / 2, d + 0.002); }
}

// ---------- ELECTRICE ----------
function electric({ g, w, h, d, c, def }) {
  const v = V(def);
  if (v === 0) { g.add(sbox(w, h, d, 0.01, M.lacquer(c || '#f2f2f0'), 0, 0, 0, { seg: 2 })); g.add(sbox(w * 0.9, h * 0.8, 0.004, 0.004, M.glass('#9fb4c4', { opacity: 0.35 }), 0, h * 0.1, d / 2, { seg: 1 })); for (let r = 0; r < 3; r++) for (let i = 0; i < 10; i++) g.add(sbox(w * 0.07, h * 0.12, 0.02, 0.003, M.matte(i % 4 ? '#e8e8e4' : '#2f6fb3'), -w * 0.4 + i * w * 0.088, h * (0.15 + r * 0.25), d / 2 - 0.03, { seg: 1 })); }
  else if (v === 1) { g.add(sbox(w, h, d, 0.03, M.matte(c || '#2b2e33', { roughness: 0.4 }), 0, 0, 0, { seg: 3 })); g.add(sbox(w * 0.5, h * 0.25, 0.004, 0.003, M.screen(true), -w * 0.15, h * 0.55, d / 2, { seg: 1 })); for (let i = 0; i < 3; i++) g.add(sbox(0.03, 0.03, 0.004, 0.003, M.matte('#111'), w * 0.25, h * (0.25 + i * 0.2), d / 2, { seg: 1 })); g.add(tube([[-w * 0.4, h, 0], [-w * 0.4, h + 0.06, 0], [w * 0.4, h + 0.06, 0], [w * 0.4, h, 0]], 0.012, M.matte('#111'))); }
  else if (v === 2) { g.add(sbox(w, h, d, 0.015, M.lacquer(c || '#f4f4f2'), 0, 0, 0, { seg: 2 })); for (let i = 0; i < 5; i++) g.add(cyl(0.017, 0.004, M.matte('#e0e0dc'), -w * 0.38 + i * w * 0.19, h, 0)); leds(g, w * 0.46, h, 0, '#ff4040'); g.add(tube([[-w / 2, h / 2, 0], [-w / 2 - 0.2, 0.01, 0.1], [-w / 2 - 0.5, 0.01, 0.2]], 0.004, M.matte('#eee'))); }
  else if (v === 3) { g.add(sbox(w, h, d, 0.01, M.matte(c || '#1f2124'), 0, 0, 0, { seg: 2 })); g.add(sbox(w * 0.4, h * 0.25, 0.004, 0.002, M.screen(true), 0, h * 0.6, d / 2, { seg: 1 })); for (const sx of [-1, 1]) g.add(sbox(0.05, 0.05, 0.004, 0.004, M.matte('#e0e0dc'), sx * w * 0.25, h * 0.2, d / 2, { seg: 1 })); }
  else { g.add(sbox(w, h, d, 0.02, M.lacquer(c || '#eef0f2', { roughness: 0.25 }), 0, 0, 0, { seg: 3 })); g.add(sbox(0.008, h * 0.5, 0.004, 0.002, glow('#3ddc84'), 0, h * 0.3, d / 2, { seg: 1 })); }
}

// ---------- ILUMINAT (lampadare, proiectoare, lămpi solare) ----------
function lampadar({ g, w, h, c, def, on }) {
  const v = V(def), metal = v === 1 ? W('#9c6b3c') : M.blackMetal(), lit = on !== false ? glow('#ffe2a8') : M.glass('#fff7e6', { opacity: 0.85 });
  if (v <= 2) {
    g.add(cyl(w * 0.35, 0.025, metal, 0, 0, 0)); g.add(cyl(0.012, h - 0.3, metal, 0, 0.02, 0));
    if (v === 0) g.add(ball(0.17, lit, 0, h - 0.17, 0));
    else if (v === 1) g.add(lathe([[0.1, 0], [0.19, -0.28], [0.19, -0.3], [0.1, -0.02]], M.fabric(c || '#efe7da', { side: THREE.DoubleSide }), 0, h, 0));
    else { g.add(cyl(0.02, 0.9, lit, 0, h - 1.0, 0)); }
  } else if (v === 3) { // proiector LED de exterior
    g.add(sbox(0.06, 0.12, 0.04, 0.01, M.blackMetal(), 0, h - 0.2, -0.05, { seg: 1 }));
    const b = sbox(w, w * 0.75, 0.05, 0.01, M.matte('#2a2c30'), 0, h - 0.25, 0.01, { seg: 1 }); b.rotation.x = -0.5; g.add(b);
    const f = sbox(w * 0.85, w * 0.6, 0.004, 0.004, lit, 0, h - 0.24, 0.04, { seg: 1 }); f.rotation.x = -0.5; g.add(f);
  } else { // lampă solară de alee
    g.add(cyl(0.01, h * 0.75, M.brushed('#9aa0a6'), 0, 0, 0)); g.add(cyl(w / 2, h * 0.18, lit, 0, h * 0.72, 0)); g.add(cyl(w / 2 + 0.01, 0.02, M.matte('#1b2a44', { roughness: 0.2 }), 0, h * 0.9, 0));
  }
}

// ---------- PANOURI SOLARE ----------
function solar({ g, w, h, d, c, def }) {
  const v = V(def), cell = M.matte('#14233b', { roughness: 0.15, metalness: 0.3 }), frame = M.brushed('#b9bdc2');
  if (v === 0) { // fotovoltaic pe sol
    for (let i = 0; i < 3; i++) { const p = sbox(w / 3 - 0.03, 0.04, d * 0.95, 0.005, cell, -w / 3 + i * w / 3, h * 0.55, 0, { seg: 1 }); p.rotation.x = -0.5; g.add(p); }
    for (const sx of [-1, 1]) { g.add(cyl(0.025, h * 0.3, frame, sx * w * 0.45, 0, d * 0.3)); g.add(cyl(0.025, h * 0.8, frame, sx * w * 0.45, 0, -d * 0.3)); }
  } else if (v === 1) { // termosolar cu boiler deasupra
    const p = sbox(w, 0.06, d * 0.8, 0.005, M.matte('#1d2026'), 0, h * 0.4, 0.1, { seg: 1 }); p.rotation.x = -0.6; g.add(p);
    for (let i = 0; i < 14; i++) { const t = cyl(0.025, d * 0.8, M.glass('#3a4a5a', { opacity: 0.8 }), -w / 2 + 0.05 + i * (w - 0.1) / 13, h * 0.42, 0.1, Math.PI / 2 - 0.6); g.add(t); }
    g.add(cyl(0.22, w, M.brushed('#d9dcdf'), -w / 2, h - 0.25, -d * 0.3, 0, Math.PI / 2));
    for (const sx of [-1, 1]) g.add(cyl(0.02, h, frame, sx * w * 0.45, 0, -d * 0.3));
  } else if (v === 2 || v === 3) { // invertor / baterie de perete
    g.add(sbox(w, h, d, 0.02, M.lacquer(v === 2 ? '#f2f2f0' : '#e8eaed'), 0, 0, 0, { seg: 3 }));
    if (v === 2) g.add(sbox(w * 0.3, h * 0.08, 0.004, 0.002, M.screen(true), 0, h * 0.7, d / 2, { seg: 1 }));
    for (let i = 0; i < 4; i++) leds(g, -w * 0.15 + i * w * 0.1, h * (v === 2 ? 0.55 : 0.5), d / 2 + 0.002, '#3ddc84');
  } else { // stație de încărcare mașină electrică
    g.add(sbox(0.08, h, 0.08, 0.01, M.matte('#2a2c30'), 0, 0, -d / 2 + 0.04, { seg: 1 }));
    g.add(sbox(w, h * 0.3, d * 0.6, 0.03, M.lacquer(c || '#f4f4f2'), 0, h * 0.62, 0, { seg: 3 }));
    g.add(sbox(0.012, h * 0.2, 0.004, 0.002, glow('#3ddc84'), 0, h * 0.67, d * 0.3 + 0.002, { seg: 1 }));
    g.add(tube([[w * 0.3, h * 0.65, d * 0.2], [w * 0.5, h * 0.35, d * 0.4], [w * 0.4, 0.15, d * 0.3], [w * 0.2, 0.35, d * 0.25]], 0.012, M.matte('#111')));
  }
}

// ---------- BRICOLAJ (atelier / garaj) ----------
function atelier({ g, w, h, d, c, def }) {
  const v = V(def), steel = M.lacquer(c || '#c0392b', { roughness: 0.35 }), wood = W('#c8a06a', 'fag');
  if (v === 0) { g.add(sbox(w, 0.05, d, 0.005, wood, 0, h - 0.05, 0, { seg: 1 })); for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(sbox(0.05, h - 0.05, 0.05, 0.005, M.blackMetal(), x * (w / 2 - 0.05), 0, z * (d / 2 - 0.05), { seg: 1 })); g.add(sbox(w - 0.1, 0.02, d - 0.1, 0.005, wood, 0, 0.15, 0, { seg: 1 })); g.add(sbox(0.12, 0.08, 0.12, 0.01, M.lacquer('#2f6fb3'), -w * 0.38, h, d * 0.3, { seg: 1 })); }
  else if (v === 1) { g.add(sbox(w, h, d, 0.005, M.matte('#8d9399'), 0, 0, 0, { seg: 1 })); for (let i = 0; i < 18; i++) { const x = -w * 0.42 + (i % 6) * w * 0.17, y = h * 0.2 + Math.floor(i / 6) * h * 0.28; g.add(sbox(0.025, 0.18, 0.02, 0.004, M.lacquer(['#c0392b', '#f1c40f', '#2f6fb3', '#1d1e21'][i % 4]), x, y, d / 2 + 0.01, { seg: 1 })); } }
  else if (v === 2) { g.add(cyl(d * 0.42, w * 0.8, steel, w * 0.4, d * 0.5, 0, 0, Math.PI / 2)); g.add(sbox(w * 0.35, h * 0.35, d * 0.5, 0.02, M.matte('#2a2c30'), 0, h * 0.55, 0, { seg: 1 })); for (const sx of [-1, 1]) g.add(cyl(0.06, 0.04, M.rubber(), sx * w * 0.35, 0, d * 0.45, Math.PI / 2)); }
  else if (v === 3) { g.add(sbox(w, h * 0.75, d, 0.03, M.lacquer(c || '#e67e22'), 0, h * 0.1, 0, { seg: 3 })); g.add(tube([[-w / 2, h * 0.85, -d / 2 + 0.03], [-w / 2, h, 0], [w / 2, h, 0], [w / 2, h * 0.85, -d / 2 + 0.03]], 0.018, M.blackMetal())); g.add(sbox(w * 0.4, h * 0.2, 0.004, 0.003, M.matte('#1d1e21'), 0, h * 0.4, d / 2, { seg: 1 })); for (const sx of [-1, 1]) g.add(cyl(0.08, 0.05, M.rubber(), sx * w * 0.4, 0, d * 0.5, Math.PI / 2)); }
  else { const al = M.brushed('#c9ccd0'); for (const sx of [-1, 1]) { const r = sbox(0.04, h, 0.02, 0.004, al, sx * w * 0.4, 0, 0, { seg: 1 }); g.add(r); } for (let i = 1; i < 7; i++) g.add(sbox(w * 0.8, 0.02, 0.08, 0.004, al, 0, i * h / 7, 0, { seg: 1 })); }
}

// ---------- SANITARE: dispensere, uscătoare de mâini, accesorii ----------
function dispenser({ g, w, h, d, c, def }) {
  const v = V(def), m = v % 2 ? M.brushed(c || '#c4c7cb') : M.lacquer(c || '#f4f4f2', { roughness: 0.3 });
  g.add(sbox(w, h, d, 0.015, m, 0, 0, 0, { seg: 2 }));
  if (v === 0 || v === 3 || v === 4) { g.add(sbox(w * 0.5, h * 0.12, d * 0.4, 0.01, M.matte('#2a2c30'), 0, -h * 0.02, d * 0.25, { seg: 1 })); g.add(sbox(w * 0.3, h * 0.3, 0.004, 0.003, M.glass(v === 4 ? '#7fd1ae' : '#9fc4e0', { opacity: 0.6 }), 0, h * 0.4, d / 2, { seg: 1 })); }
  else g.add(sbox(w * 0.7, 0.015, d * 0.3, 0.005, M.matte('#2a2c30'), 0, 0.02, d * 0.4, { seg: 1 }));
  if (v === 1) g.add(cyl(h * 0.32, w * 0.6, M.matte('#fafaf8'), -w * 0.3, h * 0.45, 0.01, 0, Math.PI / 2));
}
function uscator_maini({ g, w, h, d, c, def }) {
  const v = V(def), m = v === 4 || v === 1 ? M.brushed(c || '#c4c7cb') : M.lacquer(c || '#f4f4f2', { roughness: 0.25 });
  if (v === 0) { g.add(sbox(w, h, d, 0.04, m, 0, 0, 0, { seg: 3 })); g.add(sbox(w * 0.7, h * 0.35, d * 0.5, 0.01, M.matte('#2a2c30'), 0, h * 0.35, d * 0.25, { seg: 1 })); }
  else if (v === 2) { g.add(sbox(w, h, d, 0.05, m, 0, 0, 0, { seg: 4 })); g.add(cyl(0.025, 0.06, M.chrome(), 0, -0.04, d * 0.15)); }
  else { g.add(sbox(w, h, d, 0.03, m, 0, 0, 0, { seg: 3 })); g.add(sbox(w * 0.6, 0.012, 0.03, 0.004, M.matte('#2a2c30'), 0, 0.01, d * 0.35, { seg: 1 })); }
  leds(g, 0, h * 0.8, d / 2 + 0.002, '#3fa9f5');
}
function acc_baie({ g, w, h, d, c, def }) {
  const v = V(def), ch = c && c !== '#c4c7cb' ? M.lacquer(c, { roughness: 0.25, metalness: 0.6 }) : M.chrome();
  if (v === 0) { for (const sx of [-1, 1]) g.add(cyl(0.015, d, ch, sx * w / 2, h * 0.5, fz(d), Math.PI / 2)); g.add(cyl(0.012, w, ch, -w / 2, h * 0.5, d / 2, 0, Math.PI / 2)); g.add(sbox(w * 0.8, h * 0.9, 0.02, 0.01, M.fabric('#e9e4da'), 0, 0, d / 2 + 0.01, { seg: 2 })); }
  else if (v === 1) { g.add(cyl(0.02, d, ch, 0, h / 2, fz(d), Math.PI / 2)); g.add(cyl(0.055, w * 0.8, M.matte('#fbfbf9'), -w * 0.4, h / 2, d / 2, 0, Math.PI / 2)); }
  else if (v === 2) { for (let i = 0; i < 2; i++) { g.add(sbox(w, 0.01, d, 0.003, ch, 0, i * h * 0.6, 0, { seg: 1 })); g.add(tube([[-w / 2, i * h * 0.6, d / 2], [-w / 2, i * h * 0.6 + 0.05, d / 2], [w / 2, i * h * 0.6 + 0.05, d / 2], [w / 2, i * h * 0.6, d / 2]], 0.004, ch)); } }
  else if (v === 3) { for (const sx of [-1, 1]) g.add(cyl(0.015, h, ch, sx * w / 2, 0, 0)); for (let i = 0; i < 12; i++) g.add(cyl(0.01, w, ch, -w / 2, 0.05 + i * (h - 0.1) / 11, 0, 0, Math.PI / 2)); }
  else { g.add(cyl(w / 2, h * 0.75, M.lacquer(c || '#1d1e21', { roughness: 0.3 }), 0, 0, 0)); g.add(cyl(0.008, h * 0.4, ch, 0, h * 0.6, 0)); g.add(ball(0.025, ch, 0, h, 0)); }
}

// ---------- SEIFURI ȘI CUTII POȘTALE ----------
function seif({ g, w, h, d, c, def }) {
  const v = V(def), m = M.lacquer(c || '#2b2e33', { roughness: 0.4, metalness: 0.4 });
  g.add(sbox(w, h, d, 0.01, m, 0, 0, 0, { seg: 2 }));
  g.add(sbox(w * 0.9, h * 0.9, 0.006, 0.005, M.lacquer('#34383e', { metalness: 0.4 }), 0, h * 0.05, d / 2, { seg: 1 }));
  if (v === 4) for (let i = 0; i < 6; i++) g.add(cyl(0.005, 0.03, M.brass(), -w * 0.3 + (i % 3) * w * 0.3, h * (0.5 + Math.floor(i / 3) * 0.2), d / 2, Math.PI / 2));
  else if (v % 2) { g.add(sbox(w * 0.25, h * 0.18, 0.006, 0.004, M.screen(true), w * 0.2, h * 0.6, d / 2 + 0.004, { seg: 1 })); }
  else { g.add(cyl(Math.min(w, h) * 0.12, 0.02, M.chrome(), w * 0.15, h * 0.6, d / 2, Math.PI / 2)); }
  g.add(cyl(0.012, 0.06, M.chrome(), w * 0.25, h * 0.35, d / 2, Math.PI / 2));
}
function cutie_postala({ g, w, h, d, c, def }) {
  const v = V(def), mats = [M.matte(c || '#1f2124'), M.matte(c || '#2a2c30'), M.brushed('#c4c7cb'), W('#8a5a33'), M.matte(c || '#3a4a3f')], m = mats[v];
  if (v === 1) { g.add(cyl(0.035, 1.0, M.blackMetal(), 0, 0, 0)); g.add(sbox(w, h, d, 0.01, m, 0, 1.0, 0, { seg: 2 })); }
  else g.add(sbox(w, h, d, 0.01, m, 0, 0, 0, { seg: 2 }));
  const by = v === 1 ? 1.0 : 0;
  g.add(sbox(w * 0.7, 0.012, 0.004, 0.003, M.matte('#111'), 0, by + h * 0.78, d / 2, { seg: 1 }));
  if (v === 4) g.add(sbox(w * 0.85, h * 0.35, 0.006, 0.004, M.brushed('#9aa0a6'), 0, by + h * 0.12, d / 2, { seg: 1 }));
  g.add(cyl(0.008, 0.01, M.chrome(), w * 0.32, by + h * 0.4, d / 2, Math.PI / 2));
}

// ---------- MOBILĂ (hol, depozitare, console, machiaj, vinotecă, biblioteci, rafturi, comode) ----------
const legs4 = (g, w, d, h, mat, r = 0.015, ins = 0.04) => { for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(cyl(r, h, mat, x * (w / 2 - ins), 0, z * (d / 2 - ins))); };
function cuier({ g, w, h, d, c, def }) {
  const v = V(def), m = v === 3 ? M.blackMetal() : W(c);
  if (v === 0) { g.add(cyl(0.18, 0.02, m, 0, 0, 0)); g.add(cyl(0.02, h, m, 0, 0, 0)); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; g.add(tube([[0, h - 0.15, 0], [Math.cos(a) * 0.15, h - 0.05, Math.sin(a) * 0.15]], 0.01, m)); } }
  else if (v === 1) { g.add(sbox(w, 0.1, 0.02, 0.005, m, 0, h - 0.1, fz(d) + 0.01, { seg: 1 })); for (let i = 0; i < 5; i++) g.add(ball(0.02, M.brass(), -w * 0.4 + i * w * 0.2, h - 0.05, fz(d) + 0.04)); }
  else if (v === 2) { g.add(sbox(w, 0.05, d, 0.01, m, 0, 0.42, 0, { seg: 1 })); legs4(g, w, d, 0.42, m); g.add(sbox(w, 0.04, 0.02, 0.005, m, 0, h - 0.3, fz(d) + 0.01, { seg: 1 })); for (const sx of [-1, 1]) g.add(sbox(0.03, h, 0.03, 0.005, m, sx * (w / 2 - 0.015), 0, fz(d) + 0.015, { seg: 1 })); g.add(sbox(w - 0.05, 0.02, d * 0.8, 0.005, m, 0, h - 0.05, 0, { seg: 1 })); }
  else if (v === 3) { for (const sx of [-1, 1]) g.add(cyl(0.012, h, m, sx * w / 2, 0, 0)); g.add(cyl(0.01, w, m, -w / 2, h - 0.15, 0, 0, Math.PI / 2)); g.add(cyl(0.01, w, m, -w / 2, 0.15, 0, 0, Math.PI / 2)); for (let i = 0; i < 6; i++) g.add(sbox(0.002, 0.25, 0.08, 0.001, M.matte('#888'), -w * 0.35 + i * w * 0.14, h - 0.4, 0, { seg: 1 })); }
  else { const l = m; for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const t = cyl(0.015, h * 1.02, m, x * 0.12, 0, z * 0.12); t.rotation.set(-z * 0.12, 0, x * 0.12); g.add(t); } g.add(cyl(0.12, 0.015, l, 0, h * 0.4, 0)); }
}
function pantofar({ g, w, h, d, c, def }) {
  const v = V(def), m = v === 3 ? M.blackMetal() : v === 4 ? W(c || '#c49a6c', 'fag') : M.lacquer(c || '#f2f2f0', { roughness: 0.35 });
  if (v === 3) { for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(cyl(0.008, h, m, sx * (w / 2 - 0.01), 0, sz * (d / 2 - 0.01))); for (let i = 0; i < 3; i++) for (let k = 0; k < 2; k++) g.add(cyl(0.006, w, m, -w / 2, 0.08 + i * (h - 0.1) / 2.5, -d * 0.25 + k * d * 0.5, 0, Math.PI / 2)); return; }
  g.add(sbox(w, h, d, 0.01, m, 0, 0, 0, { seg: 2 }));
  const n = v === 1 ? 3 : 2;
  for (let i = 0; i < n; i++) g.add(sbox(w / n - 0.01, h * 0.9, 0.006, 0.004, v === 2 ? M.mirror() : m, -w / 2 + (i + 0.5) * w / n, h * 0.05, d / 2, { seg: 1 }));
  if (v === 0) g.add(sbox(w, 0.05, d, 0.01, M.fabric('#9aa3ad'), 0, h, 0, { seg: 2 }));
  if (v === 4) for (let i = 0; i < 6; i++) g.add(sbox(0.008, h * 0.85, 0.004, 0.002, M.matte('#8a6440'), -w * 0.4 + i * w * 0.16, h * 0.07, d / 2 + 0.004, { seg: 1 }));
}
function bancuta_hol({ g, w, h, d, c, def }) {
  const v = V(def), m = W(c), fab = M.fabric(['#9aa3ad', '#c9b38a', '#5b6b5a', '#d6cbbb', '#3b3f45'][v]);
  if (v === 0) { g.add(sbox(w, h * 0.12, d, 0.01, m, 0, h * 0.88, 0, { seg: 1 })); legs4(g, w, d, h * 0.88, m, 0.02); }
  else if (v === 1) { g.add(sbox(w, h * 0.85, d, 0.01, m, 0, 0, 0, { seg: 2 })); g.add(sbox(w, h * 0.15, d, 0.04, fab, 0, h * 0.85, 0, { seg: 3, puff: 0.01 })); }
  else if (v === 2) { g.add(sbox(w, h * 0.2, d, 0.06, fab, 0, h * 0.8, 0, { seg: 4, puff: 0.02 })); legs4(g, w, d, h * 0.8, M.brass(), 0.012); }
  else if (v === 3) { g.add(sbox(w, h * 0.12, d, 0.01, m, 0, h * 0.88, 0, { seg: 1 })); for (const sx of [-1, 1]) g.add(sbox(0.04, h * 0.88, d, 0.005, M.blackMetal(), sx * (w / 2 - 0.02), 0, 0, { seg: 1 })); g.add(sbox(w - 0.08, 0.02, d - 0.02, 0.005, m, 0, h * 0.25, 0, { seg: 1 })); }
  else { g.add(sbox(w, h, d, 0.05, fab, 0, 0, 0, { seg: 4, puff: 0.02 })); }
}
function consola({ g, w, h, d, c, def }) {
  const v = V(def), m = [W(c), M.marble('#f2efe9'), M.glass('#d8ecf2', { opacity: 0.4 }), W(c || '#3d2b1f', 'nuc'), M.lacquer(c || '#1d1e21')][v];
  g.add(sbox(w, 0.035, d, 0.008, m, 0, h - 0.035, 0, { seg: 1 }));
  if (v === 0) { legs4(g, w, d, h - 0.035, W(c), 0.018); g.add(sbox(w * 0.9, 0.1, d * 0.9, 0.005, W(c), 0, h - 0.14, 0, { seg: 1 })); }
  else if (v === 1) { for (const sx of [-1, 1]) g.add(sbox(0.03, h - 0.035, d * 0.8, 0.005, M.brass(), sx * (w / 2 - 0.05), 0, 0, { seg: 1 })); }
  else if (v === 2) { for (const sx of [-1, 1]) g.add(sbox(0.02, h - 0.035, d, 0.003, M.glass('#d8ecf2', { opacity: 0.4 }), sx * (w / 2 - 0.01), 0, 0, { seg: 1 })); }
  else if (v === 3) { g.add(sbox(w, h * 0.35, d, 0.008, m, 0, h * 0.6, 0, { seg: 1 })); legs4(g, w, d, h * 0.6, m, 0.02); }
  else { g.add(sbox(w, h * 0.3, d, 0.01, m, 0, h * 0.68, fz(d) + d / 2, { seg: 1 })); }
}
function masa_machiaj({ g, w, h, d, c, def }) {
  const v = V(def), m = v === 2 ? W(c || '#c49a6c') : M.lacquer(c || '#f4f2ee', { roughness: 0.3 });
  g.add(sbox(w, 0.04, d, 0.008, m, 0, 0.74, 0, { seg: 1 }));
  if (v === 3) { for (const sx of [-1, 1]) g.add(sbox(w * 0.3, 0.74, d, 0.008, m, sx * w * 0.35, 0, 0, { seg: 1 })); } else legs4(g, w, d, 0.74, v === 1 ? M.brass() : m, 0.015);
  g.add(sbox(w * 0.9, 0.12, d * 0.9, 0.006, m, 0, 0.62, 0, { seg: 1 }));
  const mir = v === 1 || v === 4 ? ball(0.3, M.mirror(), 0, 1.15, fz(d) + 0.02, 1, 1, 0.03) : sbox(w * 0.6, 0.7, 0.02, 0.01, M.mirror(), 0, 0.8, fz(d) + 0.02, { seg: 1 });
  g.add(mir);
  if (v === 0 || v === 4) for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; g.add(ball(0.018, glow('#fff1d2'), Math.cos(a) * 0.33, 1.15 + Math.sin(a) * 0.33, fz(d) + 0.04)); }
  g.add(sbox(0.42, 0.04, 0.38, 0.03, M.velvet('#d9b8b0'), w * 0.25, 0.42, d / 2 + 0.25, { seg: 3, puff: 0.01 }));
}
function vinoteca({ g, w, h, d, c, def }) {
  const v = V(def), m = v === 2 ? M.blackMetal() : W(c || '#7d5a3c', 'nuc'), bot = M.glass('#2b4a2a', { opacity: 0.9 });
  if (v === 0) { g.add(sbox(w, h, d, 0.02, M.matte('#1d1e21'), 0, 0, 0, { seg: 2 })); g.add(sbox(w * 0.9, h * 0.92, 0.006, 0.004, M.glass('#4b3a2a', { opacity: 0.35 }), 0, h * 0.04, d / 2, { seg: 1 })); for (let i = 0; i < 6; i++) g.add(sbox(w * 0.8, 0.01, d * 0.8, 0.002, W('#c8a06a'), 0, h * (0.12 + i * 0.14), 0, { seg: 1 })); g.add(sbox(w * 0.8, 0.01, 0.01, 0.002, glow('#a8d4ff'), 0, h * 0.95, d * 0.35, { seg: 1 })); return; }
  if (v === 3) { g.add(sbox(w, 0.02, d, 0.004, m, 0, h - 0.02, 0, { seg: 1 })); for (let i = 0; i < 4; i++) { const b = cyl(0.04, 0.3, bot, -w * 0.3 + i * w * 0.2, h - 0.15, d * 0.1, Math.PI / 2); g.add(b); } g.add(sbox(w * 0.9, 0.012, 0.012, 0.002, M.brass(), 0, h - 0.25, 0, { seg: 1 })); return; }
  for (const sx of [-1, 1]) g.add(sbox(0.025, h, d, 0.004, m, sx * (w / 2 - 0.0125), 0, 0, { seg: 1 }));
  for (const y of [0, h - 0.025]) g.add(sbox(w, 0.025, d, 0.004, m, 0, y, 0, { seg: 1 }));
  g.add(sbox(w, h, 0.01, 0.002, m, 0, 0, fz(d) + 0.005, { seg: 1 }));
  const n = v === 4 ? 4 : 5; for (let r = 0; r < n; r++) for (let k = 0; k < 4; k++) { const b = cyl(0.04, d * 0.9, bot, -w * 0.36 + k * w * 0.24, h * (0.12 + r * 0.8 / n), fz(d) + 0.02, Math.PI / 2); g.add(b); }
}
function biblioteca({ g, w, h, d, c, def }) {
  const v = V(def), m = v === 2 ? M.blackMetal() : v === 4 ? M.lacquer(c || '#f2f2f0') : W(c);
  const books = ['#7a2e2e', '#2f4f6f', '#d9c9a3', '#3c5a3c', '#1d1e21', '#b5651d'];
  if (v === 1) { // scară-etajeră
    for (const sx of [-1, 1]) { const s = sbox(0.04, h, 0.04, 0.005, m, sx * w * 0.45, 0, 0, { seg: 1 }); s.rotation.x = 0.15; g.add(s); }
    for (let i = 0; i < 5; i++) g.add(sbox(w * 0.9, 0.02, d * (1 - i * 0.15), 0.004, m, 0, 0.1 + i * h * 0.19, -i * 0.03, { seg: 1 }));
    return;
  }
  if (v === 3) { g.add(sbox(w, h, d, 0.01, M.lacquer('#ece8e1'), 0, 0, 0, { seg: 1 })); g.add(sbox(w * 0.9, h * 0.6, 0.006, 0.004, M.glass('#d8ecf2', { opacity: 0.3 }), 0, h * 0.38, d / 2, { seg: 1 })); g.add(sbox(w * 0.96, h * 0.33, 0.006, 0.004, M.lacquer('#ece8e1'), 0, 0.02, d / 2, { seg: 1 })); }
  for (const sx of [-1, 1]) g.add(sbox(0.025, h, d, 0.004, m, sx * (w / 2 - 0.0125), 0, 0, { seg: 1 }));
  const sh = v === 3 ? 3 : 5;
  for (let i = 0; i <= sh; i++) g.add(sbox(w, 0.025, d, 0.004, m, 0, (v === 3 ? h * 0.36 : 0) + i * (h - (v === 3 ? h * 0.36 : 0) - 0.025) / sh, 0, { seg: 1 }));
  for (let i = 0; i < sh; i++) for (let k = 0; k < 9; k++) { if ((k + i) % 4 === 3) continue; const bh = 0.2 + ((k * 7 + i) % 5) * 0.02; g.add(sbox(0.035, bh, d * 0.75, 0.003, M.matte(books[(k + i * 2) % 6]), -w * 0.42 + k * w * 0.1, (v === 3 ? h * 0.36 : 0) + 0.03 + i * (h - (v === 3 ? h * 0.36 : 0) - 0.025) / sh, 0, { seg: 1 })); }
}
function raft_perete({ g, w, h, d, c, def }) {
  const v = V(def), m = v === 3 ? M.blackMetal() : W(c);
  if (v === 0) g.add(sbox(w, 0.03, d, 0.004, m, 0, h / 2, 0, { seg: 1 }));
  else if (v === 1) { for (let i = 0; i < 3; i++) g.add(sbox(w * (1 - i * 0.2), 0.025, d, 0.004, m, (i - 1) * w * 0.12, i * h / 2.5, 0, { seg: 1 })); }
  else if (v === 2) { g.add(sbox(w, h, d, 0.004, m, 0, 0, 0, { seg: 1 })); g.add(sbox(w - 0.04, h - 0.04, d, 0.004, M.matte('#ffffff', { transparent: true, opacity: 0 }), 0, 0.02, 0.002, { seg: 1 })); for (const y of [0, h - 0.02]) g.add(sbox(w, 0.02, d, 0.003, m, 0, y, 0, { seg: 1 })); }
  else if (v === 3) { for (let i = 0; i < 3; i++) { g.add(sbox(w, 0.02, d, 0.003, W('#c8a06a'), 0, i * h / 2.5, 0, { seg: 1 })); for (const sx of [-1, 1]) g.add(sbox(0.012, 0.15, d, 0.002, m, sx * w * 0.4, i * h / 2.5 - 0.15, 0, { seg: 1 })); } }
  else { for (let i = 0; i < 5; i++) { const s = sbox(w / 3, 0.02, d, 0.003, m, ((i % 3) - 1) * w * 0.33, (i * 0.37 % 1) * h, 0, { seg: 1 }); g.add(s); g.add(sbox(0.02, h / 3, d, 0.003, m, ((i % 3) - 1) * w * 0.33 + w / 6, (i * 0.37 % 1) * h, 0, { seg: 1 })); } }
  for (let i = 0; i < 3; i++) g.add(lathe([[0, 0], [0.04, 0.02], [0.03, 0.12], [0.015, 0.14]], M.glazed(['#c9b38a', '#5b6b5a', '#efe7da'][i]), -w * 0.3 + i * w * 0.3, h / 2 + 0.03, 0));
}
function comoda({ g, w, h, d, c, def }) {
  const v = V(def), m = [M.lacquer(c || '#f2f2f0'), W(c), M.lacquer(c || '#3a4a5a'), W(c || '#3d2b1f', 'nuc'), M.lacquer(c || '#d9cbb5')][v];
  const leg = v === 1 || v === 4 ? 0.12 : 0.02;
  g.add(sbox(w, h - leg, d, 0.01, m, 0, leg, 0, { seg: 2 }));
  if (leg > 0.05) legs4(g, w, d, leg, v === 4 ? M.brass() : W(c), 0.015); else g.add(sbox(w - 0.04, leg, d - 0.04, 0.002, M.matte('#222'), 0, 0, 0, { seg: 1 }));
  const rows = v === 2 ? 5 : 3, cols = w > 1.0 && v !== 2 ? 2 : 1;
  for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
    const dw = w / cols - 0.02, dh = (h - leg) / rows - 0.015, x = -w / 2 + (k + 0.5) * w / cols, y = leg + 0.008 + r * (h - leg) / rows;
    g.add(sbox(dw, dh, 0.008, 0.004, m, x, y, d / 2, { seg: 1 }));
    if (v === 3) g.add(ball(0.015, M.brass(), x, y + dh / 2, d / 2 + 0.012));
    else if (v !== 0) g.add(sbox(dw * 0.3, 0.012, 0.015, 0.004, v === 4 ? M.brass() : M.blackMetal(), x, y + dh * 0.7, d / 2 + 0.01, { seg: 1 }));
  }
}

// ---------- DECORAȚIUNI ----------
function lumanare({ g, w, h, c, def, on }) {
  const v = V(def), wax = M.matte(c || '#f3ece0', { roughness: 0.7 }), flame = glow('#ffb347');
  const put = (x, z, hh, r) => { g.add(cyl(r, hh, wax, x, 0, z)); if (on !== false) g.add(ball(0.008, flame, x, hh + 0.015, z, 1, 2, 1)); };
  if (v === 0) put(0, 0, h, w / 2);
  else if (v === 1) { put(-w * 0.3, 0, h, 0.03); put(0, 0.02, h * 0.75, 0.03); put(w * 0.3, -0.01, h * 0.5, 0.03); }
  else if (v === 2) { g.add(lathe([[0, 0], [w / 2, 0], [w / 2, h], [w / 2 - 0.004, h], [w / 2 - 0.004, 0.005]], M.glass('#d6a77a', { opacity: 0.6 }))); g.add(cyl(w / 2 - 0.006, h * 0.7, wax, 0, 0.005, 0)); if (on !== false) g.add(ball(0.008, flame, 0, h * 0.72 + 0.015, 0, 1, 2, 1)); }
  else if (v === 3) { g.add(cyl(0.04, 0.02, M.brass(), 0, 0, 0)); g.add(cyl(0.01, h * 0.6, M.brass(), 0, 0.02, 0)); for (const x of [-0.08, 0, 0.08]) { g.add(cyl(0.012, 0.025, M.brass(), x, h * 0.6, 0)); g.add(cyl(0.01, h * 0.38, wax, x, h * 0.62, 0)); if (on !== false) g.add(ball(0.007, flame, x, h + 0.012, 0, 1, 2, 1)); } g.add(cyl(0.004, 0.16, M.brass(), 0.08, h * 0.6, 0, 0, Math.PI / 2)); }
  else { g.add(lathe([[0, 0], [w / 2, 0.005], [w / 2, h * 0.6], [w * 0.2, h * 0.7], [w * 0.12, h * 0.8]], M.glass('#c9a35a', { opacity: 0.75 }))); for (let i = 0; i < 6; i++) { const a = i; g.add(tube([[0, h * 0.5, 0], [Math.cos(a) * 0.05, h * 1.8, Math.sin(a) * 0.05]], 0.0025, W('#3d2b1f'))); } }
}
function vaza_d({ g, w, h, c, def }) {
  const v = V(def), m = [M.glazed(c || '#c9b38a'), M.glass(c || '#9fc4b0', { opacity: 0.5 }), M.ceramic(c || '#f2efe9'), M.glazed(c || '#2a2c30'), M.matte(c || '#b5651d', { roughness: 0.8 })][v];
  const prof = [[[0, 0], [w * 0.3, 0], [w * 0.5, h * 0.3], [w * 0.3, h * 0.8], [w * 0.2, h], [w * 0.22, h]], [[0, 0], [w * 0.4, 0], [w * 0.4, h], [w * 0.38, h]], [[0, 0], [w * 0.25, 0], [w * 0.5, h * 0.5], [w * 0.15, h * 0.9], [w * 0.18, h]], [[0, 0], [w * 0.2, 0], [w * 0.3, h * 0.6], [w * 0.1, h * 0.85], [w * 0.12, h]], [[0, 0], [w * 0.45, 0.02], [w * 0.5, h * 0.4], [w * 0.4, h], [w * 0.42, h]]][v];
  g.add(lathe(prof, m));
  if (v === 1 || v === 3) for (let i = 0; i < 3; i++) g.add(tube([[0, h * 0.8, 0], [Math.cos(i * 2) * 0.06, h * 1.3, Math.sin(i * 2) * 0.06], [Math.cos(i * 2) * 0.1, h * 1.6, Math.sin(i * 2) * 0.1]], 0.004, M.matte('#8a7a5a')));
}
function oglinda_d({ g, w, h, d, c, def }) {
  const v = V(def), fr = [M.brass(), M.blackMetal(), W(c || '#c8a06a'), M.fabric('#c9b38a'), M.lacquer(c || '#f2f2f0')][v];
  const s = new THREE.Shape();
  if (v === 0) s.absarc(0, h / 2, w / 2, 0, Math.PI * 2);
  else if (v === 1) { s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h - w / 2); s.absarc(0, h - w / 2, w / 2, 0, Math.PI); }
  else if (v === 3) { for (let i = 0; i <= 64; i++) { const a = (i / 64) * Math.PI * 2, r = w / 2 * (1 + 0.08 * Math.sin(a * 5)); s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, h / 2 + Math.sin(a) * r * h / w); } }
  else { s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h); s.lineTo(-w / 2, h); }
  const back = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: d * 0.6, bevelEnabled: false }), fr); back.position.z = fz(d); g.add(back);
  const mi = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.004, bevelEnabled: false }), M.mirror()); mi.scale.set(0.9, 0.92, 1); mi.position.set(0, h * 0.04, fz(d) + d * 0.6); g.add(mi);
}
function tablou_d({ g, w, h, d, c, def }) {
  const v = V(def), cv = document.createElement('canvas'); cv.width = 256; cv.height = Math.round(256 * h / w);
  const x = cv.getContext('2d'), pal = [['#e8dccb', '#c46a3a', '#2f4f6f'], ['#f4f1ea', '#111', '#c9a35a'], ['#1f3a4a', '#4f8a8b', '#f2d0a4'], ['#efe7da', '#7a8b6a', '#b5651d'], ['#fafafa', '#e63946', '#1d3557']][v];
  x.fillStyle = pal[0]; x.fillRect(0, 0, cv.width, cv.height);
  for (let i = 0; i < 7; i++) { x.fillStyle = pal[1 + (i % 2)]; x.globalAlpha = 0.85; x.beginPath(); if (v === 1) x.arc(128, cv.height / 2, 30 + i * 12, i, i + 2.4); else if (v % 2) x.arc((i * 73) % 256, (i * 51) % cv.height, 20 + i * 6, 0, 7); else x.rect((i * 41) % 200, (i * 67) % cv.height, 40 + i * 4, 30 + i * 5); v === 1 ? (x.lineWidth = 6, x.strokeStyle = pal[1], x.stroke()) : x.fill(); }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  g.add(sbox(w, h, d, 0.003, v === 2 ? M.brass() : v === 3 ? W(c || '#c8a06a') : M.matte(c || '#1d1e21'), 0, 0, 0, { seg: 1 }));
  const art = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.88, h * 0.88), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 })); art.position.set(0, h / 2, d / 2 + 0.002); g.add(art);
}
function ceas({ g, w, h, d, c, def }) {
  const v = V(def), m = [M.matte(c || '#f4f4f2'), M.blackMetal(), W(c || '#c8a06a'), M.brass(), M.matte(c || '#1d1e21')][v];
  if (v === 4) { // ceas cu pendul, pe podea
    g.add(sbox(w, h, d, 0.01, W('#3d2b1f', 'nuc'), 0, 0, 0, { seg: 1 })); g.add(cyl(w * 0.35, 0.01, M.matte('#f4f1ea'), 0, h * 0.82, d / 2, Math.PI / 2));
    g.add(sbox(w * 0.7, h * 0.5, 0.006, 0.004, M.glass('#d8ecf2', { opacity: 0.3 }), 0, h * 0.15, d / 2, { seg: 1 })); g.add(cyl(0.004, h * 0.3, M.brass(), 0, h * 0.3, d * 0.2)); g.add(cyl(0.05, 0.01, M.brass(), 0, h * 0.25, d * 0.2, Math.PI / 2));
    return;
  }
  const R = w / 2;
  g.add(cyl(R, d, m, 0, h / 2, fz(d), Math.PI / 2, 0, 48));
  if (v !== 1) g.add(cyl(R * 0.92, 0.002, M.matte(v === 3 ? '#1d1e21' : '#fbfbf9'), 0, h / 2, fz(d) + d, Math.PI / 2, 0, 48));
  for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; g.add(sbox(0.008, i % 3 ? 0.02 : 0.04, 0.004, 0.001, v === 1 ? M.blackMetal() : M.matte('#2a2a2a'), Math.cos(a) * R * 0.8, h / 2 + Math.sin(a) * R * 0.8 - 0.01, fz(d) + d + 0.003, { seg: 1 })); }
  const hand = (len, a, th) => { const s = sbox(th, len, 0.003, 0.001, M.matte('#111'), 0, 0, 0, { seg: 1 }); s.geometry.translate(0, -len / 2 + len / 2, 0); s.position.set(0, h / 2, fz(d) + d + 0.006); s.rotation.z = a; g.add(s); };
  hand(R * 0.5, -1.0, 0.012); hand(R * 0.75, 2.2, 0.008);
}
function rama_foto({ g, w, h, d, c, def }) {
  const v = V(def), m = [M.matte(c || '#1d1e21'), W(c), M.brass(), M.lacquer(c || '#f2f2f0'), M.brushed('#c4c7cb')][v];
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 80; const x = cv.getContext('2d');
  const gr = x.createLinearGradient(0, 0, 0, 80); gr.addColorStop(0, ['#9cc3e0', '#f2c38b', '#a7c4a0', '#e3c1d0', '#c9d6df'][v]); gr.addColorStop(1, '#5b6b5a'); x.fillStyle = gr; x.fillRect(0, 0, 64, 80);
  x.fillStyle = '#e0c4a8'; x.beginPath(); x.arc(32, 36, 10, 0, 7); x.fill(); x.fillRect(20, 48, 24, 32);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const one = (x, sc) => { const t = new THREE.Group(); t.position.set(x, 0, 0); t.rotation.x = -0.15; g.add(t);
    t.add(sbox(w * sc, h * sc, d, 0.003, m, 0, 0, 0, { seg: 1 }));
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w * sc * 0.75, h * sc * 0.75), new THREE.MeshStandardMaterial({ map: tex })); p.position.set(0, h * sc / 2, d / 2 + 0.003); t.add(p); };
  one(0, 1); if (v === 2) one(w * 0.95, 0.85);
}
function paravan({ g, w, h, d, c, def }) {
  const v = V(def), n = 3, pw = w / n, fr = v === 2 ? M.blackMetal() : W(c || '#c8a06a');
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (i + 0.5) * pw, z = i % 2 ? d * 0.3 : -d * 0.3, rot = i % 2 ? 0.35 : -0.35;
    const panel = new THREE.Group(); panel.position.set(x, 0, z); panel.rotation.y = rot; g.add(panel);
    for (const sx of [-1, 1]) panel.add(sbox(0.03, h, 0.03, 0.004, fr, sx * (pw / 2 - 0.015), 0, 0, { seg: 1 }));
    for (const y of [0.05, h - 0.03]) panel.add(sbox(pw, 0.03, 0.03, 0.004, fr, 0, y, 0, { seg: 1 }));
    const fill = [M.fabric('#efe7da', { transparent: true, opacity: 0.85 }), M.wool('#c9b38a'), M.glass('#c9d6df', { opacity: 0.4 }), W('#d9b88a'), M.fabric('#e6e0d4')][v];
    if (v === 1 || v === 3) for (let k = 0; k < 8; k++) panel.add(sbox(pw * 0.1, h - 0.1, 0.012, 0.003, fill, -pw * 0.4 + k * pw * 0.115, 0.06, 0, { seg: 1 }));
    else panel.add(sbox(pw - 0.05, h - 0.1, 0.008, 0.002, fill, 0, 0.06, 0, { seg: 1 }));
    if (v === 4) for (let k = 0; k < 4; k++) panel.add(ball(0.03, M.matte('#7a8b6a'), (k % 2 - 0.5) * pw * 0.4, h * (0.3 + k * 0.15), 0.01, 1.4, 0.5, 0.3));
  }
}
function cutie_dep({ g, w, h, d, c, def }) {
  const v = V(def), m = [M.wool(c || '#d9cbb5'), M.fabric(c || '#9aa3ad'), W(c || '#c8a06a'), M.glass('#e8eef2', { opacity: 0.55 }), M.leather(c || '#8a5a33')][v];
  const n = v === 2 ? 3 : 1;
  for (let i = 0; i < n; i++) {
    const ww = w * (1 - i * 0.15), y = i * h * 0.95;
    g.add(sbox(ww, h * 0.92, d * (1 - i * 0.15), v === 0 ? 0.04 : 0.008, m, 0, y, 0, { seg: v === 0 ? 4 : 1 }));
    g.add(sbox(ww + 0.01, h * 0.08, d * (1 - i * 0.15) + 0.01, 0.006, m, 0, y + h * 0.92, 0, { seg: 1 }));
  }
  if (v === 4) g.add(tube([[-w * 0.2, h, 0], [0, h + 0.05, 0], [w * 0.2, h, 0]], 0.008, M.leather('#5a3a22')));
}

// ---------- MOBILIER GRĂDINĂ ----------
function hamac({ g, w, h, d, c, def }) {
  const v = V(def), fab = M.fabric(c || ['#e6dccb', '#c9a36a', '#9aa3ad', '#efe7da'][v] || '#e6dccb'), steel = M.blackMetal();
  if (v === 0 || v === 1 || v === 4) {
    if (v !== 1) { const arc = tube([[-w / 2, 0.02, 0], [-w * 0.4, h, 0], [0, h * 1.05, 0], [w * 0.4, h, 0], [w / 2, 0.02, 0]], 0.03, W('#9c6b3c')); g.add(arc); }
    else for (const sx of [-1, 1]) { g.add(cyl(0.15, h * 2.2, W('#6b4a2e', 'stejar'), sx * w / 2, 0, 0, 0, 0, 12)); }
    const pts = []; for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(new THREE.Vector3(-w * 0.38 + t * w * 0.76, h * 0.55 - Math.sin(t * Math.PI) * 0.3, 0)); }
    const sh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.32, 10, false), fab); sh.scale.z = 1.2; sh.scale.y = 0.25; sh.position.y = h * 0.4; g.add(sh);
  } else if (v === 2) { // scaun suspendat (ou)
    g.add(cyl(0.3, 0.04, steel, 0, 0, 0)); g.add(tube([[0, 0.02, 0], [0, h, -0.15], [0.05, h + 0.1, 0.05], [0, h * 0.9, 0.1]], 0.025, steel));
    const egg = new THREE.Mesh(new THREE.SphereGeometry(0.45, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.75), M.matte('#6b5a43', { side: THREE.DoubleSide, roughness: 0.9 })); egg.rotation.x = -1.3; egg.position.set(0, h * 0.5, 0.1); g.add(egg);
    g.add(sbox(0.6, 0.12, 0.5, 0.06, fab, 0, h * 0.35, 0.15, { seg: 4, puff: 0.02 }));
  } else { // balansoar canapea cu acoperiș
    for (const sx of [-1, 1]) { g.add(tube([[sx * w / 2, 0, -d / 2], [sx * w / 2, h, 0], [sx * w / 2, 0, d / 2]], 0.03, steel)); }
    g.add(sbox(w, 0.04, d * 0.9, 0.01, M.fabric('#8a9a7a'), 0, h, 0, { seg: 1 }));
    g.add(sbox(w * 0.85, 0.15, d * 0.45, 0.06, fab, 0, 0.45, 0, { seg: 4, puff: 0.02 })); g.add(sbox(w * 0.85, 0.4, 0.12, 0.05, fab, 0, 0.55, -d * 0.2, { seg: 4, puff: 0.02 }));
    for (const sx of [-1, 1]) g.add(cyl(0.006, h - 0.45, M.chrome(), sx * w * 0.4, 0.5, 0));
  }
}
function casuta_gradina({ g, w, h, d, c, def }) {
  const v = V(def), wood = W(c || ['#a6794b', '#8a5a33', '#c9ccd0', '#7a8b6a', '#d9b88a'][v]), wall = v === 2 ? M.brushed('#9aa0a6') : wood;
  const hw = h * (v === 3 ? 0.9 : 0.72);
  g.add(sbox(w, hw, d, 0.01, wall, 0, 0, 0, { seg: 1 }));
  if (v !== 2) for (let i = 0; i < 14; i++) g.add(sbox(0.004, hw * 0.98, 0.006, 0.001, M.matte('#5a3a22'), -w / 2 + (i + 0.5) * w / 14, 0, d / 2 + 0.003, { seg: 1 }));
  if (v === 3) { const r = sbox(w + 0.15, 0.06, d + 0.15, 0.01, M.matte('#2a2c30'), 0, hw, 0, { seg: 1 }); r.rotation.x = -0.05; g.add(r); }
  else { const sh = new THREE.Shape(); sh.moveTo(-w / 2 - 0.1, 0); sh.lineTo(w / 2 + 0.1, 0); sh.lineTo(0, h - hw); sh.lineTo(-w / 2 - 0.1, 0);
    const roof = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: d + 0.2, bevelEnabled: false }), M.matte(v === 2 ? '#7a8086' : '#3a3f45')); roof.position.set(0, hw, -d / 2 - 0.1); roof.castShadow = true; g.add(roof); }
  const dw = v === 4 ? w * 0.5 : w * 0.35;
  g.add(sbox(dw, hw * 0.85, 0.02, 0.005, v === 4 ? M.glass('#d8ecf2', { opacity: 0.4 }) : W('#6b4a2e'), v === 1 ? 0 : -w * 0.15, 0, d / 2 + 0.01, { seg: 1 }));
  if (v !== 2) g.add(sbox(w * 0.22, hw * 0.25, 0.02, 0.005, M.glass('#d8ecf2', { opacity: 0.5 }), w * 0.28, hw * 0.5, d / 2 + 0.01, { seg: 1 }));
}
function lada_gradina({ g, w, h, d, c, def }) {
  const v = V(def), m = [M.matte(c || '#5a4a3a', { roughness: 0.6 }), W(c || '#a6794b'), M.matte(c || '#3a3f45'), M.wool('#7a6a55'), M.brushed('#9aa0a6')][v];
  g.add(sbox(w, h * 0.9, d, 0.02, m, 0, 0, 0, { seg: 2 }));
  if (v === 0 || v === 3) for (let i = 0; i < 6; i++) g.add(sbox(w + 0.004, 0.006, d + 0.004, 0.002, M.matte('#3a2e22'), 0, i * h * 0.15 + 0.05, 0, { seg: 1 }));
  if (v === 1) for (let i = 0; i < 5; i++) g.add(sbox(w + 0.004, 0.004, 0.006, 0.001, M.matte('#5a3a22'), 0, i * h * 0.18 + 0.08, d / 2 + 0.003, { seg: 1 }));
  g.add(sbox(w + 0.02, h * 0.1, d + 0.02, 0.015, m, 0, h * 0.9, 0, { seg: 2 }));
  if (v === 2) g.add(sbox(w * 0.9, 0.08, d * 0.8, 0.04, M.fabric('#c9b38a'), 0, h, 0, { seg: 3, puff: 0.01 }));
}
function umbrela_d({ g, w, h, c, def }) {
  const v = V(def), cloth = M.fabric(c || ['#e6dccb', '#3a3f45', '#c9a36a', '#efe7da', '#e6dccb'][v], { side: THREE.DoubleSide }), pole = v === 2 ? W('#9c6b3c') : M.blackMetal();
  const R = w / 2, off = v === 0 ? R * 0.8 : 0;
  g.add(sbox(0.5, 0.08, 0.5, 0.02, M.stone('#8a8680'), v === 0 ? -off : 0, 0, 0, { seg: 1 }));
  if (v === 0) { g.add(tube([[-off, 0.08, 0], [-off, h, 0], [-off * 0.2, h + 0.15, 0], [0, h, 0]], 0.03, pole)); }
  else g.add(cyl(0.025, h, pole, 0, 0.08, 0));
  let canopy;
  if (v === 1) { canopy = new THREE.Mesh(new THREE.ConeGeometry(R * 1.2, 0.35, 4, 1, true), cloth); canopy.rotation.y = Math.PI / 4; }
  else if (v === 2) { canopy = new THREE.Mesh(new THREE.ConeGeometry(R, 0.6, 16, 1, true), M.matte('#c9a86a', { side: THREE.DoubleSide, roughness: 1 })); }
  else canopy = new THREE.Mesh(new THREE.ConeGeometry(R, 0.4, 8, 1, true), cloth);
  canopy.position.set(0, h - 0.05, 0); canopy.castShadow = true; g.add(canopy);
  if (v === 4) for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; g.add(cyl(0.006, R * 0.9, glow('#fff1d2'), 0, h - 0.1, 0, 0, 0)); g.children[g.children.length - 1].rotation.set(Math.sin(a) * 1.2, 0, -Math.cos(a) * 1.2); }
}
function gratar({ g, w, h, d, c, def }) {
  const v = V(def), m = M.lacquer(c || '#1d1e21', { roughness: 0.35, metalness: 0.3 });
  if (v === 0) { g.add(ball(w / 2, m, 0, h * 0.7, 0, 1, 0.9, 1)); for (let i = 0; i < 3; i++) { const a = i * 2.1; g.add(cyl(0.012, h * 0.7, M.brushed(), Math.cos(a) * w * 0.35, 0, Math.sin(a) * w * 0.35)); } g.add(cyl(0.02, 0.06, W('#6b4a2e'), 0, h * 0.7 + w * 0.45, 0)); }
  else if (v === 1) { g.add(sbox(w * 0.6, h * 0.55, d, 0.01, M.brushed('#c4c7cb'), 0, 0.08, 0, { seg: 1 })); g.add(sbox(w * 0.6, h * 0.25, d, 0.06, M.brushed('#d0d3d6'), 0, h * 0.65, 0, { seg: 2 })); for (const sx of [-1, 1]) g.add(sbox(w * 0.2, 0.03, d * 0.9, 0.005, M.brushed('#c4c7cb'), sx * w * 0.4, h * 0.6, 0, { seg: 1 })); for (let i = 0; i < 4; i++) g.add(cyl(0.015, 0.03, M.matte('#111'), -w * 0.2 + i * w * 0.13, h * 0.5, d / 2, Math.PI / 2)); }
  else if (v === 2) { g.add(lathe([[0, 0], [w * 0.4, 0.05], [w * 0.5, h * 0.25], [w * 0.45, h * 0.4], [w * 0.2, h * 0.5], [0.04, h * 0.52]], M.glazed(c || '#2e6b3a'), 0, h * 0.45, 0)); legs4(g, w * 0.8, w * 0.8, h * 0.45, M.blackMetal(), 0.015, 0.05); }
  else if (v === 3) { g.add(sbox(w, h * 0.12, d, 0.02, M.matte('#2a2c30'), 0, h * 0.7, 0, { seg: 2 })); g.add(sbox(w * 0.9, 0.01, d * 0.85, 0.002, M.matte('#111'), 0, h * 0.82, 0, { seg: 1 })); legs4(g, w, d, h * 0.7, M.blackMetal(), 0.012); }
  else { g.add(sbox(w, h * 0.92, d, 0.01, M.stone('#8a8680'), 0, 0, 0, { seg: 1 })); g.add(sbox(w + 0.02, 0.05, d + 0.02, 0.005, M.marble('#2a2c30'), 0, h * 0.92, 0, { seg: 1 })); g.add(sbox(w * 0.4, 0.15, d * 0.7, 0.03, M.brushed(), -w * 0.2, h * 0.97, 0, { seg: 2 })); g.add(sbox(w * 0.25, 0.01, d * 0.5, 0.004, M.brushed(), w * 0.25, h * 0.97, 0, { seg: 1 })); for (let i = 0; i < 3; i++) g.add(sbox(w * 0.28, h * 0.7, 0.01, 0.004, M.brushed('#c4c7cb'), -w * 0.33 + i * w * 0.33, 0.1, d / 2, { seg: 1 })); }
}
function masina_tuns({ g, w, h, d, c, def }) {
  const v = V(def), m = M.lacquer(c || ['#2e7d32', '#2e7d32', '#c62828', '#2e7d32', '#9aa0a6'][v], { roughness: 0.35 });
  if (v === 0) { g.add(sbox(w, h, d, h * 0.45, m, 0, 0.04, 0, { seg: 4 })); for (const sx of [-1, 1]) g.add(cyl(0.09, 0.05, M.rubber(), sx * w * 0.45, 0.09, -d * 0.2, 0, Math.PI / 2)); g.add(cyl(0.02, 0.03, M.matte('#c62828'), 0, h + 0.04, 0)); return; }
  if (v === 3) { g.add(sbox(w * 0.7, h * 0.35, d * 0.8, 0.05, m, 0, 0.25, 0, { seg: 3 })); g.add(sbox(w * 0.5, h * 0.25, d * 0.3, 0.05, m, 0, 0.3, d * 0.3, { seg: 3 })); g.add(sbox(0.4, 0.12, 0.35, 0.05, M.matte('#1d1e21'), 0, h * 0.6, -d * 0.15, { seg: 3 })); g.add(cyl(0.12, 0.05, M.matte('#1d1e21'), 0, h * 0.75, d * 0.15)); for (const [x, z, r] of [[-1, -1, 0.25], [1, -1, 0.25], [-1, 1, 0.15], [1, 1, 0.15]]) g.add(cyl(r, 0.15, M.rubber(), x * w * 0.42, r, z * d * 0.32, 0, Math.PI / 2)); return; }
  if (v === 4) { g.add(cyl(0.12, w * 0.8, M.brushed(), -w * 0.4, 0.12, 0, 0, Math.PI / 2)); for (const sx of [-1, 1]) g.add(cyl(0.14, 0.03, M.rubber(), sx * w * 0.45, 0.14, 0, 0, Math.PI / 2)); }
  else { g.add(sbox(w * 0.8, h * 0.3, d * 0.6, 0.05, m, 0, 0.08, 0, { seg: 3 })); if (v === 2) g.add(sbox(0.2, 0.15, 0.2, 0.03, M.matte('#1d1e21'), 0, h * 0.35, 0, { seg: 2 })); g.add(sbox(w * 0.6, 0.25, d * 0.3, 0.05, M.matte('#2a2c30'), 0, 0.15, -d * 0.4, { seg: 3 })); for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(cyl(0.08, 0.04, M.rubber(), x * w * 0.42, 0.08, z * d * 0.25, 0, Math.PI / 2)); }
  g.add(tube([[-w * 0.3, 0.25, -d * 0.3], [-w * 0.3, h, -d * 0.9], [w * 0.3, h, -d * 0.9], [w * 0.3, 0.25, -d * 0.3]], 0.015, M.blackMetal()));
}

export const FURN9 = {
  camera, senzor, interfon, control_smart, electric, lampadar, solar, atelier, dispenser, uscator_maini, acc_baie, seif, cutie_postala,
  cuier, pantofar, bancuta_hol, consola, masa_machiaj, vinoteca, biblioteca, raft_perete, comoda, lumanare, vaza_d, oglinda_d, tablou_d,
  ceas, rama_foto, paravan, cutie_dep, hamac, casuta_gradina, lada_gradina, umbrela_d, gratar, masina_tuns,
};

// catalogul: [familie, categorie, icon, dimensiuni comune, elev, [ [tip, nume, culoare?, dimensiuni?], ... ] ]
const FAM = [
  ['camera', 'Smart Home', '📹', { w: 0.14, d: 0.16, h: 0.18 }, 2.4, [['camera_dome', 'Cameră de supraveghere dome'], ['camera_bullet', 'Cameră de supraveghere bullet (exterior)'], ['camera_ptz', 'Cameră rotativă PTZ'], ['camera_mini', 'Cameră Wi-Fi de interior'], ['camera_solara', 'Cameră 4G cu panou solar']]],
  ['senzor', 'Smart Home', '📡', { w: 0.1, d: 0.1, h: 0.04 }, 2.55, [['senzor_fum', 'Detector de fum'], ['senzor_co', 'Detector de monoxid de carbon (CO)'], ['senzor_miscare', 'Senzor de mișcare', null, { d: 0.05, h: 0.09, w: 0.07 }], ['senzor_usa', 'Senzor ușă / fereastră', null, { w: 0.08, d: 0.02, h: 0.03 }], ['senzor_inundatie', 'Senzor de inundație', null, { w: 0.06, h: 0.025 }]]],
  ['interfon', 'Smart Home', '🔔', { w: 0.12, d: 0.03, h: 0.18 }, 1.35, [['videointerfon', 'Videointerfon cu ecran (interior)', null, { w: 0.2, h: 0.14 }], ['sonerie_video', 'Sonerie video smart', null, { w: 0.06, h: 0.14 }], ['sonerie_clasica', 'Sonerie clasică cu buton', null, { w: 0.07, h: 0.1 }], ['interfon_audio', 'Interfon audio de poartă'], ['tastatura_alarma', 'Tastatură sistem de alarmă', null, { w: 0.14, h: 0.12 }]]],
  ['control_smart', 'Smart Home', '🏠', { w: 0.12, d: 0.04, h: 0.12 }, 1.5, [['sirena_exterior', 'Sirenă de exterior cu flash', null, { w: 0.2, h: 0.28, d: 0.08 }], ['sirena_interior', 'Sirenă de interior'], ['centrala_alarma', 'Centrală de alarmă / hub smart', null, { w: 0.18, h: 0.14 }], ['hub_smart', 'Hub smart home (pe raft)', null, { w: 0.11, h: 0.03, d: 0.11 }], ['termostat_smart', 'Termostat smart']]],
  ['electric', 'Electrice', '⚡', { w: 0.4, d: 0.12, h: 0.5 }, 0, [['tablou_aparent', 'Tablou electric aparent (36 module)', null, { w: 0.4, h: 0.45, d: 0.11, elev: 1.4 }], ['power_station', 'Power station portabilă', null, { w: 0.3, h: 0.25, d: 0.2 }], ['prelungitor', 'Prelungitor cu 5 prize', null, { w: 0.32, h: 0.04, d: 0.06 }], ['stabilizator', 'Stabilizator de tensiune', null, { w: 0.25, h: 0.2, d: 0.15, elev: 0.8 }], ['baterie_casa', 'Baterie de casă (stocare energie)', null, { w: 0.6, h: 1.0, d: 0.16 }]]],
  ['lampadar', 'Lumini', '💡', { w: 0.35, d: 0.35, h: 1.6 }, 0, [['lampadar_glob', 'Lampadar cu glob de sticlă'], ['lampadar_lemn', 'Lampadar cu picior de lemn și abajur'], ['lampadar_led', 'Lampadar LED liniar'], ['proiector_led', 'Proiector LED de exterior pe stâlp', null, { w: 0.25, h: 2.4 }], ['lampa_solara', 'Lampă solară de alee', null, { w: 0.12, d: 0.12, h: 0.6 }]]],
  ['solar', 'Panouri solare', '☀️', { w: 2.0, d: 1.2, h: 1.4 }, 0, [['panou_pv_sol', 'Panouri fotovoltaice pe sol (3 module)', null, { w: 3.4, d: 1.7, h: 1.4 }], ['panou_termosolar', 'Panou solar pentru apă caldă (cu boiler)', null, { w: 1.8, d: 1.5, h: 1.6 }], ['invertor_perete', 'Invertor fotovoltaic (de perete)', null, { w: 0.45, h: 0.55, d: 0.2, elev: 1.0 }], ['baterie_solara', 'Baterie pentru panouri solare', null, { w: 0.6, h: 0.9, d: 0.2 }], ['statie_ev', 'Stație de încărcare mașină electrică', null, { w: 0.3, h: 1.3, d: 0.25 }]]],
  ['atelier', 'Atelier', '🔧', { w: 1.5, d: 0.7, h: 0.9 }, 0, [['banc_lucru', 'Banc de lucru'], ['panou_scule', 'Panou perforat cu scule', null, { w: 1.2, d: 0.03, h: 0.8, elev: 1.1 }], ['compresor', 'Compresor de aer 50 l', null, { w: 0.7, d: 0.35, h: 0.65 }], ['generator', 'Generator electric', null, { w: 0.6, d: 0.45, h: 0.5 }], ['scara_lucru', 'Scară de lucru din aluminiu', null, { w: 0.5, d: 0.1, h: 2.0 }]]],
  ['dispenser', 'Baie', '🧴', { w: 0.12, d: 0.1, h: 0.2 }, 1.1, [['dispenser_sapun', 'Dispenser săpun lichid'], ['dispenser_hartie', 'Dispenser hârtie igienică jumbo', null, { w: 0.28, h: 0.28 }], ['dispenser_prosoape', 'Dispenser prosoape de hârtie', null, { w: 0.28, h: 0.36 }], ['dispenser_spuma', 'Dispenser săpun spumă (senzor)'], ['dispenser_dezinfectant', 'Dispenser dezinfectant']]],
  ['uscator_maini', 'Baie', '💨', { w: 0.3, d: 0.2, h: 0.3 }, 1.0, [['uscator_jet', 'Uscător de mâini jet (cu cuvă)', null, { h: 0.65 }], ['uscator_inox', 'Uscător de mâini din inox'], ['uscator_clasic', 'Uscător de mâini clasic cu duză'], ['uscator_compact', 'Uscător de mâini compact', null, { w: 0.22, h: 0.22 }], ['uscator_slim', 'Uscător de mâini slim']]],
  ['acc_baie', 'Baie', '🧻', { w: 0.6, d: 0.1, h: 0.1 }, 1.1, [['port_prosop', 'Port-prosop dublu', null, { h: 0.5 }], ['suport_hartie', 'Suport hârtie igienică', null, { w: 0.15, h: 0.12, elev: 0.7 }], ['raft_dus', 'Raft de duș pe două niveluri', null, { w: 0.35, d: 0.12, h: 0.35 }], ['calorifer_prosop', 'Calorifer port-prosop', null, { w: 0.5, d: 0.08, h: 1.2, elev: 0.2 }], ['perie_wc', 'Suport perie WC', null, { w: 0.1, d: 0.1, h: 0.38, elev: 0 }]]],
  ['seif', 'Hol și depozitare', '🔒', { w: 0.35, d: 0.3, h: 0.25 }, 0, [['seif_mic', 'Seif mic cu cifru mecanic'], ['seif_electronic', 'Seif electronic cu tastatură', null, { w: 0.43, h: 0.35, d: 0.35 }], ['seif_mare', 'Seif mare cu cheie și cifru', null, { w: 0.5, h: 0.9, d: 0.45 }], ['seif_incastrat', 'Seif încastrat în perete', null, { w: 0.4, h: 0.3, d: 0.1, elev: 1.2 }], ['cutie_chei', 'Cutie pentru chei', null, { w: 0.25, h: 0.3, d: 0.08, elev: 1.4 }]]],
  ['cutie_postala', 'Hol și depozitare', '📮', { w: 0.32, d: 0.12, h: 0.38 }, 1.1, [['cutie_postala_neagra', 'Cutie poștală modernă neagră'], ['cutie_postala_stalp', 'Cutie poștală pe stâlp', null, { elev: 0 }], ['cutie_postala_inox', 'Cutie poștală din inox'], ['cutie_postala_lemn', 'Cutie poștală din lemn'], ['cutie_postala_colet', 'Cutie pentru colete', null, { w: 0.45, h: 0.6, d: 0.35, elev: 0 }]]],
  ['cuier', 'Hol și depozitare', '🧥', { w: 0.6, d: 0.35, h: 1.8 }, 0, [['cuier_pom', 'Cuier pom'], ['cuier_perete', 'Cuier de perete cu 5 cârlige', null, { w: 0.8, d: 0.06, h: 1.75 }], ['cuier_banca', 'Cuier cu bancă și raft', null, { w: 1.0, d: 0.38, h: 1.85 }], ['cuier_metalic', 'Cuier metalic cu umerașe', null, { w: 1.1, d: 0.45, h: 1.6 }], ['cuier_scandinav', 'Cuier scandinav din lemn', null, { w: 0.45, d: 0.45, h: 1.7 }]]],
  ['pantofar', 'Hol și depozitare', '👟', { w: 0.9, d: 0.32, h: 0.9 }, 0, [['pantofar_banca', 'Pantofar cu șezut tapițat', null, { h: 0.48 }], ['pantofar_3usi', 'Pantofar cu 3 uși rabatabile', null, { w: 1.1, h: 1.1, d: 0.24 }], ['pantofar_oglinda', 'Pantofar cu oglindă', null, { h: 1.3, d: 0.22 }], ['pantofar_metalic', 'Etajeră metalică pentru încălțăminte', null, { w: 0.8, h: 0.8 }], ['pantofar_lamele', 'Pantofar cu lamele de lemn', null, { w: 1.2, h: 0.8 }]]],
  ['bancuta_hol', 'Hol și depozitare', '🪑', { w: 1.0, d: 0.38, h: 0.47 }, 0, [['bancuta_lemn', 'Bancă de hol din lemn'], ['bancuta_lada', 'Bancă cu ladă de depozitare'], ['bancuta_catifea', 'Bancă tapițată din catifea'], ['bancuta_industriala', 'Bancă industrială lemn și metal'], ['bancuta_puf', 'Puf lung de hol']]],
  ['consola', 'Living', '🪞', { w: 1.2, d: 0.35, h: 0.8 }, 0, [['consola_lemn', 'Consolă din lemn cu sertar'], ['consola_marmura', 'Consolă cu blat de marmură'], ['consola_sticla', 'Consolă din sticlă'], ['consola_nuc', 'Consolă din nuc cu dulăpior'], ['consola_suspendata', 'Consolă suspendată pe perete']]],
  ['masa_machiaj', 'Dormitor', '💄', { w: 1.0, d: 0.42, h: 1.5 }, 0, [['machiaj_led', 'Masă de machiaj cu oglindă rotundă LED'], ['machiaj_glam', 'Masă de machiaj glam cu picioare aurii'], ['machiaj_lemn', 'Masă de machiaj din lemn'], ['machiaj_sertare', 'Masă de machiaj cu sertare'], ['machiaj_hollywood', 'Masă de machiaj Hollywood cu becuri']]],
  ['vinoteca', 'Bucătărie', '🍷', { w: 0.6, d: 0.35, h: 1.2 }, 0, [['vinoteca_frigider', 'Vitrină frigorifică pentru vin', null, { d: 0.57, h: 1.45 }], ['raft_sticle_lemn', 'Raft din lemn pentru sticle'], ['raft_sticle_metal', 'Suport metalic pentru sticle'], ['raft_sticle_perete', 'Suport de perete pentru sticle și pahare', null, { h: 0.4, d: 0.2, elev: 1.3 }], ['raft_sticle_cub', 'Dulăpior-cub pentru sticle', null, { w: 0.8, h: 0.8 }]]],
  ['biblioteca', 'Living', '📚', { w: 0.9, d: 0.32, h: 1.9 }, 0, [['biblioteca_lemn', 'Bibliotecă din lemn'], ['etajera_scara', 'Etajeră tip scară', null, { w: 0.6, d: 0.4, h: 1.8 }], ['biblioteca_metal', 'Bibliotecă industrială metal-lemn'], ['vitrina_sticla', 'Vitrină cu uși de sticlă', null, { d: 0.4 }], ['biblioteca_alba', 'Bibliotecă albă modernă', null, { w: 1.2 }]]],
  ['raft_perete', 'Decor', '🗄️', { w: 0.9, d: 0.22, h: 0.6 }, 1.3, [['polita_simpla', 'Poliță simplă'], ['polite_scara', 'Set 3 polițe în trepte'], ['raft_cutie', 'Raft cutie de perete', null, { h: 0.35 }], ['raft_industrial', 'Rafturi industriale cu console', null, { h: 0.8 }], ['raft_geometric', 'Raft geometric de perete', null, { w: 1.0, h: 0.8 }]]],
  ['comoda', 'Dormitor', '🗃️', { w: 1.2, d: 0.45, h: 0.85 }, 0, [['comoda_alba', 'Comodă albă cu 6 sertare'], ['comoda_scandi', 'Comodă scandinavă pe picioare'], ['comoda_inalta', 'Comodă înaltă cu 5 sertare', null, { w: 0.6, h: 1.2 }], ['comoda_nuc', 'Comodă din nuc cu butoni aurii'], ['comoda_bej', 'Comodă bej cu mânere aurii']]],
  ['lumanare', 'Decor', '🕯️', { w: 0.08, d: 0.08, h: 0.2 }, 0.75, [['lumanare_stalp', 'Lumânare stâlp'], ['lumanari_set', 'Set 3 lumânări', null, { w: 0.2 }], ['lumanare_pahar', 'Lumânare parfumată în pahar', null, { w: 0.09, h: 0.1 }], ['sfesnic_3brate', 'Sfeșnic cu 3 brațe', null, { w: 0.25, h: 0.35 }], ['lumanare_difuzor', 'Difuzor de parfum cu bețișoare', null, { w: 0.1, h: 0.12 }]]],
  ['vaza_d', 'Decor', '🏺', { w: 0.22, d: 0.22, h: 0.35 }, 0, [['vaza_amfora', 'Vază amforă din ceramică', null, { h: 0.55 }], ['vaza_sticla', 'Vază cilindrică din sticlă cu crenguțe'], ['vaza_alba', 'Vază albă modernă'], ['vaza_neagra', 'Vază neagră înaltă cu ierburi uscate', null, { h: 0.6 }], ['vaza_teracota', 'Vas din teracotă']]],
  ['oglinda_d', 'Decor', '🪞', { w: 0.7, d: 0.03, h: 0.7 }, 1.0, [['oglinda_soare', 'Oglindă rotundă cu ramă aurie'], ['oglinda_arcada', 'Oglindă arcadă neagră', null, { w: 0.6, h: 1.6, elev: 0.2 }], ['oglinda_lemn', 'Oglindă dreptunghiulară cu ramă de lemn', null, { w: 0.6, h: 0.9 }], ['oglinda_organica', 'Oglindă organică cu ramă textilă'], ['oglinda_podea', 'Oglindă de podea albă', null, { w: 0.6, h: 1.7, d: 0.04, elev: 0 }]]],
  ['tablou_d', 'Decor', '🖼️', { w: 0.8, d: 0.03, h: 0.6 }, 1.3, [['tablou_abstract', 'Tablou abstract cald'], ['tablou_linie', 'Tablou cu linii minimaliste', null, { w: 0.6, h: 0.8 }], ['tablou_marin', 'Tablou cu tonuri marine'], ['tablou_natura', 'Tablou natură, ramă de lemn', null, { w: 1.0, h: 0.7 }], ['tablou_modern', 'Tablou modern roșu-albastru', null, { w: 1.2, h: 0.8 }]]],
  ['ceas', 'Decor', '🕰️', { w: 0.4, d: 0.04, h: 0.4 }, 1.6, [['ceas_alb', 'Ceas de perete alb'], ['ceas_metal', 'Ceas de perete din metal (scheletat)', null, { w: 0.6, h: 0.6 }], ['ceas_lemn', 'Ceas de perete din lemn'], ['ceas_auriu', 'Ceas de perete auriu'], ['ceas_pendul', 'Ceas cu pendul (de podea)', null, { w: 0.45, d: 0.25, h: 1.9, elev: 0 }]]],
  ['rama_foto', 'Decor', '📷', { w: 0.15, d: 0.02, h: 0.2 }, 0.75, [['rama_neagra', 'Ramă foto neagră'], ['rama_lemn', 'Ramă foto din lemn'], ['rama_dubla', 'Ramă foto dublă aurie'], ['rama_alba', 'Ramă foto albă'], ['rama_metal', 'Ramă foto din metal']]],
  ['paravan', 'Decor', '🎎', { w: 1.5, d: 0.4, h: 1.75 }, 0, [['paravan_textil', 'Paravan cu pânză'], ['paravan_ratan', 'Paravan din ratan'], ['paravan_sticla', 'Perete despărțitor metal și sticlă'], ['paravan_lamele', 'Paravan cu lamele de lemn'], ['paravan_frunze', 'Paravan decorativ cu frunze']]],
  ['cutie_dep', 'Decor', '📦', { w: 0.4, d: 0.3, h: 0.25 }, 0, [['cos_textil', 'Coș împletit din bumbac'], ['cutie_textil', 'Cutie de depozitare textilă'], ['cutii_lemn_set', 'Set 3 cutii din lemn', null, { h: 0.15 }], ['cutie_transparenta', 'Cutie transparentă cu capac'], ['cutie_piele', 'Cutie din piele ecologică cu mâner']]],
  ['hamac', 'Grădină', '🛏️', { w: 3.0, d: 1.2, h: 1.4 }, 0, [['hamac_arc', 'Hamac cu stand de lemn în arc'], ['hamac_copaci', 'Hamac între doi stâlpi', null, { w: 3.6 }], ['scaun_ou', 'Scaun suspendat tip ou', null, { w: 1.0, d: 1.0, h: 2.0 }], ['balansoar_acoperis', 'Balansoar canapea cu acoperiș', null, { w: 1.9, d: 1.3, h: 1.9 }], ['hamac_textil', 'Hamac textil cu stand', null, { w: 2.8 }]]],
  ['casuta_gradina', 'Exterior', '🛖', { w: 2.4, d: 2.0, h: 2.3 }, 0, [['casuta_lemn', 'Căsuță de grădină din lemn'], ['casuta_unelte', 'Magazie de unelte cu ușă centrală', null, { w: 2.0, d: 1.5 }], ['casuta_metal', 'Magazie metalică', null, { w: 2.1, d: 1.3, h: 2.0 }], ['casuta_moderna', 'Căsuță modernă cu acoperiș plat', null, { w: 3.0, d: 2.5, h: 2.4 }], ['casuta_sera', 'Căsuță-seră cu ușă de sticlă']]],
  ['lada_gradina', 'Grădină', '🧰', { w: 1.2, d: 0.6, h: 0.65 }, 0, [['lada_ratan', 'Ladă de depozitare aspect ratan'], ['lada_lemn', 'Ladă de grădină din lemn'], ['lada_banca', 'Ladă-bancă cu pernă'], ['lada_impletita', 'Ladă împletită'], ['lada_metal', 'Ladă metalică', null, { w: 1.3, h: 0.7 }]]],
  ['umbrela_d', 'Grădină', '⛱️', { w: 3.0, d: 3.0, h: 2.4 }, 0, [['umbrela_suspendata', 'Umbrelă suspendată (braț lateral)'], ['umbrela_patrata', 'Umbrelă pătrată neagră'], ['umbrela_paie', 'Umbrelă de plajă din paie'], ['umbrela_mare', 'Umbrelă mare crem', null, { w: 3.5, d: 3.5 }], ['umbrela_led', 'Umbrelă cu lumini LED']]],
  ['gratar', 'Grădină', '🍖', { w: 0.6, d: 0.6, h: 1.0 }, 0, [['gratar_carbune', 'Grătar pe cărbune (sferic)'], ['gratar_gaz', 'Grătar pe gaz cu 4 arzătoare', null, { w: 1.4, d: 0.6, h: 1.15 }], ['gratar_kamado', 'Grătar kamado ceramic', null, { w: 0.7, d: 0.7, h: 1.1 }], ['gratar_electric', 'Grătar electric pe picioare', null, { w: 0.8, d: 0.45, h: 0.95 }], ['bucatarie_exterior', 'Bucătărie de vară din piatră', null, { w: 2.2, d: 0.7, h: 0.92 }]]],
  ['masina_tuns', 'Grădină', '🌱', { w: 0.5, d: 0.75, h: 1.0 }, 0, [['robot_tuns', 'Robot de tuns iarba', null, { w: 0.45, d: 0.6, h: 0.25 }], ['masina_tuns_el', 'Mașină de tuns electrică'], ['masina_tuns_benzina', 'Mașină de tuns pe benzină'], ['tractoras_tuns', 'Tractoraș de tuns iarba', null, { w: 1.0, d: 1.7, h: 1.1 }], ['masina_tuns_manuala', 'Mașină de tuns manuală (cilindrică)', null, { w: 0.4 }]]],
];
const COLORS = { camera: '#f2f2f0', senzor: '#f7f7f5', interfon: '#c4c7cb', control_smart: '#f4f4f2', electric: '#f2f2f0', lampadar: '#efe7da', solar: '#14233b', atelier: '#c0392b', dispenser: '#f4f4f2', uscator_maini: '#f4f4f2', acc_baie: '#c4c7cb', seif: '#2b2e33', cutie_postala: '#1f2124', cuier: '#b8895a', pantofar: '#f2f2f0', bancuta_hol: '#b8895a', consola: '#b8895a', masa_machiaj: '#f4f2ee', vinoteca: '#7d5a3c', biblioteca: '#b8895a', raft_perete: '#b8895a', comoda: '#f2f2f0', lumanare: '#f3ece0', vaza_d: '#c9b38a', oglinda_d: '#c9a45c', tablou_d: '#1d1e21', ceas: '#f4f4f2', rama_foto: '#1d1e21', paravan: '#c8a06a', cutie_dep: '#d9cbb5', hamac: '#e6dccb', casuta_gradina: '#a6794b', lada_gradina: '#5a4a3a', umbrela_d: '#e6dccb', gratar: '#1d1e21', masina_tuns: '#2e7d32' };
const LABEL = { camera: 'Camere de supraveghere', senzor: 'Senzori smart home', interfon: 'Sonerii și interfoane', control_smart: 'Alarmă și control smart', electric: 'Electrice', lampadar: 'Lampadare și proiectoare', solar: 'Panouri solare și încărcare', atelier: 'Atelier (bricolaj)', dispenser: 'Dispensere', uscator_maini: 'Uscătoare de mâini', acc_baie: 'Accesorii baie', seif: 'Seifuri și cutii chei', cutie_postala: 'Cutii poștale', cuier: 'Cuiere', pantofar: 'Pantofare', bancuta_hol: 'Băncuțe hol', consola: 'Console', masa_machiaj: 'Mese de machiaj', vinoteca: 'Rafturi și suporturi sticle', biblioteca: 'Biblioteci, etajere, vitrine', raft_perete: 'Rafturi de perete și polițe', comoda: 'Comode', lumanare: 'Lumânări și sfeșnice', vaza_d: 'Vaze decorative', oglinda_d: 'Oglinzi decorative', tablou_d: 'Tablouri', ceas: 'Ceasuri decorative', rama_foto: 'Rame foto', paravan: 'Paravane și pereți despărțitori', cutie_dep: 'Cutii de depozitare', hamac: 'Hamace și balansoare', casuta_gradina: 'Căsuțe de grădină', lada_gradina: 'Lăzi de depozitare grădină', umbrela_d: 'Umbrele de terasă', gratar: 'Grătare', masina_tuns: 'Mașini de tuns iarba' };
export const CAT9 = [], FAM9 = [], BUILD9 = {};
for (const [fam, cat, icon, size, elev, list] of FAM) {
  list.forEach(([type, name, color, extra], v) => {
    const e = { type, name, cat, icon, ...size, color: color || COLORS[fam], v, fam9: fam, ...(elev ? { elev } : {}), ...(extra || {}) };
    CAT9.push(e); BUILD9[type] = FURN9[fam];
  });
  FAM9.push([LABEL[fam] || fam, list.map((x) => x[0])]);
}

// legătura cu magazinul: familie → [categoria din 🛒 Magazine, categoria de pe Altex.ro (cum apare în meniul site-ului)]
const ALTEX = {
  camera: ['smart', 'Camere supraveghere audio-video'], senzor: ['smart', 'Senzori smart home'], interfon: ['smart', 'Sonerii, interfoane, videointerfoane'], control_smart: ['smart', 'Sisteme de alarma si sirene / Elemente de control smart home'],
  electric: ['electrice', 'Tablouri si contoare electrice / Power Station / Prelungitoare / Stabilizatoare'], lampadar: ['lumini', 'Lampadare / Proiectoare LED / Lampi solare'], solar: ['solare', 'Panouri fotovoltaice / Panouri solare apa calda / Invertoare'],
  atelier: ['bricolaj', 'Bricolaj (compresoare, generatoare, scari de lucru)'], dispenser: ['baie', 'Dispensere'], uscator_maini: ['baie', 'Uscatoare de maini'], acc_baie: ['baie', 'Suporturi si accesorii baie'],
  seif: ['hol', 'Seifuri si Casete valori / Cutii chei'], cutie_postala: ['hol', 'Cutii postale'], cuier: ['hol', 'Cuiere'], pantofar: ['hol', 'Pantofare'], bancuta_hol: ['hol', 'Bancute hol si depozitare'],
  consola: ['mobila', 'Console mobilier'], masa_machiaj: ['mobila', 'Masa machiaj - toaleta'], vinoteca: ['mobila', 'Rafturi si suporturi sticle'], biblioteca: ['mobila', 'Biblioteci, etajere si vitrine'], raft_perete: ['mobila', 'Rafturi perete si polite'], comoda: ['mobila', 'Comode'],
  lumanare: ['decor', 'Lumanari si candele'], vaza_d: ['decor', 'Vaze si boluri decorative'], oglinda_d: ['decor', 'Oglinzi decorative'], tablou_d: ['decor', 'Tablouri'], ceas: ['decor', 'Ceasuri decorative'], rama_foto: ['decor', 'Rame foto clasice'], paravan: ['decor', 'Pereti despartitori si paravane'], cutie_dep: ['decor', 'Cutii depozitare'],
  hamac: ['gradina', 'Balansoare gradina si hamace'], casuta_gradina: ['gradina', 'Casute de gradina'], lada_gradina: ['gradina', 'Dulapuri si lazi depozitare gradina'], umbrela_d: ['gradina', 'Umbrele terasa si gradina'], gratar: ['gradina', 'Gratare gradina'], masina_tuns: ['gradina', 'Masini de tuns iarba'],
};
export const ALTEX_PRODUCTS = CAT9.map((e) => { const [cat, altex] = ALTEX[e.fam9]; return { cat, shop: 'altex', name: e.name, pret: 'vezi prețul pe Altex', det: `Pe Altex.ro: meniul „${altex}”. Modelul 3D din Planora arată tipul de produs, nu un model anume de pe site.`, link: 'https://altex.ro/', aplica: { item: e.type } }; });
