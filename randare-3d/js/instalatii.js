// Planora 3D: instalațiile casei (electricitate, apă, canalizare, internet, TV) și verificarea ușilor.
// Totul se calculează din plan: camere, pereți, uși și obiectele din baie și bucătărie.
// Rezultatul: puncte (prize, întrerupătoare, lumini, robinete...), trasee (cabluri, țevi) și cantități.
// Regulile sunt simplificate, pentru estimare și prezentare; proiectul real îl semnează un electrician / instalator autorizat.
import * as THREE from 'three';

const DEG = Math.PI / 180;
const norm = (x) => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
const wlen = (w) => dist(w.x1, w.y1, w.x2, w.y2);

// ---------- tipuri de cameră (după nume, în cele 5 limbi ale aplicației) ----------
const ROOM_KEYS = [
  ['bucatarie', ['bucatar', 'kitchen', 'кухн', 'cuisine', 'kuche']],
  ['baie', ['baie', 'bath', 'ванн', 'salle de bain', 'bad']],
  ['wc', ['wc', 'toalet', 'туалет', 'toilet']],
  ['dormitor', ['dormitor', 'bedroom', 'спальн', 'chambre', 'schlaf', 'copii', 'kids', 'oaspeti', 'guest']],
  ['living', ['living', 'sufrager', 'salon', 'гостин', 'wohn', 'dining', 'zi']],
  ['birou', ['birou', 'office', 'кабинет', 'bureau', 'arbeit']],
  ['hol', ['hol', 'hall', 'холл', 'прихож', 'couloir', 'flur', 'intrare', 'entry', 'coridor']],
  ['debara', ['debara', 'storage', 'кладов', 'cellier', 'abstell', 'camara', 'dressing']],
  ['garaj', ['garaj', 'garage', 'гараж']],
  ['balcon', ['balcon', 'terasa', 'balcony', 'балкон', 'terrasse']],
];
export function roomKind(rm, items = []) {
  const n = norm(rm.name);
  for (const [k, keys] of ROOM_KEYS) if (keys.some((s) => n.includes(s))) return k;
  // fără nume clar: ghicim după obiecte
  const inside = items.filter((it) => inPoly(it.x, it.y, rm.pts));
  if (inside.some((it) => /^(cada|dus|lavoar)/.test(it.type))) return 'baie';
  if (inside.some((it) => /^wc/.test(it.type))) return 'wc';
  if (inside.some((it) => /^(bucatarie|insula|coloana|frigider)/.test(it.type))) return 'bucatarie';
  if (inside.some((it) => /^pat/.test(it.type))) return 'dormitor';
  return 'altul';
}

// câte prize simple cere fiecare tip de cameră (minim) și câte prize de internet / TV
const RULES = {
  living: { prize: 5, rj: 1, tv: 1, perM: 3.5 }, dormitor: { prize: 4, rj: 1, tv: 1, perM: 4 }, birou: { prize: 4, rj: 2, tv: 0, perM: 3.5 },
  bucatarie: { prize: 2, rj: 0, tv: 0, perM: 6 }, baie: { prize: 0, rj: 0, tv: 0, perM: 0 }, wc: { prize: 0, rj: 0, tv: 0, perM: 0 },
  hol: { prize: 1, rj: 0, tv: 0, perM: 8 }, debara: { prize: 0, rj: 0, tv: 0, perM: 0 }, garaj: { prize: 2, rj: 0, tv: 0, perM: 6 },
  balcon: { prize: 1, rj: 0, tv: 0, perM: 0 }, altul: { prize: 2, rj: 0, tv: 0, perM: 4 },
};

// cablurile și țevile (cheie → nume, culoare în 3D, raza tubului desenat)
export const LINES = {
  lumina: ['Cablu lumină NYM 3×1,5 mm²', '#f3e7a1', 0.009],
  priza: ['Cablu prize NYM 3×2,5 mm²', '#e8892b', 0.010],
  putere: ['Cablu plită electrică NYM 3×6 mm²', '#b3261e', 0.013],
  coloana_el: ['Cablu coloană / alimentare tablou NYM 5×10 mm²', '#7a1f1a', 0.016],
  internet: ['Cablu internet UTP Cat. 6', '#3fa9f5', 0.007],
  tv: ['Cablu TV coaxial RG6', '#8e5bd0', 0.007],
  rece: ['Țeavă apă rece PPR/PEX Ø20', '#1e6fd9', 0.014],
  calda: ['Țeavă apă caldă PPR/PEX Ø20', '#e03b2f', 0.014],
  flex: ['Furtun flexibil', '#d5d8db', 0.005],
  scurgere50: ['Țeavă canalizare PVC Ø50', '#8a8f96', 0.026],
  scurgere110: ['Țeavă canalizare PVC Ø110', '#5f646b', 0.055],
  sifon: ['Sifon', '#eeeeea', 0.02],
  gaz: ['Țeavă gaz din oțel / cupru, aparentă pe perete', '#ffcc00', 0.012],
  tur: ['Țeavă încălzire tur (apă caldă spre calorifer) PEX-AL Ø20', '#c2255c', 0.012],
  retur: ['Țeavă încălzire retur (înapoi la centrală) PEX-AL Ø20', '#4c6ef5', 0.012],
  pardoseala: ['Țeavă încălzire în pardoseală PEX-AL Ø16 (pas 15 cm)', '#f783ac', 0.008],
  solar_dc: ['Cablu solar DC 6 mm² (panouri → invertor)', '#20c997', 0.011],
  solar_ac: ['Cablu AC invertor → tablou NYM 5×6 mm²', '#087f5b', 0.012],
};
export const GROUPS = { el: ['lumina', 'priza', 'putere', 'coloana_el'], apa: ['rece', 'calda', 'flex'], canal: ['scurgere50', 'scurgere110', 'sifon'], net: ['internet', 'tv'], gaz: ['gaz'], caldura: ['tur', 'retur', 'pardoseala'], solar: ['solar_dc', 'solar_ac'] };
const GROUP_OF = Object.fromEntries(Object.entries(GROUPS).flatMap(([g, l]) => l.map((k) => [k, g])));

// ---------- geometrie ----------
export function inPoly(x, y, pts) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const area = (pts) => { let a = 0; for (let i = 0; i < pts.length; i++) { const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length]; a += x1 * y2 - x2 * y1; } return a / 2; };
const center = (pts) => { let x = 0, y = 0; for (const p of pts) { x += p[0]; y += p[1]; } return [x / pts.length, y / pts.length]; };
// colțurile unui obiect pe plan (dreptunghi rotit)
export function footprint(it, pad = 0) {
  const r = (it.rot || 0) * DEG, c = Math.cos(r), s = Math.sin(r), hw = it.w / 2 + pad, hd = it.d / 2 + pad;
  return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([lx, ly]) => [it.x + lx * c - ly * s, it.y + lx * s + ly * c]);
}
// suprapunerea a două poligoane convexe (axe separatoare); întoarce adâncimea minimă și axa, sau null
function overlap(A, B) {
  let best = null;
  for (const poly of [A, B]) for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length];
    let ax = -(y2 - y1), ay = x2 - x1; const l = Math.hypot(ax, ay); if (l < 1e-9) continue; ax /= l; ay /= l;
    const pa = A.map(([x, y]) => x * ax + y * ay), pb = B.map(([x, y]) => x * ax + y * ay);
    const d = Math.min(Math.max(...pa), Math.max(...pb)) - Math.max(Math.min(...pa), Math.min(...pb));
    if (d <= 0) return null;
    if (!best || d < best.d) best = { d, ax, ay };
  }
  return best;
}
const pathLen = (pts) => { let s = 0; for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]); return s; };

// pereții unei camere: fiecare latură a poligonului, cu peretele de sub ea, golurile de pe ea și fața dinăuntru
function roomEdges(rm, L) {
  const pts = rm.pts, sgn = area(pts) > 0 ? 1 : -1, out = [];
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length], len = dist(ax, ay, bx, by);
    if (len < 0.2) continue;
    const ux = (bx - ax) / len, uy = (by - ay) / len, nx = -uy * sgn, ny = ux * sgn; // n = spre interior
    let t = 0.12; const ops = [];
    for (const w of L.walls) {
      const wl = wlen(w); if (wl < 0.01) continue;
      const d1 = Math.abs((w.x1 - ax) * nx + (w.y1 - ay) * ny), d2 = Math.abs((w.x2 - ax) * nx + (w.y2 - ay) * ny);
      if (d1 > 0.08 || d2 > 0.08) continue;
      const s1 = (w.x1 - ax) * ux + (w.y1 - ay) * uy, s2 = (w.x2 - ax) * ux + (w.y2 - ay) * uy;
      if (Math.max(s1, s2) < 0.05 || Math.min(s1, s2) > len - 0.05) continue;
      t = w.t || t;
      const wux = (w.x2 - w.x1) / wl, wuy = (w.y2 - w.y1) / wl;
      for (const o of L.openings) if (o.wall === w.id) {
        const px = w.x1 + wux * o.pos, py = w.y1 + wuy * o.pos, s = (px - ax) * ux + (py - ay) * uy;
        if (s > -o.w / 2 && s < len + o.w / 2) ops.push({ o, s, a: s - o.w / 2, b: s + o.w / 2, w });
      }
    }
    const off = t / 2 + 0.012;
    out.push({ ax, ay, bx, by, len, ux, uy, nx, ny, off, ops, t });
  }
  return out;
}
// punct pe fața dinăuntru a peretelui, la distanța s de colț și înălțimea h
const onEdge = (e, s, h) => ({ x: e.ax + e.ux * s + e.nx * e.off, y: e.ay + e.uy * s + e.ny * e.off, h, ang: Math.atan2(e.nx, e.ny) });
// intervalele libere ale unei laturi (fără uși/ferestre și fără colțuri)
function freeSpans(e, gap = 0.25, corner = 0.3) {
  const bl = e.ops.map((p) => [p.a - gap, p.b + gap]).sort((a, b) => a[0] - b[0]);
  const res = []; let cur = corner;
  for (const [a, b] of bl) { if (a > cur + 0.05) res.push([cur, Math.min(a, e.len - corner)]); cur = Math.max(cur, b); }
  if (cur < e.len - corner - 0.05) res.push([cur, e.len - corner]);
  return res.filter(([a, b]) => b - a > 0.05);
}
// cea mai apropiată latură (și distanța de-a lungul ei) de un punct
function nearestEdge(edges, x, y) {
  let best = null;
  for (const e of edges) {
    const s = Math.max(0.15, Math.min(e.len - 0.15, (x - e.ax) * e.ux + (y - e.ay) * e.uy));
    const d = dist(x, y, e.ax + e.ux * s, e.ay + e.uy * s);
    if (!best || d < best.d) best = { e, s, d };
  }
  return best;
}
// poziția pe perimetru (pentru a lega prizele una după alta de-a lungul pereților)
function perimPos(edges, e, s) { let p = 0; for (const x of edges) { if (x === e) return p + s; p += x.len; } return p; }

// latura comună a două camere (pentru peretele dintre bucătărie și living)
export function sharedEdge(ra, rb, L) {
  const ea0 = roomEdges(ra, L), eb0 = roomEdges(rb, L);
  for (const ea of ea0) for (const eb of eb0) {
    if (Math.abs(ea.ux * eb.uy - ea.uy * eb.ux) > 0.02) continue;
    if (Math.abs((eb.ax - ea.ax) * -ea.uy + (eb.ay - ea.ay) * ea.ux) > 0.08) continue;
    const s1 = (eb.ax - ea.ax) * ea.ux + (eb.ay - ea.ay) * ea.uy, s2 = (eb.bx - ea.ax) * ea.ux + (eb.by - ea.ay) * ea.uy;
    const lo = Math.max(0, Math.min(s1, s2)), hi = Math.min(ea.len, Math.max(s1, s2));
    if (hi - lo < 0.9) continue;
    return { x1: ea.ax + ea.ux * lo, y1: ea.ay + ea.uy * lo, x2: ea.ax + ea.ux * hi, y2: ea.ay + ea.uy * hi, ops: ea.ops.filter((p) => p.s > lo && p.s < hi) };
  }
  return null;
}

