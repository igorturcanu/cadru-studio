// Robotul de planuri 3D și video de prezentare (Planora).
//  - planșa 3D: casa din față și din spate (din aer), fiecare nivel izometric fără acoperiș, mobilat,
//    planul de sus cu cote și etajele desfăcute — ca planurile 3D care se dau clienților;
//  - video de prezentare: zbor în jurul casei, apoi planul fiecărui nivel; pe plan se mărește fiecare cameră
//    (nume + m²), apoi intră camera înăuntru și se uită prin cameră, apoi se apropie de un obiect (dulap,
//    oglindă, pat, canapea…) — ca turul din clipurile cu planuri de case;
//  - forma „Casă după dimensiuni” din Modele de case, care pornește robotul Arhitect (js/arhitect.js).
// Totul e gratuit și local, în browser: nu se trimite nimic nicăieri.
import { planCasa, citesteCererea, verificaPlan } from './arhitect.js';

export function initPlanuri3D(d) {
  const { THREE, camera, controls, renderer, scene, t, fmt } = d;
  const P = () => d.project();
  const DEG = Math.PI / 180, ss = (k) => k * k * (3 - 2 * k), lerp = (a, b, k) => a + (b - a) * k;
  const ISO_EL = Math.atan(1 / Math.SQRT2);       // 35,26°, unghiul desenelor izometrice

  // ---------- starea scenei: o salvăm înainte de cadre și o punem la loc după ----------
  function salveaza() {
    const p = P();
    return { cur: p.cur, cut: p.env.cutaway, all: p.env.allLevels, exp: p.env.explode, hour: p.env.hour, lights: p.env.lights,
      pos: camera.position.clone(), tgt: controls.target.clone(), fov: camera.fov, aspect: camera.aspect, walk: d.getWalk(), pr: renderer.getPixelRatio() };
  }
  function reface(k) {
    const p = P();
    if (k.pr) renderer.setPixelRatio(k.pr);
    p.cur = k.cur; p.env.cutaway = k.cut; p.env.allLevels = k.all; p.env.explode = k.exp; p.env.hour = k.hour; p.env.lights = k.lights;
    camera.position.copy(k.pos); controls.target.copy(k.tgt); camera.fov = k.fov; camera.aspect = k.aspect; camera.updateProjectionMatrix();
    d.setWalk(k.walk); controls.update(); d.syncLevelUI(); d.rebuild3D(); d.applyEnv(); d.resize3D(); d.updateCeiling(true); d.invalidate();
  }
  let cheie = '';
  // mod: 'casa' (toate nivelurile, cu acoperiș), 'nivel' (un nivel tăiat la 1 m), 'interior' (un nivel întreg), 'desfacut'
  function stare(mod, li = 0) {
    const k = `${mod}:${li}`; if (k === cheie) return; cheie = k;
    const p = P();
    p.env.hour = 13.5; p.env.lights = mod === 'interior' ? 'on' : 'off';
    if (mod === 'casa') { p.cur = 0; p.env.allLevels = true; p.env.cutaway = false; p.env.explode = false; }
    else if (mod === 'desfacut') { p.cur = 0; p.env.allLevels = true; p.env.cutaway = false; p.env.explode = true; }
    else { p.cur = li; p.env.allLevels = false; p.env.explode = false; p.env.cutaway = mod === 'nivel'; }
    d.setWalk(false); d.rebuild3D(); d.applyEnv();
  }
  function marginiNivel(li) {
    const L = P().levels[li]; let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (const w of L.walls) { x1 = Math.min(x1, w.x1, w.x2); y1 = Math.min(y1, w.y1, w.y2); x2 = Math.max(x2, w.x1, w.x2); y2 = Math.max(y2, w.y1, w.y2); }
    return isFinite(x1) ? { x1, y1, x2, y2 } : null;
  }
  const inaltime = () => P().levels.reduce((s, L, i) => Math.max(s, d.levelElev(i) + d.levelTop(L)), 0) || 3;
  // direcția fațadei cu intrarea (în plan), rotită cu „unghi” radiani spre stânga
  function directie(unghi) {
    const e = d.entranceSide() || { nx: 0, ny: 1 }, c = Math.cos(unghi), s = Math.sin(unghi);
    return [e.nx * c - e.ny * s, e.nx * s + e.ny * c];
  }
  // pune camera pe o direcție dată, la o înălțime unghiulară, cât să încapă cutia în cadru
  function incadreaza(b, z0, z1, dir, el, fov, W, H, strans = 1) {
    const cx = (b.x1 + b.x2) / 2, cz = (b.y1 + b.y2) / 2, cy = (z0 + z1) / 2;
    const r = Math.hypot(b.x2 - b.x1, b.y2 - b.y1, z1 - z0) / 2;
    const half = Math.min(fov / 2 * DEG, Math.atan(Math.tan(fov / 2 * DEG) * W / H));
    const dist = r / Math.sin(half) * strans;
    camera.fov = fov; camera.aspect = W / H;
    camera.position.set(cx + dir[0] * Math.cos(el) * dist, cy + Math.sin(el) * dist, cz + dir[1] * Math.cos(el) * dist);
    controls.target.set(cx, cy, cz); camera.lookAt(controls.target); camera.updateProjectionMatrix();
  }
  // un cadru rapid (fără umbre fine), pentru video și pentru încercări
  let iesire = null;
  function cadruRapid(W, H) {
    renderer.setPixelRatio(1); renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.updateProjectionMatrix(); d.updateCeiling(true);
    renderer.render(scene, camera);
    if (!iesire || iesire.width !== W || iesire.height !== H) { iesire = document.createElement('canvas'); iesire.width = W; iesire.height = H; }
    iesire.getContext('2d').drawImage(renderer.domElement, 0, 0);
    return iesire;
  }
  async function poza(W, H, S) {
    if (S > 0) return d.renderPhoto(W, H, S, null, S > 1);
    const ps = d.renderSize(), pr = renderer.getPixelRatio();
    const c = cadruRapid(W, H), o = document.createElement('canvas'); o.width = W; o.height = H; o.getContext('2d').drawImage(c, 0, 0);
    renderer.setPixelRatio(pr); renderer.setSize(ps.x, ps.y, false);
    return o;
  }

  // ---------- etichete de cameră pe o imagine (nume și suprafață) ----------
  function eticheta(g, x, y, sus, jos, fs, culoare = '#1d1f22') {
    const f1 = Math.round(fs), f2 = Math.round(fs * 0.8);
    g.font = `700 ${f1}px system-ui, sans-serif`; const w1 = g.measureText(sus).width;
    g.font = `500 ${f2}px system-ui, sans-serif`; const w2 = jos ? g.measureText(jos).width : 0;
    const bw = Math.max(w1, w2) + fs, bh = f1 + (jos ? f2 : 0) + fs * 0.7;
    g.fillStyle = 'rgba(255,255,255,0.86)'; g.beginPath(); g.roundRect(x - bw / 2, y - bh / 2, bw, bh, fs * 0.35); g.fill();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = culoare; g.font = `700 ${f1}px system-ui, sans-serif`; g.fillText(sus, x, jos ? y - f2 * 0.55 : y);
    if (jos) { g.fillStyle = '#5b5f66'; g.font = `500 ${f2}px system-ui, sans-serif`; g.fillText(jos, x, y + f1 * 0.6); }
  }
  function proiector(W, H) {
    const cam = camera.clone(); cam.aspect = W / H; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    return (x, y, z) => { const v = new THREE.Vector3(x, z, y).project(cam); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; };
  }
  const centru = (r) => [r.pts.reduce((a, p) => a + p[0], 0) / r.pts.length, r.pts.reduce((a, p) => a + p[1], 0) / r.pts.length];

  // ---------- vederile planșei ----------
  // un nivel văzut izometric, fără acoperiș și cu pereții tăiați, mobilat, cu numele camerelor
  async function izometric(li, W = 1500, H = 1100, S = 6, etichete = true) {
    const k = salveaza(); d.setRendering(true);
    try {
      cheie = ''; stare('nivel', li);
      const b = marginiNivel(li); if (!b) return null;
      const el = d.levelElev(li);
      incadreaza(b, el, el + 1.2, directie(-Math.PI / 4), ISO_EL, 24, W, H, 0.92);
      const cv = await poza(W, H, S);
      if (etichete) {
        const pr = proiector(W, H), g = cv.getContext('2d'), fs = W / 60;
        for (const r of P().levels[li].rooms) { const A = d.polyArea(r.pts); if (A < 2) continue; const [x, y] = centru(r), [px, py] = pr(x, y, el + 1.1); eticheta(g, px, py, String(r.name).toUpperCase(), `${fmt(A)} m²`, fs); }
      }
      return cv;
    } finally { cheie = ''; d.setRendering(false); reface(k); }
  }
  // casa întreagă din aer: dir = 1 din față (dinspre intrare), -1 din spate
  async function dinAer(dir = 1, W = 1500, H = 900, S = 6) {
    const k = salveaza(); d.setRendering(true);
    try {
      cheie = ''; stare('casa');
      const b = d.houseBounds();
      incadreaza(b, 0, inaltime() + 1.5, directie(dir > 0 ? -0.6 : Math.PI - 0.6), 26 * DEG, 32, W, H, 0.78);
      return await poza(W, H, S);
    } finally { cheie = ''; d.setRendering(false); reface(k); }
  }
  // etajele ridicate unul de altul, ca să se vadă fiecare nivel
  async function desfacut(W = 1500, H = 1300, S = 6) {
    const k = salveaza(); d.setRendering(true);
    try {
      cheie = ''; stare('desfacut');
      const b = d.houseBounds(), n = P().levels.length;
      incadreaza(b, 0, inaltime() + (n - 1) * 2.4 + 2.5, directie(-Math.PI / 4), ISO_EL, 26, W, H, 0.9);
      return await poza(W, H, S);
    } finally { cheie = ''; d.setRendering(false); reface(k); }
  }

  // planșa 3D completă, compusă într-o singură imagine
  async function planse3D(pas, o = {}) {
    const W = o.width || 2000, S = o.samples ?? 6, pad = Math.round(W * 0.025), p = P();
    const col = (W - pad * 3) / 2, panouri = [];
    pas && pas(t('Randez casa din față și din spate…'));
    panouri.push([[t('Exterior · față'), await dinAer(1, 1500, 900, S)], [t('Exterior · spate'), await dinAer(-1, 1500, 900, S)]]);
    for (let i = 0; i < p.levels.length; i++) {
      if (!p.levels[i].walls.length) continue;
      pas && pas(`${t('Randez nivelul')}: ${p.levels[i].name}…`);
      const iso = await izometric(i, 1500, 1100, S), sus = await d.plan3D(i, 1500, S);
      panouri.push([[`${t('Izometric')} · ${p.levels[i].name}`, iso], [`${t('Plan')} · ${p.levels[i].name}`, sus]]);
    }
    if (p.levels.filter((L) => L.walls.length).length > 1) { pas && pas(t('Randez etajele desfăcute…')); panouri.push([[t('Etajele desfăcute'), await desfacut(1800, 1300, S)]]); }
    const titluH = Math.round(W / 26), capH = Math.round(W * 0.075);
    const randuri = panouri.map((r) => { const w = r.length > 1 ? col : W - pad * 2; return { r, w, h: Math.max(...r.map(([, c]) => (c ? c.height * w / c.width : 0))) }; });
    const camere = p.levels.flatMap((L) => L.rooms.map((r) => [L, r])).filter(([, r]) => d.polyArea(r.pts) >= 1.5 && !r.terasa);
    const lin = Math.round(W / 50), listaH = Math.ceil(camere.length / 3) * lin + lin * 2.4;
    const Ht = capH + randuri.reduce((a, x) => a + x.h + titluH + pad, 0) + listaH + pad;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = Math.round(Ht); const g = cv.getContext('2d');
    const F = (k) => Math.round(W * k), arie = camere.reduce((a, [, r]) => a + d.polyArea(r.pts), 0);
    g.fillStyle = '#16181b'; g.fillRect(0, 0, W, cv.height);
    g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    g.fillStyle = '#c9a46a'; g.font = `600 ${F(0.013)}px system-ui, sans-serif`; g.fillText(`PLANORA 3D · ${t('PLAN 3D')}`, pad, F(0.03));
    g.fillStyle = '#fff'; g.font = `700 ${F(0.028)}px system-ui, sans-serif`; g.fillText(p.name, pad, F(0.062));
    const b = d.houseBounds();
    g.textAlign = 'right'; g.fillStyle = '#d8d4cc'; g.font = `500 ${F(0.015)}px system-ui, sans-serif`;
    g.fillText(`${fmt(arie)} m²  ·  ${fmt(b.x2 - b.x1)} × ${fmt(b.y2 - b.y1)} m  ·  ${p.levels.length} ${p.levels.length === 1 ? t('nivel') : t('niveluri')}`, W - pad, F(0.062));
    let y = capH;
    for (const { r, w, h } of randuri) {
      r.forEach(([titlu, c], j) => {
        const x = pad + j * (w + pad);
        g.textAlign = 'left'; g.fillStyle = '#c9a46a'; g.font = `700 ${F(0.014)}px system-ui, sans-serif`; g.fillText(titlu.toUpperCase(), x, y + titluH * 0.65);
        if (c) g.drawImage(c, x, y + titluH, w, c.height * w / c.width);
      });
      y += titluH + h + pad;
    }
    g.fillStyle = '#c9a46a'; g.font = `700 ${F(0.014)}px system-ui, sans-serif`; g.fillText(t('Camere').toUpperCase(), pad, y + lin * 0.8);
    const cw = (W - pad * 2) / 3; g.font = `500 ${F(0.013)}px system-ui, sans-serif`;
    camere.forEach(([L, r], i) => {
      const x = pad + (i % 3) * cw, yy = y + lin * 2 + Math.floor(i / 3) * lin;
      g.textAlign = 'left'; g.fillStyle = '#e9e6e0'; g.fillText(`${i + 1}. ${r.name}${p.levels.length > 1 ? ` (${L.name})` : ''}`, x, yy);
      g.textAlign = 'right'; g.fillStyle = '#9da2a8'; g.fillText(`${fmt(d.polyArea(r.pts))} m²`, x + cw - pad, yy);
    });
    return cv;
  }

  // ---------- video de prezentare ----------
  // obiectele „de arătat” dintr-o cameră, în ordinea în care un om le-ar arăta clientului
  const VEDETE = [/^dulap/, /^oglinda/, /^pat/, /^canapea/, /^bucatarie/, /^insula/, /^cada/, /^dus/, /^lavoar/, /^masa/, /^birou/, /^comoda/, /^fotoliu/, /^raft/];
  function vedeta(L, r) {
    const pts = r.pts, inC = (x, y) => d.inPoly(x, y, pts);
    const items = L.items.filter((it) => inC(it.x, it.y) && it.w * (it.d || 0.5) >= 0.15);
    for (const re of VEDETE) { const f = items.filter((it) => re.test(it.type)).sort((a, b) => b.w * (b.d || 0.5) - a.w * (a.d || 0.5))[0]; if (f) return f; }
    return null;
  }
  let pl = null;
  async function pregateste(o = {}) {
    const W = o.W || 1280, H = o.H || 720, fps = o.fps || 30, p = P();
    const k = salveaza(); d.faraSelectie();
    const planuri = [];
    try {
      for (let i = 0; i < p.levels.length; i++) {
        if (!p.levels[i].walls.length) continue;
        const c = await d.plan3D(i, W >= H ? 1600 : 1300, o.samples ?? 1, false);
        planuri.push({ li: i, c });
      }
    } finally { reface(k); }
    const seg = [{ tip: 'ext', dur: 4.5 }];
    for (const { li, c } of planuri) {
      const L = p.levels[li];
      seg.push({ tip: 'plan', li, c, dur: 2.6 });
      // camerele goale (fără mobilă), holul și garajul nu se arată pe dinăuntru
      const mobilate = (r) => L.items.some((it) => d.inPoly(it.x, it.y, r.pts));
      const camere = L.rooms.filter((r) => d.polyArea(r.pts) >= 3 && mobilate(r) && !/^(hol|hall|coridor|garaj|garage)/i.test(r.name)).sort((a, b) => d.polyArea(b.pts) - d.polyArea(a.pts));
      for (const r of camere) {
        seg.push({ tip: 'zoom', li, c, r, dur: 1.7 });
        seg.push({ tip: 'cam', li, r, dur: 3.2 });
        if (o.detalii !== false) { const it = vedeta(L, r); if (it) seg.push({ tip: 'det', li, r, it, dur: 2.4 }); }
      }
    }
    seg.push({ tip: 'final', dur: 3 });
    let tot = seg.reduce((a, s) => a + s.dur, 0);
    if (o.secunde > 0) { const f = o.secunde / tot; for (const s of seg) s.dur *= f; tot = o.secunde; }
    let t0 = 0; for (const s of seg) { s.t0 = t0; t0 += s.dur; }
    const fr = document.createElement('canvas'); fr.width = W; fr.height = H;
    pl = { W, H, fps, seg, tot, cadre: Math.ceil(tot * fps), fr, k, hb: d.houseBounds(), hTot: inaltime(), pr: renderer.getPixelRatio() };
    d.setRendering(true); cheie = '';
    return { cadre: pl.cadre, secunde: tot, segmente: seg.map((s) => s.tip) };
  }
  function termina() {
    if (!pl) return; const k = pl.k; renderer.setPixelRatio(pl.pr); pl = null; cheie = '';
    d.setRendering(false); reface(k);
  }
  function titluJos(g, W, H, sus, jos) {
    const fs = Math.round(Math.min(W, H) / 18);
    const grad = g.createLinearGradient(0, H * 0.7, 0, H); grad.addColorStop(0, 'rgba(0,0,0,0)'); grad.addColorStop(1, 'rgba(0,0,0,0.6)');
    g.fillStyle = grad; g.fillRect(0, H * 0.7, W, H * 0.3);
    g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillStyle = '#fff'; g.font = `700 ${fs}px system-ui, sans-serif`;
    g.fillText(sus, fs * 0.8, H - fs * (jos ? 1.5 : 0.8));
    if (jos) { g.fillStyle = '#e8dcc4'; g.font = `500 ${Math.round(fs * 0.62)}px system-ui, sans-serif`; g.fillText(jos, fs * 0.8, H - fs * 0.6); }
  }
  // textul mare roșu cu contur alb de pe plan (ca în clipurile cu planuri)
  function eticheteRosie(g, x, y, sus, jos, fs) {
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    for (const [txt, yy, f] of [[sus, y - fs * 0.55, fs], [jos, y + fs * 0.6, fs * 0.85]]) {
      g.font = `800 ${Math.round(f)}px system-ui, sans-serif`; g.lineWidth = f * 0.22; g.strokeStyle = '#fff'; g.strokeText(txt, x, yy);
      g.fillStyle = '#d7263d'; g.fillText(txt, x, yy);
    }
  }
  function camInCamera(r, li, k) {
    const [cx, cy] = centru(r), xs = r.pts.map((q) => q[0]), ys = r.pts.map((q) => q[1]);
    const x1 = Math.min(...xs) + 0.45, x2 = Math.max(...xs) - 0.45, y1 = Math.min(...ys) + 0.45, y2 = Math.max(...ys) - 0.45;
    // colțul cel mai depărtat de obiectul principal: de acolo se vede tot ce e în cameră
    const L = P().levels[li], it = vedeta(L, r) || { x: cx, y: cy };
    const colt = [[x1, y1], [x2, y1], [x1, y2], [x2, y2]].sort((a, b) => Math.hypot(b[0] - it.x, b[1] - it.y) - Math.hypot(a[0] - it.x, a[1] - it.y))[0];
    const el = d.levelElev(li), px = lerp(colt[0], cx, 0.18 * k), py = lerp(colt[1], cy, 0.18 * k);
    const a0 = Math.atan2(cy - colt[1], cx - colt[0]), a = a0 + (k - 0.5) * 0.55;
    camera.fov = 72; camera.position.set(px, el + 1.55, py);
    controls.target.set(px + Math.cos(a) * 3, el + 1.05, py + Math.sin(a) * 3); camera.lookAt(controls.target);
  }
  function camDetaliu(r, li, it, k) {
    const el = d.levelElev(li), xs = r.pts.map((q) => q[0]), ys = r.pts.map((q) => q[1]);
    const h = it.h || 1, R = Math.max(1.5, Math.max(it.w, it.d || 0.5, h) * 1.25);
    // obiectele privesc spre +y la rot 0; camera stă în fața lor și se rotește puțin
    const a = (90 + (it.rot || 0)) * DEG + (k - 0.5) * 0.6;   // rot 0 → +y, 90 → vest (-x), 180 → nord, 270 → est
    let px = it.x + Math.cos(a) * R, py = it.y + Math.sin(a) * R;
    px = Math.max(Math.min(...xs) + 0.3, Math.min(Math.max(...xs) - 0.3, px)); py = Math.max(Math.min(...ys) + 0.3, Math.min(Math.max(...ys) - 0.3, py));
    const ty = el + (it.elev || 0) + h * 0.5;
    camera.fov = 50; camera.position.set(px, Math.max(el + 1.1, ty + 0.35), py);
    controls.target.set(it.x, ty, it.y); camera.lookAt(controls.target);
  }
  // desenează cadrul i (0…cadre-1) și întoarce pânza
  function cadru(i) {
    const { W, H, fps, seg, fr, hb, hTot } = pl, g = fr.getContext('2d'), tt = Math.min(pl.tot - 1e-6, i / fps);
    const s = seg.find((x) => tt >= x.t0 && tt < x.t0 + x.dur) || seg[seg.length - 1], k = Math.max(0, Math.min(1, (tt - s.t0) / s.dur)), p = P();
    const fs = Math.min(W, H) / 16;
    if (s.tip === 'ext' || s.tip === 'final') {
      stare('casa');
      const fin = s.tip === 'final', dir = directie(fin ? -0.45 + k * 0.15 : -1.4 + ss(k) * 1.1);
      incadreaza(hb, 0, hTot + 1.5, dir, (fin ? 14 : lerp(30, 18, ss(k))) * DEG, W >= H ? 34 : 50, W, H, fin ? lerp(0.82, 0.76, k) : 0.8);
      g.drawImage(cadruRapid(W, H), 0, 0);
      const a = p.levels.reduce((x, L) => x + L.rooms.reduce((y, r) => y + (r.terasa ? 0 : d.polyArea(r.pts)), 0), 0);
      titluJos(g, W, H, p.name, fin ? t('Realizat în Planora 3D') : `${fmt(a)} m² · ${p.levels.length} ${p.levels.length === 1 ? t('nivel') : t('niveluri')} · ${fmt(hb.x2 - hb.x1)} × ${fmt(hb.y2 - hb.y1)} m`);
    } else if (s.tip === 'plan' || s.tip === 'zoom') {
      const c = s.c; g.fillStyle = '#f4f2ee'; g.fillRect(0, 0, W, H);
      const full = { x: 0, y: 0, w: c.width, h: c.height };
      let rc = full;
      if (s.tip === 'zoom' && c.pr) {
        const el = c.el + 0.9, xs = s.r.pts.map((q) => q[0]), ys = s.r.pts.map((q) => q[1]);
        const a = c.pr(Math.min(...xs), Math.min(...ys), el), b = c.pr(Math.max(...xs), Math.max(...ys), el);
        let rx = Math.min(a[0], b[0]), ry = Math.min(a[1], b[1]), rw = Math.abs(b[0] - a[0]), rh = Math.abs(b[1] - a[1]);
        const m = 0.45; rx -= rw * m; ry -= rh * m; rw *= 1 + 2 * m; rh *= 1 + 2 * m;
        // păstrează forma cadrului
        if (rw / rh < W / H) { const n = rh * W / H; rx -= (n - rw) / 2; rw = n; } else { const n = rw * H / W; ry -= (n - rh) / 2; rh = n; }
        const e = ss(Math.min(1, k / 0.6));
        rc = { x: lerp(full.x, rx, e), y: lerp(full.y, ry, e), w: lerp(full.w, rw, e), h: lerp(full.h, rh, e) };
      } else { const z = 1 + 0.05 * k; rc = { x: c.width * (1 - 1 / z) / 2, y: c.height * (1 - 1 / z) / 2, w: c.width / z, h: c.height / z }; }
      // „contain”: tot dreptunghiul ales intră în cadru
      const sc = Math.min(W / rc.w, H / rc.h), dw = rc.w * sc, dh = rc.h * sc, ox = (W - dw) / 2, oy = (H - dh) / 2;
      g.drawImage(c, rc.x, rc.y, rc.w, rc.h, ox, oy, dw, dh);
      if (c.pr) {
        const mic = Math.max(9, c.width / 70 * sc), rosu = s.tip === 'zoom' && k > 0.35;
        for (const r of p.levels[s.li].rooms) {
          const A = d.polyArea(r.pts); if (A < 1.5) continue;
          const [x, y] = centru(r), q2 = c.pr(x, y, c.el + 0.9), fx = ox + (q2[0] - rc.x) * sc, fy = oy + (q2[1] - rc.y) * sc;
          if (fx < -50 || fy < -50 || fx > W + 50 || fy > H + 50) continue;
          if (rosu && r === s.r) continue;
          eticheta(g, fx, fy, String(r.name).toUpperCase(), `${fmt(A)} m²`, mic);
        }
        if (rosu) {
          const [x, y] = centru(s.r), q2 = c.pr(x, y, c.el + 0.9);
          g.globalAlpha = Math.min(1, (k - 0.35) / 0.2);
          eticheteRosie(g, ox + (q2[0] - rc.x) * sc, oy + (q2[1] - rc.y) * sc, String(s.r.name), `${fmt(d.polyArea(s.r.pts))} m²`, fs * 1.05);
          g.globalAlpha = 1;
        }
      }
      if (s.tip === 'plan') { const L = p.levels[s.li], b = marginiNivel(s.li); titluJos(g, W, H, `${t('Plan')} · ${L.name}`, b ? `${fmt(b.x2 - b.x1)} × ${fmt(b.y2 - b.y1)} m` : ''); }
    } else if (s.tip === 'cam' || s.tip === 'det') {
      stare('interior', s.li);
      if (s.tip === 'cam') camInCamera(s.r, s.li, k); else camDetaliu(s.r, s.li, s.it, k);
      g.drawImage(cadruRapid(W, H), 0, 0);
      if (s.tip === 'cam') titluJos(g, W, H, String(s.r.name), `${fmt(d.polyArea(s.r.pts))} m²`);
      else { const def = d.itemInfo(s.it.type); titluJos(g, W, H, def ? t(def.name) : s.it.type, `${fmt(s.it.w)} × ${fmt(s.it.d || 0.5)} × ${fmt(s.it.h || 1)} m`); }
    }
    // trecere moale între segmente
    const pana = s.t0 + s.dur - tt;
    if (pana < 0.25 && s !== seg[seg.length - 1]) { g.fillStyle = `rgba(0,0,0,${(1 - pana / 0.25) * 0.35})`; g.fillRect(0, 0, W, H); }
    return fr;
  }
  const cadruDataURL = (i, q = 0.9) => cadru(i).toDataURL('image/jpeg', q);
  // înregistrare în browser: cadrele se desenează după ceas, ca la turul video
  let opreste = false;
  async function inregistreaza(o, progres) {
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) throw new Error(t('Browserul nu poate înregistra video.'));
    const info = await pregateste(o), { fr, fps } = pl;
    const mime = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find((m) => MediaRecorder.isTypeSupported(m)) || '';
    let stream, rec; const bucati = [];
    try { stream = fr.captureStream(fps); rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 10e6 } : {}); }
    catch (e) { if (stream) stream.getTracks().forEach((x) => x.stop()); termina(); throw e; }
    rec.ondataavailable = (e) => { if (e.data.size) bucati.push(e.data); };
    const gata = new Promise((r) => { rec.onstop = r; });
    opreste = false; rec.start(250);
    const t0 = performance.now();
    try {
      await new Promise((res) => {
        const f = () => {
          const i = Math.floor((performance.now() - t0) / 1000 * fps);
          if (i >= info.cadre || opreste) { res(); return; }
          cadru(i); progres && progres(i / info.cadre);
          requestAnimationFrame(f);
        };
        f();
      });
    } finally { rec.stop(); await gata; stream.getTracks().forEach((x) => x.stop()); termina(); }
    const type = (mime || 'video/webm').split(';')[0];
    return { blob: new Blob(bucati, { type }), ext: type === 'video/mp4' ? 'mp4' : 'webm' };
  }

  // ---------- forma „Casă după dimensiuni” ----------
  const $ = (s) => document.querySelector(s);
  function cerereDinForma() {
    const txt = ($('#arhText') || {}).value || '', o = citesteCererea(txt), v = (id) => parseFloat(String(($(id) || {}).value || '').replace(',', '.'));
    const camp = { suprafata: v('#arhArie'), lungime: v('#arhL'), latime: v('#arhl'), dormitoare: v('#arhDorm'), bai: v('#arhBai'), niveluri: v('#arhNiv') };
    for (const [kk, x] of Object.entries(camp)) if (isFinite(x) && x > 0 && o[kk] === undefined) o[kk] = x;
    if (o.lungime && !o.latime) delete o.lungime;
    if (($('#arhGaraj') || {}).checked) o.garaj = true;
    if (($('#arhBirou') || {}).checked) o.birou = true;
    const ac = ($('#arhRoof') || {}).value; if (ac && !o.acoperis) o.acoperis = ac;
    return o;
  }
  function genereaza(cerere, opt = {}) {
    const plan = planCasa(typeof cerere === 'string' ? citesteCererea(cerere) : cerere || {});
    const pb = verificaPlan(plan);
    if (pb.length) throw new Error(t('Planul nu iese bine din aceste cifre') + ': ' + pb.slice(0, 2).join('; '));
    d.buildArhitect(plan, opt);
    return { nume: plan.nume, W: plan.W, D: plan.D, arie: plan.arie, niveluri: plan.niveluri, camere: plan.niveluri_plan.map((L) => L.camere.map((c) => c.nume)), avertizari: plan.avertizari };
  }
  function legaForma() {
    const st = (m) => { const e = $('#arhStatus'); if (e) e.textContent = m; };
    const go = async (cuPlansa) => {
      try {
        const r = genereaza(cerereDinForma());
        st(`${t('Gata')}: ${r.nume}. ${r.avertizari.map((a) => t(a)).join(' ')}`);
        $('#mTpl').classList.remove('open');
        if (cuPlansa) {
          d.toast(t('Fac planșa 3D… (durează puțin)'), 4000);
          const cv = await planse3D((m) => d.toast(m, 3000), { samples: 4 });
          const a = document.createElement('a'); a.href = cv.toDataURL('image/jpeg', 0.92); a.download = d.fileName('plan-3d', 'jpg'); a.click();
          d.galleryAdd(cv, 'foto'); d.toast(t('Planșa 3D e gata și s-a descărcat.'), 5000);
        }
      } catch (e) { console.error(e); st(t('Nu a reușit') + ': ' + e.message); }
    };
    $('#arhGo') && $('#arhGo').addEventListener('click', () => go(false));
    $('#arhGoPl') && $('#arhGoPl').addEventListener('click', () => go(true));
    $('#shBoard3D') && $('#shBoard3D').addEventListener('click', async () => {
      const b = $('#shBoard3D'); b.disabled = true;
      try {
        const cv = await planse3D((m) => { $('#shStatus').textContent = m; }, { samples: 6 });
        const a = document.createElement('a'); a.href = cv.toDataURL('image/jpeg', 0.92); a.download = d.fileName('plan-3d', 'jpg'); a.click();
        d.galleryAdd(cv, 'foto'); $('#shStatus').textContent = t('Planșa 3D e gata și s-a descărcat.');
      } catch (e) { console.error(e); $('#shStatus').textContent = t('Nu a reușit') + ': ' + e.message; }
      b.disabled = false;
    });
  }
  legaForma();

  return {
    genereaza, planCasa, planse3D, izometric, dinAer, desfacut,
    prezentare: { pregateste, cadru: cadruDataURL, termina, inregistreaza, opreste: () => { opreste = true; }, get info() { return pl && { cadre: pl.cadre, secunde: pl.tot, segmente: pl.seg.map((s) => s.tip) }; } },
  };
}
