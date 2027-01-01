// Robotul „Arhitect”: din câteva dimensiuni (suprafață sau lungime × lățime, dormitoare, băi, niveluri)
// face planul unei case: camere, hol, scară, uși, ferestre, garaj. Funcție pură (fără three.js, fără pagină),
// ca să se poată verifica în Node. Planora construiește apoi casa 3D din plan (editor.js → buildArhitect).
//
// Cum e gândit planul (ca la casele obișnuite din România și Moldova):
//  - fațada cu intrarea e jos în plan (y = D), grădina e în fața ei;
//  - pe mijloc e o fâșie de hol (cu scara, dacă are etaj); de o parte și de alta sunt camerele, una după alta,
//    fiecare cu ușa spre hol și cu un perete spre afară (deci cu fereastră);
//  - zona de zi (living, bucătărie) e la parter, zona de noapte (dormitoare, băi) în cealaltă parte sau la etaj.

const q = (n) => Math.round(n * 20) / 20;          // la 5 cm
const r2 = (n) => Math.round(n * 100) / 100;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const ACOPERISURI = ['doua_ape', 'patru_ape', 'plat', 'o_apa', 'doua_ape_modern', 'patru_ape_jos', 'plat_streasina'];

// suprafața dorită (m²) și adâncimea minimă (m) pentru fiecare fel de cameră
const TIP = {
  living: { nume: 'Living', tinta: 24, min: 3.4 },
  kitchen: { nume: 'Bucătărie', tinta: 12, min: 2.4 },
  bedroom: { nume: 'Dormitor', tinta: 13, min: 2.8 },
  bathroom: { nume: 'Baie', tinta: 5.5, min: 1.8 },
  wc: { nume: 'Baie de serviciu', tinta: 3.2, min: 1.6 },   // 1,6 m: WC-ul (65 cm) plus 60 cm liber în fața lui
  office: { nume: 'Birou', tinta: 9, min: 2.4 },
  storage: { nume: 'Cămară', tinta: 4, min: 1.5 },
};
// camere care umplu un bloc rămas prea gol (altfel o singură cameră s-ar întinde pe toată adâncimea casei)
const UMPLUTURI = [[['office', 'Birou'], ['storage', 'Cămară'], ['storage', 'Spălătorie'], ['office', 'Cameră de oaspeți']],
  [['storage', 'Dressing'], ['office', 'Birou'], ['office', 'Cameră de joacă'], ['storage', 'Debara']]];

// „casă 120 mp, 3 dormitoare, 2 băi, cu etaj și garaj” sau „10x12, 4 camere, acoperiș plat”
export function citesteCererea(text) {
  const s = String(text || '').toLowerCase().replace(/(\d),(\d)/g, '$1.$2');
  const o = {};
  let m = s.match(/(\d+(?:\.\d+)?)\s*(?:x|×|\*|pe)\s*(\d+(?:\.\d+)?)/);
  if (m) { o.lungime = +m[1]; o.latime = +m[2]; }
  m = s.match(/(\d+(?:\.\d+)?)\s*(?:mp\b|m2\b|m²|metri p)/);
  if (m) o.suprafata = +m[1];
  m = s.match(/(\d+)\s*dormit/);
  if (m) o.dormitoare = +m[1];
  else if ((m = s.match(/(\d+)\s*camer/))) o.camere = +m[1];
  m = s.match(/(\d+)\s*(?:băi|bai\b|baie)/);
  if (m) o.bai = +m[1];
  if ((m = s.match(/p\s*\+\s*(\d)/))) o.niveluri = 1 + +m[1];
  else if ((m = s.match(/(\d)\s*(?:niveluri|nivele)/))) o.niveluri = +m[1];
  else if ((m = s.match(/(\d)\s*etaje/))) o.niveluri = 1 + +m[1];
  else if (/\betaj|mansard|duplex/.test(s)) o.niveluri = 2;
  else if (/\bparter\b/.test(s)) o.niveluri = 1;
  if (/garaj/.test(s) && !/\bf[aă]r[aă]\s+garaj/.test(s)) o.garaj = true;
  if (/birou/.test(s) && !/\bf[aă]r[aă]\s+birou/.test(s)) o.birou = true;
  if (/\bplat\b/.test(s)) o.acoperis = 'plat';
  else if (/(4|patru) ape/.test(s)) o.acoperis = 'patru_ape';
  else if (/o ap[aă]|o singur[aă] pant/.test(s)) o.acoperis = 'o_apa';
  else if (/(2|două|doua) ape/.test(s)) o.acoperis = 'doua_ape';
  return o;
}

