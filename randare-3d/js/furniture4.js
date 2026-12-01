// Mobilier nou: canapele, fotolii, mese, scaune (modele după magazine reale de mobilă).
// Convenție: origine în centrul bazei, obiectul privește spre +z; w = x, d = z, h = y.
import * as THREE from 'three';
import { M, sbox, pillow, cylinder, ball, lathe, tube, taperLeg, squareLeg, darken } from './realism.js';

const lighter = (hex, k) => '#' + new THREE.Color(hex).lerp(new THREE.Color('#ffffff'), k).getHexString();
const torus = (R, r, mat, x, y, z, rx = Math.PI / 2) => {
  const m = new THREE.Mesh(new THREE.TorusGeometry(R, r, 12, 56), mat); m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = true; return m;
};

// ---------- CANAPELE ----------
// canapea de colț în L (colțar): fundația în L, două șezuturi, spătar pe două laturi
function canapea_colt({ g, w, d, h, c }) {
  const fab = M.fabric(c), dk = M.fabric(darken(c, 0.35)), wood = M.wood('#3b2a1c', 'nuc'), seatY = 0.22, depth = 0.95, arm = 0.14;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(squareLeg(sx * (w / 2 - 0.08), sz * (d / 2 - 0.08), 0.1, 0.035, 0.03, wood));
  g.add(sbox(w, 0.14, depth, 0.03, dk, 0, 0.08, -d / 2 + depth / 2, { seg: 1 }));                // brațul lung
  g.add(sbox(depth, 0.14, d, 0.03, dk, w / 2 - depth / 2, 0.08, 0, { seg: 1 }));                  // brațul scurt (șezlong)
  const iw = w - arm;
  for (let i = 0; i < 3; i++) { const cw = (iw - depth) / 2; if (i < 2) g.add(pillow(cw - 0.01, 0.2, depth - 0.2, fab, -w / 2 + arm + cw * (i + 0.5), seatY, -d / 2 + depth / 2 + 0.08, 0, 0, 0, 0.025)); }
  g.add(pillow(depth - 0.2, 0.2, d - 0.3, fab, w / 2 - depth / 2 + 0.05, seatY, 0.12, 0, 0, 0, 0.025));
  g.add(pillow(depth - 0.2, 0.2, depth - 0.2, fab, w / 2 - depth / 2 + 0.05, seatY, -d / 2 + depth / 2 + 0.08, 0, 0, 0, 0.025));
  g.add(sbox(w, h - 0.14, 0.22, 0.07, fab, 0, 0.14, -d / 2 + 0.11, { seg: 3 }));                  // spătar lung
  g.add(sbox(0.22, h - 0.14, d, 0.07, fab, w / 2 - 0.11, 0.14, 0, { seg: 3 }));                   // spătar pe latura scurtă
  g.add(sbox(arm, 0.5, depth - 0.1, 0.06, fab, -w / 2 + arm / 2, 0.14, -d / 2 + depth / 2 + 0.06, { seg: 3 }));
  const cwn = (iw - depth) / 2;
  for (let i = 0; i < 2; i++) g.add(pillow(cwn * 0.85, 0.42, 0.14, fab, -w / 2 + arm + cwn * (i + 0.5), 0.45, -d / 2 + 0.3, -0.18, 0, 0, 0.04));
  g.add(pillow(0.42, 0.14, 0.42, M.fabric(lighter(c, 0.55)), -w / 2 + 0.45, 0.62, -d / 2 + 0.42, -1.1, 0.1, 0.1, 0.045));
  g.add(pillow(0.38, 0.14, 0.38, M.fabric('#c9a77c'), w / 2 - 0.5, 0.6, -0.35, -1.1, -0.2, 0, 0.045));
}
// chesterfield: spătar și brațe la aceeași înălțime, capitonaj cu nasturi
function canapea_chesterfield({ g, w, d, h, c }) {
  const lea = M.leather(c), wood = M.wood('#2b1c12', 'nuc'), brass = M.brass();
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(cylinder(0.04, 0.03, 0.12, wood, sx * (w / 2 - 0.1), 0, sz * (d / 2 - 0.1), 12));
  g.add(sbox(w, 0.38, d, 0.07, lea, 0, 0.1, 0, { seg: 3 }));
  g.add(sbox(w - 0.36, h - 0.1, 0.24, 0.1, lea, 0, 0.1, -d / 2 + 0.12, { seg: 3 }));
  for (const sx of [-1, 1]) {
    const arm = sbox(0.2, h - 0.34, d - 0.02, 0.07, lea, sx * (w / 2 - 0.1), 0.1, 0, { seg: 3 }); g.add(arm);
    const roll = cylinder(0.12, 0.12, d - 0.12, lea, 0, 0, 0, 20); roll.rotation.x = Math.PI / 2; roll.position.set(sx * (w / 2 - 0.1), h - 0.22, 0); g.add(roll);
  }
  const iw = w - 0.4, n = Math.max(2, Math.round(iw / 0.75));
  for (let i = 0; i < n; i++) g.add(pillow(iw / n - 0.012, 0.15, d - 0.3, lea, -iw / 2 + iw / n * (i + 0.5), 0.46, 0.1, 0, 0, 0, 0.03));
  for (let i = 0; i < 6; i++) for (let k = 0; k < 3; k++) g.add(ball(0.013, brass, -iw / 2 + (i + 0.5) * iw / 6, 0.33 + k * 0.13, -d / 2 + 0.25, 1, 1, 0.8));
  for (let i = 0; i < 4; i++) g.add(ball(0.013, brass, -w / 2 + 0.32 + 0.0, 0.4 + (i % 2) * 0.16, 0.2 - i * 0.2, 1, 1, 1));
}
// scandinavă: șezut subțire, picioare conice din stejar, brațe slabe
function canapea_scandi({ g, w, d, h, c }) {
  const fab = M.fabric(c), wood = M.wood('#c79a63', 'stejar'), seatY = 0.28;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(taperLeg(sx * (w / 2 - 0.1), sz * (d / 2 - 0.1), seatY - 0.04, 0.028, 0.016, wood, sx * 0.1, sz * 0.12));
  g.add(sbox(w - 0.04, 0.1, d - 0.04, 0.04, M.fabric(darken(c, 0.25)), 0, seatY - 0.12, 0, { seg: 2 }));
  const n = w > 1.8 ? 3 : 2, iw = w - 0.2, cw = iw / n;
  for (let i = 0; i < n; i++) {
    g.add(pillow(cw - 0.01, 0.16, d - 0.28, fab, -iw / 2 + cw * (i + 0.5), seatY - 0.06, 0.07, 0, 0, 0, 0.03));
    g.add(pillow(cw - 0.01, h - seatY - 0.06, 0.14, fab, -iw / 2 + cw * (i + 0.5), seatY + 0.04, -d / 2 + 0.2, -0.16, 0, 0, 0.035));
  }
  for (const sx of [-1, 1]) { g.add(sbox(0.1, 0.1, d - 0.1, 0.04, fab, sx * (w / 2 - 0.05), seatY - 0.02, 0, { seg: 2 })); g.add(sbox(0.05, 0.26, 0.05, 0.015, wood, sx * (w / 2 - 0.05), 0.0, d / 2 - 0.12, { seg: 1 })); g.add(sbox(0.05, 0.26, 0.05, 0.015, wood, sx * (w / 2 - 0.05), 0.0, -d / 2 + 0.12, { seg: 1 })); }
  g.add(pillow(0.42, 0.12, 0.42, M.fabric('#d6b45a'), -w / 2 + 0.42, seatY + 0.1, -d / 2 + 0.32, -1.0, 0.1, 0.08, 0.04));
  g.add(pillow(0.4, 0.12, 0.4, M.fabric('#5d7a6a'), w / 2 - 0.42, seatY + 0.1, -d / 2 + 0.32, -1.0, -0.1, -0.05, 0.04));
}
// modulară: trei module joase fără brațe, cu bază neagră
function canapea_modulara({ g, w, d, h, c }) {
  const fab = M.fabric(c, { roughness: 1 }), n = 3, mw = w / n;
  g.add(sbox(w - 0.08, 0.05, d - 0.1, 0.02, M.blackMetal(), 0, 0, 0, { seg: 1 }));
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + mw * (i + 0.5);
    g.add(sbox(mw - 0.012, 0.3, d, 0.12, fab, x, 0.05, 0, { seg: 4, puff: 0.03 }));
    g.add(sbox(mw - 0.012, h - 0.3, 0.26, 0.12, fab, x, 0.3, -d / 2 + 0.15, { seg: 4, puff: 0.03 }));
  }
  g.add(pillow(0.5, 0.14, 0.5, M.fabric(lighter(c, 0.4)), -w / 2 + 0.4, 0.46, -d / 2 + 0.42, -1.05, 0.05, 0.05, 0.05));
  g.add(pillow(0.5, 0.14, 0.5, M.fabric(darken(c, 0.2)), w / 2 - 0.4, 0.46, -d / 2 + 0.42, -1.05, -0.05, -0.05, 0.05));
}
// 2 locuri (loveseat) cu perne rotunjite și picioare metalice
function canapea_2loc({ g, w, d, h, c }) {
  const fab = M.velvet(c), met = M.brass(), seatY = 0.26;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(taperLeg(sx * (w / 2 - 0.1), sz * (d / 2 - 0.1), seatY - 0.04, 0.016, 0.01, met, sx * 0.05, sz * 0.05));
  g.add(sbox(w, 0.2, d, 0.07, fab, 0, seatY - 0.12, 0, { seg: 3 }));
  g.add(sbox(w, h - seatY + 0.1, 0.2, 0.09, fab, 0, seatY - 0.1, -d / 2 + 0.1, { seg: 3 }));
  for (const sx of [-1, 1]) g.add(sbox(0.17, 0.32, d - 0.02, 0.08, fab, sx * (w / 2 - 0.085), seatY - 0.1, 0, { seg: 3 }));
  const iw = w - 0.34;
  for (let i = 0; i < 2; i++) g.add(pillow(iw / 2 - 0.01, 0.16, d - 0.3, fab, -iw / 2 + iw / 4 + i * iw / 2, seatY + 0.0, 0.07, 0, 0, 0, 0.03));
  g.add(pillow(0.4, 0.12, 0.4, M.velvet(lighter(c, 0.5)), -iw / 2 + 0.18, seatY + 0.2, -d / 2 + 0.3, -1.1, 0.12, 0.06, 0.04));
}