// ---------- apartamente (unități) ----------
// Camerele comune (casa scării, holul blocului) despart apartamentele. Două camere sunt în același apartament
// dacă au o ușă între ele sau dacă nu au perete între ele (spațiu deschis).
const COMMON = /casa scarii|stair ?hall|staircase|hol comun|holul blocului|lobby|лестничн|cage d.escalier|treppenhaus/;
function roomsTouch(a, b, L) {
  for (const ea of a.edges) for (const eb of b.edges) {
    if (Math.abs(ea.ux * eb.uy - ea.uy * eb.ux) > 0.02) continue; // nu sunt paralele
    if (Math.abs((eb.ax - ea.ax) * -ea.uy + (eb.ay - ea.ay) * ea.ux) > 0.08) continue; // nu sunt pe aceeași linie
    const s1 = (eb.ax - ea.ax) * ea.ux + (eb.ay - ea.ay) * ea.uy, s2 = (eb.bx - ea.ax) * ea.ux + (eb.by - ea.ay) * ea.uy;
    const lo = Math.max(0, Math.min(s1, s2)), hi = Math.min(ea.len, Math.max(s1, s2));
    if (hi - lo < 0.4) continue;
    if (ea.ops.some((p) => p.o.type === 'door' && p.s > lo && p.s < hi)) return 'door';
    const mx = ea.ax + ea.ux * (lo + hi) / 2, my = ea.ay + ea.uy * (lo + hi) / 2;
    const wall = L.walls.some((w) => { const l = wlen(w); if (l < 0.01) return false; const t = Math.max(0, Math.min(l, ((mx - w.x1) * (w.x2 - w.x1) + (my - w.y1) * (w.y2 - w.y1)) / l)); return dist(mx, my, w.x1 + (w.x2 - w.x1) * t / l, w.y1 + (w.y2 - w.y1) * t / l) < 0.08; });
    if (!wall) return 'open';
  }
  return null;
}
function splitUnits(info, L) {
  const common = info.filter((r) => COMMON.test(norm(r.rm.name)));
  const priv = info.filter((r) => !common.includes(r));
  if (!common.length) return { common, units: [priv] };
  const seen = new Set(), units = [];
  for (const r of priv) {
    if (seen.has(r)) continue;
    const comp = [r]; seen.add(r);
    for (let i = 0; i < comp.length; i++) for (const q of priv) if (!seen.has(q) && roomsTouch(comp[i], q, L)) { seen.add(q); comp.push(q); }
    units.push(comp);
  }
  // o cameră fără ușă spre casa scării sau spre afară ține de apartamentul vecin (cu care are un perete comun)
  const all = info.map((r) => r.rm);
  const hasEntry = (u) => u.some((r) => r.edges.some((e) => e.ops.some((p) => {
    if (p.o.type !== 'door') return false;
    const ox = e.ax + e.ux * p.s - e.nx * (e.t / 2 + 0.25), oy = e.ay + e.uy * p.s - e.ny * (e.t / 2 + 0.25);
    return common.some((c) => inPoly(ox, oy, c.rm.pts)) || !all.some((rm) => inPoly(ox, oy, rm.pts));
  })));
  const shares = (a, b) => a.edges.some((ea) => b.edges.some((eb) => Math.abs(ea.ux * eb.uy - ea.uy * eb.ux) < 0.02 && Math.abs((eb.ax - ea.ax) * -ea.uy + (eb.ay - ea.ay) * ea.ux) < 0.2 &&
    Math.min(ea.len, Math.max((eb.ax - ea.ax) * ea.ux + (eb.ay - ea.ay) * ea.uy, (eb.bx - ea.ax) * ea.ux + (eb.by - ea.ay) * ea.uy)) - Math.max(0, Math.min((eb.ax - ea.ax) * ea.ux + (eb.ay - ea.ay) * ea.uy, (eb.bx - ea.ax) * ea.ux + (eb.by - ea.ay) * ea.uy)) > 0.4));
  for (const u of units.filter((x) => !hasEntry(x))) {
    const host = units.find((v) => v !== u && v.length && hasEntry(v) && v.some((a) => u.some((b) => shares(a, b))));
    if (host) { host.push(...u); u.length = 0; }
  }
  return { common, units: units.filter((u) => u.length) };
}

