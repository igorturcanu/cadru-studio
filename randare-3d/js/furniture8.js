// Saune, coloană mașină de spălat + uscător, dulap de baie, oglinzi LED mari, chiuvetă de bucătărie din granit,
// cabină de duș cu hidromasaj. Aceeași convenție ca în furniture.js: origine în centrul bazei, obiectul privește spre +z.
import * as THREE from 'three';
import { M, sbox, cylinder } from './realism.js';

const wood = (c) => M.wood(c || '#c99a62', 'stejar');

// saună de interior (tip HOME DELUXE Sahara / Omaha): lemn de hemlock, față din sticlă securizată, două bănci, sobă, lumină caldă
function sauna_interior({ g, w, d, h, c }) {
  const W = wood(c), dark = wood('#8a6440'), t = 0.045;
  g.add(sbox(w, h, t, 0.005, W, 0, 0, -d / 2 + t / 2, { seg: 1 }));                         // spate
  for (const sx of [-1, 1]) g.add(sbox(t, h, d, 0.005, W, sx * (w / 2 - t / 2), 0, 0, { seg: 1 })); // laterale
  g.add(sbox(w, t, d, 0.005, W, 0, h - t, 0, { seg: 1 }));                                   // tavan
  g.add(sbox(w, 0.04, d, 0.005, dark, 0, 0, 0, { seg: 1 }));                                 // podea
  // fața: sticlă securizată fumurie cu ușă și mâner lung de lemn
  const glass = M.glass('#3b3127', { opacity: 0.38 });
  g.add(sbox(w - 2 * t, h - t - 0.04, 0.008, 0.002, glass, 0, 0.04, d / 2 - 0.01, { seg: 1 }));
  g.add(sbox(0.03, 0.7, 0.04, 0.01, dark, w * 0.18, 0.75, d / 2 + 0.02, { seg: 1 }));
  // bănci pe două niveluri, din șipci
  for (const [bh, bd] of [[0.45, d * 0.42], [0.85, d * 0.32]]) for (let i = 0; i < 5; i++) g.add(sbox(w - 2 * t - 0.02, 0.025, bd / 5 - 0.01, 0.003, W, 0, bh, -d / 2 + t + (i + 0.5) * bd / 5, { seg: 1 }));
  // soba electrică cu pietre și spătare de lemn
  g.add(sbox(0.3, 0.45, 0.22, 0.01, M.blackMetal(), -w / 2 + t + 0.2, 0.04, d / 2 - 0.2, { seg: 1 }));
  for (let i = 0; i < 9; i++) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.035 + (i % 3) * 0.008, 8, 6), M.matte('#6b6862')); s.position.set(-w / 2 + t + 0.12 + (i % 3) * 0.08, 0.51, d / 2 - 0.27 + Math.floor(i / 3) * 0.06); g.add(s); }
  const led = new THREE.Mesh(new THREE.BoxGeometry(w - 0.2, 0.02, 0.02), new THREE.MeshStandardMaterial({ color: '#ffcf8a', emissive: '#ffb45a', emissiveIntensity: 1.6 }));
  led.position.set(0, h - 0.12, -d / 2 + 0.06); g.add(led);
}
// saună neagră compactă (tip Nero): același interior, ramă neagră
function sauna_neagra(ctx) { sauna_interior({ ...ctx, c: ctx.c || '#2a2623' }); }