// ---------- FOTOLII ----------
function fotoliu_wing({ g, w, d, h, c }) {
  const fab = M.fabric(c), wood = M.wood('#4a2f1b', 'nuc'), seatY = 0.32;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(taperLeg(sx * (w / 2 - 0.1), sz * (d / 2 - 0.1), seatY, 0.026, 0.016, wood, sx * 0.08, sz * 0.08));
  g.add(sbox(w - 0.04, 0.14, d - 0.04, 0.04, M.fabric(darken(c, 0.3)), 0, seatY - 0.08, 0, { seg: 2 }));
  g.add(sbox(w - 0.3, h - seatY, 0.22, 0.1, fab, 0, seatY - 0.04, -d / 2 + 0.11, { seg: 3 }));                // spătar înalt
  for (const sx of [-1, 1]) { g.add(sbox(0.18, h - seatY - 0.15, d * 0.6, 0.08, fab, sx * (w / 2 - 0.09), seatY - 0.04, -d * 0.2, { seg: 3 })); g.add(sbox(0.16, 0.3, d - 0.04, 0.07, fab, sx * (w / 2 - 0.08), seatY - 0.04, 0, { seg: 3 })); }
  g.add(pillow(w - 0.4, 0.16, d - 0.3, fab, 0, seatY + 0.02, 0.06, 0, 0, 0, 0.03));
}
function fotoliu_scoica({ g, w, d, h, c }) {
  const fab = M.velvet(c), br = M.brass();
  g.add(cylinder(0.3, 0.3, 0.03, br, 0, 0, 0, 36)); g.add(cylinder(0.04, 0.04, 0.26, br, 0, 0.03, 0, 14));
  const shell = lathe([[0.001, 0.0], [0.28, 0.02], [0.42, 0.18], [0.45, 0.4], [0.42, 0.5], [0.4, 0.5], [0.38, 0.4], [0.34, 0.18], [0.001, 0.08]], new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.75, sheen: 1, sheenColor: lighter(c, 0.5), side: THREE.DoubleSide }), 0, 0.26, 0, 40);
  shell.scale.set(w / 0.9, 1, d / 0.9); g.add(shell);
  g.add(sbox(w * 0.9, h - 0.46, 0.22, 0.1, fab, 0, 0.42, -d * 0.36, { seg: 4 }));
  g.add(pillow(w * 0.55, 0.12, d * 0.5, fab, 0, 0.44, 0.04, 0, 0, 0, 0.04));
}
function fotoliu_scandi({ g, w, d, h, c }) {
  const wood = M.wood('#c79a63', 'stejar'), fab = M.fabric(c), seatY = 0.4;
  for (const sx of [-1, 1]) {
    g.add(sbox(0.045, 0.045, d, 0.01, wood, sx * (w / 2 - 0.03), seatY - 0.05, 0, { seg: 1 }));
    g.add(sbox(0.045, seatY + 0.2, 0.045, 0.01, wood, sx * (w / 2 - 0.03), 0, d / 2 - 0.05, { seg: 1 }));
    g.add(sbox(0.045, h, 0.045, 0.01, wood, sx * (w / 2 - 0.03), 0, -d / 2 + 0.05, { seg: 1 })); g.add(sbox(0.06, 0.04, d * 0.65, 0.01, wood, sx * (w / 2 - 0.03), seatY + 0.2, 0.02, { seg: 1 }));
  }
  g.add(pillow(w - 0.16, 0.12, d - 0.22, fab, 0, seatY - 0.04, 0.03, 0, 0, 0, 0.03));
  const bk = pillow(w - 0.16, 0.36, 0.1, fab, 0, seatY + 0.14, -d / 2 + 0.17, -0.36, 0, 0, 0.03); g.add(bk);
}
function fotoliu_club({ g, w, d, h, c }) {
  const lea = M.leather(c), wood = M.wood('#2b1c12', 'nuc');
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(cylinder(0.03, 0.022, 0.1, wood, sx * (w / 2 - 0.1), 0, sz * (d / 2 - 0.1), 10));
  g.add(sbox(w, 0.36, d, 0.1, lea, 0, 0.1, 0, { seg: 4 }));
  g.add(sbox(w - 0.22, h - 0.1, 0.24, 0.12, lea, 0, 0.1, -d / 2 + 0.12, { seg: 4 }));
  for (const sx of [-1, 1]) g.add(sbox(0.2, 0.52, d - 0.04, 0.09, lea, sx * (w / 2 - 0.1), 0.1, 0.0, { seg: 4 }));
  g.add(pillow(w - 0.42, 0.16, d - 0.34, lea, 0, 0.46, 0.08, 0, 0, 0, 0.04));
}

