// Baie și bucătărie: variante de WC, bideu, lavoare, dușuri, căzi, hote și frigidere.
// Convenție: origine în centrul bazei, obiectul privește spre +z, peretele e în spatele lui (−z).
import * as THREE from 'three';
import { M, sbox, cylinder, ball, lathe, tube, darken } from './realism.js';

const CER = (c) => M.glazed(c || '#f6f5f2');
const bowlProfile = [[0.0, 0.0], [0.16, 0.0], [0.2, 0.12], [0.24, 0.34], [0.225, 0.4], [0.2, 0.4], [0.18, 0.34], [0.14, 0.14], [0.0, 0.1]];
const seatRing = (g, y, z, sx = 0.82, sz = 1.12) => {
  const s = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.022, 10, 36), M.matte('#f3f1ec', { roughness: 0.25 }));
  s.rotation.x = Math.PI / 2; s.scale.set(sx, sz, 1); s.position.set(0, y, z); s.castShadow = true; g.add(s);
};
const plate = (g, x, y, z, dual = true) => {
  g.add(sbox(0.24, 0.16, 0.012, 0.004, M.chrome({ roughness: 0.12 }), x, y, z, { seg: 1 }));
  g.add(sbox(dual ? 0.08 : 0.16, 0.05, 0.004, 0.002, M.matte('#d8dadd'), x - (dual ? 0.045 : 0), y + 0.07, z + 0.007, { seg: 1 }));
  if (dual) g.add(sbox(0.08, 0.05, 0.004, 0.002, M.matte('#d8dadd'), x + 0.045, y + 0.07, z + 0.007, { seg: 1 }));
};

