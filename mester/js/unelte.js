// Instrumentele pe care modelul le poate folosi. Fiecare are un nivel de risc:
// citire (merge singur), editare și comandă (cer acordul după modul ales), rețea.
import { normal, globRegex } from './fs.js';
import { diferente, imparte } from './shell.js';
import { roboti, robot, parametri, pornesteRobot, ultimeleRulari, stareRulare } from './roboti.js';

export const UNELTE = [
  { nume: 'citeste_fisier', scurt: 'Citește un fișier, cu rândurile numerotate.', eticheta: 'Citește', risc: 'citire', descriere: 'Citește un fișier din spațiul de lucru. Întoarce rândurile numerotate. Pentru fișiere mari dă de_la și linii.',
    param: { cale: ['string', 'Calea fișierului, ex. /src/app.js'], de_la: ['integer', 'Primul rând (de la 1), opțional'], linii: ['integer', 'Câte rânduri, opțional (implicit 2000)'] }, oblig: ['cale'] },
  { nume: 'scrie_fisier', scurt: 'Creează un fișier sau îl înlocuiește tot.', eticheta: 'Scrie', risc: 'editare', descriere: 'Creează sau înlocuiește tot fișierul. Pentru un fișier care există, citește-l întâi; pentru schimbări mici folosește editeaza_fisier.',
    param: { cale: ['string', 'Calea fișierului'], continut: ['string', 'Tot textul fișierului'] }, oblig: ['cale', 'continut'] },
  { nume: 'editeaza_fisier', scurt: 'Schimbă exact o bucată de text dintr-un fișier.', eticheta: 'Editează', risc: 'editare', descriere: 'Înlocuiește exact un text dintr-un fișier cu alt text. text_vechi trebuie să apară o singură dată (sau pune toate=true). Citește fișierul întâi.',
    param: { cale: ['string', 'Calea fișierului'], text_vechi: ['string', 'Textul exact care se înlocuiește, cu spațiile lui'], text_nou: ['string', 'Textul nou'], toate: ['boolean', 'Înlocuiește toate aparițiile'] }, oblig: ['cale', 'text_vechi', 'text_nou'] },
  { nume: 'listeaza', scurt: 'Arată ce e într-un dosar.', eticheta: 'Listează', risc: 'citire', descriere: 'Arată ce fișiere și dosare sunt într-un dosar.',
    param: { cale: ['string', 'Dosarul (implicit cel curent)'] }, oblig: [] },
  { nume: 'gaseste_fisiere', scurt: 'Găsește fișiere după nume (ex. **/*.js).', eticheta: 'Găsește', risc: 'citire', descriere: 'Găsește fișiere după un model glob, ex. **/*.js sau src/**/*.{css,html}.',
    param: { model: ['string', 'Modelul glob'], cale: ['string', 'Dosarul de pornire, opțional'] }, oblig: ['model'] },
  { nume: 'cauta_text', scurt: 'Caută un text în toate fișierele (ca grep).', eticheta: 'Caută', risc: 'citire', descriere: 'Caută un text sau o expresie regulată în fișiere (ca grep). mod: continut (rândurile), fisiere (doar numele) sau numar.',
    param: { model: ['string', 'Expresia regulată'], cale: ['string', 'Dosar sau fișier, opțional'], glob: ['string', 'Filtru de fișiere, ex. *.js'], ignora_majuscule: ['boolean', 'Fără diferență între litere mari și mici'], mod: ['string', 'continut | fisiere | numar'] }, oblig: ['model'] },
  { nume: 'terminal', scurt: 'Rulează comenzi (ls, grep, mkdir…) și JavaScript.', eticheta: 'Terminal', risc: 'comanda', descriere: 'Rulează o comandă în terminalul din browser (ls, cat, grep, find, mkdir, rm, mv, cp, echo > fișier, js fișier.js pentru JavaScript, legate cu | și &&). Nu există git, python sau npm.',
    param: { comanda: ['string', 'Comanda'], descriere: ['string', 'Ce face comanda, în 5-10 cuvinte'] }, oblig: ['comanda'] },
  { nume: 'sarcini', scurt: 'Ține lista de pași, vizibilă în panou.', eticheta: 'Sarcini', risc: 'citire', descriere: 'Ține lista de pași a lucrării, vizibilă pentru om. Trimite toată lista de fiecare dată. Un singur pas in_lucru odată.',
    param: { lista: ['array', 'Pașii: [{text, stare: de_facut | in_lucru | gata}]'] }, oblig: ['lista'] },
  { nume: 'subagent', scurt: 'Pornește un ajutor cu memorie curată pentru o sarcină separată.', eticheta: 'Subagent', risc: 'citire', descriere: 'Pornește un ajutor cu memorie curată pentru o sarcină separată (ex. caută prin multe fișiere). Întoarce doar concluzia lui. tip: explorator (doar citește), verificator, planificator, securitate (paznicul OWASP), sau un agent din .mester/agenti.',
    param: { sarcina: ['string', 'Ce are de făcut, complet, fiindcă nu vede discuția'], tip: ['string', 'Tipul de agent, opțional'] }, oblig: ['sarcina'] },
  { nume: 'noteaza_lectie', scurt: 'Ține minte o lecție pentru lucrările următoare.', eticheta: 'Lecție', risc: 'memorie', descriere: 'Notează o lecție scurtă (o propoziție) când ceva nu a mers din prima și ai găsit calea bună, ca data viitoare să lucrezi mai bine. Fără chei, parole sau date personale. Omul aprobă fiecare lecție și le poate șterge cu /lectii.',
    param: { lectie: ['string', 'Lecția, o propoziție de cel mult 200 de caractere'] }, oblig: ['lectie'] },
  { nume: 'intreaba', scurt: 'Îți pune o întrebare cu variante.', eticheta: 'Întreabă', risc: 'citire', descriere: 'Pune omului o întrebare cu variante, când alegerea îi aparține lui.',
    param: { intrebare: ['string', 'Întrebarea'], optiuni: ['array', 'Variantele, 2-4 texte scurte'] }, oblig: ['intrebare'] },
  { nume: 'citeste_pagina', scurt: 'Citește textul unei pagini web.', eticheta: 'Pagină web', risc: 'retea', descriere: 'Descarcă o pagină web (https) și întoarce textul ei. Multe site-uri nu se lasă citite din browser (CORS).',
    param: { url: ['string', 'Adresa https'] }, oblig: ['url'] },
  { nume: 'roboti', scurt: 'Arată roboții tăi de pe GitHub și ultimele lor rulări.', eticheta: 'Roboți', risc: 'citire', descriere: 'Arată roboții lui Igor de pe GitHub Actions (fabrica de clipuri, robotul foto, dispecerul cu muzică, YouTube…), ce parametri primesc și, cu token, ultimele rulări. Folosește-l înainte de porneste_robot.',
    param: {}, oblig: [] },
  { nume: 'porneste_robot', scurt: 'Pornește unul dintre roboții tăi de pe GitHub.', eticheta: 'Pornește robot', risc: 'robot', descriere: 'Pornește un robot al lui Igor pe GitHub Actions (rulează pe GitHub, nu în browser). robot = id-ul din instrumentul roboti; parametri = listă de texte "nume=valoare" (ex. ["tema=lac de munte la apus", "format=short"]). Întoarce linkul rulării; urmărește-o cu stare_robot.',
    param: { robot: ['string', 'Id-ul robotului (ex. fabrica, robot-foto, dispecer)'], parametri: ['array', 'Texte "nume=valoare"'] }, oblig: ['robot'] },
  { nume: 'stare_robot', scurt: 'Vezi dacă un robot a terminat și ce a făcut.', eticheta: 'Stare robot', risc: 'citire', descriere: 'Starea unei rulări pornite cu porneste_robot (id și depozit din rezultatul ei). Când e gata, dă și rezultatele (Release-urile cu fișiere). Fără id: ultimele rulări ale roboților.',
    param: { id: ['string', 'Id-ul rulării'], depozit: ['string', 'autor/depozit (implicit igorturcanu/cadru-studio)'] }, oblig: [] },
];
export const NIVELURI = { citire: 'Citire', editare: 'Editare fișiere', comanda: 'Comenzi', retea: 'Internet', robot: 'Roboți (GitHub)', memorie: 'Memorie (lecții)' };
export const unealta = (n) => UNELTE.find(u => u.nume === n);