// ---------- MESE ----------
function masa_rotunda({ g, w, d, h, c, c2 }) {
  const top = M.wood(c, 'stejar'), base = M.wood(c2 || c, 'stejar');
  const t = cylinder(w / 2, w / 2, 0.04, top, 0, h - 0.04, 0, 56); g.add(t);
  g.add(cylinder(0.1, 0.12, h - 0.04, base, 0, 0.03, 0, 28)); g.add(cylinder(0.3, 0.32, 0.03, base, 0, 0, 0, 36));
  g.add(cylinder(0.18, 0.12, 0.08, base, 0, h - 0.12, 0, 28));
  void d;
}
function masa_ovala({ g, w, d, h, c, c2 }) {
  const top = M.wood(c, 'stejar'), leg = M.wood(c2 || c, 'stejar');
  const t = cylinder(0.5, 0.5, 0.04, top, 0, h - 0.04, 0, 56); t.scale.set(w, 1, d); g.add(t);
  for (const sx of [-1, 1]) { g.add(sbox(0.06, h - 0.04, d * 0.5, 0.02, leg, sx * w * 0.28, 0, 0, { seg: 1 })); g.add(sbox(0.5, 0.05, 0.08, 0.015, leg, sx * w * 0.28, 0, d * 0.22, { seg: 1 })); g.add(sbox(0.5, 0.05, 0.08, 0.015, leg, sx * w * 0.28, 0, -d * 0.22, { seg: 1 })); }
  g.add(sbox(w * 0.56, 0.05, 0.05, 0.01, leg, 0, h - 0.1, 0, { seg: 1 }));
}
function masa_industrial({ g, w, d, h, c, c2 }) {
  const top = M.wood(c, 'stejar'), met = M.blackMetal({ color: c2 || '#1d1e21' });
  g.add(sbox(w, 0.05, d, 0.008, top, 0, h - 0.05, 0, { seg: 1 }));
  const n = Math.round(d / 0.14); for (let i = 1; i < n; i++) g.add(sbox(w - 0.01, 0.052, 0.003, 0.0, M.matte('#2a1f16'), 0, h - 0.051, -d / 2 + i * d / n, { seg: 1 }));
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) g.add(sbox(0.05, h - 0.05, 0.05, 0.004, met, sx * (w / 2 - 0.1), 0, sz * (d / 2 - 0.1), { seg: 1 }));
    g.add(sbox(0.04, 0.04, d - 0.2, 0.004, met, sx * (w / 2 - 0.1), h - 0.1, 0, { seg: 1 })); g.add(sbox(0.03, 0.03, d - 0.2, 0.004, met, sx * (w / 2 - 0.1), 0.25, 0, { seg: 1 }));
  }
  g.add(sbox(w - 0.2, 0.03, 0.03, 0.004, met, 0, 0.25, 0, { seg: 1 }));
}
function masa_sticla({ g, w, d, h, c, c2 }) {
  const gl = M.glass('#d8ecf2', { opacity: 0.3 }), met = M.chrome(), leg = M.blackMetal({ color: c2 || '#1d1e21' });
  g.add(sbox(w, 0.012, d, 0.004, gl, 0, h - 0.012, 0, { seg: 1 }));
  for (const sx of [-1, 1]) { g.add(sbox(0.06, 0.04, d * 0.7, 0.01, leg, sx * (w / 2 - 0.3), h - 0.056, 0, { seg: 1 })); for (const sz of [-1, 1]) { const l = cylinder(0.025, 0.02, h - 0.012, leg, sx * (w / 2 - 0.3), 0, sz * d * 0.32, 14); l.rotation.z = sx * 0.08; g.add(l); } }
  g.add(cylinder(0.012, 0.012, 0.01, met, 0, h - 0.024, 0, 8)); void c;
}
function masa_marmura({ g, w, d, h, c, c2 }) {
  const top = M.marble(c || '#ffffff'), base = M.brass({ color: c2 || '#c9a45c' });
  const t = cylinder(0.5, 0.5, 0.03, top, 0, h - 0.03, 0, 56); t.scale.set(w, 1, d); g.add(t);
  const prof = [[0.001, 0.0], [0.3, 0.0], [0.31, 0.03], [0.1, 0.1], [0.07, 0.4], [0.1, h - 0.1], [0.2, h - 0.04], [0.2, h - 0.03], [0.001, h - 0.03]];
  const col = lathe(prof, base, 0, 0, 0, 36); g.add(col);
}
function masuta_sticla({ g, w, d, h, c }) {
  const gl = M.glass('#d8ecf2', { opacity: 0.32 }), fr = M.blackMetal({ color: c || '#1d1e21' });
  g.add(sbox(w, 0.012, d, 0.004, gl, 0, h - 0.012, 0, { seg: 1 })); g.add(sbox(w - 0.1, 0.012, d - 0.1, 0.004, gl, 0, 0.12, 0, { seg: 1 }));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(sbox(0.03, h, 0.03, 0.004, fr, sx * (w / 2 - 0.03), 0, sz * (d / 2 - 0.03), { seg: 1 }));
  for (const y of [h - 0.03, 0.1]) for (const sz of [-1, 1]) g.add(sbox(w - 0.03, 0.025, 0.025, 0.004, fr, 0, y, sz * (d / 2 - 0.03), { seg: 1 }));
}
function masuta_nesting({ g, w, d, h, c, c2 }) {
  const a = M.wood(c, 'stejar'), b = M.blackMetal({ color: c2 || '#1d1e21' });
  const t1 = cylinder(w * 0.5, w * 0.5, 0.025, a, 0, h - 0.025, -d * 0.18, 44); g.add(t1);
  for (const [sx, sz] of [[-1, -1], [1, -1], [0, 1]]) { const l = cylinder(0.012, 0.012, h - 0.025, b, sx * w * 0.3, 0, -d * 0.18 + sz * w * 0.3, 8); g.add(l); }
  const t2 = cylinder(w * 0.36, w * 0.36, 0.025, M.matte(c2 || '#1d1e21'), w * 0.22, h * 0.62 - 0.025, d * 0.2, 40); g.add(t2);
  for (const [sx, sz] of [[-1, -1], [1, -1], [0, 1]]) g.add(cylinder(0.01, 0.01, h * 0.62 - 0.025, b, w * 0.22 + sx * w * 0.22, 0, d * 0.2 + sz * w * 0.22, 8));
}
function masuta_cub({ g, w, d, h, c }) {
  const m = M.lacquer(c, { roughness: 0.4 });
  g.add(sbox(w, h, d, 0.012, m, 0, 0, 0, { seg: 2 })); g.add(sbox(w - 0.1, h - 0.1, 0.01, 0.004, M.matte(darken(c, 0.4)), 0, 0.05, d / 2 + 0.0, { seg: 1 }));
  g.add(sbox(w - 0.14, 0.012, d - 0.14, 0.003, M.fabric(darken(c, 0.2)), 0, h - 0.0, 0, { seg: 1 }));
}
function masuta_marmura_ovala({ g, w, d, h, c, c2 }) {
  const top = M.marble(c || '#ffffff'), leg = M.blackMetal({ color: c2 || '#1d1e21' });
  const t = cylinder(0.5, 0.5, 0.03, top, 0, h - 0.03, 0, 56); t.scale.set(w, 1, d); g.add(t);
  for (const sx of [-1, 1]) { g.add(sbox(0.025, h - 0.03, d * 0.6, 0.006, leg, sx * w * 0.3, 0, 0, { seg: 1 })); g.add(sbox(0.2, 0.025, 0.025, 0.006, leg, sx * w * 0.3, 0, d * 0.28, { seg: 1 })); g.add(sbox(0.2, 0.025, 0.025, 0.006, leg, sx * w * 0.3, 0, -d * 0.28, { seg: 1 })); }
}

