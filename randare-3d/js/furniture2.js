// Piese noi inspirate din referințe (scaune de designer, lumini, oglinzi, ergonomie bucătărie/baie).
// Aceeași convenție ca în furniture.js: origine în centrul bazei, obiectul privește spre +z.
import * as THREE from 'three';
import { M, sbox, pillow, cylinder, ball, lathe, tube, taperLeg, darken } from './realism.js';

const torus = (R, r, mat, x, y, z, rx = Math.PI / 2) => {
  const m = new THREE.Mesh(new THREE.TorusGeometry(R, r, 12, 56), mat); m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = true; return m;
};

// fotoliu rotund de designer, din stofă bouclé
function fotoliu_bucle({ g, w, d, h, c }) {
  const fab = M.fabric(c, { roughness: 1 });
  g.add(sbox(w * 0.8, 0.1, d * 0.8, 0.045, M.blackMetal(), 0, 0.0, 0, { seg: 3 }));
  g.add(sbox(w, 0.34, d, 0.17, fab, 0, 0.06, 0, { seg: 5 }));                                   // bază rotunjită
  g.add(sbox(w, h - 0.3, d * 0.34, 0.17, fab, 0, 0.3, -d * 0.33, { seg: 5, puff: 0.03 }));       // spătar înalt, curbat
  for (const sx of [-1, 1]) g.add(sbox(w * 0.2, 0.46, d * 0.7, 0.09, fab, sx * (w / 2 - w * 0.1), 0.3, 0.05, { seg: 5, puff: 0.02 }));
  g.add(pillow(w * 0.55, 0.16, d * 0.5, fab, 0, 0.4, 0.1, 0, 0, 0, 0.04));                       // pernă de șezut
}

// canapea curbată din bouclé, joasă
function canapea_curba({ g, w, d, h, c }) {
  const fab = M.fabric(c, { roughness: 1 });
  g.add(sbox(w - 0.1, 0.07, d - 0.2, 0.03, M.blackMetal(), 0, 0.0, 0, { seg: 1 }));
  g.add(sbox(w, 0.4, d, 0.2, fab, 0, 0.07, 0, { seg: 5 }));
  g.add(sbox(w, h - 0.3, d * 0.34, 0.17, fab, 0, 0.3, -d * 0.33, { seg: 5, puff: 0.025 }));
  for (const sx of [-1, 1]) g.add(sbox(0.22, 0.5, d * 0.85, 0.1, fab, sx * (w / 2 - 0.11), 0.28, 0.02, { seg: 5 }));
  const n = w > 1.9 ? 3 : 2, cw = (w - 0.5) / n;
  for (let i = 0; i < n; i++) g.add(pillow(cw - 0.02, 0.15, d * 0.52, fab, -((n - 1) * cw) / 2 + i * cw, 0.43, 0.14, 0, 0, 0, 0.04));
}

// masă de cafea rotundă cu picior canelat
function masuta_rotunda({ g, w, h, c }) {
  const wood = M.wood(c, 'nuc'), r = w / 2;
  g.add(cylinder(r, r, 0.04, wood, 0, h - 0.04, 0, 56));
  const n = 28, base = r * 0.72;
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; g.add(cylinder(0.022, 0.022, h - 0.06, wood, Math.cos(a) * base * 0.9, 0, Math.sin(a) * base * 0.9, 10)); }
  g.add(cylinder(base * 0.88, base * 0.88, h - 0.06, M.wood(darken(c, 0.2), 'nuc'), 0, 0, 0, 40));
}

// scaun de dining tapițat (șezut 46 cm)
function scaun_tapitat({ g, w, d, h, c, c2 }) {
  const fab = M.fabric(c), leg = M.wood(c2 || '#6a4428', 'nuc'), sy = 0.46;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(taperLeg(sx * (w / 2 - 0.05), sz * (d / 2 - 0.05), sy - 0.06, 0.02, 0.012, leg, sx * 0.03, sz * 0.03));
  g.add(sbox(w - 0.02, 0.06, d - 0.04, 0.02, leg, 0, sy - 0.08, 0, { seg: 1 }));
  g.add(sbox(w, 0.1, d - 0.02, 0.04, fab, 0, sy - 0.06, 0.01, { seg: 3, puff: 0.01 }));
  g.add(sbox(w - 0.04, h - sy - 0.04, 0.07, 0.035, fab, 0, sy + 0.02, -d / 2 + 0.05, { seg: 3, puff: 0.012 }));
}

