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
  lumina: ['Cablu lumină NYM 3×1,5 mm²', '#f2c230', 0.009],
  priza: ['Cablu prize NYM 3×2,5 mm²', '#e8892b', 0.010],
  putere: ['Cablu aragaz / plită NYM 3×6 mm²', '#b3261e', 0.013],
  coloana_el: ['Cablu coloană tablou etaj NYM 5×6 mm²', '#7a1f1a', 0.015],
  internet: ['Cablu internet UTP Cat. 6', '#3fa9f5', 0.007],
  tv: ['Cablu TV coaxial RG6', '#8e5bd0', 0.007],
  rece: ['Țeavă apă rece PPR/PEX Ø20', '#1e6fd9', 0.014],
  calda: ['Țeavă apă caldă PPR/PEX Ø20', '#e03b2f', 0.014],
  scurgere50: ['Țeavă canalizare PVC Ø50', '#8a8f96', 0.026],
  scurgere110: ['Țeavă canalizare PVC Ø110', '#5f646b', 0.055],
};
export const GROUPS = { el: ['lumina', 'priza', 'putere', 'coloana_el'], apa: ['rece', 'calda'], canal: ['scurgere50', 'scurgere110'], net: ['internet', 'tv'] };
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
      const d1 = Math.abs((w.x1 - ax) * ny - (w.y1 - ay) * nx), d2 = Math.abs((w.x2 - ax) * ny - (w.y2 - ay) * nx);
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

