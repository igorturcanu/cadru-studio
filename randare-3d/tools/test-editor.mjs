// Teste automate pentru editorul Planora 3D.
// Deschide editorul în Chromium (fără ecran) pe mai multe modele de case și verifică:
//  - pagina se încarcă fără erori JavaScript;
//  - modelul are pereți, camere și obiecte;
//  - instalațiile se calculează (cabluri, prize, lumini, tablou);
//  - verificarea ușilor merge, iar după „repară” nu mai rămân uși blocate de mobilă care se poate muta;
//  - 2D și 3D se desenează (captură de ecran în test-out/).
// Pornire:  node randare-3d/tools/test-editor.mjs        (din rădăcina repo-ului)
// Nevoie:   npm i playwright && npx playwright install chromium
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, '..', 'test-out');
const TEMPLATES = (process.env.SABLOANE || 'casa,apartament,vila,bloc,duplex,casa_moderna,casa_etaj').split(',');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.hdr': 'application/octet-stream' };

const server = createServer(async (req, res) => {
  const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '');
  try { const b = await readFile(join(ROOT, p || 'index.html')); res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }); res.end(b); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, r));
const base = `http://localhost:${server.address().port}`;
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
let failed = 0;
const fail = (tpl, msg) => { failed++; console.log(`  ✗ ${tpl}: ${msg}`); };

