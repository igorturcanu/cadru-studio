// Legătura cu modelele: Gemini (cheie gratuită de la Google AI Studio), orice serviciu
// compatibil OpenAI (OpenRouter cu modele :free, Groq, Ollama pe calculator) și un model demo fără cheie.
import { scheme } from './unelte.js';

export const FURNIZORI = {
  gemini: { nume: 'Google Gemini (gratuit cu cheie din AI Studio)', model: 'gemini-flash-latest', cheieLink: 'https://aistudio.google.com/apikey' },
  openai: { nume: 'Compatibil OpenAI (OpenRouter, Groq, Ollama…)', model: 'openrouter/free', adresa: 'https://openrouter.ai/api/v1', cheieLink: 'https://openrouter.ai/keys' },
  demo: { nume: 'Demo fără cheie (doar comenzi simple)', model: 'demo' },
};

async function cerere(url, opt, semnal) {
  let r;
  try { r = await fetch(url, { ...opt, signal: semnal }); }
  catch (e) { if (e.name === 'AbortError') throw e; throw new Error('Nu pot ajunge la model (internet sau adresă greșită).'); }
  const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch { /* răspuns care nu e JSON */ }
  if (!r.ok) {
    const m = j?.error?.message || j?.message || text.slice(0, 300);
    if (r.status === 429) throw new Error('Limita gratuită s-a umplut pentru moment (429). Așteaptă un minut sau alege alt model. ' + m);
    if (r.status === 401 || r.status === 403) throw new Error('Cheia nu e bună sau nu are voie la acest model (' + r.status + '). ' + m);
    throw new Error(`Modelul a răspuns ${r.status}: ${m}`);
  }
  if (!j) throw new Error('Răspuns ciudat de la model (nu e JSON).');
  return j;
}

// ---------- Gemini ----------
function laGemini(istoric) {
  const c = [];
  for (const m of istoric) {
    if (m.rol === 'om') c.push({ role: 'user', parts: [{ text: m.text }] });
    else if (m.rol === 'model') c.push({ role: 'model', parts: m.raw?.gemini || [...(m.text ? [{ text: m.text }] : []), ...(m.apeluri || []).map(a => ({ functionCall: { name: a.nume, args: a.args } }))] });
    else if (m.rol === 'rezultate') c.push({ role: 'user', parts: m.rezultate.map(r => ({ functionResponse: { name: r.nume, ...(r.gid ? { id: r.gid } : {}), response: r.eroare ? { eroare: r.text } : { rezultat: r.text } } })) });
  }
  // Gemini vrea roluri care alternează: unim rândurile „user” care vin unul după altul
  const unit = [];
  for (const x of c) { const u = unit[unit.length - 1]; if (u && u.role === x.role && x.role === 'user') u.parts = [...u.parts, ...x.parts]; else unit.push({ role: x.role, parts: [...x.parts] }); }
  return unit;
}
async function gemini(cfg, { sistem, istoric, unelte, semnal }) {
  const model = (cfg.model || FURNIZORI.gemini.model).replace(/^models\//, '');
  const corp = { systemInstruction: { parts: [{ text: sistem }] }, contents: laGemini(istoric), generationConfig: { temperature: 0.4 } };
  if (unelte.length) corp.tools = [{ functionDeclarations: scheme(unelte) }];
  const j = await cerere(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': cfg.cheie }, body: JSON.stringify(corp) }, semnal);
  const cand = j.candidates?.[0];
  if (!cand) throw new Error('Gemini nu a dat răspuns' + (j.promptFeedback?.blockReason ? ' (blocat: ' + j.promptFeedback.blockReason + ')' : '') + '.');
  const parts = cand.content?.parts || [];
  const text = parts.filter(p => p.text && !p.thought).map(p => p.text).join('');
  const apeluri = parts.filter(p => p.functionCall).map((p, i) => ({ id: p.functionCall.id || 'g' + Date.now() + i, gid: p.functionCall.id, nume: p.functionCall.name, args: p.functionCall.args || {} }));
  if (!text && !apeluri.length && cand.finishReason && cand.finishReason !== 'STOP') throw new Error('Gemini s-a oprit: ' + cand.finishReason);
  return { text, apeluri, raw: { gemini: parts }, tokeni: { intrare: j.usageMetadata?.promptTokenCount || 0, iesire: j.usageMetadata?.candidatesTokenCount || 0 } };
}

// ---------- compatibil OpenAI ----------
function laOpenAI(sistem, istoric) {
  const m = [{ role: 'system', content: sistem }];
  for (const x of istoric) {
    if (x.rol === 'om') m.push({ role: 'user', content: x.text });
    else if (x.rol === 'model') m.push({ role: 'assistant', content: x.text || null, ...(x.apeluri?.length ? { tool_calls: x.apeluri.map(a => ({ id: a.id, type: 'function', function: { name: a.nume, arguments: JSON.stringify(a.args) } })) } : {}) });
    else if (x.rol === 'rezultate') for (const r of x.rezultate) m.push({ role: 'tool', tool_call_id: r.id, content: (r.eroare ? 'EROARE: ' : '') + r.text });
  }
  return m;
}
async function openai(cfg, { sistem, istoric, unelte, semnal }) {
  const baza = (cfg.adresa || FURNIZORI.openai.adresa).replace(/\/+$/, '');
  const corp = { model: cfg.model || FURNIZORI.openai.model, messages: laOpenAI(sistem, istoric), temperature: 0.4 };
  if (unelte.length) corp.tools = scheme(unelte).map(f => ({ type: 'function', function: f }));
  const j = await cerere(baza + '/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', ...(cfg.cheie ? { authorization: 'Bearer ' + cfg.cheie } : {}) }, body: JSON.stringify(corp) }, semnal);
  const msg = j.choices?.[0]?.message; if (!msg) throw new Error('Modelul nu a dat răspuns.');
  const apeluri = (msg.tool_calls || []).map(t => { let a = {}; try { a = JSON.parse(t.function.arguments || '{}'); } catch { a = { _greseala: t.function.arguments }; } return { id: t.id, nume: t.function.name, args: a }; });
  return { text: msg.content || '', apeluri, raw: null, tokeni: { intrare: j.usage?.prompt_tokens || 0, iesire: j.usage?.completion_tokens || 0 } };
}