// completează ce lipsește din cerere cu valori obișnuite
export function normalizeaza(o = {}) {
  const niveluri = clamp(Math.round(+o.niveluri || 1), 1, 3);
  let W, D, A;
  const L1 = +o.lungime, L2 = +o.latime;
  if (L1 > 0 && L2 > 0) {
    W = clamp(Math.max(L1, L2), 5, 40); D = clamp(Math.min(L1, L2), 5, 30);
    A = W * D * niveluri;
  } else {
    A = clamp(+o.suprafata || 100, 30, 900);
    const per = A / niveluri;
    W = Math.sqrt(per * 1.35); D = per / W;
    if (D < 6) { D = 6; W = per / D; }
  }
  W = q(W); D = q(D);
  let dorm = +o.dormitoare;
  if (!(dorm > 0)) dorm = +o.camere > 1 ? +o.camere - 1 : clamp(Math.round(A / 40), 1, 6);
  dorm = clamp(Math.round(dorm), 1, 8);
  const bai = clamp(Math.round(+o.bai || (dorm >= 3 ? 2 : 1)), 1, 5);
  const acoperis = ACOPERISURI.includes(o.acoperis) ? o.acoperis : (niveluri > 1 ? 'patru_ape' : 'doua_ape');
  return { W, D, A: r2(A), niveluri, dorm, bai, garaj: !!o.garaj, birou: !!o.birou, acoperis, fix: L1 > 0 && L2 > 0 };
}

// împarte adâncimea D între camerele unui bloc, după suprafața dorită, fără să coboare sub adâncimea minimă
function adancimi(camere, D) {
  const fix = new Map();
  for (let k = 0; k < camere.length + 1; k++) {
    const libere = camere.filter((c) => !fix.has(c)), rest = D - [...fix.values()].reduce((a, b) => a + b, 0);
    const T = libere.reduce((a, c) => a + c.tinta, 0);
    let schimbat = false;
    for (const c of libere) { const d = rest * c.tinta / T; if (d < c.min) { fix.set(c, c.min); schimbat = true; } }
    if (!schimbat) { for (const c of libere) fix.set(c, rest * c.tinta / T); break; }
  }
  // rotunjire la 5 cm, iar diferența rămâne în camera cea mai mare
  const out = camere.map((c) => q(fix.get(c)));
  const dif = q(D - out.reduce((a, b) => a + b, 0)), big = out.indexOf(Math.max(...out));
  out[big] = q(out[big] + dif);
  return out;
}
const minBloc = (l) => l.reduce((a, c) => a + c.min, 0);

// pune dormitoarele la capete (cu ferestre în față și în spate) și băile între ele
function ordoneaza(l) {
  const dorm = l.filter((c) => c.tip === 'bedroom' || c.tip === 'office' || c.tip === 'kitchen' || c.tip === 'living'), alte = l.filter((c) => !dorm.includes(c)), out = [];
  while (dorm.length || alte.length) { if (dorm.length) out.push(dorm.shift()); if (alte.length) out.push(alte.shift()); }
  return out;
}

function camera(tip, nume, scala) {
  const d = TIP[tip];
  return { tip, nume: nume || d.nume, tinta: d.tinta * scala, min: d.min };
}

// o cameră e „strâmtă” dacă iese sub adâncimea minimă a felului ei sau mai îngustă de 2 m (băile și cămările: 1,2 m)
function stramte(p) {
  const out = [];
  for (const L of p.niveluri_plan) for (const c of L.camere) {
    const d = TIP[c.tip]; if (!d) continue;
    const a = Math.min(c.x2 - c.x1, c.y2 - c.y1), b = Math.max(c.x2 - c.x1, c.y2 - c.y1), mic = c.tip === 'bathroom' || c.tip === 'wc' || c.tip === 'storage';
    if (c.y2 - c.y1 < d.min - 0.06 || a < (mic ? 1.2 : 2.0) || b < d.min - 0.06) out.push(`${L.nume}: ${c.nume}`);
  }
  return out;
}