// ---------- calculul instalațiilor pentru un nivel ----------
// ctx: { H: înălțimea nivelului, elev: cota nivelului, base: {panel, inlet} de la parter, exterior(w) }
export function planLevel(L, ctx) {
  const H = ctx.H || 2.7, pts = [], runs = [], notes = [];
  const items = L.items || [];
  const rooms = (L.rooms || []).filter((r) => r.pts && r.pts.length >= 3 && Math.abs(area(r.pts)) > 1);
  const inRoom = (x, y) => rooms.some((r) => inPoly(x, y, r.pts));
  const exterior = (w) => {
    const l = wlen(w); if (l < 0.01) return true;
    const nx = -(w.y2 - w.y1) / l, ny = (w.x2 - w.x1) / l, mx = (w.x1 + w.x2) / 2, my = (w.y1 + w.y2) / 2, o = w.t / 2 + 0.2;
    return !(inRoom(mx + nx * o, my + ny * o) && inRoom(mx - nx * o, my - ny * o));
  };
  const info = rooms.map((rm) => ({ rm, kind: roomKind(rm, items), edges: roomEdges(rm, L), c: center(rm.pts), area: Math.abs(area(rm.pts)) }));
  const roomOf = (x, y) => info.find((r) => inPoly(x, y, r.rm.pts));

  // tabloul electric: lângă ușa de intrare, pe interior (pe etaje: deasupra tabloului de la parter)
  let panel = ctx.base && ctx.base.panel;
  if (!panel) {
    let door = null;
    for (const r of info) for (const e of r.edges) for (const p of e.ops) if (p.o.type === 'door' && exterior(p.w) && !door) door = { e, p };
    if (door) {
      const s = door.p.b + 0.35 < door.e.len - 0.2 ? door.p.b + 0.35 : door.p.a - 0.35;
      panel = onEdge(door.e, Math.max(0.2, s), 1.6);
    } else if (info.length) { const r = info[0], e = r.edges[0]; panel = onEdge(e, Math.min(0.5, e.len / 2), 1.6); }
  }
  if (!panel) return { pts, runs, notes: ['Nu există camere pe acest nivel.'], qty: {} };
  pts.push({ kind: 'tablou', ...panel, label: ctx.elev > 0 ? 'Tablou electric de etaj' : 'Tablou electric + cutie media (internet, TV)' });
  if (ctx.elev > 0) runs.push({ k: 'coloana_el', pts: [[panel.x, -ctx.elev + 1.6, panel.y], [panel.x, 1.6, panel.y]], label: 'Coloană din tabloul de la parter' });

  const top = H - 0.3; // cablurile merg pe sub tavan, la 30 cm
  const drop = (p) => [[panel.x, panel.h, panel.y], [panel.x, top, panel.y], [p.x, top, panel.y], [p.x, top, p.y], [p.x, p.h, p.y]];
  const add = (kind, p, label, extra = {}) => { const q = { kind, ...p, label, ...extra }; pts.push(q); return q; };

  for (const r of info) {
    const R = RULES[r.kind] || RULES.altul;
    const perim = r.edges.reduce((s, e) => s + e.len, 0);
    // lumini: una în centru, două în camerele mari
    const lights = [];
    const lc = r.area > 22 ? [[r.c[0] - (r.rm.pts[1][0] - r.rm.pts[0][0]) / 4, r.c[1]], [r.c[0] + (r.rm.pts[1][0] - r.rm.pts[0][0]) / 4, r.c[1]]] : [r.c];
    for (const [x, y] of lc) if (inPoly(x, y, r.rm.pts)) lights.push(add('lumina', { x, y, h: H - 0.02, ang: 0 }, `Punct de lumină: ${r.rm.name}`));
    if (lights.length) runs.push({ k: 'lumina', pts: drop(lights[0]), label: `Circuit lumină: ${r.rm.name}` });
    for (let i = 1; i < lights.length; i++) runs.push({ k: 'lumina', pts: [[lights[i - 1].x, top, lights[i - 1].y], [lights[i].x, top, lights[i].y], [lights[i].x, lights[i].h, lights[i].y]], label: `Lumină: ${r.rm.name}` });
    // întrerupătoare: lângă fiecare ușă a camerei, pe partea clanței, la 1,05 m
    for (const e of r.edges) for (const p of e.ops) {
      if (p.o.type !== 'door' || /garaj/.test(p.o.style || '')) continue;
      const s = p.b + 0.15 < e.len - 0.05 ? p.b + 0.15 : p.a - 0.15;
      if (s < 0.05) continue;
      const sw = add('intrerupator', onEdge(e, s, 1.05), `Întrerupător: ${r.rm.name}`);
      if (lights[0]) runs.push({ k: 'lumina', pts: [[lights[0].x, top, lights[0].y], [sw.x, top, lights[0].y], [sw.x, top, sw.y], [sw.x, sw.h, sw.y]], label: `Comandă lumină: ${r.rm.name}` });
    }
    // prize: pe pereții liberi, la 30 cm de podea
    const spans = [];
    for (const e of r.edges) for (const [a, b] of freeSpans(e)) spans.push({ e, a, b });
    const free = spans.reduce((s, x) => s + x.b - x.a, 0);
    const n = Math.min(Math.max(R.prize, R.perM ? Math.ceil(perim / R.perM) : 0), Math.floor(free / 0.6));
    const sockets = [];
    for (let i = 0; i < n; i++) {
      let target = (free * (i + 0.5)) / n;
      for (const sp of spans) { const l = sp.b - sp.a; if (target <= l) { sockets.push(add('priza', onEdge(sp.e, sp.a + target, 0.3), `Priză dublă: ${r.rm.name}`, { e: sp.e, s: sp.a + target })); break; } target -= l; }
    }
    // prize de bucătărie și băi, lângă obiectele care au nevoie de curent sau apă
    const inside = items.filter((it) => inPoly(it.x, it.y, r.rm.pts));
    for (const it of inside) {
      const ne = nearestEdge(r.edges, it.x, it.y); if (!ne) continue;
      const ty = it.type;
      if (/^(bucatarie|insula)/.test(ty)) {
        const c = Math.max(2, Math.round(it.w / 1.2));
        for (let k = 0; k < c; k++) { const off = (k - (c - 1) / 2) * (it.w / c); const s = Math.max(0.2, Math.min(ne.e.len - 0.2, ne.s + off)); sockets.push(add('priza', onEdge(ne.e, s, 1.1), `Priză blat bucătărie`, { e: ne.e, s })); }
        if (!inside.some((x) => x.type === 'coloana') && !pts.some((q) => q.kind === 'putere' && roomOf(q.x, q.y) === r)) {
          const q = add('putere', onEdge(ne.e, ne.s, 0.6), 'Priză aragaz / plită (circuit separat)');
          runs.push({ k: 'putere', pts: drop(q), label: 'Circuit aragaz / plită' });
        }
      } else if (ty === 'coloana') { const q = add('putere', onEdge(ne.e, ne.s, 0.6), 'Priză cuptor (circuit separat)'); runs.push({ k: 'putere', pts: drop(q), label: 'Circuit cuptor' }); }
      else if (/^frigider/.test(ty)) { const q = add('priza', onEdge(ne.e, ne.s, 0.4), 'Priză frigider (circuit separat)'); runs.push({ k: 'priza', pts: drop(q), label: 'Circuit frigider' }); }
      else if (/^hota/.test(ty)) { const q = add('priza', onEdge(ne.e, ne.s, 2.1), 'Priză hotă'); runs.push({ k: 'priza', pts: drop(q), label: 'Circuit hotă' }); }
      else if (ty === 'masina_spalat') { const q = add('priza', onEdge(ne.e, ne.s, 1.0), 'Priză mașină de spălat, IP44 (circuit separat)'); runs.push({ k: 'priza', pts: drop(q), label: 'Circuit mașină de spălat' }); }
      else if (/^lavoar/.test(ty) && (r.kind === 'baie' || r.kind === 'wc')) { const s = Math.min(ne.e.len - 0.2, ne.s + it.w / 2 + 0.25); sockets.push(add('priza', onEdge(ne.e, s, 1.2), 'Priză baie IP44 (lângă oglindă)', { e: ne.e, s })); }
    }
    // prizele camerei, legate una după alta pe lângă perete
    if (sockets.length) {
      const order = sockets.map((q) => ({ q, p: perimPos(r.edges, q.e, q.s) })).sort((a, b) => a.p - b.p);
      runs.push({ k: 'priza', pts: drop(order[0].q), label: `Circuit prize: ${r.rm.name}` });
      for (let i = 1; i < order.length; i++) {
        const a = order[i - 1].q, b = order[i].q, path = [[a.x, a.h, a.y]];
        const hh = Math.min(a.h, b.h) <= 0.35 ? 0.3 : 1.1;
        path.push([a.x, hh, a.y]);
        // pe la colțuri, dacă prizele sunt pe pereți diferiți
        let ei = r.edges.indexOf(a.e); const eb = r.edges.indexOf(b.e);
        while (ei !== eb && ei >= 0 && eb >= 0) { const e = r.edges[ei]; const c = onEdge(e, e.len, hh); path.push([c.x, hh, c.y]); ei = (ei + 1) % r.edges.length; }
        path.push([b.x, hh, b.y], [b.x, b.h, b.y]);
        runs.push({ k: 'priza', pts: path, label: `Prize: ${r.rm.name}` });
      }
    }
    // internet și TV: lângă comoda TV, birou sau pat, altfel pe cel mai lung perete
    const media = inside.find((it) => /tv|birou|pat/.test(it.type));
    const longest = r.edges.slice().sort((a, b) => b.len - a.len)[0];
    const at = (k, label, j) => {
      let e = longest, s = longest ? longest.len / 2 + j * 0.25 : 0;
      if (media) { const ne = nearestEdge(r.edges, media.x, media.y); e = ne.e; s = Math.max(0.2, Math.min(e.len - 0.2, ne.s + j * 0.25 + 0.4)); }
      if (!e) return; const q = add(k, onEdge(e, s, 0.3), `${label}: ${r.rm.name}`); runs.push({ k: k === 'rj45' ? 'internet' : 'tv', pts: drop(q), label: `${label}: ${r.rm.name}` });
    };
    for (let j = 0; j < R.rj; j++) at('rj45', 'Priză internet RJ45', j);
    for (let j = 0; j < R.tv; j++) at('tvpriza', 'Priză TV', R.rj + j);
  }

  // ---------- apă și canalizare ----------
  const wet = [];
  for (const it of items) {
    const ty = it.type; let f = null;
    if (/^wc/.test(ty)) f = { cold: 0.2, hot: null, drain: 110, name: 'Toaletă' };
    else if (ty === 'bidet') f = { cold: 0.2, hot: 0.2, drain: 50, name: 'Bideu' };
    else if (/^lavoar/.test(ty)) f = { cold: 0.55, hot: 0.55, drain: 50, name: 'Lavoar' };
    else if (/^dus/.test(ty)) f = { cold: 1.1, hot: 1.1, drain: 50, name: 'Duș' };
    else if (/^cada/.test(ty)) f = { cold: 0.7, hot: 0.7, drain: 50, name: 'Cadă' };
    else if (ty === 'masina_spalat') f = { cold: 0.8, hot: null, drain: 50, name: 'Mașină de spălat' };
    else if (/^(bucatarie|insula)/.test(ty) && !wet.some((x) => x.name === 'Chiuvetă bucătărie')) f = { cold: 0.55, hot: 0.55, drain: 50, name: 'Chiuvetă bucătărie' };
    if (!f) continue;
    const r = roomOf(it.x, it.y); if (!r) continue;
    const ne = nearestEdge(r.edges, it.x, it.y); if (!ne) continue;
    wet.push({ ...f, it, r, p: onEdge(ne.e, ne.s, 0) });
  }
  if (wet.length) {
    // racordul de apă și ieșirea la canalizare: pe peretele exterior cel mai apropiat de obiectele cu apă
    let inlet = ctx.base && ctx.base.inlet;
    if (!inlet) {
      const cx = wet.reduce((s, w) => s + w.p.x, 0) / wet.length, cy = wet.reduce((s, w) => s + w.p.y, 0) / wet.length;
      let best = null;
      for (const r of info) for (const e of r.edges) {
        const ws = L.walls.find((w) => Math.abs((w.x1 - e.ax) * e.ny - (w.y1 - e.ay) * e.nx) < 0.08 && Math.abs((w.x2 - e.ax) * e.ny - (w.y2 - e.ay) * e.nx) < 0.08);
        if (!ws || !exterior(ws)) continue;
        for (const [a, b] of freeSpans(e, 0.15, 0.2)) { const s = Math.max(a, Math.min(b, (cx - e.ax) * e.ux + (cy - e.ay) * e.uy)); const p = onEdge(e, s, 0); const d = dist(p.x, p.y, cx, cy); if (!best || d < best.d) best = { d, p }; }
      }
      inlet = best ? best.p : wet[0].p;
    }
    pts.push({ kind: 'racord', ...inlet, h: 0.3, label: ctx.elev > 0 ? 'Coloană apă și canalizare' : 'Racord apă (contor) și ieșire la canalizare' });
    pts.push({ kind: 'boiler', x: inlet.x + Math.sin(inlet.ang) * 0.3, y: inlet.y + Math.cos(inlet.ang) * 0.3, h: 1.2, ang: inlet.ang, label: 'Boiler / centrală (apă caldă)' });
    if (ctx.elev > 0) {
      runs.push({ k: 'rece', pts: [[inlet.x + 0.05, -ctx.elev, inlet.y], [inlet.x + 0.05, 0.12, inlet.y]], label: 'Coloană apă rece' });
      runs.push({ k: 'calda', pts: [[inlet.x - 0.05, -ctx.elev, inlet.y], [inlet.x - 0.05, 0.18, inlet.y]], label: 'Coloană apă caldă' });
      runs.push({ k: 'scurgere110', pts: [[inlet.x, -0.1, inlet.y + 0.12], [inlet.x, -ctx.elev - 0.4, inlet.y + 0.12]], label: 'Coloană canalizare' });
    }
    const bx = inlet.x + Math.sin(inlet.ang) * 0.3, by = inlet.y + Math.cos(inlet.ang) * 0.3;
    for (const w of wet) {
      const p = w.p;
      pts.push({ kind: 'robinet', x: p.x, y: p.y, h: w.cold, ang: p.ang, label: `${w.name}: ${w.hot != null ? 'apă rece + caldă' : 'apă rece'}` });
      // distribuitor: câte o țeavă de la racord la fiecare obiect (în șapă, apoi urcă în perete)
      runs.push({ k: 'rece', pts: [[inlet.x, 0.12, inlet.y], [p.x, 0.12, inlet.y], [p.x, 0.12, p.y], [p.x, w.cold, p.y]], label: `Apă rece: ${w.name}`, flow: 1 });
      if (w.hot != null) runs.push({ k: 'calda', pts: [[bx, 1.0, by], [bx, 0.18, by], [p.x + 0.06, 0.18, by], [p.x + 0.06, 0.18, p.y], [p.x + 0.06, w.hot, p.y]], label: `Apă caldă: ${w.name}`, flow: 1 });
      // scurgerea: coboară sub podea și merge cu pantă de 2% spre ieșire
      const k = w.drain === 110 ? 'scurgere110' : 'scurgere50';
      const L1 = Math.abs(p.x - inlet.x) + Math.abs(p.y - inlet.y), d0 = -0.06, d1 = d0 - 0.02 * L1;
      const mid = d0 - 0.02 * Math.abs(p.y - inlet.y);
      runs.push({ k, pts: [[p.x, 0.05, p.y], [p.x, d0, p.y], [p.x, mid, inlet.y], [inlet.x, d1, inlet.y + 0.12]], label: `Canalizare: ${w.name}`, flow: -1 });
    }
  }

  // ---------- cantități ----------
  const qty = { m: {}, n: {}, coturi: 0 };
  for (const r of runs) {
    const l = pathLen(r.pts) + (GROUP_OF[r.k] === 'el' || GROUP_OF[r.k] === 'net' ? 0.3 : 0);
    qty.m[r.k] = (qty.m[r.k] || 0) + l;
    if (GROUP_OF[r.k] === 'apa' || GROUP_OF[r.k] === 'canal') qty.coturi += Math.max(0, r.pts.length - 2);
  }
  for (const p of pts) qty.n[p.kind] = (qty.n[p.kind] || 0) + 1;
  qty.n.circuite = runs.filter((r) => /^Circuit/.test(r.label)).length;
  qty.n.sifoane = wet.filter((w) => !/Toaletă/.test(w.name)).length;
  qty.n.robineti_coltar = wet.reduce((s, w) => s + (w.hot != null ? 2 : 1), 0);
  return { pts, runs, qty, notes, panel, inlet: pts.find((p) => p.kind === 'racord') };
}

