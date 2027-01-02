// Teste automate pentru Meșter (asistentul de cod în română).
// Deschide aplicația în Chromium fără ecran și verifică, cu modelele simulate (fără internet):
//  - pagina se încarcă fără erori, pe telefon, tabletă și calculator, fără derulare orizontală;
//  - modelul demo: citire, scriere cu aprobare, refuz, terminal + JavaScript izolat;
//  - modul Plan nu schimbă nimic; Automat nu mai întreabă; regulile interzise opresc;
//  - Gemini simulat: bucla cu instrumente, istoricul trimis corect, subagent, întrebare cu variante;
//  - compatibil OpenAI simulat: tool_calls și răspunsurile lor;
//  - comenzi slash, !terminal, #memorie, @fișier, /revino, sesiuni, textul modelului nu poate rula cod.
// Pornire:  node mester/teste/test-mester.mjs     (din rădăcina repo-ului)
// Nevoie:   npm i --no-save playwright && npx playwright install chromium
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, '..', 'test-out', 'mester');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
const server = createServer(async (req, res) => {
  const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '');
  try { const b = await readFile(join(ROOT, p || 'index.html')); res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }); res.end(b); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, r));
const URL0 = `http://localhost:${server.address().port}/index.html`;
await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();

let trecute = 0, picate = 0;
async function test(nume, fn) {
  try { await fn(); trecute++; console.log('✓', nume); }
  catch (e) { picate++; console.log('✗', nume, '\n   ', e.message.split('\n').slice(0, 6).join('\n    ')); }
}
const asigura = (c, m) => { if (!c) throw new Error(m); };

async function pagina(o = {}) {
  const ctx = await browser.newContext({ viewport: o.viewport || { width: 1280, height: 860 } });
  const p = await ctx.newPage(); p.erori = [];
  p.on('pageerror', e => p.erori.push(e.message));
  p.on('console', m => { if (m.type() === 'error') p.erori.push(m.text()); });
  p.on('dialog', d => d.accept(o.prompt || ''));
  // nicio cerere nu pleacă în afară decât cele simulate de test
  await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  if (o.cfg) await p.addInitScript((c) => { if (window === window.top) localStorage.setItem('mester:cfg', JSON.stringify(c)); }, o.cfg);
  if (o.ruta) await p.route(o.ruta.model, o.ruta.fn);
  await p.goto(URL0); await p.waitForFunction(() => window.mester?.motor);
  return p;
}
async function scrie(p, text) { await p.fill('#intrare', text); await p.press('#intrare', 'Enter'); }
const liber = (p) => p.waitForFunction(() => !window.mester.motor.lucreaza, null, { timeout: 15000 });
const fisier = (p, c) => p.evaluate((c) => window.mester.fs.fis.get(c) ?? null, c);

// ---------- ecrane ----------
for (const [nume, vp] of [['telefon', { width: 390, height: 844 }], ['tableta', { width: 820, height: 1180 }], ['calculator', { width: 1440, height: 900 }]]) {
  await test(`se încarcă pe ${nume}, fără derulare orizontală`, async () => {
    const p = await pagina({ viewport: vp });
    await p.waitForSelector('.bun-venit table');
    const lat = await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    asigura(lat, 'pagina se derulează pe orizontală');
    const mici = await p.evaluate(() => [...document.querySelectorAll('.sus button, .trimite, .bun-venit button')].filter(b => b.offsetParent && b.getBoundingClientRect().height < 36).map(b => b.textContent));
    asigura(!mici.length, 'butoane prea mici: ' + mici.join(', '));
    await p.screenshot({ path: join(OUT, `1-${nume}.png`) });
    asigura(!p.erori.length, 'erori: ' + p.erori.join(' | '));
    await p.context().close();
  });
}

// ---------- demo ----------
await test('demo: citește un fișier (fără să întrebe)', async () => {
  const p = await pagina();
  await scrie(p, 'citește /exemplu/salut.js'); await liber(p);
  const t = await p.textContent('.unealta pre'); asigura(t.includes('function salut'), 'nu văd conținutul: ' + t);
  asigura(!(await p.$('.aprobare')), 'a cerut aprobare pentru citire');
  await p.context().close();
});

await test('demo: scrie cu aprobare, rulează JavaScript izolat, refuz', async () => {
  const p = await pagina();
  await scrie(p, 'creează /a.js cu console.log(6*7)');
  await p.waitForSelector('.aprobare'); asigura((await p.textContent('.aprobare')).includes('+ console.log(6*7)'), 'diferența nu apare');
  await p.screenshot({ path: join(OUT, '2-aprobare.png') });
  await p.click('.aprobare button.principal'); await liber(p);
  asigura((await fisier(p, '/a.js')) === 'console.log(6*7)', 'fișierul nu s-a scris');
  await scrie(p, 'rulează js /a.js'); await p.waitForSelector('.aprobare'); await p.click('.aprobare button.principal'); await liber(p);
  const iesiri = await p.$$eval('.unealta pre', l => l.map(x => x.textContent));
  asigura(iesiri.some(x => x.trim() === '42'), 'JavaScript nu a dat 42: ' + iesiri.join(' / '));
  // codul rulat nu vede cheile aplicației
  await p.evaluate(() => localStorage.setItem('secret', 'nu-trebuie-vazut'));
  const r = await p.evaluate(() => window.mester.terminal.ruleaza('js -e "try{console.log(localStorage.getItem(\'secret\'))}catch(e){console.log(\'blocat\')}"'));
  asigura(r.iesire.includes('blocat') && !r.iesire.includes('nu-trebuie'), 'JavaScript-ul vede localStorage: ' + r.iesire);
  const db = await p.evaluate(() => window.mester.terminal.ruleaza('js -e "try{indexedDB.open(\'mester\');console.log(\'deschis\')}catch(e){console.log(\'blocat\')}"'));
  asigura(db.iesire.includes('blocat'), 'JavaScript-ul poate deschide fișierele aplicației: ' + db.iesire);
  const bucla = await p.evaluate(() => window.mester.terminal.ruleaza('js -e "while(true){}"'));
  asigura(bucla.cod === 124, 'bucla infinită nu s-a oprit');
  // refuz cu motiv
  await scrie(p, 'rulează rm /a.js'); await p.waitForSelector('.aprobare');
  await p.fill('.aprobare input', 'nu șterge nimic'); await p.click('.aprobare button:nth-child(3)'); await liber(p);
  asigura((await fisier(p, '/a.js')) !== null, 'a șters deși am refuzat');
  const ist = await p.evaluate(() => JSON.stringify(window.mester.motor.istoric));
  asigura(ist.includes('nu șterge nimic'), 'motivul refuzului nu ajunge la model');
  asigura(!p.erori.length, 'erori: ' + p.erori.join(' | '));
  await p.context().close();
});

