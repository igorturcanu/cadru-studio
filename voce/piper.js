// Motorul de voce Glas: Piper (model VITS) rulat în browser, fără server și fără cheie.
// espeak-ng (piper_phonemize.wasm) transformă textul în foneme, onnxruntime-web rulează modelul.
// Modelele vin de pe huggingface.co/rhasspy/piper-voices și se păstrează în Cache Storage.
import * as ort from './vendor/ort.wasm.min.js';
import { createPiperPhonemize } from './vendor/piper_phonemize.js';

const HF = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/';
const VENDOR = new URL('./vendor/', import.meta.url).href;
ort.env.wasm.wasmPaths = VENDOR;
ort.env.wasm.numThreads = 1; // GitHub Pages nu permite firele multiple (SharedArrayBuffer)

// Doar voci cu licență care permite folosirea comercială (verificate în MODEL_CARD, dec. 2026).
export const VOCI = {
  'ro_RO-mihai-medium':  { lang: 'ro', nume: 'Mihai (română)', cale: 'ro/ro_RO/mihai/medium', mb: 63, licenta: 'CC0 (fără restricții)' },
  'en_US-norman-medium': { lang: 'en', nume: 'Norman (engleză, bărbat)', cale: 'en/en_US/norman/medium', mb: 63, licenta: 'domeniu public' },
  'en_US-ljspeech-medium': { lang: 'en', nume: 'Linda (engleză, femeie)', cale: 'en/en_US/ljspeech/medium', mb: 63, licenta: 'domeniu public' },
  'de_DE-thorsten-medium': { lang: 'de', nume: 'Thorsten (germană)', cale: 'de/de_DE/thorsten/medium', mb: 63, licenta: 'CC0' },
  'es_ES-davefx-medium': { lang: 'es', nume: 'Dave (spaniolă)', cale: 'es/es_ES/davefx/medium', mb: 63, licenta: 'CC0' },
  'it_IT-paola-medium':  { lang: 'it', nume: 'Paola (italiană)', cale: 'it/it_IT/paola/medium', mb: 63, licenta: 'CC0' },
  'fr_FR-siwis-medium':  { lang: 'fr', nume: 'Siwis (franceză)', cale: 'fr/fr_FR/siwis/medium', mb: 63, licenta: 'CC BY 4.0 (menționezi „voce SIWIS”)' },
  'ru_RU-denis-medium':  { lang: 'ru', nume: 'Denis (rusă)', cale: 'ru/ru_RU/denis/medium', mb: 63, licenta: 'CC0' },
  'uk_UA-ukrainian_tts-medium': { lang: 'uk', nume: 'Ucraineană', cale: 'uk/uk_UA/ukrainian_tts/medium', mb: 74, licenta: 'CC0' },
  'hu_HU-anna-medium':   { lang: 'hu', nume: 'Anna (maghiară)', cale: 'hu/hu_HU/anna/medium', mb: 63, licenta: 'CC0' },
};

const CACHE = 'glas-voci-v1';
async function luat(url, onProgres){
  let c = null;
  try { c = await caches.open(CACHE); const hit = await c.match(url); if (hit) return hit.arrayBuffer(); } catch {}
  const r = await fetch(url);
  if (!r.ok) throw new Error('Nu pot descărca ' + url.split('/').pop() + ' (' + r.status + ')');
  const tot = +(r.headers.get('content-length') || 0);
  const rd = r.body.getReader(); const bucati = []; let primit = 0;
  for (;;){ const { done, value } = await rd.read(); if (done) break; bucati.push(value); primit += value.length; onProgres && onProgres(primit, tot); }
  const blob = new Blob(bucati);
  try { c && await c.put(url, new Response(blob)); } catch {}
  return blob.arrayBuffer();
}

export async function esteDescarcata(id){
  try { const c = await caches.open(CACHE); return !!(await c.match(HF + VOCI[id].cale + '/' + id + '.onnx')); } catch { return false; }
}
export async function stergeVocile(){ try { await caches.delete(CACHE); } catch {} }

const sesiuni = {};
async function incarca(id, onProgres){
  if (sesiuni[id]) return sesiuni[id];
  const baza = HF + VOCI[id].cale + '/' + id + '.onnx';
  const cfg = JSON.parse(new TextDecoder().decode(await luat(baza + '.json')));
  const model = await luat(baza, onProgres);
  const sesiune = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
  return (sesiuni[id] = { cfg, sesiune });
}

// text -> foneme (espeak-ng). Întoarce {phonemes?, phoneme_ids}.
function foneme(text, voce){
  return new Promise(async (ok, gresit) => {
    try {
      const m = await createPiperPhonemize({
        print: d => { try { ok(JSON.parse(d)); } catch (e) { gresit(e); } },
        printErr: e => console.warn('espeak:', e),
        locateFile: u => VENDOR + u.split('/').pop(),
      });
      m.callMain(['-l', voce, '--input', JSON.stringify([{ text }]), '--espeak_data', '/espeak-ng-data']);
    } catch (e) { gresit(e); }
  });
}