for (const tpl of TEMPLATES) {
  const page = await browser.newPage({ viewport: { width: 1400, height: 850 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  try {
    await page.goto(`${base}/editor.html?lang=ro&sablon=${tpl}`, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForFunction(() => window.planora && window.planora.project, null, { timeout: 30000 });
    await page.waitForTimeout(1500);
    const r = await page.evaluate(() => {
      const pl = window.planora, P = pl.project;
      const walls = P.levels.reduce((s, L) => s + L.walls.length, 0), rooms = P.levels.reduce((s, L) => s + L.rooms.length, 0), items = P.levels.reduce((s, L) => s + L.items.length, 0);
      const inst = pl.instalatii(), n = inst.total.n, m = inst.total.m;
      const before = pl.verificaUsi().filter((z) => z.hits.length).length;
      pl.reparaUsi();
      const left = pl.verificaUsi().flatMap((z) => z.hits.map((h) => h.it.type)).filter((t) => !/^(lift|coloana_decor|semineu|scara|piscina|fantana)/.test(t));
      const voce = pl.aplica([{ a: 'acoperis', tip: 'patru_ape' }, { a: 'gard', tip: 'gard_lamele', unde: ['vecini'] }, { a: 'pardoseala', tip: 'linoleum' }]).length;
      pl.setInst({ on: true, doors: true });
      return { levels: P.levels.length, walls, rooms, items, prize: n.priza || 0, lumini: n.lumina || 0, tablou: n.tablou || 0, cabluLumina: Math.round(m.lumina || 0), cabluPrize: Math.round(m.priza || 0), robinete: (n.baterie || 0) + (n.baterie_perete || 0) + (n.racord_wc || 0) + (n.racord_masina || 0), apartamente: inst.total.apartamente || 0, plite: n.plita || 0, gaz: Math.round(m.gaz || 0), calorifere: n.calorifer || 0, pardoseala: Math.round(m.pardoseala || 0), panouri: n.panou_solar || 0, kwp: inst.total.solar ? inst.total.solar.kwp : 0, voce, usiBlocate: before, ramase: left };
    });
    await page.waitForTimeout(1200);
    // pe mașinile GitHub (randare software) blocul cu 4 niveluri și instalațiile depășește 30 s la o captură
    await page.screenshot({ path: join(OUT, `${tpl}.png`), timeout: 120000 });
    if (errors.length) fail(tpl, `erori JavaScript: ${errors.slice(0, 3).join(' | ')}`);
    if (!r.walls || !r.rooms) fail(tpl, 'modelul nu are pereți sau camere');
    if (!r.tablou) fail(tpl, 'lipsește tabloul electric');
    if (!r.prize || !r.lumini) fail(tpl, 'nu s-au pus prize sau lumini');
    if (!r.cabluLumina || !r.cabluPrize) fail(tpl, 'lungimea cablurilor e 0');
    if (tpl === 'bloc' && r.apartamente < 8) fail(tpl, `blocul ar trebui să aibă 8 apartamente, are ${r.apartamente}`);
    if (!r.calorifere && !r.pardoseala) fail(tpl, 'lipsește încălzirea');
    if (!r.panouri) fail(tpl, 'nu s-au pus panouri solare');
    if (r.voce < 3) fail(tpl, `comenzile pe voce au mers doar ${r.voce} din 3`);
    if (r.ramase.length) fail(tpl, `uși încă blocate de: ${r.ramase.join(', ')}`);
    console.log(`${errors.length || !r.tablou || r.ramase.length ? '✗' : '✓'} ${tpl}: ${r.levels} niv., ${r.rooms} camere, ${r.items} obiecte · ${r.prize} prize, ${r.lumini} lumini, ${r.robinete} puncte apă, ${r.plite} plite, gaz ${r.gaz} m${r.apartamente ? `, ${r.apartamente} apartamente` : ''} · ${r.calorifere} calorifere, pardoseală ${r.pardoseala} m, ${r.panouri} panouri (${r.kwp} kWp) · cablu lumină ${r.cabluLumina} m, prize ${r.cabluPrize} m · uși blocate ${r.usiBlocate} → reparate`);
  } catch (e) { fail(tpl, e.message.split('\n')[0]); }
  await page.close();
}
// toate modelele noi (familiile Altex): fiecare familie are cel puțin 5 modele și fiecare se construiește fără erori
{
  const page = await browser.newPage(); const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${base}/editor.html?lang=ro&sablon=casa`, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForFunction(() => window.planora && window.planora.project, null, { timeout: 30000 });
  const r = await page.evaluate(async () => {
    const c = await import('./js/catalog.js'), f9 = await import('./js/furniture9.js'), mg = await import('./js/magazine.js');
    const bad = [], fam = {};
    for (const e of f9.CAT9) { fam[e.fam9] = (fam[e.fam9] || 0) + 1; try { let m = 0; c.buildItem({ type: e.type, w: e.w, d: e.d, h: e.h, color: e.color }, true).traverse((o) => { if (o.isMesh) m++; }); if (!m) bad.push(e.type); } catch (err) { bad.push(`${e.type}: ${err.message}`); } }
    const mici = Object.entries(fam).filter(([, n]) => n < 5).map(([k]) => k);
    const fara = mg.PRODUCTS.filter((p) => p.aplica && p.aplica.item && !c.BY_TYPE[p.aplica.item]).map((p) => p.aplica.item);
    const voce = window.planora.aplica([{ a: 'adauga', tip: 'gratar_kamado' }, { a: 'adauga', tip: 'cuier_pom', camera: 'hol' }]).length;
    return { n: f9.CAT9.length, fams: Object.keys(fam).length, bad, mici, fara, voce };
  });
  if (errors.length) fail('modele noi', `erori JavaScript: ${errors.slice(0, 3).join(' | ')}`);
  if (r.bad.length) fail('modele noi', `nu se construiesc: ${r.bad.slice(0, 5).join(', ')}`);
  if (r.mici.length) fail('modele noi', `familii cu mai puțin de 5 modele: ${r.mici.join(', ')}`);
  if (r.fara.length) fail('magazin', `produse fără model 3D: ${r.fara.slice(0, 5).join(', ')}`);
  if (r.voce < 2) fail('modele noi', 'nu s-au putut adăuga pe voce');
  console.log(`${r.bad.length || r.mici.length || r.fara.length ? '✗' : '✓'} modele noi: ${r.n} modele în ${r.fams} familii (fiecare cu ≥5), toate se construiesc`);
  await page.close();
}
// ideile din Short: sectorul ușii, „Încape?” și întrebările de la „Plan din poză”
{
  const page = await browser.newPage({ viewport: { width: 1400, height: 850 } }); const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${base}/editor.html?lang=ro&sablon=apartament`, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForFunction(() => window.planora && window.planora.project, null, { timeout: 30000 });
  const r = await page.evaluate(() => {
    const pl = window.planora, L = pl.project.levels[pl.project.cur];
    const z = pl.sectoareUsi().find((s) => s.o.type === 'door' && !s.hits.length); if (!z) return { err: 'nicio ușă cu sector liber' };
    const cx = z.poly.reduce((a, p) => a + p[0], 0) / z.poly.length, cy = z.poly.reduce((a, p) => a + p[1], 0) / z.poly.length;
    const it = { id: 'test_canapea', type: 'canapea', x: cx, y: cy, w: 0.5, d: 0.5, h: 0.85, rot: 0, color: '#7d8b99' };
    L.items.push(it);
    const lovita = pl.sectoareUsi().some((s) => s.hits.includes(it)), f = pl.incape(it.id);
    it.w = 3.2; it.d = 1.2; it.h = 1.1; const mare = pl.incape(it.id);
    L.items.pop();
    return { lovita, swing: f.swing, ramane: pl.sectoareUsi().some((s) => s.hits.includes(it)), treceMare: mare.passes };
  });
  await page.evaluate(() => { document.querySelector('#btnPlanFoto').click(); });
  await page.fill('#pfJson', JSON.stringify({ name: 'Test', rooms: [{ name: 'Living', type: 'living', x: 0, y: 0, w: 4, d: 3.5 }], doors: [{ x: 2, y: 3.5, w: 0.9 }], windows: [], questions: ['Cât e lățimea camerei?'] }));
  await page.click('#pfBuild');
  const ask = await page.evaluate(() => !document.querySelector('#pfAsk').hidden && document.querySelectorAll('#pfAskList input').length);
  await page.click('#pfAskBuild');
  const built = await page.evaluate(() => window.planora.project.levels[0].rooms.length);
  if (errors.length) fail('Short', `erori JavaScript: ${errors.slice(0, 3).join(' | ')}`);
  if (r.err) fail('Short', r.err);
  else {
    if (!r.lovita || !r.swing) fail('Short', 'canapeaua din sectorul ușii nu e semnalată');
    if (r.ramane) fail('Short', 'sectorul rămâne roșu după ce piesa a plecat');
    if (r.treceMare !== false && r.treceMare !== null) fail('Short', 'o canapea de 110 cm culcată n-ar trebui să treacă prin ușă');
  }
  if (ask !== 1) fail('Short', '„Plan din poză” nu arată întrebarea despre dimensiunea care lipsește');
  if (built !== 1) fail('Short', '„Construiește oricum” nu a construit planul');
  console.log(`${errors.length || r.err || !r.lovita || ask !== 1 ? '✗' : '✓'} Short: sectorul ușii se face roșu, „Încape?” verifică ușa camerei, „Plan din poză” întreabă ce lipsește`);
  await page.close();
}
// izolația exterioară: coeficientul U, grosimea aplicată pe plan și costul ei
{
  const page = await browser.newPage({ viewport: { width: 1400, height: 850 } }); const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${base}/editor.html?lang=ro&sablon=casa`, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForFunction(() => window.planora && window.planora.project, null, { timeout: 30000 });
  const uOf = () => page.evaluate(() => parseFloat(document.querySelector('[data-u]').dataset.u));
  await page.evaluate(() => { window.planora.select(null, null); window.planora.setEnv({ structure: 'caramida', insul: 'fara' }); });
  const uFara = await uOf();
  await page.selectOption('select[data-env="insul"]', 'eps_grafit');
  await page.selectOption('select[data-env="insulT"]', '0.15');
  const uGrafit = await uOf();
  const tot = await page.evaluate(() => parseFloat(document.querySelector('[data-tot]').dataset.tot));
  await page.evaluate(() => document.querySelector('[data-act="applyT"]').click());
  const r = await page.evaluate(() => {
    const P = window.planora.project, t = P.levels[0].walls.map((w) => w.t);
    const lines = window.planora.costData().lines, izo = lines.find((l) => l.key === 'izo_eps_grafit'), vechi = lines.some((l) => l.key === 'izo_fatada');
    return { maxT: Math.max(...t), izo: izo ? izo.qty : 0, vechi, sistem: lines.some((l) => l.key === 'sistem_fatada') };
  });
  await page.screenshot({ path: join(OUT, 'izolatie-u.png') });
  // secțiunea de perete: plăcuțe de clincher adăugate, apoi un strat de vată ușoară scos
  const nStr = await page.evaluate(() => document.querySelectorAll('.layrow').length);
  await page.selectOption('select[data-layadd]', 'clincher');
  await page.selectOption('select[data-layadd]', 'vata_usoara');
  const lay = await page.evaluate(() => ({ n: document.querySelectorAll('.layrow').length, svg: document.querySelectorAll('.laysec .laysvg [data-li]').length, m: window.planora.project.env.layers.map((x) => x.m) }));
  const uCuVata = await uOf();
  await page.click(`[data-laydel="${lay.m.indexOf('vata_usoara')}"]`);
  const c2 = await page.evaluate(() => { const L = window.planora.costData().lines; return { clincher: L.some((l) => l.key === 'placute_clincher'), vata: L.some((l) => l.key === 'izo_vata_usoara') }; });
  await page.evaluate(() => document.querySelector('[data-act="layReset"]').click());
  const reset = await page.evaluate(() => !window.planora.project.env.layers && document.querySelectorAll('.layrow').length);
  const layBad = lay.n !== nStr + 1 || lay.svg !== lay.n || lay.m[lay.m.length - 1] !== 'clincher' || !(uCuVata < uGrafit) || !c2.clincher || c2.vata || reset !== nStr;
  if (layBad) fail('secțiune de perete', JSON.stringify({ nStr, lay, uCuVata, uGrafit, c2, reset }));
  console.log(`${layBad ? '✗' : '✓'} secțiune de perete: ${nStr} straturi, + clincher în locul tencuielii, + vată (U ${uGrafit.toFixed(2)} → ${uCuVata.toFixed(2)}), ștergere, costuri, revenire la straturile propuse`);
  const bad = errors.length || !(uFara > 1.5 && uGrafit < 0.25) || Math.abs(r.maxT - tot) > 0.001 || !r.izo || r.vechi || !r.sistem;
  if (errors.length) fail('izolație', `erori JavaScript: ${errors.slice(0, 3).join(' | ')}`);
  if (!(uFara > 1.5 && uGrafit < 0.25)) fail('izolație', `U greșit: fără izolație ${uFara}, cu 15 cm grafitat ${uGrafit}`);
  if (Math.abs(r.maxT - tot) > 0.001) fail('izolație', `peretele exterior ar trebui să aibă ${tot} m, are ${r.maxT}`);
  if (!r.izo || !r.sistem || r.vechi) fail('izolație', 'costul izolației nu urmează alegerea');
  console.log(`${bad ? '✗' : '✓'} izolație: U ${uFara.toFixed(2)} → ${uGrafit.toFixed(2)} W/m²K, perete ${Math.round(r.maxT * 100)} cm, ${r.izo.toFixed(2)} m³ polistiren grafitat în costuri`);
  await page.close();
}
// casa modulară: peretele de ~35 cm din clip și planșeul din casete
{
  const page = await browser.newPage({ viewport: { width: 1400, height: 850 } }); const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${base}/editor.html?lang=ro&sablon=casa_etaj`, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForFunction(() => window.planora && window.planora.project, null, { timeout: 30000 });
  await page.evaluate(() => window.planora.select(null, null));
  await page.selectOption('select[data-env="structure"]', 'modular');
  const r = await page.evaluate(() => {
    const e = window.planora.project.env, L = window.planora.costData().lines;
    return { u: parseFloat(document.querySelector('[data-u]').dataset.u), tot: parseFloat(document.querySelector('[data-tot]').dataset.tot), slabT: parseFloat(document.querySelector('[data-slabt]').dataset.slabt), insul: e.insul, slab: e.slab, keys: L.map((l) => l.key), dup: L.length !== new Set(L.map((l) => l.key)).size };
  });
  await page.selectOption('select[data-env="slab"]', 'beton');
  const beton = await page.evaluate(() => window.planora.costData().lines.some((l) => l.key === 'planseu'));
  const bad = errors.length || !(r.u < 0.15) || Math.abs(r.tot - 0.347) > 0.005 || r.insul !== 'fibra_lemn' || r.slab !== 'modular' || !r.keys.includes('modular') || !r.keys.includes('planseu_modular') || !r.keys.includes('izo_fibra_lemn') || r.dup || !beton || !(r.slabT > 0.25);
  if (bad) fail('casă modulară', JSON.stringify({ errors: errors.slice(0, 2), ...r, beton }));
  console.log(`${bad ? '✗' : '✓'} casă modulară: perete ${(r.tot * 100).toFixed(1)} cm, U ${r.u.toFixed(2)}, planșeu din casete ${(r.slabT * 100).toFixed(1)} cm, panouri și casete în costuri`);
  await page.close();
}
// panoul „Casa mea inteligentă”: casa se rotește în glob, camerele din plan, scenele schimbă ora și luminile
{
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } }); const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('https://api.open-meteo.com/**', (r) => r.abort());
  await page.goto(`${base}/editor.html?lang=ro&sablon=casa_etaj`, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForFunction(() => window.planora && window.planora.project, null, { timeout: 30000 });
  // clic din pagină: randarea globului ține pagina ocupată pe mașinile GitHub (randare software)
  const tap = (sel) => page.evaluate((q) => document.querySelector(q).click(), sel);
  // 12 cadre în loc de 36: pe mașinile GitHub (randare software) 3 rotiri complete depășeau 3 minute; logica e aceeași
  await page.evaluate(() => { window.planora.casaSmart.frameCount = 12; });
  await tap('#casaBtn');
  await page.waitForFunction(() => window.planora.casaSmart.frames > 0, null, { timeout: 90000 });
  await page.waitForFunction(() => /nu s-a putut/.test(document.querySelector('#csWeather').textContent), null, { timeout: 15000 });
  const a = await page.evaluate(() => ({ rooms: document.querySelectorAll('#casaBody .cs-room').length, inPlan: window.planora.project.levels.reduce((s, L) => s + L.rooms.length, 0), bars: document.querySelectorAll('#casaBody .cs-bars i').length, time: document.querySelector('#csTime').textContent, n: window.planora.casaSmart.frames }));
  const c0 = await page.evaluate(() => window.planora.casaSmart.captures);
  await tap('[data-scene="noapte"]'); await tap('[data-scene="film"]'); await tap('[data-scene="noapte"]');
  await page.waitForFunction((c) => window.planora.casaSmart.captures >= c + 2 && !window.planora.casaSmart.busy, c0, { timeout: 180000 });
  const night = await page.evaluate(() => ({ h: window.planora.project.env.hour, l: window.planora.project.env.lights }));
  await tap('[data-scene="plec"]');
  const away = await page.evaluate(() => ({ armed: window.planora.casaSmart.state.armed, lit: document.querySelectorAll('#casaBody .cs-room.lit').length, l: window.planora.project.env.lights }));
  await page.screenshot({ path: join(OUT, 'casa-inteligenta.png'), timeout: 120000 });
  const bad = errors.length || !a.rooms || a.n !== 12 || a.rooms > a.inPlan || a.bars !== 24 || !/\d\d:\d\d/.test(a.time) || night.h !== 22 || night.l !== 'on' || !away.armed || away.lit || away.l !== 'off';
  if (bad) fail('casa inteligentă', JSON.stringify({ errors: errors.slice(0, 2), a, night, away }));
  console.log(`${bad ? '✗' : '✓'} casa inteligentă: ${a.rooms} camere, casa în glob, vremea lipsă afișată clar, Noapte (ora 22, lumini aprinse), Plec (alarmă, lumini stinse)`);
  await page.close();
}
// butoanele aranjate: pe telefon barele stau închise și se deschid la cerere; ⛶ lasă doar proiectul pe ecran
{
  const page = await browser.newPage({ viewport: { width: 412, height: 880 } }); const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${base}/editor.html?lang=ru&sablon=casa`, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForFunction(() => window.planora && window.planora.project, null, { timeout: 30000 });
  const vis = (q) => page.evaluate((s) => { const e = document.querySelector(s); return !!e && e.offsetParent !== null; }, q);
  const closed = !(await vis('#instBtn')) && !(await vis('[data-cam="top"]'));
  await page.click('#toolsTrayBtn'); const toolsOpen = await vis('#instBtn');
  await page.click('#camTrayBtn'); const camOpen = await vis('[data-cam="top"]'), toolsAuto = !(await vis('#instBtn'));
  await page.click('[data-cam="top"]'); const camLbl = await page.textContent('#camTrayLbl'), camShut = !(await vis('[data-cam="top"]'));
  await page.click('#focusBtn'); const focus = await page.evaluate(() => ({ top: document.querySelector('header.top').offsetHeight, tabs: document.querySelector('.mobile-tabs').offsetParent === null, h: document.querySelector('#stage').offsetHeight }));
  await page.screenshot({ path: join(OUT, 'butoane-telefon.png') });
  await page.click('#focusBtn'); const back = await page.evaluate(() => document.querySelector('header.top').offsetHeight);
  const ru = await page.textContent('#voiceBtn');
  const bad = errors.length || !closed || !toolsOpen || !camOpen || !toolsAuto || !camShut || !/Сверху/.test(camLbl) || focus.top > 2 || !focus.tabs || focus.h < 820 || back < 40 || !/Голос/.test(ru);
  if (bad) fail('butoane aranjate', JSON.stringify({ errors: errors.slice(0, 2), closed, toolsOpen, camOpen, toolsAuto, camShut, camLbl, focus, back, ru }));
  console.log(`${bad ? '✗' : '✓'} butoane aranjate: pe telefon barele Instrumente și Cameră se deschid la cerere și se închid după alegere, ⛶ lasă proiectul pe ${focus.h} px, butoanele traduse`);
  await page.close();
}
// telefon îngust (360 px): butoanele de jos nu se suprapun; pe calculator modul persoană nu e acoperit de bara de cameră
{
  const page = await browser.newPage({ viewport: { width: 360, height: 740 } }); const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${base}/editor.html?lang=ro&sablon=casa`, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForFunction(() => window.planora && window.planora.project, null, { timeout: 30000 });
  const over = (a, b) => page.evaluate(([x, y]) => { const r = document.querySelector(x).getBoundingClientRect(), q = document.querySelector(y).getBoundingClientRect(); return !(r.right <= q.left || q.right <= r.left || r.bottom <= q.top || q.bottom <= r.top); }, [a, b]);
  const r360 = { views: await over('#viewBtns', '#toolsTrayBtn'), rows: await page.evaluate(() => document.querySelector('#viewBtns').offsetHeight) };
  await page.setViewportSize({ width: 1400, height: 850 }); await page.waitForTimeout(400);
  await page.evaluate(() => window.planora.setCam('exterior')); await page.waitForTimeout(400);
  const walkOpen = await page.evaluate(() => !document.querySelector('#walkHint').hidden);
  const camOpen = await page.evaluate(() => document.querySelector('#camTray').classList.contains('open'));
  const covered = walkOpen && camOpen ? await over('#camBtns', '#walkDoor') : false;
  const bad = errors.length || r360.views || r360.rows > 44 || covered;
  if (bad) fail('butoane 360 px', JSON.stringify({ errors: errors.slice(0, 2), r360, walkOpen, camOpen, covered }));
  console.log(`${bad ? '✗' : '✓'} butoane la 360 px: rândul 2D/3D/⛶ pe un rând, fără suprapuneri; pe calculator modul persoană stă sub bara de cameră`);
  await page.close();
}
// grilă de ecrane: cu bara de cameră deschisă, fiecare cameră și butonul „Intră în casă” se pot apăsa (nimic acoperit sau tăiat)
{
  const page = await browser.newPage({ viewport: { width: 360, height: 640 } }); const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${base}/editor.html?lang=ro&sablon=casa`, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForFunction(() => window.planora && window.planora.project, null, { timeout: 30000 });
  await page.evaluate(() => window.planora.setCam('exterior'));
  const bad = [];
  for (const [w, h] of [[360, 640], [740, 360], [412, 880], [1024, 600], [1400, 850]]) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(350);
    await page.evaluate(() => { for (const id of ['#camTray', '#toolsTray']) { const t = document.querySelector(id); if (!t.classList.contains('open')) t.querySelector('.tray-btn').click(); } if (!document.querySelector('#camTray').classList.contains('open')) document.querySelector('#camTrayBtn').click(); });
    await page.waitForTimeout(250);
    const r = await page.evaluate(() => {
      const hit = (el) => { if (!el || el.offsetParent === null) return 'ascuns'; el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const q = el.getBoundingClientRect(); const x = q.left + q.width / 2, y = q.top + q.height / 2; const v = document.querySelector('#v3d').getBoundingClientRect(); if (x < v.left || x > v.right || y < v.top || y > v.bottom) return 'în afară'; const top = document.elementFromPoint(x, y); return top && (top === el || el.contains(top)) ? '' : 'acoperit de ' + (top && (top.id || top.className)); };
      const out = {}; document.querySelectorAll('#camBtns [data-cam]').forEach((b) => { const m = hit(b); if (m) out[b.dataset.cam] = m; });
      // pe ecran strâmt bara se închide după alegere; „Intră în casă” trebuie să se poată apăsa după aceea
      if (!document.querySelector('#v3d').classList.contains('picking') && !document.querySelector('#walkHint').hidden) { const m = hit(document.querySelector('#walkDoor')); if (m) out.walkDoor = m; }
      return out;
    });
    if (await page.evaluate(() => document.querySelector('#v3d').classList.contains('picking'))) Object.assign(r, await page.evaluate(() => {
      document.querySelector('#camBtns [data-cam="exterior"]').click();
      const el = document.querySelector('#walkDoor'); if (document.querySelector('#walkHint').hidden) return {};
      const q = el.getBoundingClientRect(), v = document.querySelector('#v3d').getBoundingClientRect(); const x = q.left + q.width / 2, y = q.top + q.height / 2;
      if (y > v.bottom || x > v.right) return { walkDoor: 'în afară' };
      const top = document.elementFromPoint(x, y); return top === el || el.contains(top) ? {} : { walkDoor: 'acoperit de ' + (top && (top.id || top.className)) };
    }));
    // bara Instrumente: fiecare buton se poate apăsa (pe ecran scund trece singură pe 3D)
    Object.assign(r, await page.evaluate(async () => {
      const tr = document.querySelector('#toolsTray'); if (!tr.classList.contains('open')) document.querySelector('#toolsTrayBtn').click();
      await new Promise((ok) => setTimeout(ok, 300));
      const out = {}; document.querySelectorAll('#toolsTrayBody button').forEach((b) => { if (b.offsetParent === null) return; b.scrollIntoView({ block: 'nearest' }); const q = b.getBoundingClientRect(); const top = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); if (q.height < 20 || !(top === b || b.contains(top))) out['unealta ' + b.id] = 'acoperit de ' + (top && (top.id || top.className)) + ' h' + Math.round(q.height); });
      if (tr.classList.contains('open')) document.querySelector('#toolsTrayBtn').click();
      const v2 = document.querySelector('#viewBtns [data-view="split"]'); if (!v2.classList.contains('on')) v2.click();
      return out;
    }));
    if (Object.keys(r).length) bad.push(`${w}x${h}: ${JSON.stringify(r)}`);
  }
  if (bad.length || errors.length) fail('grilă ecrane', JSON.stringify({ bad, errors: errors.slice(0, 2) }));
  console.log(`${bad.length || errors.length ? '✗' : '✓'} grilă de ecrane (360x640, 740x360, 412x880, 1024x600, 1400x850): camerele, instrumentele și „Intră în casă” se pot apăsa`);
  await page.close();
}
// vremea: orașul după fusul orar al telefonului, apoi 📍 locația exactă (2 zecimale), apoi ↺ înapoi la fusul orar
{
  const ctx = await browser.newContext({ viewport: { width: 412, height: 880 }, timezoneId: 'Europe/Amsterdam', geolocation: { latitude: 51.9244, longitude: 4.4777 }, permissions: ['geolocation'] });
  const page = await ctx.newPage(); const errors = [], asked = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('https://api.open-meteo.com/**', (r) => { asked.push((r.request().url().match(/latitude=([^&]+)&longitude=([^&]+)/) || []).slice(1).join(',')); r.fulfill({ contentType: 'application/json', body: JSON.stringify({ current: { temperature_2m: 6.2, weather_code: 61 }, daily: { temperature_2m_max: [8], temperature_2m_min: [3] } }) }); });
  await page.goto(`${base}/editor.html?lang=ro&sablon=casa`, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForFunction(() => window.planora && window.planora.project, null, { timeout: 30000 });
  await page.evaluate(() => window.planora.casaSmart.open());
  await page.waitForFunction(() => /Amsterdam/.test(document.querySelector('#csWeather').textContent), null, { timeout: 60000 });
  await page.evaluate(() => document.querySelector('#csGps').click());
  await page.waitForFunction(() => /Locația ta/.test(document.querySelector('#csWeather').textContent), null, { timeout: 60000 });
  const saved = await page.evaluate(() => localStorage.getItem('planora-casa-loc'));
  await page.evaluate(() => document.querySelector('#csTz').click());
  await page.waitForFunction(() => /Amsterdam/.test(document.querySelector('#csWeather').textContent), null, { timeout: 60000 });
  const bad = errors.length || asked[0] !== '52.37,4.9' || !asked.includes('51.92,4.48') || saved !== '{"lat":51.92,"lon":4.48}';
  if (bad) fail('vremea după locație', JSON.stringify({ errors: errors.slice(0, 2), asked, saved }));
  console.log(`${bad ? '✗' : '✓'} vremea după locație: Amsterdam după fusul orar, 📍 locația telefonului rotunjită (${saved}), ↺ înapoi`);
  await ctx.close();
}
// robotul Arhitect: casa din dimensiuni (forma din Modele de case), planșa 3D și cadre din video de prezentare
{
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } }); const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${base}/editor.html?lang=ro`, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForFunction(() => window.planora && window.planora.arhitect, null, { timeout: 30000 });
  // completează forma ca un om și apasă „Construiește casa”
  await page.evaluate(() => {
    document.querySelector('#mTpl').classList.add('open');
    const v = (id, x) => { const e = document.querySelector(id); e.value = x; e.dispatchEvent(new Event('input')); };
    v('#arhArie', '150'); v('#arhDorm', '3'); v('#arhBai', '2'); v('#arhNiv', '2'); document.querySelector('#arhGaraj').checked = true;
    document.querySelector('#arhGo').click();
  });
  await page.waitForTimeout(800);
  const a = await page.evaluate(() => {
    const P = window.planora.project, L0 = P.levels[0], L1 = P.levels[1] || { rooms: [], items: [], openings: [] };
    const n = (L, re) => L.rooms.filter((r) => re.test(r.name)).length;
    return { niv: P.levels.length, dorm: n(L1, /^Dormitor/), bai: n(L1, /^Baie/), liv: n(L0, /^Living/), garaj: n(L0, /^Garaj/), scara: L0.items.some((i) => i.type === 'scara'),
      mobila: P.levels.reduce((s, L) => s + L.items.length, 0), usi: P.levels.reduce((s, L) => s + L.openings.filter((o) => o.type === 'door').length, 0), fer: P.levels.reduce((s, L) => s + L.openings.filter((o) => o.type === 'window').length, 0),
      intrare: L0.openings.some((o) => /^ent_/.test(o.style)), roof: P.env.roof, masina: L0.items.some((i) => i.type === 'masina'), open: document.querySelector('#mTpl').classList.contains('open'),
      // regula lui Igor: 50 cm pe lângă uși, 70 cm în fața ușilor și a dulapurilor, nimic înalt la geamuri; din garaj direct în casă
      liber: window.planora.problemeLiber().map((p) => `${p.obiect} în ${p.camera}: ${p.de}`), usaGaraj: (() => { const g = L0.rooms.find((r) => /^Garaj/.test(r.name)); if (!g) return false; const gx = Math.min(...g.pts.map((p) => p[0]));
        return L0.openings.some((o) => { const w = L0.walls.find((x) => x.id === o.wall); return o.type === 'door' && !/^garaj/.test(o.style || '') && w && Math.abs(w.x1 - gx) < 0.05 && Math.abs(w.x2 - gx) < 0.05; }); })() };
  });
  await page.screenshot({ path: join(OUT, 'arhitect-casa.png'), timeout: 120000 });
  // planșa 3D (randare rapidă) și primele cadre din video de prezentare
  const pl = await page.evaluate(async () => { const c = await window.planora.planse3D(null, { width: 900, samples: 0 }); return { w: c.width, h: c.height, url: c.toDataURL('image/jpeg', 0.8) }; });
  await writeFile(join(OUT, 'arhitect-plansa-3d.jpg'), Buffer.from(pl.url.split(',')[1], 'base64'));
  const v = await page.evaluate(async () => {
    const pz = window.planora.prezentare, info = await pz.pregateste({ W: 480, H: 270, fps: 1, secunde: 30 });
    const idx = ['zoom', 'cam', 'det'].map((tip) => info.segmente.indexOf(tip)), seg = info.segmente;
    const cadre = [0, Math.floor(info.cadre / 2), info.cadre - 1].map((i) => pz.cadru(i, 0.7).length);
    pz.termina();
    return { n: info.cadre, sec: Math.round(info.secunde), seg: [...new Set(seg)], idx, cadre, still: window.planora.project.env.cutaway };
  });
  // cererea scrisă în cuvinte
  const w = await page.evaluate(() => window.planora.arhitect('10x12, 4 camere, acoperiș plat'));
  const plan = await page.evaluate(() => window.planora.planCasa('casă 250 mp P+1, 5 dormitoare, 3 băi'));
  // casele parter cu multe camere: nicio cameră strâmtă (casa se face mai adâncă singură)
  const parter = await page.evaluate(() => ['120 mp, 4 dormitoare, 2 băi', '100 mp, 3 dormitoare, 3 băi', '60 mp, 2 dormitoare, 2 băi', '12x9, 3 dormitoare, 2 băi'].map((c) => window.planora.planCasa(c).stramte.length).reduce((x, y) => x + y, 0));
  // alte case: tot cu ușile, ferestrele și fețele dulapurilor libere
  const liber = await page.evaluate(() => ['casă 120 mp, 3 dormitoare, parter, garaj', 'casă 200 mp, 4 dormitoare, 2 băi, P+1, garaj', '8x10, 2 dormitoare, acoperiș plat', 'casă 100 mp, 2 dormitoare, parter, garaj'].flatMap((c) => { window.planora.arhitect(c); const P = window.planora.project, I = window.planora; const fara = P.levels.flatMap((L) => L.rooms.filter((r) => /^Baie( \d)?$/.test(r.name) && !L.items.some((it) => /^(dus|cada)/.test(it.type) && it.x > Math.min(...r.pts.map((p) => p[0])) && it.x < Math.max(...r.pts.map((p) => p[0])) && it.y > Math.min(...r.pts.map((p) => p[1])) && it.y < Math.max(...r.pts.map((p) => p[1])))).map((r) => `${c}: ${r.name} fără duș sau cadă`)); return [...fara, ...I.problemeLiber().map((p) => `${c}: ${p.obiect} în ${p.camera} (${p.de})`)]; }));
  const bad = errors.length || a.liber.length || !a.usaGaraj || liber.length || a.niv !== 2 || a.dorm < 2 || a.bai < 2 || a.liv !== 1 || a.garaj !== 1 || !a.masina || !a.scara || a.mobila < 15 || a.usi < 10 || a.fer < 10 || !a.intrare || a.open
    || pl.h < pl.w || !['ext', 'plan', 'zoom', 'cam', 'det', 'final'].every((x) => v.seg.includes(x)) || v.sec !== 30 || v.cadre.some((n) => n < 2000) || v.still
    || parter > 0 || w.niveluri !== 1 || w.W !== 12 || w.D !== 10 || !w.camere[0].includes('Dormitor 3') || plan.niveluri_plan[1].camere.filter((c) => c.tip === 'bedroom').length < 4;
  if (bad) fail('robotul Arhitect', JSON.stringify({ errors: errors.slice(0, 2), a, liber, pl: [pl.w, pl.h], v, w, parter }));
  console.log(`${bad ? '✗' : '✓'} robotul Arhitect: casă P+1 din formă (${a.dorm} dormitoare, ${a.bai} băi, garaj, scară, ${a.mobila} obiecte, ${a.usi} uși, ${a.fer} ferestre, ușă din garaj în casă, uși, geamuri și dulapuri libere în 5 case, fiecare baie cu duș sau cadă), planșă 3D ${pl.w}×${pl.h}, video ${v.sec} s (${v.seg.join(' → ')}), cererea „10x12” → ${w.W}×${w.D} m`);
  await page.close();
}
// planul de vânzare: foi A4 pe nivel, suprafața utilă NEN 2580, DXF; editorul în olandeză
{
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } }); const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${base}/editor.html?lang=ro`, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForFunction(() => window.planora && window.planora.planVanzare, null, { timeout: 30000 });
  await page.evaluate(() => window.planora.arhitect('casă 150 mp P+1, 3 dormitoare, 2 băi, garaj'));
  await page.evaluate(() => { window.planora.setLevel(0); document.querySelector('#btnVanzare').click(); });
  await page.waitForFunction(() => document.querySelectorAll('#svFoi img').length >= 2, null, { timeout: 60000 });
  const r = await page.evaluate(() => {
    const pv = window.planora.planVanzare, sp = pv.suprafete();
    const br = sp.niveluri.reduce((a, n) => a + n.camere.reduce((b, c) => b + c.bruto, 0), 0), go = sp.loc + sp.anex + sp.ext;
    const dxf = pv.dxf(), foi = pv.foi().map((f) => [f.cv.width, f.cv.height, f.cv.scara]);
    return { cur: window.planora.project.cur, foi, br, go, loc: sp.loc, anex: sp.anex, garajAnex: sp.niveluri[0].camere.some((c) => /Garaj/.test(c.nume) && c.cat === 'anex'),
      dxf: { len: dxf.length, pereti: (dxf.match(/\nPERETI\r/g) || []).length, camere: (dxf.match(/POLYLINE\r\n8\r\nCAMERE/g) || []).length, eof: dxf.trim().endsWith('EOF'), arce: (dxf.match(/\nARC\r/g) || []).length },
      png: pv.foi()[0].cv.toDataURL('image/png') };
  });
  await writeFile(join(OUT, 'plan-vanzare.png'), Buffer.from(r.png.split(',')[1], 'base64'));
  await page.screenshot({ path: join(OUT, 'plan-vanzare-fereastra.png'), timeout: 120000 });
  // olandeza: editorul se deschide cu textele traduse
  const nl = await browser.newPage({ viewport: { width: 1400, height: 900 } }); nl.on('pageerror', (e) => errors.push(String(e)));
  await nl.goto(`${base}/editor.html?lang=nl`, { waitUntil: 'networkidle', timeout: 60000 });
  await nl.waitForFunction(() => window.planora && document.documentElement.lang === 'nl', null, { timeout: 30000 });
  const nlTxt = await nl.evaluate(() => ({ tpl: document.querySelector('#btnTpl').textContent.trim(), sale: document.querySelector('#btnVanzare').textContent.trim(), opt: [...document.querySelectorAll('#langSel option')].map((o) => o.value) }));
  // pagina de comandă: fără contact arată „în curând”; cu contact, butoanele de email și WhatsApp au mesajul completat
  await nl.goto(`${base}/comanda.html?lang=nl`, { waitUntil: 'networkidle', timeout: 60000 });
  const cmd0 = await nl.evaluate(() => ({ soon: !document.querySelector('#inCurand').hidden, h1: document.querySelector('h1').textContent, btn: document.querySelectorAll('#trimite a').length }));
  await nl.route('**/contact.json', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ email: 'test@example.com', whatsapp: '31600000000', pret_de_la: '99', zile_livrare: '2-3' }) }));
  await nl.goto(`${base}/comanda.html?lang=ro`, { waitUntil: 'networkidle', timeout: 60000 });
  await nl.fill('#fNume', 'Ana'); await nl.fill('#fAdr', 'Strada <b>1</b>');
  const cmd1 = await nl.evaluate(() => ({ soon: !document.querySelector('#inCurand').hidden, btn: document.querySelectorAll('#trimite a').length, pret: document.querySelector('#pret').textContent }));
  await nl.evaluate(() => { localStorage.removeItem('planora-lang'); }); await nl.close();
  const bad = errors.length || r.cur !== 0 || r.foi.length !== 2 || r.foi.some(([w, h, sc]) => w !== 1754 || h !== 1240 || ![50, 100, 200].includes(sc)) || r.go > r.br || r.go < r.br * 0.7 || !r.garajAnex
    || r.dxf.pereti < 40 || r.dxf.camere < 8 || !r.dxf.eof || r.dxf.arce < 5 || !nlTxt.opt.includes('nl') || !cmd0.soon || cmd0.btn !== 0 || !/verkooptekening/i.test(cmd0.h1) || cmd1.soon || cmd1.btn !== 2 || !/99/.test(cmd1.pret) || /Modele de case/.test(nlTxt.tpl) || /Plan de vânzare/.test(nlTxt.sale);
  if (bad) fail('plan de vânzare', JSON.stringify({ errors: errors.slice(0, 2), ...r, png: undefined, nlTxt, cmd0, cmd1 }));
  console.log(`${bad ? '✗' : '✓'} plan de vânzare: ${r.foi.length} foi A4 1:${r.foi[0] && r.foi[0][2]}, suprafață utilă ${r.go.toFixed(1)} din ${r.br.toFixed(1)} m² pe axe (garajul la „alte spații”), DXF ${Math.round(r.dxf.len / 1024)} KB (${r.dxf.pereti} linii de perete, ${r.dxf.arce} uși), olandeză: „${nlTxt.tpl}”, „${nlTxt.sale}”; pagina de comandă: „${cmd0.h1}”, ${cmd1.btn} butoane cu contact`);
  await page.close();
}
await browser.close(); server.close();
console.log(failed ? `\n${failed} probleme găsite.` : '\nToate testele au trecut.');
process.exit(failed ? 1 : 0);