// ---------- calculul instalațiilor pentru un nivel ----------
// ctx: { H, elev, base (de la parter), gaz (casa are gaz), unitNo (numărul primului apartament) }
export function planLevel(L, ctx) {
  const H = ctx.H || 2.7, pts = [], runs = [], notes = [], gaz = ctx.gaz !== false;
  const items = L.items || [];
  const rooms = (L.rooms || []).filter((r) => r.pts && r.pts.length >= 3 && Math.abs(area(r.pts)) > 1);
  const inRoom = (x, y) => rooms.some((r) => inPoly(x, y, r.pts));
  const exterior = (w) => {
    const l = wlen(w); if (l < 0.01) return true;
    const nx = -(w.y2 - w.y1) / l, ny = (w.x2 - w.x1) / l, mx = (w.x1 + w.x2) / 2, my = (w.y1 + w.y2) / 2, o = w.t / 2 + 0.2;
    return !(inRoom(mx + nx * o, my + ny * o) && inRoom(mx - nx * o, my - ny * o));
  };
  const wallOf = (e) => L.walls.find((w) => { if (Math.abs((w.x1 - e.ax) * e.nx + (w.y1 - e.ay) * e.ny) > 0.08 || Math.abs((w.x2 - e.ax) * e.nx + (w.y2 - e.ay) * e.ny) > 0.08) return false; const s1 = (w.x1 - e.ax) * e.ux + (w.y1 - e.ay) * e.uy, s2 = (w.x2 - e.ax) * e.ux + (w.y2 - e.ay) * e.uy; return Math.max(s1, s2) > 0.05 && Math.min(s1, s2) < e.len - 0.05; });
  const info = rooms.map((rm) => ({ rm, kind: roomKind(rm, items), edges: roomEdges(rm, L), c: center(rm.pts), area: Math.abs(area(rm.pts)) }));
  if (!info.length) return { pts, runs, notes: ['Nu există camere pe acest nivel.'], qty: {}, units: 0 };
  const { common, units } = splitUnits(info, L);
  const multi = common.length > 0;
  const top = H - 0.3; // cablurile merg pe sub tavan, la 30 cm
  const add = (kind, p, label, extra = {}) => { const q = { kind, ...p, label, ...extra }; pts.push(q); return q; };
  const inward = (p) => [Math.sin(p.ang), Math.cos(p.ang)];
  const along = (p) => [Math.cos(p.ang), -Math.sin(p.ang)];
  const shift = (p, a, n, h) => { const [ux, uy] = along(p), [nx, ny] = inward(p); return { x: p.x + ux * a + nx * n, y: p.y + uy * a + ny * n, h: h ?? p.h, ang: p.ang }; };
  const xyz = (p, h) => [p.x, h ?? p.h, p.y];

  // ---------- tabloul general și racordurile blocului (doar la clădirile cu apartamente) ----------
  let main = ctx.base && ctx.base.main;
  if (multi && !main) {
    let door = null;
    for (const r of common) for (const e of r.edges) for (const p of e.ops) if (p.o.type === 'door' && exterior(p.w) && !door) door = { e, p };
    const r0 = common[0], e0 = door ? door.e : r0.edges[0];
    const s = door ? (door.p.a - 0.6 > 0.3 ? door.p.a - 0.6 : door.p.b + 0.6) : e0.len / 2;
    main = onEdge(e0, Math.max(0.3, Math.min(e0.len - 0.3, s)), 1.6);
  }
  if (multi && main) {
    if (!ctx.elev) {
      add('tablou_general', main, 'Tablou general al blocului (contoare electrice)');
      add('robinet_general', shift(main, 0.6, 0, 0.4), 'Branșament apă + robinet general al blocului (închide apa la tot blocul)');
      if (gaz) add('contor_gaz', shift(main, -0.6, 0, 1.2), 'Branșament gaz + robinet general de gaz al blocului');
    }
    // coloanele blocului urcă prin casa scării
    runs.push({ k: 'coloana_el', pts: [[main.x, -ctx.elev + 1.6, main.y], [main.x, H, main.y]], label: 'Coloană electrică a blocului' });
    const wm = shift(main, 0.6, 0, 0);
    runs.push({ k: 'rece', pts: [[wm.x, -ctx.elev + 0.12, wm.y], [wm.x, H, wm.y]], label: 'Coloană apă rece a blocului', flow: 1 });
    if (gaz) { const gm = shift(main, -0.6, 0, 0); runs.push({ k: 'gaz', pts: [[gm.x, -ctx.elev + 1.2, gm.y], [gm.x, H, gm.y]], label: 'Coloană gaz a blocului (aparentă)' }); }
  }

  let unitNo = ctx.unitNo || 1; const qty0 = { heatW: 0 };
  const allWet = [];
  for (const unit of units) {
    if (!unit.length) continue;
    const name = multi ? `Apartament ${unitNo}` : ''; let boil = null;
    const lab = (s) => (name ? `${name}: ${s}` : s);
    const roomOf = (x, y) => unit.find((r) => inPoly(x, y, r.rm.pts));
    // intrarea unității: ușa spre casa scării sau spre exterior
    let door = null;
    for (const r of unit) for (const e of r.edges) for (const p of e.ops) {
      if (p.o.type !== 'door' || door) continue;
      const ox = e.ax + e.ux * p.s - e.nx * (e.t / 2 + 0.25), oy = e.ay + e.uy * p.s - e.ny * (e.t / 2 + 0.25);
      const outside = common.find((c) => inPoly(ox, oy, c.rm.pts)) || !inRoom(ox, oy);
      if (outside) door = { e, p, r };
    }
    // tabloul: lângă ușa de intrare, pe interior (în case cu etaje: deasupra tabloului de la parter)
    let panel = !multi && ctx.base && ctx.base.panel;
    if (!panel) {
      if (door) { const s = door.p.b + 0.35 < door.e.len - 0.2 ? door.p.b + 0.35 : door.p.a - 0.35; panel = onEdge(door.e, Math.max(0.2, s), 1.6); }
      else { const e = unit[0].edges[0]; panel = onEdge(e, Math.min(0.5, e.len / 2), 1.6); }
    }
    add('tablou', panel, lab(multi ? 'Tablou electric al apartamentului (siguranțe + diferențial) și cutie media' : ctx.elev > 0 ? 'Tablou electric de etaj' : 'Tablou electric (siguranțe + diferențial) și cutie media (internet, TV)'));
    if (multi && main) runs.push({ k: 'coloana_el', pts: [[main.x, top, main.y], [panel.x, top, main.y], [panel.x, top, panel.y], [panel.x, panel.h, panel.y]], label: lab('Alimentare tablou din coloana blocului') });
    else if (ctx.elev > 0) runs.push({ k: 'coloana_el', pts: [[panel.x, -ctx.elev + 1.6, panel.y], [panel.x, 1.6, panel.y]], label: 'Coloană din tabloul de la parter' });
    const drop = (p) => [[panel.x, panel.h, panel.y], [panel.x, top, panel.y], [p.x, top, panel.y], [p.x, top, p.y], [p.x, p.h, p.y]];

    // ---------- bucătăria: unde stau chiuveta și aragazul ----------
    // pe corpul de bucătărie: chiuveta într-o treime, plita în cealaltă (cel puțin 60 cm între ele)
    const counter = items.find((it) => /^bucatarie/.test(it.type) && roomOf(it.x, it.y));
    const island = items.find((it) => it.type === 'insula' && roomOf(it.x, it.y));
    let sinkAt = null, stoveAt = null;
    if (counter) {
      const r = counter.rot * DEG, c = Math.cos(r), s = Math.sin(r), q = counter.w >= 1.4 ? counter.w / 4 : 0;
      sinkAt = { x: counter.x - c * q, y: counter.y - s * q, top: (counter.h || 0.9) + 0.01, it: counter };
      stoveAt = island && counter.w < 1.4 ? { x: island.x, y: island.y, top: (island.h || 0.92) + 0.01, it: island } : { x: counter.x + c * q, y: counter.y + s * q, top: (counter.h || 0.9) + 0.01, it: counter, ang: -r };
    }

    // ---------- electricitate, cameră cu cameră ----------
    for (const r of unit) {
      const R = RULES[r.kind] || RULES.altul;
      const perim = r.edges.reduce((s, e) => s + e.len, 0);
      const lights = [];
      const lc = r.area > 22 ? [[r.c[0] - (r.rm.pts[1][0] - r.rm.pts[0][0]) / 4, r.c[1]], [r.c[0] + (r.rm.pts[1][0] - r.rm.pts[0][0]) / 4, r.c[1]]] : [r.c];
      for (const [x, y] of lc) if (inPoly(x, y, r.rm.pts)) lights.push(add('lumina', { x, y, h: H - 0.02, ang: 0 }, lab(`Punct de lumină: ${r.rm.name}`)));
      if (lights.length) runs.push({ k: 'lumina', pts: drop(lights[0]), label: lab(`Circuit lumină: ${r.rm.name}`) });
      for (let i = 1; i < lights.length; i++) runs.push({ k: 'lumina', pts: [[lights[i - 1].x, top, lights[i - 1].y], [lights[i].x, top, lights[i].y], [lights[i].x, lights[i].h, lights[i].y]], label: lab(`Lumină: ${r.rm.name}`) });
      for (const e of r.edges) for (const p of e.ops) {
        if (p.o.type !== 'door' || /garaj/.test(p.o.style || '')) continue;
        const s = p.b + 0.15 < e.len - 0.05 ? p.b + 0.15 : p.a - 0.15;
        if (s < 0.05) continue;
        const sw = add('intrerupator', onEdge(e, s, 1.05), lab(`Întrerupător: ${r.rm.name}`));
        if (lights[0]) runs.push({ k: 'lumina', pts: [[lights[0].x, top, lights[0].y], [sw.x, top, lights[0].y], [sw.x, top, sw.y], [sw.x, sw.h, sw.y]], label: lab(`Comandă lumină: ${r.rm.name}`) });
      }
      const spans = [];
      for (const e of r.edges) for (const [a, b] of freeSpans(e)) spans.push({ e, a, b });
      const free = spans.reduce((s, x) => s + x.b - x.a, 0);
      const n = Math.min(Math.max(R.prize, R.perM ? Math.ceil(perim / R.perM) : 0), Math.floor(free / 0.6));
      const sockets = [];
      for (let i = 0; i < n; i++) {
        let target = (free * (i + 0.5)) / n;
        for (const sp of spans) { const l = sp.b - sp.a; if (target <= l) { sockets.push(add('priza', onEdge(sp.e, sp.a + target, 0.3), lab(`Priză dublă: ${r.rm.name}`), { e: sp.e, s: sp.a + target })); break; } target -= l; }
      }
      const inside = items.filter((it) => inPoly(it.x, it.y, r.rm.pts));
      for (const it of inside) {
        const ne = nearestEdge(r.edges, it.x, it.y); if (!ne) continue;
        const ty = it.type;
        if (/^(bucatarie|insula)/.test(ty)) {
          const c = Math.max(2, Math.round(it.w / 1.2));
          for (let k = 0; k < c; k++) { const off = (k - (c - 1) / 2) * (it.w / c); const s = Math.max(0.2, Math.min(ne.e.len - 0.2, ne.s + off)); sockets.push(add('priza', onEdge(ne.e, s, 1.1), lab('Priză blat bucătărie (deasupra blatului, la 1,10 m)'), { e: ne.e, s })); }
        } else if (ty === 'coloana') { const q = add('putere', onEdge(ne.e, ne.s, 0.6), lab('Priză cuptor încorporat (circuit separat 16 A)')); runs.push({ k: 'priza', pts: drop(q), label: lab('Circuit cuptor') }); }
        else if (/^frigider/.test(ty)) { const q = add('priza', onEdge(ne.e, ne.s, 0.4), lab('Priză frigider (circuit separat)')); runs.push({ k: 'priza', pts: drop(q), label: lab('Circuit frigider') }); }
        else if (/^hota/.test(ty)) { const q = add('priza', onEdge(ne.e, ne.s, 2.1), lab('Priză hotă (la 2,10 m, ascunsă de hotă)')); runs.push({ k: 'priza', pts: drop(q), label: lab('Circuit hotă') }); }
        else if (/^sauna_(interior|neagra)$/.test(ty)) { const q = add('putere', onEdge(ne.e, ne.s, 1.6), lab('Doză saună: circuit separat 16 A cu diferențial 30 mA (încălzitor 3,5–9 kW: 230 V sau 400 V, după model)')); runs.push({ k: 'putere', pts: drop(q), label: lab('Circuit saună') }); }
        else if (/^uscator_(jet|inox|clasic|compact|slim)$/.test(ty) || ty === 'vinoteca_frigider' || ty === 'calorifer_prosop' || ty === 'centrala_alarma' || ty === 'baterie_casa') {
          const NM = { vinoteca_frigider: 'Priză vitrină pentru vin', calorifer_prosop: 'Doză calorifer port-prosop electric (IP44, cu diferențial)', centrala_alarma: 'Priză centrală de alarmă (cu acumulator de rezervă)', baterie_casa: 'Racord baterie de casă (circuit separat, prin invertor)' };
          const q = add('priza', onEdge(ne.e, ne.s, ty === 'calorifer_prosop' ? 0.3 : 1.2), lab(NM[ty] || 'Priză uscător de mâini (circuit separat 16 A, IP44)')); runs.push({ k: 'priza', pts: drop(q), label: lab('Circuit ' + (NM[ty] ? NM[ty].split(' (')[0].toLowerCase() : 'uscător de mâini')) }); }
        else if (ty === 'dus_hidromasaj') { const q = add('priza', onEdge(ne.e, ne.s, 1.9), lab('Alimentare cabină hidromasaj (lumină, ventilator), IP44, cu diferențial 30 mA')); runs.push({ k: 'priza', pts: drop(q), label: lab('Circuit cabină hidromasaj') }); }
        else if (ty === 'coloana_spalat') { for (const [hh, nm] of [[1.0, 'mașină de spălat'], [1.9, 'uscător']]) { const q = add('priza', onEdge(ne.e, ne.s, hh), lab(`Priză ${nm}, IP44, cu împământare (circuit separat)`)); runs.push({ k: 'priza', pts: drop(q), label: lab(`Circuit ${nm}`) }); } }
        else if (ty === 'masina_spalat') { const q = add('priza', onEdge(ne.e, ne.s, 1.0), lab('Priză mașină de spălat, IP44, cu împământare (circuit separat)')); runs.push({ k: 'priza', pts: drop(q), label: lab('Circuit mașină de spălat') }); }
        else if (/^lavoar/.test(ty) && (r.kind === 'baie' || r.kind === 'wc')) { const s = Math.min(ne.e.len - 0.2, ne.s + it.w / 2 + 0.25); sockets.push(add('priza', onEdge(ne.e, s, 1.2), lab('Priză baie IP44 cu capac (lângă oglindă, la 60 cm de apă)'), { e: ne.e, s })); }
      }
      if (sockets.length) {
        const order = sockets.map((q) => ({ q, p: perimPos(r.edges, q.e, q.s) })).sort((a, b) => a.p - b.p);
        runs.push({ k: 'priza', pts: drop(order[0].q), label: lab(`Circuit prize: ${r.rm.name}`) });
        for (let i = 1; i < order.length; i++) {
          const a = order[i - 1].q, b = order[i].q, path = [[a.x, a.h, a.y]];
          const hh = Math.min(a.h, b.h) <= 0.35 ? 0.3 : 1.1;
          path.push([a.x, hh, a.y]);
          let ei = r.edges.indexOf(a.e); const eb = r.edges.indexOf(b.e);
          while (ei !== eb && ei >= 0 && eb >= 0) { const e = r.edges[ei]; const c = onEdge(e, e.len, hh); path.push([c.x, hh, c.y]); ei = (ei + 1) % r.edges.length; }
          path.push([b.x, hh, b.y], [b.x, b.h, b.y]);
          runs.push({ k: 'priza', pts: path, label: lab(`Prize: ${r.rm.name}`) });
        }
      }
      const media = inside.find((it) => /tv|birou|pat/.test(it.type));
      const longest = r.edges.slice().sort((a, b) => b.len - a.len)[0];
      const at = (k, label, j) => {
        let e = longest, s = longest ? longest.len / 2 + j * 0.25 : 0;
        if (media) { const ne = nearestEdge(r.edges, media.x, media.y); e = ne.e; s = Math.max(0.2, Math.min(e.len - 0.2, ne.s + j * 0.25 + 0.4)); }
        if (!e) return; const q = add(k, onEdge(e, s, 0.3), lab(`${label}: ${r.rm.name}`)); runs.push({ k: k === 'rj45' ? 'internet' : 'tv', pts: drop(q), label: lab(`${label}: ${r.rm.name}`) });
      };
      for (let j = 0; j < R.rj; j++) at('rj45', 'Priză internet RJ45', j);
      for (let j = 0; j < R.tv; j++) at('tvpriza', 'Priză TV', R.rj + j);
    }

    // ---------- aragazul / plita ----------
    let stoveWall = null;
    if (stoveAt) {
      const r = roomOf(stoveAt.x, stoveAt.y) || unit[0];
      const ne = nearestEdge(r.edges, stoveAt.x, stoveAt.y);
      stoveWall = onEdge(ne.e, ne.s, 0.6);
      add('plita', { x: stoveAt.x, y: stoveAt.y, h: stoveAt.top, ang: stoveWall.ang }, lab(gaz ? 'Plită pe gaz (aragaz): la cel puțin 60 cm de chiuvetă și 30 cm de perete lateral, sub hotă' : 'Plită electrică / cu inducție: la cel puțin 60 cm de chiuvetă, sub hotă'));
      if (gaz) {
        const q = add('priza', shift(stoveWall, -0.3, 0, 0.6), lab('Priză pentru aprinderea electrică a plitei pe gaz'));
        runs.push({ k: 'priza', pts: drop(q), label: lab('Circuit aprindere plită') });
      } else {
        const q = add('putere', stoveWall, lab('Doză plită electrică (circuit separat 32 A, cablu 3×6)'));
        runs.push({ k: 'putere', pts: drop(q), label: lab('Circuit plită electrică') });
      }
    }

    // ---------- apă și canalizare ----------
    const wet = [];
    for (const it of items) {
      const ty = it.type; let f = null;
      if (!roomOf(it.x, it.y)) continue;
      if (/^wc/.test(ty)) f = { kind: 'wc', hot: false, drain: 110, name: 'Toaletă' };
      else if (ty === 'bidet') f = { kind: 'lavoar', hot: true, drain: 50, name: 'Bideu', top: 0.4 };
      else if (/^lavoar/.test(ty)) f = { kind: 'lavoar', hot: true, drain: 50, name: 'Lavoar', top: Math.max(0.8, (it.elev || 0) + (it.h || 0.85)) };
      else if (/^dus/.test(ty)) f = { kind: 'dus', hot: true, drain: 50, name: 'Duș' };
      else if (/^cada/.test(ty)) f = { kind: 'cada', hot: true, drain: 50, name: 'Cadă' };
      else if (ty === 'masina_spalat' || ty === 'coloana_spalat') f = { kind: 'masina', hot: false, drain: 50, name: 'Mașină de spălat' };
      else if (ty === 'dulap_baie') f = { kind: 'lavoar', hot: true, drain: 50, name: 'Lavoar cu dulap', top: (it.elev || 0.35) + (it.h || 0.5) };
      if (f) wet.push({ ...f, it, x: it.x, y: it.y });
    }
    if (sinkAt) wet.push({ kind: 'lavoar', hot: true, drain: 50, name: 'Chiuvetă bucătărie', top: sinkAt.top, it: sinkAt.it, x: sinkAt.x, y: sinkAt.y });
    for (const w of wet) { const r = roomOf(w.x, w.y); const ne = r && nearestEdge(r.edges, w.x, w.y); w.p = ne ? onEdge(ne.e, ne.s, 0) : null; }
    const wetOk = wet.filter((w) => w.p);
    const needGas = gaz && (stoveAt || wetOk.some((w) => w.hot));
    if (wetOk.length || needGas) {
      // contorul de apă (și de gaz): în casa scării la blocuri, pe peretele exterior la case
      let inlet = !multi && ctx.base && ctx.base.inlet;
      if (!inlet) {
        const ref = wetOk.length ? wetOk : [{ p: stoveWall || panel }];
        const cx = ref.reduce((s, w) => s + w.p.x, 0) / ref.length, cy = ref.reduce((s, w) => s + w.p.y, 0) / ref.length;
        let best = null;
        for (const r of unit) for (const e of r.edges) {
          const ws = wallOf(e); if (!ws) continue;
          const mx = e.ax + e.ux * e.len / 2 - e.nx * (e.t / 2 + 0.25), my = e.ay + e.uy * e.len / 2 - e.ny * (e.t / 2 + 0.25);
          const ok = multi ? common.some((c) => inPoly(mx, my, c.rm.pts)) || exterior(ws) : exterior(ws);
          if (!ok) continue;
          for (const [a, b] of freeSpans(e, 0.15, 0.2)) { const s = Math.max(a, Math.min(b, (cx - e.ax) * e.ux + (cy - e.ay) * e.uy)); const p = onEdge(e, s, 0); const d = dist(p.x, p.y, cx, cy); if (!best || d < best.d) best = { d, p }; }
        }
        inlet = best ? best.p : (wetOk[0] ? wetOk[0].p : panel);
      }
      add('racord', { ...inlet, h: 0.35 }, lab(ctx.elev > 0 && !multi ? 'Coloane apă, canalizare (și gaz) de la parter' : 'Contor apă + robinet general (închide toată apa ca să schimbi ceva)'));
      add('distribuitor', shift(inlet, 0.45, 0, 0.45), lab('Distribuitor (cutie în perete cu câte un robinet pe fiecare traseu: închizi doar ce repari)'));
      boil = shift(inlet, -0.55, 0.25, 1.45);
      add('boiler', boil, lab(gaz ? 'Centrală termică pe gaz (apă caldă + încălzire), cu tub de evacuare prin peretele exterior; revizie anuală obligatorie' : 'Boiler electric (apă caldă), circuit separat 16 A'));
      if (!gaz) { const q = add('priza', shift(boil, 0.35, -0.25, 1.9), lab('Priză boiler (circuit separat)')); runs.push({ k: 'priza', pts: drop(q), label: lab('Circuit boiler') }); }
      else { const q = add('priza', shift(boil, 0.35, -0.25, 1.9), lab('Priză centrală (pompă și aprindere)')); runs.push({ k: 'priza', pts: drop(q), label: lab('Circuit centrală') }); }

      // legătura la coloane
      if (multi && main) {
        const wm = shift(main, 0.6, 0, 0);
        runs.push({ k: 'rece', pts: [[wm.x, 0.12, wm.y], [inlet.x, 0.12, wm.y], [inlet.x, 0.12, inlet.y], [inlet.x, 0.35, inlet.y]], label: lab('Apă rece de la coloana blocului la contor'), flow: 1 });
      } else if (ctx.elev > 0) {
        runs.push({ k: 'rece', pts: [[inlet.x + 0.05, -ctx.elev, inlet.y], [inlet.x + 0.05, 0.12, inlet.y]], label: 'Coloană apă rece', flow: 1 });
        runs.push({ k: 'calda', pts: [[inlet.x - 0.05, -ctx.elev, inlet.y], [inlet.x - 0.05, 0.18, inlet.y]], label: 'Coloană apă caldă', flow: 1 });
      }
      // coloana de canalizare: coboară până sub parter; la bază are piesă de curățare
      const st = shift(inlet, 0.15, 0.12, 0);
      if (multi || ctx.elev > 0) runs.push({ k: 'scurgere110', pts: [[st.x, -0.1, st.y], [st.x, -ctx.elev - 0.4, st.y]], label: lab('Coloană de canalizare Ø110') });
      if (!ctx.elev) add('curatare', { ...st, h: 0.25 }, lab('Piesă de curățare / vizitare a canalizării (aici se desfundă coloana)'));

      // gazul: țeava merge aparent pe perete, sub tavan, cu robinet înaintea fiecărui aparat
      if (gaz) {
        const gm = add('contor_gaz', shift(inlet, multi ? -1.1 : -1.2, 0, 1.4), lab(multi ? 'Contor gaz al apartamentului (în casa scării) + robinet de închidere' : 'Contor gaz în firidă pe fațadă + robinet de închidere'));
        if (multi && main) { const g0 = shift(main, -0.6, 0, 0); runs.push({ k: 'gaz', pts: [[g0.x, top + 0.1, g0.y], [gm.x, top + 0.1, g0.y], [gm.x, top + 0.1, gm.y], [gm.x, gm.h, gm.y]], label: lab('Gaz de la coloana blocului la contor') }); }
        else if (ctx.elev > 0) runs.push({ k: 'gaz', pts: [[gm.x, -ctx.elev + 1.4, gm.y], [gm.x, 1.4, gm.y]], label: 'Coloană gaz (aparentă)' });
        const gtop = top + 0.1;
        const gasTo = (p, label) => { runs.push({ k: 'gaz', pts: [[gm.x, gm.h, gm.y], [gm.x, gtop, gm.y], [p.x, gtop, gm.y], [p.x, gtop, p.y], [p.x, p.h, p.y]], label: lab(label) }); };
        gasTo(boil, 'Gaz la centrală');
        add('robinet_gaz', shift(boil, 0, -0.25, 1.0), lab('Robinet de gaz al centralei (mâner galben)'));
        if (stoveWall) {
          const v = add('robinet_gaz', shift(stoveWall, 0.4, 0, 0.7), lab('Robinet de gaz al plitei (mâner galben, mereu la vedere și la îndemână)'));
          gasTo(v, 'Gaz la plită');
          runs.push({ k: 'gaz', pts: [[v.x, v.h, v.y], [stoveAt.x, stoveAt.top - 0.15, stoveAt.y]], label: lab('Furtun / racord de gaz la plită (se schimbă la 5 ani)') });
          const r = roomOf(stoveAt.x, stoveAt.y) || unit[0];
          const ne = nearestEdge(r.edges, stoveAt.x + 1, stoveAt.y);
          add('detector_gaz', { ...onEdge(ne.e, ne.s, H - 0.3) }, lab('Detector de gaz cu electrovalvă (sus, la 30 cm de tavan: gazul metan urcă)'));
        }
      }

      for (const w of wetOk) {
        const p = w.p, [nx, ny] = inward(p), [ux, uy] = along(p);
        const tap = { x: p.x + nx * 0.22, y: p.y + ny * 0.22 };
        let cold, hot, drainStart;
        if (w.kind === 'lavoar') {
          const t = w.top || 0.85;
          cold = shift(p, -0.1, 0, 0.5); hot = shift(p, 0.1, 0, 0.5);
          add('valva', cold, lab(`${w.name}: robinet colțar apă rece. Îl închizi (spre dreapta) ca să schimbi furtunul sau bateria`), { color: '#1e6fd9' });
          if (w.hot) add('valva', hot, lab(`${w.name}: robinet colțar apă caldă`), { color: '#e03b2f' });
          for (const v of w.hot ? [cold, hot] : [cold]) runs.push({ k: 'flex', pts: [[v.x, 0.5, v.y], [v.x + nx * 0.07, 0.5, v.y + ny * 0.07], [tap.x + (v === cold ? -ux : ux) * 0.02, t - 0.05, tap.y + (v === cold ? -uy : uy) * 0.02]], label: lab(`${w.name}: furtun flexibil de la robinetul colțar la baterie (se schimbă la 5–10 ani)`) });
          add('baterie', { ...tap, h: t, ang: p.ang }, lab(`${w.name}: baterie (robinet). Se fixează pe blat cu piuliță dedesubt`));
          const dh = t - 0.38;
          runs.push({ k: 'sifon', smooth: true, pts: [[tap.x, t - 0.1, tap.y], [tap.x, dh - 0.02, tap.y], [tap.x - nx * 0.05, dh - 0.07, tap.y - ny * 0.05], [tap.x - nx * 0.11, dh, tap.y - ny * 0.11], [p.x + nx * 0.01, dh, p.y + ny * 0.01]], label: lab(`${w.name}: sifon. Desfaci piulițele de plastic cu mâna (pune o găleată dedesubt) ca să-l cureți sau schimbi`) });
          drainStart = [p.x, dh, p.y];
        } else if (w.kind === 'wc') {
          cold = shift(p, 0.22, 0, 0.18);
          add('valva', cold, lab('Toaletă: robinet colțar pentru rezervor. Îl închizi ca să schimbi mecanismul sau furtunul'), { color: '#1e6fd9' });
          runs.push({ k: 'flex', pts: [[cold.x, 0.18, cold.y], [cold.x + nx * 0.06, 0.18, cold.y + ny * 0.06], [p.x + nx * 0.12 + ux * 0.12, 0.4, p.y + ny * 0.12 + uy * 0.12]], label: lab('Toaletă: furtun flexibil la rezervor') });
          drainStart = [p.x + nx * 0.18, 0.18, p.y + ny * 0.18];
          add('racord_wc', { x: p.x + nx * 0.06, y: p.y + ny * 0.06, h: 0.18, ang: p.ang }, lab('Toaletă: racord Ø110 cu manșon de cauciuc (se schimbă garnitura dacă curge la bază)'));
        } else if (w.kind === 'dus' || w.kind === 'cada') {
          const mh = w.kind === 'dus' ? 1.1 : 0.75;
          cold = shift(p, -0.08, 0, mh); hot = shift(p, 0.08, 0, mh);
          add('baterie_perete', { ...p, h: mh }, lab(`${w.name}: baterie pe perete. Robinetele de închidere sunt în distribuitor`));
          if (w.kind === 'dus') { add('cap_dus', { ...p, h: 2.05 }, lab('Duș: pară de duș (se desface și se curăță de calcar)')); runs.push({ k: 'flex', pts: [[p.x + nx * 0.06, mh, p.y + ny * 0.06], [p.x + nx * 0.06, 2.0, p.y + ny * 0.06]], label: lab('Duș: bară cu țeavă de duș') }); }
          const dx = w.kind === 'dus' ? w.x : p.x + nx * 0.2, dy = w.kind === 'dus' ? w.y : p.y + ny * 0.2;
          add('scurgere_pardoseala', { x: dx, y: dy, h: w.kind === 'dus' ? 0.012 : 0.05, ang: p.ang }, lab(`${w.name}: scurgere cu sifon. Grătarul se ridică și sifonul se curăță de păr`));
          drainStart = [dx, 0.0, dy];
        } else if (w.kind === 'masina') {
          cold = shift(p, 0.15, 0, 0.8);
          add('valva', cold, lab('Mașină de spălat: robinet cu racord pentru furtun (3/4")'), { color: '#1e6fd9' });
          const d0 = shift(p, -0.15, 0, 0.6);
          add('racord_masina', d0, lab('Mașină de spălat: scurgere cu sifon în perete, la 60 cm'));
          drainStart = [d0.x, 0.6, d0.y];
        }
        allWet.push(w);
        // țevile de la distribuitor: în șapă, apoi urcă în perete
        const dist0 = shift(inlet, 0.45, 0, 0.12);
        if (cold) runs.push({ k: 'rece', pts: [[dist0.x, 0.12, dist0.y], [cold.x, 0.12, dist0.y], [cold.x, 0.12, cold.y], [cold.x, cold.h, cold.y]], label: lab(`Apă rece: ${w.name}`), flow: 1 });
        if (w.hot && hot) runs.push({ k: 'calda', pts: [[boil.x, boil.h - 0.4, boil.y], [boil.x, 0.18, boil.y], [hot.x, 0.18, boil.y], [hot.x, 0.18, hot.y], [hot.x, hot.h, hot.y]], label: lab(`Apă caldă: ${w.name}`), flow: 1 });
        // scurgerea: coboară în perete până sub podea și merge cu pantă de 2% spre coloană / ieșire
        const k = w.drain === 110 ? 'scurgere110' : 'scurgere50';
        const [sx, sh, sy] = drainStart, out = multi || ctx.elev > 0 ? st : inlet;
        const Lh = Math.abs(sx - out.x) + Math.abs(sy - out.y), d0 = -0.06, d1 = d0 - 0.02 * Lh, mid = d0 - 0.02 * Math.abs(sy - out.y);
        runs.push({ k, pts: [[sx, sh, sy], [sx, d0, sy], [sx, mid, out.y], [out.x, d1, out.y]], label: lab(`Canalizare ${w.drain === 110 ? 'Ø110' : 'Ø50'}: ${w.name}`), flow: -1 });
      }
    }

    // ---------- încălzirea: calorifere și/sau încălzire în pardoseală, de la centrală ----------
    const heat = ctx.heat || 'mixt';
    if (heat !== 'niciuna') {
      if (!boil) { boil = shift(panel, -0.7, 0.25, 1.45); add('boiler', boil, lab(gaz ? 'Centrală termică pe gaz (încălzire)' : 'Centrală / pompă de căldură (încălzire)')); }
      const FLOOR_KINDS = heat === 'pardoseala' ? null : new Set(['baie', 'wc', 'bucatarie', 'hol']);
      let col = null;
      for (const r of unit) {
        if (['balcon', 'garaj', 'debara'].includes(r.kind) || r.area < 2) continue;
        const W = Math.round(r.area * (r.kind === 'baie' || r.kind === 'wc' ? 120 : 100) / 50) * 50; // necesar de căldură estimat
        const floor = heat === 'pardoseala' || (heat === 'mixt' && FLOOR_KINDS.has(r.kind));
        if (floor) {
          if (!col) col = add('colector', shift(boil, 0.75, -0.25, 0.55), lab('Distribuitor încălzire în pardoseală (colector), cu câte un robinet pe fiecare cameră'));
          // serpentina: dus-întors pe lungimea camerei, la 4 cm sub pardoseala finită
          const xs = r.rm.pts.map((p) => p[0]), ys = r.rm.pts.map((p) => p[1]);
          const bx0 = Math.min(...xs) + 0.25, bx1 = Math.max(...xs) - 0.25, by0 = Math.min(...ys) + 0.25, by1 = Math.max(...ys) - 0.25;
          if (bx1 - bx0 < 0.4 || by1 - by0 < 0.4) continue;
          const alongXr = bx1 - bx0 >= by1 - by0, step = 0.3, loop = [];
          const n = Math.max(2, Math.floor((alongXr ? by1 - by0 : bx1 - bx0) / step));
          for (let i = 0; i <= n; i++) {
            const c = (alongXr ? by0 : bx0) + i * ((alongXr ? by1 - by0 : bx1 - bx0) / n);
            const a = i % 2 ? [alongXr ? bx1 : c, alongXr ? c : by1] : [alongXr ? bx0 : c, alongXr ? c : by0];
            const b = i % 2 ? [alongXr ? bx0 : c, alongXr ? c : by0] : [alongXr ? bx1 : c, alongXr ? c : by1];
            if (!inPoly(a[0], a[1], r.rm.pts) || !inPoly(b[0], b[1], r.rm.pts)) continue;
            loop.push([a[0], 0.04, a[1]], [b[0], 0.04, b[1]]);
          }
          if (loop.length < 4) continue;
          const first = loop[0], last = loop[loop.length - 1];
          runs.push({ k: 'pardoseala', pts: loop, label: lab(`Încălzire în pardoseală: ${r.rm.name} (~${W} W, ${Math.round(r.area / 0.15)} m de țeavă la pas 15 cm)`), meters: r.area / 0.15, flow: 1 });
          runs.push({ k: 'tur', pts: [[col.x - 0.05, 0.4, col.y], [col.x - 0.05, 0.04, col.y], [first[0], 0.04, col.y], [first[0], 0.04, first[2]]], label: lab(`Tur pardoseală: ${r.rm.name}`), flow: 1 });
          runs.push({ k: 'retur', pts: [[last[0], 0.06, last[2]], [col.x + 0.05, 0.06, last[2]], [col.x + 0.05, 0.06, col.y], [col.x + 0.05, 0.4, col.y]], label: lab(`Retur pardoseală: ${r.rm.name}`), flow: 1 });
          (qty0.heatW += W);
          continue;
        }
        // caloriferul: sub cea mai mare fereastră (aerul rece de la geam se încălzește), altfel pe cel mai lung perete
        const own = items.find((it) => it.type === 'calorifer' && inPoly(it.x, it.y, r.rm.pts));
        let e = null, s0 = 0;
        if (own) { const ne = nearestEdge(r.edges, own.x, own.y); e = ne.e; s0 = ne.s; }
        else {
          let bestW = null;
          for (const ed of r.edges) for (const p of ed.ops) if (p.o.type === 'window' && (!bestW || p.o.w > bestW.p.o.w)) bestW = { e: ed, p };
          if (bestW) { e = bestW.e; s0 = bestW.p.s; } else { e = r.edges.slice().sort((a, b) => b.len - a.len)[0]; s0 = e.len / 2; }
        }
        const len = Math.max(0.6, Math.min(2.0, Math.round(W / 1000 / 0.1) * 0.1));
        const c = onEdge(e, s0, 0.45), cc = shift(c, 0, 0.05, 0.45);
        add('calorifer', { ...cc, len }, lab(`Calorifer ${r.rm.name}: ${len.toFixed(1)} m × 60 cm, ~${W} W (tip 22). Se aerisește toamna din ventilul de sus`));
        const a1 = shift(cc, -len / 2 - 0.04, 0.02, 0.75), a2 = shift(cc, len / 2 + 0.04, 0.02, 0.15);
        add('robinet_termostatic', a1, lab(`Robinet termostatic ${r.rm.name}: rotești capul ca să alegi temperatura`));
        add('detentor', a2, lab(`Detentor ${r.rm.name}: închizi aici și la robinetul termostatic ca să demontezi caloriferul fără să golești instalația`));
        runs.push({ k: 'tur', pts: [[boil.x - 0.06, boil.h - 0.4, boil.y], [boil.x - 0.06, 0.05, boil.y], [a1.x, 0.05, boil.y], [a1.x, 0.05, a1.y], [a1.x, 0.75, a1.y]], label: lab(`Tur calorifer: ${r.rm.name}`), flow: 1 });
        runs.push({ k: 'retur', pts: [[a2.x, 0.15, a2.y], [a2.x, 0.08, a2.y], [a2.x, 0.08, boil.y], [boil.x + 0.06, 0.08, boil.y], [boil.x + 0.06, boil.h - 0.4, boil.y]], label: lab(`Retur calorifer: ${r.rm.name}`), flow: 1 });
        qty0.heatW += W;
      }
    }
    unitNo++;
  }

  // ---------- cantități ----------
  const qty = { m: {}, n: {}, coturi: 0 };
  for (const r of runs) {
    if (r.k === 'flex' || r.k === 'sifon') { qty.n[r.k] = (qty.n[r.k] || 0) + 1; continue; }
    const l = (r.meters || pathLen(r.pts)) + (GROUP_OF[r.k] === 'el' || GROUP_OF[r.k] === 'net' ? 0.3 : 0);
    qty.m[r.k] = (qty.m[r.k] || 0) + l;
    if (GROUP_OF[r.k] !== 'el' && GROUP_OF[r.k] !== 'net') qty.coturi += Math.max(0, r.pts.length - 2);
  }
  for (const p of pts) qty.n[p.kind] = (qty.n[p.kind] || 0) + 1;
  qty.n.circuite = runs.filter((r) => /Circuit/.test(r.label)).length;
  qty.heatW = qty0.heatW;
  const firstPanel = pts.find((p) => p.kind === 'tablou'), firstInlet = pts.find((p) => p.kind === 'racord');
  return { pts, runs, qty, notes, panel: firstPanel, inlet: firstInlet, main, units: multi ? units.length : 0, unitNo };
}