// ---------- WC ----------
function wc_suspendat({ g, w, d, h, c }) {
  const ce = CER(c), bw = lathe(bowlProfile, ce, 0, 0.0, 0.06, 40);
  bw.scale.set(w / 0.46, 1, d / 0.62); bw.position.y = 0.0; g.add(bw);
  seatRing(g, 0.405, 0.06 + 0.0, w / 0.46 * 0.82 / 0.82, d / 0.62 * 1.12);
  // rezervor mascat în perete (placă de comandă cromată) și bloc de gips-carton
  g.add(sbox(w + 0.1, h - 0.2, 0.14, 0.01, M.plaster('#efede8'), 0, 0.2, -d / 2 + 0.07, { seg: 1 }));
  g.add(sbox(w, 0.34, 0.24, 0.05, ce, 0, 0.1, -d / 2 + 0.2, { seg: 2 }));
  plate(g, 0, 0.95, -d / 2 + 0.147);
  g.add(sbox(0.04, 0.2, 0.04, 0.01, M.blackMetal(), -w / 2 + 0.06, 0.0, -d / 2 + 0.2, { seg: 1 }));
}
function wc_clasic({ g, w, d, h, c }) {
  const ce = CER(c), bw = lathe(bowlProfile, ce, 0, 0.0, 0.1, 40); bw.scale.set(0.9, 1, 1.05); g.add(bw);
  seatRing(g, 0.405, 0.1, 0.9 * 0.82, 1.17);
  g.add(sbox(0.14, 0.14, 0.2, 0.04, ce, 0, 0.0, -d / 2 + 0.2, { seg: 1 }));
  // rezervor înalt din ceramică, lanț cu mâner, țeavă cromată
  g.add(sbox(0.42, 0.26, 0.15, 0.03, ce, 0, h - 0.34, -d / 2 + 0.1, { seg: 2 }));
  g.add(sbox(0.44, 0.03, 0.17, 0.01, ce, 0, h - 0.07, -d / 2 + 0.1, { seg: 1 }));
  g.add(tube([[0, 0, 0], [0, -0.7, 0], [0.0, -1.05, 0.28]], 0.022, M.chrome(), 0, h - 0.34, -d / 2 + 0.1, 20, 10));
  g.add(cylinder(0.003, 0.003, 0.5, M.chrome(), -0.14, h - 0.84, -d / 2 + 0.2, 6)); g.add(ball(0.025, M.matte('#f6f5f2'), -0.14, h - 0.86, -d / 2 + 0.2));
}
function wc_colt({ g, w, d, h, c }) {
  const ce = CER(c), bw = lathe(bowlProfile, ce, 0, 0.0, 0.08, 40); bw.scale.set(0.85, 1, 1.05); g.add(bw);
  seatRing(g, 0.405, 0.08, 0.85 * 0.82, 1.17);
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, h - 0.4, 3, 1), ce); tank.rotation.y = Math.PI / 2 * 0; tank.scale.set(1, 1, 0.55); tank.position.set(0, 0.4 + (h - 0.4) / 2, -d / 2 + 0.13); tank.castShadow = true; g.add(tank);
  g.add(cylinder(0.025, 0.025, 0.01, M.chrome(), 0, h, -d / 2 + 0.13, 14));
}
function wc_compact({ g, w, d, h, c }) {
  const ce = CER(c), bw = lathe(bowlProfile, ce, 0, 0.0, 0.0, 40); bw.scale.set(w / 0.46 * 0.95, 1, d / 0.68); bw.position.z = 0.0; g.add(bw);
  g.add(sbox(w * 0.78, 0.4, 0.2, 0.07, ce, 0, 0.0, -d / 2 + 0.16, { seg: 2 }));
  g.add(sbox(w * 0.8, h - 0.4, 0.18, 0.06, ce, 0, 0.4, -d / 2 + 0.1, { seg: 2 }));
  seatRing(g, 0.405, 0.02, w / 0.46 * 0.95 * 0.82, d / 0.68 * 1.12);
  g.add(cylinder(0.022, 0.022, 0.01, M.chrome(), -0.05, h, -d / 2 + 0.1, 12)); g.add(cylinder(0.022, 0.022, 0.01, M.chrome(), 0.05, h, -d / 2 + 0.1, 12));
}
function bidet({ g, w, d, h, c }) {
  const ce = CER(c), bw = lathe(bowlProfile.map(([r, y]) => [r, y * 0.92]), ce, 0, 0, 0.05, 40); bw.scale.set(w / 0.46 * 0.95, 1, d / 0.64); g.add(bw);
  g.add(sbox(w * 0.5, 0.05, 0.12, 0.02, ce, 0, 0.34, -d / 2 + 0.1, { seg: 1 }));
  const cr = M.chrome(); g.add(cylinder(0.02, 0.025, 0.07, cr, 0, 0.35, -d / 2 + 0.06, 12)); g.add(tube([[0, 0, 0], [0, 0.07, 0.04], [0, 0.07, 0.12]], 0.009, cr, 0, 0.4, -d / 2 + 0.06, 12, 6));
  g.add(sbox(0.05, 0.02, 0.05, 0.006, cr, 0.09, 0.4, -d / 2 + 0.06, { seg: 1 }));
  void h;
}

