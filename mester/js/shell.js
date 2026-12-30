// Terminalul Meșterului: comenzi de tip Linux, rulate direct pe spațiul de lucru din browser.
import { normal, globRegex } from './fs.js';

export function imparte(linie) {
  const t = []; let cur = '', q = null, are = false;
  for (let i = 0; i < linie.length; i++) {
    const c = linie[i];
    if (q) { if (c === q) q = null; else if (c === '\\' && q === '"' && i + 1 < linie.length) cur += linie[++i]; else cur += c; continue; }
    if (c === '"' || c === "'") { q = c; are = true; continue; }
    if (c === '\\' && i + 1 < linie.length) { cur += linie[++i]; are = true; continue; }
    if (/\s/.test(c)) { if (cur || are) t.push(cur); cur = ''; are = false; continue; }
    if (c === '|' || c === ';' || c === '>' || c === '&') {
      if (cur || are) t.push(cur); cur = ''; are = false;
      if (c === '&' && linie[i + 1] === '&') { t.push({ op: '&&' }); i++; }
      else if (c === '|' && linie[i + 1] === '|') { t.push({ op: '||' }); i++; }
      else if (c === '>' && linie[i + 1] === '>') { t.push({ op: '>>' }); i++; }
      else t.push({ op: c });
      continue;
    }
    cur += c;
  }
  if (q) throw new Error('Ghilimele neînchise');
  if (cur || are) t.push(cur);
  return t;
}

// rulează JavaScript într-un Worker cu origine opacă (adresă data:): alt fir de execuție, fără acces
// la fișierele sau cheile aplicației; o buclă fără sfârșit se oprește după câteva secunde.
const COD_WORKER = `(()=>{const nu=function(){throw new Error('Fără internet în terminal')};let o=self;while(o){for(const k of ['fetch','XMLHttpRequest','WebSocket','EventSource','importScripts','WebTransport','Worker','SharedWorker']){try{if(Object.prototype.hasOwnProperty.call(o,k))Object.defineProperty(o,k,{value:nu,configurable:false,writable:false})}catch(e){}}o=Object.getPrototypeOf(o)}for(const k of ['fetch','XMLHttpRequest','WebSocket','EventSource','importScripts','Worker','SharedWorker']){try{Object.defineProperty(self,k,{value:nu,configurable:false,writable:false})}catch(e){}}})();
const fmt=a=>a.map(x=>typeof x==='string'?x:(()=>{try{return JSON.stringify(x)}catch(e){return String(x)}})()).join(' ');
['log','info','warn','error'].forEach(k=>console[k]=(...a)=>postMessage({tip:'log',text:fmt(a)}));
onmessage=async e=>{try{const r=await (0,eval)('(async()=>{'+e.data+'\\n})()');if(r!==undefined)postMessage({tip:'log',text:fmt([r])});postMessage({tip:'gata',cod:0})}catch(err){postMessage({tip:'log',text:'Eroare: '+(err&&err.message||err)});postMessage({tip:'gata',cod:1})}};`;
export function ruleazaJS(cod, ms = 8000) {
  return new Promise(ok => {
    if (typeof Worker === 'undefined') return ok({ iesire: 'JavaScript nu poate rula aici', cod: 1 });
    let w; try { w = new Worker('data:text/javascript;charset=utf-8,' + encodeURIComponent(COD_WORKER)); } catch (e) { return ok({ iesire: 'Nu pot porni JavaScript: ' + e.message, cod: 1 }); }
    const iesire = [];
    const gata = (c) => { clearTimeout(t); w.terminate(); ok({ iesire: iesire.join('\n'), cod: c }); };
    const t = setTimeout(() => { iesire.push(`[oprit după ${ms / 1000} s]`); gata(124); }, ms);
    w.onmessage = (e) => { if (e.data.tip === 'log') iesire.push(e.data.text); else if (e.data.tip === 'gata') gata(e.data.cod); };
    w.onerror = (e) => { e.preventDefault(); iesire.push('Eroare: ' + (e.message || 'necunoscută') + (e.lineno ? ` (rândul ${e.lineno})` : '')); gata(1); };
    w.postMessage(cod);
  });
}