// toate nivelurile; întoarce câte un plan pe nivel și totalul
export function planHouse(levels, opts = {}) {
  const res = []; let base = null, elev = 0, unitNo = 1;
  levels.forEach((L, i) => {
    const H = L.walls.length ? Math.max(...L.walls.map((w) => w.h)) : 2.7;
    const r = planLevel(L, { H, elev, base, gaz: opts.gaz, heat: opts.heat, unitNo });
    r.H = H; r.elev = elev;
    if (i === 0) base = { panel: r.panel, inlet: r.inlet, main: r.main };
    if (r.unitNo) unitNo = r.unitNo;
    res.push(r); elev += H + (opts.slab != null ? opts.slab : 0.25);
  });
  const total = { m: {}, n: {}, coturi: 0 };
  for (const r of res) { if (!r.qty || !r.qty.m) continue; for (const [k, v] of Object.entries(r.qty.m)) total.m[k] = (total.m[k] || 0) + v; for (const [k, v] of Object.entries(r.qty.n)) total.n[k] = (total.n[k] || 0) + v; total.coturi += r.qty.coturi; }
  total.apartamente = res.reduce((s, r) => s + (r.units || 0), 0);
  total.heatW = res.reduce((s, r) => s + ((r.qty && r.qty.heatW) || 0), 0);
  if (total.heatW) total.n.centrala_kw = Math.ceil(total.heatW * 1.2 / 1000);
  if (opts.solar && res.length) {
    const S = planSolar(levels, res, opts);
    if (S) {
      const top = res[res.length - 1]; top.pts.push(...S.pts); top.runs.push(...S.runs);
      for (const r of S.runs) total.m[r.k] = (total.m[r.k] || 0) + pathLen(r.pts);
      for (const p of S.pts) total.n[p.kind] = (total.n[p.kind] || 0) + 1;
      total.solar = S.info;
    }
  }
  return { levels: res, total };
}


