// Unelte de sunet Glas, fără legături cu pagina: le folosesc și Glas Studio și Cadru Studio.
import { vorbeste, cuvinte } from './piper.js';

export function wav(canale, sr){
  if (canale instanceof Float32Array) canale = [canale];
  const nc = canale.length, n = canale[0].length, dv = new DataView(new ArrayBuffer(44 + n * nc * 2));
  const w = (o, s) => [...s].forEach((c, i) => dv.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); dv.setUint32(4, 36 + n * nc * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, nc, true); dv.setUint32(24, sr, true);
  dv.setUint32(28, sr * nc * 2, true); dv.setUint16(32, nc * 2, true); dv.setUint16(34, 16, true); w(36, 'data'); dv.setUint32(40, n * nc * 2, true);
  let p = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < nc; c++){ const v = Math.max(-1, Math.min(1, canale[c][i])); dv.setInt16(p, v < 0 ? v * 32768 : v * 32767, true); p += 2; }
  return new Blob([dv.buffer], { type: 'audio/wav' });
}
export function normalizeaza(chs, varf = 0.95){
  if (chs instanceof Float32Array) chs = [chs];
  let m = 0; for (const c of chs) for (let i = 0; i < c.length; i++) m = Math.max(m, Math.abs(c[i]));
  if (m > 0) { const g = varf / m; for (const c of chs) for (let i = 0; i < c.length; i++) c[i] *= g; }
  return chs.length === 1 ? chs[0] : chs;
}
// Schimbă tonul fără să schimbe viteza: WSOLA (întinde în timp) + reeșantionare.
export function intinde(x, f, sr){
  const N = sr > 30000 ? 2048 : 1024, Hs = N / 4, Ha = Hs / f, tol = N / 8;
  const outLen = Math.ceil(x.length * f) + N, y = new Float32Array(outLen), ws = new Float32Array(outLen);
  const win = new Float32Array(N); for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
  let prev = 0;
  for (let k = 0; ; k++){
    const outPos = k * Hs, nom = Math.round(k * Ha);
    if (nom + N + tol >= x.length || outPos + N >= outLen) break;
    let best = 0;
    if (k > 0){
      const ref = prev + Hs; let bestC = -Infinity;
      for (let d = -tol; d <= tol; d += 2){
        const s = nom + d; if (s < 0) continue; let c = 0;
        for (let i = 0; i < N; i += 8) c += x[s + i] * x[ref + i];
        if (c > bestC) { bestC = c; best = d; }
      }
    }
    const s = Math.max(0, nom + best); prev = s;
    for (let i = 0; i < N; i++){ y[outPos + i] += x[s + i] * win[i]; ws[outPos + i] += win[i]; }
  }
  for (let i = 0; i < outLen; i++) if (ws[i] > 1e-3) y[i] /= ws[i];
  return y;
}
export function schimbaTon(x, sr, semitone){
  if (!semitone) return x;
  const r = Math.pow(2, semitone / 12), y = intinde(x, r, sr), o = new Float32Array(x.length);
  for (let i = 0; i < o.length; i++){ const p = i * r, j = Math.floor(p), f = p - j; o[i] = (y[j] || 0) * (1 - f) + (y[j + 1] || 0) * f; }
  return o;
}
// Randare cu Web Audio: lant(oc, sursa) întoarce nodul final.
export async function randeaza(x, sr, lant, coada = 0, canale = 1){
  const oc = new OfflineAudioContext(canale, x.length + Math.round(coada * sr), sr);
  const b = oc.createBuffer(1, x.length, sr); b.copyToChannel(x, 0);
  const s = oc.createBufferSource(); s.buffer = b;
  lant(oc, s).connect(oc.destination); s.start();
  const r = await oc.startRendering();
  return canale === 1 ? r.getChannelData(0) : [r.getChannelData(0), r.getChannelData(1)];
}
export function impuls(oc, sec, decay = 3){
  const n = Math.round(oc.sampleRate * sec), b = oc.createBuffer(2, n, oc.sampleRate);
  for (let c = 0; c < 2; c++){ const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay); }
  return b;
}
export function biquad(oc, type, frequency, Q = 0.7, gain = 0){ const f = oc.createBiquadFilter(); f.type = type; f.frequency.value = frequency; f.Q.value = Q; f.gain.value = gain; return f; }
export function lantuieste(...n){ for (let i = 0; i < n.length - 1; i++) n[i].connect(n[i + 1]); return n[n.length - 1]; }

// Voce completă: Piper + ton + timbru + spațiu. Întoarce {pcm, sr, subs} (subs = rânduri cu timp pe cuvinte).
export async function genereazaVoce(text, voce, { viteza = 1, variatie = 1, pauza = 0.35, ton = 0, timbru = '', spatiu = '' } = {}, progres){
  const p = progres || (() => {});
  const { pcm, sr, fraze } = await vorbeste(text, { voce, viteza, variatie, pauza,
    onProgres: (a, t) => p(t ? a / t * 0.5 : 0.1, `Descarc vocea (o singură dată): ${Math.round(a / 1e6)}${t ? ' din ' + Math.round(t / 1e6) : ''} MB`),
    onBucata: (i, n) => p(0.5 + 0.5 * i / n, `Generez vocea: ${i} din ${n}`) });
  let y = schimbaTon(pcm, sr, ton);
  if (timbru || spatiu) y = await randeaza(y, sr, (oc, s) => {
    const n = [s];
    if (timbru === 'cald') n.push(biquad(oc, 'lowshelf', 220, 0.7, 4), biquad(oc, 'highshelf', 6000, 0.7, -3));
    if (timbru === 'clar') n.push(biquad(oc, 'highshelf', 3500, 0.7, 4), biquad(oc, 'lowshelf', 150, 0.7, -2));
    if (timbru === 'radio') n.push(biquad(oc, 'highpass', 180), biquad(oc, 'peaking', 2500, 1, 5), oc.createDynamicsCompressor());
    const uscat = lantuieste(...n); if (!spatiu) return uscat;
    const c = oc.createConvolver(); c.buffer = impuls(oc, spatiu === 'sala' ? 2 : 0.6, spatiu === 'sala' ? 3 : 4);
    const ud = oc.createGain(); ud.gain.value = spatiu === 'sala' ? 0.28 : 0.18; const m = oc.createGain(); uscat.connect(m); uscat.connect(c).connect(ud).connect(m); return m;
  }, spatiu === 'sala' ? 2 : spatiu ? 0.6 : 0);
  return { pcm: normalizeaza(y, 0.9), sr, subs: cuvinte(fraze) };
}
