// Meșter: ecranul (discuția, panoul cu fișiere, aprobările, comenzile slash).
import { Spatiu, normal, dbIa, dbPune } from './fs.js';
import { Terminal } from './shell.js';
import { UNELTE, NIVELURI, MODURI, comenziDin } from './unelte.js';
import { FURNIZORI, listaModele, eGratuit, greutate } from './modele.js';
import { Motor, citesteAgenti } from './motor.js';
import { md, scapa } from './markdown.js';
import { faZip } from './zip.js';
import { aduceDepozit, schimbari, trimitePR, listaDepozite } from './github.js';
import { verificaSecuritate, raportSecuritate } from './securitate.js';
import { incarcaRoboti, roboti, robot as robotDupaId, pornesteRobot, ultimeleRulari, stareRulare } from './roboti.js';

const $ = (s) => document.querySelector(s);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

// ---------- setări (rămân în acest browser) ----------
const CFG_IMPLICIT = { furnizor: 'demo', cheie: '', model: '', adresa: '', token: '', permise: [], interzise: [], mod: 'intreaba', spatiu: 'implicit' };
let cfg = { ...CFG_IMPLICIT };
try { cfg = { ...CFG_IMPLICIT, ...JSON.parse(localStorage.getItem('mester:cfg') || '{}') }; } catch { /* setări stricate: pornim cu cele implicite */ }
const salveazaCfg = () => localStorage.setItem('mester:cfg', JSON.stringify(cfg));
if (!FURNIZORI[cfg.furnizor]) cfg.furnizor = 'demo';
if (!['intreaba', 'editari', 'plan', 'automat'].includes(cfg.mod)) cfg.mod = 'intreaba';
const cfgModel = () => ({ furnizor: cfg.furnizor, cheie: cfg.furnizor === 'gemini' ? cfg.cheie : cfg.cheieOpenai || '', model: cfg.model || FURNIZORI[cfg.furnizor].model, adresa: cfg.adresa, ruteaza: cfg.ruteaza !== false, limitaCereri: cfg.limitaCereri || 40, ...(cfg.pauze ? { pauze: cfg.pauze } : {}) });

// ---------- spațiul de lucru ----------
const fs = new Spatiu(cfg.spatiu);
const terminal = new Terminal(fs);
let legatura = null; // depozitul GitHub adus, dacă e
let motor, sesiune;

const SEMINTE = {
  '/MESTER.md': '# Memoria proiectului\n\nAici scrii regulile tale pentru Meșter. Le citește la fiecare mesaj.\nAdaugi repede o regulă scriind în discuție un rând care începe cu #.\n\n- Răspunde în română.\n- Fă doar ce s-a cerut, cu soluția cea mai simplă care merge.\n',
  '/exemplu/salut.js': '// Un exemplu mic. Încearcă: „rulează js /exemplu/salut.js”\nfunction salut(nume) {\n  return `Salut, ${nume}!`;\n}\n\nconsole.log(salut("Igor"));\nconsole.log("2 + 2 =", 2 + 2);\n',
  '/exemplu/pagina.html': '<!doctype html>\n<html lang="ro">\n<head><meta charset="utf-8"><title>Pagina mea</title></head>\n<body>\n  <h1>Salut!</h1>\n  <p>Cere-i lui Meșter să schimbe pagina asta.</p>\n</body>\n</html>\n',
  '/.mester/comenzi/verifica.md': '---\ndescriere: Verifică un fișier și spune ce e de reparat\n---\nVerifică fișierul $ARGUMENTE: citește-l, rulează-l dacă e JavaScript (js fișier) și spune pe scurt ce merge, ce nu merge și ce ar fi mai bine. Nu schimba nimic fără să mă întrebi.\n',
  '/.mester/agenti/recenzent.md': '---\nname: recenzent\ndescription: Citește codul ca un coleg și caută greșeli\nunelte: citeste_fisier, listeaza, gaseste_fisiere, cauta_text\n---\nEști recenzentul. Citești codul cerut și scrii: greșelile (cu fișierul și rândul), ce e greu de înțeles, și 2-3 îmbunătățiri. Nu schimbi nimic.\n',
};

// ---------- afișarea mesajelor ----------
const mesaje = $('#mesaje');
const jos = () => { mesaje.scrollTop = mesaje.scrollHeight; };
function adaugaMesaj(tip, text) {
  const d = el('div', 'msg ' + tip);
  if (tip === 'model') { d.innerHTML = md(text); if ('speechSynthesis' in window) { const b = el('button', 'asculta', 'Ascultă'); b.type = 'button'; b.onclick = () => citesteCuVoce(d, b); d.appendChild(b); } } else d.textContent = text;
  mesaje.appendChild(d); jos(); return d;
}
mesaje.addEventListener('click', (e) => {
  const b = e.target.closest('.copiaza'); if (!b) return;
  navigator.clipboard?.writeText(b.nextElementSibling.textContent).then(() => { b.textContent = 'Copiat'; setTimeout(() => { b.textContent = 'Copiază'; }, 1200); }, () => { b.textContent = 'Nu pot copia'; });
});

const argScurt = (a) => { const x = a.args || {}; return x.cale || x.comanda || x.model || x.sarcina || x.url || x.intrebare || (x.lista ? x.lista.length + ' pași' : ''); };
function cardUnealta(a, u) {
  const d = el('details', 'unealta');
  d.innerHTML = `<summary><span class="nume">${scapa(u?.eticheta || a.nume)}</span><span class="arg">${scapa(String(argScurt(a)).slice(0, 200))}</span></summary><pre>…</pre>`;
  mesaje.appendChild(d); jos(); return d;
}
function rezultatUnealta(card, text, eroare) {
  card.classList.remove('asteapta'); card.classList.toggle('err', !!eroare);
  card.querySelector('pre').textContent = String(text).slice(0, 20000);
  card.querySelector('.aprobare')?.remove();
  if (eroare) card.open = true;
  jos(); actualizeazaArbore();
}
function arataDif(dif) {
  const box = el('div', 'dif'); let n = 0;
  // arătăm doar schimbările cu 2 rânduri de context
  const pastreaza = dif.map((x, i) => x.tip !== ' ' || dif.slice(Math.max(0, i - 2), i + 3).some(y => y.tip !== ' '));
  dif.forEach((x, i) => { if (!pastreaza[i]) { if (pastreaza[i - 1]) box.appendChild(el('div', 'la', '…')); return; } if (n++ > 600) return; const r = el('div', x.tip === '+' ? 'plus' : x.tip === '-' ? 'minus' : 'la'); r.textContent = x.tip + ' ' + x.text; box.appendChild(r); });
  return box;
}
function regulaMereu(a) {
  if (a.nume === 'noteaza_lectie') return null; // fiecare lecție se aprobă separat
  if (a.nume === 'terminal') {
    const { comenzi, redirect } = comenziDin(a.args.comanda);
    // pentru JavaScript, > în fișiere sau comenzi legate întrebăm de fiecare dată
    if (comenzi.length !== 1 || redirect || /^(js|node)\b/.test(comenzi[0].trim())) return null;
    const c = comenzi[0].trim().split(/\s+/)[0]; return { regula: `terminal(${c} *)`, text: `Da, și nu mai întreba pentru comenzile „${c}” în această sesiune` };
  }
  if (a.nume === 'scrie_fisier' || a.nume === 'editeaza_fisier') return { regula: ['scrie_fisier', 'editeaza_fisier'], text: 'Da, și acceptă toate editările în această sesiune' };
  if (a.nume === 'citeste_pagina') { let h = ''; try { h = new URL(a.args.url).host; } catch { return null; } return { regula: `citeste_pagina(https://${h}/**)`, text: `Da, și nu mai întreba pentru ${h} în această sesiune` }; }
  if (a.nume === 'porneste_robot') { const r = String(a.args?.robot || ''); if (!/^[\w-]+$/.test(r) || robotDupaId(r)?.porneste_altii) return null; /* cei care pornesc alți roboți cer voie mereu */ return { regula: `porneste_robot(${r})`, text: `Da, și nu mai întreba pentru robotul „${r}” în această sesiune` }; }
  return { regula: a.nume, text: 'Da, și nu mai întreba pentru asta în această sesiune' };
}
function aproba(a, prev, card) {
  return new Promise((ok) => {
    card.classList.add('asteapta'); card.open = true;
    const box = el('div', 'aprobare');
    box.appendChild(el('h4', '', scapa(prev.titlu || 'Pot continua?')));
    if (prev.info) box.appendChild(el('p', 'info', scapa(prev.info)));
    if (prev.cod) { const p = el('div', 'dif'); const r = el('div', 'la'); r.textContent = prev.cod; p.appendChild(r); box.appendChild(p); }
    if (prev.dif) box.appendChild(arataDif(prev.dif));
    const m = regulaMereu(a);
    const btn = el('div', 'rand-btn');
    const bDa = el('button', 'principal', '1 · Da'); bDa.type = 'button';
    const bMereu = m ? el('button', '', '2 · ' + scapa(m.text)) : null; if (bMereu) bMereu.type = 'button';
    const bNu = el('button', '', (m ? '3' : '2') + ' · Nu'); bNu.type = 'button';
    btn.append(...[bDa, bMereu, bNu].filter(Boolean)); box.appendChild(btn);
    const motiv = el('input'); motiv.placeholder = 'Opțional: spune-i ce să facă altfel, apoi apasă Nu'; box.appendChild(motiv);
    box.tabIndex = -1; card.appendChild(box); jos(); box.focus({ preventScroll: true }); const armat = Date.now() + 400;
    const gata = (r) => { motor._renunta = null; box.remove(); document.removeEventListener('keydown', taste); ok(r); };
    bDa.onclick = () => gata({ rez: 'da' });
    bNu.onclick = () => gata({ rez: 'nu', motiv: motiv.value.trim() });
    if (bMereu) bMereu.onclick = () => gata({ rez: 'mereu', regula: m.regula });
    motiv.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); bNu.click(); } });
    // tastele 1/2/3 doar când nu scrii nicăieri, fără ferestre deschise, și după o mică pauză (să nu aprobi din greșeală)
    const taste = (e) => {
      if (Date.now() < armat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target.closest?.('input,textarea,select,[contenteditable]') || document.querySelector('dialog[open]')) return;
      const b = { 1: bDa, 2: bMereu || bNu, 3: bMereu ? bNu : null }[e.key]; if (b) { e.preventDefault(); b.click(); }
    };
    document.addEventListener('keydown', taste);
    motor._renunta = () => gata({ rez: 'nu', motiv: 'Omul a oprit lucrul.' });
  });
}
function intreabaOm(q, optiuni) {
  return new Promise((ok) => {
    const box = el('div', 'intrebare'); box.appendChild(el('p', '', md(q)));
    const r = el('div', 'rand-btn');
    const gata = (t) => { motor._renunta = null; box.querySelectorAll('button,input').forEach(x => { x.disabled = true; }); adaugaMesaj('sistem', 'Ai răspuns: ' + t); ok('Omul a răspuns: ' + t); };
    optiuni.forEach(o => { const b = el('button', '', scapa(o)); b.type = 'button'; b.onclick = () => gata(o); r.appendChild(b); });
    const alt = el('input'); alt.placeholder = 'Alt răspuns, apoi Enter'; alt.addEventListener('keydown', (e) => { if (e.key === 'Enter' && alt.value.trim()) { e.preventDefault(); gata(alt.value.trim()); } });
    box.append(r, alt); mesaje.appendChild(box); jos(); (r.querySelector('button') || alt).focus();
    motor._renunta = () => gata('(nu a răspuns, a oprit lucrul)');
  });
}
let sarciniCurente = [];
function arataSarcini(l) {
  sarciniCurente = l; const ol = $('#listaSarcini'); ol.innerHTML = '';
  if (!l.length) ol.innerHTML = '<li class="gol">Încă nu e nicio listă.</li>';
  l.forEach(x => { const li = el('li', x.stare); li.textContent = x.text; ol.appendChild(li); });
  const gata = l.filter(x => x.stare === 'gata').length; $('#nrSarcini').textContent = l.length ? `${gata}/${l.length}` : '';
  const card = el('div', 'msg sistem'); card.textContent = 'Sarcini: ' + l.map(x => (x.stare === 'gata' ? '✓ ' : x.stare === 'in_lucru' ? '▸ ' : '○ ') + x.text).join('  ·  ');
  mesaje.appendChild(card); jos();
}
let ceas;
function stare(t) {
  const s = $('#stare');
  if (!t) { s.hidden = true; clearInterval(ceas); ceas = null; $('#btnTrimite').textContent = 'Trimite'; actualizeazaContor(); return; }
  s.hidden = false; $('#stareText').textContent = t; $('#btnTrimite').textContent = 'Oprește';
  if (!ceas) { const t0 = Date.now(); ceas = setInterval(() => { $('#stareTimp').textContent = Math.round((Date.now() - t0) / 1000) + ' s'; }, 1000); $('#stareTimp').textContent = '0 s'; }
}
function actualizeazaContor() {
  const t = motor.tokeni.intrare + motor.tokeni.iesire;
  $('#contor').textContent = t ? `${(t / 1000).toFixed(1)}k tokeni` : '';
}