// ---------- panouri solare fotovoltaice ----------
// Panourile se pun pe panta acoperișului cea mai apropiată de sud (sau pe suporturi la 30° pe acoperișul plat).
// Curentul: panouri (DC) → invertor → tablou (AC) → casă; surplusul merge în rețea prin contorul bidirecțional; opțional baterie.
const PW = 1.13, PL = 1.72, WATT = 430;
function planSolar(levels, res, opts) {
  const li = levels.length - 1, L = levels[li], R = res[li];
  if (!L.walls.length) return null;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const w of L.walls) { x0 = Math.min(x0, w.x1, w.x2); x1 = Math.max(x1, w.x1, w.x2); z0 = Math.min(z0, w.y1, w.y2); z1 = Math.max(z1, w.y1, w.y2); }
  const tm = Math.max(...L.walls.map((w) => w.t)) / 2; x0 -= tm; x1 += tm; z0 -= tm; z1 += tm;
  const H = R.H, roof = opts.roof || 'fara', north = (opts.north || 0) * DEG;
  const south = [Math.sin(north), Math.cos(north)];
  const pts = [], runs = [], panels = [];
  const alongX = x1 - x0 >= z1 - z0;
  const P3 = (a, y, b) => (alongX ? [a, y, b] : [b, y, a]);
  const A0 = alongX ? x0 : z0, A1 = alongX ? x1 : z1, B0 = alongX ? z0 : x0, B1 = alongX ? z1 : x1;
  const bdir = alongX ? [0, 1] : [1, 0]; // direcția axei b în plan
  const pitched = { doua_ape: 32, doua_ape_modern: 40, patru_ape: 32, patru_ape_jos: 20 }[roof];
  if (pitched) {
    const ANG = pitched * DEG, k = Math.tan(ANG), o = roof === 'patru_ape_jos' ? 0.95 : roof === 'doua_ape_modern' ? 0.06 : 0.45;
    const eB0 = B0 - o, eB1 = B1 + o, hs = (eB1 - eB0) / 2, Bm = (B0 + B1) / 2, He = H - o * k;
    const hip = roof === 'patru_ape' || roof === 'patru_ape_jos';
    // panta dinspre b0 privește spre -b, cea dinspre b1 spre +b
    const side = (bdir[0] * south[0] + bdir[1] * south[1]) >= 0 ? 1 : -1;
    const slopeLen = hs / Math.cos(ANG), rows = Math.floor((slopeLen - 0.9) / (PL + 0.03));
    for (let rI = 0; rI < rows; rI++) {
      const d = 0.5 + rI * (PL + 0.03) + PL / 2; // distanța pe pantă de la streașină
      const b = side > 0 ? eB1 - d * Math.cos(ANG) : eB0 + d * Math.cos(ANG), y = He + d * Math.sin(ANG) + 0.12;
      const inset = hip ? (side > 0 ? eB1 - b : b - eB0) + 0.4 : 0.6; // la patru ape panta e un trapez
      const a0 = A0 - o + inset, a1 = A1 + o - inset, cols = Math.floor((a1 - a0) / (PW + 0.02));
      for (let c = 0; c < cols; c++) { const a = a0 + (a1 - a0 - cols * (PW + 0.02)) / 2 + c * (PW + 0.02) + PW / 2; panels.push({ p: P3(a, y, b), tilt: ANG * side }); }
    }
  } else if (roof === 'o_apa') {
    const ANG = 10 * DEG, k = Math.tan(ANG), oo = 0.6, eB0 = B0 - oo, eB1 = B1 + oo, base = H + 0.22;
    const yb = (b) => base + (eB1 - b) * k + 0.1, rows = Math.floor((eB1 - eB0 - 1) / (PL + 0.03));
    for (let rI = 0; rI < rows; rI++) { const b = eB0 + 0.5 + rI * (PL + 0.03) + PL / 2; const cols = Math.floor((A1 - A0) / (PW + 0.02)); for (let c = 0; c < cols; c++) panels.push({ p: P3(A0 + 0.3 + c * (PW + 0.02) + PW / 2, yb(b), b), tilt: ANG }); }
  } else {
    // acoperiș plat: rânduri de panouri pe suporturi la 30°, orientate spre sud, cu spațiu între rânduri ca să nu se umbrească
    const ANG = 30 * DEG, base = H + (roof === 'plat' ? 0.3 : roof === 'plat_streasina' ? 0.34 : 0.05) + 0.45;
    const sideB = (bdir[0] * south[0] + bdir[1] * south[1]) >= 0 ? 1 : -1, pitch = PL * Math.cos(ANG) + 1.1;
    const rows = Math.floor((B1 - B0 - 1) / pitch), cols = Math.floor((A1 - A0 - 1) / (PW + 0.02));
    for (let rI = 0; rI < rows; rI++) for (let c = 0; c < cols; c++) panels.push({ p: P3(A0 + 0.5 + c * (PW + 0.02) + PW / 2, base, B0 + 0.6 + rI * pitch + PL * Math.cos(ANG) / 2), tilt: ANG * sideB, rack: true });
  }
  const maxN = opts.solarMax || 24;
  const use = panels.slice(0, maxN);
  if (!use.length) return null;
  const yaw = alongX ? 0 : Math.PI / 2;
  for (const q of use) pts.push({ kind: 'panou_solar', x: q.p[0], y: q.p[2], h: q.p[1], ang: yaw, rx: q.tilt, rack: q.rack, label: `Panou solar ${WATT} W (${PW} × ${PL} m), prins pe șine de aluminiu cu cârlige de acoperiș` });
  const kwp = use.length * WATT / 1000;
  // invertorul și bateria: lângă tabloul de la parter
  const base = res[0].main || res[0].panel; if (!base) return null;
  const elevTop = R.elev;
  const inv = { x: base.x + Math.sin(base.ang) * 0.02 + Math.cos(base.ang) * -0.9, y: base.y + Math.cos(base.ang) * 0.02 - Math.sin(base.ang) * -0.9, ang: base.ang };
  pts.push({ kind: 'invertor', ...inv, h: -elevTop + 1.5, label: `Invertor ${Math.ceil(kwp)} kW: transformă curentul continuu (DC) de la panouri în curent alternativ (AC) pentru casă` });
  pts.push({ kind: 'baterie_solara', ...inv, h: -elevTop + 0.45, label: 'Baterie (opțional): păstrează curentul din timpul zilei pentru seară' });
  pts.push({ kind: 'contor_bidirectional', x: base.x + Math.cos(base.ang) * 0.5, y: base.y - Math.sin(base.ang) * 0.5, ang: base.ang, h: -elevTop + 1.6, label: 'Contor bidirecțional: numără curentul luat din rețea și cel dat în rețea' });
  const cx = use.reduce((s, q) => s + q.p[0], 0) / use.length, cz = use.reduce((s, q) => s + q.p[2], 0) / use.length, cy = Math.min(...use.map((q) => q.p[1]));
  runs.push({ k: 'solar_dc', pts: [[cx, cy, cz], [cx, H + 0.1, cz], [inv.x, H + 0.1, cz], [inv.x, H + 0.1, inv.y], [inv.x, -elevTop + 1.75, inv.y]], label: 'Cabluri solare DC (+ și −) de la panouri la invertor, prin tub de protecție; cu siguranțe și separator DC', flow: 1 });
  runs.push({ k: 'solar_ac', pts: [[inv.x, -elevTop + 1.5, inv.y], [inv.x, -elevTop + 2.2, inv.y], [base.x, -elevTop + 2.2, base.y], [base.x, -elevTop + 1.6, base.y]], label: 'Cablu AC de la invertor la tablou (prin siguranță și protecție la supratensiune)', flow: 1 });
  const kwh = Math.round(kwp * 950);
  return { pts, runs, info: { n: use.length, kwp: Math.round(kwp * 10) / 10, kwh, room: panels.length } };
}