// Planul casei. Dacă pe adâncimea casei camerele nu încap, casa se face mai adâncă (și mai îngustă, cu aceeași
// suprafață); când lungimea și lățimea sunt date de om, se încearcă și casa întoarsă (fațada pe latura scurtă).
export function planCasa(cerere = {}) {
  let n = typeof cerere === 'string' ? normalizeaza(citesteCererea(cerere)) : normalizeaza(cerere);
  let p = planIncercare(n);
  for (let i = 0; i < 12 && stramte(p).length; i++) {
    if (n.fix) { if (i > 0 || n.W <= n.D) break; n = { ...n, W: n.D, D: n.W }; }
    else {
      const per = n.W * n.D, D2 = q(n.D + 0.6), W2 = q(per / D2), hw = n.niveluri > 1 ? 2.1 : 1.3;
      n = { ...n, D: D2, W: W2 - hw >= 6 ? W2 : n.W };
    }
    const p2 = planIncercare(n);
    if (stramte(p2).length <= stramte(p).length && verificaPlan(p2).length <= verificaPlan(p).length) p = p2;
  }
  const st = stramte(p);
  if (st.length) p.avertizari.push('Unele camere ies mai mici decât e bine; mărește suprafața sau scade numărul de camere.');
  p.stramte = st;
  return p;
}

// camerele care pot sta lângă garaj (fără fereastră spre el) și cât de potrivite sunt pentru ușa spre casă
const GARAJ_LANGA = { bathroom: 1, wc: 2, storage: 3 };