// saună de grădină tip butoi (tip HOME DELUXE Lahti): doage de lemn, capete rotunde, ușă de sticlă, acoperiș cu șindrilă
function sauna_butoi({ g, w, d, h, c }) {
  const W = wood(c || '#b7864f'), R = Math.min(w, h) / 2 - 0.02, L = d;
  const n = 28;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2; if (Math.sin(a) < -0.85) continue;
    const s = new THREE.Mesh(new THREE.BoxGeometry(2 * R * Math.sin(Math.PI / n) + 0.004, 0.045, L), W);
    s.position.set(Math.cos(a) * R, R + Math.sin(a) * R + 0.1, 0); s.rotation.z = a + Math.PI / 2; s.castShadow = true; g.add(s);
  }
  for (const sz of [-1, 1]) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.03, R + 0.03, 0.05, 32), wood('#9c6f3e')); cap.rotation.x = Math.PI / 2; cap.position.set(0, R + 0.1, sz * (L / 2)); g.add(cap);
    for (const ry of [0.25, 1.75]) g.add(sbox(w * 0.85, 0.12, 0.12, 0.01, wood('#7d5a33'), 0, 0, sz * (L / 2 - ry * L / 4 * 0 - 0.2), { seg: 1 }));
  }
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.5, 0.02), M.glass('#3b3127', { opacity: 0.45 })); door.position.set(0, R + 0.0, L / 2 + 0.03); g.add(door);
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.1, R + 0.1, L + 0.2, 32, 1, true, -Math.PI / 2.6, Math.PI / 1.3), M.matte('#3b3f45', { side: THREE.DoubleSide }));
  roof.rotation.x = Math.PI / 2; roof.rotation.y = Math.PI; roof.position.set(0, R + 0.1, 0); g.add(roof);
  const chim = cylinder(0.06, 0.06, 0.6, M.blackMetal(), 0, 0, 0, 16); chim.position.set(R * 0.4, 2 * R + 0.35, -L * 0.3); g.add(chim);
}

// coloană: uscător deasupra mașinii de spălat, cu kit de suprapunere
function coloana_spalat({ g, w, d, h, c }) {
  const body = M.lacquer(c || '#f2f2f0', { roughness: 0.3 }), hh = (h - 0.03) / 2, f = d / 2 + 0.002;
  for (const [y0, kind] of [[0, 'spalat'], [hh + 0.03, 'uscator']]) {
    g.add(sbox(w, hh, d, 0.02, body, 0, y0, 0, { seg: 2 }));
    g.add(sbox(w - 0.06, 0.1, 0.006, 0.003, M.matte('#2a2d31'), 0, y0 + hh - 0.14, f, { seg: 1 }));
    const dr = cylinder(0.19, 0.19, 0.02, M.chrome(), 0, 0, 0, 40); dr.rotation.x = Math.PI / 2; dr.position.set(0, y0 + hh * 0.42, f + 0.008); g.add(dr);
    const gl = cylinder(0.155, 0.155, 0.03, M.glass(kind === 'spalat' ? '#27343c' : '#3a3a3a', { opacity: 0.8 }), 0, 0, 0, 40); gl.rotation.x = Math.PI / 2; gl.position.set(0, y0 + hh * 0.42, f + 0.02); g.add(gl);
  }
  g.add(sbox(w, 0.03, d, 0.005, M.matte('#d9d9d6'), 0, hh, 0, { seg: 1 }));
}

// dulap de baie suspendat, fără mânere, cu sertar soft-close (tip Oristo Siena 120 cm)
function dulap_baie({ g, w, d, h, c }) {
  const m = M.lacquer(c || '#8f9296', { roughness: 0.4 });
  g.add(sbox(w, h, d, 0.01, m, 0, 0, 0, { seg: 2 }));
  g.add(sbox(w - 0.02, 0.012, 0.004, 0.002, M.matte('#2a2a2a'), 0, h - 0.04, d / 2, { seg: 1 })); // canal de prindere
  const top = sbox(w + 0.004, 0.02, d + 0.004, 0.004, M.lacquer('#f4f4f2', { roughness: 0.15 }), 0, h, 0, { seg: 1 }); g.add(top);
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.17, 0.1, 32), M.lacquer('#fbfbfa', { roughness: 0.1 })); bowl.position.set(0, h - 0.02, 0.02); g.add(bowl);
  const tap = cylinder(0.018, 0.018, 0.22, M.chrome(), 0, h + 0.11, -d / 2 + 0.08, 14); g.add(tap);
}