// toate nivelurile; întoarce câte un plan pe nivel și totalul
export function planHouse(levels, opts) {
  const res = []; let base = null, elev = 0;
  levels.forEach((L, i) => {
    const H = L.walls.length ? Math.max(...L.walls.map((w) => w.h)) : 2.7;
    const r = planLevel(L, { H, elev, base });
    if (i === 0) base = { panel: r.panel, inlet: r.inlet };
    res.push(r); elev += H + (opts && opts.slab != null ? opts.slab : 0.25);
  });
  const total = { m: {}, n: {}, coturi: 0 };
  for (const r of res) { if (!r.qty || !r.qty.m) continue; for (const [k, v] of Object.entries(r.qty.m)) total.m[k] = (total.m[k] || 0) + v; for (const [k, v] of Object.entries(r.qty.n)) total.n[k] = (total.n[k] || 0) + v; total.coturi += r.qty.coturi; }
  return { levels: res, total };
}

// tabelul de cantități (cu 10% rezervă la cabluri și țevi)
const COUNT_NAMES = {
  priza: 'Prize simple / duble (doze incluse)', putere: 'Prize de putere (aragaz, cuptor)', intrerupator: 'Întrerupătoare', lumina: 'Puncte de lumină (doze de tavan)',
  rj45: 'Prize internet RJ45', tvpriza: 'Prize TV', tablou: 'Tablouri electrice', circuite: 'Circuite (siguranțe în tablou)',
  robinet: 'Puncte de apă (obiecte sanitare)', robineti_coltar: 'Robineți colțar', sifoane: 'Sifoane', boiler: 'Boiler / centrală', racord: 'Racorduri / coloane',
};
export function qtyRows(total) {
  const rows = [];
  for (const [k, [name]] of Object.entries(LINES)) if (total.m[k]) rows.push({ g: GROUP_OF[k], name, val: Math.ceil(total.m[k] * 1.1), unit: 'm', color: LINES[k][1] });
  for (const [k, name] of Object.entries(COUNT_NAMES)) if (total.n[k]) rows.push({ g: 'buc', name, val: total.n[k], unit: 'buc' });
  if (total.coturi) rows.push({ g: 'buc', name: 'Coturi și teuri (estimat)', val: Math.ceil(total.coturi * 1.2), unit: 'buc' });
  return rows;
}