// Modelele Piper 1.5 (ex. Mihai) au diftongi ca simboluri proprii (vowel_clusters).
function iduri(rez, cfg){
  const map = cfg.phoneme_id_map, clus = (cfg.vowel_clusters || []).map(c => c.join(''));
  let fon = rez.phonemes;
  if (Array.isArray(fon)) fon = fon.flat().join('');
  if (typeof fon !== 'string' || !map) return rez.phoneme_ids;
  const sim = [...fon], out = [...(map['^'] || [1])];
  for (let i = 0; i < sim.length; i++){
    let s = sim[i];
    if (i + 1 < sim.length && clus.includes(s + sim[i + 1]) && map[s + sim[i + 1]]) { s = s + sim[i + 1]; i++; }
    if (!map[s]) continue;
    out.push(...map[s], ...(map['_'] || [0]));
  }
  out.push(...(map['$'] || [2]));
  return out;
}

export function imparte(text, max = 350){
  const fraze = text.replace(/\s+/g, ' ').trim().match(/[^.!?…;:]+[.!?…;:]*\s*/g) || [];
  const out = []; let cur = '';
  for (const f of fraze){
    if ((cur + f).length > max && cur) { out.push(cur.trim()); cur = ''; }
    if (f.length > max){ for (const w of f.split(' ')) { if ((cur + ' ' + w).length > max) { out.push(cur.trim()); cur = w; } else cur += ' ' + w; } }
    else cur += f;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

// Generează vorbire. viteza: 1 = normal, 1.2 = mai rar. Întoarce {pcm: Float32Array, sr}.
export async function vorbeste(text, { voce = 'ro_RO-mihai-medium', viteza = 1, variatie = 1, pauza = 0.35, onProgres, onBucata } = {}){
  const { cfg, sesiune } = await incarca(voce, onProgres);
  const sr = cfg.audio.sample_rate, inf = cfg.inference || {};
  const paragrafe = text.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
  const lucru = []; paragrafe.forEach((p, i) => imparte(p).forEach((b, j, a) => lucru.push({ b, pauzaDupa: j === a.length - 1 && i < paragrafe.length - 1 })));
  const parti = [], fraze = []; let n = 0, pos = 0;
  for (const { b, pauzaDupa } of lucru){
    const rez = await foneme(b, cfg.espeak.voice);
    const ids = iduri(rez, cfg);
    const feeds = {
      input: new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
      input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
      scales: new ort.Tensor('float32', Float32Array.from([(inf.noise_scale ?? 0.667) * variatie, (inf.length_scale ?? 1) * viteza, (inf.noise_w ?? 0.8) * variatie]), [3]),
    };
    if (cfg.num_speakers > 1) feeds.sid = new ort.Tensor('int64', BigInt64Array.from([0n]), [1]);
    const { output } = await sesiune.run(feeds);
    // marginile vorbirii (fără liniștea de la capete), pentru subtitrări
    const d = output.data, prag = 0.02; let a0 = 0, a1 = d.length;
    while (a0 < d.length && Math.abs(d[a0]) < prag) a0++; while (a1 > a0 && Math.abs(d[a1 - 1]) < prag) a1--;
    fraze.push({ text: b, t0: (pos + a0) / sr, t1: (pos + a1) / sr });
    const liniste = new Float32Array(Math.round(sr * (pauzaDupa ? pauza * 2.5 : pauza * 0.4)));
    parti.push(d, liniste); pos += d.length + liniste.length;
    onBucata && onBucata(++n, lucru.length);
  }
  const len = parti.reduce((s, p) => s + p.length, 0), pcm = new Float32Array(len);
  let o = 0; for (const p of parti){ pcm.set(p, o); o += p.length; }
  return { pcm, sr, fraze };
}

// Timp aproximativ pe fiecare cuvânt: fraza se împarte după lungimea cuvintelor.
// Merge pentru subtitrări karaoke (vocea e a noastră, deci textul e exact).
export function cuvinte(fraze, scara = 1, decalaj = 0){
  const out = [];
  for (const f of fraze){
    const w = f.text.split(/\s+/).filter(Boolean), greu = w.map(x => x.replace(/[^\p{L}\p{N}]/gu, '').length + 1.5), tot = greu.reduce((a, b) => a + b, 0) || 1;
    let t = f.t0; const L = f.t1 - f.t0;
    const ww = w.map((x, i) => { const t0 = t; t += L * greu[i] / tot; return { w: x, t0: t0 * scara + decalaj, t1: t * scara + decalaj }; });
    out.push({ t0: f.t0 * scara + decalaj, t1: f.t1 * scara + decalaj, text: f.text, words: ww });
  }
  return out;
}