// tabelul de cantități (cu 10% rezervă la cabluri și țevi)
const COUNT_NAMES = {
  priza: 'Prize simple / duble (doze incluse)', putere: 'Prize / doze de putere (plită, cuptor)', intrerupator: 'Întrerupătoare', lumina: 'Puncte de lumină (doze de tavan)',
  rj45: 'Prize internet RJ45', tvpriza: 'Prize TV', tablou: 'Tablouri electrice (apartament / casă / etaj)', tablou_general: 'Tablou general al blocului', circuite: 'Circuite (siguranțe în tablou)',
  racord: 'Contoare apă + robinet general', distribuitor: 'Distribuitoare de apă', boiler: 'Centrale termice / boilere', valva: 'Robineți colțar și de racord', flex: 'Furtunuri flexibile',
  baterie: 'Baterii pe blat (lavoar, chiuvetă)', baterie_perete: 'Baterii de perete (duș, cadă)', cap_dus: 'Seturi de duș', sifon: 'Sifoane lavoar / chiuvetă', scurgere_pardoseala: 'Scurgeri cu sifon (duș, cadă)',
  racord_wc: 'Racorduri WC Ø110', racord_masina: 'Racorduri mașină de spălat', curatare: 'Piese de curățare canalizare', plita: 'Plite / aragaze',
  calorifer: 'Calorifere din oțel tip 22, înălțime 60 cm', robinet_termostatic: 'Robineți termostatici', detentor: 'Detentoare (robineți retur)', colector: 'Distribuitoare încălzire în pardoseală', centrala_kw: 'Puterea centralei recomandată (kW)',
  panou_solar: 'Panouri solare 430 W', invertor: 'Invertoare solare', baterie_solara: 'Baterii solare (opțional)', contor_bidirectional: 'Contoare bidirecționale',
  contor_gaz: 'Contoare / robineți generali gaz', robinet_gaz: 'Robineți de gaz (aparate)', detector_gaz: 'Detectoare de gaz cu electrovalvă', robinet_general: 'Branșamente apă bloc',
};
export function qtyRows(total) {
  const rows = [];
  for (const [k, [name]] of Object.entries(LINES)) if (total.m[k]) rows.push({ g: GROUP_OF[k], name, val: Math.ceil(total.m[k] * 1.1), unit: 'm', color: LINES[k][1] });
  for (const [k, name] of Object.entries(COUNT_NAMES)) if (total.n[k]) rows.push({ g: 'buc', name, val: total.n[k], unit: k === 'centrala_kw' ? 'kW' : 'buc' });
  if (total.heatW) rows.push({ g: 'buc', name: 'Necesar de căldură estimat (W)', val: Math.round(total.heatW), unit: 'W' });
  if (total.solar) rows.push({ g: 'buc', name: `Putere solară: ${total.solar.kwp} kWp, ~${total.solar.kwh} kWh pe an (estimare)`, val: total.solar.n, unit: 'panouri' });
  if (total.coturi) rows.push({ g: 'buc', name: 'Coturi, teuri și mufe (estimat)', val: Math.ceil(total.coturi * 1.2), unit: 'buc' });
  return rows;
}

// cum se schimbă fiecare piesă (apare în fereastra Instalații)
export const MAINTENANCE = [
  ['Sifonul de sub chiuvetă sau lavoar', 'Pui o găleată dedesubt, desfaci cu mâna cele două piulițe de plastic, scoți sifonul, îl cureți sau pui unul nou (aceeași mărime, de obicei Ø40 sau Ø50) și strângi piulițele cu mâna. Lași apa să curgă și verifici că nu picură.'],
  ['Furtunul flexibil sau bateria', 'Închizi robineții colțar de sub chiuvetă (spre dreapta). Deschizi bateria ca să iasă presiunea. Deșurubezi furtunul de la robinetul colțar (cheie 19), apoi piulița de sub blat care ține bateria. Montezi bateria nouă cu garnituri noi, strângi moderat, deschizi încet robineții.'],
  ['Robinetul colțar', 'Închizi apa de la distribuitor sau de la robinetul general. Deșurubezi furtunul, apoi robinetul (spre stânga). Pui bandă de teflon sau cânepă cu pastă pe filetul din perete și înșurubezi robinetul nou.'],
  ['Toaleta curge în vas', 'Închizi robinetul colțar de lângă WC, golești rezervorul, schimbi garnitura clapetei sau tot mecanismul (se vând seturi universale). Dacă apa iese la bază, se schimbă manșonul de cauciuc al racordului Ø110.'],
  ['Scurgerea dușului e lentă', 'Ridici grătarul, scoți paharul sifonului și cureți părul. Dacă nu ajută, cureți cu o spirală de desfundat prin piesa de curățare a coloanei.'],
  ['Priza sau întrerupătorul', 'Oprești siguranța circuitului din tablou și verifici cu un tester că nu mai e curent. Desfaci rama, apoi cele două șuruburi ale mecanismului. Muți firele unul câte unul pe mecanismul nou (faza, nulul, împământarea). Dacă nu ești sigur, chemi un electrician.'],
  ['Siguranța sare mereu', 'Scoți din priză aparatele de pe acel circuit și o urci din nou. Dacă sare fără nimic în priză, e o problemă în instalație: chemi un electrician. Dacă sare diferențialul, de obicei un aparat are pierderi (frecvent mașina de spălat sau boilerul).'],
  ['Caloriferul nu se încălzește sus', 'Are aer: cu cheia de aerisire deschizi ventilul din colțul de sus până iese apă, ții o cârpă dedesubt. Apoi verifici presiunea centralei (1–2 bar) și completezi apă dacă e prea mică.'],
  ['Demontezi un calorifer (la zugrăvit)', 'Închizi robinetul termostatic și detentorul de la capetele lui, desfaci olandezii (piulițele mari) cu o tavă dedesubt și îl ridici de pe console. Restul casei rămâne cu căldură.'],
  ['Încălzirea în pardoseală', 'Fiecare cameră are robinetul ei în distribuitor (colector): îl închizi sau îl reglezi acolo. O dată la câțiva ani se aerisesc buclele și se curăță filtrul de la intrare.'],
  ['Panourile solare', 'Se curăță cu apă și o perie moale, fără detergent, primăvara și toamna. În aplicația invertorului vezi cât produc; dacă un panou produce mult mai puțin, verifici umbra și cablurile. Lucrul la cablurile DC îl face doar un electrician: au curent și când invertorul e oprit, cât e lumină.'],
  ['Centrala și gazul', 'Revizia centralei se face o dată pe an, de o firmă autorizată. Furtunul de gaz al plitei se schimbă la 5 ani. Dacă miroase a gaz: nu aprinzi lumina, închizi robinetul de la contor, deschizi geamurile și suni la urgențe gaz.'],
];

