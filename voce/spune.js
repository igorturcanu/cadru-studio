// Glas „spune”: citește cu voce un text scurt, din orice pagină a site-ului (Planora, Cadru…).
// Dacă vocea Mihai e deja descărcată (din Glas Studio sau din Cadru), vorbește cu ea, gratuit, în browser.
// Altfel folosește vocea proprie a browserului, ca să nu descarce 63 MB fără să ceri.
// Folosire: const { spune, opreste } = await import('…/voce/spune.js'); await spune('Gata, am pus gardul.');
const MIHAI = 'ro_RO-mihai-medium';
let ctx = null, sursa = null, rand = 0;

// e gata vocea Glas (descărcată pe dispozitivul ăsta)?
export async function glasGata(voce = MIHAI){
  try { const m = await import('./piper.js'); return await m.esteDescarcata(voce); } catch { return false; }
}

export function opreste(){
  rand++;
  try { sursa && sursa.stop(); } catch {}
  sursa = null;
  try { window.speechSynthesis && speechSynthesis.cancel(); } catch {}
}

// Întoarce cu ce a vorbit: 'glas', 'browser', 'oprit' sau 'fara' (nicio voce pe dispozitiv).
// lang: limba textului ('ro', 'en'…). Mihai citește doar româna; pentru alte limbi vorbește browserul.
// descarca: true = descarcă Mihai dacă lipsește (doar când omul a cerut asta).
export async function spune(text, { lang = 'ro', voce = MIHAI, viteza = 1, descarca = false, onProgres } = {}){
  opreste(); const eu = rand;
  text = String(text || '').trim(); if (!text) return 'fara';
  if (String(lang).slice(0, 2) === 'ro'){
    try {
      const m = await import('./piper.js');
      if (descarca || await m.esteDescarcata(voce)){
        const { pcm, sr } = await m.vorbeste(text, { voce, viteza, onProgres });
        if (eu !== rand) return 'oprit';
        ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
        if (ctx.state === 'suspended') await ctx.resume();
        const b = ctx.createBuffer(1, pcm.length, sr); b.copyToChannel(pcm, 0);
        const s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); sursa = s;
        await new Promise((r) => { s.onended = r; s.start(); });
        return eu === rand ? 'glas' : 'oprit';
      }
    } catch (e) { console.warn('Glas nu a putut vorbi, trec pe vocea browserului:', e); }
  }
  if (eu !== rand) return 'oprit';
  return citesteBrowser(text, lang, viteza, eu);
}

function citesteBrowser(text, lang, viteza, eu){
  const ss = window.speechSynthesis; if (!ss || !window.SpeechSynthesisUtterance) return Promise.resolve('fara');
  const l = String(lang).slice(0, 2).toLowerCase();
  const v = ss.getVoices().find((x) => x.lang.toLowerCase().startsWith(l));
  // pe paragrafe: Chrome taie uneori frazele foarte lungi
  const parti = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  return new Promise((r) => {
    parti.forEach((p, i) => {
      const u = new SpeechSynthesisUtterance(p); u.lang = v ? v.lang : l; if (v) u.voice = v; u.rate = 0.95 / viteza;
      if (i === parti.length - 1) u.onend = () => r(eu === rand ? 'browser' : 'oprit');
      u.onerror = () => r(eu === rand ? 'browser' : 'oprit');
      ss.speak(u);
    });
  });
}
