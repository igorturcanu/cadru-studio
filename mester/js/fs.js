// Spațiul de lucru: fișiere ținute în memorie și salvate în IndexedDB (rămân în browser).
const DB = 'mester', STORE = 'spatii';

export function normal(cale, cwd = '/') {
  if (!cale) cale = '.';
  cale = String(cale).trim().replace(/\\/g, '/');
  const baza = cale.startsWith('/') ? [] : cwd.split('/').filter(Boolean);
  for (const p of cale.split('/')) {
    if (!p || p === '.') continue;
    if (p === '..') baza.pop(); else baza.push(p);
  }
  return '/' + baza.join('/');
}

function deschideDB() {
  return new Promise((ok, rau) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => rau(r.error);
  });
}
export async function dbPune(cheie, val) {
  const db = await deschideDB();
  return new Promise((ok, rau) => {
    const t = db.transaction(STORE, 'readwrite');
    t.objectStore(STORE).put(val, cheie);
    t.oncomplete = () => ok(); t.onerror = () => rau(t.error);
  });
}
export async function dbIa(cheie) {
  const db = await deschideDB();
  return new Promise((ok, rau) => {
    const r = db.transaction(STORE).objectStore(STORE).get(cheie);
    r.onsuccess = () => ok(r.result); r.onerror = () => rau(r.error);
  });
}

// glob simplu: ** = orice dosare, * = orice fără „/”, ? = un caracter, {a,b} = variante
export function globRegex(model) {
  let s = '', i = 0;
  const m = String(model);
  while (i < m.length) {
    const c = m[i];
    if (c === '*' && m[i + 1] === '*') { s += m[i + 2] === '/' ? '(?:.*/)?' : '.*'; i += m[i + 2] === '/' ? 3 : 2; continue; }
    if (c === '*') s += '[^/]*';
    else if (c === '?') s += '[^/]';
    else if (c === '{') { const j = m.indexOf('}', i); if (j > i) { s += '(?:' + m.slice(i + 1, j).split(',').map(x => x.replace(/[.+^$()|[\]\\]/g, '\\$&')).join('|') + ')'; i = j + 1; continue; } s += '\\{'; }
    else s += c.replace(/[.+^$()|[\]\\]/g, '\\$&');
    i++;
  }
  return new RegExp('^' + s + '$');
}

export class Spatiu {
  constructor(nume = 'implicit') { this.nume = nume; this.fis = new Map(); this.dosare = new Set(['/']); this.cwd = '/'; this.laSchimbare = () => {}; }
  async incarca() {
    const d = await dbIa('fs:' + this.nume);
    if (d) { this.fis = new Map(Object.entries(d.fis || {})); this.dosare = new Set(d.dosare || ['/']); }
    return this;
  }
  async salveaza() {
    await dbPune('fs:' + this.nume, { fis: Object.fromEntries(this.fis), dosare: [...this.dosare] });
  }
  _atins() { this.laSchimbare(); clearTimeout(this._t); this._t = setTimeout(() => this.salveaza().catch(e => console.error('Nu pot salva fișierele:', e)), 300); }
  exista(c) { c = normal(c, this.cwd); return this.fis.has(c) || this.esteDosar(c); }
  esteDosar(c) {
    c = normal(c, this.cwd); if (this.dosare.has(c)) return true;
    const p = c === '/' ? '/' : c + '/';
    for (const k of this.fis.keys()) if (k.startsWith(p)) return true;
    return false;
  }
  citeste(c) {
    c = normal(c, this.cwd);
    if (!this.fis.has(c)) throw new Error(this.esteDosar(c) ? `${c} este un dosar, nu un fișier` : `Nu există fișierul ${c}`);
    return this.fis.get(c);
  }
  scrie(c, text) {
    c = normal(c, this.cwd);
    if (this.dosare.has(c)) throw new Error(`${c} este un dosar`);
    this.fis.set(c, String(text));
    let d = c.slice(0, c.lastIndexOf('/')) || '/';
    while (d !== '/') { this.dosare.add(d); d = d.slice(0, d.lastIndexOf('/')) || '/'; }
    this._atins();
  }
  mkdir(c) { c = normal(c, this.cwd); let d = c; while (d && d !== '/') { this.dosare.add(d); d = d.slice(0, d.lastIndexOf('/')) || '/'; } this._atins(); }
  sterge(c, recursiv = false) {
    c = normal(c, this.cwd);
    if (c === '/') throw new Error('Nu șterg rădăcina spațiului de lucru');
    if (this.fis.delete(c)) { this._atins(); return 1; }
    if (!this.esteDosar(c)) throw new Error(`Nu există ${c}`);
    const p = c + '/'; const copii = [...this.fis.keys()].filter(k => k.startsWith(p));
    if ((copii.length || [...this.dosare].some(d => d.startsWith(p))) && !recursiv) throw new Error(`${c} nu e gol (folosește rm -r)`);
    copii.forEach(k => this.fis.delete(k));
    for (const d of [...this.dosare]) if (d === c || d.startsWith(p)) this.dosare.delete(d);
    this._atins(); return copii.length;
  }
  muta(din, la) {
    din = normal(din, this.cwd); la = normal(la, this.cwd);
    if (this.esteDosar(la) && this.fis.has(din)) la = normal(din.split('/').pop(), la);
    if (this.fis.has(din)) { this.scrie(la, this.fis.get(din)); this.fis.delete(din); this._atins(); return; }
    if (!this.esteDosar(din)) throw new Error(`Nu există ${din}`);
    for (const [k, v] of [...this.fis]) if (k.startsWith(din + '/')) { this.fis.delete(k); this.scrie(la + k.slice(din.length), v); }
    for (const d of [...this.dosare]) if (d === din || d.startsWith(din + '/')) { this.dosare.delete(d); this.dosare.add(la + d.slice(din.length)); }
    this._atins();
  }
  listeaza(c = '.') {
    c = normal(c, this.cwd);
    if (this.fis.has(c)) return [{ nume: c.split('/').pop(), dosar: false, marime: this.fis.get(c).length }];
    if (!this.esteDosar(c)) throw new Error(`Nu există dosarul ${c}`);
    const p = c === '/' ? '/' : c + '/'; const rez = new Map();
    for (const [k, v] of this.fis) if (k.startsWith(p)) { const rest = k.slice(p.length); const n = rest.split('/')[0]; if (rest.includes('/')) rez.set(n, { nume: n, dosar: true }); else rez.set(n, { nume: n, dosar: false, marime: v.length }); }
    for (const d of this.dosare) if (d.startsWith(p) && d !== c) { const n = d.slice(p.length).split('/')[0]; if (!rez.has(n)) rez.set(n, { nume: n, dosar: true }); }
    return [...rez.values()].sort((a, b) => (b.dosar - a.dosar) || a.nume.localeCompare(b.nume));
  }
  // toate fișierele care se potrivesc cu modelul glob (relativ la dosarul „unde”)
  gaseste(model = '**/*', unde = '.') {
    const baza = normal(unde, this.cwd); const p = baza === '/' ? '/' : baza + '/';
    const re = globRegex(model.replace(/^\.\//, '')); const fara = !model.includes('/');
    return [...this.fis.keys()].filter(k => k.startsWith(p)).filter(k => { const rel = k.slice(p.length); return re.test(rel) || (fara && re.test(rel.split('/').pop())); }).sort();
  }
  instantaneu() { return { fis: Object.fromEntries(this.fis), dosare: [...this.dosare] }; }
  restaureaza(s) { this.fis = new Map(Object.entries(s.fis)); this.dosare = new Set(s.dosare); this._atins(); }
}