// ---------- LAVOARE ----------
function basin(g, r, y, x, z, ce, sy = 1) {
  const b = lathe([[0.001, 0], [r * 0.5, 0.0], [r * 0.9, r * 0.28], [r, r * 0.7], [r * 0.96, r * 0.72], [r * 0.82, r * 0.34], [r * 0.4, 0.015]], ce, x, y, z, 40); b.scale.z = sy; g.add(b); return b;
}
function tap(g, x, y, z, cr = M.chrome()) {
  g.add(cylinder(0.02, 0.026, 0.05, cr, x, y, z, 14)); g.add(tube([[0, 0, 0], [0, 0.17, 0], [0, 0.23, 0.03], [0, 0.2, 0.1]], 0.01, cr, x, y + 0.04, z, 20, 8));
}
function lavoar_suspendat({ g, w, d, h, c }) {
  const ce = CER(c);
  g.add(sbox(w, 0.17, d, 0.07, ce, 0, 0.03, 0, { seg: 3 }));
  g.add(sbox(w - 0.1, 0.012, d - 0.12, 0.008, M.matte('#e9e7e2', { roughness: 0.2 }), 0, 0.2, 0.02, { seg: 1 }));
  g.add(sbox(0.1, 0.1, 0.12, 0.02, M.chrome(), 0, -0.1, -d / 2 + 0.08, { seg: 1 })); tap(g, 0, 0.2, -d / 2 + 0.09);
  g.add(cylinder(0.025, 0.025, 0.012, M.chrome(), 0, 0.0, 0.0, 14)); void h;
}
function lavoar_coloana({ g, w, d, h, c }) {
  const ce = CER(c), top = h - 0.18;
  g.add(sbox(w, 0.18, d, 0.08, ce, 0, top, 0, { seg: 3 }));
  g.add(cylinder(0.075, 0.09, top - 0.05, ce, 0, 0.0, -d / 2 + 0.17, 20)); g.add(sbox(0.22, 0.05, 0.28, 0.03, ce, 0, 0.0, -d / 2 + 0.2, { seg: 2 }));
  g.add(sbox(w - 0.06, 0.012, d - 0.06, 0.006, M.matte('#e9e7e2', { roughness: 0.2 }), 0, h - 0.0, 0.0, { seg: 1 }));
  tap(g, 0, h, -d / 2 + 0.07);
}
function lavoar_dublu({ g, w, d, h, c, c2 }) {
  const body = M.wood(c || '#9a6b43', 'nuc'), ce = CER(c2), br = M.brushed('#a9adb2');
  for (const sx of [-1, 1]) g.add(sbox(0.03, 0.14, d - 0.06, 0.006, M.blackMetal(), sx * (w / 2 - 0.05), 0, 0, { seg: 1 }));
  g.add(sbox(w, h - 0.17, d, 0.008, body, 0, 0.14, 0, { seg: 1 }));
  const n = 4, dw = w / n;
  for (let i = 0; i < n; i++) { const x = -w / 2 + dw * (i + 0.5); g.add(sbox(dw - 0.02, (h - 0.2) / 2 - 0.01, 0.016, 0.004, M.wood(c || '#9a6b43', 'nuc'), x, 0.16 + ((i % 2) * ((h - 0.2) / 2)), d / 2 - 0.004, { seg: 1 })); g.add(sbox(0.2, 0.012, 0.016, 0.005, br, x, 0.16 + ((i % 2) * ((h - 0.2) / 2)) + (h - 0.2) / 2 - 0.06, d / 2 + 0.012, { seg: 1 })); }
  g.add(sbox(w + 0.02, 0.03, d + 0.02, 0.008, M.marble('#ffffff'), 0, h - 0.03, 0, { seg: 1 }));
  for (const sx of [-1, 1]) { basin(g, 0.17, h - 0.03, sx * w * 0.25, 0.02, ce, 0.85); tap(g, sx * w * 0.25, h, -d / 2 + 0.09); }
}
function lavoar_bol({ g, w, d, h, c, c2 }) {
  const shelf = M.wood(c || '#c79a63', 'stejar'), ce = CER(c2);
  g.add(sbox(w, 0.05, d, 0.012, shelf, 0, 0.0, 0, { seg: 2 }));
  g.add(sbox(0.03, 0.2, 0.03, 0.005, M.blackMetal(), -w / 2 + 0.15, -0.2, -d / 2 + 0.03, { seg: 1 })); g.add(sbox(0.03, 0.2, 0.03, 0.005, M.blackMetal(), w / 2 - 0.15, -0.2, -d / 2 + 0.03, { seg: 1 }));
  const b = lathe([[0.001, 0], [0.12, 0.0], [0.18, 0.06], [0.2, 0.14], [0.19, 0.145], [0.17, 0.14], [0.12, 0.03]], ce, 0, 0.05, 0.0, 40); g.add(b);
  g.add(tube([[0, 0, 0], [0, 0.32, 0], [0, 0.4, 0.04], [0, 0.35, 0.16]], 0.011, M.blackMetal(), 0, 0.05, -d / 2 + 0.05, 20, 8)); void h;
}
function lavoar_colt({ g, w, d, h, c, c2 }) {
  const body = M.wood(c || '#c79a63', 'stejar'), ce = CER(c2);
  g.add(sbox(w, h - 0.17, d, 0.008, body, 0, 0.14, 0, { seg: 1 })); g.add(sbox(0.04, 0.14, d - 0.1, 0.006, M.blackMetal(), 0, 0, 0, { seg: 1 }));
  g.add(sbox(w, 0.03, d, 0.008, M.marble('#ffffff'), 0, h - 0.03, 0, { seg: 1 }));
  basin(g, 0.17, h - 0.03, 0.02, 0.02, ce); tap(g, 0, h, -d / 2 + 0.08);
  g.add(sbox(w - 0.04, h - 0.22, 0.016, 0.004, M.wood(c || '#c79a63', 'stejar'), 0, 0.17, d / 2 - 0.002, { seg: 1 }));
  g.add(sbox(0.14, 0.012, 0.016, 0.005, M.brushed('#a9adb2'), 0, h - 0.1, d / 2 + 0.012, { seg: 1 }));
}