// scaun de bar: șezut la ~70 cm, potrivit pentru blat de 90 cm
function scaun_bar({ g, w, h, c }) {
  const seat = M.fabric(c), met = M.blackMetal(), sy = Math.min(0.72, h - 0.1), r = w / 2;
  for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2; g.add(taperLeg(Math.cos(a) * (r - 0.05), Math.sin(a) * (r - 0.05), sy - 0.05, 0.016, 0.011, met, Math.cos(a) * 0.04, Math.sin(a) * 0.04)); }
  g.add(torus(r - 0.07, 0.007, met, 0, 0.26, 0));                                                // reazem pentru picioare
  g.add(cylinder(r, r, 0.07, seat, 0, sy - 0.05, 0, 36));
  g.add(cylinder(r - 0.02, r, 0.015, met, 0, sy - 0.065, 0, 36));
}

// pendul liniar peste masă (75–90 cm deasupra blatului); origine sus, tubul coboară
function lustra_liniara({ g, w, h, on }) {
  const met = M.blackMetal(), L = w;
  g.add(sbox(L, 0.045, 0.06, 0.012, met, 0, 0, 0, { seg: 1 }));
  g.add(sbox(L - 0.04, 0.01, 0.04, 0.003, M.glow('#fff4de', '#ffe0a8', on, 2.2), 0, -0.004, 0, { seg: 1 }));
  for (const sx of [-1, 1]) g.add(cylinder(0.003, 0.003, h - 0.05, met, sx * (L / 2 - 0.12), 0.045, 0, 6));
  g.add(cylinder(0.025, 0.025, 0.012, met, 0, h - 0.0, 0, 16));
  if (on) { const l = new THREE.PointLight('#ffd8a0', 8, 8, 2); l.position.set(0, -0.15, 0); g.add(l); }
}

// lustră cu inele de alamă
function lustra_inel({ g, w, h, on }) {
  const br = M.brass(), gl = M.glow('#fff4de', '#ffe0a8', on, 2.4);
  const hang = h - 0.05;
  for (const [R, y] of [[w * 0.5, 0.0], [w * 0.34, 0.12], [w * 0.2, 0.22]]) { g.add(torus(R, 0.012, br, 0, y, 0)); g.add(torus(R, 0.007, gl, 0, y - 0.003, 0)); }
  g.add(cylinder(0.05, 0.05, 0.015, br, 0, hang + 0.0, 0, 24));
  for (const a of [0, 2.1, 4.2]) g.add(cylinder(0.003, 0.003, hang - 0.1, br, Math.cos(a) * w * 0.12, 0.22, Math.sin(a) * w * 0.12, 6));
  if (on) { const l = new THREE.PointLight('#ffd8a0', 9, 9, 2); l.position.set(0, 0.1, 0); g.add(l); }
}

// pendul sferic din sticlă opală
function pendul_sferic({ g, w, h, c, on }) {
  const bulb = new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.2, transmission: 0, clearcoat: 0.6, emissive: on ? '#ffe2b0' : '#000', emissiveIntensity: on ? 1.2 : 0 });
  g.add(ball(w / 2, bulb, 0, w / 2, 0));
  g.add(cylinder(0.02, 0.02, 0.05, M.brass(), 0, w - 0.02, 0, 14));
  g.add(cylinder(0.003, 0.003, h - w, M.blackMetal(), 0, w, 0, 6));
  g.add(cylinder(0.04, 0.04, 0.012, M.blackMetal(), 0, h - 0.012, 0, 18));
  if (on) { const l = new THREE.PointLight('#ffd8a0', 5, 7, 2); l.position.set(0, w / 2, 0); g.add(l); }
}

// spot pe șină magnetică
function spot_sina({ g, w, on }) {
  const met = M.blackMetal(), n = Math.max(2, Math.round(w / 0.4));
  g.add(sbox(w, 0.025, 0.03, 0.005, met, 0, 0.125, 0, { seg: 1 }));
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (w / n) * (i + 0.5), s = new THREE.Group(); s.position.set(x, 0.12, 0); s.rotation.set(0.5, 0, 0);
    s.add(cylinder(0.035, 0.035, 0.1, met, 0, -0.1, 0, 20)); s.add(cylinder(0.028, 0.028, 0.004, M.glow('#fff4de', '#ffe0a8', on, 3), 0, -0.102, 0, 20));
    s.add(cylinder(0.006, 0.006, 0.05, met, 0, -0.01, 0, 8)); g.add(s);
  }
  if (on) { const l = new THREE.PointLight('#ffe0b0', 4, 6, 2); l.position.set(0, 0, 0.1); g.add(l); }
}

