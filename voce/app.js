// Glas Studio: logica paginii. Totul rulează în browser; doar transcrierea/traducerea merg la Groq, cu cheia utilizatorului.
import { VOCI, vorbeste, esteDescarcata, stergeVocile, cuvinte } from './piper.js';
import { wav, normalizeaza, schimbaTon, randeaza, impuls, biquad, lantuieste, genereazaVoce } from './sunet.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function toast(msg, ms = 5000){ const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => t.hidden = true, ms); }
const sec = s => { s = Math.round(s); const m = Math.floor(s / 60); return m ? `${m} min ${s % 60} s` : `${s} s`; };
function prog(el, f, text){ el.hidden = false; el.querySelector('i').style.width = Math.round(Math.min(1, f) * 100) + '%'; el.querySelector('span').textContent = text; }
async function ocupat(btn, fn){ btn.disabled = true; try { await fn(); } catch (e) { console.error(e); toast('❌ ' + (e.message || e), 9000); } finally { btn.disabled = false; } }

function ts(s){ const ms = Math.round(s * 1000), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, ss = Math.floor(ms / 1000) % 60; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`; }

/* ---------- navigare ---------- */
const VIEWS = $$('.view').map(v => v.id.slice(2));
function ruta(){
  const v = (location.hash || '#acasa').slice(1), nume = VIEWS.includes(v) ? v : 'acasa';
  for (const n of VIEWS) $('#v-' + n).hidden = n !== nume;
  $$('nav a[data-v]').forEach(a => a.classList.toggle('activ', a.dataset.v === nume));
  $('#nav').classList.remove('deschis'); window.scrollTo(0, 0);
  if (nume === 'setari') afiseazaVoci();
}
addEventListener('hashchange', ruta);
$('#btnMeniu').onclick = () => $('#nav').classList.toggle('deschis');

/* ---------- unelte audio ---------- */
let _ctx; const ctx = () => (_ctx ||= new (window.AudioContext || window.webkitAudioContext)());
async function decodeaza(blob){
  try { return await ctx().decodeAudioData(await blob.arrayBuffer()); }
  catch { throw new Error('Nu pot citi sunetul din „' + (blob.name || 'fișier') + '”. Încearcă MP3, WAV, M4A sau MP4.'); }
}
function mono(ab){
  if (ab.numberOfChannels === 1) return ab.getChannelData(0).slice();
  const a = ab.getChannelData(0), b = ab.getChannelData(1), o = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) o[i] = (a[i] + b[i]) / 2;
  return o;
}
async function reesantioneaza(x, srIn, srOut){
  if (srIn === srOut) return x;
  const oc = new OfflineAudioContext(1, Math.ceil(x.length * srOut / srIn), srOut);
  const b = oc.createBuffer(1, x.length, srIn); b.copyToChannel(x, 0);
  const s = oc.createBufferSource(); s.buffer = b; s.connect(oc.destination); s.start();
  return (await oc.startRendering()).getChannelData(0);
}

/* ---------- surse (fișier sau microfon) ---------- */
const SURSE = {};
function construiesteSursa(el){
  const k = el.dataset.sursa, video = el.dataset.video, doarMic = el.dataset.doarMic;
  el.innerHTML = `${doarMic ? '' : `<input type="file" hidden accept="audio/*${video ? ',video/*' : ''}"><button type="button" class="alege">📁 Alege fișier</button>`}
    <button type="button" class="inreg">🎙️ Înregistrează</button><span class="nume">${doarMic ? 'Apasă și citește propoziția.' : 'Niciun sunet ales.'}</span><audio controls hidden></audio>`;
  const inp = el.querySelector('input[type=file]'), nume = el.querySelector('.nume'), au = el.querySelector('audio');
  const pune = (blob, n) => { SURSE[k] = blob; blob.name ||= n; nume.textContent = '✓ ' + n; au.src = URL.createObjectURL(blob); au.hidden = false; };
  if (inp){ el.querySelector('.alege').onclick = () => inp.click(); inp.onchange = () => inp.files[0] && pune(inp.files[0], inp.files[0].name); }
  let rec = null; const b = el.querySelector('.inreg');
  b.onclick = async () => {
    if (rec){ rec.stop(); return; }
    let stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } }); }
    catch { return toast('Nu am acces la microfon. Permite microfonul din bara browserului.'); }
    const bucati = []; rec = new MediaRecorder(stream); const t0 = Date.now();
    rec.ondataavailable = e => bucati.push(e.data);
    rec.onstop = () => { stream.getTracks().forEach(t => t.stop()); clearInterval(rec._t); rec = null; b.classList.remove('rec'); b.textContent = '🎙️ Înregistrează din nou';
      pune(new Blob(bucati, { type: bucati[0]?.type || 'audio/webm' }), 'înregistrare ' + sec((Date.now() - t0) / 1000)); };
    rec.start(); b.classList.add('rec'); b.textContent = '⏹ Oprește';
    rec._t = setInterval(() => nume.textContent = '● Înregistrez… ' + sec((Date.now() - t0) / 1000), 500);
  };
}
$$('.sursa').forEach(construiesteSursa);
function sursa(k){ if (!SURSE[k]) throw new Error('Alege întâi un fișier sau înregistrează.'); return SURSE[k]; }

/* ---------- rezultate + istoric ---------- */
const ISTORIC = [];
const inCadru = () => { try { return window.parent !== window && typeof window.parent.cadruAddVoice === 'function'; } catch { return false; } };
function rezultat(unde, blob, nume, nota = '', subs = null){
  const url = URL.createObjectURL(blob), fis = nume.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 60).replace(/\s+/g, '-') + '.wav';
  const srtUrl = subs && subs.length ? URL.createObjectURL(new Blob([srtDin(subs)], { type: 'text/plain' })) : '';
  const rand = () => { const d = document.createElement('div'); d.className = 'clip';
    d.innerHTML = `<b>${esc(nume)}</b><audio controls src="${url}"></audio><a download="${esc(fis)}" href="${url}"><button type="button">⬇ WAV</button></a>${srtUrl ? `<a download="${esc(fis.replace(/\.wav$/, '.srt'))}" href="${srtUrl}"><button type="button">⬇ SRT</button></a>` : ''}${inCadru() ? '<button type="button" class="cadru">＋ În video (Cadru)</button>' : ''}${nota ? `<p class="h">${esc(nota)}</p>` : ''}`;
    const c = d.querySelector('.cadru'); if (c) c.onclick = () => { window.parent.cadruAddVoice(blob, fis, subs); toast(subs ? 'Trimis în Cadru: vocea și subtitrările karaoke.' : 'Trimis în Cadru Studio → Materiale.'); };
    return d; };
  unde && $(unde).prepend(rand());
  ISTORIC.unshift(1); $('#istoric').prepend(rand()); $('#nrIstoric').textContent = ISTORIC.length;
}

const srtDin = subs => subs.map((s, i) => `${i + 1}\n${ts(s.t0)} --> ${ts(s.t1)}\n${s.text}\n`).join('\n');

/* ---------- Groq ---------- */
const CHEIE = 'cadru-groq-key'; // aceeași cheie ca în Cadru Studio (același site)
const cheie = () => localStorage.getItem(CHEIE) || '';
function cereCheie(){ if (!cheie()) { location.hash = '#setari'; throw new Error('Pentru asta ai nevoie de cheia gratuită Groq. Am deschis Setări: urmează cei 3 pași.'); } return cheie(); }
function arataNevoieCheie(){ $$('.nevoie-cheie').forEach(e => e.innerHTML = cheie() ? '' : '🔑 Ai nevoie de cheia gratuită Groq. <a href="#setari">Pune-o în Setări</a> (2 minute, o singură dată).'); }
async function groq(cale, corp, json = true){
  const r = await fetch('https://api.groq.com/openai/v1/' + cale, { method: 'POST', headers: { Authorization: 'Bearer ' + cereCheie(), ...(json ? { 'Content-Type': 'application/json' } : {}) }, body: json ? JSON.stringify(corp) : corp });
  if (!r.ok){ let m = ''; try { m = (await r.json()).error?.message; } catch {}
    if (r.status === 401) throw new Error('Cheia Groq nu e bună. Verific-o în Setări.');
    if (r.status === 429) throw new Error('Ai atins limita gratuită Groq. Încearcă peste câteva minute.');
    throw new Error('Groq: ' + (m || r.status)); }
  return r.json();
}
const LIMBI = { ro: 'română', en: 'engleză', de: 'germană', es: 'spaniolă', it: 'italiană', fr: 'franceză', ru: 'rusă', uk: 'ucraineană', hu: 'maghiară', pt: 'portugheză', pl: 'poloneză', tr: 'turcă', bg: 'bulgară' };
const WHISPER = { romanian: 'ro', english: 'en', german: 'de', spanish: 'es', italian: 'it', french: 'fr', russian: 'ru', ukrainian: 'uk', hungarian: 'hu', portuguese: 'pt', polish: 'pl', turkish: 'tr', bulgarian: 'bg', moldavian: 'ro', moldovan: 'ro' };
// Transcrie orice fișier: 16 kHz mono, bucăți de 10 minute (sub limita de 25 MB).
async function transcrie(blob, limba, onP = () => {}){
  onP(0.02, 'Citesc fișierul…');
  const ab = await decodeaza(blob), x = await reesantioneaza(mono(ab), ab.sampleRate, 16000);
  const B = 600 * 16000, n = Math.ceil(x.length / B), seg = []; let text = '', lang = limba;
  for (let i = 0; i < n; i++){
    onP((i + 0.2) / n, `Transcriu ${n > 1 ? `bucata ${i + 1} din ${n}` : ''}…`);
    const fd = new FormData();
    fd.append('file', wav(x.subarray(i * B, (i + 1) * B), 16000), 'bucata.wav');
    fd.append('model', localStorage.getItem('glas-mod-t') || 'whisper-large-v3-turbo');
    fd.append('response_format', 'verbose_json'); fd.append('temperature', '0');
    if (limba) fd.append('language', limba);
    const r = await groq('audio/transcriptions', fd, false);
    if (!lang && r.language) lang = WHISPER[String(r.language).toLowerCase()] || String(r.language).slice(0, 2).toLowerCase();
    for (const s of r.segments || []) seg.push({ start: s.start + i * 600, end: s.end + i * 600, text: s.text.trim() });
    text += (text ? ' ' : '') + (r.text || '').trim();
  }
  onP(1, 'Gata');
  return { text, seg, lang: lang || 'ro', durata: x.length / 16000 };
}
async function traduce(randuri, din, inLimba, onP = () => {}){
  const out = [];
  for (let i = 0; i < randuri.length; i += 40){
    onP(i / randuri.length, `Traduc (${i + 1}–${Math.min(i + 40, randuri.length)} din ${randuri.length})…`);
    const bloc = randuri.slice(i, i + 40);
    const r = await groq('chat/completions', { model: localStorage.getItem('glas-mod-l') || 'openai/gpt-oss-120b', temperature: 0.2,
      messages: [{ role: 'system', content: `You translate video subtitles from ${din ? LIMBI[din] || din : 'the detected language'} to ${LIMBI[inLimba]} (language code "${inLimba}"). Keep the meaning, tone and roughly the same length so the dubbing fits the timing. Romanian must use correct diacritics (ă, â, î, ș, ț). Answer ONLY with the lines in the format N|translation, one per input line, same numbers, nothing else.` },
                 { role: 'user', content: bloc.map((t, j) => `${j + 1}|${t}`).join('\n') }] });
    const harta = {}; for (const l of (r.choices?.[0]?.message?.content || '').split('\n')){ const m = l.match(/^\s*(\d+)\s*\|\s*(.*)$/); if (m) harta[+m[1]] = m[2].trim(); }
    bloc.forEach((t, j) => out.push(harta[j + 1] || t));
  }
  return out;
}

/* ---------- TEXT ÎN VOCE ---------- */
function umpleVoci(sel, filtru){ sel.innerHTML = Object.entries(VOCI).filter(([, v]) => !filtru || filtru(v)).map(([id, v]) => `<option value="${id}">${esc(v.nume)}</option>`).join(''); }
umpleVoci($('#ttsVoce'));
const vocePentru = lang => Object.keys(VOCI).find(id => VOCI[id].lang === lang);
async function arataLicenta(){ const id = $('#ttsVoce').value, v = VOCI[id];
  $('#ttsLic').textContent = `Licența vocii: ${v.licenta}. ` + (await esteDescarcata(id) ? 'Vocea e deja descărcată.' : `Prima generare descarcă vocea (~${v.mb} MB), o singură dată.`); }
$('#ttsVoce').onchange = arataLicenta; arataLicenta();
const leg = (id, f) => { const i = $('#' + id), o = $('#' + id + 'V'); const u = () => o.textContent = f(+i.value); i.oninput = u; u(); };
leg('ttsViteza', v => v.toFixed(2) + '×'); leg('ttsVar', v => v < 0.7 ? 'calmă' : v > 1.2 ? 'vie' : 'normală'); leg('ttsPauza', v => v.toFixed(2) + ' s'); leg('sfxDur', v => v + ' s');
const ttsInfo = () => { const n = $('#ttsText').value.length; $('#ttsNr').textContent = n.toLocaleString('ro') + ' caractere'; $('#ttsTimp').textContent = '~' + sec(n / 14 / +$('#ttsViteza').value) + ' de vorbire'; };
$('#ttsText').oninput = ttsInfo; $('#ttsViteza').addEventListener('input', ttsInfo); ttsInfo();

function setariTts(){ return { variatie: +$('#ttsVar').value, pauza: +$('#ttsPauza').value, ton: +$('#ttsStil').value, timbru: $('#ttsTimbru').value, spatiu: $('#ttsSpatiu').value }; }
const SABLOANE = {
  documentar: ['Narațiune de documentar', { stil: '-3', viteza: 0.95, pauza: 0.5, spatiu: 'camera' }, 'Departe, în inima munților, un râu își croiește drum de mii de ani.\n\nAici, fiecare piatră are o poveste. Iar astăzi, o vom asculta împreună.'],
  poveste: ['Poveste pentru copii', { stil: '3', viteza: 0.9, pauza: 0.55, timbru: 'cald' }, 'A fost odată un ursuleț pe nume Bobo, care nu putea să adoarmă.\n\nÎn fiecare seară, se uita la stele și le număra: una, două, trei…'],
  meditatie: ['Meditație ghidată', { stil: '-3', viteza: 0.8, pauza: 1, timbru: 'cald', spatiu: 'camera' }, 'Închide ochii. Respiră adânc… și lasă aerul să iasă încet.\n\nSimte cum umerii se relaxează. Nu ai nimic de făcut acum. Doar respiră.'],
  reclama: ['Reclamă de 30 de secunde', { stil: '0', viteza: 1.1, pauza: 0.25, timbru: 'clar' }, 'Te-ai săturat de diminețile grăbite? Descoperă noua noastră cafea, gata în doar un minut.\n\nComandă azi și primești livrarea gratuită!'],
  intro: ['Intro de canal YouTube', { stil: '-3', viteza: 1, pauza: 0.35, timbru: 'radio' }, 'Bine ai venit pe canal! Aici găsești liniște, natură și muzică pentru somn.\n\nAbonează-te și apasă clopoțelul, ca să nu ratezi nimic.'],
  stiri: ['Știre sau anunț', { stil: '0', viteza: 1.05, pauza: 0.3, timbru: 'clar' }, 'Vești bune pentru toți locuitorii orașului: de luni, parcul central se redeschide după renovare.\n\nProgramul este zilnic, între orele opt și douăzeci și două.'],
};
$('#ttsSablon').innerHTML += Object.entries(SABLOANE).map(([k, [n]]) => `<option value="${k}">${esc(n)}</option>`).join('');
function aplicaSetari(o){
  if (o.voce && VOCI[o.voce]) $('#ttsVoce').value = o.voce;
  $('#ttsStil').value = o.stil ?? '0'; $('#ttsTimbru').value = o.timbru || ''; $('#ttsSpatiu').value = o.spatiu || '';
  for (const [k, v] of [['ttsViteza', o.viteza ?? 1], ['ttsVar', o.variatie ?? 1], ['ttsPauza', o.pauza ?? 0.35]]){ $('#' + k).value = v; $('#' + k).dispatchEvent(new Event('input')); }
  arataLicenta();
}
$('#ttsSablon').onchange = () => { const t = SABLOANE[$('#ttsSablon').value]; if (!t) return; aplicaSetari({ voce: 'ro_RO-mihai-medium', ...t[1] }); $('#ttsText').value = t[2]; ttsInfo(); toast('Am pus textul și setările pentru „' + t[0] + '”. Schimbă textul cu al tău.'); };
const MELE = 'glas-voci-mele';
const vociMele = () => { try { return JSON.parse(localStorage.getItem(MELE)) || {}; } catch { return {}; } };
function umpleMele(ales = ''){ const m = vociMele(), k = Object.keys(m);
  $('#ttsMele').innerHTML = k.length ? '<option value="">— alege —</option>' + k.map(n => `<option ${n === ales ? 'selected' : ''}>${esc(n)}</option>`).join('') : '<option value="">— nicio voce salvată —</option>'; }
umpleMele();
$('#ttsMele').onchange = () => { const o = vociMele()[$('#ttsMele').value]; if (o){ aplicaSetari(o); toast('Am pus vocea „' + $('#ttsMele').value + '”.'); } };
$('#ttsSalveaza').onclick = () => {
  const nume = (prompt('Numele vocii (ex. Narator canal):', $('#ttsMele').value || '') || '').trim(); if (!nume) return;
  const m = vociMele(); m[nume] = { voce: $('#ttsVoce').value, stil: $('#ttsStil').value, timbru: $('#ttsTimbru').value, spatiu: $('#ttsSpatiu').value, viteza: +$('#ttsViteza').value, variatie: +$('#ttsVar').value, pauza: +$('#ttsPauza').value };
  localStorage.setItem(MELE, JSON.stringify(m)); umpleMele(nume); toast('Vocea „' + nume + '” e salvată în acest browser.'); };
$('#ttsStergeMea').onclick = () => { const n = $('#ttsMele').value; if (!n) return toast('Alege întâi o voce salvată.'); const m = vociMele(); delete m[n]; localStorage.setItem(MELE, JSON.stringify(m)); umpleMele(); toast('Am șters „' + n + '”.'); };

$('#ttsGen').onclick = e => ocupat(e.target, async () => {
  const text = $('#ttsText').value.trim(); if (!text) throw new Error('Scrie un text.');
  const P = $('#ttsProg'), voce = $('#ttsVoce').value, t0 = performance.now(), stil = $('#ttsStil').selectedOptions[0].text;
  // sliderul spune „cât de repede”; modelul primește inversul (length_scale)
  const { pcm, sr, subs } = await genereazaVoce(text, voce, { ...setariTts(), viteza: 1 / +$('#ttsViteza').value }, (f, t) => prog(P, f, t));
  prog(P, 1, `Gata: ${sec(pcm.length / sr)} de voce, în ${sec((performance.now() - t0) / 1000)}`);
  rezultat('#ttsRez', wav(pcm, sr), `${VOCI[voce].nume.split(' (')[0]}${stil === 'Natural' ? '' : ' (' + stil.toLowerCase() + ')'} – ${text.slice(0, 40)}${text.length > 40 ? '…' : ''}`, VOCI[voce].licenta.startsWith('CC BY') ? 'Licență CC BY: menționează vocea în descrierea clipului.' : '', subs);
  arataLicenta();
});
$('#ttsDispozitiv').onclick = () => {
  if (!('speechSynthesis' in window)) return toast('Browserul nu are voce proprie.');
  speechSynthesis.cancel(); const lang = VOCI[$('#ttsVoce').value].lang;
  const u = new SpeechSynthesisUtterance($('#ttsText').value); u.lang = { ro: 'ro-RO', en: 'en-US' }[lang] || lang; u.rate = +$('#ttsViteza').value;
  const v = speechSynthesis.getVoices().find(v => v.lang.toLowerCase().startsWith(lang)); if (v) u.voice = v; else toast('Dispozitivul nu are voce pentru limba asta; citește cu cea implicită.');
  speechSynthesis.speak(u);
};

/* ---------- SCHIMBĂ VOCEA ---------- */
const EFECTE = {
  grav: ['🐻 Mai gravă', -4], subtire: ['🐦 Mai subțire', 4], copil: ['🧒 Copil', 7], urias: ['👹 Uriaș', -8],
  robot: ['🤖 Robot'], extra: ['👽 Extraterestru'], telefon: ['📞 Telefon'], radio: ['📻 Radio vechi'],
  sala: ['🏛️ Sală mare'], pestera: ['🕳️ Peșteră'], ecou: ['⛰️ Ecou de munte'], ai: ['🗣️ Citit de AI (altă voce)'],
};
let efectAles = 'grav';
$('#scEfecte').innerHTML = Object.entries(EFECTE).map(([k, [n]]) => `<button type="button" data-e="${k}" class="${k === efectAles ? 'ales' : ''}">${n}</button>`).join('');
$('#scEfecte').onclick = e => { const b = e.target.closest('button'); if (!b) return; efectAles = b.dataset.e; $$('#scEfecte button').forEach(x => x.classList.toggle('ales', x === b)); };
async function aplicaEfect(x, sr, ef, k){
  switch (ef){
    case 'grav': case 'subtire': case 'copil': case 'urias': {
      let y = schimbaTon(x, sr, EFECTE[ef][1] * k);
      if (ef === 'urias') y = await randeaza(y, sr, (oc, s) => { const c = oc.createConvolver(); c.buffer = impuls(oc, 1.2); const g = oc.createGain(); g.gain.value = 0.25; const m = oc.createGain(); s.connect(m); s.connect(c).connect(g).connect(m); return m; }, 1.2);
      return y; }
    case 'robot': case 'extra': {
      const y = ef === 'extra' ? schimbaTon(x, sr, 4 * k) : x;
      return randeaza(y, sr, (oc, s) => { const o = oc.createOscillator(); o.frequency.value = ef === 'robot' ? 55 : 420; const rm = oc.createGain(); rm.gain.value = 0; o.connect(rm.gain); o.start();
        const uscat = oc.createGain(); uscat.gain.value = 1 - Math.min(0.9, 0.6 * k); const m = oc.createGain(); s.connect(rm).connect(m); s.connect(uscat).connect(m);
        if (ef === 'robot'){ const d = oc.createDelay(); d.delayTime.value = 0.012; const fb = oc.createGain(); fb.gain.value = 0.5; m.connect(d).connect(fb).connect(d); const f = oc.createGain(); d.connect(f); m.connect(f); return f; }
        return m; }); }
    case 'telefon': return randeaza(x, sr, (oc, s) => { const ws = oc.createWaveShaper(); const c = new Float32Array(256).map((_, i) => Math.tanh((i / 128 - 1) * (1 + 2 * k))); ws.curve = c;
      return lantuieste(s, biquad(oc, 'highpass', 350, 0.9), biquad(oc, 'lowpass', 3200, 0.9), ws, biquad(oc, 'peaking', 1500, 1, 6)); });
    case 'radio': {
      const y = await randeaza(x, sr, (oc, s) => { const ws = oc.createWaveShaper(); ws.curve = new Float32Array(256).map((_, i) => Math.tanh((i / 128 - 1) * 3 * k));
        return lantuieste(s, biquad(oc, 'highpass', 500), biquad(oc, 'lowpass', 3800), ws); });
      for (let i = 0; i < y.length; i++) y[i] = y[i] * 0.9 + (Math.random() * 2 - 1) * 0.015 * k + (Math.random() < 0.0004 ? (Math.random() - 0.5) * 0.3 : 0);
      return y; }
    case 'sala': case 'pestera': {
      const t = ef === 'sala' ? 1.8 : 4.5;
      return randeaza(x, sr, (oc, s) => { const c = oc.createConvolver(); c.buffer = impuls(oc, t, ef === 'sala' ? 3 : 2); const ud = oc.createGain(); ud.gain.value = Math.min(1, 0.45 * k); const m = oc.createGain(); s.connect(m); s.connect(c).connect(ud).connect(m); return m; }, t); }
    case 'ecou': return randeaza(x, sr, (oc, s) => { const d = oc.createDelay(2); d.delayTime.value = 0.42; const fb = oc.createGain(); fb.gain.value = Math.min(0.75, 0.45 * k); const lp = biquad(oc, 'lowpass', 2500);
      const m = oc.createGain(); s.connect(m); s.connect(d); d.connect(lp).connect(fb).connect(d); lp.connect(m); return m; }, 4);
  }
}
$('#scGen').onclick = e => ocupat(e.target, async () => {
  const b = sursa('sc'), k = +$('#scInt').value;
  if (efectAles === 'ai'){
    toast('Transcriu ce ai spus…', 3000);
    const t = await transcrie(b, '');
    const voce = vocePentru(t.lang) || 'ro_RO-mihai-medium';
    const { pcm, sr } = await genereazaVoce(t.text, voce);
    return rezultat('#scRez', wav(pcm, sr), `Citit de AI (${VOCI[voce].nume})`, 'Text: ' + t.text.slice(0, 200));
  }
  const ab = await decodeaza(b), sr = ab.sampleRate;
  const y = normalizeaza(await aplicaEfect(mono(ab), sr, efectAles, k), 0.9);
  rezultat('#scRez', wav(y, sr), `${EFECTE[efectAles][0]} – ${b.name || 'înregistrare'}`);
});

/* ---------- CURĂȚĂ ---------- */
async function curata(x, sr, nivel = 1, hum = true){
  let y = await randeaza(x, sr, (oc, s) => { const n = [s, biquad(oc, 'highpass', 85, 0.8)]; if (hum) for (const f of [50, 100, 150, 200]) n.push(biquad(oc, 'notch', f, 30));
    n.push(biquad(oc, 'lowpass', 12000, 0.7), biquad(oc, 'peaking', 3000, 1, 2)); return lantuieste(...n); });
  // poartă de zgomot: coboară sunetul în pauze, după nivelul zgomotului măsurat
  const W = Math.round(sr * 0.02), nf = Math.ceil(y.length / W), rms = new Float32Array(nf);
  for (let f = 0; f < nf; f++){ let s = 0; const a = f * W, b = Math.min(y.length, a + W); for (let i = a; i < b; i++) s += y[i] * y[i]; rms[f] = Math.sqrt(s / Math.max(1, b - a)); }
  const sort = [...rms].sort((a, b) => a - b), zgomot = sort[Math.floor(sort.length * 0.1)] || 1e-4, prag = zgomot * (2.5 + 1.5 * nivel), jos = Math.pow(10, -18 * nivel / 20);
  const tinta = Float32Array.from(rms, r => r > prag ? 1 : jos);
  let g = jos; const atac = 1 - Math.exp(-1 / (sr * 0.005)), revenire = 1 - Math.exp(-1 / (sr * 0.12));
  for (let i = 0; i < y.length; i++){ const t = tinta[Math.floor(i / W)]; g += (t - g) * (t > g ? atac : revenire); y[i] *= g; }
  y = await randeaza(y, sr, (oc, s) => { const c = oc.createDynamicsCompressor(); c.threshold.value = -24; c.ratio.value = 3; c.attack.value = 0.005; c.release.value = 0.15; c.knee.value = 10; return lantuieste(s, c); });
  return normalizeaza(y, 0.9);
}
$('#cuGen').onclick = e => ocupat(e.target, async () => {
  const b = sursa('cu'), ab = await decodeaza(b);
  const y = await curata(mono(ab), ab.sampleRate, +$('#cuNivel').value, $('#cuHum').checked);
  rezultat('#cuRez', wav(y, ab.sampleRate), 'Curățat – ' + (b.name || 'înregistrare'));
});

/* ---------- CLONARE (acord + mostră) ---------- */
const frazaAcord = () => `Eu, ${$('#clNume').value.trim() || '[numele tău]'}, sunt de acord ca vocea mea să fie înregistrată și clonată pentru: ${$('#clScop').value.trim() || '[scopul]'}. Astăzi este ${new Date().toLocaleDateString('ro-RO', { day: 'numeric', month: 'long', year: 'numeric' })}.`;
const actFraza = () => $('#clFraza').textContent = frazaAcord();
$('#clNume').oninput = actFraza; $('#clScop').oninput = actFraza; actFraza();
const descarca = (blob, nume) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nume; a.click(); };
$('#clPachet').onclick = e => ocupat(e.target, async () => {
  if (!$('#clNume').value.trim() || !$('#clScop').value.trim()) throw new Error('Completează numele și scopul.');
  if (!$('#clEu').checked) throw new Error('Fără acordul persoanei nu pregătesc clonarea.');
  if (!SURSE.clAcord) throw new Error('Înregistrează propoziția de acord (pasul 1).');
  const m = sursa('clMostra'), ab = await decodeaza(m);
  if (ab.duration < 30) throw new Error(`Mostra are doar ${sec(ab.duration)}. Ai nevoie de cel puțin 1 minut.`);
  const nume = $('#clNume').value.trim().replace(/\s+/g, '-');
  descarca(wav(await curata(mono(ab), ab.sampleRate, 0.5), ab.sampleRate), `mostra-voce-${nume}.wav`);
  const aa = await decodeaza(SURSE.clAcord); descarca(wav(mono(aa), aa.sampleRate), `acord-voce-${nume}.wav`);
  descarca(new Blob([`FIȘA ACORDULUI PENTRU CLONAREA VOCII\n\nPersoana: ${$('#clNume').value}\nScop: ${$('#clScop').value}\nData: ${new Date().toLocaleString('ro-RO')}\nPropoziția rostită: ${frazaAcord()}\nÎnregistrarea acordului: acord-voce-${nume}.wav\nMostra: mostra-voce-${nume}.wav (${sec(ab.duration)})\n\nVocea se folosește doar pentru scopul de mai sus. Persoana își poate retrage acordul oricând; atunci vocea clonată se șterge.\n`], { type: 'text/plain' }), `acord-voce-${nume}.txt`);
  toast('Am descărcat 3 fișiere: mostra, acordul audio și fișa acordului.');
});

/* ---------- DUBLAJ ---------- */
$('#dbDin').innerHTML += Object.entries(LIMBI).map(([c, n]) => `<option value="${c}">${n}</option>`).join('');
$('#dbIn').innerHTML = Object.entries(VOCI).map(([id, v]) => `<option value="${id}">${LIMBI[v.lang]} – ${esc(v.nume.split(' (')[0])}</option>`).join('');
let DB = null; // {seg, orig:{x,sr}, voce}
async function asambleaza(P){
  const { seg, orig, voce } = DB, texte = $('#dbText').value.split('\n');
  const bucati = []; let sr = 22050;
  for (let i = 0; i < seg.length; i++){
    const t = (texte[i] || '').trim(); if (!t) continue;
    prog(P, 0.55 + 0.4 * i / seg.length, `Citesc replica ${i + 1} din ${seg.length}…`);
    const loc = (seg[i + 1]?.start ?? seg[i].end + 1.5) - seg[i].start;
    let r = await vorbeste(t, { voce }); sr = r.sr;
    const lung = r.pcm.length / sr;
    if (lung > loc * 1.1) r = await vorbeste(t, { voce, viteza: Math.max(0.78, loc / lung) }); // grăbește puțin ca să încapă
    bucati.push({ start: seg[i].start, pcm: r.pcm });
  }
  let cursor = 0, total = orig.x.length / orig.sr;
  for (const b of bucati){ b.start = Math.max(b.start, cursor); cursor = b.start + b.pcm.length / sr; total = Math.max(total, cursor + 0.5); }
  const out = new Float32Array(Math.ceil(total * sr)), fundal = +$('#dbFundal').value;
  if (fundal){ const f = await reesantioneaza(orig.x, orig.sr, sr); for (let i = 0; i < f.length && i < out.length; i++) out[i] = f[i] * fundal; }
  for (const b of bucati){ const o = Math.round(b.start * sr); for (let i = 0; i < b.pcm.length && o + i < out.length; i++) out[o + i] += b.pcm[i] * 0.9; }
  prog(P, 1, `Gata: ${bucati.length} replici, ${sec(total)}`);
  rezultat('#dbRez', wav(normalizeaza(out, 0.92), sr), `Dublaj în ${LIMBI[VOCI[voce].lang]} – ${SURSE.db?.name || 'clip'}`);
}
$('#dbGen').onclick = e => ocupat(e.target, async () => {
  const b = sursa('db'), P = $('#dbProg'), voce = $('#dbIn').value, tinta = VOCI[voce].lang;
  const t = await transcrie(b, $('#dbDin').value, (f, m) => prog(P, f * 0.35, m));
  if (!t.seg.length) throw new Error('Nu am găsit vorbire în fișier.');
  const trad = t.lang === tinta ? t.seg.map(s => s.text) : await traduce(t.seg.map(s => s.text), t.lang, tinta, (f, m) => prog(P, 0.35 + f * 0.2, m));
  $('#dbText').value = trad.join('\n'); $('#dbText').closest('details').open = true;
  const ab = await decodeaza(b);
  DB = { seg: t.seg, orig: { x: mono(ab), sr: ab.sampleRate }, voce };
  await asambleaza(P);
});
$('#dbRecit').onclick = e => ocupat(e.target, async () => { if (!DB) throw new Error('Fă întâi dublajul.'); DB.voce = $('#dbIn').value; await asambleaza($('#dbProg')); });

/* ---------- TRANSCRIERE ---------- */
let TR = [];
$('#trGen').onclick = e => ocupat(e.target, async () => {
  const t = await transcrie(sursa('tr'), $('#trLimba').value, (f, m) => prog($('#trProg'), f, m));
  TR = t.seg; $('#trText').value = t.seg.length ? t.seg.map(s => s.text).join('\n') : t.text;
  prog($('#trProg'), 1, `Gata: ${sec(t.durata)} de sunet, limba ${LIMBI[t.lang] || t.lang}`);
});
let rec = null;
$('#trLive').onclick = () => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return toast('Dictarea live merge în Chrome sau Edge.');
  if (rec){ rec.stop(); return; }
  rec = new SR(); rec.lang = 'ro-RO'; rec.continuous = true; rec.interimResults = false; TR = [];
  rec.onresult = e => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) $('#trText').value += (($('#trText').value && !/\s$/.test($('#trText').value)) ? ' ' : '') + e.results[i][0].transcript.trim(); };
  rec.onend = () => { rec = null; $('#trLive').textContent = '🎙️ Pornește dictarea'; $('#trLive').classList.remove('rec'); };
  rec.onerror = e => toast('Dictare: ' + e.error);
  rec.start(); $('#trLive').textContent = '⏹ Oprește dictarea'; $('#trLive').classList.add('rec');
};
$('#trCopiaza').onclick = async () => { await navigator.clipboard.writeText($('#trText').value); toast('Copiat.'); };
$('#trTxt').onclick = () => descarca(new Blob([$('#trText').value], { type: 'text/plain' }), 'transcriere.txt');
$('#trSrt').onclick = () => {
  if (!TR.length) return toast('Subtitrările cu timp se fac doar din „Transcrie” (fișier).');
  const linii = $('#trText').value.split('\n');
  descarca(new Blob([TR.map((s, i) => `${i + 1}\n${ts(s.start)} --> ${ts(s.end)}\n${(linii[i] ?? s.text).trim()}\n`).join('\n')], { type: 'text/plain' }), 'subtitrari.srt');
};
$('#trCiteste').onclick = () => { $('#ttsText').value = $('#trText').value; ttsInfo(); location.hash = '#tts'; };

/* ---------- EFECTE SONORE (sintetizate) ---------- */
function zgomot(oc, sec, tip = 'alb'){
  const n = Math.round(oc.sampleRate * sec), b = oc.createBuffer(2, n, oc.sampleRate);
  for (let c = 0; c < 2; c++){ const d = b.getChannelData(c); let b0 = 0, b1 = 0, b2 = 0, last = 0;
    for (let i = 0; i < n; i++){ const w = Math.random() * 2 - 1;
      if (tip === 'alb') d[i] = w;
      else if (tip === 'roz'){ b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2; }
      else { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } } }
  const s = oc.createBufferSource(); s.buffer = b; return s;
}
const plimbare = (param, oc, sec, min, max, pas = 0.5) => { let v = (min + max) / 2; for (let t = 0; t < sec; t += pas){ v = Math.max(min, Math.min(max, v + (Math.random() - 0.5) * (max - min) * 0.5)); param.linearRampToValueAtTime(v, t); } };
const SFX = {
  ploaie: ['🌧️ Ploaie', true, (oc, d, out) => { const z = zgomot(oc, d, 'roz'); lantuieste(z, biquad(oc, 'highpass', 400), biquad(oc, 'lowpass', 7000), out); z.start();
    for (let t = 0; t < d; t += Math.random() * 0.05){ const p = zgomot(oc, 0.02), g = oc.createGain(); g.gain.setValueAtTime(Math.random() * 0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.02); lantuieste(p, biquad(oc, 'bandpass', 2000 + Math.random() * 4000, 3), g, out); p.start(t); } }],
  vant: ['🌬️ Vânt', true, (oc, d, out) => { const z = zgomot(oc, d, 'roz'), f = biquad(oc, 'bandpass', 500, 1.5), g = oc.createGain(); plimbare(f.frequency, oc, d, 250, 1100, 0.8); plimbare(g.gain, oc, d, 0.3, 1.6, 1); lantuieste(z, f, g, out); z.start(); }],
  valuri: ['🌊 Valuri de mare', true, (oc, d, out) => { const z = zgomot(oc, d, 'roz'), f = biquad(oc, 'lowpass', 900), g = oc.createGain(); g.gain.value = 0.1;
    for (let t = 0; t < d; ){ const p = 5 + Math.random() * 4; g.gain.linearRampToValueAtTime(0.15, t); g.gain.linearRampToValueAtTime(1.3, t + p * 0.35); f.frequency.linearRampToValueAtTime(2600, t + p * 0.4); g.gain.linearRampToValueAtTime(0.15, t + p); f.frequency.linearRampToValueAtTime(700, t + p); t += p; }
    lantuieste(z, f, g, out); z.start(); }],
  foc: ['🔥 Foc de tabără', true, (oc, d, out) => { const z = zgomot(oc, d, 'maro'), g0 = oc.createGain(); g0.gain.value = 0.6; lantuieste(z, biquad(oc, 'lowpass', 400), g0, out); z.start();
    for (let t = 0; t < d; t += Math.random() * 0.15){ const p = zgomot(oc, 0.01), g = oc.createGain(); g.gain.setValueAtTime(Math.random() ** 2, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.01); lantuieste(p, biquad(oc, 'highpass', 1500 + Math.random() * 3000), g, out); p.start(t); } }],
  parau: ['💧 Pârâu', true, (oc, d, out) => { for (const fr of [900, 1800, 3200]){ const z = zgomot(oc, d), f = biquad(oc, 'bandpass', fr, 2), g = oc.createGain(); plimbare(g.gain, oc, d, 0.05, 0.6, 0.09); plimbare(f.frequency, oc, d, fr * 0.7, fr * 1.3, 0.12); lantuieste(z, f, g, out); z.start(); } }],
  roz: ['😴 Zgomot roz (somn)', true, (oc, d, out) => { const z = zgomot(oc, d, 'roz'); lantuieste(z, biquad(oc, 'lowpass', 8000), out); z.start(); }],
  maro: ['🌀 Zgomot maro (somn)', true, (oc, d, out) => { const z = zgomot(oc, d, 'maro'); lantuieste(z, biquad(oc, 'lowpass', 1200), out); z.start(); }],
  tunet: ['⛈️ Tunet', false, (oc, d, out) => { const z = zgomot(oc, 6, 'maro'), f = biquad(oc, 'lowpass', 900), g = oc.createGain(); g.gain.setValueAtTime(0.001, 0); g.gain.exponentialRampToValueAtTime(1.5, 0.08); g.gain.exponentialRampToValueAtTime(0.4, 1); g.gain.exponentialRampToValueAtTime(0.001, 6); f.frequency.exponentialRampToValueAtTime(120, 5); lantuieste(z, f, g, out); z.start();
    const c = zgomot(oc, 0.4), gc = oc.createGain(); gc.gain.setValueAtTime(0.8, 0); gc.gain.exponentialRampToValueAtTime(0.001, 0.4); lantuieste(c, biquad(oc, 'highpass', 1200), gc, out); c.start(); }, 6],
  whoosh: ['💨 Whoosh (tranziție)', false, (oc, d, out) => { const z = zgomot(oc, 1.4), f = biquad(oc, 'bandpass', 200, 2), g = oc.createGain(); f.frequency.setValueAtTime(200, 0); f.frequency.exponentialRampToValueAtTime(3500, 0.7); f.frequency.exponentialRampToValueAtTime(300, 1.4); g.gain.setValueAtTime(0.001, 0); g.gain.exponentialRampToValueAtTime(1.4, 0.65); g.gain.exponentialRampToValueAtTime(0.001, 1.4); lantuieste(z, f, g, out); z.start(); }, 1.4],
  clopotel: ['🔔 Clopoțel', false, (oc, d, out) => { const f0 = 600 + Math.random() * 500; for (const [r, a] of [[1, 1], [2.76, 0.5], [5.4, 0.25], [8.9, 0.12]]){ const o = oc.createOscillator(), g = oc.createGain(); o.frequency.value = f0 * r; g.gain.setValueAtTime(a * 0.4, 0); g.gain.exponentialRampToValueAtTime(0.0001, 3.5 / r ** 0.3); o.connect(g).connect(out); o.start(); } }, 4],
  notificare: ['📳 Notificare', false, (oc, d, out) => { [[880, 0], [1320, 0.12]].forEach(([f, t]) => { const o = oc.createOscillator(), g = oc.createGain(); o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35); o.connect(g).connect(out); o.start(t); o.stop(t + 0.4); }); }, 0.6],
  inima: ['❤️ Bătăi de inimă', true, (oc, d, out) => { for (let t = 0; t < d; t += 0.9){ [[0, 1], [0.22, 0.7]].forEach(([dt, a]) => { const o = oc.createOscillator(), g = oc.createGain(); o.frequency.setValueAtTime(70, t + dt); o.frequency.exponentialRampToValueAtTime(40, t + dt + 0.12); g.gain.setValueAtTime(0.0001, t + dt); g.gain.exponentialRampToValueAtTime(a, t + dt + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.16); o.connect(g).connect(out); o.start(t + dt); o.stop(t + dt + 0.2); }); } }],
  ceas: ['⏰ Ceas (tic-tac)', true, (oc, d, out) => { for (let t = 0, i = 0; t < d; t += 0.5, i++){ const p = zgomot(oc, 0.015), g = oc.createGain(); g.gain.setValueAtTime(0.7, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.015); lantuieste(p, biquad(oc, 'bandpass', i % 2 ? 3200 : 2400, 8), g, out); p.start(t); } }],
};
$('#sfxLista').innerHTML = Object.entries(SFX).map(([k, [n]]) => `<button type="button" data-s="${k}">${n}</button>`).join('');
$('#sfxLista').onclick = e => { const b = e.target.closest('button'); if (b) ocupat(b, async () => {
  const [nume, ambient, fn, fix] = SFX[b.dataset.s], d = ambient ? +$('#sfxDur').value : fix, sr = 44100;
  const oc = new OfflineAudioContext(2, Math.round(sr * d), sr), out = oc.createGain();
  if (ambient){ out.gain.setValueAtTime(0, 0); out.gain.linearRampToValueAtTime(1, Math.min(1.5, d / 4)); out.gain.setValueAtTime(1, Math.max(0, d - Math.min(1.5, d / 4))); out.gain.linearRampToValueAtTime(0, d); }
  out.connect(oc.destination); fn(oc, d, out);
  const r = await oc.startRendering();
  rezultat('#sfxRez', wav(normalizeaza([r.getChannelData(0), r.getChannelData(1)], 0.85), sr), `${nume} – ${sec(d)}`, 'Creat în Glas Studio: îl poți folosi oriunde, fără mențiuni.');
}); };
$('#sfxCauta').onclick = e => ocupat(e.target, async () => {
  const q = $('#sfxQ').value.trim(); if (!q) throw new Error('Scrie ce sunet cauți (în engleză).');
  const r = await fetch('https://api.openverse.org/v1/audio/?' + new URLSearchParams({ q, license_type: 'commercial', page_size: '12' }));
  if (!r.ok) throw new Error('Openverse nu răspunde acum (' + r.status + ').');
  const rez = (await r.json()).results || [];
  $('#sfxGasite').innerHTML = rez.length ? rez.map(a => { const cr = `„${a.title}” de ${a.creator || 'autor necunoscut'}, licență ${String(a.license).toUpperCase()} ${a.license_version || ''} (${a.foreign_landing_url})`;
    return `<div class="clip"><b>${esc(a.title)}<br><span class="h">${esc(a.creator || '')} · ${esc(String(a.license).toUpperCase())}${a.duration ? ' · ' + sec(a.duration / 1000) : ''}</span></b><audio controls preload="none" src="${esc(a.url)}"></audio><a href="${esc(a.url)}" target="_blank" rel="noopener" download><button type="button">⬇ Descarcă</button></a><button type="button" data-cr="${esc(cr)}">📋 Mențiune</button></div>`; }).join('')
    : '<p class="h">Nimic găsit. Încearcă alt cuvânt, în engleză.</p>';
});
$('#sfxGasite').onclick = async e => { const b = e.target.closest('[data-cr]'); if (b){ await navigator.clipboard.writeText(b.dataset.cr); toast('Mențiunea e copiată: pune-o în descrierea clipului.'); } };

/* ---------- SETĂRI ---------- */
$('#stCheie').value = cheie();
$('#stModT').value = localStorage.getItem('glas-mod-t') || 'whisper-large-v3-turbo';
$('#stModL').value = localStorage.getItem('glas-mod-l') || 'openai/gpt-oss-120b';
$('#stModT').onchange = () => localStorage.setItem('glas-mod-t', $('#stModT').value.trim());
$('#stModL').onchange = () => localStorage.setItem('glas-mod-l', $('#stModL').value.trim());
$('#stSalv').onclick = () => { const k = $('#stCheie').value.trim(); if (!/^gsk_/.test(k)) return toast('Cheia Groq începe cu gsk_. Verifică ce ai copiat.'); localStorage.setItem(CHEIE, k); arataNevoieCheie(); toast('Cheia e salvată în acest browser.'); };
$('#stSterge').onclick = () => { localStorage.removeItem(CHEIE); $('#stCheie').value = ''; arataNevoieCheie(); toast('Cheia e ștearsă din browser.'); };
async function afiseazaVoci(){ const l = []; for (const id of Object.keys(VOCI)) if (await esteDescarcata(id)) l.push(VOCI[id].nume); $('#stVoci').innerHTML = `<p class="h">${l.length ? 'Descărcate: ' + esc(l.join(', ')) : 'Nicio voce descărcată încă.'}</p>`; }
$('#stStergeVoci').onclick = async () => { await stergeVocile(); afiseazaVoci(); arataLicenta(); toast('Vocile au fost șterse din browser.'); };

arataNevoieCheie(); ruta();
// pentru teste și pentru Cadru
window.glas = { genereazaVoce, setariTts, vociMele, cuvinte, vorbeste, curata, schimbaTon, aplicaEfect, wav, SFX, transcrie, traduce };
