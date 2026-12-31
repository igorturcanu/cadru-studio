// Robotul Arhitect, fără ecran: din dimensiuni face casa în Planora, planșa 3D și video de prezentare.
//   node randare-3d/tools/arhitect.mjs --cerere "casă 140 mp, 3 dormitoare, 2 băi, cu etaj și garaj" --iesire casa/
//   node randare-3d/tools/arhitect.mjs --cerere "10x12, 3 dormitoare" --video --secunde 60 --latime 1280 --inaltime 720
// Iese: plan.json (camerele cu dimensiuni), plansa-3d.jpg (exterior față/spate, izometric pe niveluri, plan, etaje
// desfăcute), proiect.planora.json (se deschide în Planora) și, cu --video, prezentare.mp4 (fără sunet; muzica o pune
// tools/arhitect.py). Totul gratuit și local. Nevoie: npm i --no-save playwright && npx playwright install chromium, ffmpeg.
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true); };
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(arg('iesire', 'arhitect-iesire'));
const cerere = String(arg('cerere', 'casă 120 mp, 3 dormitoare, 2 băi'));
const W = +arg('latime', 1280), H = +arg('inaltime', 720), FPS = +arg('fps', 24), SEC = +arg('secunde', 0), MOSTRE = +arg('mostre', 6);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary' };

await mkdir(OUT, { recursive: true });
const server = createServer(async (req, res) => {
  let p;
  try { p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, ''); } catch { res.writeHead(400); res.end(); return; }
  if (p.split(/[/\\]/).includes('..')) { res.writeHead(403); res.end(); return; }
  try { const b = await readFile(join(ROOT, p || 'index.html')); res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }); res.end(b); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
let cod = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 850 } });
  const erori = [];
  page.on('pageerror', (e) => erori.push(e.message));
  await page.goto(`${base}/editor.html?lang=ro`, { waitUntil: 'networkidle', timeout: 90000 });
  await page.waitForFunction(() => window.planora && window.planora.arhitect, null, { timeout: 60000 });
  const rez = await page.evaluate((c) => window.planora.arhitect(c), cerere);
  const plan = await page.evaluate((c) => window.planora.planCasa(c), cerere);
  await writeFile(join(OUT, 'plan.json'), JSON.stringify({ cerere, ...rez, plan }, null, 1));
  await writeFile(join(OUT, 'proiect.planora.json'), JSON.stringify(await page.evaluate(() => window.planora.project)));
  console.log(`✓ ${rez.nume} (${rez.W} × ${rez.D} m)`);
  for (const a of rez.avertizari) console.log('  ⚠ ' + a);
  await page.waitForTimeout(800);
  console.log('… planșa 3D');
  const url = await page.evaluate(async (s) => (await window.planora.planse3D(null, { width: 2000, samples: s })).toDataURL('image/jpeg', 0.92), MOSTRE);
  await writeFile(join(OUT, 'plansa-3d.jpg'), Buffer.from(url.split(',')[1], 'base64'));
  console.log('✓ plansa-3d.jpg');
  if (arg('video', false)) {
    const info = await page.evaluate((o) => window.planora.prezentare.pregateste(o), { W, H, fps: FPS, secunde: SEC || undefined });
    console.log(`… video: ${info.cadre} cadre, ${info.secunde.toFixed(0)} s`);
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '19', '-preset', 'medium', '-movflags', '+faststart', join(OUT, 'prezentare.mp4')], { stdio: ['pipe', 'inherit', 'inherit'] });
    const gata = new Promise((r, j) => { ff.on('error', (e) => j(new Error('ffmpeg nu pornește (' + e.code + '); instalează ffmpeg'))); ff.on('close', (c) => (c ? j(new Error('ffmpeg ' + c)) : r())); });
    ff.stdin.on('error', () => {});   // dacă ffmpeg cade, eroarea vine din „gata”
    for (let i = 0; i < info.cadre; i++) {
      const u = await page.evaluate((k) => window.planora.prezentare.cadru(k, 0.92), i);
      if (!ff.stdin.write(Buffer.from(u.split(',')[1], 'base64'))) await new Promise((r) => ff.stdin.once('drain', r));
      if (i % (FPS * 5) === 0) process.stdout.write(`\r  ${Math.round(i / info.cadre * 100)}%`);
    }
    ff.stdin.end(); await gata;
    await page.evaluate(() => window.planora.prezentare.termina());
    console.log('\r✓ prezentare.mp4      ');
  }
  if (erori.length) { console.log('Erori în pagină:', erori.join(' | ')); cod = 1; }
} catch (e) { console.error('✗', e.message); cod = 1; }
await browser.close(); server.close();
process.exit(cod);