// ---------- panoul cu fișiere ----------
function actualizeazaArbore() {
  const a = $('#arbore'); a.innerHTML = '';
  const fisiere = [...fs.fis.keys()].sort(); const dosare = [...fs.dosare].filter(d => d !== '/');
  const toate = [...new Set([...fisiere, ...dosare])].sort((x, y) => x.localeCompare(y));
  const schimbate = legatura ? new Set(schimbari(fs, legatura).map(s => s.cale)) : new Set();
  if (!toate.length) { a.innerHTML = '<p class="gol">Spațiul e gol. Fă un fișier nou, încarcă fișiere sau scrie /depozit autor/nume.</p>'; return; }
  for (const c of toate) {
    const adanc = c.split('/').length - 2; const e = fs.fis.has(c);
    const b = el('button', e ? (schimbate.has(c) ? 'schimbat' : '') : 'dosar'); b.type = 'button';
    b.style.paddingLeft = (6 + adanc * 14) + 'px'; b.textContent = c.split('/').pop() + (e ? '' : '/'); b.title = c;
    if (e) b.onclick = () => deschideFisier(c); else b.onclick = () => { $('#intrare').value += ` @${c}/`; $('#intrare').focus(); };
    a.appendChild(b);
  }
}
function deschideFisier(c) {
  const d = $('#dlgFisier'); $('#fisTitlu').textContent = c; $('#fisText').value = fs.fis.get(c) ?? ''; d.dataset.cale = c; $('#fisVezi').hidden = !/\.html?$/i.test(c);
  d.showModal();
}
$('#dlgFisier').addEventListener('close', () => {
  const d = $('#dlgFisier'); if (d.returnValue !== 'salveaza') return;
  if (d.dataset.cale === '::globala') { localStorage.setItem('mester:memorie-globala', $('#fisText').value); toast('Memoria pentru toate proiectele e salvată.'); return; }
  fs.scrie(d.dataset.cale, $('#fisText').value); motor.citite.delete(d.dataset.cale); actualizeazaArbore(); toast('Salvat ' + d.dataset.cale);
});
$('#fisSterge').onclick = () => { const c = $('#dlgFisier').dataset.cale; if (c === '::globala') return; if (!confirm('Șterg ' + c + '?')) return; fs.sterge(c); $('#dlgFisier').close(); actualizeazaArbore(); };
$('#btnFisNou').onclick = () => { const n = prompt('Numele fișierului (ex. /src/app.js):', '/nou.js'); if (!n) return; const c = normal(n); if (!fs.fis.has(c)) fs.scrie(c, ''); actualizeazaArbore(); deschideFisier(c); };
async function incarcaFisiere(lista) {
  let n = 0;
  for (const f of lista) { if (f.size > 2e6) continue; const t = await f.text(); if (t.includes('\u0000')) continue; fs.scrie('/' + (f.webkitRelativePath || f.name), t); n++; }
  actualizeazaArbore(); toast(`Am adus ${n} fișiere text` + (lista.length > n ? ` (am sărit ${lista.length - n}: binare sau mai mari de 2 MB)` : ''));
}
$('#inFisiere').onchange = (e) => incarcaFisiere([...e.target.files]);
$('#inDosar').onchange = (e) => incarcaFisiere([...e.target.files]);
$('#btnZip').onclick = () => { const b = faZip([...fs.fis]); const a = el('a'); a.href = URL.createObjectURL(b); a.download = `mester-${fs.nume}.zip`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
function arataTab(nume) {
  document.querySelectorAll('.file button').forEach(x => x.classList.toggle('activ', x.dataset.p === nume));
  document.querySelectorAll('.p').forEach(p => { p.hidden = p.id !== 'p-' + nume; });
  if (matchMedia('(max-width:820px)').matches) $('#panou').classList.add('deschis');
}
document.querySelectorAll('.file button').forEach(b => b.onclick = (e) => { e.stopPropagation(); arataTab(b.dataset.p); if (b.dataset.p === 'roboti' && cfg.token && !$('#rulariRoboti').children.length) arataRulari(); });
$('#btnPanou').onclick = () => $('#panou').classList.toggle('deschis');
document.addEventListener('click', (e) => { const p = $('#panou'); if (p.classList.contains('deschis') && !p.contains(e.target) && e.target !== $('#btnPanou') && !e.target.closest('dialog')) p.classList.remove('deschis'); });

function listaUnelteHTML() {
  return UNELTE.map(u => `<div class="unealta-info"><b>${u.eticheta}</b><span class="risc">${NIVELURI[u.risc]}</span><p>${scapa(u.descriere)}</p></div>`).join('');
}
$('#listaUnelte').innerHTML = listaUnelteHTML() + '<p class="nota">Nu există în browser: git, python, npm, căutare pe Google. Pentru GitHub folosește /depozit și /trimite.</p>';

let toastT;
function toast(t) { let d = $('#toast'); if (!d) { d = el('div', 'msg sistem'); d.id = 'toast'; } d.textContent = t; mesaje.appendChild(d); jos(); clearTimeout(toastT); toastT = setTimeout(() => d.remove(), 6000); }

// ---------- moduri ----------
function seteazaMod(m) {
  cfg.mod = m; salveazaCfg(); const x = MODURI.find(y => y.id === m);
  $('#btnMod').innerHTML = '<span class="mod-eticheta">Mod: </span>' + x.nume; $('#btnMod').dataset.mod = m; $('#ajutorMod').textContent = x.nume + ': ' + x.info;
}
$('#btnMod').onclick = () => { const i = MODURI.findIndex(x => x.id === cfg.mod); seteazaMod(MODURI[(i + 1) % MODURI.length].id); };
function arataModel() { $('#btnModel').textContent = cfg.furnizor === 'demo' ? 'demo' : (cfg.model || FURNIZORI[cfg.furnizor].model); }

// ---------- setări ----------
const sF = $('#sFurnizor');
for (const [k, v] of Object.entries(FURNIZORI)) sF.appendChild(new Option(v.nume, k));
function arataCampuri() {
  const f = sF.value; $('#lCheie').hidden = f === 'demo'; $('#lAdresa').hidden = f !== 'openai';
  $('#linkCheie').href = FURNIZORI[f].cheieLink || '#'; $('#sModel').placeholder = FURNIZORI[f].model;
  $('#sCheie').value = f === 'gemini' ? cfg.cheie : cfg.cheieOpenai || '';
}
sF.onchange = arataCampuri;
function deschideSetari() {
  sF.value = cfg.furnizor; arataCampuri(); $('#sModel').value = cfg.model; $('#sAdresa').value = cfg.adresa; $('#sToken').value = cfg.token;
  $('#sPermise').value = cfg.permise.join('\n'); $('#sInterzise').value = cfg.interzise.join('\n'); $('#sRuteaza').checked = cfg.ruteaza !== false; $('#sEchipa').checked = cfg.echipaSingura !== false; $('#sLimita').value = cfg.limitaCereri || 40; $('#dlgSetari').showModal();
}
$('#btnSetari').onclick = deschideSetari; $('#btnModel').onclick = deschideSetari;
$('#dlgSetari').addEventListener('close', () => {
  if ($('#dlgSetari').returnValue !== 'salveaza') return;
  const schimbat = cfg.furnizor !== sF.value;
  cfg.furnizor = sF.value; if (cfg.furnizor === 'gemini') cfg.cheie = $('#sCheie').value.trim(); else if (cfg.furnizor === 'openai') cfg.cheieOpenai = $('#sCheie').value.trim();
  cfg.model = schimbat && $('#sModel').value === cfg.model ? '' : $('#sModel').value.trim(); cfg.adresa = $('#sAdresa').value.trim(); cfg.token = $('#sToken').value.trim();
  arataRoboti();
  const linii = (t) => t.split('\n').map(s => s.trim()).filter(Boolean);
  cfg.permise = linii($('#sPermise').value); cfg.interzise = linii($('#sInterzise').value); cfg.ruteaza = $('#sRuteaza').checked; cfg.echipaSingura = $('#sEchipa').checked; cfg.limitaCereri = Math.min(200, Math.max(5, parseInt($('#sLimita').value, 10) || 40));
  const g = eGratuit(cfgModel());
  if (!g.ok) { cfg.model = ''; const g2 = eGratuit(cfgModel()); alert(g.motiv + (g2.ok ? '\n\nAm pus înapoi modelul gratuit implicit.' : '\n\nSchimbă adresa: până atunci Meșter nu trimite nimic.')); }
  salveazaCfg(); arataModel(); toast('Setările sunt salvate în acest browser.');
});
$('#btnModele').onclick = async () => {
  const b = $('#btnModele'); b.textContent = 'Caut…';
  const f = sF.value; const c = { furnizor: f, cheie: $('#sCheie').value.trim(), adresa: $('#sAdresa').value.trim() };
  try { const l = await listaModele(c); $('#listaModele').innerHTML = l.map(m => `<option value="${scapa(m)}">`).join(''); b.textContent = l.length + ' modele gratuite'; if (!l.length) { const g = eGratuit({ ...c, model: '?' }); alert(g.ok ? 'Nu am găsit niciun model gratuit aici.' : g.motiv); } $('#sModel').focus(); }
  catch (e) { b.textContent = 'Arată modelele'; alert(e.message); }
};

// ---------- comenzi slash ----------
const COMENZI = [
  ['ajutor', 'Ce poate face Meșter și cum îl folosești'],
  ['proiecte', 'Toate proiectele tale: deschide unul dintr-o apăsare'],
  ['curata', 'Discuție nouă (fișierele rămân)'],
  ['compact', 'Rezumă discuția ca să încapă mai mult'],
  ['istoric', 'Deschide o discuție mai veche'],
  ['revino', 'Întoarce discuția și fișierele la un mesaj de dinainte'],
  ['mod', 'Schimbă modul: intreaba, editari, plan, automat'],
  ['model', 'Alege modelul și cheia'],
  ['setari', 'Deschide setările'],
  ['instrumente', 'Lista instrumentelor (partea 1)'],
  ['agenti', 'Subagenții disponibili'],
  ['echipa', 'Echipa: planificator → cercetător → lucru → verificator → reparare: /echipa sarcina (la sarcinile mari pornește și singură)'],
  ['lectii', 'Ce a învățat Meșter din lucrările trecute (/lectii sterge 2, /lectii sterge tot)'],
  ['securitate', 'Paznicul de securitate: verifică proiectul (chei, injecții, workflow-uri)'],
  ['comenzi', 'Comenzile tale din .mester/comenzi'],
  ['permisiuni', 'Ce e permis și interzis acum'],
  ['memorie', 'Deschide MESTER.md (regulile proiectului)'],
  ['memorie-globala', 'Regulile tale pentru TOATE proiectele'],
  ['vezi', 'Previzualizează o pagină: /vezi /cale/pagina.html'],
  ['init', 'Meșter citește proiectul și scrie MESTER.md'],
  ['cost', 'Câți tokeni s-au folosit'],
  ['fisiere', 'Arborele de fișiere'],
  ['spatiu', 'Schimbă spațiul de lucru: /spatiu nume'],
  ['depozit', 'Adu un depozit GitHub: /depozit autor/nume [ramura]'],
  ['schimbari', 'Ce fișiere s-au schimbat față de GitHub'],
  ['trimite', 'Trimite schimbările ca pull request: /trimite titlu'],
  ['export', 'Descarcă discuția ca text'],
];
function comenziProprii() {
  return fs.gaseste('*.md', '/.mester/comenzi').filter(f => !neaprobat(f)).map(f => { const t = fs.fis.get(f); const m = t.match(/^---\n[\s\S]*?descriere:\s*(.*)\n[\s\S]*?---\n?/); return [f.split('/').pop().replace(/\.md$/, ''), m ? m[1] : 'Comanda ta', f]; });
}
function ajutorText() {
  return `## Partea 1: instrumentele tale
| | |
${UNELTE.map(u => `- **${u.eticheta}** (\`${u.nume}\`, ${NIVELURI[u.risc].toLowerCase()}): ${u.descriere}`).join('\n')}

## Comenzi
${COMENZI.map(([c, d]) => `- \`/${c}\`: ${d}`).join('\n')}${comenziProprii().map(([c, d]) => `\n- \`/${c}\`: ${d} (a ta)`).join('')}

## Scurtături
- \`!comandă\` rulează direct în terminal (rezultatul ajunge la Meșter la mesajul următor)
- \`#regulă\` adaugă regula în memoria proiectului (MESTER.md)
- \`@/cale/fișier\` pune fișierul în mesaj
- **Shift+Tab** schimbă modul, **Esc** oprește, **↑** aduce mesajul trecut, **Enter** trimite, **Shift+Enter** rând nou`.replace('| | |\n', '');
}
async function comanda(linie) {
  const [c, ...rest] = linie.slice(1).split(' '); const arg = rest.join(' ').trim();
  switch (c) {
    case 'ajutor': case 'help': adaugaMesaj('model', ajutorText()); return;
    case 'proiecte': case 'proiect': arataTab('proiecte'); adaugaMesaj('model', '## Proiectele tale\n' + toateProiectele().map(x => `- **${x.nume}** (\`${x.depozit}\`${x.privat ? ', privat' : ''}): ${x.descriere || ''}`).join('\n') + '\n\nLe deschizi din panoul **Proiecte** (butonul „Deschide”). Fiecare proiect are spațiul lui de lucru, cu fișierele și discuțiile lui.'); return;
    case 'curata': case 'clear': case 'nou': await salveazaSesiune(); sesiuneNoua(); return;
    case 'compact': { if (cfg.furnizor === 'demo') return adaugaMesaj('sistem', 'Rezumatul are nevoie de un model adevărat (Setări).'); stare('Rezum discuția…'); try { const r = await motor.compacteaza(arg); mesaje.innerHTML = ''; adaugaMesaj('sistem', 'Discuția a fost rezumată. Continuăm de aici.'); adaugaMesaj('model', r); await salveazaSesiune(); } catch (e) { adaugaMesaj('eroare', e.message); } finally { stare(''); } return; }
    case 'istoric': case 'resume': return arataIstoric();
    case 'revino': case 'rewind': return arataPuncte();
    case 'mod': { const m = MODURI.find(x => x.id === arg || x.nume.toLowerCase() === arg.toLowerCase()); if (m) { seteazaMod(m.id); adaugaMesaj('sistem', 'Mod: ' + m.nume + '. ' + m.info); } else adaugaMesaj('sistem', 'Moduri: ' + MODURI.map(x => x.id + ' (' + x.info + ')').join(' · ')); return; }
    case 'model': if (arg) { cfg.model = arg; salveazaCfg(); arataModel(); adaugaMesaj('sistem', 'Model: ' + arg); } else deschideSetari(); return;
    case 'setari': case 'config': return deschideSetari();
    case 'instrumente': case 'unelte': adaugaMesaj('model', '## Partea 1: instrumentele tale\n' + UNELTE.map(u => `- **${u.eticheta}** (${NIVELURI[u.risc].toLowerCase()}): ${u.descriere}`).join('\n') + '\n\nCele de citire merg singure. Editarea, comenzile și internetul cer acordul tău, după modul ales.'); return;
    case 'agenti': { const a = citesteAgenti(fs, neaprobat); adaugaMesaj('model', '## Subagenți\n' + Object.values(a).map(x => `- **${x.nume}**${x.propriu ? ' (al tău)' : ''}: ${x.descriere} _Instrumente: ${x.unelte.join(', ')}_`).join('\n') + '\n\nFaci unul nou cu un fișier în `/.mester/agenti/nume.md` (vezi recenzent.md). Meșter îl folosește singur, sau îi spui: „folosește subagentul recenzent pentru /exemplu”.'); return; }
    case 'comenzi': { const l = comenziProprii(); adaugaMesaj('model', l.length ? '## Comenzile tale\n' + l.map(([n, d, f]) => `- \`/${n}\`: ${d} (${f})`).join('\n') + '\n\nO comandă nouă = un fișier `/.mester/comenzi/nume.md`. `$ARGUMENTE` se înlocuiește cu ce scrii după comandă.' : 'Nu ai comenzi proprii. Fă un fișier /.mester/comenzi/nume.md.'); return; }
    case 'permisiuni': adaugaMesaj('model', `## Permisiuni\n- Mod: **${MODURI.find(x => x.id === cfg.mod).nume}**\n- Permise mereu: ${cfg.permise.map(x => '`' + x + '`').join(', ') || 'niciuna'}\n- Permise în sesiune: ${motor.sesiuneaPermise.map(x => '`' + x + '`').join(', ') || 'niciuna'}\n- Interzise: ${cfg.interzise.map(x => '`' + x + '`').join(', ') || 'niciuna'}\n\nLe schimbi în Setări.`); return;
    case 'memorie-globala': return deschideMemorieGlobala();
    case 'echipa': case 'echipă': {
      if (!arg) return adaugaMesaj('sistem', 'Scrie și sarcina: /echipa adaugă un buton de temă întunecată în /site/index.html');
      if (cfg.furnizor === 'demo') return adaugaMesaj('sistem', 'Echipa are nevoie de un model adevărat (Setări).');
      return trimite(TEXT_ECHIPA.replace('$SARCINA', () => arg), '/echipa ' + arg, 'greu');
    }
    case 'lectii': case 'lecții': {
      const l = lectii(); const m = arg.match(/^(?:sterge|șterge)\s+(tot|\d+)$/i);
      if (m) { const rest = m[1].toLowerCase() === 'tot' ? [] : l.filter((_, i) => i !== Number(m[1]) - 1); localStorage.setItem('mester:lectii', JSON.stringify(rest)); return adaugaMesaj('sistem', `Lecții șterse: ${l.length - rest.length}. Au rămas: ${rest.length}.`); }
      return adaugaMesaj('model', l.length ? '## Ce a învățat Meșter\n' + l.map((x, i) => `${i + 1}. ${x.text} *(${new Date(x.ora).toLocaleDateString('ro-RO')})*`).join('\n') + '\n\nLe primește la fiecare lucrare, în toate proiectele. Una greșită o ștergi cu `/lectii sterge 2`.' : 'Încă nu am lecții. Le notez singur când ceva nu merge din prima și găsesc calea bună.');
    }
    case 'vezi': case 'preview': { const c = normal(arg || '/index.html'); if (!fs.fis.has(c)) return adaugaMesaj('sistem', 'Nu există ' + c + '. Scrie /vezi /cale/pagina.html'); return vedePagina(c); }
    case 'memorie': case 'memory': if (!fs.fis.has('/MESTER.md')) fs.scrie('/MESTER.md', SEMINTE['/MESTER.md']); deschideFisier('/MESTER.md'); return;
    case 'securitate': {
      const rez = verificaSecuritate(fs.fis); const raport = raportSecuritate(rez, fs.fis.size);
      adaugaMesaj('model', raport + '\n_Pentru site-urile publicate și tot istoricul GitHub pornește robotul „Paznicul de securitate” din panoul Roboți._');
      if (cfg.furnizor === 'demo') { adaugaMesaj('sistem', 'Cu o cheie Gemini (Setări), Meșter cere și subagentului „securitate” să citească proiectul după lista OWASP.'); return; }
      return trimite('Folosește subagentul securitate (tip: securitate) ca să verifice proiectul. Paznicul local a găsit (fără AI):\n\n' + raport.slice(0, 6000) + '\n\nApoi spune-mi pe scurt ce e de reparat întâi. Nu repara nimic fără să-mi ceri voie.');
    }
    case 'init': return trimite('Citește proiectul (structura, fișierele principale, cum se rulează) și scrie sau actualizează /MESTER.md: pe scurt ce face proiectul, unde e codul important, cum se testează și regulile de lucru. Păstrează regulile care există deja în MESTER.md.');
    case 'cost': adaugaMesaj('sistem', `Tokeni în această discuție: ${motor.tokeni.intrare} trimiși, ${motor.tokeni.iesire} primiți${motor.tokeniUsor ? `; ${motor.tokeniUsor} dintre ei au mers pe modelul gratuit lite („ușor”, ${Math.round(100 * motor.tokeniUsor / Math.max(1, motor.tokeni.intrare + motor.tokeni.iesire))}%), cu limita lui separată` : ''}. Ultimul mesaj a avut ${motor.ultimContext || 0} tokeni de context. Meșter trimite doar la modele gratuite (cele cu plată sunt refuzate), deci nu plătești nimic; contează doar limitele pe minut și pe zi. Cereri la model în ultima lucrare: ${motor.cereri} din ${cfg.limitaCereri || 40}.`); return;
    case 'fisiere': adaugaMesaj('sistem', (await terminal.ruleaza('tree /')).iesire); return;
    case 'spatiu': { if (!arg) return adaugaMesaj('sistem', 'Spațiul curent: ' + fs.nume + '. Scrie /spatiu nume ca să treci în altul (se creează dacă nu există).'); await fs.salveaza(); cfg.spatiu = arg.replace(/[^\w.-]/g, '-'); salveazaCfg(); location.reload(); return; }
    case 'depozit': {
      if (!arg) return adaugaMesaj('sistem', 'Scrie: /depozit autor/nume [ramura]. Pentru depozite private pune tokenul în Setări.');
      if (fs.fis.size && !confirm('Fișierele din spațiul „' + fs.nume + '” se înlocuiesc cu cele din depozit. Continui? (Poți folosi /spatiu nume ca să păstrezi spațiul curent.)')) return;
      const [dep, ram] = arg.split(/\s+/); stare('Aduc depozitul…');
      try { legatura = await aduceDepozit(cfg.token, dep, ram, fs, (i, n) => stare(`Aduc fișierele ${i}/${n}…`)); await dbPune('gh:' + fs.nume, legatura); actualizeazaArbore(); verificaStraine(); adaugaMesaj('sistem', `Am adus ${Object.keys(legatura.origine).length} fișiere din ${legatura.depozit} (ramura ${legatura.ramura})` + (legatura.sarite ? `; am sărit ${legatura.sarite} (binare, mari sau peste 400)` : '') + '. Când termini, /trimite titlu face pull request-ul.'); }
      catch (e) { adaugaMesaj('eroare', e.message); } finally { stare(''); } return;
    }
    case 'schimbari': case 'diff': { if (!legatura) return adaugaMesaj('sistem', 'Nu e adus niciun depozit. Folosește /depozit autor/nume.'); const s = schimbari(fs, legatura); adaugaMesaj('sistem', s.length ? s.map(x => `${x.tip}: ${x.cale}`).join('\n') : 'Nicio schimbare față de ' + legatura.depozit); return; }
    case 'trimite': case 'pr': {
      if (!legatura) return adaugaMesaj('sistem', 'Nu e adus niciun depozit. Folosește /depozit autor/nume.');
      if (!cfg.token) return adaugaMesaj('sistem', 'Pune tokenul GitHub în Setări (cu drept de Contents și Pull requests).');
      const s = schimbari(fs, legatura); if (!s.length) return adaugaMesaj('sistem', 'Nu e nicio schimbare de trimis.');
      const titlu = arg || prompt('Titlul pull request-ului:', 'Schimbări făcute cu Meșter'); if (!titlu) return;
      if (!confirm(`Trimit ${s.length} fișiere în ${legatura.depozit}, pe o ramură nouă, ca pull request?\n\n${s.map(x => x.tip + ': ' + x.cale).join('\n').slice(0, 1500)}`)) return;
      stare('Trimit pe GitHub…');
      try { const r = await trimitePR(cfg.token, fs, legatura, titlu, 'Făcut cu Meșter (asistent de cod în română).\n\n' + s.map(x => `- ${x.tip}: \`${x.cale}\``).join('\n')); await dbPune('gh:' + fs.nume, legatura); actualizeazaArbore(); adaugaMesaj('model', `Pull request deschis: [#${r.numar}](${r.url}) pe ramura \`${r.ramura}\` (${r.fisiere} fișiere). Verifică-l pe GitHub și apasă Merge când e bun.`); }
      catch (e) { adaugaMesaj('eroare', e.message); } finally { stare(''); } return;
    }
    case 'export': { const t = motor.istoric.map(m => m.rol === 'om' ? '> ' + m.text : m.rol === 'model' ? (m.text || '') + (m.apeluri || []).map(a => `\n[${a.nume}] ${argScurt(a)}`).join('') : m.rezultate.map(r => `  ↳ ${r.nume}: ${r.text.slice(0, 500)}`).join('\n')).join('\n\n'); const a = el('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'text/plain' })); a.download = 'discutie-mester.txt'; a.click(); return; }
  }
  const proprie = comenziProprii().find(x => x[0] === c);
  if (proprie) { const t = fs.fis.get(proprie[2]).replace(/^---\n[\s\S]*?\n---\n?/, '').replace(/\$ARGUMENTE|\$ARGUMENTS/g, arg); return trimite(t, '/' + c + (arg ? ' ' + arg : '')); }
  adaugaMesaj('sistem', `Nu știu comanda /${c}. Scrie /ajutor.`);
}

// MESTER.md și agenții veniți dintr-un depozit nu devin reguli până nu-i confirmi tu
function neaprobat(c) { return !!(legatura && !legatura.aprobat && c in legatura.origine); }
function verificaStraine() {
  const straine = Object.keys(legatura?.origine || {}).filter(c => c === '/MESTER.md' || c.startsWith('/.mester/agenti/') || c.startsWith('/.mester/comenzi/'));
  if (!straine.length || legatura.aprobat) return;
  const box = el('div', 'intrebare');
  box.innerHTML = `<p>Depozitul are reguli pentru asistent (${straine.map(scapa).join(', ')}). Până nu le citești și le confirmi, Meșter nu le urmează, ca să nu poată cineva strecura instrucțiuni prin ele.</p>`;
  const r = el('div', 'rand-btn'); const b1 = el('button', '', 'Deschide MESTER.md'); b1.type = 'button'; const b2 = el('button', 'principal', 'Le-am citit, folosește-le'); b2.type = 'button';
  b1.onclick = () => deschideFisier(straine[0]); b2.onclick = async () => { legatura.aprobat = true; await dbPune('gh:' + fs.nume, legatura); box.remove(); adaugaMesaj('sistem', 'Regulile din depozit sunt acum folosite.'); };
  r.append(b1, b2); box.appendChild(r); mesaje.appendChild(box); jos();
}

// ---------- trimiterea ----------
const istoricIntrare = []; let pozIstoric = -1; let noteTerminal = [];
async function trimite(text, afisat, nivel) {
  if (motor.lucreaza) return;
  // @fișiere: le punem la sfârșitul mesajului
  const atasate = [...new Set([...text.matchAll(/@(\/?[\w./-]+)/g)].map(m => normal(m[1])))].filter(c => fs.fis.has(c));
  let pentruModel = text;
  if (atasate.length) pentruModel += '\n\n' + atasate.map(c => { motor.citite.add(c); return `Fișierul ${c}:\n\`\`\`\n${fs.fis.get(c).slice(0, 40000)}\n\`\`\``; }).join('\n\n');
  if (noteTerminal.length) { pentruModel = noteTerminal.join('\n\n') + '\n\n' + pentruModel; noteTerminal = []; }
  adaugaMesaj('om', afisat || text);
  if (!sesiune.titlu) sesiune.titlu = (afisat || text).slice(0, 70);
  const inainte = fs.instantaneu();
  await motor.trimiteOm(pentruModel, null, nivel);
  if (!motor.ac.signal.aborted) arataUrmatori(inainte);
  if (cfg.mod === 'plan' && !motor.ac.signal.aborted && motor.istoric.at(-1)?.rol === 'model') arataAprobaPlan();
  await salveazaSesiune();
}
function arataAprobaPlan() {
  const box = el('div', 'rand-btn'); box.style.margin = '8px auto';
  const b = el('button', 'principal', 'Aprobă planul și lucrează'); b.type = 'button';
  const b2 = el('button', '', 'Aprobă, cu editări automate'); b2.type = 'button';
  b.onclick = () => { box.remove(); seteazaMod('intreaba'); trimite('Planul e aprobat. Fă-l acum, pas cu pas, cu lista de sarcini.', 'Planul e aprobat.'); };
  b2.onclick = () => { box.remove(); seteazaMod('editari'); trimite('Planul e aprobat. Fă-l acum, pas cu pas, cu lista de sarcini.', 'Planul e aprobat (editări automate).'); };
  box.append(b, b2); mesaje.appendChild(box); jos();
}
$('#compune').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (motor.lucreaza) { opreste(); return; }
  const ta = $('#intrare'); const text = ta.value.trim(); if (!text) return;
  ascundeSugestii(); istoricIntrare.unshift(text); pozIstoric = -1; ta.value = ''; potrivesteInaltimea(); modIntrare();
  if (text.startsWith('/')) return comanda(text);
  if (text.startsWith('!')) {
    const cmd = text.slice(1).trim(); const card = cardUnealta({ nume: 'terminal', args: { comanda: cmd } }, { eticheta: 'Terminal (tu)' });
    const r = await terminal.ruleaza(cmd); if (r.curata) mesaje.innerHTML = '';
    else { rezultatUnealta(card, (r.iesire || '(fără ieșire)') + (r.cod ? `\n[cod ${r.cod}]` : ''), r.cod !== 0); card.open = true; }
    noteTerminal.push(`Am rulat eu în terminal: \`${cmd}\`\nIeșirea:\n\`\`\`\n${(r.iesire || '').slice(0, 8000)}\n\`\`\``);
    return;
  }
  if (text.startsWith('##')) {
    const regula = text.slice(2).trim(); localStorage.setItem('mester:memorie-globala', memorieGlobala().replace(/\n*$/, '\n') + '- ' + regula + '\n');
    adaugaMesaj('sistem', 'Am adăugat în memoria pentru toate proiectele: ' + regula); return;
  }
  if (text.startsWith('#')) {
    const regula = text.slice(1).trim(); const vechi = fs.fis.get('/MESTER.md') || '# Memoria proiectului\n';
    fs.scrie('/MESTER.md', vechi.replace(/\n*$/, '\n') + '- ' + regula + '\n'); actualizeazaArbore(); adaugaMesaj('sistem', 'Am adăugat în MESTER.md: ' + regula); return;
  }
  // echipa pornește singură la sarcinile mari (gratuit, cu oprire la limită); o oprești din Setări
  if (sarcinaMare(text)) { adaugaMesaj('sistem', 'Sarcină mare: pornește echipa (planificator → lucru → verificator), doar cu modele gratuite. O oprești din Setări.'); return trimite(TEXT_ECHIPA.replace('$SARCINA', () => text), text, 'greu'); }
  trimite(text);
});
// O sarcină e „mare” când cere mai mulți pași de lucru, nu doar când e lungă: întrebările, codul lipit și răspunsurile scurte nu pornesc echipa.
function sarcinaMare(t) {
  if (cfg.echipaSingura === false || cfg.furnizor === 'demo' || cfg.mod === 'plan' || greutate(t).nivel !== 'greu') return false;
  if (/\?\s*$/.test(t) || t.includes('```') || /^(da|ok|nu|bine|sigur)\b/i.test(t.trim()) || t.length < 50) return false;
  const semne = [/\b(apoi|dup[ăa] aceea|la final|pas cu pas)\b/i.test(t), /^\s*\d+[.)]\s/m.test(t), t.split(/[,;\n]/).filter(x => x.trim().length > 12).length >= 3, t.length > 300].filter(Boolean).length;
  return semne >= 2 || (semne >= 1 && /\b(apoi|dup[ăa] aceea)\b/i.test(t) && t.split(/\bapoi\b/i).length >= 3);
}
function opreste() { motor.opreste(); motor._renunta?.(); }