// ---------- 3D ----------
function stripeTex(color) {
  const c = document.createElement('canvas'); c.width = 64; c.height = 8; const g = c.getContext('2d');
  const col = new THREE.Color(color);
  g.fillStyle = '#' + col.getHexString(); g.fillRect(0, 0, 64, 8);
  g.fillStyle = '#' + col.clone().lerp(new THREE.Color('#ffffff'), 0.6).getHexString(); g.fillRect(0, 0, 18, 8);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}
let MATS = null;
function mats() {
  if (MATS) return MATS;
  MATS = {
    plate: new THREE.MeshStandardMaterial({ color: '#f6f6f3', roughness: 0.4 }),
    chrome: new THREE.MeshStandardMaterial({ color: '#d5d8db', metalness: 0.9, roughness: 0.18 }),
    plastic: new THREE.MeshStandardMaterial({ color: '#e9e9e6', roughness: 0.5 }),
    yellow: new THREE.MeshStandardMaterial({ color: '#ffcc00', roughness: 0.4 }),
    blue: new THREE.MeshStandardMaterial({ color: '#1e6fd9', roughness: 0.4 }),
    red: new THREE.MeshStandardMaterial({ color: '#e03b2f', roughness: 0.4 }),
    glass: new THREE.MeshStandardMaterial({ color: '#16181b', roughness: 0.15, metalness: 0.3 }),
    grey: new THREE.MeshStandardMaterial({ color: '#d7d9db', roughness: 0.6 }),
    steel: new THREE.MeshStandardMaterial({ color: '#9aa0a6', metalness: 0.7, roughness: 0.35 }),
  };
  return MATS;
}
const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); return o; };
const cyl = (r, h, m, x = 0, y = 0, z = 0, rx = 0) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 14), m); o.position.set(x, y, z); o.rotation.x = rx; return o; };
function plate(w, h, accent) {
  const g = new THREE.Group(); g.add(box(w, h, 0.012, mats().plate));
  if (accent) g.add(box(w * 0.5, h * 0.35, 0.006, new THREE.MeshStandardMaterial({ color: accent, roughness: 0.5 }), 0, 0, 0.008));
  return g;
}
// fiecare piesă, construită în sistemul ei: z = spre interiorul camerei
function piece(p) {
  const M = mats(), g = new THREE.Group();
  switch (p.kind) {
    case 'priza': return plate(0.15, 0.08, '#cfcfcb');
    case 'putere': return plate(0.09, 0.09, '#b3261e');
    case 'intrerupator': return plate(0.08, 0.08, '#e9e9e5');
    case 'rj45': return plate(0.08, 0.08, '#3fa9f5');
    case 'tvpriza': return plate(0.08, 0.08, '#8e5bd0');
    case 'tablou': g.add(box(0.4, 0.5, 0.1, M.grey, 0, 0, 0.05)); g.add(box(0.3, 0.06, 0.01, M.glass, 0, 0.08, 0.105)); return g;
    case 'tablou_general': g.add(box(0.8, 1.0, 0.25, M.grey, 0, 0, 0.125)); return g;
    case 'lumina': return new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), new THREE.MeshStandardMaterial({ color: '#fff4c2', emissive: '#ffd34d', emissiveIntensity: 1.2 }));
    case 'valva': g.add(cyl(0.014, 0.07, M.chrome, 0, 0, 0.035, Math.PI / 2)); g.add(box(0.05, 0.012, 0.012, p.color === '#e03b2f' ? M.red : M.blue, 0, 0.02, 0.05)); return g;
    case 'baterie': g.add(cyl(0.022, 0.16, M.chrome, 0, 0.08, 0)); { const s = cyl(0.012, 0.18, M.chrome, 0, 0.16, 0.08, Math.PI / 2); g.add(s); } g.add(box(0.012, 0.012, 0.08, M.chrome, 0, 0.19, -0.02)); return g;
    case 'baterie_perete': g.add(box(0.22, 0.06, 0.06, M.chrome, 0, 0, 0.03)); g.add(cyl(0.025, 0.04, M.chrome, -0.08, 0, 0.07, Math.PI / 2)); g.add(cyl(0.025, 0.04, M.chrome, 0.08, 0, 0.07, Math.PI / 2)); return g;
    case 'cap_dus': g.add(cyl(0.11, 0.015, M.chrome, 0, 0, 0.2)); g.add(box(0.015, 0.015, 0.2, M.chrome, 0, 0.01, 0.1)); return g;
    case 'scurgere_pardoseala': g.add(box(0.15, 0.006, 0.15, M.steel)); return g;
    case 'racord_wc': g.add(cyl(0.06, 0.12, M.plastic, 0, 0, 0.06, Math.PI / 2)); return g;
    case 'racord_masina': g.add(box(0.12, 0.12, 0.03, M.plate, 0, 0, 0.015)); g.add(cyl(0.02, 0.05, M.plastic, 0, 0, 0.05, Math.PI / 2)); return g;
    case 'curatare': g.add(cyl(0.06, 0.25, M.plastic)); g.add(cyl(0.07, 0.03, M.grey, 0, 0.14, 0)); return g;
    case 'racord': g.add(box(0.3, 0.3, 0.08, M.blue, 0, 0, 0.04)); g.add(cyl(0.04, 0.06, M.glass, 0, 0, 0.1, Math.PI / 2)); return g;
    case 'robinet_general': g.add(box(0.3, 0.3, 0.1, M.blue, 0, 0, 0.05)); return g;
    case 'distribuitor': g.add(box(0.5, 0.35, 0.09, M.plate, 0, 0, 0.045)); for (let i = 0; i < 4; i++) g.add(cyl(0.012, 0.05, M.chrome, -0.15 + i * 0.1, 0, 0.1, Math.PI / 2)); return g;
    case 'boiler': g.add(box(0.42, 0.7, 0.32, M.plate, 0, 0, 0.16)); g.add(box(0.2, 0.08, 0.01, M.glass, 0, -0.2, 0.325)); g.add(cyl(0.05, 0.3, M.steel, 0, 0.45, 0.16)); return g;
    case 'plita': g.add(box(0.58, 0.012, 0.5, M.glass)); for (const [x, z] of [[-0.14, -0.12], [0.14, -0.12], [-0.14, 0.12], [0.14, 0.12]]) g.add(cyl(0.065, 0.014, M.steel, x, 0.008, z)); return g;
    case 'contor_gaz': g.add(box(0.32, 0.36, 0.2, M.yellow, 0, 0, 0.1)); g.add(box(0.12, 0.05, 0.01, M.glass, 0, 0.06, 0.205)); return g;
    case 'robinet_gaz': g.add(cyl(0.014, 0.06, M.steel, 0, 0, 0.03, Math.PI / 2)); g.add(box(0.07, 0.014, 0.014, M.yellow, 0, 0.02, 0.05)); return g;
    case 'calorifer': { const l = p.len || 1; g.add(box(l, 0.6, 0.1, M.plate, 0, 0, 0.05)); for (let x = -l / 2 + 0.05; x < l / 2; x += 0.05) g.add(box(0.012, 0.56, 0.012, M.plastic, x, 0, 0.105)); return g; }
    case 'robinet_termostatic': g.add(cyl(0.012, 0.05, M.chrome, 0, 0, 0.03, Math.PI / 2)); g.add(cyl(0.025, 0.07, M.plate, 0, 0.05, 0.05)); return g;
    case 'detentor': g.add(cyl(0.012, 0.05, M.chrome, 0, 0, 0.03, Math.PI / 2)); g.add(cyl(0.012, 0.025, M.chrome, 0, 0.02, 0.05)); return g;
    case 'colector': g.add(box(0.6, 0.45, 0.11, M.plate, 0, 0, 0.055)); g.add(box(0.5, 0.025, 0.025, M.red, 0, 0.1, 0.1)); g.add(box(0.5, 0.025, 0.025, M.blue, 0, -0.08, 0.1)); return g;
    case 'panou_solar': { const pg = new THREE.Group(); pg.add(box(PW, 0.04, PL, new THREE.MeshStandardMaterial({ color: '#1b2a49', roughness: 0.25, metalness: 0.4 }))); pg.add(box(PW + 0.02, 0.03, PL + 0.02, M.steel, 0, -0.01, 0)); for (let z = -PL / 2 + PL / 6; z < PL / 2; z += PL / 6) pg.add(box(PW, 0.042, 0.006, M.steel, 0, 0, z)); pg.rotation.x = p.rx || 0; g.add(pg); if (p.rack) { const th = Math.abs(p.rx || 0), hl = 0.45 + PL / 2 * Math.sin(th), zz = -Math.sign(p.rx || 1) * PL / 2 * Math.cos(th); for (const x of [-PW / 2 + 0.08, PW / 2 - 0.08]) g.add(box(0.04, hl, 0.04, M.steel, x, -0.45 + hl / 2, zz)); } return g; }
    case 'invertor': g.add(box(0.45, 0.55, 0.18, M.plate, 0, 0, 0.09)); g.add(box(0.15, 0.08, 0.01, M.glass, 0, 0.12, 0.185)); return g;
    case 'baterie_solara': g.add(box(0.6, 0.9, 0.2, M.grey, 0, 0, 0.1)); return g;
    case 'contor_bidirectional': g.add(box(0.2, 0.3, 0.12, M.plate, 0, 0, 0.06)); g.add(box(0.12, 0.05, 0.01, M.glass, 0, 0.06, 0.125)); return g;
    case 'detector_gaz': g.add(box(0.1, 0.13, 0.04, M.plate, 0, 0, 0.02)); g.add(cyl(0.008, 0.01, M.red, 0, 0.04, 0.045, Math.PI / 2)); return g;
    default: return null;
  }
}
const ELEC = new Set(['priza', 'putere', 'intrerupator', 'lumina', 'tablou', 'tablou_general']), NET = new Set(['rj45', 'tvpriza']);
const GAS = new Set(['contor_gaz', 'robinet_gaz', 'detector_gaz']), DRAIN = new Set(['scurgere_pardoseala', 'racord_wc', 'racord_masina', 'curatare']);
const HEAT = new Set(['calorifer', 'robinet_termostatic', 'detentor', 'colector']), SOLAR = new Set(['panou_solar', 'invertor', 'baterie_solara', 'contor_bidirectional']);
const groupOfPoint = (k) => (HEAT.has(k) ? 'caldura' : SOLAR.has(k) ? 'solar' : ELEC.has(k) ? 'el' : NET.has(k) ? 'net' : GAS.has(k) ? 'gaz' : DRAIN.has(k) ? 'canal' : k === 'plita' ? 'gaz' : 'apa');
// opts: { show: {el, apa, canal, net, gaz}, flow }
export function build3D(plan, opts = {}) {
  const show = opts.show || { el: true, apa: true, canal: true, net: true, gaz: true, caldura: true, solar: true };
  const grp = new THREE.Group(); grp.userData.inst = true; const anim = [];
  for (const r of plan.runs) {
    const g = GROUP_OF[r.k]; if (!show[g]) continue;
    const [, color, rad] = LINES[r.k];
    let path;
    if (r.smooth) path = new THREE.CatmullRomCurve3(r.pts.map((p) => new THREE.Vector3(...p)));
    else { path = new THREE.CurvePath(); for (let i = 1; i < r.pts.length; i++) { const a = new THREE.Vector3(...r.pts[i - 1]), b = new THREE.Vector3(...r.pts[i]); if (a.distanceTo(b) > 1e-3) path.add(new THREE.LineCurve3(a, b)); } if (!path.curves.length) continue; }
    const len = path.getLength();
    const geo = new THREE.TubeGeometry(path, r.smooth ? 24 : Math.max(2, path.curves.length * 6), rad, 8, false);
    let m;
    if (opts.flow && r.flow) { const t = stripeTex(color); t.repeat.set(Math.max(1, len / 0.3), 1); m = new THREE.MeshBasicMaterial({ map: t }); anim.push({ t, dir: r.flow }); }
    else if (r.k === 'flex') m = mats().chrome;
    else m = new THREE.MeshStandardMaterial({ color, roughness: 0.5, emissive: color, emissiveIntensity: r.k === 'sifon' ? 0.05 : 0.25 });
    const mesh = new THREE.Mesh(geo, m); mesh.userData.instLabel = r.label; mesh.renderOrder = 5; grp.add(mesh);
  }
  for (const p of plan.pts) {
    if (!show[groupOfPoint(p.kind)]) continue;
    const o = piece(p); if (!o) continue;
    o.position.set(p.x, p.h, p.y); o.rotation.y = p.ang || 0;
    o.traverse((c) => { c.userData.instLabel = p.label; });
    grp.add(o);
  }
  grp.userData.anim = anim;
  return grp;
}
// curgerea apei: dungile merg spre robinete, iar în canalizare spre ieșire
export function animate(grp, dt) {
  for (const a of (grp.userData.anim || [])) a.t.offset.x -= a.dir * dt * 0.6;
}

