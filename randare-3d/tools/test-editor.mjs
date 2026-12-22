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
import { readFile, mkdir } from 'node:fs/promises';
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
      pl.panou3d(true); const pd = pl.panouDate(); const panou = { n: pd.length, tags: document.querySelectorAll('.dashTag').length, ok: pd.every((d) => d.area > 0 && d.heat > 0) };
      pl.panou3d(true, P.levels[P.cur].rooms[0] && P.levels[P.cur].rooms[0].id); panou.card = !document.querySelector('#dashCard').hidden; pl.panou3d(false);
      pl.setInst({ on: true, doors: true });
      return { panou, levels: P.levels.length, walls, rooms, items, prize: n.priza || 0, lumini: n.lumina || 0, tablou: n.tablou || 0, cabluLumina: Math.round(m.lumina || 0), cabluPrize: Math.round(m.priza || 0), robinete: (n.baterie || 0) + (n.baterie_perete || 0) + (n.racord_wc || 0) + (n.racord_masina || 0), apartamente: inst.total.apartamente || 0, plite: n.plita || 0, gaz: Math.round(m.gaz || 0), calorifere: n.calorifer || 0, pardoseala: Math.round(m.pardoseala || 0), panouri: n.panou_solar || 0, kwp: inst.total.solar ? inst.total.solar.kwp : 0, voce, usiBlocate: before, ramase: left };
    });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: join(OUT, `${tpl}.png`) });
    if (errors.length) fail(tpl, `erori JavaScript: ${errors.slice(0, 3).join(' | ')}`);
    if (!r.walls || !r.rooms) fail(tpl, 'modelul nu are pereți sau camere');
    if (!r.tablou) fail(tpl, 'lipsește tabloul electric');
    if (!r.prize || !r.lumini) fail(tpl, 'nu s-au pus prize sau lumini');
    if (!r.cabluLumina || !r.cabluPrize) fail(tpl, 'lungimea cablurilor e 0');
    if (tpl === 'bloc' && r.apartamente < 8) fail(tpl, `blocul ar trebui să aibă 8 apartamente, are ${r.apartamente}`);
    if (!r.calorifere && !r.pardoseala) fail(tpl, 'lipsește încălzirea');
    if (!r.panouri) fail(tpl, 'nu s-au pus panouri solare');
    if (!r.panou.n || r.panou.tags !== r.panou.n || !r.panou.ok || !r.panou.card) fail(tpl, `Panou 3D: ${JSON.stringify(r.panou)}`);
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
await browser.close(); server.close();
console.log(failed ? `\n${failed} probleme găsite.` : '\nToate testele au trecut.');
process.exit(failed ? 1 : 0);