// ---------- sugestii pentru / și @ ----------
const ta = $('#intrare'); const sug = $('#sugestii'); let sugLista = [], sugSel = 0;
function potrivesteInaltimea() { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight + 2, innerHeight * 0.4) + 'px'; }
function modIntrare() { const v = ta.value; $('#compune').classList.toggle('terminal', v.startsWith('!')); $('#compune').classList.toggle('memorie', v.startsWith('#')); }
function ascundeSugestii() { sug.hidden = true; sugLista = []; }
function arataSugestii(lista) {
  sugLista = lista; sugSel = 0; if (!lista.length) return ascundeSugestii();
  sug.innerHTML = ''; lista.forEach((x, i) => { const d = el('div', i === 0 ? 'sel' : ''); d.setAttribute('role', 'option'); d.innerHTML = `<b>${scapa(x.eticheta)}</b><span>${scapa(x.info || '')}</span>`; d.onmousedown = (e) => { e.preventDefault(); alege(i); }; sug.appendChild(d); });
  sug.hidden = false;
}
function alege(i) { const x = sugLista[i]; if (!x) return; ta.value = x.inlocuire(ta.value); ascundeSugestii(); ta.focus(); potrivesteInaltimea(); }
ta.addEventListener('input', () => {
  potrivesteInaltimea(); modIntrare(); const v = ta.value; const poz = ta.selectionStart;
  if (/^\/\S*$/.test(v)) { const q = v.slice(1).toLowerCase(); return arataSugestii([...COMENZI, ...comenziProprii()].filter(([c]) => c.startsWith(q)).slice(0, 12).map(([c, d]) => ({ eticheta: '/' + c, info: d, inlocuire: () => '/' + c + ' ' }))); }
  const inainte = v.slice(0, poz); const m = inainte.match(/@([\w./-]*)$/);
  if (m) { const q = m[1].toLowerCase(); const l = [...fs.fis.keys()].filter(c => c.toLowerCase().includes(q)).slice(0, 12); return arataSugestii(l.map(c => ({ eticheta: c.split('/').pop(), info: c, inlocuire: (val) => val.slice(0, poz - m[0].length) + '@' + c + ' ' + val.slice(poz) }))); }
  ascundeSugestii();
});
ta.addEventListener('keydown', (e) => {
  if (!sug.hidden && sugLista.length) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sugSel = (sugSel + (e.key === 'ArrowDown' ? 1 : -1) + sugLista.length) % sugLista.length; [...sug.children].forEach((d, i) => d.classList.toggle('sel', i === sugSel)); return; }
    if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) {
      e.preventDefault(); const slash = ta.value.startsWith('/') && !ta.value.includes(' ');
      alege(sugSel); if (e.key === 'Enter' && slash) $('#compune').requestSubmit(); return;
    }
    if (e.key === 'Escape') { e.preventDefault(); ascundeSugestii(); return; }
  }
  if (e.key === 'Tab' && e.shiftKey) { e.preventDefault(); $('#btnMod').click(); return; }
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('#compune').requestSubmit(); return; }
  if (e.key === 'ArrowUp' && ta.selectionStart === 0 && istoricIntrare.length) { e.preventDefault(); pozIstoric = Math.min(pozIstoric + 1, istoricIntrare.length - 1); ta.value = istoricIntrare[pozIstoric]; potrivesteInaltimea(); }
  if (e.key === 'ArrowDown' && pozIstoric >= 0 && ta.selectionStart === ta.value.length) { e.preventDefault(); pozIstoric--; ta.value = pozIstoric >= 0 ? istoricIntrare[pozIstoric] : ''; }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && motor?.lucreaza && !document.querySelector('dialog[open]')) opreste(); });