// ---------- DUȘURI ----------
function rainHead(g, x, y, z, hy) {
  const cr = M.blackMetal(); g.add(cylinder(0.012, 0.012, hy, cr, x, y, z, 10)); g.add(tube([[0, 0, 0], [0, 0.0, 0.1], [0, 0.0, 0.22]], 0.012, cr, x, y + hy, z, 10, 6));
  g.add(cylinder(0.12, 0.12, 0.012, cr, x, y + hy - 0.01, z + 0.22, 28)); g.add(cylinder(0.11, 0.11, 0.003, M.matte('#555'), x, y + hy - 0.012, z + 0.22, 28));
}
function tray(g, w, d, color, y = 0.0) {
  g.add(sbox(w, 0.04, d, 0.01, M.stone(color || '#e9e7e2'), 0, y, 0, { seg: 1 })); g.add(cylinder(0.05, 0.05, 0.004, M.chrome(), w * 0.1, y + 0.04, d * 0.1, 18));
}
function dus_walkin({ g, w, d, h, c }) {
  const glass = M.glass('#dff2f7', { opacity: 0.18 }), cr = M.blackMetal();
  tray(g, w, d, c);
  const gw = w * 0.62; const gm = new THREE.Mesh(new THREE.BoxGeometry(gw, h - 0.06, 0.01), glass); gm.position.set(w / 2 - gw / 2 - 0.0, 0.05 + (h - 0.06) / 2, d / 2 - 0.02); g.add(gm);
  g.add(sbox(gw, 0.02, 0.03, 0.004, cr, w / 2 - gw / 2, h - 0.02, d / 2 - 0.02, { seg: 1 }));
  g.add(sbox(0.5, 0.02, 0.02, 0.004, cr, w / 2 - gw / 2 - 0.0, 1.5, 0.0, { seg: 1 }));  // stabilizator
  g.add(cylinder(0.012, 0.012, 0.0, cr, 0, 0, 0, 4));
  rainHead(g, -w / 2 + 0.3, 0.05, -d / 2 + 0.06, h - 0.3); g.add(sbox(0.14, 0.14, 0.03, 0.01, M.chrome({ roughness: 0.15 }), -w / 2 + 0.3, 1.05, -d / 2 + 0.02, { seg: 1 }));
}
function dus_sfert({ g, w, d, h, c }) {
  const glass = M.glass('#dff2f7', { opacity: 0.2 }), cr = M.blackMetal(), r = Math.min(w, d);
  const tr = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.05, 32, 1, false, 0, Math.PI / 2), M.stone(c || '#e9e7e2')); tr.position.set(-w / 2, 0.025, -d / 2); tr.castShadow = true; tr.receiveShadow = true; g.add(tr);
  const gl = new THREE.Mesh(new THREE.CylinderGeometry(r - 0.02, r - 0.02, h - 0.1, 32, 1, true, 0, Math.PI / 2), glass.clone()); gl.material.side = THREE.DoubleSide; gl.position.set(-w / 2, 0.05 + (h - 0.1) / 2, -d / 2); g.add(gl);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(r - 0.02, 0.012, 8, 32, Math.PI / 2), cr); rim.rotation.x = Math.PI / 2; rim.rotation.z = 0; rim.position.set(-w / 2, h - 0.04, -d / 2); g.add(rim);
  rainHead(g, -w / 2 + 0.2, 0.05, -d / 2 + 0.06, h - 0.3);
}
function dus_nisa({ g, w, d, h, c }) {
  const tile = M.ceramic(c || '#d9d4c8', { roughness: 0.3 }), glass = M.glass('#dff2f7', { opacity: 0.2 }), cr = M.blackMetal();
  tray(g, w, d, '#e9e7e2');
  g.add(sbox(0.04, h, d, 0.003, tile, -w / 2 + 0.02, 0, 0, { seg: 1 })); g.add(sbox(0.04, h, d, 0.003, tile, w / 2 - 0.02, 0, 0, { seg: 1 })); g.add(sbox(w, h, 0.04, 0.003, tile, 0, 0, -d / 2 + 0.02, { seg: 1 }));
  g.add(sbox(0.6, 0.3, 0.02, 0.004, M.matte(darken(c || '#d9d4c8', 0.25)), 0.2, 0.9, -d / 2 + 0.05, { seg: 1 }));  // nișă pentru șampoane
  for (const sx of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(w / 2 - 0.02, h - 0.12, 0.008), glass); p.position.set(sx * (w / 4), 0.05 + (h - 0.12) / 2, d / 2 - 0.02 + sx * 0.012); g.add(p); }
  g.add(sbox(w, 0.025, 0.04, 0.004, cr, 0, h - 0.03, d / 2 - 0.02, { seg: 1 })); g.add(sbox(w, 0.02, 0.04, 0.004, cr, 0, 0.04, d / 2 - 0.02, { seg: 1 }));
  rainHead(g, -w / 2 + 0.3, 0.05, -d / 2 + 0.07, h - 0.3);
}
function dus_italian({ g, w, d, h, c }) {
  const glass = M.glass('#dff2f7', { opacity: 0.16 }), cr = M.blackMetal();
  g.add(sbox(w, 0.012, d, 0.003, M.stone(c || '#8b8780'), 0, 0.0, 0, { seg: 1 })); g.add(sbox(0.05, 0.016, d - 0.1, 0.003, M.brushed('#b9bdc2'), -w / 2 + 0.12, 0.0, 0, { seg: 1 }));
  const gm = new THREE.Mesh(new THREE.BoxGeometry(w * 0.7, h - 0.04, 0.012), glass); gm.position.set(0, 0.02 + (h - 0.04) / 2, d / 2 - 0.02); g.add(gm);
  g.add(sbox(0.012, h - 0.04, 0.012, 0.003, cr, -w * 0.35, 0.02, d / 2 - 0.02, { seg: 1 })); g.add(sbox(0.012, h - 0.04, 0.012, 0.003, cr, w * 0.35, 0.02, d / 2 - 0.02, { seg: 1 }));
  rainHead(g, w * 0.2, 0.0, -d / 2 + 0.05, h - 0.3);
}
function dus_cada({ g, w, d, h, c }) {
  const ce = M.glazed(c || '#f6f5f2'), prof = [[0.2, 0.0], [0.4, 0.02], [0.47, 0.18], [0.5, 0.45], [0.49, 0.56], [0.465, 0.58], [0.44, 0.565], [0.43, 0.45], [0.36, 0.2], [0.0, 0.13]];
  const tub = lathe(prof, ce, 0, 0, 0, 56); tub.scale.set(w, 1, d); g.add(tub);
  const glass = M.glass('#dff2f7', { opacity: 0.2 }), cr = M.blackMetal();
  const gm = new THREE.Mesh(new THREE.BoxGeometry(0.8, h - 0.58, 0.008), glass); gm.position.set(-w / 2 + 0.42, 0.58 + (h - 0.58) / 2, d / 2 - 0.04); g.add(gm);
  g.add(sbox(0.8, 0.02, 0.02, 0.004, cr, -w / 2 + 0.42, h - 0.02, d / 2 - 0.04, { seg: 1 }));
  rainHead(g, -w / 2 + 0.3, 0.58, -d / 2 + 0.05, h - 0.9);
}