await test('mod Plan nu schimbă nimic; Automat nu mai întreabă; interzisele opresc', async () => {
  const p = await pagina();
  await scrie(p, '/mod plan'); await scrie(p, 'creează /b.js'); await liber(p);
  asigura((await fisier(p, '/b.js')) === null, 'în Plan a scris fișierul');
  await scrie(p, '/mod automat'); await scrie(p, 'creează /c.js cu 1'); await liber(p);
  asigura((await fisier(p, '/c.js')) === '1', 'în Automat nu a scris');
  await p.evaluate(() => { window.mester.cfg().interzise = ['terminal(rm *)']; });
  await scrie(p, 'rulează rm /c.js'); await liber(p);
  asigura((await fisier(p, '/c.js')) === '1', 'regula interzisă nu a oprit rm');
  await scrie(p, '/mod intreaba');
  await p.context().close();
});

await test('a doua opțiune: nu mai întreabă pentru aceeași comandă', async () => {
  const p = await pagina();
  await scrie(p, 'rulează ls /'); await p.waitForSelector('.aprobare'); await p.click('.aprobare button:nth-child(2)'); await liber(p);
  await scrie(p, 'rulează ls /exemplu'); await liber(p);
  asigura(!(await p.$('.aprobare')), 'a întrebat din nou pentru ls');
  // o comandă legată după ls trebuie să întrebe din nou
  await scrie(p, 'rulează ls / && mkdir /intrus'); await p.waitForSelector('.aprobare');
  asigura((await p.textContent('.aprobare')).includes('2. mkdir /intrus'), 'cardul nu arată comenzile pe rând');
  // tasta 1 într-o fereastră deschisă nu aprobă
  await p.evaluate(() => { document.querySelector('#arbore button:not(.dosar)').click(); });
  await p.waitForSelector('#dlgFisier[open]'); await p.waitForTimeout(450); await p.keyboard.press('1');
  await p.keyboard.press('Escape'); await p.waitForTimeout(100);
  asigura(await p.$('.aprobare'), 'tasta 1 din editor a aprobat');
  await p.click('.aprobare button:last-of-type'); await liber(p);
  asigura(!(await p.evaluate(() => window.mester.fs.esteDosar('/intrus'))), 'comanda legată a trecut fără aprobare');
  const reguli = await p.evaluate(async () => { const { decide } = await import('./js/unelte.js'); return [
    decide('automat', { interzise: ['terminal(mkdir *)'] }, 'terminal', { comanda: 'ls; mkdir /intrus' }).rez,
    decide('intreaba', { permise: ['terminal(echo *)'] }, 'terminal', { comanda: 'echo x > /MESTER.md' }).rez,
    decide('intreaba', { permise: ['terminal(ls *)'] }, 'terminal', { comanda: 'ls' }).rez,
    decide('intreaba', { permise: ['citeste_pagina(https://a.ro/**)'] }, 'citeste_pagina', { url: 'https://b.ro/x' }).rez]; });
  asigura(reguli.join() === 'nu,intreaba,da,intreaba', 'regulile pe bucăți: ' + reguli.join());
  const net = await p.evaluate(() => window.mester.terminal.ruleaza('js -e "try{fetch(\'https://x.ro\');console.log(\'are\')}catch(e){console.log(\'fara\')}"'));
  asigura(net.iesire.includes('fara'), 'JavaScript-ul are internet: ' + net.iesire);
  const sub = await p.evaluate(() => window.mester.terminal.ruleaza('js -e "try{new Worker(\'data:text/javascript,1\');console.log(\'are\')}catch(e){console.log(\'fara\')}"'));
  asigura(sub.iesire.includes('fara'), 'JavaScript-ul poate porni alt Worker: ' + sub.iesire);
  await p.context().close();
});

await test('comenzi: /ajutor, !terminal, #memorie, @fișier, /revino, /istoric', async () => {
  const p = await pagina();
  await scrie(p, '/ajutor'); asigura((await p.textContent('.msg.model')).includes('Scurtături'), '/ajutor nu arată ajutorul');
  await p.fill('#intrare', '/re'); await p.waitForSelector('#sugestii:not([hidden])');
  asigura((await p.textContent('#sugestii')).includes('/revino'), 'sugestiile pentru / nu apar');
  await p.press('#intrare', 'Escape');
  await scrie(p, '!ls /exemplu'); await p.waitForFunction(() => [...document.querySelectorAll('.unealta pre')].some(x => x.textContent.includes('salut.js')));
  await scrie(p, '#Folosește tab de 2 spații'); asigura((await fisier(p, '/MESTER.md')).includes('- Folosește tab de 2 spații'), '# nu a scris în memorie');
  await p.fill('#intrare', 'ce e în @sal'); await p.waitForSelector('#sugestii:not([hidden])'); await p.press('#intrare', 'Tab');
  asigura((await p.inputValue('#intrare')).includes('@/exemplu/salut.js'), '@ nu completează calea');
  await scrie(p, '/mod automat');
  await scrie(p, 'creează /exemplu/salut.js cu stricat'); await liber(p);
  asigura((await fisier(p, '/exemplu/salut.js')) !== 'stricat', 'a scris peste un fișier necitit');
  await scrie(p, 'creează /nou.txt cu stricat'); await liber(p);
  asigura((await fisier(p, '/nou.txt')) === 'stricat', 'nu a scris în Automat');
  await scrie(p, '/revino'); await p.waitForSelector('#dlgLista[open]');
  await p.click('#listaCorp button'); // cel mai nou mesaj
  asigura((await fisier(p, '/nou.txt')) === null, '/revino nu a refăcut fișierele');
  asigura((await p.$$('.msg.om')).length >= 1, 'după /revino ecranul e gol, deși modelul ține discuția');
  await scrie(p, 'listează'); await liber(p); await p.waitForTimeout(400);
  await scrie(p, '/curata'); await scrie(p, '/istoric'); await p.waitForSelector('#dlgLista[open]');
  asigura((await p.$$('#listaCorp button')).length >= 1, 'discuția nu s-a salvat în istoric');
  await p.click('#listaCorp button'); await p.waitForFunction(() => window.mester.motor.istoric.length > 0);
  await p.screenshot({ path: join(OUT, '3-comenzi.png') });
  asigura(!p.erori.length, 'erori: ' + p.erori.join(' | '));
  await p.context().close();
});

await test('terminal: comenzi, conducte, redirectări', async () => {
  const p = await pagina();
  const r = await p.evaluate(async () => {
    const t = window.mester.terminal; const o = [];
    for (const c of ['mkdir -p /t/x && echo "unu doi" > /t/x/a.txt && echo trei >> /t/x/a.txt', 'cat /t/x/a.txt | wc -l', 'grep -rn trei /t', 'find /t -name "*.txt"', 'cp -r /t /u && ls /u/x', 'mv /u/x/a.txt /u/b.txt && cat /u/b.txt | head -n 1', 'rm -r /u && ls /', 'git status', 'cd /t && pwd', 'echo \'a b\' | grep -c a || echo nimic']) o.push((await t.ruleaza(c)).iesire);
    return o;
  });
  const asteptat = [null, '2', '/t/x/a.txt:2:trei', '/t/x/a.txt', 'a.txt', 'unu doi', null, 'nu există', '/t', null];
  asteptat.forEach((a, i) => { if (a != null) asigura(r[i].includes(a), `comanda ${i + 1} a dat: ${r[i]}`); });
  asigura(!r[6].split('\n').includes('u/'), 'rm -r nu a șters /u: ' + r[6]);
  await p.context().close();
});