// ---------- 2D: simbolurile pe plan ----------
const SYM = { priza: ['#e8892b', 'P'], putere: ['#b3261e', 'A'], intrerupator: ['#555', 'I'], lumina: ['#c9a400', '✳'], rj45: ['#3fa9f5', 'N'], tvpriza: ['#8e5bd0', 'TV'], tablou: ['#334155', 'TE'], tablou_general: ['#111827', 'TG'], baterie: ['#1e6fd9', '💧'], baterie_perete: ['#1e6fd9', '💧'], boiler: ['#e03b2f', 'C'], racord: ['#2f6fb3', 'CA'], distribuitor: ['#2f6fb3', 'D'], plita: ['#111', '◎'], contor_gaz: ['#b38f00', 'CG'], robinet_gaz: ['#b38f00', 'G'], detector_gaz: ['#b38f00', 'DG'], curatare: ['#5f646b', 'V'], robinet_general: ['#2f6fb3', 'RG'], calorifer: ['#c2255c', '≡'], colector: ['#c2255c', 'DP'], invertor: ['#087f5b', 'INV'], baterie_solara: ['#087f5b', 'BAT'] };
export function draw2D(g2, toS, plan, show, scale) {
  g2.save();
  for (const r of plan.runs) {
    const g = GROUP_OF[r.k]; if (!show[g]) continue;
    g2.strokeStyle = LINES[r.k][1]; g2.lineWidth = g === 'canal' ? 3 : 1.6; g2.globalAlpha = 0.85;
    g2.setLineDash(g === 'el' || g === 'net' ? [5, 3] : []);
    g2.beginPath(); r.pts.forEach((p, i) => { const [sx, sy] = toS(p[0], p[2]); i ? g2.lineTo(sx, sy) : g2.moveTo(sx, sy); }); g2.stroke();
  }
  g2.setLineDash([]); g2.globalAlpha = 1;
  const rr = Math.max(6, Math.min(10, scale * 0.12));
  g2.font = `700 ${Math.round(rr)}px system-ui, sans-serif`; g2.textAlign = 'center'; g2.textBaseline = 'middle';
  for (const p of plan.pts) {
    const s = SYM[p.kind]; if (!s) continue;
    if (!show[groupOfPoint(p.kind)]) continue;
    const [sx, sy] = toS(p.x, p.y);
    g2.fillStyle = '#fff'; g2.strokeStyle = s[0]; g2.lineWidth = 1.5; g2.beginPath(); g2.arc(sx, sy, rr, 0, Math.PI * 2); g2.fill(); g2.stroke();
    g2.fillStyle = s[0]; g2.fillText(s[1], sx, sy + 0.5);
  }
  g2.restore();
}

// ---------- verificarea ușilor ----------
// În fața fiecărei uși (pe ambele părți) trebuie să rămână liber cel puțin 90 cm, pe toată lățimea ușii.
const NOT_BLOCKING = /^(covor|lustra|lampa_tavan|spot|candelabru|aplica|tablou|oglinda|hota|suspendat|calorifer|perdea)/;
export function doorZones(L, depth = 0.9) {
  const zones = [];
  for (const o of L.openings || []) {
    if (o.type !== 'door' && o.style !== 'balcon') continue;
    const w = (L.walls || []).find((x) => x.id === o.wall); if (!w) continue;
    const l = wlen(w); if (l < 0.01) continue;
    const ux = (w.x2 - w.x1) / l, uy = (w.y2 - w.y1) / l, nx = -uy, ny = ux, cx = w.x1 + ux * o.pos, cy = w.y1 + uy * o.pos, hw = o.w / 2 + 0.05, t0 = w.t / 2;
    for (const sd of [1, -1]) {
      const a = t0 * sd, b = (t0 + depth) * sd;
      const poly = [[cx - ux * hw + nx * a, cy - uy * hw + ny * a], [cx + ux * hw + nx * a, cy + uy * hw + ny * a], [cx + ux * hw + nx * b, cy + uy * hw + ny * b], [cx - ux * hw + nx * b, cy - uy * hw + ny * b]];
      zones.push({ o, w, side: sd, poly, ux, uy, nx: nx * sd, ny: ny * sd });
    }
  }
  return zones;
}
// obiecte de construcție care nu se mută singure (le semnalăm doar)
export const FIXED = /^(lift|coloana_decor|semineu|scara|scara_rulanta|piscina|fantana)/;
const blocks = (it) => !NOT_BLOCKING.test(it.type) && (it.elev || 0) < 1.2 && it.h > 0.05 && !/^scara/.test(it.type);
export function checkDoors(L) {
  const zones = doorZones(L), res = [];
  for (const z of zones) {
    const hits = [];
    for (const it of L.items || []) { if (!blocks(it)) continue; const ov = overlap(z.poly, footprint(it)); if (ov) hits.push({ it, ov }); }
    res.push({ ...z, hits });
  }
  return res;
}
// sectorul în care se rotește foaia ușii (ca arcul din planul 2D) și obiectele care intră în el
const NO_SWING = /^(garaj|glisanta|granar|role_)/;
export function swingSectors(L, steps = 10) {
  const res = [];
  for (const o of L.openings || []) {
    if (o.type !== 'door' || NO_SWING.test(o.style || '')) continue;
    const w = (L.walls || []).find((x) => x.id === o.wall); if (!w) continue;
    const l = wlen(w); if (l < 0.01) continue;
    const ux = (w.x2 - w.x1) / l, uy = (w.y2 - w.y1) / l, nx = -uy, ny = ux;
    const p0 = [w.x1 + ux * (o.pos - o.w / 2), w.y1 + uy * (o.pos - o.w / 2)], p1 = [w.x1 + ux * (o.pos + o.w / 2), w.y1 + uy * (o.pos + o.w / 2)];
    const leaves = o.style === 'dubla' ? [[p0, ux, uy, o.w / 2], [p1, -ux, -uy, o.w / 2]] : [[p0, ux, uy, o.w]];
    for (const [[hx, hy], dx, dy, r] of leaves) {
      // foaia pleacă din poziția perpendiculară pe perete (n) și se închide de-a lungul peretelui (d)
      const poly = [[hx, hy]];
      for (let i = 0; i <= steps; i++) { const a = (i / steps) * Math.PI / 2, c = Math.cos(a), s = Math.sin(a); poly.push([hx + (nx * c + dx * s) * r, hy + (ny * c + dy * s) * r]); }
      const hits = (L.items || []).filter((it) => blocks(it) && overlap(poly, footprint(it)));
      res.push({ o, w, poly, hits });
    }
  }
  return res;
}
// „Încape?”: verifică o piesă de mobilier cu mărimile ei reale (pereți, alte obiecte, uși, trecerea prin ușă)
const segDist = (px, py, x1, y1, x2, y2) => { const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy || 1e-9, k = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2)); return dist(px, py, x1 + dx * k, y1 + dy * k); };
export function fitCheck(L, it) {
  const fp = footprint(it, -0.005), out = { walls: [], items: [], swing: false, doorZone: false, doors: [], passes: null, narrow: null };
  for (const w of L.walls || []) {
    const l = wlen(w); if (l < 0.01) continue;
    const ux = (w.x2 - w.x1) / l, uy = (w.y2 - w.y1) / l, nx = -uy * w.t / 2, ny = ux * w.t / 2;
    const poly = [[w.x1 + nx, w.y1 + ny], [w.x2 + nx, w.y2 + ny], [w.x2 - nx, w.y2 - ny], [w.x1 - nx, w.y1 - ny]];
    if (!overlap(poly, fp)) continue;
    // golul unei uși sau ferestre joase din perete nu contează ca perete
    const inGap = (L.openings || []).some((o) => o.wall === w.id && o.type === 'door' && fp.every(([x, y]) => { const s2 = (x - w.x1) * ux + (y - w.y1) * uy; return s2 > o.pos - o.w / 2 - 0.02 && s2 < o.pos + o.w / 2 + 0.02; }));
    if (!inGap) out.walls.push(w);
  }
  if (blocks(it)) {
    for (const o of L.items || []) if (o !== it && o.id !== it.id && blocks(o) && overlap(footprint(o, -0.005), fp)) out.items.push(o);
    out.swing = swingSectors(L).some((z) => z.hits.some((h) => h === it || h.id === it.id));
    out.doorZone = checkDoors(L).some((z) => z.hits.some((h) => h.it === it || h.it.id === it.id));
  }
  // ușile camerei în care stă piesa: pe acolo trebuie să intre la livrare
  const rm = (L.rooms || []).find((r) => r.pts && r.pts.length >= 3 && inPoly(it.x, it.y, r.pts));
  if (rm) for (const o of L.openings || []) {
    if (o.type !== 'door' || /^garaj/.test(o.style || '')) continue;
    const w = (L.walls || []).find((x) => x.id === o.wall); if (!w) continue;
    const l = wlen(w); if (l < 0.01) continue;
    const cx = w.x1 + (w.x2 - w.x1) / l * o.pos, cy = w.y1 + (w.y2 - w.y1) / l * o.pos;
    if (rm.pts.some((p, i) => { const q = rm.pts[(i + 1) % rm.pts.length]; return segDist(cx, cy, p[0], p[1], q[0], q[1]) < w.t / 2 + 0.08; })) out.doors.push(o);
  }
  if (out.doors.length) {
    // lățimea liberă ≈ lățimea ușii minus tocul; piesa trece culcată pe cea mai mică latură
    const free = Math.min(...out.doors.map((o) => o.w)) - 0.08, small = Math.min(it.w, it.d, it.h);
    out.narrow = free; out.passes = small + 0.02 <= free;
  }
  return out;
}
// mută obiectele care blochează ușile, cât mai puțin, rămânând în aceeași cameră
export function fixDoors(L) {
  const rooms = (L.rooms || []).filter((r) => r.pts && r.pts.length >= 3);
  const roomOf = (x, y) => rooms.find((r) => inPoly(x, y, r.pts));
  const moved = [];
  for (let pass = 0; pass < 3; pass++) {
    let any = false;
    for (const z of checkDoors(L)) for (const { it } of z.hits) {
      if (FIXED.test(it.type)) continue; // lift, coloane, șemineu: nu se mută, se mută ușa
      const home = roomOf(it.x, it.y);
      const cands = [];
      for (const [ax, ay] of [[z.ux, z.uy], [-z.ux, -z.uy], [z.nx, z.ny], [-z.nx, -z.ny]]) {
        let lo = 0, hi = 4, ok = null;
        for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; const t = { ...it, x: it.x + ax * m, y: it.y + ay * m }; if (overlap(z.poly, footprint(t))) lo = m; else { hi = m; ok = m; } }
        if (ok == null) continue;
        const d = ok + 0.05, nx = it.x + ax * d, ny = it.y + ay * d;
        if (home && !roomOf(nx, ny)) continue;
        if (home && roomOf(nx, ny) !== home) continue;
        const t = { ...it, x: nx, y: ny };
        const still = doorZones(L).some((zz) => overlap(zz.poly, footprint(t)));
        cands.push({ d, nx, ny, still });
      }
      cands.sort((a, b) => (a.still - b.still) || (a.d - b.d));
      const c = cands[0];
      if (c) { moved.push({ it, from: [it.x, it.y], to: [c.nx, c.ny] }); it.x = Math.round(c.nx * 1000) / 1000; it.y = Math.round(c.ny * 1000) / 1000; any = true; }
    }
    if (!any) break;
  }
  return moved;
}