// ---------- CĂZI ----------
function cada_libera({ g, w, d, h, c }) {
  const ce = M.glazed(c || '#f6f5f2'), prof = [[0.2, 0.0], [0.36, 0.02], [0.45, 0.18], [0.5, 0.5], [0.495, 0.6], [0.47, 0.62], [0.45, 0.6], [0.44, 0.5], [0.36, 0.22], [0.0, 0.14]];
  const tub = lathe(prof.map(([r, y]) => [r, y * h / 0.62]), ce, 0, 0, 0, 64); tub.scale.set(w * 1.0, 1, d * 1.0); g.add(tub);
  const cr = M.chrome(); g.add(cylinder(0.02, 0.02, h + 0.2, cr, w / 2 + 0.18, 0, 0, 14)); g.add(tube([[0, 0, 0], [-0.05, 0.1, 0], [-0.16, 0.1, 0]], 0.012, cr, w / 2 + 0.18, h + 0.2, 0, 16, 8));
  g.add(cylinder(0.025, 0.025, 0.1, cr, w / 2 + 0.18, h * 0.5, 0, 12));
  g.add(sbox(w * 0.7, 0.02, d * 0.5, 0.01, M.matte('#555', { roughness: 0.5 }), 0, 0.0, 0.0, { seg: 1 }));
}
function cada_picioare({ g, w, d, h, c, c2 }) {
  const ce = M.glazed(c || '#f6f5f2'), br = M.brass({ color: c2 || '#c9a45c' });
  const prof = [[0.2, 0.12], [0.38, 0.14], [0.46, 0.28], [0.5, 0.52], [0.49, 0.64], [0.47, 0.66], [0.45, 0.64], [0.44, 0.52], [0.37, 0.3], [0.0, 0.2]];
  const tub = lathe(prof.map(([r, y]) => [r, y * (h) / 0.66]), ce, 0, 0, 0, 56); tub.scale.set(w, 1, d); g.add(tub);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { g.add(ball(0.04, br, sx * w * 0.36, 0.05, sz * d * 0.27, 1, 1.1, 1)); g.add(cylinder(0.022, 0.03, 0.09, br, sx * w * 0.36, 0.05, sz * d * 0.27, 10)); }
  g.add(tube([[0, 0, 0], [0, 0.4, 0], [0.0, 0.52, 0.05], [0.0, 0.45, 0.16]], 0.012, br, w / 2 - 0.03, 0.6, 0, 20, 8));
}
function cada_dreptunghi({ g, w, d, h, c, c2 }) {
  const ce = M.glazed(c || '#f6f5f2'), tile = M.ceramic(c2 || '#d9d4c8');
  g.add(sbox(w, h - 0.08, d, 0.015, tile, 0, 0, 0, { seg: 1 }));
  g.add(sbox(w + 0.04, 0.08, d + 0.04, 0.02, ce, 0, h - 0.08, 0, { seg: 2 }));
  g.add(sbox(w - 0.16, 0.012, d - 0.16, 0.03, M.matte('#c9dce3', { roughness: 0.2 }), 0, h - 0.0, 0, { seg: 1 }));
  const cr = M.chrome(); g.add(tube([[0, 0, 0], [0, 0.18, 0], [0.0, 0.23, 0.05], [0.0, 0.2, 0.12]], 0.011, cr, w / 2 - 0.1, h, -d / 2 + 0.08, 18, 8));
}
function cada_colt({ g, w, d, h, c }) {
  const ce = M.glazed(c || '#f6f5f2');
  g.add(sbox(w, h, d, Math.min(w, d) * 0.4, ce, 0, 0, 0, { seg: 5 }));
  g.add(sbox(w - 0.2, 0.01, d - 0.2, Math.min(w, d) * 0.3, M.matte('#c9dce3', { roughness: 0.2 }), 0, h - 0.0, 0, { seg: 3 }));
  g.add(cylinder(0.025, 0.025, 0.005, M.chrome(), w * 0.25, h, 0, 14));
  const cr = M.chrome(); g.add(tube([[0, 0, 0], [0, 0.18, 0], [0.0, 0.23, 0.05], [0.0, 0.2, 0.12]], 0.011, cr, -w / 2 + 0.18, h, -d / 2 + 0.18, 18, 8));
}
function cada_japoneza({ g, w, d, h, c }) {
  const wood = M.wood(c || '#a0703f', 'stejar');
  g.add(sbox(w, h, d, 0.04, wood, 0, 0, 0, { seg: 2 }));
  g.add(sbox(w - 0.14, 0.01, d - 0.14, 0.06, M.matte('#8fb3bf', { roughness: 0.2 }), 0, h - 0.06, 0, { seg: 3 }));
  g.add(sbox(w - 0.16, 0.02, 0.1, 0.01, wood, 0, h - 0.04, -d / 2 + 0.2, { seg: 1 }));
  for (let i = 0; i < 4; i++) g.add(sbox(0.02, h * 0.9, 0.012, 0.003, M.matte(darken(c || '#a0703f', 0.4)), -w / 2 + 0.2 + i * (w - 0.4) / 3, 0.04, d / 2 + 0.002, { seg: 1 }));
}