// ---------- 3D ----------
function stripeTex(color) {
  const c = document.createElement('canvas'); c.width = 64; c.height = 8; const g = c.getContext('2d');
  const col = new THREE.Color(color);
  g.fillStyle = '#' + col.getHexString(); g.fillRect(0, 0, 64, 8);
  g.fillStyle = '#' + col.clone().lerp(new THREE.Color('#ffffff'), 0.6).getHexString(); g.fillRect(0, 0, 18, 8);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}
const plateMat = new THREE.MeshStandardMaterial({ color: '#f6f6f3', roughness: 0.4 });
function plate(w, h, accent) {
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.012), plateMat); g.add(b);
  if (accent) { const a = new THREE.Mesh(new THREE.BoxGeometry(w * 0.5, h * 0.35, 0.006), new THREE.MeshStandardMaterial({ color: accent, roughness: 0.5 })); a.position.z = 0.008; g.add(a); }
  return g;
}
// opts: { show: {el, apa, canal, net}, flow }
export function build3D(plan, opts = {}) {
  const show = opts.show || { el: true, apa: true, canal: true, net: true };
  const grp = new THREE.Group(); grp.userData.inst = true; const anim = [];
  for (const r of plan.runs) {
    const g = GROUP_OF[r.k]; if (!show[g]) continue;
    const [, color, rad] = LINES[r.k];
    const path = new THREE.CurvePath();
    for (let i = 1; i < r.pts.length; i++) { const a = new THREE.Vector3(...r.pts[i - 1]), b = new THREE.Vector3(...r.pts[i]); if (a.distanceTo(b) > 1e-3) path.add(new THREE.LineCurve3(a, b)); }
    if (!path.curves.length) continue;
    const len = path.getLength();
    const geo = new THREE.TubeGeometry(path, Math.max(2, path.curves.length * 6), rad, 8, false);
    let m;
    if (opts.flow && r.flow) { const t = stripeTex(color); t.repeat.set(Math.max(1, len / 0.3), 1); m = new THREE.MeshBasicMaterial({ map: t }); anim.push({ t, dir: r.flow }); }
    else m = new THREE.MeshStandardMaterial({ color, roughness: 0.5, emissive: color, emissiveIntensity: 0.25 });
    const mesh = new THREE.Mesh(geo, m); mesh.userData.instLabel = r.label; mesh.renderOrder = 5; grp.add(mesh);
  }
  for (const p of plan.pts) {
    let o = null;
    const elec = ['priza', 'putere', 'intrerupator', 'lumina', 'tablou'].includes(p.kind), net = ['rj45', 'tvpriza'].includes(p.kind);
    if ((elec && !show.el) || (net && !show.net) || (['robinet', 'boiler', 'racord'].includes(p.kind) && !show.apa && !show.canal)) continue;
    if (p.kind === 'priza') o = plate(0.15, 0.08, '#cfcfcb');
    else if (p.kind === 'putere') o = plate(0.09, 0.09, '#b3261e');
    else if (p.kind === 'intrerupator') o = plate(0.08, 0.08, '#e9e9e5');
    else if (p.kind === 'rj45') o = plate(0.08, 0.08, '#3fa9f5');
    else if (p.kind === 'tvpriza') o = plate(0.08, 0.08, '#8e5bd0');
    else if (p.kind === 'tablou') { o = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, 0.1), new THREE.MeshStandardMaterial({ color: '#d7d9db', roughness: 0.6 })); o.position.z = 0.05; const w = new THREE.Group(); w.add(o); o = w; }
    else if (p.kind === 'lumina') { o = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), new THREE.MeshStandardMaterial({ color: '#fff4c2', emissive: '#ffd34d', emissiveIntensity: 1.2 })); }
    else if (p.kind === 'robinet') { const g = new THREE.Group(); const mm = new THREE.MeshStandardMaterial({ color: '#d5d8db', metalness: 0.9, roughness: 0.2 }); const a = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.08, 10), mm); a.rotation.x = Math.PI / 2; a.position.z = 0.04; g.add(a); const b = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.06, 8), mm); b.position.set(0, -0.03, 0.08); g.add(b); o = g; }
    else if (p.kind === 'boiler') { const g = new THREE.Group(); const c = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.8, 20), new THREE.MeshStandardMaterial({ color: '#f1f1ef', roughness: 0.35 })); g.add(c); o = g; }
    else if (p.kind === 'racord') { o = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 0.08), new THREE.MeshStandardMaterial({ color: '#2f6fb3', roughness: 0.5 })); const w = new THREE.Group(); o.position.z = 0.04; w.add(o); o = w; }
    if (!o) continue;
    o.position.set(p.x, p.h, p.y); o.rotation.y = p.ang || 0; o.userData.instLabel = p.label; grp.add(o);
  }
  grp.userData.anim = anim;
  return grp;
}
// curgerea apei: dungile merg spre robinete, iar în canalizare spre ieșire
export function animate(grp, dt) {
  for (const a of (grp.userData.anim || [])) a.t.offset.x -= a.dir * dt * 0.6;
}

// ---------- 2D: simbolurile pe plan ----------
const SYM = { priza: ['#e8892b', 'P'], putere: ['#b3261e', 'A'], intrerupator: ['#555', 'I'], lumina: ['#e0ac00', '✳'], rj45: ['#3fa9f5', 'N'], tvpriza: ['#8e5bd0', 'TV'], tablou: ['#334155', 'TE'], robinet: ['#1e6fd9', '💧'], boiler: ['#e03b2f', 'B'], racord: ['#2f6fb3', 'R'] };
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
    const g = ['rj45', 'tvpriza'].includes(p.kind) ? 'net' : ['robinet', 'boiler', 'racord'].includes(p.kind) ? 'apa' : 'el';
    if (!show[g] && !(g === 'apa' && show.canal)) continue;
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
