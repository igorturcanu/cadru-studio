// GitHub: aduce fișierele unui depozit în spațiul de lucru și trimite schimbările ca pull request.
// Tokenul tău rămâne doar în acest browser (localStorage).
const API = 'https://api.github.com';
async function gh(token, cale, opt = {}) {
  const r = await fetch(API + cale, { ...opt, headers: { accept: 'application/vnd.github+json', ...(token ? { authorization: 'Bearer ' + token } : {}), ...(opt.body ? { 'content-type': 'application/json' } : {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`GitHub ${r.status}: ${j.message || 'eroare'}${r.status === 404 ? ' (depozit greșit sau fără acces)' : ''}`);
  return j;
}
const b64 = (t) => { const b = new TextEncoder().encode(t); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const dinB64 = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\n/g, '')), c => c.charCodeAt(0)));
const TEXT = /\.(js|mjs|cjs|ts|tsx|jsx|json|md|txt|html?|css|scss|py|sh|ya?ml|toml|xml|svg|csv|ini|cfg|env\.example|gitignore|java|kt|c|h|cpp|cs|go|rs|rb|php|sql|vue|svelte)$|(^|\/)(README|LICENSE|Makefile|Dockerfile|\.gitignore)$/i;

export async function aduceDepozit(token, depozit, ramura, fs, progres = () => {}, dosar = '') {
  const [owner, repo, ...rest] = depozit.split('/'); if (!owner || !repo || rest.length || !/^[\w.-]+$/.test(owner) || !/^[\w.-]+$/.test(repo) || /^\.+$/.test(owner) || /^\.+$/.test(repo)) throw new Error('Scrie depozitul ca autor/nume');
  const info = await gh(token, `/repos/${owner}/${repo}`); ramura = ramura || info.default_branch;
  const ref = await gh(token, `/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(ramura)}`);
  const arbore = await gh(token, `/repos/${owner}/${repo}/git/trees/${ref.object.sha}?recursive=1`);
  dosar = String(dosar || '').replace(/^\/+|\/+$/g, '');
  // fișierele text, întâi cele de sus (cele mai importante), cel mult 400; cu „dosar” doar o parte din depozit
  const alese = arbore.tree.filter(x => x.type === 'blob' && x.size < 300000 && TEXT.test(x.path) && !/(^|\/)(node_modules|vendor|dist|build)\//.test(x.path) && (!dosar || x.path.startsWith(dosar + '/')))
    .sort((a, b) => (a.path.split('/').length - b.path.split('/').length) || a.path.localeCompare(b.path)).slice(0, 400);
  // fără token, textele vin de la raw.githubusercontent.com (nu consumă limita de 60 de cereri pe oră a API-ului)
  const origine = {}; let i = 0;
  for (const x of alese) {
    let t;
    if (token) t = dinB64((await gh(token, `/repos/${owner}/${repo}/git/blobs/${x.sha}`)).content);
    else { const r = await fetch(`https://raw.githubusercontent.com/${owner}/${repo}/${ref.object.sha}/${x.path.split('/').map(encodeURIComponent).join('/')}`); if (!r.ok) throw new Error(`Nu pot aduce ${x.path} (${r.status})`); t = await r.text(); }
    origine['/' + x.path] = t; progres(++i, alese.length);
  }
  // abia acum, când totul a venit, înlocuim fișierele
  fs.fis.clear(); fs.dosare = new Set(['/']);
  for (const [c, t] of Object.entries(origine)) fs.scrie(c, t);
  return { depozit, ramura, dosar, baza: ref.object.sha, origine, sarite: arbore.tree.filter(x => x.type === 'blob' && (!dosar || x.path.startsWith(dosar + '/'))).length - alese.length, taiat: !!arbore.truncated };
}

export function schimbari(fs, legatura) {
  const rez = [];
  for (const [c, t] of fs.fis) if (c.startsWith('/') && legatura.origine[c] !== t) rez.push({ cale: c, tip: c in legatura.origine ? 'schimbat' : 'nou' });
  for (const c of Object.keys(legatura.origine)) if (!fs.fis.has(c)) rez.push({ cale: c, tip: 'sters' });
  return rez;
}

export async function trimitePR(token, fs, legatura, titlu, descriere) {
  const [owner, repo] = legatura.depozit.split('/'); const lista = schimbari(fs, legatura);
  if (!lista.length) throw new Error('Nu e nicio schimbare față de depozit.');
  const ref = await gh(token, `/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(legatura.ramura)}`);
  const commitBaza = await gh(token, `/repos/${owner}/${repo}/git/commits/${ref.object.sha}`);
  const tree = [];
  for (const s of lista) {
    if (s.tip === 'sters') tree.push({ path: s.cale.slice(1), mode: '100644', type: 'blob', sha: null });
    else { const b = await gh(token, `/repos/${owner}/${repo}/git/blobs`, { method: 'POST', body: JSON.stringify({ content: b64(fs.fis.get(s.cale)), encoding: 'base64' }) }); tree.push({ path: s.cale.slice(1), mode: '100644', type: 'blob', sha: b.sha }); }
  }
  const arbore = await gh(token, `/repos/${owner}/${repo}/git/trees`, { method: 'POST', body: JSON.stringify({ base_tree: commitBaza.tree.sha, tree }) });
  const commit = await gh(token, `/repos/${owner}/${repo}/git/commits`, { method: 'POST', body: JSON.stringify({ message: titlu, tree: arbore.sha, parents: [ref.object.sha] }) });
  const nume = 'mester/' + new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '') + '-' + Math.random().toString(36).slice(2, 6);
  await gh(token, `/repos/${owner}/${repo}/git/refs`, { method: 'POST', body: JSON.stringify({ ref: 'refs/heads/' + nume, sha: commit.sha }) });
  const pr = await gh(token, `/repos/${owner}/${repo}/pulls`, { method: 'POST', body: JSON.stringify({ title: titlu, head: nume, base: legatura.ramura, body: descriere }) });
  for (const s of lista) { if (s.tip === 'sters') delete legatura.origine[s.cale]; else legatura.origine[s.cale] = fs.fis.get(s.cale); }
  return { url: pr.html_url, numar: pr.number, ramura: nume, fisiere: lista.length };
}

// toate depozitele contului (și cele private), cu tokenul omului
export async function listaDepozite(token) {
  if (!token) throw new Error('Pune tokenul GitHub în Setări, ca să văd toate depozitele tale (și pe cele private).');
  const toate = [];
  for (let pagina = 1; pagina <= 10; pagina++) {
    const l = await gh(token, `/user/repos?per_page=100&page=${pagina}&sort=pushed&affiliation=owner,collaborator,organization_member`);
    toate.push(...l); if (l.length < 100) break;
  }
  return toate.map(r => ({ depozit: r.full_name, nume: r.name, descriere: r.description || '', privat: r.private, site: r.homepage || (r.has_pages ? `https://${r.owner.login.toLowerCase()}.github.io/${r.name}/` : '') }));
}