// ---------- HOTE ----------
function hota_insula({ g, w, d, h, c }) {
  const st = M.brushed(c || '#b8bcc0', { roughness: 0.35 });
  g.add(sbox(w, 0.08, d, 0.02, st, 0, 0, 0, { seg: 2 })); g.add(sbox(w - 0.1, 0.01, d - 0.1, 0.004, M.glow('#fff3d6', '#fff0cf', true, 1.2), 0, -0.004, 0, { seg: 1 }));
  g.add(sbox(0.36, h - 0.08, 0.28, 0.02, st, 0, 0.08, 0, { seg: 1 })); g.add(sbox(0.5, 0.06, 0.4, 0.015, st, 0, h - 0.06, 0, { seg: 1 }));
}
function hota_cilindru({ g, w, d, h, c }) {
  const st = M.brushed(c || '#b8bcc0', { roughness: 0.3 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, h * 0.34, 36), st); body.position.y = h * 0.17; body.castShadow = true; g.add(body);
  g.add(cylinder(0.14, 0.14, h * 0.66, st, 0, h * 0.34, 0, 36)); g.add(cylinder(0.21, 0.21, 0.015, M.matte('#222'), 0, 0.0, 0, 32)); void w; void d;
}
function hota_tavan({ g, w, d, h, c }) {
  const st = M.brushed(c || '#b8bcc0');
  g.add(sbox(w, h, d, 0.01, st, 0, 0, 0, { seg: 1 })); g.add(sbox(w - 0.12, 0.012, d - 0.12, 0.004, M.matte('#1d1e21'), 0, -0.002, 0, { seg: 1 }));
  g.add(sbox(w - 0.16, 0.006, 0.05, 0.002, M.glow('#fff3d6', '#fff0cf', true, 1.4), 0, -0.004, d / 2 - 0.1, { seg: 1 }));
}
function hota_incastrata({ g, w, d, h, c }) {
  const st = M.brushed(c || '#b8bcc0');
  g.add(sbox(w, h, d, 0.01, M.matte('#2b2d30'), 0, 0, 0, { seg: 1 })); g.add(sbox(w - 0.04, 0.02, 0.2, 0.006, st, 0, 0.0, d / 2 - 0.1, { seg: 1 }));
  for (let i = 0; i < 6; i++) g.add(sbox(w - 0.1, 0.004, 0.012, 0.001, M.matte('#111'), 0, -0.002, d / 2 - 0.06 - i * 0.02, { seg: 1 }));
}