// aplică în arc din alamă (lumină caldă)
function aplica_arc({ g, w, d, h, on }) {
  const br = M.brass(), gl = M.glow('#fff4de', '#ffd8a0', on, 2.6);
  g.add(cylinder(0.02, 0.02, 0.012, br, 0, h / 2 - 0.006, -d / 2 + 0.006, 16).rotateX(Math.PI / 2));
  const pts = []; for (let i = 0; i <= 12; i++) { const a = (i / 12) * Math.PI; pts.push([Math.cos(a) * w * 0.5, h * 0.2 + Math.sin(a) * h * 0.4, 0]); }
  g.add(tube(pts, 0.012, br, 0, 0, -d / 2 + 0.03, 32, 8));
  const pts2 = pts.map(([x, y, z]) => [x * 0.9, y - 0.002, z]); g.add(tube(pts2, 0.006, gl, 0, 0, -d / 2 + 0.03 + 0.012, 32, 6));
  if (on) { const l = new THREE.PointLight('#ffd0a0', 1.5, 3, 2); l.position.set(0, h * 0.4, d); g.add(l); }
}

// oglindă arcuită cu halou LED (se montează la 100 cm de podea, deasupra lavoarului)
function oglinda_led({ g, w, d, h, on }) {
  const gl = M.glow('#fff4de', '#ffe6bd', on, 1.8);
  const shape = new THREE.Shape(), r = w / 2, bh = h - r;
  shape.moveTo(-r, 0); shape.lineTo(r, 0); shape.lineTo(r, bh); shape.absarc(0, bh, r, 0, Math.PI, false); shape.lineTo(-r, 0);
  const frame = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: d * 0.6, bevelEnabled: false }), M.blackMetal()); frame.position.z = -d / 2; frame.castShadow = true; g.add(frame);
  const s2 = new THREE.Shape(), r2 = r - 0.025, bh2 = bh; s2.moveTo(-r2, 0.025); s2.lineTo(r2, 0.025); s2.lineTo(r2, bh2); s2.absarc(0, bh2, r2, 0, Math.PI, false); s2.lineTo(-r2, 0.025);
  const glass = new THREE.Mesh(new THREE.ShapeGeometry(s2), M.mirror()); glass.position.z = -d / 2 + d * 0.6 + 0.001; g.add(glass);
  const glow = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.004, bevelEnabled: false }), gl); glow.position.z = -d / 2 - 0.004; glow.scale.set(1.05, 1.03, 1); glow.position.y = -0.01; g.add(glow);
}

// mașină de spălat (59,5 × 57 × 85,5 cm)
function masina_spalat({ g, w, d, h, c }) {
  g.add(sbox(w, h, d, 0.02, M.lacquer(c, { roughness: 0.3 }), 0, 0, 0, { seg: 2 }));
  const f = d / 2 + 0.002;
  g.add(sbox(w - 0.06, 0.12, 0.006, 0.003, M.matte('#2a2d31'), 0, h - 0.17, f, { seg: 1 }));
  const dr = cylinder(0.205, 0.205, 0.02, M.chrome(), 0, 0, 0, 40); dr.rotation.x = Math.PI / 2; dr.position.set(0, h * 0.42, f + 0.008); g.add(dr);
  const gl = cylinder(0.17, 0.17, 0.03, M.glass('#27343c', { opacity: 0.8 }), 0, 0, 0, 40); gl.rotation.x = Math.PI / 2; gl.position.set(0, h * 0.42, f + 0.02); g.add(gl);
  const kn = cylinder(0.03, 0.03, 0.02, M.chrome(), 0, 0, 0, 20); kn.rotation.x = Math.PI / 2; kn.position.set(w * 0.28, h - 0.11, f + 0.012); g.add(kn);
  g.add(sbox(0.1, 0.03, 0.006, 0.002, M.screen(true), -w * 0.1, h - 0.125, f + 0.004, { seg: 1 }));
}

// puf rotund din ratan împletit
function puf({ g, w, h, c }) {
  const m = M.wool(c);
  g.add(sbox(w, h, w, w * 0.4, m, 0, 0, 0, { seg: 5 }));
  for (let i = 1; i < 5; i++) g.add(torus(w / 2 - 0.004, 0.006, M.matte(darken(c, 0.15)), 0, h * i / 5, 0));
}

// covor rotund
function covor_rotund({ g, w, c }) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, 0.02, 64), M.rug(c)); m.position.y = 0.01; m.receiveShadow = true; g.add(m);
}

export const FURN2 = { fotoliu_bucle, canapea_curba, masuta_rotunda, scaun_tapitat, scaun_bar, lustra_liniara, lustra_inel, pendul_sferic, spot_sina, aplica_arc, oglinda_led, masina_spalat, puf, covor_rotund };
