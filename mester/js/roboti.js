// Roboții lui Igor de pe GitHub Actions (fabrica, foto, muzică, dispecer…), pe care Meșter îi poate porni.
// Lista e în roboti.json. Pornirea merge doar cu tokenul din Setări (drept „Actions: Read and write”),
// deci pe site-ul public nimeni altcineva nu-i poate porni.
const API = 'https://api.github.com';
let ROBOTI = [];

export async function incarcaRoboti() {
  try { const r = await fetch('roboti.json'); if (r.ok) ROBOTI = ((await r.json()).roboti || []).filter(valid); }
  catch (e) { console.warn('Nu pot citi roboti.json:', e.message); }
  return ROBOTI;
}
const valid = (x) => x && /^[\w-]+$/.test(x.id) && /^[\w.-]+\/[\w.-]+$/.test(x.depozit) && /^[\w.-]+\.ya?ml$/.test(x.fisier);
export const roboti = () => ROBOTI;
export const robot = (id) => ROBOTI.find(x => x.id === id);

async function gh(token, cale, opt = {}) {
  if (!token) throw new Error('Pune tokenul GitHub în Setări (cu dreptul „Actions: Read and write”). Fără el, roboții nu pornesc: așa nu-i poate porni nimeni altcineva de pe site.');
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 20000);
  let r;
  try { r = await fetch(API + cale, { ...opt, signal: ac.signal, headers: { accept: 'application/vnd.github+json', authorization: 'Bearer ' + token, ...(opt.body ? { 'content-type': 'application/json' } : {}) } }); }
  catch (e) { throw new Error('GitHub nu răspunde (fără internet?)'); } finally { clearTimeout(t); }
  if (r.status === 204) return {};
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`GitHub ${r.status}: ${j.message || 'eroare'}` + (r.status === 403 || r.status === 404 ? ' (tokenul are nevoie de „Actions: Read and write” pe acest depozit)' : ''));
  return j;
}

// verifică și curăță parametrii: doar intrările cunoscute ale robotului, text scurt, variantele permise
export function parametri(r, dati = {}) {
  const rez = {};
  const necunoscute = Object.keys(dati || {}).filter(k => !r.intrari.some(i => i.nume === k));
  if (necunoscute.length) throw new Error(`Robotul „${r.nume}” nu are: ${necunoscute.join(', ')}. Are: ${r.intrari.map(i => i.nume).join(', ') || 'nimic'}.`);
  for (const i of r.intrari) {
    let v = dati?.[i.nume]; v = v == null || v === '' ? (i.implicit ?? '') : String(v).trim();
    if (/[\x00-\x1f\x7f]/.test(v)) throw new Error(`„${i.eticheta}” trebuie să fie pe un singur rând, fără caractere ascunse.`);
    if (v.length > 500) throw new Error(`„${i.eticheta}” e prea lung (cel mult 500 de caractere).`);
    if (i.optiuni && v && !i.optiuni.includes(v)) throw new Error(`„${i.eticheta}” poate fi doar: ${i.optiuni.join(', ')}.`);
    if (i.obligatoriu && !v) throw new Error(`Lipsește „${i.eticheta}”.`);
    if (v !== '') rez[i.nume] = v;
  }
  return rez;
}

const asteapta = (ms) => new Promise(r => setTimeout(r, ms));
// pornește robotul și caută rularea abia pornită, ca să dea linkul ei
export async function pornesteRobot(token, id, dati, pauza = 2500) {
  const r = robot(id); if (!r) throw new Error(`Nu știu robotul „${id}”. Roboți: ${ROBOTI.map(x => x.id).join(', ')}.`);
  const inputs = parametri(r, dati);
  const info = await gh(token, `/repos/${r.depozit}`);
  const start = Date.now() - 15000;
  await gh(token, `/repos/${r.depozit}/actions/workflows/${r.fisier}/dispatches`, { method: 'POST', body: JSON.stringify({ ref: info.default_branch || 'main', inputs }) });
  for (let k = 0; k < 5; k++) {
    await asteapta(pauza);
    const l = await gh(token, `/repos/${r.depozit}/actions/workflows/${r.fisier}/runs?event=workflow_dispatch&per_page=5`).catch(() => ({ workflow_runs: [] }));
    const run = (l.workflow_runs || []).find(x => Date.parse(x.created_at) >= start);
    if (run) return { robot: r, inputs, id: run.id, url: run.html_url, stare: run.status };
  }
  return { robot: r, inputs, id: null, url: `https://github.com/${r.depozit}/actions/workflows/${r.fisier}`, stare: 'pornit' };
}

const STARI = { queued: 'la rând', in_progress: 'lucrează', completed: 'gata', waiting: 'așteaptă', requested: 'cerut', pending: 'în așteptare' };
const REZ = { success: '✅ reușit', failure: '❌ eșuat', cancelled: '⏹ oprit', skipped: 'sărit', timed_out: '⌛ prea lung' };
export const stareText = (x) => x.status === 'completed' ? (REZ[x.conclusion] || x.conclusion || 'gata') : (STARI[x.status] || x.status);
const simplu = (x) => ({ id: x.id, nume: x.name, stare: stareText(x), gata: x.status === 'completed', reusit: x.conclusion === 'success', url: x.html_url, pornit: x.created_at });

// ultimele rulări ale roboților din listă (toate depozitele lor)
export async function ultimeleRulari(token, n = 10) {
  const depozite = [...new Set(ROBOTI.map(x => x.depozit))]; const fisiere = new Set(ROBOTI.map(x => x.fisier));
  const toate = [];
  for (const d of depozite) {
    const l = await gh(token, `/repos/${d}/actions/runs?per_page=30`);
    toate.push(...(l.workflow_runs || []).filter(x => fisiere.has((x.path || '').split('/').pop())).map(x => ({ ...simplu(x), depozit: d })));
  }
  return toate.sort((a, b) => Date.parse(b.pornit) - Date.parse(a.pornit)).slice(0, n);
}

// starea unei rulări; când e gata, și rezultatele (Release-urile făcute după pornire)
export async function stareRulare(token, depozit, id) {
  if (!ROBOTI.some(x => x.depozit === depozit) || !/^\d+$/.test(String(id))) throw new Error('Rulare necunoscută (doar depozitele roboților)');
  const x = await gh(token, `/repos/${depozit}/actions/runs/${id}`);
  const rez = { ...simplu(x), depozit, rezultate: [] };
  if (rez.gata) {
    let rel = []; try { rel = await gh(token, `/repos/${depozit}/releases?per_page=5`); } catch (e) { rez.eroare = 'Nu pot citi rezultatele: ' + e.message; }
    rez.rezultate = (Array.isArray(rel) ? rel : []).filter(r => Date.parse(r.created_at) >= Date.parse(x.created_at))
      .map(r => ({ nume: r.name || r.tag_name, url: r.html_url, fisiere: (r.assets || []).slice(0, 12).map(a => ({ nume: a.name, url: a.browser_download_url })) }));
    // unii roboți (ex. Mărește la 4K) lasă fișierele la „Artifacts”, pe pagina rulării (se descarcă cu contul GitHub)
    let art = {}; try { art = await gh(token, `/repos/${depozit}/actions/runs/${id}/artifacts`); } catch (e) { /* fără artifacts: rămân Release-urile */ }
    for (const a of (art.artifacts || []).filter(a => !a.expired).slice(0, 5))
      rez.rezultate.push({ nume: `${a.name} (Artifacts, ${Math.max(1, Math.round(a.size_in_bytes / 1048576))} MB)`, url: x.html_url + '#artifacts', fisiere: [] });
  }
  return rez;
}