// ---------- FRIGIDERE ----------
function frigider_americana({ g, w, d, h, c }) {
  const st = M.brushed(c || '#cfd3d7', { roughness: 0.36 }), br = M.brushed('#9ea3a8');
  g.add(sbox(w - 0.02, 0.06, d - 0.1, 0.01, M.matte('#2b2d30'), 0, 0, -0.02, { seg: 1 })); g.add(sbox(w, h - 0.06, d, 0.012, M.matte(darken(c || '#cfd3d7', 0.15)), 0, 0.06, -0.01, { seg: 1 }));
  for (const sx of [-1, 1]) g.add(sbox(w / 2 - 0.01, h - 0.08, 0.04, 0.012, st, sx * (w / 4), 0.065, d / 2 - 0.025, { seg: 2 }));
  g.add(sbox(0.02, 0.9, 0.03, 0.009, br, -0.05, 0.6, d / 2 + 0.03, { seg: 1 })); g.add(sbox(0.02, 0.9, 0.03, 0.009, br, 0.05, 0.6, d / 2 + 0.03, { seg: 1 }));
  g.add(sbox(0.2, 0.34, 0.01, 0.01, M.screen(true), -w / 4, h * 0.62, d / 2 + 0.0, { seg: 1 }));
}
function frigider_incastrat({ g, w, d, h, c }) {
  const fr = M.lacquer(c || '#e8e4dc', { roughness: 0.45, clearcoat: 0.35 }), br = M.brushed('#aeb2b7');
  g.add(sbox(w, h, d - 0.02, 0.006, M.matte(darken(c || '#e8e4dc', 0.1)), 0, 0, -0.01, { seg: 1 }));
  const sp = h * 0.62; g.add(sbox(w - 0.008, sp - 0.01, 0.018, 0.004, fr, 0, h - sp, d / 2 - 0.006, { seg: 1 })); g.add(sbox(w - 0.008, h - sp - 0.01, 0.018, 0.004, fr, 0, 0.0, d / 2 - 0.006, { seg: 1 }));
  g.add(sbox(0.012, 0.35, 0.016, 0.005, br, w / 2 - 0.05, h - sp + 0.1, d / 2 + 0.018, { seg: 1 })); g.add(sbox(0.012, 0.3, 0.016, 0.005, br, w / 2 - 0.05, h - sp - 0.4, d / 2 + 0.018, { seg: 1 }));
}
function frigider_mic({ g, w, d, h, c }) {
  const st = M.brushed(c || '#d8dcdf', { roughness: 0.38 }), br = M.brushed('#9ea3a8');
  g.add(sbox(w, h, d, 0.012, M.matte(darken(c || '#d8dcdf', 0.15)), 0, 0, 0, { seg: 1 })); g.add(sbox(w - 0.016, h - 0.06, 0.04, 0.012, st, 0, 0.03, d / 2 - 0.01, { seg: 2 }));
  g.add(sbox(0.018, 0.4, 0.03, 0.009, br, w / 2 - 0.06, h * 0.45, d / 2 + 0.03, { seg: 1 }));
}
function frigider_retro({ g, w, d, h, c }) {
  const body = M.lacquer(c || '#e9a8a0', { roughness: 0.28, clearcoat: 0.8 }), ch = M.chrome(), sp = h * 0.28;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(cylinder(0.03, 0.025, 0.07, M.matte('#222'), sx * (w / 2 - 0.08), 0, sz * (d / 2 - 0.08), 10));
  g.add(sbox(w, h - 0.07, d, 0.1, body, 0, 0.07, 0, { seg: 5 }));
  g.add(sbox(w - 0.03, 0.012, 0.012, 0.004, M.matte('#222'), 0, 0.07 + sp, d / 2 + 0.0, { seg: 1 }));
  g.add(sbox(0.025, sp - 0.12, 0.03, 0.01, ch, w / 2 - 0.08, 0.07 + 0.08, d / 2 + 0.03, { seg: 1 })); g.add(sbox(0.025, h * 0.45, 0.03, 0.01, ch, w / 2 - 0.08, 0.07 + sp + 0.15, d / 2 + 0.03, { seg: 1 }));
  g.add(sbox(0.12, 0.04, 0.008, 0.01, ch, 0, h - 0.2, d / 2 + 0.002, { seg: 1 }));
}

export const FURN5 = {
  wc_suspendat, wc_clasic, wc_colt, wc_compact, bidet,
  lavoar_suspendat, lavoar_coloana, lavoar_dublu, lavoar_bol, lavoar_colt,
  dus_walkin, dus_sfert, dus_nisa, dus_italian, dus_cada,
  cada_libera, cada_picioare, cada_dreptunghi, cada_colt, cada_japoneza,
  hota_insula, hota_cilindru, hota_tavan, hota_incastrata,
  frigider_americana, frigider_incastrat, frigider_mic, frigider_retro,
};