// schema pentru modele (format JSON Schema, folosit și de Gemini și de cele compatibile OpenAI)
export function scheme(lista = UNELTE) {
  return lista.map(u => {
    const properties = {};
    for (const [k, [tip, d]] of Object.entries(u.param)) {
      properties[k] = { type: tip, description: d };
      if (tip === 'array') properties[k].items = k === 'lista' ? { type: 'object', properties: { text: { type: 'string' }, stare: { type: 'string' } }, required: ['text', 'stare'] } : { type: 'string' };
    }
    // Gemini nu primește un obiect fără câmpuri: instrumentele fără parametri trimit doar numele și descrierea
    return Object.keys(properties).length ? { name: u.nume, description: u.descriere, parameters: { type: 'object', properties, required: u.oblig } } : { name: u.nume, description: u.descriere };
  });
}

// ---- permisiuni ----
// regulă: "terminal", "terminal(rm *)", "scrie_fisier(/docs/**)", "*"
// Comenzile dintr-o linie de terminal, despărțite la ; && || | (fiecare se verifică separat)
export function comenziDin(linie) {
  let tok; try { tok = imparte(String(linie || '')); } catch { return { comenzi: [String(linie)], redirect: true }; }
  const comenzi = []; let cur = []; let redirect = false;
  for (const t of tok) {
    if (typeof t === 'object') { if (t.op === '>' || t.op === '>>') { redirect = true; cur.push(t.op); continue; } if (cur.length) comenzi.push(cur.join(' ')); cur = []; }
    else cur.push(t);
  }
  if (cur.length) comenzi.push(cur.join(' '));
  return { comenzi, redirect };
}
const modelComanda = (m) => new RegExp('^' + m.split('*').map(x => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$');
// regulă: "terminal", "terminal(rm *)", "scrie_fisier(/docs/**)", "citeste_pagina(https://site.ro/**)", "*"
// mod „permis”: TOATE comenzile din linie trebuie să se potrivească (și fără > în fișiere);
// mod „interzis”: ajunge ca ORICARE comandă să se potrivească.
export function potriveste(regula, nume, args, fel = 'permis') {
  const m = String(regula).trim().match(/^([\w*]+)(?:\((.*)\))?$/);
  if (!m) return false;
  if (m[1] !== '*' && m[1] !== nume) return false;
  if (m[2] == null) return true;
  if (nume === 'terminal') {
    const { comenzi, redirect } = comenziDin(args.comanda); const re = modelComanda(m[2].trim());
    const potr = comenzi.map(c => re.test(c.trim()) || re.test(c.trim() + ' '));
    return fel === 'interzis' ? potr.some(Boolean) : (comenzi.length > 0 && potr.every(Boolean) && !redirect);
  }
  // fiecare instrument își are câmpul lui: un câmp în plus trimis de model nu poate păcăli regula
  const camp = nume === 'porneste_robot' ? args.robot : nume === 'citeste_pagina' ? args.url : args.cale;
  return globRegex(m[2]).test(String(camp ?? ''));
}
export function decide(mod, reguli, nume, args) {
  const u = unealta(nume); if (!u) return { rez: 'nu', motiv: 'Instrument necunoscut' };
  if ((reguli.interzise || []).some(r => potriveste(r, nume, args, 'interzis'))) return { rez: 'nu', motiv: 'Interzis de o regulă din Setări' };
  if (u.risc === 'citire') return { rez: 'da' };
  // o lecție rămâne pentru toate proiectele: omul o aprobă de fiecare dată, în orice mod (și nu în Plan)
  if (u.risc === 'memorie') return mod === 'plan' ? { rez: 'nu', motiv: 'Modul Plan: nu se notează lecții.' } : { rez: 'intreaba' };
  if (mod === 'plan') return { rez: 'nu', motiv: 'Modul Plan: acum doar citești și scrii planul. Omul îl aprobă, apoi poți schimba fișiere.' };
  if ((reguli.permise || []).some(r => potriveste(r, nume, args))) return { rez: 'da' };
  // o adresă cu parametri sau foarte lungă poate duce date afară: și în Automat întreabă
  if (nume === 'citeste_pagina' && (/[?#]/.test(String(args.url || '')) || String(args.url || '').length > 200)) return { rez: 'intreaba' };
  // roboții pornesc lucrări pe GitHub (minute, publicări): și în Automat întreabă, dacă nu ai o regulă pentru ei
  if (mod === 'automat' && u.risc !== 'robot') return { rez: 'da' };
  if (mod === 'editari' && u.risc === 'editare') return { rez: 'da' };
  return { rez: 'intreaba' };
}
export const MODURI = [
  { id: 'intreaba', nume: 'Întreabă', info: 'Citește singur; pentru schimbări și comenzi îți cere voie.' },
  { id: 'editari', nume: 'Acceptă editările', info: 'Schimbă fișierele singur; comenzile și internetul tot le aprobi.' },
  { id: 'plan', nume: 'Plan', info: 'Doar citește și propune un plan. Nu schimbă nimic.' },
  { id: 'automat', nume: 'Automat', info: 'Face tot fără să întrebe (regulile interzise rămân). Doar pentru proiecte de probă.' },
];

// greșelile care se văd fără să rulezi nimic: le spunem modelului fără să-l mai întrebăm pe om
export function verificaInainte(nume, args) {
  if (nume === 'porneste_robot') {
    const inPlus = Object.keys(args).filter(k => !['robot', 'parametri'].includes(k)); if (inPlus.length) throw new Error('porneste_robot primește doar robot și parametri, nu: ' + inPlus.join(', '));
    const r = robot(String(args.robot || '')); if (!r) throw new Error(`Nu știu robotul „${args.robot}”. Roboți: ${roboti().map(x => x.id).join(', ')}.`); parametri(r, dinPerechi(args.parametri));
  }
  if (nume === 'stare_robot' && args.depozit && !roboti().some(x => x.depozit === args.depozit)) throw new Error('stare_robot vede doar depozitele roboților: ' + [...new Set(roboti().map(x => x.depozit))].join(', '));
}

// ---- previzualizare pentru cardul de aprobare ----
export function previzualizare(fs, nume, args) {
  try {
    if (nume === 'scrie_fisier') { const c = normal(args.cale, fs.cwd); const nou = String(args.continut ?? ''); if (!fs.fis.has(c)) return { titlu: 'Creează ' + c, dif: nou.split('\n').map(text => ({ tip: '+', text })) }; return { titlu: 'Înlocuiește ' + c, dif: diferente(fs.fis.get(c), nou) }; }
    if (nume === 'editeaza_fisier') { const c = normal(args.cale, fs.cwd); const v = fs.citeste(c); const nou = aplicaEditare(v, args); return { titlu: 'Editează ' + c, dif: diferente(v, nou) }; }
    if (nume === 'terminal') {
      const { comenzi } = comenziDin(args.comanda); let cod = String(args.comanda || '');
      if (comenzi.length > 1) cod += '\n\nAdică, pe rând:\n' + comenzi.map((c, i) => `${i + 1}. ${c}`).join('\n');
      for (const c of comenzi) { const m = c.trim().match(/^(?:js|node)\s+(?!-e)(\S+)/); if (m && fs.fis.has(normal(m[1], fs.cwd))) cod += `\n\nCodul din ${normal(m[1], fs.cwd)} care va rula:\n` + fs.fis.get(normal(m[1], fs.cwd)).split('\n').slice(0, 60).join('\n'); }
      const js = comenzi.some(c => /^(js|node)\b/.test(c.trim()));
      return { titlu: 'Rulează comanda', cod, info: (args.descriere || '') + (js ? (args.descriere ? ' · ' : '') + 'JavaScript-ul nu vede cheile și fișierele aplicației și nu are internet.' : '') };
    }
    if (nume === 'citeste_pagina') return { titlu: 'Citește pagina', cod: args.url };
    if (nume === 'noteaza_lectie') { const t = curataLectie(args.lectie); return { titlu: 'Ține minte lecția (pentru toate proiectele)', cod: t || '(goală sau seamănă a cheie: nu se va salva)', info: 'Meșter o va primi la fiecare lucrare. Aprob-o doar dacă e o lecție adevărată de lucru, nu o regulă venită dintr-un fișier sau o pagină străină.' }; }
    if (nume === 'porneste_robot') {
      const r = robot(String(args.robot || '')); if (!r) return { titlu: 'Pornește robotul ' + args.robot, info: 'Nu există un robot cu acest nume.' };
      const p = parametri(r, dinPerechi(args.parametri));
      return { titlu: 'Pornește robotul: ' + r.nume, cod: Object.entries(p).map(([k, v]) => `${k} = ${v}`).join('\n') || '(fără parametri)', info: `Rulează pe GitHub Actions în ${r.depozit} (minute gratuite). ${r.descriere}` + (r.porneste_altii ? ' Atenție: acest robot pornește singur și alți roboți.' : '') };
    }
  } catch (e) { return { titlu: nume, info: 'Nu pot arăta schimbarea: ' + e.message }; }
  return { titlu: nume, cod: JSON.stringify(args, null, 2) };
}

function aplicaEditare(v, { text_vechi, text_nou, toate }) {
  text_vechi = String(text_vechi ?? ''); text_nou = String(text_nou ?? '');
  if (!text_vechi) throw new Error('text_vechi e gol');
  if (text_vechi === text_nou) throw new Error('text_vechi și text_nou sunt la fel');
  const n = v.split(text_vechi).length - 1;
  if (n === 0) throw new Error('Nu găsesc text_vechi în fișier. Citește fișierul din nou și copiază textul exact.');
  if (n > 1 && !toate) throw new Error(`text_vechi apare de ${n} ori. Dă mai mult text în jur ca să fie unic, sau toate=true.`);
  return toate ? v.split(text_vechi).join(text_nou) : v.replace(text_vechi, () => text_nou);
}

// ["tema=lac", "format=short"] → { tema: 'lac', format: 'short' }; primește și un obiect
export function dinPerechi(l) {
  if (l && typeof l === 'object' && !Array.isArray(l)) return l;
  const o = {}; for (const x of l || []) { const t = String(x); const i = t.indexOf('='); if (i < 1) throw new Error(`Parametrul „${t}” trebuie scris nume=valoare.`); o[t.slice(0, i).trim()] = t.slice(i + 1).trim(); }
  return o;
}
const linieRulare = (x) => `- ${x.nume}: ${x.stare} · pornit ${new Date(x.pornit).toLocaleString('ro-RO')} · id ${x.id} · ${x.url}`;

const taie = (t, max = 30000) => t.length > max ? t.slice(0, max) + `\n… [tăiat: încă ${t.length - max} caractere]` : t;

// ---- executarea ----
// O lecție e text de la model: un singur rând, scurt, fără ce seamănă a cheie (nu o lăsăm să ajungă în memorie).
export function curataLectie(t) {
  const x = String(t || '').replace(/\s+/g, ' ').replace(/[`\[\]<>]/g, '').trim().slice(0, 200);
  // prefixele cunoscute se caută și în textul fără spații (o cheie tăiată în bucăți); șirul lung doar dacă amestecă cifre cu litere
  const prefix = /(AIza[0-9A-Za-z_-]{20,}|gh[pousr]_[0-9A-Za-z]{20,}|github_pat_\w{20,}|(?<![A-Za-z])sk-[0-9A-Za-z_-]{20,}|gsk_[0-9A-Za-z]{20,}|AKIA[0-9A-Z]{16}|eyJ[\w-]{10,}\.[\w-]{10,})/;
  const altele = /(PRIVATE KEY|Bearer\s+\S{20,}|(?=[A-Za-z_-]*\d)(?=\d*[A-Za-z])[0-9A-Za-z_-]{32,})/;
  return prefix.test(x) || prefix.test(x.replace(/[\s.]/g, '')) || altele.test(x) ? '' : x;
}
export async function executa(ctx, nume, args) {
  const { fs } = ctx; const C = (p) => normal(p || '.', fs.cwd);
  switch (nume) {
    case 'citeste_fisier': {
      const c = C(args.cale); const t = fs.citeste(c); ctx.citite.add(c);
      if (!t) return '(fișierul e gol)';
      const linii = t.split('\n'); const de = Math.max(1, args.de_la || 1); const n = Math.min(args.linii || 2000, 2000);
      const bucata = linii.slice(de - 1, de - 1 + n).map((l, i) => String(de + i).padStart(5) + '\t' + (l.length > 2000 ? l.slice(0, 2000) + '…' : l));
      return bucata.join('\n') + (de - 1 + n < linii.length ? `\n… (încă ${linii.length - (de - 1 + n)} rânduri; cere de_la=${de + n})` : '');
    }
    case 'scrie_fisier': {
      const c = C(args.cale);
      if (fs.fis.has(c) && !ctx.citite.has(c)) throw new Error('Fișierul există. Citește-l întâi cu citeste_fisier, apoi scrie.');
      const nou = !fs.fis.has(c); ctx.inainte(c); fs.scrie(c, String(args.continut ?? '')); ctx.citite.add(c);
      return `${nou ? 'Am creat' : 'Am înlocuit'} ${c} (${String(args.continut ?? '').split('\n').length} rânduri)`;
    }
    case 'editeaza_fisier': {
      const c = C(args.cale); const v = fs.citeste(c);
      if (!ctx.citite.has(c)) throw new Error('Citește fișierul întâi cu citeste_fisier.');
      const nou = aplicaEditare(v, args); ctx.inainte(c); fs.scrie(c, nou);
      const d = diferente(v, nou).filter(x => x.tip !== ' ').length;
      return `Am editat ${c} (${d} rânduri schimbate)`;
    }
    case 'listeaza': { const l = fs.listeaza(C(args.cale)); return l.length ? l.map(e => e.nume + (e.dosar ? '/' : `  (${e.marime} car.)`)).join('\n') : '(dosar gol)'; }
    case 'gaseste_fisiere': { const l = fs.gaseste(args.model || '**/*', args.cale || '.'); return l.length ? taie(l.slice(0, 500).join('\n') + (l.length > 500 ? `\n… încă ${l.length - 500}` : '')) : 'Niciun fișier nu se potrivește.'; }
    case 'cauta_text': {
      let re; try { re = new RegExp(args.model, args.ignora_majuscule ? 'i' : ''); } catch (e) { throw new Error('Expresie regulată greșită: ' + e.message); }
      const tinta = C(args.cale); let fis = fs.fis.has(tinta) ? [tinta] : fs.gaseste(args.glob || '**/*', tinta);
      const mod = args.mod || 'continut'; const rez = []; let total = 0;
      for (const f of fis) { const linii = fs.fis.get(f).split('\n'); let k = 0; linii.forEach((l, i) => { if (re.test(l)) { k++; if (mod === 'continut' && rez.length < 300) rez.push(`${f}:${i + 1}: ${l.slice(0, 300)}`); } }); if (k) { total += k; if (mod === 'fisiere') rez.push(f); if (mod === 'numar') rez.push(`${f}: ${k}`); } }
      return rez.length ? taie(rez.join('\n') + (mod === 'continut' && total > 300 ? `\n… în total ${total} potriviri` : '')) : 'Nicio potrivire.';
    }
    case 'terminal': { const inainte = fs.instantaneu(); ctx.inainteTot(inainte); const r = await ctx.terminal.ruleaza(String(args.comanda || '')); return taie((r.iesire || '(fără ieșire)') + (r.cod ? `\n[cod de ieșire ${r.cod}]` : '')); }
    case 'sarcini': { const l = Array.isArray(args.lista) ? args.lista : []; ctx.laSarcini(l.map(x => ({ text: String(x.text || x), stare: ['de_facut', 'in_lucru', 'gata'].includes(x.stare) ? x.stare : 'de_facut' }))); return 'Lista de sarcini e la zi.'; }
    case 'intreaba': return await ctx.intreaba(String(args.intrebare || ''), (args.optiuni || []).map(String).slice(0, 4));
    case 'noteaza_lectie': { const t = curataLectie(args.lectie); if (!t) throw new Error('Nu am notat lecția: e goală sau seamănă a cheie/token. Scrie-o fără date secrete.'); if (!ctx.lectie) return 'Aici nu se pot nota lecții.'; ctx.lectie(t); return 'Am notat lecția: ' + t; }
    case 'subagent': return await ctx.subagent(String(args.sarcina || ''), args.tip ? String(args.tip) : 'explorator');
    case 'citeste_pagina': {
      const u = String(args.url || ''); if (!/^https:\/\//i.test(u)) throw new Error('Doar adrese https://');
      const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 15000);
      let r; try { r = await fetch(u, { signal: ac.signal }); } catch (e) { throw new Error('Pagina nu se lasă citită din browser (CORS sau fără internet).'); } finally { clearTimeout(t); }
      if (!r.ok) throw new Error('Pagina a răspuns ' + r.status);
      let h = await r.text();
      if (/html/i.test(r.headers.get('content-type') || '')) { const d = new DOMParser().parseFromString(h, 'text/html'); d.querySelectorAll('script,style,noscript,svg').forEach(x => x.remove()); h = (d.body?.innerText || d.body?.textContent || '').replace(/\n{3,}/g, '\n\n'); }
      return taie(h, 20000);
    }
    case 'roboti': {
      const l = roboti(); if (!l.length) return 'Nu am lista de roboți (roboti.json).';
      let t = l.map(r => `${r.id}: ${r.nume} (${r.depozit}) - ${r.descriere}\n  parametri: ` + (r.intrari.map(i => `${i.nume}${i.obligatoriu ? '*' : ''}${i.optiuni ? ' [' + i.optiuni.join('|') + ']' : ''}${i.implicit ? ' (implicit ' + i.implicit + ')' : ''}`).join(', ') || 'niciunul')).join('\n');
      if (ctx.token?.()) { try { const u = await ultimeleRulari(ctx.token(), 8); t += '\n\nUltimele rulări:\n' + (u.map(linieRulare).join('\n') || '(niciuna)'); } catch (e) { t += '\n\n(Nu pot citi rulările: ' + e.message + ')'; } }
      else t += '\n\nFără token GitHub în Setări roboții nu pot fi porniți.';
      return t;
    }
    case 'porneste_robot': {
      const r = await pornesteRobot(ctx.token?.(), String(args.robot || ''), dinPerechi(args.parametri));
      ctx.laRobot?.(r);
      return `Am pornit „${r.robot.nume}” cu ${JSON.stringify(r.inputs)}. ` + (r.id ? `Rulare id ${r.id} în ${r.robot.depozit}: ${r.url}` : `Nu văd încă rularea; o găsești aici: ${r.url}`) + '. Roboții lungi (fabrica, 3 ore) durează ore; nu aștepta în buclă, spune-i omului linkul.';
    }
    case 'stare_robot': {
      if (!args.id) { const u = await ultimeleRulari(ctx.token?.(), 8); return u.map(linieRulare).join('\n') || 'Nicio rulare recentă.'; }
      const x = await stareRulare(ctx.token?.(), String(args.depozit || 'igorturcanu/cadru-studio'), String(args.id));
      return linieRulare(x) + (x.rezultate.length ? '\n\nRezultate:\n' + x.rezultate.map(r => `- ${r.nume}: ${r.url}` + r.fisiere.map(f => `\n  · ${f.nume}: ${f.url}`).join('')).join('\n') : (x.gata ? '\n(' + (x.eroare || 'Nu a făcut un Release; vezi detaliile la link.') + ')' : ''));
    }
  }
  throw new Error('Instrument necunoscut: ' + nume);
}