$('#btnOpreste').onclick = opreste;

// ---------- sesiuni (istoricul discuțiilor) ----------
const idNou = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
async function salveazaSesiune() {
  if (!motor.istoric.length) return;
  sesiune.istoric = motor.istoric; sesiune.tokeni = motor.tokeni; sesiune.ora = Date.now(); sesiune.sarcini = sarciniCurente;
  try {
    await dbPune('ses:' + sesiune.id, sesiune);
    const lista = (await dbIa('sesiuni:' + fs.nume)) || []; const i = lista.findIndex(x => x.id === sesiune.id);
    const rez = { id: sesiune.id, titlu: sesiune.titlu || 'Discuție', ora: sesiune.ora }; if (i >= 0) lista[i] = rez; else lista.unshift(rez);
    await dbPune('sesiuni:' + fs.nume, lista.slice(0, 100));
  } catch (e) { console.error(e); toast('Nu pot salva discuția în browser: ' + e.message); }
}
function sesiuneNoua() {
  sesiune = { id: idNou(), titlu: '', istoric: [] }; motor.istoric = []; motor.tokeni = { intrare: 0, iesire: 0 }; motor.puncte = []; motor.citite.clear();
  mesaje.innerHTML = ''; arataSarciniTacut([]); bunVenit(); actualizeazaContor();
}
function arataSarciniTacut(l) { sarciniCurente = l; const ol = $('#listaSarcini'); ol.innerHTML = l.length ? '' : '<li class="gol">Încă nu e nicio listă.</li>'; l.forEach(x => { const li = el('li', x.stare); li.textContent = x.text; ol.appendChild(li); }); $('#nrSarcini').textContent = l.length ? `${l.filter(x => x.stare === 'gata').length}/${l.length}` : ''; }
async function deschideSesiune(id) {
  const s = await dbIa('ses:' + id); if (!s) return toast('Nu mai găsesc discuția.');
  sesiune = s; motor.istoric = s.istoric || []; motor.tokeni = s.tokeni || { intrare: 0, iesire: 0 }; motor.puncte = []; motor.citite.clear();
  mesaje.innerHTML = ''; adaugaMesaj('sistem', 'Continui discuția: ' + (s.titlu || ''));
  deseneazaIstoric();
  arataSarciniTacut(s.sarcini || []); actualizeazaContor();
}
function deseneazaIstoric() {
  for (const m of motor.istoric) {
    if (m.rol === 'om') adaugaMesaj('om', m.text.length > 1500 ? m.text.slice(0, 1500) + '…' : m.text);
    else if (m.rol === 'model') { if (m.text) adaugaMesaj('model', m.text); (m.apeluri || []).forEach(a => { const c = cardUnealta(a, UNELTE.find(u => u.nume === a.nume)); c.dataset.id = a.id; }); }
    else if (m.rol === 'rezultate') m.rezultate.forEach(r => { const c = mesaje.querySelector(`.unealta[data-id="${CSS.escape(r.id)}"]`); if (c) rezultatUnealta(c, r.text, r.eroare); });
  }
}
async function arataIstoric() {
  const lista = (await dbIa('sesiuni:' + fs.nume)) || [];
  alegeDinLista('Discuții vechi', lista.map(x => ({ text: x.titlu, info: new Date(x.ora).toLocaleString('ro-RO'), fa: () => deschideSesiune(x.id) })), 'Încă nu ai discuții salvate în acest spațiu.');
}
function arataPuncte() {
  alegeDinLista('Revino la un mesaj', motor.puncte.map((p, i) => ({ text: p.text.slice(0, 90), info: new Date(p.ora).toLocaleTimeString('ro-RO') + ' · fișierele revin cum erau înainte de acest mesaj', fa: () => { const x = motor.revino(i); mesaje.innerHTML = ''; deseneazaIstoric(); salveazaSesiune(); adaugaMesaj('sistem', 'Am revenit la momentul dinainte de: ' + x.text.slice(0, 120) + '. Fișierele sunt cum erau atunci.'); ta.value = x.text; potrivesteInaltimea(); actualizeazaArbore(); } })).reverse(), 'Nu e încă niciun mesaj în această discuție.');
}
function alegeDinLista(titlu, elemente, gol) {
  $('#listaTitlu').textContent = titlu; const c = $('#listaCorp'); c.innerHTML = '';
  if (!elemente.length) c.innerHTML = `<p class="gol">${scapa(gol)}</p>`;
  elemente.forEach(x => { const b = el('button', '', `${scapa(x.text)}<br><small>${scapa(x.info)}</small>`); b.type = 'button'; b.onclick = () => { $('#dlgLista').close(); x.fa(); }; c.appendChild(b); });
  $('#dlgLista').showModal();
}