// ---------- SCAUNE ----------
function scaun_eames({ g, w, d, h, c, c2 }) {
  const shell = new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.4, clearcoat: 0.35 }), wood = M.wood(c2 || '#c79a63', 'stejar'), met = M.blackMetal(), seat = 0.45;
  const bowl = lathe([[0.001, 0.0], [0.19, 0.0], [0.23, 0.04], [0.23, 0.1], [0.22, 0.12], [0.2, 0.06], [0.001, 0.04]], new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.4, clearcoat: 0.35, side: THREE.DoubleSide }), 0, seat - 0.05, 0, 36); bowl.scale.set(w / 0.46, 1, d / 0.5); g.add(bowl);
  g.add(sbox(w - 0.04, 0.2, 0.04, 0.05, shell, 0, seat + 0.0, -d / 2 + 0.04, { seg: 2 })); g.add(sbox(w - 0.1, 0.07, 0.1, 0.03, shell, 0, seat - 0.05, -d / 2 + 0.05, { seg: 1 }));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const l = cylinder(0.012, 0.009, seat - 0.04, wood, sx * (w / 2 - 0.08), 0.0, sz * (d / 2 - 0.08), 8); l.rotation.z = sx * 0.12; l.rotation.x = -sz * 0.1; g.add(l); }
  for (const sx of [-1, 1]) g.add(sbox(0.012, 0.012, d - 0.16, 0.003, met, sx * (w / 2 - 0.1), seat - 0.12, 0, { seg: 1 }));
  void h;
}
function scaun_industrial({ g, w, d, h, c, c2 }) {
  const met = M.blackMetal({ color: c2 || '#2a2c30' }), wood = M.wood(c, 'stejar'), seat = 0.46;
  g.add(sbox(w, 0.035, d, 0.01, wood, 0, seat - 0.035, 0, { seg: 1 }));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(sbox(0.03, seat - 0.035, 0.03, 0.004, met, sx * (w / 2 - 0.03), 0, sz * (d / 2 - 0.03), { seg: 1 }));
  for (const sx of [-1, 1]) g.add(sbox(0.02, 0.02, d - 0.06, 0.003, met, sx * (w / 2 - 0.03), 0.2, 0, { seg: 1 }));
  for (const sz of [-1, 1]) g.add(sbox(w - 0.06, 0.02, 0.02, 0.003, met, 0, 0.2, sz * (d / 2 - 0.03), { seg: 1 }));
  for (const sx of [-1, 1]) g.add(sbox(0.03, h - seat, 0.03, 0.004, met, sx * (w / 2 - 0.03), seat, -d / 2 + 0.03, { seg: 1 }));
  g.add(sbox(w - 0.06, 0.16, 0.025, 0.006, wood, 0, seat + 0.18, -d / 2 + 0.03, { seg: 1 })); g.add(sbox(w - 0.06, 0.12, 0.025, 0.006, wood, 0, seat + 0.02, -d / 2 + 0.03, { seg: 1 }));
}
function scaun_cantilever({ g, w, d, h, c }) {
  const cr = M.chrome(), fab = M.leather(c), seat = 0.46;
  for (const sx of [-1, 1]) {
    g.add(tube([[sx * (w / 2 - 0.04), 0.0, d / 2 - 0.04], [sx * (w / 2 - 0.04), 0.0, -d / 2 + 0.08], [sx * (w / 2 - 0.04), 0.06, -d / 2 + 0.15]], 0.012, cr, 0, 0, 0, 16, 8));
    g.add(tube([[sx * (w / 2 - 0.04), 0.0, d / 2 - 0.04], [sx * (w / 2 - 0.04), seat - 0.04, d / 2 - 0.1], [sx * (w / 2 - 0.04), seat - 0.04, -d / 2 + 0.1], [sx * (w / 2 - 0.04), h - 0.1, -d / 2 + 0.08]], 0.012, cr, 0, 0, 0, 24, 8));
  }
  g.add(pillow(w - 0.06, 0.05, d - 0.06, fab, 0, seat - 0.05, 0, 0, 0, 0, 0.02)); g.add(pillow(w - 0.06, 0.34, 0.04, fab, 0, seat + 0.06, -d / 2 + 0.07, -0.12, 0, 0, 0.02));
}
function scaun_thonet({ g, w, d, h, c }) {
  const wood = M.wood(c || '#3b2a1c', 'nuc', { roughness: 0.4 }), seat = 0.46;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(taperLeg(sx * (w / 2 - 0.05), sz * (d / 2 - 0.05), seat, 0.015, 0.011, wood, sx * 0.03, sz * 0.03));
  g.add(torus(w / 2 - 0.02, 0.012, wood, 0, seat - 0.12, 0, Math.PI / 2)); g.add(torus(w / 2 - 0.01, 0.014, wood, 0, seat - 0.02, 0, Math.PI / 2));
  g.add(cylinder(w / 2 - 0.03, w / 2 - 0.03, 0.02, M.wood('#b07a45', 'stejar'), 0, seat - 0.03, 0, 30));
  for (const sx of [-1, 1]) g.add(tube([[sx * (w / 2 - 0.06), seat, -d / 2 + 0.05], [sx * (w / 2 - 0.07), seat + 0.25, -d / 2 + 0.06], [sx * (w / 2 - 0.14), h - 0.08, -d / 2 + 0.08]], 0.011, wood, 0, 0, 0, 20, 8));
  g.add(tube([[-(w / 2 - 0.14), h - 0.08, -d / 2 + 0.08], [-(w / 2 - 0.2), h - 0.02, -d / 2 + 0.1], [(w / 2 - 0.2), h - 0.02, -d / 2 + 0.1], [(w / 2 - 0.14), h - 0.08, -d / 2 + 0.08]], 0.011, wood, 0, 0, 0, 24, 8));
}
function taburet_lemn({ g, w, d, h, c }) {
  const wood = M.wood(c, 'stejar');
  g.add(cylinder(w / 2, w / 2, 0.035, wood, 0, h - 0.035, 0, 36));
  for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3, l = taperLeg(Math.cos(a) * w * 0.3, Math.sin(a) * w * 0.3, h - 0.035, 0.022, 0.014, wood, Math.cos(a) * 0.1, Math.sin(a) * 0.1); g.add(l); }
  void d;
}
function scaun_windsor({ g, w, d, h, c, c2 }) {
  const wood = M.wood(c2 || '#c79a63', 'stejar'), seat = M.wood(c || '#b07a45', 'stejar'), sh = 0.46;
  const s = cylinder(0.5, 0.5, 0.035, seat, 0, sh - 0.035, 0, 36); s.scale.set(w, 1, d); g.add(s);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(taperLeg(sx * (w / 2 - 0.08), sz * (d / 2 - 0.08), sh - 0.035, 0.018, 0.012, wood, sx * 0.08, sz * 0.08));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.014, 8, 30, Math.PI), wood); ring.rotation.x = -Math.PI / 2; ring.scale.set(w - 0.1, d - 0.1, 1); ring.position.set(0, h - 0.03, 0); ring.castShadow = true; g.add(ring);
  for (let i = 0; i < 7; i++) { const a = -1.3 + i * 2.6 / 6; g.add(cylinder(0.008, 0.008, h - sh - 0.04, wood, Math.sin(a) * (w / 2 - 0.05), sh, -Math.cos(a) * (d / 2 - 0.05), 6)); }
}

export const FURN4 = {
  canapea_colt, canapea_chesterfield, canapea_scandi, canapea_modulara, canapea_2loc,
  fotoliu_wing, fotoliu_scoica, fotoliu_scandi, fotoliu_club,
  masa_rotunda, masa_ovala, masa_industrial, masa_sticla, masa_marmura,
  masuta_sticla, masuta_nesting, masuta_cub, masuta_marmura_ovala,
  scaun_eames, scaun_industrial, scaun_cantilever, scaun_thonet, taburet_lemn, scaun_windsor,
};
void ball;