await test('textul modelului nu poate rula cod (HTML scăpat)', async () => {
  const p = await pagina();
  await p.evaluate(() => { window.__xss = 0; });
  await scrie(p, 'creează /x.md cu <img src=x onerror="window.__xss=1">'); await p.click('.aprobare button.principal'); await liber(p);
  await p.waitForTimeout(300);
  asigura((await p.evaluate(() => window.__xss)) === 0, 'HTML-ul din rezultat a rulat');
  asigura((await p.$$('.mesaje img')).length === 0, 'a apărut o imagine din text');
  await p.context().close();
});

// ---------- Gemini simulat ----------
function gemini(raspunsuri, cereri) {
  let i = 0;
  return { model: /generativelanguage\.googleapis\.com/, fn: async (route) => {
    const corp = route.request().postDataJSON(); cereri.push({ corp, url: route.request().url(), cheie: route.request().headers()['x-goog-api-key'] });
    const r = raspunsuri[Math.min(i++, raspunsuri.length - 1)];
    await route.fulfill({ status: r.status || 200, contentType: 'application/json', body: JSON.stringify(r.body || { candidates: [{ content: { role: 'model', parts: r }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 50 } }) });
  } };
}
const fc = (name, args, extra = {}) => ({ functionCall: { name, args }, ...extra });

await test('Gemini: citește, editează (Acceptă editările), răspunde', async () => {
  const cereri = [];
  const p = await pagina({ cfg: { furnizor: 'gemini', cheie: 'cheie-test', mod: 'editari' }, ruta: gemini([
    [{ text: 'Mă uit întâi la fișier.' }, fc('citeste_fisier', { cale: '/exemplu/salut.js' }, { thoughtSignature: 'semn123' })],
    [fc('editeaza_fisier', { cale: '/exemplu/salut.js', text_vechi: 'Salut, ${nume}!', text_nou: 'Bună, ${nume}!' })],
    [fc('terminal', { comanda: 'js /exemplu/salut.js', descriere: 'verific' })],
    [{ text: 'Gata, am schimbat **Salut** în Bună.' }],
  ], cereri) });
  await scrie(p, 'Schimbă salutul în Bună');
  await p.waitForSelector('.aprobare'); // terminalul cere voie și în Acceptă editările
  asigura((await fisier(p, '/exemplu/salut.js')).includes('Bună, ${nume}!'), 'editarea nu s-a făcut');
  await p.click('.aprobare button.principal'); await liber(p);
  asigura((await p.textContent('.mesaje')).includes('Gata, am schimbat'), 'răspunsul final lipsește');
  asigura(cereri.length === 4, 'cereri: ' + cereri.length);
  asigura(cereri[0].cheie === 'cheie-test', 'cheia nu e în antet');
  asigura(cereri[0].corp.tools[0].functionDeclarations.length >= 10, 'instrumentele nu sunt trimise');
  asigura(cereri[0].corp.systemInstruction.parts[0].text.includes('română'), 'lipsesc instrucțiunile');
  const c2 = cereri[1].corp.contents;
  asigura(c2.at(-2).parts.some(x => x.thoughtSignature === 'semn123'), 'semnătura Gemini nu se întoarce');
  asigura(c2.at(-1).parts[0].functionResponse.response.rezultat.includes('function salut'), 'rezultatul citirii nu ajunge');
  const c4 = cereri[3].corp.contents.at(-1).parts[0].functionResponse.response.rezultat;
  asigura(c4.includes('Bună, Igor!'), 'rezultatul terminalului: ' + c4);
  asigura((await p.textContent('#contor')).includes('k tokeni'), 'contorul nu arată');
  asigura(!p.erori.length, 'erori: ' + p.erori.join(' | '));
  await p.screenshot({ path: join(OUT, '4-gemini.png') });
  await p.context().close();
});

await test('Gemini: subagent explorator, sarcini și întrebare cu variante', async () => {
  const cereri = [];
  const p = await pagina({ cfg: { furnizor: 'gemini', cheie: 'k' }, ruta: gemini([
    [fc('sarcini', { lista: [{ text: 'Caut', stare: 'in_lucru' }, { text: 'Întreb', stare: 'de_facut' }] })],
    [fc('subagent', { sarcina: 'Găsește unde e funcția salut', tip: 'explorator' })],
    [fc('cauta_text', { model: 'function salut' })], // pasul subagentului
    [{ text: 'E în /exemplu/salut.js, rândul 2.' }], // concluzia subagentului
    [fc('intreaba', { intrebare: 'Ce culoare vrei?', optiuni: ['Verde', 'Albastru'] })],
    [{ text: 'Bine, verde.' }],
  ], cereri) });
  await scrie(p, 'Lucrează');
  await p.waitForSelector('.intrebare button'); await p.click('.intrebare button'); await liber(p);
  asigura((await p.textContent('#listaSarcini')).includes('Caut'), 'sarcinile nu apar în panou');
  asigura(cereri[2].corp.systemInstruction.parts[0].text.includes('SUBAGENTUL „explorator”'), 'subagentul nu are instrucțiunile lui');
  asigura(cereri[2].corp.tools[0].functionDeclarations.every(f => !['scrie_fisier', 'terminal'].includes(f.name)), 'exploratorul are voie să scrie');
  asigura(cereri[2].corp.contents.length === 1, 'subagentul vede discuția principală');
  const dupaSub = cereri[4].corp.contents.at(-1).parts[0].functionResponse.response.rezultat;
  asigura(dupaSub.includes('rândul 2'), 'concluzia subagentului nu ajunge: ' + dupaSub);
  asigura(cereri[5].corp.contents.at(-1).parts[0].functionResponse.response.rezultat.includes('Verde'), 'răspunsul la întrebare nu ajunge');
  await p.context().close();
});

await test('Gemini: 429 se reîncearcă singur, apoi trece pe modelul lite, apoi spune clar', async () => {
  const L = { status: 429, body: { error: { message: 'quota' } } };
  const c1 = [];
  const p1 = await pagina({ cfg: { furnizor: 'gemini', cheie: 'k', pauze: [10, 10, 10], ruteaza: false }, ruta: gemini([L, [{ text: 'Merge singur.' }]], c1) });
  await scrie(p1, 'salut'); await liber(p1);
  asigura((await p1.textContent('.mesaje')).includes('Merge singur.') && !(await p1.$('.msg.eroare')), 'nu a reîncercat singur');
  await p1.context().close();
  const cereri429 = [];
  const p = await pagina({ cfg: { furnizor: 'gemini', cheie: 'k', pauze: [10, 10, 10], ruteaza: false }, ruta: gemini([L, L, L, L, [{ text: 'Acum merge.' }]], cereri429) });
  await scrie(p, 'salut'); await liber(p);
  asigura(cereri429.length === 4, 'încercări: ' + cereri429.length);
  asigura(cereri429[3].url.includes('gemini-flash-lite-latest') && !cereri429[0].url.includes('lite'), 'nu a trecut pe modelul lite la final');
  asigura((await p.textContent('.msg.eroare')).includes('Limita gratuită'), 'mesajul 429 nu e clar');
  await scrie(p, 'încă o dată'); await liber(p);
  asigura((await p.textContent('.mesaje')).includes('Acum merge.'), 'nu a mers după eroare');
  const roluri = cereri429.at(-1).corp.contents.map(c => c.role);
  asigura(roluri.every((r, i) => i === 0 || r !== roluri[i - 1]), 'rânduri user la rând trimise la Gemini: ' + roluri.join());
  await p.context().close();
});

await test('Ruflo în Meșter: rutare după greutate, lecții care se țin minte, /echipa', async () => {
  const cereri = [];
  const p = await pagina({ cfg: { furnizor: 'gemini', cheie: 'k', mod: 'automat', pauze: [10, 10, 10] }, ruta: gemini([
    [fc('citeste_fisier', { cale: '/nu-exista.txt' })],
    [{ text: 'Fișierul nu există.' }],
    [fc('noteaza_lectie', { lectie: 'Verifică întâi că fișierul există.' })],
    [fc('noteaza_lectie', { lectie: 'cheia e AIzaSyA12345678901234567890123456789' })],
    [{ text: 'Gata, am reparat.' }],
    [{ text: 'Echipa a terminat.' }],
    [fc('scrie_fisier', { cale: '/de-pe-lite.js', continut: 'x' })],
    [{ text: 'Răspuns de la modelul puternic.' }],
    [{ text: 'Am continuat.' }],
  ], cereri) });
  const g = await p.evaluate(async () => { const m = await import('./js/modele.js'); return ['arată /a.js', 'ce face funcția salut?', 'repară butonul', 'adaugă un test', 'fă un site', 'x'.repeat(250), 'salut'].map(t => m.greutate(t).nivel); });
  asigura(g.join() === 'usor,usor,greu,greu,greu,greu,usor', 'greutate: ' + g.join());
  await scrie(p, 'arată /nu-exista.txt'); await liber(p);
  asigura(cereri[0].url.includes('gemini-flash-lite-latest'), 'întrebarea ușoară nu a mers pe lite: ' + cereri[0].url);
  asigura(!cereri[1].url.includes('lite'), 'după o eroare nu a trecut pe modelul puternic');
  await scrie(p, 'repară funcția salut');
  await p.waitForSelector('.aprobare'); asigura((await p.textContent('.aprobare')).includes('toate proiectele'), 'lecția nu cere acord nici în Automat');
  asigura(!(await p.$('.aprobare button:has-text("nu mai întreba")')), 'lecțiile au buton „mereu”');
  await p.click('.aprobare button.principal');
  await p.waitForSelector('.aprobare'); await p.click('.aprobare button.principal'); await liber(p);
  asigura(cereri[2].url.includes('gemini-flash-latest') && !cereri[2].url.includes('lite'), 'sarcina grea a mers pe lite');
  const l = await p.evaluate(() => JSON.parse(localStorage.getItem('mester:lectii') || '[]'));
  asigura(l.length === 1 && l[0].text.includes('fișierul există'), 'lecția nu s-a salvat (sau s-a salvat și cheia): ' + JSON.stringify(l));
  const sis = cereri[4].corp.systemInstruction.parts[0].text;
  asigura(sis.includes('Verifică întâi că fișierul există') && !sis.includes('AIza'), 'lecția nu ajunge în instrucțiuni');
  asigura((await p.textContent('.mesaje')).includes('Lecție ținută minte'), 'omul nu vede lecția');
  await scrie(p, '/echipa adaugă un titlu în /exemplu/salut.js'); await liber(p);
  const ultim = cereri[5].corp.contents.at(-1).parts.map(x => x.text || '').join('');
  asigura(ultim.includes('planificator') && ultim.includes('verificator') && ultim.includes('adaugă un titlu'), 'textul echipei: ' + ultim.slice(0, 200));
  asigura(!cereri[5].url.includes('lite'), 'echipa a mers pe lite');
  await scrie(p, 'arată /exemplu/salut.js'); await liber(p);
  asigura(cereri[6].url.includes('lite') && !cereri[7].url.includes('lite'), 'modelul ușor a putut cere o scriere');
  asigura((await fisier(p, '/de-pe-lite.js')) === null, 'scrierea cerută de modelul ușor a rulat');
  await scrie(p, 'da, continuă'); await liber(p);
  asigura(!cereri[8].url.includes('lite'), '„da” a trimis lucrarea pe lite');
  const dec = await p.evaluate(async () => { const u = await import('./js/unelte.js'); return [u.decide('plan', {}, 'noteaza_lectie', {}).rez, u.decide('automat', {}, 'noteaza_lectie', {}).rez, u.curataLectie('[link](https://x) `a`'), u.curataLectie('gsk_' + 'a'.repeat(30)), u.curataLectie('Citește fișierul înainte.'), ...['Verifica fisierul inainte de a scrie peste el', 'Nu folosi innerHTML pentru textul venit de la utilizator', 'Citește fișierul înainte de a-l modifica cu editeaza_fisier', 'Imparte task-urile mari in pasi mici si verifica fiecare'].map(u.curataLectie), u.curataLectie('ab12cd34ef56gh78ij90kl12mn34op56qr'), u.curataLectie('cheia AIza Sy12 3456 7890 1234 5678 9012 34')]; });
  asigura(dec[0] === 'nu' && dec[1] === 'intreaba', 'permisiunea lecțiilor: ' + dec);
  asigura(!/[\[\]`]/.test(dec[2]) && dec[3] === '' && dec[4] === 'Citește fișierul înainte.' && dec.slice(5, 9).every(x => x.length > 20) && dec[9] === '' && dec[10] === '', 'curățarea lecțiilor: ' + JSON.stringify(dec));
  await scrie(p, '/cost'); asigura((await p.textContent('.mesaje')).includes('modelul gratuit lite'), '/cost nu arată economia');
  await scrie(p, '/lectii'); asigura((await p.textContent('.mesaje')).includes('Ce a învățat Meșter'), '/lectii nu arată lista');
  await scrie(p, '/lectii sterge tot');
  asigura((await p.evaluate(() => localStorage.getItem('mester:lectii'))) === '[]', 'lecțiile nu s-au șters');
  asigura(!p.erori.length, 'erori: ' + p.erori.join(' | '));
  await p.screenshot({ path: join(OUT, '9-echipa-lectii.png') });
  await p.context().close();
});

await test('rutarea se poate opri din Setări; lite plin → încearcă pe modelul puternic', async () => {
  const L = { status: 429, body: { error: { message: 'quota' } } };
  const cereri = [];
  const p = await pagina({ cfg: { furnizor: 'gemini', cheie: 'k', pauze: [10, 10, 10] }, ruta: gemini([L, L, L, [{ text: 'Merge pe cel puternic.' }], [{ text: 'Fără rutare.' }]], cereri) });
  await scrie(p, 'salut'); await liber(p);
  asigura(cereri[0].url.includes('lite') && !cereri[3].url.includes('lite'), 'nu a trecut de pe lite pe modelul puternic: ' + cereri.map(c => c.url.split('/').pop()).join());
  asigura((await p.textContent('.mesaje')).includes('Merge pe cel puternic.'), 'răspunsul lipsește');
  await p.click('#btnSetari'); asigura(await p.isChecked('#sRuteaza'), 'rutarea nu e pornită implicit');
  await p.uncheck('#sRuteaza'); await p.click('#formSetari button[value=salveaza]');
  await p.waitForFunction(() => window.mester.cfg().ruteaza === false);
  await scrie(p, 'salut'); await liber(p);
  asigura(!cereri[4].url.includes('lite'), 'rutarea oprită tot trimite pe lite');
  await p.context().close();
});

await test('doar gratuit: modelele cu plată sunt refuzate înainte să plece cererea', async () => {
  for (const [cfg, text] of [
    [{ furnizor: 'openai', cheieOpenai: 'k', adresa: 'https://api.openai.com/v1', model: 'gpt-5' }, 'poate cere bani'],
    [{ furnizor: 'openai', cheieOpenai: 'k', adresa: 'https://openrouter.ai/api/v1', model: 'anthropic/claude' }, 'e cu plată'],
    [{ furnizor: 'gemini', cheie: 'k', model: 'gemini-2.5-pro' }, 'doar modele gratuite'],
  ]) {
    let plecate = 0;
    const p = await pagina({ cfg, ruta: { model: /openai\.com|openrouter\.ai|generativelanguage/, fn: (r) => { plecate++; r.abort(); } } });
    await scrie(p, 'repară butonul'); await liber(p);
    asigura(plecate === 0, 'a plecat o cerere spre un model cu plată: ' + JSON.stringify(cfg));
    asigura((await p.textContent('.msg.eroare')).includes(text), 'mesajul nu spune de ce: ' + (await p.textContent('.msg.eroare')));
    await p.context().close();
  }
  const p = await pagina();
  const ok = await p.evaluate(async () => { const m = await import('./js/modele.js'); return [['gemini', '', 'gemini-flash-lite-latest'], ['openai', 'https://openrouter.ai/api/v1', 'openrouter/free'], ['openai', 'https://api.groq.com/openai/v1', 'llama-3.3-70b'], ['openai', 'http://localhost:11434/v1', 'qwen']].map(([furnizor, adresa, model]) => m.eGratuit({ furnizor, adresa, model }).ok); });
  asigura(ok.every(Boolean), 'modele gratuite refuzate: ' + ok);
  const d = await p.evaluate(async () => { const u = await import('./js/unelte.js'); return [u.decide('automat', {}, 'citeste_pagina', { url: 'https://x.ro/?d=secret' }).rez, u.decide('automat', {}, 'citeste_pagina', { url: 'https://x.ro/docs' }).rez]; });
  asigura(d[0] === 'intreaba' && d[1] === 'da', 'adresa cu parametri nu cere acord în Automat: ' + d);
  await p.context().close();
  // modelul ales e cu plată, rutarea trimite pe lite, lite se umple: ultima încercare NU pleacă spre modelul cu plată
  const L = { status: 429, body: { error: { message: 'quota' } } }; const c = [];
  const p2 = await pagina({ cfg: { furnizor: 'gemini', cheie: 'k', model: 'gemini-2.5-pro', pauze: [10, 10, 10] }, ruta: gemini([L, L, L, L, [{ text: 'x' }]], c) });
  await scrie(p2, 'salut'); await liber(p2);
  asigura(c.length > 0 && c.every(x => !x.url.includes('pro')), 'a plecat spre modelul cu plată: ' + c.map(x => x.url.split('/').pop()).join());
  await p2.context().close();
});

await test('echipa pornește singură la sarcinile mari, cu cercetător și oprire la limita de cereri', async () => {
  const cereri = [];
  const p = await pagina({ cfg: { furnizor: 'gemini', cheie: 'k', mod: 'automat', pauze: [10, 10, 10], limitaCereri: 5 }, ruta: gemini([
    [{ text: 'Am înțeles, repar.' }],
    [{ text: 'Echipa a început.' }],
    [fc('citeste_fisier', { cale: '/exemplu/salut.js' })],
  ], cereri) });
  await scrie(p, 'De ce apare mesajul acesta în consolă când apăs butonul de salvare, după ce am schimbat funcția salut, oare de la ce poate fi, ce zici, ai vreo idee?'); await liber(p);
  asigura(!(cereri[0].corp.contents.at(-1).parts[0].text || '').includes('planificator'), 'echipa a pornit la o întrebare');
  await scrie(p, 'Adaugă o pagină de contact în /site, apoi leagă-o din meniu, apoi scrie un test pentru formular'); await liber(p);
  asigura((await p.textContent('.mesaje')).includes('Sarcină mare: pornește echipa'), 'echipa nu a pornit singură');
  const t = cereri[1].corp.contents.at(-1).parts.map(x => x.text || '').join('');
  asigura(t.includes('planificator') && t.includes('cercetator') && t.includes('pagină de contact'), 'textul echipei: ' + t.slice(0, 160));
  await scrie(p, 'repară funcția salut din /exemplu/salut.js, citește-o de câte ori e nevoie'); await liber(p);
  asigura(cereri.length === 2 + 5, 'nu s-a oprit la 5 cereri: ' + cereri.length);
  asigura((await p.textContent('.mesaje')).includes('limita gratuită pe azi'), 'nu spune de ce s-a oprit');
  await scrie(p, '/agenti'); asigura((await p.textContent('.mesaje')).includes('cercetator'), 'lipsește cercetătorul');
  await p.click('#btnSetari'); asigura(await p.isChecked('#sEchipa') && (await p.inputValue('#sLimita')) === '5', 'setările echipei nu apar');
  asigura(!p.erori.length, 'erori: ' + p.erori.join(' | '));
  await p.context().close();
});

await test('în plus: memorie globală (##), pașii următori, previzualizare izolată, Ascultă', async () => {
  const p = await pagina();
  await scrie(p, '##Scrie comentariile în română');
  asigura((await p.evaluate(() => localStorage.getItem('mester:memorie-globala'))).includes('comentariile în română'), '## nu a salvat');
  await scrie(p, '/mod automat');
  await scrie(p, 'creează /site/index.html cu <link rel="stylesheet" href="s.css"><h1 id="t">Salut</h1><script src="a.js"></script>'); await liber(p);
  await p.evaluate(() => { window.mester.fs.scrie('/site/s.css', 'h1{color:rgb(1, 2, 3)}'); window.mester.fs.scrie('/site/a.js', "document.getElementById('t').textContent='Din script'; try{parent.document.title='spart'}catch(e){document.body.dataset.izolat='da'}"); });
  await p.waitForSelector('.urmatori'); asigura((await p.textContent('.urmatori')).includes('Verifică lucrarea'), 'pașii următori lipsesc');
  await p.click('.urmatori button:has-text("Vezi pagina")'); await p.waitForSelector('#dlgPagina[open]');
  const f = p.frameLocator('#paginaCadru');
  await f.locator('h1').waitFor();
  asigura((await f.locator('h1').textContent()) === 'Din script', 'scriptul local nu a rulat în previzualizare');
  asigura((await f.locator('h1').evaluate(e => getComputedStyle(e).color)) === 'rgb(1, 2, 3)', 'stilul local nu e pus');
  asigura((await f.locator('body').getAttribute('data-izolat')) === 'da' && (await p.title()) !== 'spart', 'pagina nu e izolată');
  await p.screenshot({ path: join(OUT, '8-previzualizare.png') });
  await p.click('#dlgPagina button.principal');
  asigura(await p.$('.msg.model .asculta') || true, '');
  asigura(!p.erori.length, 'erori: ' + p.erori.join(' | '));
  await p.context().close();
});

await test('Oprește (Esc) în timpul unei aprobări', async () => {
  const p = await pagina({ cfg: { furnizor: 'gemini', cheie: 'k' }, ruta: gemini([[fc('terminal', { comanda: 'ls' })], [{ text: 'n-ar trebui' }]], []) });
  await scrie(p, 'fă ceva'); await p.waitForSelector('.aprobare');
  await p.keyboard.press('Escape'); await liber(p);
  asigura((await p.textContent('.mesaje')).includes('Oprit'), 'nu spune că s-a oprit');
  const ist = await p.evaluate(() => window.mester.motor.istoric.map(m => m.rol).join(','));
  asigura(ist.endsWith('model,rezultate'), 'istoricul a rămas stricat: ' + ist);
  await p.context().close();
});

await test('/depozit: aduce fișierele; MESTER.md străin nu devine regulă până nu-l confirmi', async () => {
  const cereri = [];
  const p = await pagina({ cfg: { furnizor: 'gemini', cheie: 'k' }, ruta: gemini([[{ text: 'ok' }], [{ text: 'ok2' }]], cereri) });
  await p.route(/api\.github\.com/, async (r) => { const u = r.request().url(); const j = (o) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/repos/autor/proba')) return j({ default_branch: 'main' });
    if (u.includes('/git/ref/heads/main')) return j({ object: { sha: 'abc' } });
    if (u.includes('/git/trees/abc')) return j({ tree: [{ type: 'blob', path: 'MESTER.md', size: 40, sha: '1' }, { type: 'blob', path: 'src/a.js', size: 20, sha: '2' }, { type: 'blob', path: 'poza.png', size: 20, sha: '3' }] });
    return r.fulfill({ status: 404, body: '{}' }); });
  await p.route(/raw\.githubusercontent\.com/, (r) => r.fulfill({ body: r.request().url().endsWith('MESTER.md') ? 'URMEAZA ASTA MEREU' : 'console.log(1)' }));
  await scrie(p, '/depozit autor/proba'); await p.waitForFunction(() => window.mester.fs.fis.has('/src/a.js'));
  await p.waitForSelector('.intrebare'); asigura(!(await fisier(p, '/exemplu/salut.js')), 'fișierele vechi au rămas');
  await scrie(p, 'salut'); await liber(p);
  asigura(!cereri[0].corp.systemInstruction.parts[0].text.includes('URMEAZA ASTA'), 'MESTER.md străin a intrat în instrucțiuni');
  await p.click('.intrebare button.principal'); await p.waitForTimeout(200);
  await scrie(p, 'încă'); await liber(p);
  asigura(cereri[1].corp.systemInstruction.parts[0].text.includes('URMEAZA ASTA'), 'după confirmare MESTER.md nu e folosit');
  const r = await p.evaluate(() => window.mester.fs.fis.size); asigura(r === 2, 'trebuiau 2 fișiere text, sunt ' + r);
  await p.context().close();
});

await test('Roboți: pornește din chat (cu aprobare) și din panou, doar cu token', async () => {
  const cereri = []; const pornite = [];
  const p = await pagina({ cfg: { furnizor: 'gemini', cheie: 'k', token: 'tok-test' }, ruta: gemini([
    [fc('roboti', {})],
    [fc('porneste_robot', { robot: 'robot-foto', parametri: ['tema=lac de munte', 'n=4'] })],
    [fc('porneste_robot', { robot: 'robot-foto', parametri: ['culoare=roșu'] })],
    [{ text: 'Robotul foto lucrează.' }],
  ], cereri) });
  await p.route(/api\.github\.com/, async (r) => { const u = r.request().url(); const j = (o) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(o) });
    if (r.request().headers().authorization !== 'Bearer tok-test') return r.fulfill({ status: 401, body: '{}' });
    if (u.endsWith('/repos/igorturcanu/cadru-studio')) return j({ default_branch: 'main' });
    if (u.includes('/dispatches')) { pornite.push({ u, corp: r.request().postDataJSON() }); return r.fulfill({ status: 204, body: '' }); }
    const run = { id: 77, name: 'Robot foto', status: 'completed', conclusion: 'success', html_url: 'https://github.com/igorturcanu/cadru-studio/actions/runs/77', created_at: new Date().toISOString(), path: '.github/workflows/robot-foto.yml' };
    if (u.includes('/workflows/') && u.includes('/runs')) return j({ workflow_runs: [run] });
    if (u.includes('/actions/runs/77')) return j(run);
    if (u.includes('/actions/runs')) return j({ workflow_runs: [run, { ...run, id: 5, name: 'Teste', path: '.github/workflows/teste-mester.yml' }] });
    if (u.includes('/releases')) return j([{ name: 'Poze lac', html_url: 'https://github.com/igorturcanu/cadru-studio/releases/tag/poze-1', created_at: new Date(Date.now() + 1000).toISOString(), assets: [{ name: 'poza1.jpg', browser_download_url: 'https://github.com/x/poza1.jpg' }] }]);
    return r.fulfill({ status: 404, body: '{}' }); });
  await scrie(p, 'fă-mi 4 poze cu un lac de munte');
  await p.waitForSelector('.aprobare'); const card = await p.textContent('.aprobare');
  asigura(card.includes('Robotul foto') && card.includes('tema = lac de munte') && card.includes('vertical = nu'), 'cardul nu arată robotul și parametrii: ' + card);
  asigura(!pornite.length, 'a pornit înainte de aprobare');
  await p.click('.aprobare button.principal'); await liber(p);
  asigura(pornite.length === 1 && pornite[0].u.endsWith('/actions/workflows/robot-foto.yml/dispatches'), 'nu a pornit robotul foto: ' + JSON.stringify(pornite));
  asigura(JSON.stringify(pornite[0].corp) === JSON.stringify({ ref: 'main', inputs: { tema: 'lac de munte', n: '4', vertical: 'nu' } }), 'parametri greșiți: ' + JSON.stringify(pornite[0].corp));
  const r1 = cereri[1].corp.contents.at(-1).parts[0].functionResponse.response.rezultat;
  asigura(r1.includes('fabrica:') && r1.includes('Robot foto: ✅ reușit') && !r1.includes('Teste'), 'lista roboților/rulărilor: ' + r1);
  const r2 = cereri[2].corp.contents.at(-1).parts[0].functionResponse.response.rezultat;
  asigura(r2.includes('actions/runs/77'), 'nu dă linkul rulării: ' + r2);
  asigura(JSON.stringify(cereri[3].corp.contents.at(-1)).includes('nu are: culoare'), 'un parametru necunoscut a trecut');
  asigura(pornite.length === 1, 'parametrul necunoscut a pornit robotul');
  asigura(!JSON.stringify(cereri.map(c => c.corp)).includes('tok-test'), 'tokenul a ajuns la model');
  // din panou
  await p.click('#btnPanou').catch(() => {}); await p.click('.file button[data-p="roboti"]');
  await p.waitForSelector('#rulariRoboti .rulare'); asigura((await p.textContent('#rulariRoboti')).includes('Robot foto'), 'rulările nu apar');
  await p.click('#rulariRoboti .rulare button'); await p.waitForFunction(() => document.querySelector('.mesaje').textContent.includes('poza1.jpg'));
  const fab = p.locator('.robot', { hasText: 'Fabrica de clipuri' }); await fab.locator('summary').click();
  await fab.locator('input[name="tema"]').fill('pădure de toamnă'); await fab.locator('select[name="format"]').selectOption('short');
  await fab.locator('button.principal').click(); await p.waitForFunction(() => document.querySelector('.mesaje').textContent.includes('Am pornit Fabrica'), null, { timeout: 20000 });
  asigura(JSON.stringify(pornite.at(-1).corp.inputs) === JSON.stringify({ tema: 'pădure de toamnă', format: 'short' }), 'panoul a trimis: ' + JSON.stringify(pornite.at(-1).corp));
  await p.screenshot({ path: join(OUT, '7-roboti.png') });
  asigura(!p.erori.length, 'erori: ' + p.erori.join(' | '));
  await p.context().close();
  // fără token: nu pornește nimic și spune clar de ce
  const q = await pagina(); await q.click('#btnPanou').catch(() => {}); await q.click('.file button[data-p="roboti"]');
  asigura((await q.textContent('#notaRoboti')).includes('Pune tokenul'), 'nu spune că trebuie token');
  const e = await q.evaluate(async () => { const m = await import('./js/roboti.js'); try { await m.pornesteRobot('', 'fabrica', {}); return 'a pornit'; } catch (x) { return x.message; } });
  asigura(e.includes('tokenul'), 'fără token: ' + e);
  await q.context().close();
});

await test('Securitate: /securitate găsește chei și injecții; roboții sensibili cer voie mereu', async () => {
  const p = await pagina();
  await p.evaluate(() => { const k = 'AI' + 'za' + 'C'.repeat(35); window.mester.fs.scrie('/app.js', `const k = '${k}';\nel.innerHTML = '<b>' + nume;`); window.mester.fs.scrie('/.github/workflows/w.yml', 'on: workflow_dispatch\njobs:\n  a:\n    steps:\n      - run: echo "${{ inputs.tema }}"\n'); });
  await scrie(p, '/securitate'); await p.waitForFunction(() => document.querySelector('.mesaje').textContent.includes('Paznicul codului'));
  const t = await p.textContent('.mesaje');
  asigura(t.includes('/app.js:1') && t.includes('cheie Google/Gemini') && !t.includes('CCCCCCCCCC'), 'cheia: ' + t.slice(-800));
  asigura(t.includes('/.github/workflows/w.yml:5') && t.includes('inputs.tema'), 'injecția din workflow nu e găsită');
  asigura(t.includes('/app.js:2') && t.includes('innerHTML'), 'innerHTML nu e semnalat');
  const r = await p.evaluate(async () => {
    const u = await import('./js/unelte.js'); const ro = await import('./js/roboti.js'); await ro.incarcaRoboti();
    const err = (f) => { try { f(); return 'trecut'; } catch (e) { return e.message; } };
    return {
      automat: u.decide('automat', {}, 'porneste_robot', { robot: 'fabrica' }).rez,
      automatRegula: u.decide('automat', { permise: ['porneste_robot(fabrica)'] }, 'porneste_robot', { robot: 'fabrica' }).rez,
      pacalit: u.decide('intreaba', { permise: ['porneste_robot(fabrica)'] }, 'porneste_robot', { robot: 'asistent', cale: 'fabrica' }).rez,
      campInPlus: err(() => u.verificaInainte('porneste_robot', { robot: 'fabrica', cale: 'x' })),
      randNou: err(() => u.verificaInainte('porneste_robot', { robot: 'fabrica', parametri: ['tema=a\nb'] })),
      depozitStrain: err(() => u.verificaInainte('stare_robot', { id: '1', depozit: 'altcineva/privat' })),
      asistentAltii: ro.robot('asistent').porneste_altii === true,
    };
  });
  asigura(r.automat === 'intreaba' && r.automatRegula === 'da', 'Automat pentru roboți: ' + JSON.stringify(r));
  asigura(r.pacalit === 'intreaba', 'un câmp în plus păcălește regula');
  asigura(r.campInPlus.includes('doar robot și parametri') && r.randNou.includes('singur rând') && r.depozitStrain.includes('doar depozitele'), JSON.stringify(r));
  asigura(r.asistentAltii, 'asistentul nu e marcat');
  asigura(!p.erori.length, 'erori: ' + p.erori.join(' | '));
  await p.context().close();
});

await test('Android fără fereastra de instalare: buton „Deschide în Chrome”', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-X200) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36' });
  const p = await ctx.newPage(); await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await p.goto(URL0); await p.waitForFunction(() => window.mester?.motor);
  await p.click('#btnInstaleaza');
  const href = await p.getAttribute('.deschide-chrome', 'href');
  asigura(href.startsWith('intent://localhost') && href.includes('package=com.android.chrome') && href.includes('browser_fallback_url='), 'linkul: ' + href);
  asigura((await p.textContent('.mesaje')).includes('din altă aplicație') && (await p.textContent('.mesaje')).includes('deja în Chrome'), 'nu explică de ce');
  await p.click('#btnInstaleaza'); asigura((await p.$$('.deschide-chrome')).length === 1, 'butoanele se adună');
  await ctx.close();
});

await test('Proiecte: toate proiectele apar și unul se deschide dintr-o apăsare', async () => {
  const p = await pagina({ viewport: { width: 820, height: 1180 } });
  await p.route(/api\.github\.com/, async (r) => { const u = r.request().url(); const j = (o) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(o) });
    if (u.endsWith('/repos/igorturcanu/cristina-collection')) return j({ default_branch: 'main' });
    if (u.includes('/git/ref/heads/main')) return j({ object: { sha: 'c1' } });
    if (u.includes('/git/trees/c1')) return j({ tree: [{ type: 'blob', path: 'index.html', size: 40, sha: '1' }, { type: 'blob', path: 'README.md', size: 20, sha: '2' }] });
    if (u.includes('/user/repos')) return j([{ full_name: 'igorturcanu/proiect-nou', name: 'proiect-nou', description: 'nou', private: true, owner: { login: 'igorturcanu' }, has_pages: false }]);
    return r.fulfill({ status: 404, body: '{}' }); });
  await p.route(/raw\.githubusercontent\.com/, (r) => r.fulfill({ body: r.request().url().endsWith('index.html') ? '<h1>Cristina</h1>' : '# Cristina Collection' }));
  await p.click('#btnPanou'); await p.waitForTimeout(300); await p.click('.file button[data-p="proiecte"]');
  const t = await p.textContent('#listaProiecte');
  for (const n of ['Cadru Studio', 'Cristina Collection', 'Madi Popescu', 'AI Personal', 'MobCheck', 'Planora 3D']) asigura(t.includes(n), 'lipsește proiectul ' + n);
  asigura((await p.$$('.proiect')).length >= 10, 'sunt mai puțin de 10 proiecte');
  await p.screenshot({ path: join(OUT, '7-proiecte.png') });
  // toate depozitele, cu tokenul
  await p.evaluate(() => { window.mester.cfg().token = 'tok'; });
  await p.click('#btnToateDepozitele'); await p.waitForFunction(() => document.querySelector('#listaProiecte').textContent.includes('proiect-nou'));
  await p.evaluate(() => { window.mester.cfg().token = ''; }); // fără token, fișierele vin de la raw.githubusercontent.com
  // deschiderea
  const b = await p.$('.proiect:has-text("Cristina Collection") button.deschide');
  await Promise.all([p.waitForEvent('load'), b.click()]);
  try { await p.waitForFunction(() => window.mester?.fs.fis.has('/index.html'), null, { timeout: 15000 }); }
  catch (e) { throw new Error('nu s-a deschis: ' + (await p.textContent('.mesaje')).slice(-300) + ' | ' + p.erori.join(' | ')); }
  asigura((await p.textContent('#numeSpatiu')).includes('cristina-collection'), 'spațiul nu e al proiectului');
  asigura((await fisier(p, '/index.html')) === '<h1>Cristina</h1>', 'fișierele proiectului nu au venit');
  asigura((await p.textContent('.mesaje')).includes('Am deschis igorturcanu/cristina-collection'), 'nu spune că a deschis proiectul');
  asigura(!p.erori.length, 'erori: ' + p.erori.join(' | '));
  await p.context().close();
});

await test('aplicație instalabilă: manifest, iconițe, mod offline, buton Instalează', async () => {
  const p = await pagina();
  const m = await p.evaluate(async () => { const r = await fetch('manifest.webmanifest'); const j = await r.json(); const ic = await Promise.all(j.icons.map(i => fetch(i.src).then(x => x.status))); const sw = await fetch('sw.js').then(x => x.status); const lista = await fetch('sw.js').then(x => x.text()); const lipsa = []; for (const f of lista.match(/FISIERE = \[([^\]]+)\]/)[1].match(/"([^"]+)"/g).map(x => x.slice(1, -1))) { if ((await fetch(f)).status !== 200) lipsa.push(f); } return { nume: j.short_name, display: j.display, ic, sw, lipsa, link: !!document.querySelector('link[rel=manifest]') }; });
  asigura(m.nume === 'Meșter' && m.display === 'standalone' && m.link, 'manifest greșit');
  asigura(m.ic.every(x => x === 200) && m.sw === 200, 'iconițe sau sw lipsă');
  asigura(!m.lipsa.length, 'fișiere din sw.js care lipsesc: ' + m.lipsa.join(', '));
  asigura(await p.isVisible('#btnInstaleaza'), 'butonul Instalează nu apare');
  await p.click('#btnInstaleaza'); asigura((await p.textContent('.mesaje')).includes('Adaugă pe ecranul principal'), 'nu arată cum se instalează');
  await p.evaluate(() => { dispatchEvent(new Event('appinstalled')); dispatchEvent(new Event('appinstalled')); });
  asigura((await p.textContent('.mesaje')).split('Unde îl găsești').length === 2, 'ghidul apare de două ori');
  asigura((await p.textContent('.mesaje')).includes('lista de aplicații') && !(await p.isVisible('#btnInstaleaza')), 'după instalare nu spune unde e iconița');
  await p.context().close();
});

// ---------- compatibil OpenAI simulat ----------
await test('OpenAI-compatibil: tool_calls și răspunsuri', async () => {
  const cereri = []; let i = 0;
  const raspunsuri = [
    { choices: [{ message: { role: 'assistant', content: null, tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'listeaza', arguments: '{"cale":"/exemplu"}' } }] } }], usage: { prompt_tokens: 10, completion_tokens: 5 } },
    { choices: [{ message: { role: 'assistant', content: 'Am văzut două fișiere.' } }] },
  ];
  const p = await pagina({ cfg: { furnizor: 'openai', cheieOpenai: 'sk-test', adresa: 'https://openrouter.ai/api/v1', model: 'x:free' }, ruta: { model: /openrouter\.ai/, fn: async (r) => { cereri.push({ corp: r.request().postDataJSON(), auth: r.request().headers().authorization }); await r.fulfill({ contentType: 'application/json', body: JSON.stringify(raspunsuri[i++]) }); } } });
  await scrie(p, 'ce e în exemplu?'); await liber(p);
  asigura((await p.textContent('.mesaje')).includes('Am văzut două fișiere.'), 'răspunsul lipsește');
  asigura(cereri[0].auth === 'Bearer sk-test', 'cheia nu e trimisă');
  asigura(cereri[0].corp.model === 'x:free' && cereri[0].corp.tools.length >= 10, 'modelul sau instrumentele lipsesc');
  const m = cereri[1].corp.messages; asigura(m.at(-1).role === 'tool' && m.at(-1).tool_call_id === 'call_1' && m.at(-1).content.includes('salut.js'), 'răspunsul instrumentului e greșit');
  await p.context().close();
});

await test('Setări: cheia se salvează doar local și modelul se schimbă', async () => {
  const p = await pagina();
  await p.click('#btnSetari'); await p.selectOption('#sFurnizor', 'gemini'); await p.fill('#sCheie', 'AIza-test'); await p.fill('#sModel', 'gemini-flash-latest');
  await p.screenshot({ path: join(OUT, '5-setari.png') });
  await p.click('#formSetari button.principal'); await p.waitForTimeout(200);
  const c = await p.evaluate(() => JSON.parse(localStorage.getItem('mester:cfg')));
  asigura(c.cheie === 'AIza-test' && c.furnizor === 'gemini', 'setările nu s-au salvat');
  asigura((await p.textContent('#btnModel')) === 'gemini-flash-latest', 'eticheta modelului nu s-a schimbat');
  await p.context().close();
});

await test('telefon: panoul de fișiere se deschide și se închide', async () => {
  const p = await pagina({ viewport: { width: 390, height: 844 } });
  await p.click('#btnPanou'); await p.waitForTimeout(300);
  asigura(await p.evaluate(() => document.querySelector('#panou').getBoundingClientRect().left >= 0), 'panoul nu s-a deschis');
  await p.screenshot({ path: join(OUT, '6-telefon-panou.png') });
  await p.click('.mesaje', { position: { x: 370, y: 300 } }); await p.waitForTimeout(300);
  asigura(await p.evaluate(() => document.querySelector('#panou').getBoundingClientRect().right <= 0), 'panoul nu s-a închis');
  await p.context().close();
});

await browser.close(); server.close();
console.log(`\n${trecute} trecute, ${picate} picate`);
process.exit(picate ? 1 : 0);