// ---------- bun venit ----------
async function bunVenit() {
  const d = el('section', 'bun-venit');
  const lista = (await dbIa('sesiuni:' + fs.nume).catch(() => null)) || [];
  d.innerHTML = `<h1>Meșter, asistentul tău de cod în română</h1>
  <p>Îi spui ce vrei („fă o pagină cu un formular”, „găsește de ce nu merge butonul”), iar el citește fișierele, scrie cod, rulează JavaScript și îți cere voie înainte să schimbe ceva. Fișierele stau în acest browser; cu <code>/depozit</code> aduci un proiect de pe GitHub și cu <code>/trimite</code> faci pull request.</p>
  <p>${cfg.furnizor === 'demo' ? 'Acum merge <b>modelul demo</b>, fără cheie, doar cu comenzi simple. Pentru discuții adevărate pune o cheie gratuită Gemini în <b>Setări</b>.' : 'Model: <b>' + scapa(cfgModel().model) + '</b>.'}</p>
  <h2>Proiectele tale</h2>
  <p>Toate proiectele tale (Cadru Studio, Planora, Cristina Collection, Madi Popescu, AI Personal și celelalte) sunt în panoul <b>Proiecte</b>. Apeși „Deschide” și lucrezi direct pe proiect; când termini, <code>/trimite</code> face pull request-ul. ${legatura ? 'Acum e deschis: <b>' + scapa(legatura.depozit + (legatura.dosar ? '/' + legatura.dosar : '')) + '</b>.' : ''}</p>
  <div class="rand-btn"><button type="button" id="btnVeziProiecte">Vezi proiectele</button></div>
  <h2>Partea 1: instrumentele tale</h2>
  <div class="tabel"><table>${UNELTE.map(u => `<tr><td>${u.eticheta}</td><td>${scapa(u.scurt)}</td><td>${NIVELURI[u.risc]}</td></tr>`).join('')}</table></div>
  <h2>Încearcă</h2>
  <div class="rand-btn" id="incercari"></div>`;
  mesaje.appendChild(d);
  d.querySelector('#btnVeziProiecte').onclick = (e) => { e.stopPropagation(); arataTab('proiecte'); };
  const exemple = cfg.furnizor === 'demo' ? ['citește /exemplu/salut.js', 'rulează js /exemplu/salut.js', 'caută salut', '/ajutor'] : ['Explică-mi ce face /exemplu/salut.js', 'Fă /exemplu/pagina.html mai frumoasă, cu un buton care numără apăsările', '/init', '/ajutor'];
  if (lista.length) exemple.push('/istoric');
  exemple.forEach(t => { const b = el('button', '', scapa(t)); b.type = 'button'; b.onclick = () => { ta.value = t; $('#compune').requestSubmit(); }; d.querySelector('#incercari').appendChild(b); });
}

