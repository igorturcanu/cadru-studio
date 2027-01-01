// Planul de vânzare și de închiriere (Planora), ca planurile pe care agenții imobiliari le pun în anunțuri:
//  - câte o foaie A4 pe nivel: planul la scară (1:50 … 1:500), numele și m² pe fiecare cameră, nordul,
//    bara de scară, tabelul camerelor, suprafața utilă estimată după regulile NEN 2580, logo și contact;
//  - descărcare PNG, PDF (prin tipărire), DXF pentru programele de desen (AutoCAD, LibreCAD, DraftSight);
//  - „Pachet de anunț”: planurile, planșa 3D și video de prezentare, dintr-un singur buton.
// Totul se face local, în browser. Suprafețele sunt o estimare: măsurătoarea oficială o face un specialist.

const DPI = 150, A4 = [297, 210], MM = DPI / 25.4;          // foaia A4 culcată, la 150 dpi (1754 × 1240 px)
const SCARI = [50, 100, 200, 250, 500];
const CHEIE = 'planora-vanzare';

// ---------- suprafața utilă (estimare după NEN 2580) ----------
// Categoriile din anunțurile olandeze: locuire (wonen), alte spații interioare (garaj, debara, spălătorie,
// tehnic), spații exterioare legate de clădire (terasă, balcon, lojă).
const RE_EXT = /teras|balcon|lodj|loggia|terrace|balcony|balkon|terras|veranda|pergol/i;
const RE_ANEX = /garaj|garage|debara|cămar|camar|spălăt|spalat|tehnic|centrală|centrala|boiler|magazi|storage|storeroom|pantry|laundry|utility|berging|bijkeuken|schuur|abstell|kelder|beci|subsol|pivni|pod\b|zolder|attic/i;
// la închiriere, băile, holurile și toaletele nu sunt camere de locuit, deși intră în suprafața de locuire
const RE_UMED = /baie|bath|wc\b|toalet|toilet|badkamer|douche|dus\b|duș|hol\b|hal\b|hall|gang\b|coridor|corridor|couloir|entree|entrée|vestibul|flur|salle de bain|sanitar|ванн|туалет|коридор|прихож/i;
export function categorieInchiriere(rm) { const c = categorie(rm); return c === 'loc' && RE_UMED.test(rm.name || '') ? 'anex' : c; }
export function categorie(rm) {
  if (rm.terasa || RE_EXT.test(rm.name || '')) return 'ext';
  if (RE_ANEX.test(rm.name || '')) return 'anex';
  return 'loc';
}