// oglindă mare cu LED pe contur (tip Reyze Salono, cu dezaburire)
function oglinda_led_mare({ g, w, h, it }) {
  const shape = (it && it.variant) || 'semioval', r = Math.min(w, h) / 2;
  const s = new THREE.Shape();
  if (shape === 'dreptunghi') { s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h); s.lineTo(-w / 2, h); }
  else { s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h - w / 2); s.absarc(0, h - w / 2, w / 2, 0, Math.PI, false); s.lineTo(-w / 2, 0); }
  void r;
  const glow = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: '#fff2d6', emissive: '#ffe3ad', emissiveIntensity: 1.2 }));
  glow.scale.set(1.0, 1.0, 1); g.add(glow);
  const mirror = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: false }), M.mirror ? M.mirror() : M.chrome());
  mirror.scale.set((w - 0.05) / w, (h - 0.05) / h, 1); mirror.position.set(0, 0.025, 0.012); g.add(mirror);
}

// chiuvetă de bucătărie din compozit granit cu baterie (se pune pe blat)
function chiuveta_granit({ g, w, d, c }) {
  const m = M.matte(c || '#1f2022', { roughness: 0.55 });
  g.add(sbox(w, 0.012, d, 0.01, m, 0, 0, 0, { seg: 1 }));
  const bowl = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, 0.006, d * 0.78), M.matte('#111214', { roughness: 0.7 })); bowl.position.set(-w * 0.15, 0.013, 0.01); g.add(bowl);
  for (let i = 0; i < 6; i++) g.add(sbox(w * 0.22, 0.004, 0.012, 0.002, M.matte('#2b2c2f'), w * 0.33, 0.012, -d * 0.3 + i * d * 0.12, { seg: 1 })); // picurător
  const tap = cylinder(0.02, 0.02, 0.32, M.chrome(), 0, 0.16, -d / 2 + 0.06, 16); g.add(tap);
  const sp = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.012, 8, 24, Math.PI), M.chrome()); sp.position.set(0, 0.32, -d / 2 + 0.17); sp.rotation.y = Math.PI / 2; g.add(sp);
}

// cabină de duș cu hidromasaj: cadă de duș, pereți de sticlă, coloană cu duze și pară mare
function dus_hidromasaj({ g, w, d, h, c }) {
  g.add(sbox(w, 0.2, d, 0.03, M.lacquer(c || '#f7f7f5', { roughness: 0.2 }), 0, 0, 0, { seg: 2 }));
  const gl = M.glass('#d8ecf2', { opacity: 0.25 });
  for (const sx of [-1, 1]) g.add(sbox(0.008, h - 0.2, d, 0.002, gl, sx * (w / 2 - 0.004), 0.2, 0, { seg: 1 }));
  g.add(sbox(w, h - 0.2, 0.008, 0.002, gl, 0, 0.2, d / 2 - 0.004, { seg: 1 }));
  g.add(sbox(w * 0.32, h - 0.35, 0.06, 0.02, M.matte('#2a2d31', { roughness: 0.3 }), 0, 0.3, -d / 2 + 0.04, { seg: 2 }));
  for (let i = 0; i < 6; i++) { const j = cylinder(0.015, 0.015, 0.02, M.chrome(), 0, 0, 0, 10); j.rotation.x = Math.PI / 2; j.position.set((i % 2 ? 1 : -1) * w * 0.08, 0.6 + Math.floor(i / 2) * 0.3, -d / 2 + 0.08); g.add(j); }
  const head = cylinder(0.12, 0.12, 0.015, M.chrome(), 0, 0, 0, 30); head.position.set(0, h - 0.1, -d / 2 + 0.2); g.add(head);
}

export const FURN8 = { sauna_interior, sauna_neagra, sauna_butoi, coloana_spalat, dulap_baie, oglinda_led_mare, chiuveta_granit, dus_hidromasaj };