// ---------- voce: citire cu voce și dictare (gratuit, din browser) ----------
function citesteCuVoce(d, b) {
  const aceeasi = b.textContent !== 'Ascultă';
  if (speechSynthesis.speaking) { speechSynthesis.cancel(); document.querySelectorAll('.asculta').forEach(x => { x.textContent = 'Ascultă'; }); if (aceeasi) return; }
  const text = [...d.childNodes].filter(n => !n.classList?.contains('asculta') && !n.classList?.contains('bloc-cod')).map(n => n.textContent).join('. ').replace(/[`*#_]/g, '');
  const u = new SpeechSynthesisUtterance(text.slice(0, 4000)); u.lang = 'ro-RO';
  const v = speechSynthesis.getVoices().find(x => /^ro/i.test(x.lang)); if (v) u.voice = v;
  u.onend = () => { b.textContent = 'Ascultă'; }; b.textContent = 'Oprește vocea'; speechSynthesis.speak(u);
}
const Recunoastere = window.SpeechRecognition || window.webkitSpeechRecognition;
if (Recunoastere) {
  const bd = $('#btnDicteaza'); bd.hidden = false; let rec = null;
  bd.onclick = () => {
    if (rec) { rec.stop(); return; }
    rec = new Recunoastere(); rec.lang = 'ro-RO'; rec.interimResults = false; rec.continuous = true;
    const inceput = ta.value;
    rec.onresult = (e) => { const t = [...e.results].map(r => r[0].transcript).join(' '); ta.value = (inceput ? inceput + ' ' : '') + t; potrivesteInaltimea(); };
    rec.onerror = (e) => toast('Dictarea nu merge: ' + (e.error === 'not-allowed' ? 'dă voie la microfon' : e.error));
    rec.onend = () => { rec = null; bd.textContent = 'Dictează'; bd.classList.remove('asculta-acum'); ta.focus(); };
    rec.start(); bd.textContent = 'Gata'; bd.classList.add('asculta-acum');
  };
}

// ---------- previzualizarea paginilor HTML ----------
function paginaCuResurse(cale) {
  let h = fs.fis.get(cale) || ''; const dosar = cale.slice(0, cale.lastIndexOf('/')) || '/';
  const local = (u) => !/^([a-z]+:|\/\/|#|data:)/i.test(u);
  h = h.replace(/<link\b[^>]*href=["']([^"']+\.css)["'][^>]*>/gi, (m, u) => { const c = normal(u, dosar); return local(u) && fs.fis.has(c) ? `<style>/* ${c} */\n${fs.fis.get(c).replace(/<\/style/gi, '<\\/style')}</style>` : m; });
  h = h.replace(/<script\b([^>]*)\bsrc=["']([^"']+\.m?js)["']([^>]*)><\/script>/gi, (m, a, u, b) => { const c = normal(u, dosar); return local(u) && fs.fis.has(c) ? `<script${a}${b}>/* ${c} */\n${fs.fis.get(c).replace(/<\/script/gi, '<\\/script')}</script>` : m; });
  return h;
}
function vedePagina(cale) {
  $('#paginaTitlu').textContent = 'Pagina ' + cale; $('#paginaCadru').srcdoc = paginaCuResurse(cale);
  $('#dlgPagina').dataset.cale = cale; if (!$('#dlgPagina').open) $('#dlgPagina').showModal();
}
$('#paginaReimprospateaza').onclick = () => vedePagina($('#dlgPagina').dataset.cale);
$('#fisVezi').onclick = () => { const c = $('#dlgFisier').dataset.cale; if (c === '::globala') return; fs.scrie(c, $('#fisText').value); $('#dlgFisier').close(); vedePagina(c); };

// ---------- memoria pentru toate proiectele ----------
const memorieGlobala = () => localStorage.getItem('mester:memorie-globala') || '';
// Lecțiile (memoria care învață, idee din Ruflo): note scurte scrise de Meșter după o greșeală reparată, pentru toate proiectele.
function lectii() { try { const l = JSON.parse(localStorage.getItem('mester:lectii') || '[]'); return Array.isArray(l) ? l.filter(x => x && typeof x.text === 'string') : []; } catch { return []; } }
function adaugaLectie(t) {
  const l = lectii().filter(x => x.text.toLowerCase() !== t.toLowerCase()); l.push({ text: t, ora: Date.now() });
  localStorage.setItem('mester:lectii', JSON.stringify(l.slice(-30)));
  adaugaMesaj('sistem', '📝 Lecție ținută minte: ' + t + ' (le vezi și le ștergi cu /lectii)');
}
const textLectii = () => lectii().map(x => '- ' + x.text).join('\n');
const TEXT_ECHIPA = `Lucrează ca șef de echipă pentru sarcina de mai jos, în acești pași, cu lista de sarcini la zi:
1. Pornește subagentul planificator cu toată sarcina (el nu vede discuția). Din planul lui fă lista de sarcini.
2. Fă pașii planului tu, unul câte unul (pentru căutări lungi poți porni subagentul explorator).
   Dacă sarcina cere informații de pe internet (documentație, exemple), pornește subagentul cercetator.
3. Pornește subagentul verificator: spune-i ce trebuia făcut și ce fișiere ai schimbat.
4. Dacă verificatorul spune „Bun de predat: NU”, repară ce a găsit și pornește-l încă o dată (cel mult de 2 ori).
5. Dacă ai reparat ceva, notează o lecție scurtă cu noteaza_lectie.
6. La final: ce s-a făcut, verdictul verificatorului și 2-3 îmbunătățiri.

Sarcina: $SARCINA`;
function deschideMemorieGlobala() {
  const d = $('#dlgFisier'); $('#fisTitlu').textContent = 'Memoria pentru toate proiectele';
  $('#fisText').value = memorieGlobala() || '# Regulile mele pentru toate proiectele\n\n- Răspunde în română.\n'; d.dataset.cale = '::globala'; $('#fisVezi').hidden = true; d.showModal();
}

// ---------- pașii următori, după o lucrare ----------
function arataUrmatori(inainte) {
  const schimbate = [...fs.fis.keys()].filter(c => inainte.fis[c] !== fs.fis.get(c)); const sterse = Object.keys(inainte.fis).filter(c => !fs.fis.has(c));
  if (!schimbate.length && !sterse.length) return;
  const box = el('div', 'rand-btn urmatori'); box.appendChild(el('span', '', `Am schimbat ${schimbate.length + sterse.length} fișiere. Pașii următori:`));
  const btn = (t, f) => { const b = el('button', '', scapa(t)); b.type = 'button'; b.onclick = () => { f(); }; box.appendChild(b); };
  btn('Verifică lucrarea', () => { box.remove(); trimite('Pornește subagentul verificator ca să verifice fișierele pe care le-ai schimbat în ultima lucrare: să ruleze ce se poate rula și să caute greșeli. Apoi repară ce găsește și spune-mi pe scurt.', 'Verifică lucrarea'); });
  btn('Arată schimbările', () => adaugaMesaj('sistem', [...schimbate.map(c => (c in inainte.fis ? 'schimbat: ' : 'nou: ') + c), ...sterse.map(c => 'șters: ' + c)].join('\n')));
  const html = schimbate.find(c => /\.html?$/i.test(c)); if (html) btn('Vezi pagina', () => vedePagina(html));
  if (legatura) btn('Trimite pe GitHub (PR)', () => { ta.value = '/trimite '; ta.focus(); });
  mesaje.appendChild(box); jos();
}

// ---------- proiectele tale ----------
let PROIECTE = [];
const proiecteProprii = () => { try { return JSON.parse(localStorage.getItem('mester:proiecte') || '[]'); } catch { return []; } };
function toateProiectele() {
  const v = new Map(PROIECTE.map(x => [x.depozit.toLowerCase(), x]));
  for (const x of proiecteProprii()) { const k = x.depozit.toLowerCase(); v.set(k, { ...x, ...(v.get(k) || {}) }); }
  return [...v.values()];
}
const numeSpatiu = (depozit, dosar) => ((depozit.split('/')[0].toLowerCase() === 'igorturcanu' ? '' : depozit.split('/')[0] + '-') + depozit.split('/')[1] + (dosar && dosar !== '/' ? '-' + dosar : '')).replace(/[^\w.-]/g, '-').slice(0, 60);
function arataProiecte() {
  const box = $('#listaProiecte'); box.innerHTML = '';
  $('#proiectActiv').textContent = legatura ? 'Deschis acum: ' + legatura.depozit + (legatura.dosar ? '/' + legatura.dosar : '') : 'Niciun proiect deschis (lucrezi în spațiul „' + fs.nume + '”).';
  for (const x of toateProiectele()) {
    const activ = legatura && legatura.depozit.toLowerCase() === x.depozit.toLowerCase();
    const d = el('div', 'proiect' + (activ ? ' activ' : ''));
    d.innerHTML = `<h3>${scapa(x.nume || x.depozit)}${x.privat ? '<small>privat</small>' : ''}</h3><p>${scapa(x.descriere || x.depozit)}</p>`;
    const r = el('div', 'rand-btn');
    const b = el('button', 'deschide', activ && !legatura.dosar ? 'Deschis' : 'Deschide'); b.type = 'button'; b.onclick = () => deschideProiect(x.depozit, '');
    r.appendChild(b);
    if (x.site && /^https:\/\//.test(x.site)) { const a = el('a', '', 'Site ↗'); a.href = x.site; a.target = '_blank'; a.rel = 'noopener'; r.appendChild(a); }
    const g = el('a', '', 'GitHub ↗'); g.href = 'https://github.com/' + x.depozit; g.target = '_blank'; g.rel = 'noopener'; r.appendChild(g);
    d.appendChild(r);
    if (x.aplicatii?.length) {
      const det = el('details'); det.appendChild(el('summary', '', `Aplicațiile din el (${x.aplicatii.length})`));
      for (const ap of x.aplicatii) {
        const rr = el('div', 'rand-btn'); const bb = el('button', '', 'Deschide ' + scapa(ap.nume)); bb.type = 'button'; bb.onclick = () => deschideProiect(x.depozit, ap.dosar === '/' ? '' : ap.dosar);
        rr.appendChild(bb); if (ap.site) { const a = el('a', '', 'Site ↗'); a.href = ap.site; a.target = '_blank'; a.rel = 'noopener'; rr.appendChild(a); }
        det.appendChild(rr);
      }
      d.appendChild(det);
    }
    box.appendChild(d);
  }
}
// ---------- roboții tăi (GitHub Actions) ----------
function arataRoboti() {
  const box = $('#listaRoboti'); box.innerHTML = '';
  $('#notaRoboti').textContent = cfg.token ? 'Pornesc doar cu tokenul tău din Setări. Rulează pe GitHub, nu în tabletă: poți închide Meșter.' : 'Pune tokenul GitHub în Setări (cu „Actions: Read and write”), ca să-i poți porni. Fără token nimeni nu-i poate porni de aici.';
  for (const r of roboti()) {
    const d = el('details', 'robot'); const s = el('summary'); s.innerHTML = `<b>${scapa(r.nume)}</b><span>${scapa(r.descriere)}</span>`; d.appendChild(s);
    const f = el('form', 'robot-form'); f.dataset.id = r.id;
    for (const i of r.intrari) {
      const l = el('label', '', scapa(i.eticheta + (i.obligatoriu ? ' *' : '')));
      let c; if (i.optiuni) { c = el('select'); for (const o of i.optiuni) { const op = el('option', '', scapa(o)); op.value = o; c.appendChild(op); } c.value = i.implicit || i.optiuni[0]; }
      else { c = el('input'); c.type = 'text'; c.value = i.implicit || ''; c.maxLength = 500; }
      c.name = i.nume; l.appendChild(c); f.appendChild(l);
    }
    const b = el('button', 'principal', 'Pornește'); b.type = 'submit'; f.appendChild(b);
    f.onsubmit = async (e) => {
      e.preventDefault(); const date = Object.fromEntries(new FormData(f)); b.disabled = true; b.textContent = 'Pornesc…';
      try { const x = await pornesteRobot(cfg.token, r.id, date); adaugaMesaj('model', `Am pornit **${r.nume}**. [Vezi cum lucrează pe GitHub](${x.url}). Când termină, rezultatul apare la „Ultimele rulări”${x.id ? ' (sau scrie: ce face robotul ' + x.id + '?)' : ''}.`); arataRulari(); }
      catch (err) { adaugaMesaj('eroare', 'Nu am putut porni ' + r.nume + ': ' + err.message); }
      finally { b.disabled = false; b.textContent = 'Pornește'; }
    };
    d.appendChild(f); box.appendChild(d);
  }
}
async function arataRulari() {
  const box = $('#rulariRoboti'); if (!cfg.token) { box.innerHTML = ''; return; }
  box.innerHTML = '<p class="nota">Citesc rulările…</p>';
  try {
    const l = await ultimeleRulari(cfg.token, 10); box.innerHTML = l.length ? '' : '<p class="nota">Nicio rulare recentă.</p>';
    for (const x of l) {
      const d = el('div', 'rulare' + (x.gata ? (x.reusit ? ' bun' : ' rau') : ''));
      d.innerHTML = `<b>${scapa(x.nume)}</b> <span>${scapa(x.stare)}</span><small>${scapa(new Date(x.pornit).toLocaleString('ro-RO'))}</small>`;
      const r = el('div', 'rand-btn'); const a = el('a', '', 'Pe GitHub ↗'); a.href = x.url; a.target = '_blank'; a.rel = 'noopener'; r.appendChild(a);
      if (x.gata) { const b = el('button', '', 'Rezultate'); b.type = 'button'; b.onclick = async () => { try { const s = await stareRulare(cfg.token, x.depozit, x.id); adaugaMesaj('model', `**${x.nume}**: ${s.stare}\n\n` + (s.rezultate.length ? s.rezultate.map(z => `- [${z.nume}](${z.url})` + z.fisiere.map(f => `\n  - [${f.nume}](${f.url})`).join('')).join('\n') : (s.eroare || 'Nu a făcut un Release; detaliile sunt pe GitHub.'))); } catch (e) { adaugaMesaj('eroare', e.message); } }; r.appendChild(b); }
      d.appendChild(r); box.appendChild(d);
    }
  } catch (e) { box.innerHTML = ''; box.appendChild(el('p', 'nota', scapa('Nu pot citi rulările: ' + e.message))); }
}

$('#btnRulari').onclick = arataRulari;

async function deschideProiect(depozit, dosar) {
  const nume = numeSpatiu(depozit, dosar);
  if (nume === fs.nume && legatura) { toast('Proiectul e deja deschis.'); $('#panou').classList.remove('deschis'); return; }
  if (motor.lucreaza) return toast('Așteaptă să termine lucrul curent (sau apasă Oprește).');
  await salveazaSesiune(); await fs.salveaza();
  localStorage.setItem('mester:deschide', JSON.stringify({ depozit, dosar, nume }));
  cfg.spatiu = nume; salveazaCfg(); location.reload();
}
async function continuaDeschiderea() {
  let p = null; try { p = JSON.parse(localStorage.getItem('mester:deschide') || 'null'); } catch { /* nimic de continuat */ }
  if (!p || p.nume !== fs.nume) return;
  localStorage.removeItem('mester:deschide');
  if (legatura && legatura.depozit.toLowerCase() === p.depozit.toLowerCase()) return;
  if (fs.fis.size && !confirm(`Spațiul „${fs.nume}” are deja fișiere${legatura ? ' din ' + legatura.depozit : ''}. Le înlocuiesc cu ${p.depozit}?`)) { adaugaMesaj('sistem', 'Am lăsat spațiul neschimbat. Pentru alt spațiu scrie /spatiu nume, apoi /depozit ' + p.depozit + '.'); return; }
  stare('Deschid ' + p.depozit + '…');
  try {
    legatura = await aduceDepozit(cfg.token, p.depozit, '', fs, (i, n) => stare(`Aduc fișierele ${i}/${n}…`), p.dosar);
    await dbPune('gh:' + fs.nume, legatura);
    $('#numeSpatiu').textContent = fs.nume + ' · ' + legatura.depozit;
    actualizeazaArbore(); arataProiecte();
    adaugaMesaj('sistem', `Am deschis ${p.depozit}${p.dosar ? '/' + p.dosar : ''}: ${Object.keys(legatura.origine).length} fișiere` + (legatura.sarite ? ` (am sărit ${legatura.sarite}: binare, mari sau peste 400; deschide o aplicație anume din el ca să le ai pe toate ale ei)` : '') + '. Spune-mi ce vrei să schimbi; la final /trimite face pull request-ul.');
    verificaStraine();
  } catch (e) {
    adaugaMesaj('eroare', 'Nu pot deschide ' + p.depozit + ': ' + e.message + (cfg.token ? '' : ' Pentru proiectele private pune tokenul GitHub în Setări.'));
  } finally { stare(''); }
}
$('#btnToateDepozitele').onclick = async () => {
  const b = $('#btnToateDepozitele'); b.textContent = 'Caut…';
  try {
    const l = await listaDepozite(cfg.token); const vechi = proiecteProprii(); const v = new Map(vechi.map(x => [x.depozit.toLowerCase(), x]));
    l.forEach(x => v.set(x.depozit.toLowerCase(), { ...(v.get(x.depozit.toLowerCase()) || {}), ...x }));
    localStorage.setItem('mester:proiecte', JSON.stringify([...v.values()])); arataProiecte(); toast(`Am găsit ${l.length} depozite.`);
  } catch (e) { toast(e.message); } finally { b.textContent = 'Toate depozitele mele'; }
};
$('#btnAdaugaProiect').onclick = () => {
  const d = (prompt('Depozitul GitHub (autor/nume):', 'igorturcanu/') || '').trim().replace(/^https:\/\/github\.com\//, '').replace(/\/$/, '');
  if (!/^[\w.-]+\/[\w.-]+$/.test(d)) { if (d) toast('Scrie depozitul ca autor/nume.'); return; }
  const l = proiecteProprii(); if (!l.some(x => x.depozit.toLowerCase() === d.toLowerCase())) l.push({ depozit: d, nume: d.split('/')[1], descriere: '' });
  localStorage.setItem('mester:proiecte', JSON.stringify(l)); arataProiecte();
};

// ---------- aplicație instalabilă ----------
let promptInstalare = null;
const instalata = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(e => console.warn('Fără mod offline:', e.message));
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); promptInstalare = e; $('#btnInstaleaza').hidden = false; });
// după instalare spunem clar unde a apărut iconița: Android o pune întâi în lista de aplicații,
// iar pe ecranul principal doar dacă lansatorul are „Adaugă aplicațiile noi pe ecran” pornit.
const GHID_DUPA_INSTALARE = '## Meșter e instalat. Unde îl găsești\n**Pe telefon sau tabletă Android:**\n1. Așteaptă 10-30 de secunde: Android face aplicația în fundal și arată o notificare „Meșter instalat” (sau „Aplicație adăugată”).\n2. Iconița verde **>_** cu numele **Meșter** apare în **lista de aplicații** (glisează în sus de pe ecranul principal și scrie „Meșter” în căutare).\n3. Ca s-o ai pe **ecranul principal**: în lista de aplicații ține apăsat pe Meșter și trage-l pe ecran (sau „Adaugă pe ecranul de pornire”).\n4. Dacă iconița are un mic semn Chrome în colț, e doar o scurtătură: șterge-o, actualizează Chrome din Magazin Play și instalează din nou din meniul ⋮ → **Instalează aplicația**.\n\nPe iPad/iPhone iconița apare direct pe ecranul principal, după „Partajează → Adaugă pe ecranul principal”. Pe calculator, Meșter apare în meniul Start (Windows) sau în Aplicații (Mac).';
let ghidAratat = false;
const aratGhidul = () => { if (ghidAratat) return; ghidAratat = true; adaugaMesaj('model', GHID_DUPA_INSTALARE); };
addEventListener('appinstalled', () => { $('#btnInstaleaza').hidden = true; aratGhidul(); });
if (instalata() && !sessionStorage.getItem('mester:salutApp')) { sessionStorage.setItem('mester:salutApp', '1'); setTimeout(() => toast('Ești în aplicația Meșter.'), 600); }
if (!instalata()) $('#btnInstaleaza').hidden = false;
$('#btnInstaleaza').onclick = async () => {
  if (promptInstalare) { promptInstalare.prompt(); const r = await promptInstalare.userChoice.catch(() => null); promptInstalare = null; if (r?.outcome === 'accepted') aratGhidul(); return; }
  // pe Android fără fereastra de instalare: de obicei pagina e deschisă din altă aplicație (cu ✕ sus), unde nu se poate
  // instala; un tab din altă aplicație arată ca Chrome, deci spunem ambele căi și dăm butonul care o deschide în Chrome
  if (/Android/i.test(navigator.userAgent) && !/SamsungBrowser|Firefox|EdgA|OPR\//i.test(navigator.userAgent)) {
    document.querySelectorAll('.rand-chrome').forEach(x => x.remove());
    adaugaMesaj('model', '## Instalează Meșter\n- **Dacă pagina e deschisă din altă aplicație** (cu ✕ în stânga sus), acolo nu se poate instala: apasă **Deschide în Chrome** de mai jos, apoi în Chrome apasă din nou **Instalează**.\n- **Dacă ești deja în Chrome:** meniul ⋮ → **Instalează aplicația** (sau „Adaugă pe ecranul de pornire”).\n- **Dacă ai instalat-o deja:** o găsești în lista de aplicații (glisează în sus și caută „Meșter”).');
    const a = el('a', 'btn principal deschide-chrome', 'Deschide în Chrome');
    a.href = 'intent://' + location.host + location.pathname + location.search + '#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=' + encodeURIComponent(location.href) + ';end';
    const d = el('div', 'rand-btn rand-chrome'); d.appendChild(a); mesaje.appendChild(d); jos();
    return;
  }
  adaugaMesaj('model', '## Instalează Meșter ca aplicație\n- **Android (Chrome):** meniul ⋮, apoi **Instalează aplicația** (sau „Adaugă pe ecranul de pornire”).\n- **iPad / iPhone (Safari):** butonul **Partajează**, apoi **Adaugă pe ecranul principal**.\n- **Calculator (Chrome sau Edge):** iconița de instalare din bara de adrese, sau meniul ⋮ → **Instalează Meșter**.\n\nDupă instalare se deschide ca o aplicație separată și merge și fără internet (doar modelul și GitHub au nevoie de internet).');
};

// ---------- pornire ----------
async function porneste() {
  try { await fs.incarca(); } catch (e) { adaugaMesaj('eroare', 'Nu pot deschide fișierele salvate în browser: ' + e.message); }
  if (!fs.fis.size && fs.nume === 'implicit' && !localStorage.getItem('mester:semanat')) { for (const [c, t] of Object.entries(SEMINTE)) fs.scrie(c, t); localStorage.setItem('mester:semanat', '1'); }
  legatura = await dbIa('gh:' + fs.nume).catch(() => null) || null;
  $('#numeSpatiu').textContent = fs.nume + (legatura ? ' · ' + legatura.depozit : '');
  fs.laSchimbare = () => { clearTimeout(porneste._t); porneste._t = setTimeout(actualizeazaArbore, 150); };
  motor = new Motor({
    fs, terminal, cfg: cfgModel, mod: () => cfg.mod, reguli: () => ({ permise: cfg.permise, interzise: cfg.interzise }),
    neaprobat, globala: memorieGlobala, lectii: textLectii, tokenGithub: () => cfg.token, ui: { mesaj: adaugaMesaj, unealta: (a, u) => { const c = cardUnealta(a, u); c.dataset.id = a.id; return c; }, rezultat: rezultatUnealta, aproba, intreaba: intreabaOm, sarcini: arataSarcini, stare, lectie: adaugaLectie, robot: () => setTimeout(arataRulari, 500) },
  });
  window.mester = { fs, motor, terminal, cfg: () => cfg }; // pentru teste și pentru cei curioși
  try { const r = await fetch('proiecte.json'); if (r.ok) PROIECTE = (await r.json()).proiecte || []; } catch (e) { console.warn('Nu pot citi proiecte.json:', e.message); }
  await incarcaRoboti(); arataRoboti();
  seteazaMod(cfg.mod); arataModel(); actualizeazaArbore(); sesiuneNoua(); arataProiecte(); verificaStraine();
  await continuaDeschiderea();
  ta.focus();
}
porneste();