function planIncercare(n) {
  const { W, D, niveluri } = n, avertizari = [];
  const scala = clamp((W * D) / 95, 0.75, 2.2);    // casele mari primesc camere mai mari
  const hw = niveluri > 1 ? 2.1 : 1.3;              // holul: cu scară e mai lat

  // programul fiecărui nivel
  const progr = Array.from({ length: niveluri }, () => []);
  progr[0].push(camera('kitchen', 'Bucătărie', scala), camera('living', 'Living', scala));
  const dormitoare = Array.from({ length: n.dorm }, (_, i) => camera('bedroom', i === 0 ? 'Dormitor matrimonial' : `Dormitor ${i + 1}`, scala * (i === 0 ? 1.15 : 1)));
  const bai = Array.from({ length: n.bai }, (_, i) => camera('bathroom', n.bai > 1 ? `Baie ${i + 1}` : 'Baie', scala));
  if (niveluri === 1) {
    progr[0].push(...dormitoare, ...bai);
    if (n.birou) progr[0].push(camera('office', 'Birou', scala));
  } else {
    progr[0].push(camera('wc', 'Baie de serviciu', 1));
    if (n.birou) progr[0].push(camera('office', 'Birou', scala));
    if (n.dorm >= 4) { const o = dormitoare.pop(); o.nume = 'Dormitor oaspeți'; progr[0].push(o); }
    const sus = niveluri - 1;
    dormitoare.forEach((c, i) => progr[1 + (i % sus)].push(c));
    bai.forEach((c, i) => progr[1 + (i % sus)].push(c));
  }

  // parterul: zona de zi în stânga (bucătăria în spate, livingul spre grădină), restul în dreapta
  const p0 = progr[0], zi = p0.filter((c) => c.tip === 'kitchen' || c.tip === 'living');
  let st = [...zi], dr = ordoneaza(p0.filter((c) => !zi.includes(c)));
  // dacă în dreapta nu încap toate, cele din capăt trec în spatele bucătăriei
  while (minBloc(dr) > D && dr.length > 1) st.unshift(dr.pop());
  const T = (l) => l.reduce((a, c) => a + c.tinta, 0);
  // cu etaj, blocurile se fac aproape egale, ca la etaj dormitoarele să se împartă frumos în ambele părți
  let wl = niveluri > 1 ? (W - hw) * 0.52 : (W - hw) * T(st) / (T(st) + T(dr) || 1);
  wl = q(clamp(wl, 3.0, W - hw - 2.8));
  if (W - hw - wl < 2.6 || wl < 2.8) avertizari.push('Casa e îngustă: camerele ies strâmte. Mărește lățimea sau scade numărul de camere.');
  const hx = wl, xr = q(hx + hw);

  const niv = [];
  for (let li = 0; li < niveluri; li++) {
    let A, B;
    if (li === 0) { A = st; B = dr; } else {
      // la etaj: camerele se împart în cele două blocuri după cât loc are fiecare
      const l = progr[li].slice().sort((a, b) => b.tinta - a.tinta), capA = wl * D, capB = (W - xr) * D;
      A = []; B = [];
      for (const c of l) (T(A) / capA <= T(B) / capB ? A : B).push(c);
    }
    // blocurile prea goale primesc o cameră în plus (birou, dressing, cămară)
    for (const [bl, lat] of [[A, wl], [B, W - xr]]) {
      const pus = new Set(bl.map((c) => c.nume));
      for (const [tip, nume] of UMPLUTURI[li ? 1 : 0]) {
        if (T(bl) >= 0.6 * lat * D || bl.length >= 4) break;
        if (!pus.has(nume) && minBloc(bl) + TIP[tip].min <= D) { bl.push(camera(tip, nume, tip === 'storage' ? 1 : scala)); pus.add(nume); }
      }
    }
    if (li > 0) {
      A = ordoneaza(A); B = ordoneaza(B);
      // camera din spate de lângă scară are nevoie de loc pentru ușă, după scară (cât permite adâncimea)
      A[0].min = Math.max(A[0].min, Math.min(4.2, D - (minBloc(A) - A[0].min)));
    } else {
      B = ordoneaza(B);
      // cu garaj: băile și cămara vin în față (cămara sau spălătoria cea mai aproape de garaj), lângă garaj (dormitoarele rămân cu ferestre spre afară)
      if (n.garaj) {
        // o spălătorie (intrarea de serviciu) lângă garaj, ca din garaj să nu se intre prin baie
        if (!B.some((c) => c.tip === 'storage') && minBloc(B) + TIP.storage.min <= D) B.push(camera('storage', 'Spălătorie', 1));
        B = [...B.filter((c) => !GARAJ_LANGA[c.tip]), ...B.filter((c) => GARAJ_LANGA[c.tip]).sort((a, b) => GARAJ_LANGA[a.tip] - GARAJ_LANGA[b.tip])];
      }
    }
    const camere = [], usi = [], ferestre = [];
    const blocuri = [[A, 0, hx, 'st'], [B, xr, W, 'dr']];
    for (const [bl, x1, x2, parte] of blocuri) {
      const ds = adancimi(bl, D);
      let y = 0;
      bl.forEach((c, i) => {
        const y1 = q(y), y2 = i === bl.length - 1 ? D : q(y + ds[i]); y = y2;
        camere.push({ nume: c.nume, tip: c.tip, x1, y1, x2, y2 });
        const xh = parte === 'st' ? x2 : x1, xe = parte === 'st' ? x1 : x2, h = y2 - y1, wB = x2 - x1;
        // ușa spre hol (bucătăria de la parter se deschide spre living, nu spre hol)
        if (!(li === 0 && c.tip === 'kitchen' && bl[i + 1] && bl[i + 1].tip === 'living')) {
          const wu = c.tip === 'living' ? 1.4 : c.tip === 'bathroom' || c.tip === 'wc' || c.tip === 'storage' ? 0.8 : 0.9;
          let yu = y1 + h / 2;
          if (li > 0 && parte === 'st' && y1 < 3.6) yu = Math.min(y2 - wu / 2 - 0.15, Math.max(yu, 3.65 + wu / 2));
          usi.push({ x: xh, y: r2(yu), w: wu, fel: c.tip === 'living' ? 'door2' : 'door' });
        } else usi.push({ x: r2((x1 + x2) / 2), y: y2, w: Math.min(1.8, wB - 0.6), fel: 'door2' });
        // ferestre pe peretele dinspre afară
        const fw = { living: 1.8, kitchen: 1.2, bedroom: 1.4, office: 1.4, bathroom: 0.6, wc: 0.5, storage: 0.6 }[c.tip] || 1.2;
        const mic = c.tip === 'bathroom' || c.tip === 'wc' || c.tip === 'storage', fh = mic ? 0.6 : c.tip === 'living' ? 1.6 : 1.4, fs = mic ? 1.5 : c.tip === 'living' ? 0.6 : 0.9;
        const nf = mic ? 1 : Math.max(1, Math.floor(h / 3.3));
        for (let k = 0; k < nf; k++) if (h >= fw + 0.4) ferestre.push({ x: xe, y: r2(y1 + h * (k + 0.5) / nf), w: fw, h: fh, sill: fs });
        if (y1 === 0 && !mic && wB >= fw + 0.6) ferestre.push({ x: r2((x1 + x2) / 2), y: 0, w: fw, h: fh, sill: fs });
        if (y2 === D && wB >= 1.6) {
          if (li === 0 && c.tip === 'living') usi.push({ x: r2((x1 + x2) / 2), y: D, w: Math.min(2.6, wB - 0.8), fel: 'slide' });
          else if (li > 0 && c.tip === 'bedroom') ferestre.push({ x: r2((x1 + x2) / 2), y: D, w: 0.9, h: 2.2, sill: 0, balcon: true });
          else if (!mic) ferestre.push({ x: r2((x1 + x2) / 2), y: D, w: fw, h: fh, sill: fs });
        }
      });
    }
    camere.push({ nume: 'Hol', tip: 'hall', x1: hx, y1: 0, x2: xr, y2: D });
    if (li === 0) usi.push({ x: r2(hx + hw / 2 + (niveluri > 1 ? 0.45 : 0)), y: D, w: 1.0, fel: 'intrare' });
    else ferestre.push({ x: r2(hx + hw / 2), y: D, w: Math.min(1.2, hw - 0.5), h: 1.4, sill: 0.9 });
    const scara = li < niveluri - 1 ? { x: r2(hx + 0.55), y: 1.75, rot: 0 } : null;
    niv.push({ nume: li === 0 ? 'Parter' : `Etaj ${li}`, camere, usi, ferestre, scara });
  }

  // garajul, lipit în dreapta parterului, cu poarta spre stradă. Stă doar lângă camerele fără nevoie de
  // fereastră (cămară, baie, spălătorie); dacă acestea sunt scurte, garajul iese în fața casei.
  // Din garaj se intră direct în casă, printr-o ușă în camera cea mai potrivită.
  let garaj = null;
  if (n.garaj) {
    const L0 = niv[0], dr = L0.camere.filter((c) => c.x2 === W && c.tip !== 'hall').sort((a, b) => b.y2 - a.y2), langa = [];
    for (const c of dr) { if (!GARAJ_LANGA[c.tip]) break; langa.push(c); }
    const cover = langa.length ? D - langa[langa.length - 1].y1 : 0, lung = 5.6;
    const y1 = q(D - Math.min(cover, 6.2)), y2 = cover >= lung ? D : q(y1 + lung);
    const g = { nume: 'Garaj', tip: 'garage', x1: W, y1, x2: q(W + 3.6), y2 };
    L0.camere.push(g); garaj = g;
    L0.ferestre = L0.ferestre.filter((f) => !(f.x === W && f.y > y1 - 0.1 && f.y < y2 + 0.1));
    const bun = langa.map((c) => ({ c, a: Math.max(c.y1, y1), b: Math.min(c.y2, y2) })).filter((o) => o.b - o.a >= 1.15)
      .sort((p, r) => GARAJ_LANGA[r.c.tip] - GARAJ_LANGA[p.c.tip])[0];
    if (bun) L0.usi.push({ x: W, y: r2((bun.a + bun.b) / 2), w: Math.min(0.9, r2(bun.b - bun.a - 0.3)), fel: 'door' });
    else avertizari.push('Garajul nu are ușă spre casă: se intră pe afară.');
    L0.usi.push({ x: r2(W + 1.8), y: y2, w: 2.6, fel: 'garaj' });
  }

  const arie = niv.reduce((a, L) => a + L.camere.reduce((s, c) => s + (c.x2 - c.x1) * (c.y2 - c.y1), 0), 0);
  const nume = `Casă ${Math.round(arie)} m² · ${n.dorm} ${n.dorm === 1 ? 'dormitor' : 'dormitoare'}${niveluri > 1 ? ` · P+${niveluri - 1}` : ' · parter'}`;
  return { nume, W, D, niveluri, cerere: n, arie: r2(arie), acoperis: n.acoperis, garaj, niveluri_plan: niv, avertizari: [...new Set(avertizari)] };
}

// verificări simple pe un plan (folosite de test și de robotul din tools/arhitect.py)
export function verificaPlan(p) {
  const probleme = [];
  p.niveluri_plan.forEach((L) => {
    for (const c of L.camere) {
      const w = c.x2 - c.x1, h = c.y2 - c.y1;
      if (w < 1.0 || h < 1.0) probleme.push(`${L.nume}: ${c.nume} e prea mică (${r2(w)} × ${r2(h)} m)`);
    }
    for (let i = 0; i < L.camere.length; i++) for (let j = i + 1; j < L.camere.length; j++) {
      const a = L.camere[i], b = L.camere[j];
      const ox = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1), oy = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
      if (ox > 0.02 && oy > 0.02) probleme.push(`${L.nume}: ${a.nume} se suprapune cu ${b.nume}`);
    }
  });
  return probleme;
}