export function initPlanVanzare(d) {
  const { t, fmt, esc, polyArea, inPoly } = d;
  const P = () => d.project();
  const $ = (s) => document.querySelector(s);

  const setari = () => { try { const v = JSON.parse(localStorage.getItem(CHEIE) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch (e) { return {}; } };
  const salveaza = (o) => { try { localStorage.setItem(CHEIE, JSON.stringify(o)); } catch (e) { console.warn('Planora: setările planului de vânzare nu s-au păstrat', e); d.toast(t('Setările nu s-au putut păstra (memoria browserului e plină).')); } };

  // suprafața în interiorul pereților: conturul camerei e pe axa pereților, deci scădem jumătate din grosime pe tot perimetrul
  function interior(rm) {
    const A = polyArea(rm.pts), h = categorie(rm) === 'ext' ? 0 : d.grosimePerete(rm) / 2;
    let per = 0; rm.pts.forEach((p, i) => { const q = rm.pts[(i + 1) % rm.pts.length]; per += Math.hypot(q[0] - p[0], q[1] - p[1]); });
    return Math.max(0, A - per * h + 4 * h * h);
  }
  // golurile scării mai mari de 4 m² nu intră în suprafață (regula NEN 2580 pentru goluri în planșeu)
  function goluri(li) {
    if (li === 0) return [];
    return d.stairHoles(li - 1).map((pts) => ({ pts, A: polyArea(pts) })).filter((h) => h.A > 4);
  }
  function suprafete() {
    const p = P(), niv = [], keep = p.cur;
    try { p.levels.forEach((L, li) => {
      p.cur = li;          // grosimea pereților se citește de pe nivelul camerei
      const g = goluri(li), camere = L.rooms.filter((r) => polyArea(r.pts) >= 0.3).map((r) => {
        let go = interior(r);
        for (const h of g) if (inPoly(...centru(h.pts), r.pts)) go = Math.max(0, go - h.A);
        return { id: r.id, nume: r.name, cat: categorie(r), catI: categorieInchiriere(r), bruto: polyArea(r.pts), go };
      });
      const sum = (c) => camere.filter((x) => x.cat === c).reduce((a, x) => a + x.go, 0);
      niv.push({ nume: L.name, camere, loc: sum('loc'), anex: sum('anex'), ext: sum('ext') });
    }); } finally { p.cur = keep; }
    const tot = (k) => niv.reduce((a, n) => a + n[k], 0);
    return { niveluri: niv, loc: tot('loc'), anex: tot('anex'), ext: tot('ext') };
  }
  const centru = (pts) => [pts.reduce((a, q) => a + q[0], 0) / pts.length, pts.reduce((a, q) => a + q[1], 0) / pts.length];

  // marginile casei pe toate nivelurile (doar pereți și camere), ca toate foile să aibă aceeași scară și același loc
  function margini() {
    let a = Infinity, b = Infinity, c = -Infinity, e = -Infinity;
    const add = (x, y) => { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); e = Math.max(e, y); };
    for (const L of P().levels) { for (const w of L.walls) { add(w.x1, w.y1); add(w.x2, w.y2); } for (const r of L.rooms) r.pts.forEach((q) => add(...q)); }
    return isFinite(a) ? { x1: a, y1: b, x2: c, y2: e } : null;
  }
  const niveluriCuPlan = () => P().levels.map((L, i) => [L, i]).filter(([L]) => L.walls.length || L.rooms.length);

  // ---------- foaia A4 ----------
  function foaie(li, o) {
    const p = P(), b = margini(), W = Math.round(A4[0] * MM), H = Math.round(A4[1] * MM);
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d'), m = Math.round(10 * MM), colW = Math.round(78 * MM);
    const zonaW = W - m * 3 - colW, zonaH = H - m * 2, pad = 0.5;
    const scara = SCARI.find((n) => (b.x2 - b.x1 + pad * 2) * 1000 / n * MM <= zonaW && (b.y2 - b.y1 + pad * 2) * 1000 / n * MM <= zonaH) || 1000;
    const s = 1000 / scara * MM;                           // pixeli pe metru
    const accent = o.culoare === 'firma' && /^#[0-9a-f]{6}$/i.test(o.accent || '') ? o.accent : null;
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    // planul, centrat în zona lui
    const sp = o.sp || suprafete(), n = sp.niveluri[li], goDe = new Map(n.camere.map((c) => [c.id, c.go]));
    const plan = d.planCanvas({ level: li, s, pad, bounds: b, style: { accent, mobila: o.mobila !== false, arie: (rm) => goDe.get(rm.id) ?? polyArea(rm.pts) } });
    g.drawImage(plan, m + (zonaW - plan.width) / 2, m + (zonaH - plan.height) / 2);
    // coloana din dreapta
    const x = W - m - colW; let y = m;
    g.fillStyle = accent || '#151515'; g.fillRect(x, y, colW, Math.round(1.4 * MM)); y += Math.round(9 * MM);
    const txt = (s2, px, greu, cul, max = colW) => { g.font = `${greu ? 700 : 400} ${px}px system-ui, sans-serif`; g.fillStyle = cul || '#1b1b1b'; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText(s2, x, y, max); };
    if (o.logo) { const im = o.logoImg; if (im && im.width) { const lh = 14 * MM, lw = Math.min(colW, im.width * lh / im.height); g.drawImage(im, x, y - 6 * MM, lw, lw * im.height / im.width); y += 14 * MM; } }
    txt(o.mod === 'inchiriere' ? t('Plan pentru închiriere') : t('Plan de vânzare'), 30, true, accent); y += 11 * MM;
    txt(o.titlu || p.name, 22, true); y += 6 * MM;
    if (o.adresa) { txt(o.adresa, 18); y += 6 * MM; }
    txt(p.levels[li].name + '  ·  ' + t('Scara') + ' 1:' + scara + ' (A4)', 17, false, '#555'); y += 9 * MM;
    // tabelul camerelor
    const rand = (a, b2, greu, cul) => { g.font = `${greu ? 700 : 400} 17px system-ui, sans-serif`; g.fillStyle = cul || '#1b1b1b'; g.textAlign = 'left'; g.fillText(a, x, y, colW - 30 * MM); g.textAlign = 'right'; g.fillText(b2, x + colW, y); y += 5.6 * MM; };
    g.strokeStyle = '#d6d6d6'; g.lineWidth = 1;
    const linie = () => { g.beginPath(); g.moveTo(x, y - 3.8 * MM); g.lineTo(x + colW, y - 3.8 * MM); g.stroke(); };
    rand(t('Cameră'), 'm²', true, '#555'); linie(); y += 1 * MM;
    const totaluri = 2 + (n.anex ? 1 : 0) + (n.ext ? 1 : 0) + (sp.niveluri.length > 1 ? 1 : 0), jos = H - m - 56 * MM;
    const maxR = Math.max(1, Math.floor((jos - y) / (5.6 * MM)) - totaluri - 1);
    n.camere.slice(0, maxR).forEach((c) => rand(c.nume + (o.mod === 'inchiriere' ? ' · ' + t(NUME_CAT[c.catI]) : ''), fmt(c.go)));
    if (n.camere.length > maxR) rand('… +' + (n.camere.length - maxR), '');
    y += 2 * MM; linie(); y += 1 * MM;
    rand(t('Locuire'), fmt(n.loc) + ' m²', true);
    if (n.anex) rand(t('Alte spații interioare'), fmt(n.anex) + ' m²');
    if (n.ext) rand(t('Spații exterioare (terasă, balcon)'), fmt(n.ext) + ' m²');
    if (sp.niveluri.length > 1) { y += 1 * MM; rand(t('Toată casa · locuire'), fmt(sp.loc) + ' m²', true, accent); }
    // nordul și bara de scară
    const by = H - m - 44 * MM, nx = x + colW - 9 * MM, ny = by + 2 * MM;
    g.save(); g.translate(nx, ny); g.rotate(-(p.env.north || 0) * Math.PI / 180);
    g.fillStyle = accent || '#151515'; g.beginPath(); g.moveTo(0, -8 * MM); g.lineTo(3.2 * MM, 3 * MM); g.lineTo(0, 1.2 * MM); g.lineTo(-3.2 * MM, 3 * MM); g.closePath(); g.fill();
    g.font = '700 18px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText('N', 0, -9 * MM); g.restore();
    const L5 = scara <= 100 ? 5 : scara <= 250 ? 10 : 20, lw = L5 * s;
    g.fillStyle = '#151515'; for (let i = 0; i < 5; i++) { if (i % 2 === 0) g.fillRect(x + i * lw / 5, by, lw / 5, 1.6 * MM); }
    g.strokeStyle = '#151515'; g.strokeRect(x, by, lw, 1.6 * MM);
    g.font = '15px system-ui, sans-serif'; g.textAlign = 'left'; g.fillText('0', x, by + 6 * MM); g.textAlign = 'right'; g.fillText(L5 + ' m', x + lw, by + 6 * MM);
    // firma și nota
    y = H - m - 28 * MM;
    if (o.firma) { txt(o.firma, 17, true); y += 5.4 * MM; }
    if (o.contact) { txt(o.contact, 15, false, '#444'); y += 5.4 * MM; }
    y = H - m - 8 * MM;
    g.font = '12px system-ui, sans-serif'; g.fillStyle = '#777'; g.textAlign = 'left';
    rupe(g, t('Suprafețe utile estimate după regulile NEN 2580, măsurate din plan. Desen orientativ: dimensiunile nu sunt garantate.'), colW).forEach((l, i) => g.fillText(l, x, y + i * 4.2 * MM));
    return Object.assign(cv, { scara });
  }
  const NUME_CAT = { loc: 'Cameră de locuit', anex: 'Spațiu anex', ext: 'Exterior' };
  function rupe(g, s2, max) {
    const out = []; let r = '';
    for (const w of s2.split(' ')) { const k = r ? r + ' ' + w : w; if (g.measureText(k).width > max && r) { out.push(r); r = w; } else r = k; }
    if (r) out.push(r); return out;
  }

  // ---------- DXF (AutoCAD R12, text simplu) ----------
  // Fiecare nivel stă lângă celălalt; straturi: PERETI, GOLURI, CAMERE, TEXT, MOBILA. Unități: metri, Y în sus.
  function dxf() {
    const p = P(), b = margini() || { x1: 0, y1: 0, x2: 10, y2: 10 }, pas = (b.x2 - b.x1) + 4, o = [];
    const e = (...kv) => { for (let i = 0; i < kv.length; i += 2) o.push(String(kv[i]), String(kv[i + 1])); };
    const nr = (v) => (Math.round(v * 1000) / 1000).toFixed(3);
    // literele din afara ASCII (ă, î, ș, ț, ë…) ca \U+XXXX, forma pe care AutoCAD o citește în orice limbă
    const curat = (s2) => String(s2).replace(/[\r\n]+/g, ' ').slice(0, 200).replace(/[^\x20-\x7e]/g, (c) => { const k = c.codePointAt(0); return k <= 0xffff ? '\\U+' + k.toString(16).toUpperCase().padStart(4, '0') : '?'; });
    e(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009', 0, 'ENDSEC');
    e(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LAYER', 70, 5);
    [['PERETI', 7], ['GOLURI', 4], ['CAMERE', 8], ['TEXT', 7], ['MOBILA', 9]].forEach(([n, c]) => e(0, 'LAYER', 2, n, 70, 0, 62, c, 6, 'CONTINUOUS'));
    e(0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
    const line = (ly, x1, y1, x2, y2) => e(0, 'LINE', 8, ly, 10, nr(x1), 20, nr(y1), 30, 0, 11, nr(x2), 21, nr(y2), 31, 0);
    const poly = (ly, pts) => { e(0, 'POLYLINE', 8, ly, 66, 1, 10, 0, 20, 0, 30, 0, 70, 1); pts.forEach(([x, y]) => e(0, 'VERTEX', 8, ly, 10, nr(x), 20, nr(y), 30, 0)); e(0, 'SEQEND', 8, ly); };
    const text = (x, y, h, s2) => e(0, 'TEXT', 8, 'TEXT', 10, nr(x), 20, nr(y), 30, 0, 40, nr(h), 1, curat(s2), 72, 1, 11, nr(x), 21, nr(y), 31, 0);
    const arc = (ly, cx, cy, r, a0, a1) => e(0, 'ARC', 8, ly, 10, nr(cx), 20, nr(cy), 30, 0, 40, nr(r), 50, nr(a0), 51, nr(a1));
    p.levels.forEach((L, li) => {
      const dx = li * pas - b.x1, X = (x) => x + dx, Y = (y) => -y;
      text(X(b.x1), Y(b.y1) + 0.8, 0.35, L.name);
      const golPe = (w) => L.openings.filter((q) => q.wall === w.id);
      for (const w of L.walls) {
        const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1); if (len < 0.01) continue;
        const ux = (w.x2 - w.x1) / len, uy = (w.y2 - w.y1) / len, nx = -uy * w.t / 2, ny = ux * w.t / 2;
        // peretele ca două linii paralele, întrerupte la uși și ferestre
        const taieri = golPe(w).map((q) => [Math.max(0, q.pos - q.w / 2), Math.min(len, q.pos + q.w / 2)]).sort((a, c) => a[0] - c[0]);
        let s0 = 0; const bucati = [];
        for (const [a, c] of taieri) { if (a > s0) bucati.push([s0, a]); s0 = Math.max(s0, c); }
        if (s0 < len) bucati.push([s0, len]);
        for (const [a, c] of bucati) {
          for (const sg of [1, -1]) line('PERETI', X(w.x1 + ux * a + nx * sg), Y(w.y1 + uy * a + ny * sg), X(w.x1 + ux * c + nx * sg), Y(w.y1 + uy * c + ny * sg));
          for (const sv of [a, c]) line('PERETI', X(w.x1 + ux * sv + nx), Y(w.y1 + uy * sv + ny), X(w.x1 + ux * sv - nx), Y(w.y1 + uy * sv - ny));
        }
        for (const q of golPe(w)) {
          const a = q.pos - q.w / 2, c = q.pos + q.w / 2, p0 = [w.x1 + ux * a, w.y1 + uy * a], p1 = [w.x1 + ux * c, w.y1 + uy * c];
          if (q.type === 'window') line('GOLURI', X(p0[0]), Y(p0[1]), X(p1[0]), Y(p1[1]));
          else if (!/glisant|role|granar|garaj|garage/.test(q.style || '') && q.type !== 'garage') {
            // foaia ușii și arcul de deschidere (ușa dublă: două foi, câte una din fiecare toc); flip = se deschide pe partea cealaltă
            const sg = q.flip ? -1 : 1, nxu = -uy * sg, nyu = ux * sg, ang = (vx, vy) => Math.atan2(-vy, vx) * 180 / Math.PI;
            const foi = q.style === 'dubla' ? [[p0, ux, uy, q.w / 2], [p1, -ux, -uy, q.w / 2]] : [[p0, ux, uy, q.w]];
            for (const [pp, dx2, dy2, r] of foi) {
              line('GOLURI', X(pp[0]), Y(pp[1]), X(pp[0] + nxu * r), Y(pp[1] + nyu * r));
              let a0 = ang(dx2, dy2), a1 = ang(nxu, nyu); if (((a1 - a0) % 360 + 360) % 360 > 180) [a0, a1] = [a1, a0];
              arc('GOLURI', X(pp[0]), Y(pp[1]), r, a0, a1);
            }
          } else line('GOLURI', X(p0[0]), Y(p0[1]), X(p1[0]), Y(p1[1]));
        }
      }
      for (const r of L.rooms) {
        poly('CAMERE', r.pts.map(([x, y]) => [X(x), Y(y)]));
        const [cx, cy] = centru(r.pts); text(X(cx), Y(cy) + 0.15, 0.22, r.name); text(X(cx), Y(cy) - 0.2, 0.18, fmt(polyArea(r.pts)) + ' m2');
      }
      for (const it of L.items) {
        if (!L.rooms.some((r) => inPoly(it.x, it.y, r.pts))) continue;
        const a = it.rot * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a), hw = it.w / 2, hd = it.d / 2;
        poly('MOBILA', [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([u, v]) => [X(it.x + u * c - v * sn), Y(it.y + u * sn + v * c)]));
      }
    });
    e(0, 'ENDSEC', 0, 'EOF');
    return o.join('\r\n') + '\r\n';
  }

  // ---------- fereastra ----------
  let foi = [];
  const citeste = () => {
    const o = setari();
    for (const k of ['mod', 'titlu', 'adresa', 'firma', 'contact', 'culoare', 'accent']) { const el = $('#sv_' + k); if (el) o[k] = el.value.trim(); }
    o.mobila = $('#sv_mobila').checked; salveaza(o);
    return o;
  };
  const LOGO_OK = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
  async function logo(o) {
    if (!o.logo || !LOGO_OK.test(o.logo)) { delete o.logo; return o; }
    if (!o.logoImg) { o.logoImg = new Image(); o.logoImg.src = o.logo; try { await o.logoImg.decode(); } catch (e) { console.warn('Planora: logo-ul nu s-a putut citi', e); o.logoImg = null; } }
    return o;
  }
  async function deseneaza() {
    const o = await logo(citeste()), box = $('#svFoi');
    if (!margini()) { box.innerHTML = `<p class="hint">${esc(t('Desenează întâi camerele sau pereții casei.'))}</p>`; foi = []; return; }
    o.sp = suprafete();
    foi = niveluriCuPlan().map(([L, i]) => ({ nume: L.name, cv: foaie(i, o) }));
    box.innerHTML = foi.map((f, i) => `<figure><img src="${f.cv.toDataURL('image/png')}" alt="${esc(f.nume)}"><figcaption>${esc(f.nume)} · 1:${f.cv.scara} <button class="btn" data-png="${i}">PNG</button></figcaption></figure>`).join('');
    box.querySelectorAll('[data-png]').forEach((b2) => b2.addEventListener('click', () => descarca(foi[+b2.dataset.png])));
    const sp = o.sp;
    $('#svNen').innerHTML = `<b>${esc(t('Suprafață utilă estimată (NEN 2580)'))}</b>: ${esc(t('Locuire'))} ${fmt(sp.loc)} m²`
      + (sp.anex ? ` · ${esc(t('Alte spații interioare'))} ${fmt(sp.anex)} m²` : '') + (sp.ext ? ` · ${esc(t('Spații exterioare (terasă, balcon)'))} ${fmt(sp.ext)} m²` : '')
      + `<br><span class="hint">${esc(t('Din plan: suprafața dintre pereți; golurile de scară peste 4 m² nu se socotesc. Înălțimea sub 1,5 m (sub acoperiș) nu e scăzută. Pentru anunț, o măsurătoare oficială o face un specialist.'))}</span>`;
  }
  const nume = (f) => d.fileName((P().levels.length > 1 ? String(f.nume).replace(/[^\p{L}\p{N}]+/gu, '-') + '-' : '') + (setari().mod === 'inchiriere' ? 'plan-inchiriere' : 'plan-vanzare'), 'png');
  function descarca(f) { const a = document.createElement('a'); a.href = f.cv.toDataURL('image/png'); a.download = nume(f); a.click(); }
  function descarcaDXF() {
    const url = URL.createObjectURL(new Blob([dxf()], { type: 'application/dxf' }));
    const a = document.createElement('a'); a.href = url; a.download = d.fileName('plan', 'dxf'); a.click(); setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  function tipareste() {
    if (!foi.length) return;
    const zona = $('#svPrint'); zona.innerHTML = foi.map((f) => `<img src="${f.cv.toDataURL('image/png')}" alt="">`).join('');
    // foaia A4 culcată, fără margini, doar cât se tipărește planul de vânzare
    const pg = document.createElement('style'); pg.textContent = '@page { size: A4 landscape; margin: 0; }'; document.head.appendChild(pg);
    let gata = false;
    const curata = () => { if (gata) return; gata = true; document.body.classList.remove('print-vanzare'); zona.innerHTML = ''; pg.remove(); };
    // pe telefon print() nu așteaptă: curățăm abia după tipărire (plasă de siguranță: un minut)
    window.addEventListener('afterprint', curata, { once: true }); setTimeout(curata, 60000);
    document.body.classList.add('print-vanzare'); window.print();
  }
  async function pachet() {
    const st = (m) => { $('#svStatus').textContent = m; }, btn = $('#svPachet'); btn.disabled = true;
    try {
      await deseneaza(); if (!foi.length) return;
      foi.forEach((f, i) => setTimeout(() => descarca(f), i * 400));
      setTimeout(descarcaDXF, foi.length * 400);
      st(t('Fac planșa 3D… (durează puțin)'));
      const cv = await d.planuri3D.planse3D(st, { samples: 4 });
      const a = document.createElement('a'); a.href = cv.toDataURL('image/jpeg', 0.92); a.download = d.fileName('plan-3d', 'jpg'); a.click();
      d.galleryAdd(cv, 'foto');
      st(t('Planurile și planșa 3D s-au descărcat. Acum fac video de prezentare.'));
      // video de prezentare pentru clienți: aceeași fereastră 🎬, pornită singură
      $('#mVanzare').classList.remove('open'); const vm = $('#vMode'), era = vm.value; vm.value = 'prezentare'; $('#vGo').click(); vm.value = era;
    } catch (e) { console.error(e); st(t('Nu a reușit') + ': ' + e.message); }
    finally { btn.disabled = false; }
  }
  function deschide() {
    const o = setari();
    for (const k of ['mod', 'titlu', 'adresa', 'firma', 'contact', 'culoare', 'accent']) { const el = $('#sv_' + k); if (el && o[k] != null) el.value = o[k]; }
    $('#sv_mobila').checked = o.mobila !== false; $('#svStatus').textContent = '';
    d.openModal('#mVanzare'); deseneaza();
  }
  function lega() {
    $('#btnVanzare').addEventListener('click', deschide);
    ['mod', 'titlu', 'adresa', 'firma', 'contact', 'culoare', 'accent', 'mobila'].forEach((k) => $('#sv_' + k).addEventListener('change', deseneaza));
    $('#sv_logo').addEventListener('change', (ev) => {
      const f = ev.target.files[0]; if (!f) return;
      if (f.size > 400 * 1024) { d.toast(t('Logo-ul e prea mare: alege o imagine sub 400 KB.')); ev.target.value = ''; return; }
      const r = new FileReader(); r.onload = () => { if (!LOGO_OK.test(String(r.result))) { d.toast(t('Logo (imagine sub 400 KB)')); return; } const o = setari(); o.logo = String(r.result); salveaza(o); deseneaza(); }; r.readAsDataURL(f);
    });
    $('#svFaraLogo').addEventListener('click', () => { const o = setari(); delete o.logo; salveaza(o); $('#sv_logo').value = ''; deseneaza(); });
    $('#svPdf').addEventListener('click', tipareste);
    $('#svDxf').addEventListener('click', descarcaDXF);
    $('#svPachet').addEventListener('click', pachet);
  }
  lega();
  return { suprafete, foaie, dxf, margini, deschide, foi: () => foi };
}