// ---------- demo, fără internet ----------
let demoN = 0;
async function demo(cfg, { istoric }) {
  await new Promise(r => setTimeout(r, 250));
  const ult = istoric[istoric.length - 1];
  const id = () => 'd' + (++demoN);
  if (ult?.rol === 'rezultate') {
    const r = ult.rezultate[0];
    return { text: r.eroare ? `Nu a mers: ${r.text}` : `Gata (${r.nume}). Rezultatul:\n\n\`\`\`\n${r.text.slice(0, 3000)}\n\`\`\``, apeluri: [], tokeni: { intrare: 0, iesire: 0 } };
  }
  const t = (ult?.text || '').trim(); let m;
  const A = (nume, args) => ({ text: '', apeluri: [{ id: id(), nume, args }], tokeni: { intrare: 0, iesire: 0 } });
  if ((m = t.match(/^(?:cite[șs]te|deschide|arat[ăa]-mi)\s+(\S+)/i))) return A('citeste_fisier', { cale: m[1] });
  if ((m = t.match(/^(?:creeaz[ăa]|scrie)\s+(\S+\.\w+)(?:\s*(?:cu|:)\s*([\s\S]+))?/i))) return A('scrie_fisier', { cale: m[1], continut: m[2] || `// ${m[1]}\nconsole.log('Salut de la Meșter!');\n` });
  if ((m = t.match(/^(?:caut[ăa]|g[ăa]se[șs]te textul)\s+"?([^"]+?)"?$/i))) return A('cauta_text', { model: m[1] });
  if ((m = t.match(/^(?:ruleaz[ăa]|execut[ăa])\s+([\s\S]+)/i))) return A('terminal', { comanda: m[1], descriere: 'comanda cerută' });
  if ((m = t.match(/^(?:înlocuie[șs]te|inlocuieste)\s+"([^"]+)"\s+cu\s+"([^"]*)"\s+în\s+(\S+)/i))) return A('editeaza_fisier', { cale: m[3], text_vechi: m[1], text_nou: m[2] });
  if (/^(?:listeaz[ăa]|ce fi[șs]iere)/i.test(t)) return A('listeaza', { cale: '.' });
  if (/^(?:f[ăa] un plan|sarcini)/i.test(t)) return A('sarcini', { lista: [{ text: 'Citesc fișierele', stare: 'gata' }, { text: 'Fac schimbarea', stare: 'in_lucru' }, { text: 'Verific', stare: 'de_facut' }] });
  return { text: 'Sunt modelul **demo**: înțeleg doar comenzi simple, ca să vezi cum merg instrumentele:\n\n- `citește /MESTER.md`\n- `creează /salut.js cu console.log(2+2)`\n- `caută salut`\n- `rulează js /salut.js`\n- `înlocuiește "2+2" cu "3*3" în /salut.js`\n- `listează`, `fă un plan`\n\nPentru o discuție adevărată (scrie cod, repară, explică) pune o cheie gratuită Gemini în **Setări**.', apeluri: [], tokeni: { intrare: 0, iesire: 0 } };
}

export async function trimite(cfg, cerereModel) {
  if (cfg.furnizor === 'demo') return demo(cfg, cerereModel);
  if (!cfg.cheie && cfg.furnizor === 'gemini') throw new Error('Lipsește cheia Gemini. Deschide Setări și pune cheia gratuită din AI Studio.');
  return cfg.furnizor === 'openai' ? openai(cfg, cerereModel) : gemini(cfg, cerereModel);
}

export async function listaModele(cfg) {
  if (cfg.furnizor === 'gemini') {
    const j = await cerere('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': cfg.cheie } });
    return (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => m.name.replace(/^models\//, ''));
  }
  if (cfg.furnizor === 'openai') {
    const j = await cerere((cfg.adresa || FURNIZORI.openai.adresa).replace(/\/+$/, '') + '/models', { headers: cfg.cheie ? { authorization: 'Bearer ' + cfg.cheie } : {} });
    return (j.data || []).map(m => m.id).sort((a, b) => (b.includes(':free') - a.includes(':free')) || a.localeCompare(b));
  }
  return ['demo'];
}
