// Cadru Studio driver: serves index.html locally, drives it with headless Chromium,
// mocks the external APIs (Openverse, Google sign-in, YouTube upload) and saves screenshots.
// Usage (from repo root): node .claude/skills/run-cadru-studio/driver.cjs [smoke|create|export|publish|videos|videoai|agenti|galerie|aprobare|montajpro|all]
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '../../..');
const OUT = path.join(ROOT, '.claude/skills/run-cadru-studio/shots');
const flow = process.argv[2] || 'all';
fs.mkdirSync(OUT, { recursive: true });

const srv = http.createServer((q, r) => {
  const f = path.join(ROOT, decodeURIComponent(q.url.split(/[?#]/)[0]).replace(/\/$/, '/index.html'));
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
});

(async () => {
  await new Promise(res => srv.listen(0, '127.0.0.1', res));
  const URL0 = `http://127.0.0.1:${srv.address().port}/`;
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1366, height: 900 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push('pageerror: ' + e.message));
  const downloads = []; p.on('download', d => downloads.push(d.suggestedFilename()));
  const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'Location, Range' };
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mN8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const bigPng = Buffer.concat([png, Buffer.alloc(4000)]); // app rejects blobs < 2 KB
  await p.route('https://api.openverse.org/**', r => {
    const u = r.request().url();
    if (u.includes('/images/?')) { const q = new URL(u).searchParams.get('q');
      return r.fulfill({ headers: CORS, json: { results: Array.from({ length: 6 }, (_, i) => ({ id: q + i, url: `https://img.mock/${i}.png`, title: `${q} ${i}`, creator: 'Autor ' + i, license: 'by', license_version: '4.0', foreign_landing_url: 'https://example.org/' + i })) } }); }
    if (u.includes('/audio/?')) return r.fulfill({ headers: CORS, json: { results: [{ id: 'a1', url: 'https://aud.mock/m.mp3', title: 'Melodie test', creator: 'Compozitor', license: 'cc0', duration: 120000 }] } });
    r.fulfill({ status: 404 });
  });
  await p.route('https://img.mock/**', r => r.fulfill({ headers: CORS, contentType: 'image/png', body: bigPng }));
  await p.route('https://aud.mock/**', r => r.fulfill({ headers: CORS, contentType: 'audio/mpeg', body: Buffer.alloc(5000, 1) }));
  await p.addInitScript(() => { window.google = { accounts: { oauth2: { initTokenClient: o => ({ requestAccessToken: () => setTimeout(() => o.callback({ access_token: 'mock', expires_in: 3600 }), 30) }) } } }; });
  await p.route('https://www.googleapis.com/**', r => { const q = r.request();
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
    if (q.url().includes('thumbnails')) return r.fulfill({ headers: CORS, json: {} });
    if (q.method() === 'POST') return r.fulfill({ headers: { ...CORS, Location: 'https://www.googleapis.com/upload/mock-session' }, body: '' });
    return r.fulfill({ headers: CORS, json: { id: 'MOCKID' } }); });

  const shot = async n => { const f = path.join(OUT, n + '.png'); await p.screenshot({ path: f }); console.log('screenshot', f); };
  const go = async h => { await p.goto(URL0 + '#' + h); await p.waitForSelector('#v-' + h + ':not([hidden])'); await p.waitForTimeout(400); };

  if (flow === 'smoke' || flow === 'all') {
    for (const v of ['creeaza', 'agenti', 'montaj', 'scenarii', 'miniaturi', 'proiecte', 'publica', 'videoai', 'ai', 'ghid']) { await go(v); await shot('tab-' + v); }
  }
  if (flow === 'create' || flow === 'export' || flow === 'all') {
    await go('creeaza');
    await p.fill('#script', 'Delta Dunării este un loc magic. Păsările zboară peste ape. Pescarii pleacă dimineața. Seara totul devine liniștit.');
    await p.click('#btnSplitLocal');
    await p.click('#optMusic'); await p.click('#genres [data-q]'); await p.waitForSelector('[data-addm="0"]', { timeout: 15000 }); await p.click('[data-addm="0"]');
    await p.waitForTimeout(500);
    await p.click('#btnToEditor'); await p.waitForFunction(() => location.hash === '#montaj', null, { timeout: 30000 });
    await p.waitForTimeout(600); await shot('create-montaj');
    console.log('credits:\n' + await p.inputValue('#creditsOut'));
  }
  if (flow === 'export' || flow === 'all') {
    await p.click('#btnExport'); await p.waitForFunction(() => document.querySelector('#mTitle').textContent === 'Video gata', null, { timeout: 120000 });
    await shot('export-done'); console.log('export:', await p.textContent('#mText'));
    await p.click('#mCancel');
  }
  if (flow === 'publish' || flow === 'all') {
    await go('publica');
    await p.fill('#ytClient', 'mock.apps.googleusercontent.com'); await p.dispatchEvent('#ytClient', 'change');
    await p.setInputFiles('#ytFile', { name: 'v.webm', mimeType: 'video/webm', buffer: Buffer.alloc(2000000, 7) });
    await p.click('#ytGo'); await p.waitForFunction(() => /Gata|refuzat|Nu am/.test(document.querySelector('#ytNote').textContent), null, { timeout: 20000 });
    await shot('publish'); console.log('publish:', await p.textContent('#ytNote'));
  }
  if (flow === 'videos' || flow === 'all') {
    if (flow === 'videos') { await go('creeaza'); await p.fill('#script', 'Un test scurt pentru biblioteca de video.'); await p.click('#optImg'); await p.click('#btnToEditor'); await p.waitForFunction(() => location.hash === '#montaj');
      await p.click('#btnExport'); await p.waitForFunction(() => document.querySelector('#mTitle').textContent === 'Video gata', null, { timeout: 120000 }); await p.click('#mCancel'); }
    await go('videoclipuri');
    await p.setInputFiles('#vidFile', path.join(ROOT, 'media/relaxant-mostra-2min.mp4'));
    await p.waitForFunction(() => document.querySelectorAll('#vidGrid .pcard').length >= 2, null, { timeout: 30000 });
    await p.waitForSelector('#vidStudio .pcard'); await p.waitForTimeout(500); await shot('videos');
    console.log('videos:', await p.$$eval('#vidGrid .pcard b, #vidStudio .pcard b', e => e.map(x => x.textContent)));
    await p.click('[data-splay="0"]'); await p.waitForTimeout(1500); await shot('videos-player'); await p.click('#vpClose');
  }
  if (flow === 'videoai' || flow === 'all') {
    // Video AI 4K: mocks the fal.ai queue (submit -> status -> result) and the result CDN; uses a 3 s test clip.
    const clip = path.join(OUT, 'xai-clip.mp4');
    if (!fs.existsSync(clip)) require('child_process').execSync(`ffmpeg -y -loglevel error -f lavfi -i testsrc2=size=1280x720:rate=30 -f lavfi -i sine=f=440 -t 3 -c:v libx264 -pix_fmt yuv420p -c:a aac -shortest "${clip}"`);
    const sent = [];
    await p.route('https://fal.ai/api/openapi/**', r => { const ep = new URL(r.request().url()).searchParams.get('endpoint_id');
      if (!ep.includes('kling')) return r.fulfill({ status: 404, headers: CORS, body: '' });
      return r.fulfill({ headers: CORS, json: { paths: { ['/' + ep]: { post: { requestBody: { content: { 'application/json': { schema: { $ref: '#/components/schemas/KIn' } } } } } } },
        components: { schemas: { KIn: { properties: { prompt: {}, duration: { enum: ['3', '5', '8', '10', '15'], default: '5' }, aspect_ratio: { enum: ['16:9', '9:16', '1:1'] }, generate_audio: {}, start_image_url: {} } } } } } }); });
    await p.route('https://queue.fal.run/**', r => { const q = r.request(), u = q.url();
      if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
      if (q.headers()['authorization'] !== 'Key test-key-1234567890abcdef:secret') return r.fulfill({ status: 401, headers: CORS, json: { detail: 'bad key' } });
      if (q.method() === 'POST') { const ep = u.replace('https://queue.fal.run/', ''); sent.push({ ep, body: q.postDataJSON() }); const id = 'req' + sent.length;
        return r.fulfill({ headers: CORS, json: { request_id: id, status_url: `https://queue.fal.run/${ep}/requests/${id}/status`, response_url: `https://queue.fal.run/${ep}/requests/${id}` } }); }
      if (u.includes('/status')) return r.fulfill({ headers: CORS, json: { status: 'COMPLETED' } });
      return r.fulfill({ headers: CORS, json: { video: { url: 'https://vid.mock/clip.mp4' } } }); });
    await p.route('https://vid.mock/**', r => r.fulfill({ headers: CORS, contentType: 'video/mp4', body: fs.readFileSync(clip) }));
    await p.route('https://api.groq.com/**', r => { if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
      const scenes = [1, 2, 3].map(i => ({ title: 'Scena test ' + i, camera: 'dronă lentă', duration: 6, prompt: 'A young wizard in a green cloak walks through an ancient forest, slow drone fly-over, shot ' + i }));
      const meta = { title: 'Poarta de piatră și orașul dragonilor', description: 'Un film scurt făcut cu AI.', tags: ['ai', 'fantasy'] };
      const isMeta = (r.request().postData() || '').includes('YouTube metadata');
      return r.fulfill({ headers: CORS, json: { choices: [{ message: { content: JSON.stringify(isMeta ? meta : scenes) }, finish_reason: 'stop' }] } }); });
    await go('videoai'); await p.evaluate(() => localStorage.setItem('cadru-groq-key', 'gsk_' + 'x'.repeat(30))); await p.reload(); await p.waitForSelector('#v-videoai:not([hidden])');
    await shot('videoai');
    await p.fill('#xKey', 'test-key-1234567890abcdef:secret'); await p.click('#xKeySave');
    // Totul automat: idee -> 3 scene -> 3 clipuri -> timeline -> muzică -> titlu -> export 4K pornit singur
    await p.selectOption('#aN', '3'); await p.click('#aGo');
    await p.waitForFunction(() => location.hash === '#montaj', null, { timeout: 60000 });
    await p.waitForFunction(() => document.querySelector('#mTitle').textContent === 'Video gata', null, { timeout: 120000 }); await p.waitForTimeout(1500);
    const adim = await p.evaluate(() => { const v = document.querySelector('#mVideo'); return v.videoWidth + 'x' + v.videoHeight + ' ' + v.duration.toFixed(1) + 's'; });
    console.log('auto export:', adim, '| title:', await p.inputValue('#vTitle'), '| sent:', sent.map(x => x.ep.split('/').pop()).join(','));
    await shot('auto-export'); await p.click('#mCancel'); await go('videoai'); await p.locator('#aSteps').scrollIntoViewIfNeeded(); await shot('auto-steps');
    console.log('auto steps:', (await p.textContent('#aSteps')).replace(/\s+/g, ' '));
    // 10 minute în buclă, fără export automat
    await p.selectOption('#aLen', '600'); await p.uncheck('#aExport'); await p.selectOption('#aMusic', ''); await p.click('#aGo');
    await p.waitForFunction(() => /Export 4K/.test(document.querySelector('#aSteps').textContent) && !document.querySelector('#aGo').disabled, null, { timeout: 60000 });
    console.log('auto 10 min:', (await p.textContent('#aSteps')).match(/repetate[^✓○–✕]*/)?.[0]);
    sent.length = 0;
    await p.selectOption('#dN', '3'); await p.click('#dGo'); await p.waitForFunction(() => /scene gata/.test(document.querySelector('#dNote').textContent), null, { timeout: 10000 });
    console.log('director:', await p.textContent('#dNote')); await p.locator('#dScenes').scrollIntoViewIfNeeded(); await shot('videoai-director');
    // ComfyUI local (MiniMax H3 / Wan): workflow API cu {{PROMPT}}, mock pe 127.0.0.1:8188
    let comfyBody = null, musicBody = null;
    await p.route('http://127.0.0.1:8188/**', r => { const q = r.request(), u = new URL(q.url());
      if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
      if (u.pathname === '/system_stats') return r.fulfill({ headers: CORS, json: { system: { comfyui_version: '0.31.0' }, devices: [{ name: 'RTX 4090', vram_total: 25757220864 }] } });
      if (u.pathname === '/prompt') { const b = q.postDataJSON(); if (JSON.stringify(b).includes('SaveAudio')) { musicBody = b; return r.fulfill({ headers: CORS, json: { prompt_id: 'm1' } }); } comfyBody = b; return r.fulfill({ headers: CORS, json: { prompt_id: 'p1' } }); }
      if (u.pathname === '/history/m1') return r.fulfill({ headers: CORS, json: { m1: { outputs: { 5: { audio: [{ filename: 'ace_00001.mp3', subfolder: 'audio', type: 'output' }] } }, status: { completed: true, status_str: 'success' } } } });
      if (u.pathname === '/view' && u.searchParams.get('filename').endsWith('.mp3')) return r.fulfill({ headers: CORS, contentType: 'audio/mpeg', body: Buffer.alloc(6000, 1) });
      if (u.pathname === '/history/p1') return r.fulfill({ headers: CORS, json: { p1: { outputs: { 9: { gifs: [{ filename: 'h3_00001.mp4', subfolder: '', type: 'output' }] } }, status: { completed: true, status_str: 'success' } } } });
      if (u.pathname === '/view') return r.fulfill({ headers: CORS, contentType: 'video/mp4', body: fs.readFileSync(clip) });
      r.fulfill({ status: 404, headers: CORS }); });
    await p.selectOption('#xModel', 'comfy'); await p.click('#cTest'); await p.waitForFunction(() => /Legătura merge/.test(document.querySelector('#cNote').textContent));
    console.log('comfy test:', await p.textContent('#cNote'));
    const wf = { 3: { class_type: 'KSampler', inputs: { seed: 1, steps: 20 } }, 6: { class_type: 'CLIPTextEncode', inputs: { text: '{{PROMPT}}' }, _meta: { title: 'Positive' } }, 9: { class_type: 'SaveVideo', inputs: {} } };
    await p.setInputFiles('#cWf', { name: 'h3_api.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(wf)) });
    await p.fill('#xPrompt', 'A red dragon flies over a floating city, slow orbit shot'); await p.click('#xGo');
    await p.waitForFunction(() => /Local/.test(document.querySelector('#xJobs .step b').textContent) && /Gata/.test(document.querySelector('#xJobs .step').textContent), null, { timeout: 20000 });
    console.log('comfy sent:', comfyBody.prompt[6].inputs.text, '| seed changed:', comfyBody.prompt[3].inputs.seed !== 1);
    const mwf = { 1: { class_type: 'TextEncodeAceStepAudio', inputs: { tags: '{{PROMPT}}', lyrics: '[instrumental]' } }, 2: { class_type: 'EmptyAceStepLatentAudio', inputs: { seconds: '{{SECONDS}}' } }, 5: { class_type: 'SaveAudio', inputs: {} } };
    await p.setInputFiles('#cWfM', { name: 'ace_api.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(mwf)) });
    await p.locator('#cBox').scrollIntoViewIfNeeded(); await shot('videoai-comfy');
    // Totul automat cu tot local: clipuri ComfyUI + muzică ACE-Step
    await p.selectOption('#aModel', 'comfy'); await p.selectOption('#aMusic', 'local'); await p.selectOption('#aLen', '0'); await p.click('#aGo');
    await p.waitForFunction(() => /Export 4K/.test(document.querySelector('#aSteps').textContent) && !document.querySelector('#aGo').disabled, null, { timeout: 60000 });
    console.log('auto local:', (await p.textContent('#aSteps')).replace(/\s+/g, ' '), '| music seconds:', musicBody?.prompt[2].inputs.seconds, '| tags:', musicBody?.prompt[1].inputs.tags.slice(0, 30));
    await p.selectOption('#xModel', 'kling'); await p.waitForTimeout(500);
    console.log('kling durations (from mocked schema):', await p.$$eval('#xDur option', o => o.map(x => x.value)));
    const still = path.join(OUT, 'xai-still.jpg');
    if (!fs.existsSync(still)) require('child_process').execSync(`ffmpeg -y -loglevel error -f lavfi -i testsrc2=size=640x360 -frames:v 1 "${still}"`);
    await p.setInputFiles('#xImg', still); await p.waitForFunction(() => /640×360/.test(document.querySelector('#xImgName').textContent));
    console.log('endpoint with image:', await p.inputValue('#xEndpoint'));
    await p.click('#xGo');
    await p.waitForSelector('[data-xtl="0"]', { timeout: 20000 });
    console.log('sent:', JSON.stringify(sent.map(s => ({ ep: s.ep, keys: Object.keys(s.body), duration: s.body.duration, img: (s.body.start_image_url || '').slice(0, 22) }))));
    await p.click('[data-dgen="0"]'); await p.waitForFunction(() => /Scena 1/.test(document.querySelector('#xJobs').textContent), null, { timeout: 20000 });
    console.log('director scene sent:', JSON.stringify({ ep: sent[1].ep, duration: sent[1].body.duration, prompt: sent[1].body.prompt.slice(0, 40) }));
    await p.waitForSelector('[data-xai="0"]', { timeout: 20000 });
    await p.click('[data-xai="0"]'); await p.waitForFunction(() => document.querySelectorAll('[data-xtl]').length >= 2, null, { timeout: 20000 });
    console.log('upscale body:', JSON.stringify(sent[2]));
    await p.click('[data-xup="1"]'); await p.waitForFunction(() => /Gata: 3840×2160/.test(document.querySelector("#xJobs").textContent), null, { timeout: 30000 });
    await shot('videoai-jobs'); console.log('jobs:', await p.$$eval('#xJobs .step .note', e => e.map(x => x.textContent).filter(t => /Gata|Eroare|4K/.test(t))));
    await p.click('[data-xtl="0"]');
    await p.selectOption('#quality', '2160'); await go('montaj'); console.log('quality:', await p.inputValue('#quality'), await p.inputValue('#format'));
    await p.click('#btnExport'); await p.waitForFunction(() => document.querySelector('#mTitle').textContent !== 'Video gata');
    await p.waitForFunction(() => document.querySelector('#mTitle').textContent === 'Video gata', null, { timeout: 120000 });
    await p.waitForTimeout(1500); const vdim = await p.evaluate(() => new Promise(res => { const v = document.querySelector('#mVideo'); const f = () => res(v.videoWidth + 'x' + v.videoHeight); v.readyState >= 1 ? f() : v.addEventListener('loadedmetadata', f); }));
    console.log('4K export:', vdim, await p.textContent('#mText')); await shot('videoai-export'); await p.click('#mCancel');
  }
  if (flow === 'agenti' || flow === 'all') {
    // Echipa de agenți: Groq mock (răspunde după rolul din prompt), poze Openverse mock cu imagini reale făcute cu ffmpeg.
    const { execFileSync } = require('child_process'); const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'ag-'));
    // prima poză e un gradient neclar (agentul de scenă trebuie s-o respingă singur), restul sunt poze detaliate
    const blurry = (() => { const f = path.join(tmp, 'g.jpg'); execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'gradients=s=1280x720:seed=3', '-frames:v', '1', '-y', f]); return fs.readFileSync(f); })();
    const imgs = [0, 1, 2, 3, 4, 5, 6, 7].map(i => { const f = path.join(tmp, i + '.jpg'); execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=1280x720', '-vf', `hue=h=${i * 45}:s=1.4,rotate=${i * 0.4},noise=alls=35:allf=u`, '-frames:v', '1', '-y', f]); return fs.readFileSync(f); });
    await p.route('https://img.mock/**', r => { const k = ++imgN; r.fulfill({ headers: CORS, contentType: 'image/jpeg', body: k === 1 ? blurry : imgs[k % imgs.length] }); });
    // muzica: prima piesă e aproape mută (Controlorul trebuie s-o prindă), a doua e bună
    const tone = (n, vol) => { const f = path.join(tmp, n + '.mp3'); execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=f=330:d=20', '-af', `volume=${vol}`, '-y', f]); return fs.readFileSync(f); };
    const mp3 = { quiet: tone('quiet', '-62dB'), ok: tone('ok', '-8dB') };
    await p.route('https://api.openverse.org/**', r => { const u = r.request().url(); if (!u.includes('/audio/?')) return r.fallback();
      r.fulfill({ headers: CORS, json: { results: [{ id: 'a1', url: 'https://aud.mock/quiet.mp3', title: 'Piesa prea încet', creator: 'Test', license: 'cc0' }, { id: 'a2', url: 'https://aud.mock/ok.mp3', title: 'Piesa bună', creator: 'Test', license: 'cc0' }] } }); });
    await p.route('https://aud.mock/**', r => r.fulfill({ headers: CORS, contentType: 'audio/mpeg', body: r.request().url().includes('quiet') ? mp3.quiet : mp3.ok }));
    const asked = []; let imgN = 0;
    await p.route('https://api.groq.com/**', r => { const q = r.request(); if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
      const pr = q.postDataJSON().messages[0].content; let c = 'ok';
      const role = /scenaristul/.test(pr) ? 'scenarist' : /film director/.test(pr) ? 'regizor' : /casting/.test(pr) ? 'casting' : /designerul/.test(pr) ? 'locatii' : /colourist/.test(pr) ? 'colorist' : /music supervisor/.test(pr) ? 'muzica' : /YouTube metadata/.test(pr) ? 'publicare' : /thumbnail/.test(pr) ? 'miniaturi' : 'altul';
      asked.push(role + (/Notele regizorului/.test(pr) ? '+nota' : ''));
      if (role === 'scenarist') c = 'Ana urcă în pod.\n\nGăsește aparatul.\n\nPrima poză: iarna.\n\nA doua: vara.\n\nBunica tânără.\n\nFotografia de familie.';
      if (role === 'regizor') c = JSON.stringify(['Podul', 'Aparatul', 'Iarna', 'Vara', 'Bunica', 'Familia'].map((t, i) => ({ title: t, text: 'Textul scenei ' + (i + 1) + '.', camera: i % 2 ? 'panoramare' : 'apropiere lentă', duration: 5, prompt: 'Scene ' + (i + 1) + ' prompt', kw: 'attic ' + i })));
      if (role === 'casting') c = /Notele regizorului/.test(pr) ? 'Ana, 9 ani, pulover ROȘU, codițe.\nBunica, 70 de ani, ochelari rotunzi.' : 'Ana, 9 ani, pulover galben, codițe.\nBunica, 70 de ani, ochelari rotunzi.';
      if (role === 'locatii') c = 'Podul bunicii: grinzi de lemn, praf în lumină.';
      if (role === 'colorist') c = '{"look":"decolorat","palette":"Pastel cald, ca o fotografie veche."}';
      if (role === 'muzica') c = '{"query":"nostalgic piano"}';
      if (role === 'miniaturi') c = '{"text":"Aparatul bunicii"}';
      if (role === 'publicare') c = '{"title":"Aparatul de fotografiat al bunicii","description":"O poveste scurtă.\\n\\n#film #ai #familie","tags":["film scurt","bunica","amintiri"]}';
      r.fulfill({ headers: CORS, json: { choices: [{ message: { content: c }, finish_reason: 'stop' }] } }); });
    await p.goto(URL0 + '#agenti'); await p.evaluate(() => { localStorage.setItem('cadru-groq-key', 'gsk_' + 'x'.repeat(40)); localStorage.removeItem('cadru-echipa'); });
    await p.reload(); await p.waitForSelector('#v-agenti:not([hidden])'); await p.waitForFunction(() => /Groq/.test(document.querySelector('#agAi').textContent), null, { timeout: 5000 });
    console.log('ai:', await p.textContent('#agAi'), '| crew:', await p.locator('#agCrew .agent').count());
    await p.click('#agGo');
    await p.waitForFunction(() => !document.querySelector('#agGo').disabled && /Gata!|problemă/.test(document.querySelector('#agNote').textContent), null, { timeout: 90000 });
    console.log('note:', await p.textContent('#agNote')); console.log('asked:', asked.join(','));
    console.log('memorie personaje:', await p.inputValue('#agMemPers'));
    const qc = p.locator('.agent', { hasText: 'Controlor de calitate' }).first();
    console.log('controlor:\n' + await qc.locator('.out').textContent());
    console.log('departamente:', (await p.locator('.agdep b').allTextContents()).join(', '));
    await qc.scrollIntoViewIfNeeded(); await shot('agenti-controlor');
    await qc.locator('[data-agfix]').click();
    await p.waitForFunction(() => !document.querySelector('#agGo').disabled && /Gata!/.test(document.querySelector('#agNote').textContent), null, { timeout: 90000 });
    console.log('după „Refă ce a picat”:', (await qc.locator('.out').textContent()).split('\n').filter(l => /Scor|Sunet/.test(l)).join(' | '));
    await p.waitForTimeout(400); await shot('agenti-echipa');
    await p.locator('#agSb').scrollIntoViewIfNeeded(); await shot('agenti-storyboard');
    // notă pentru Casting: se reface, iar agenții care depind de el sunt marcați „de refăcut” și refac
    asked.length = 0;
    const cast = p.locator('.agent', { hasText: 'Casting' }).first();
    await cast.locator('[data-agnotebtn]').click(); await cast.locator('textarea').fill('Puloverul Anei să fie roșu.'); await cast.locator('[data-agsend]').click();
    await p.waitForFunction(() => !document.querySelector('#agGo').disabled && /Gata!/.test(document.querySelector('#agNote').textContent), null, { timeout: 90000 });
    console.log('după notă, întrebați:', asked.join(','), '| memorie:', (await p.inputValue('#agMemPers')).split('\n')[0]);
    console.log('log:', (await p.locator('#agLog .m').allTextContents()).filter(t => /Refaceți/.test(t)).join(' | '));
    await go('proiecte'); console.log('proiecte:', (await p.textContent('#v-proiecte')).includes('Aparatul de fotografiat') ? 'salvat de Arhivar' : 'LIPSĂ');
    await go('montaj'); await p.waitForTimeout(500); console.log('timeline:', (await p.textContent('.tl')).replace(/\s+/g, ' ').slice(0, 200)); await shot('agenti-montaj');
    await p.locator('.tl', { hasText: 'Textul scenei 2.' }).getByText('Textul scenei 2.').first().click(); await p.waitForTimeout(500);
    console.log('inspector efect:', await p.locator('#iFilter option:checked').textContent(), '|', await p.locator('#iMove option:checked').textContent(), '|', await p.locator('#iTrans option:checked').textContent()); await shot('agenti-efect');
    // fișierul exportat e verificat (rezoluție, durată, sunet)
    await p.selectOption('#quality', '720'); await p.click('#btnExport'); await p.waitForFunction(() => /Control calitate/.test(document.querySelector('#mText').textContent), null, { timeout: 120000 });
    console.log('export verificat:', await p.textContent('#mText')); await p.click('#mCancel');
    // tema zilei din fabrică
    await go('agenti'); await p.click('#agFab'); await p.waitForTimeout(600); console.log('fabrica:', await p.textContent('#agNote'), '|', await p.inputValue('#agIdea'));
    // mod cu aprobare: agentul așteaptă „✓ Aprobă”
    await go('agenti'); await p.click('#agReset'); await p.check('#agApprove'); await p.click('#agGo');
    await p.waitForSelector('[data-agok]', { timeout: 10000 }); console.log('aprobare:', await p.locator('.pill.astept').count(), 'așteaptă'); await p.click('[data-agok]');
    await p.waitForTimeout(300); await p.click('#agStop'); await p.waitForFunction(() => !document.querySelector('#agGo').disabled, null, { timeout: 15000 }); console.log('stop:', await p.textContent('#agNote'));
  }
  if (flow === 'montajpro' || flow === 'all') {
    // Asistentul de montaj (tehnici ca în CapCut): film + melodie de 120 BPM, apoi comenzi scrise
    const { execFileSync } = require('child_process'); const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'mp-'));
    execFileSync('ffmpeg', ['-v','error','-y','-f','lavfi','-i','sine=f=1000:d=0.05,apad=pad_dur=0.45','-t','0.5', path.join(tmp,'b.wav')]);
    execFileSync('ffmpeg', ['-v','error','-y','-stream_loop','59','-i',path.join(tmp,'b.wav'),'-t','30',path.join(tmp,'ritm120.wav')]);
    execFileSync('ffmpeg', ['-v','error','-y','-f','lavfi','-i','testsrc2=s=640x360:r=25','-f','lavfi','-i','sine=f=300','-t','8','-pix_fmt','yuv420p','-shortest',path.join(tmp,'film.mp4')]);
    await go('montaj');
    await p.setInputFiles('#file', [path.join(tmp,'film.mp4'), path.join(tmp,'ritm120.wav')]);
    // ev: rulează o funcție scrisă ca text, cu S, dur, startOf, op, setT, renderInspector la îndemână
    const ev = body => p.evaluate(b => { const { S, dur, startOf, op, setT, renderInspector } = window.cadruMontaj; return new Function('S','dur','startOf','op','setT','renderInspector', b)(S, dur, startOf, op, setT, renderInspector); }, body);
    await p.waitForSelector('[data-a="add"]'); await p.click('[data-a="add"]'); await p.click('[data-a="add"]');
    await p.waitForFunction(() => { const { S } = window.cadruMontaj; return S.clips.some(c => c.kind === 'video') && S.audio.muzica && S.media.find(m => m.kind === 'video')?.duration > 0; }, null, { timeout: 15000 });
    const as = async t => { await p.fill('#asText', t); await p.click('#asGo'); await p.waitForFunction(() => !document.querySelector('#asGo').disabled && !/Lucrez/.test(document.querySelector('#asOut').textContent)); return p.textContent('#asOut'); };
    console.log('montajpro viteză:', await as('viteză 2x'), '→', await ev("return S.clips.filter(c => c.kind === 'video').map(c => c.speed + '× ' + dur(c).toFixed(1) + 's')"));
    console.log('montajpro ritm:', await as('pune pe ritm'), '→ bătaie', await ev('return S.beat?.toFixed(3)'), await ev('return S.clips.map(c => dur(c).toFixed(2))'));
    console.log('montajpro multe:', await as('fă cârlig, apoi whoosh la treceri. text pop'));
    console.log('montajpro clip1:', await ev('const c = S.clips[0]; return [dur(c).toFixed(1), c.move, c.sfx, c.tanim]'), await ev("return S.clips.map(c => c.sfx || '-')"));
    await ev("const c = S.clips.find(x => x.kind === 'video'); S.sel = c.id; setT(startOf(c) + 1);");
    console.log('montajpro îngheață:', await as('îngheață'), await ev("return S.clips.map(c => c.kind + (c.freeze ? '❄' : '') + ':' + dur(c).toFixed(1))"));
    console.log('montajpro necunoscut:', await as('fă-l frumos'));
    // subtitrări din voce: Groq Whisper mock-uit (verbose_json cu cuvinte), pe sunetul filmului
    let cerereGroq = null;
    await p.route('https://api.groq.com/openai/v1/audio/transcriptions', async r => { cerereGroq = r.request().postDataBuffer()?.length || 0;
      r.fulfill({ headers: CORS, json: { text: 'x', segments: [{ start: 0.2, end: 3.6, text: 'Bun venit pe canal, azi vedem cum se face un montaj rapid' }],
        words: 'Bun venit pe canal, azi vedem cum se face un montaj rapid'.split(' ').map((w, i) => ({ word: w, start: 0.2 + i * 0.3, end: 0.45 + i * 0.3 })) } }); });
    await p.evaluate(() => localStorage.setItem('cadru-groq-key', 'gsk_test'));
    const rs = await as('subtitrări automate'); console.log('montajpro subtitrări:', rs, '| trimis la Groq:', cerereGroq, 'octeți', await ev("return S.subs.map(s => s.t0.toFixed(2) + '–' + s.t1.toFixed(2) + ' ' + s.text)"));
    await ev("setT(S.subs[0].t0 + 0.5)"); await p.waitForTimeout(300); await (await p.$('#cv, .screen canvas')).screenshot({ path: path.join(OUT, 'subtitrari.png') });
    const dl = p.waitForEvent('download', { timeout: 8000 }).catch(() => null);
    console.log('montajpro pachet:', await as('pachet pentru CapCut'));
    const z = await dl; if (z){ const f = path.join(tmp, 'pachet.zip'); await z.saveAs(f); console.log('montajpro zip:', execFileSync('unzip', ['-l', f]).toString().split('\n').filter(l => /media|txt|srt/.test(l)).map(l => l.trim().split(/\s+/).pop())); }
    await p.click('#btnPlay'); await p.waitForTimeout(1500); await p.click('#btnPlay');
    await ev('S.sel = S.clips[0].id; renderInspector();');
    await p.screenshot({ path: path.join(OUT, 'montajpro.png'), fullPage: false });
  }
  if (flow === 'aprobare' || flow === 'all') {
    // pagina „De aprobat”: un clip al fabricii cu stare de_aprobat în videos.json
    await p.route('**/videos.json', r => r.fulfill({ json: [{ id: 'f1', title: 'Misty Lake 🌫 Sleep Music • 3 Hours 4K', date: '2026-12-21', duration: 10800, size: '7.9 GB',
      thumb: null, preview: null, download: 'https://gofile.io/d/test', resolution: '4k', stare: 'de_aprobat',
      fabrica: { tag: 'fabrica-2026-12-21-0217', ok: true, tema: 'misty lake at dawn', raport: 'https://x/raport.md', texte: 'https://x/texte.txt', poze: 'https://x/poze.jpg' } },
      { id: 'vechi', title: 'Vechi', stare: 'aprobat', fabrica: { tag: 't0' } }] }));
    const deschise = []; await p.exposeFunction('__deschide', u => deschise.push(u));
    await p.addInitScript(() => { window.open = u => { window.__deschide(String(u)); return null; }; });
    await p.goto(URL0 + '#videoclipuri'); await p.waitForSelector('#aprobBox:not([hidden])');
    console.log('aprobare tab:', await p.textContent('nav.tabs a[data-view="videoclipuri"]'), '| carduri:', await p.$$eval('#aprobGrid .pcard', e => e.length));
    await p.click('[data-aprob="0"]');
    await p.click('[data-refa="0"]'); await p.fill('#aprobCe', 'poze mai luminoase'); await p.click('[data-refatrimite="0"]');
    await p.waitForTimeout(300);
    console.log('aprobare linkuri:', deschise.map(decodeURIComponent));
    await p.click('[data-refa="0"]'); await p.screenshot({ path: path.join(OUT, 'aprobare.png'), fullPage: false });
  }
  if (flow === 'galerie' || flow === 'all') {
    // agenții Fotograf și Clipuri: Pexels (poze + clipuri), Wikimedia, Openverse, NASA mock-uite
    await p.route('https://api.pexels.com/**', r => { const u = r.request().url();
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
      if (u.includes('/videos/')) return r.fulfill({ headers: CORS, json: { videos: [
        { id: 77, url: 'https://www.pexels.com/video/77/', duration: 20, image: 'https://img.mock/v.png', user: { name: 'Clipper' },
          video_files: [{ file_type: 'video/mp4', width: 3840, height: 2160, link: 'https://img.mock/v77.mp4' }] },
        { id: 78, url: 'u', duration: 3, video_files: [{ file_type: 'video/mp4', width: 3840, height: 2160, link: 'https://img.mock/scurt.mp4' }] }] } });
      return r.fulfill({ headers: CORS, json: { photos: [
        { id: 1, width: 6000, height: 4000, url: 'https://www.pexels.com/photo/1/', photographer: 'Ana', alt: 'turquoise lagoon', src: { original: 'https://img.mock/p1.png', medium: 'https://img.mock/p1m.png' } },
        { id: 2, width: 1200, height: 800, url: 'https://www.pexels.com/photo/2/', photographer: 'Mic', alt: 'small', src: { original: 'https://img.mock/p2.png', medium: 'https://img.mock/p2.png' } },
        { id: 3, width: 5000, height: 3000, url: 'https://www.pexels.com/photo/3/', photographer: 'X', alt: 'woman on the beach', src: { original: 'https://img.mock/p3.png', medium: 'https://img.mock/p3.png' } }] } }); });
    await p.route('https://commons.wikimedia.org/**', r => r.fulfill({ headers: CORS, json: { query: { pages: {
      '5': { pageid: 5, title: 'File:Lagoon.jpg', imageinfo: [{ url: 'https://img.mock/w5.png', width: 4500, height: 3000, thumburl: 'https://img.mock/w5.png', descriptionurl: 'https://commons.wikimedia.org/wiki/File:Lagoon.jpg', extmetadata: { LicenseShortName: { value: 'CC BY-SA 4.0' }, Artist: { value: '<a>Ion</a>' } } }] },
      '6': { pageid: 6, title: 'File:Rights.jpg', imageinfo: [{ url: 'u', width: 5000, height: 3000, extmetadata: { LicenseShortName: { value: 'All rights reserved' } } }] } } } } }));
    await p.route('https://images-api.nasa.gov/**', r => r.fulfill({ headers: CORS, json: { collection: { items: [] } } }));
    await p.route('https://pixabay.com/**', r => r.fulfill({ status: 500 }));
    await go('galerie');
    await p.evaluate(() => document.querySelector('#galKPexels').closest('details').open = true);
    await p.fill('#galKPexels', 'cheie-test'); await p.dispatchEvent('#galKPexels', 'change');
    await p.fill('#galQ', 'turquoise lagoon'); await p.click('#galCauta');
    await p.waitForFunction(() => /rezultate bune/.test(document.querySelector('#galStare').textContent));
    console.log('galerie stare:', await p.textContent('#galStare'));
    console.log('galerie rezultate:', await p.$$eval('#galRez .pcard b', e => e.map(x => x.textContent.trim())));
    await p.click('[data-galpastreaza="0"]');
    console.log('galerie canal:', await p.textContent('#galNr'));
    await p.click('[data-galmontaj="rez:1"]');
    await p.waitForTimeout(800);
    await p.screenshot({ path: path.join(OUT, 'galerie.png'), fullPage: false });
    await p.reload(); await p.waitForSelector('#v-galerie:not([hidden])');
    console.log('galerie după reîncărcare:', await p.textContent('#galNr'));
  }
  console.log('downloads:', downloads); console.log('page errors:', errs.length ? errs : 'none');
  await b.close(); srv.close(); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