const AJUTOR = `Comenzi: ls [-l] · cd · pwd · cat · head/tail [-n N] · wc [-l] · grep [-n -i -r -l -v] · find [cale] [-name model] · tree · mkdir [-p] · touch · rm [-r] · mv · cp · echo · sort · uniq · diff · js <fișier> / js -e "cod" (alias: node) · date · clear · help
Se pot lega: a | b, a && b, a ; b, echo text > fișier, >> adaugă la sfârșit.`;

export class Terminal {
  constructor(fs) { this.fs = fs; }
  async ruleaza(linie) {
    let tok; try { tok = imparte(linie); } catch (e) { return { iesire: e.message, cod: 2 }; }
    // grupuri despărțite de ; && ||
    const grupuri = []; let cur = []; let leg = ';';
    for (const t of tok) { if (typeof t === 'object' && [';', '&&', '||'].includes(t.op)) { grupuri.push({ leg, tok: cur }); leg = t.op; cur = []; } else cur.push(t); }
    grupuri.push({ leg, tok: cur });
    let iesire = '', cod = 0;
    for (const g of grupuri) {
      if (!g.tok.length) continue;
      if (g.leg === '&&' && cod !== 0) continue;
      if (g.leg === '||' && cod === 0) continue;
      const r = await this._conducta(g.tok);
      cod = r.cod; if (r.iesire) iesire += (iesire && !iesire.endsWith('\n') ? '\n' : '') + r.iesire;
    }
    return { iesire: iesire.replace(/\n$/, ''), cod };
  }
  async _conducta(tok) {
    let redir = null;
    const ri = tok.findIndex(t => typeof t === 'object' && (t.op === '>' || t.op === '>>'));
    if (ri >= 0) { redir = { op: tok[ri].op, cale: tok[ri + 1] }; tok = tok.slice(0, ri).concat(tok.slice(ri + 2)); if (typeof redir.cale !== 'string') return { iesire: 'Lipsește fișierul după >', cod: 2 }; }
    const bucati = []; let cur = [];
    for (const t of tok) { if (typeof t === 'object' && t.op === '|') { bucati.push(cur); cur = []; } else if (typeof t === 'string') cur.push(t); }
    bucati.push(cur);
    let intrare = null, r = { iesire: '', cod: 0 };
    for (const b of bucati) { if (!b.length) continue; r = await this._una(b, intrare); intrare = r.iesire; if (r.cod && r.cod !== 1) break; }
    if (redir) {
      try { const c = normal(redir.cale, this.fs.cwd); const vechi = redir.op === '>>' && this.fs.fis.has(c) ? this.fs.fis.get(c) : ''; this.fs.scrie(c, vechi + (r.iesire ? r.iesire.replace(/\n?$/, '\n') : '')); return { iesire: '', cod: r.cod }; }
      catch (e) { return { iesire: e.message, cod: 1 }; }
    }
    return r;
  }
  _fis(args) { return args.filter(a => !a.startsWith('-') || a === '-'); }
  async _una([cmd, ...a], intrare) {
    const fs = this.fs; const C = (p) => normal(p, fs.cwd);
    const textDin = (lista) => lista.length ? lista.map(p => fs.citeste(p)).join('') : (intrare ?? '');
    const nr = (def) => { const i = a.indexOf('-n'); if (i >= 0) { const v = parseInt(a[i + 1]); a.splice(i, 2); return v; } const m = a.find(x => /^-\d+$/.test(x)); if (m) { a.splice(a.indexOf(m), 1); return -parseInt(m); } return def; };
    try {
      switch (cmd) {
        case 'help': case 'ajutor': return { iesire: AJUTOR, cod: 0 };
        case 'pwd': return { iesire: fs.cwd, cod: 0 };
        case 'cd': { const d = C(a[0] || '/'); if (!fs.esteDosar(d)) return { iesire: `cd: nu există dosarul ${d}`, cod: 1 }; fs.cwd = d; return { iesire: '', cod: 0 }; }
        case 'ls': case 'dir': {
          const lung = a.some(x => /^-\w*l/.test(x)); const tinte = this._fis(a); const rez = [];
          for (const t of (tinte.length ? tinte : ['.'])) { const l = fs.listeaza(t); if (tinte.length > 1) rez.push(t + ':'); rez.push(...l.map(e => lung ? `${e.dosar ? 'd' : '-'} ${String(e.dosar ? '' : e.marime).padStart(8)}  ${e.nume}${e.dosar ? '/' : ''}` : e.nume + (e.dosar ? '/' : ''))); }
          return { iesire: rez.join('\n'), cod: 0 };
        }
        case 'cat': return { iesire: textDin(this._fis(a)), cod: 0 };
        case 'head': case 'tail': { const n = nr(10); const t = textDin(this._fis(a)).split('\n'); if (t[t.length - 1] === '') t.pop(); return { iesire: (cmd === 'head' ? t.slice(0, n) : t.slice(-n)).join('\n'), cod: 0 }; }
        case 'wc': { const t = textDin(this._fis(a)); const l = (t.match(/\n/g) || []).length; if (a.includes('-l')) return { iesire: String(l), cod: 0 }; return { iesire: `${l} ${t.split(/\s+/).filter(Boolean).length} ${t.length}`, cod: 0 }; }
        case 'grep': {
          const opt = a.filter(x => /^-[a-zA-Z]+$/.test(x)).join(''); const rest = a.filter(x => !/^-[a-zA-Z]+$/.test(x));
          const model = rest.shift(); if (model == null) return { iesire: 'grep: lipsește modelul', cod: 2 };
          const re = new RegExp(model, opt.includes('i') ? 'i' : ''); const inv = opt.includes('v');
          let surse = [];
          if (!rest.length && intrare != null) surse = [['', intrare]];
          else for (const p of (rest.length ? rest : ['.'])) { if (fs.esteDosar(p)) { if (!opt.includes('r') && !opt.includes('R') && rest.length) return { iesire: `grep: ${p} este dosar (folosește -r)`, cod: 2 }; for (const f of fs.gaseste('**/*', p)) surse.push([f, fs.fis.get(f)]); } else surse.push([C(p), fs.citeste(p)]); }
          const multe = surse.length > 1 || opt.includes('r'); const rez = [];
          for (const [f, t] of surse) { const linii = t.split('\n'); let gasit = false; linii.forEach((l, i) => { if (re.test(l) !== inv) { gasit = true; if (!opt.includes('l')) rez.push((multe && f ? f + ':' : '') + (opt.includes('n') ? (i + 1) + ':' : '') + l); } }); if (gasit && opt.includes('l')) rez.push(f); }
          return { iesire: rez.slice(0, 2000).join('\n'), cod: rez.length ? 0 : 1 };
        }
        case 'find': {
          let unde = '.', model = '*'; const i = a.indexOf('-name'); if (i >= 0) { model = a[i + 1]; a.splice(i, 2); } const ti = a.indexOf('-type'); let tip = null; if (ti >= 0) { tip = a[ti + 1]; a.splice(ti, 2); } if (a[0]) unde = a[0];
          const re = globRegex(model); const baza = C(unde); const rez = [];
          if (tip !== 'd') rez.push(...fs.gaseste('**/*', unde).filter(f => re.test(f.split('/').pop())));
          if (tip !== 'f') rez.push(...[...fs.dosare].filter(d => d.startsWith(baza === '/' ? '/' : baza + '/') && re.test(d.split('/').pop())));
          return { iesire: rez.sort().join('\n'), cod: 0 };
        }
        case 'tree': { const rez = [C(a[0] || '.')]; const umbla = (d, pref) => { const l = fs.listeaza(d); l.forEach((e, i) => { const ult = i === l.length - 1; rez.push(pref + (ult ? '└── ' : '├── ') + e.nume + (e.dosar ? '/' : '')); if (e.dosar) umbla(normal(e.nume, d), pref + (ult ? '    ' : '│   ')); }); }; umbla(C(a[0] || '.'), ''); return { iesire: rez.join('\n'), cod: 0 }; }
        case 'mkdir': this._fis(a).forEach(p => fs.mkdir(p)); return { iesire: '', cod: 0 };
        case 'touch': this._fis(a).forEach(p => { if (!fs.fis.has(C(p))) fs.scrie(p, ''); }); return { iesire: '', cod: 0 };
        case 'rm': { const r = a.some(x => /^-\w*r/i.test(x)); const f = a.some(x => /^-\w*f/.test(x)); for (const p of this._fis(a)) { try { fs.sterge(p, r); } catch (e) { if (!f) return { iesire: 'rm: ' + e.message, cod: 1 }; } } return { iesire: '', cod: 0 }; }
        case 'mv': { const p = this._fis(a); if (p.length < 2) return { iesire: 'mv: trebuie sursă și destinație', cod: 2 }; fs.muta(p[0], p[1]); return { iesire: '', cod: 0 }; }
        case 'cp': { const p = this._fis(a); if (p.length < 2) return { iesire: 'cp: trebuie sursă și destinație', cod: 2 }; const s = C(p[0]); let d = C(p[1]);
          if (fs.fis.has(s)) { if (fs.esteDosar(d)) d = normal(s.split('/').pop(), d); fs.scrie(d, fs.fis.get(s)); return { iesire: '', cod: 0 }; }
          if (!a.some(x => /^-\w*r/i.test(x))) return { iesire: `cp: ${s} e dosar (folosește -r)`, cod: 1 };
          for (const f of fs.gaseste('**/*', s)) fs.scrie(d + f.slice(s.length), fs.fis.get(f)); return { iesire: '', cod: 0 }; }
        case 'echo': return { iesire: (a[0] === '-n' ? a.slice(1) : a).join(' '), cod: 0 };
        case 'sort': { const t = textDin(this._fis(a)).split('\n').filter((x, i, v) => x || i < v.length - 1); t.sort((x, y) => a.includes('-n') ? parseFloat(x) - parseFloat(y) : x.localeCompare(y)); if (a.includes('-r')) t.reverse(); return { iesire: t.join('\n'), cod: 0 }; }
        case 'uniq': { const t = textDin(this._fis(a)).split('\n'); return { iesire: t.filter((x, i) => x !== t[i - 1]).join('\n'), cod: 0 }; }
        case 'diff': { const p = this._fis(a); if (p.length < 2) return { iesire: 'diff: trebuie două fișiere', cod: 2 }; const d = diferente(fs.citeste(p[0]), fs.citeste(p[1])); return { iesire: d.filter(x => x.tip !== ' ').map(x => x.tip + ' ' + x.text).join('\n'), cod: d.some(x => x.tip !== ' ') ? 1 : 0 }; }
        case 'date': return { iesire: new Date().toLocaleString('ro-RO'), cod: 0 };
        case 'clear': return { iesire: '', cod: 0, curata: true };
        case 'js': case 'node': {
          let cod; if (a[0] === '-e') cod = a.slice(1).join(' '); else if (a[0]) cod = fs.citeste(a[0]); else return { iesire: 'js: dă un fișier sau -e "cod"', cod: 2 };
          cod = cod.replace(/^#!.*\n/, '');
          return await ruleazaJS(cod);
        }
        case 'python': case 'python3': case 'pip': case 'npm': case 'git': case 'sudo': case 'curl': case 'wget':
          return { iesire: `${cmd}: nu există în terminalul din browser. Aici merg comenzile din „help” și JavaScript (js). Pentru GitHub folosește /depozit și /trimite.`, cod: 127 };
        default: return { iesire: `${cmd}: comandă necunoscută (scrie help)`, cod: 127 };
      }
    } catch (e) { return { iesire: `${cmd}: ${e.message}`, cod: 1 }; }
  }
}

// diferențe rând cu rând (LCS), pentru aprobări și diff
export function diferente(a, b) {
  const x = a.split('\n'), y = b.split('\n');
  if (x.length * y.length > 4e6) return [...x.map(t => ({ tip: '-', text: t })), ...y.map(t => ({ tip: '+', text: t }))];
  const n = x.length, m = y.length; const L = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const r = []; let i = 0, j = 0;
  while (i < n && j < m) { if (x[i] === y[j]) { r.push({ tip: ' ', text: x[i] }); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) r.push({ tip: '-', text: x[i++] }); else r.push({ tip: '+', text: y[j++] }); }
  while (i < n) r.push({ tip: '-', text: x[i++] }); while (j < m) r.push({ tip: '+', text: y[j++] });
  return r;
}
