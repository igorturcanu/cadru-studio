// Planora 3D: comenzi pe voce (sau scrise). Fraza spusă devine o listă de acțiuni simple, pe care editorul le aplică.
// Fără cheie AI se folosește interpretorul de aici (cuvinte cheie în română); cu cheie Gemini, fraza merge la AI,
// care întoarce aceleași acțiuni (vezi SCHEMA). Acțiunile:
//  {a:'gard', tip, unde:['fata'|'vecini'|'spate'|'tot']}      {a:'poarta', tip, fel:'auto'|'pietonala'}
//  {a:'bucatarie', culoare, blat?, paleta?}                    {a:'usi', stil?, culoare?, unde:'intrare'|'interior'|'toate'|<cameră>}
//  {a:'manere', model, unde:'usi'|'bucatarie'}                 {a:'ferestre', stil?, culoare?}
//  {a:'pardoseala', tip, camera?}                              {a:'pereti', culoare, camera?|fatada:true}
//  {a:'acoperis', tip?, culoare?, invelitoare?}                {a:'lumina', ora?, lampi?:'on'|'off'|'auto'}
//  {a:'adauga', tip, camera?}   {a:'sterge', tip, camera?}     {a:'separa_bucataria'}  {a:'instalatii', on}  {a:'anuleaza'}
//  {a:'structura', tip}  {a:'izolatie', tip?, cm?}  {a:'planseu', tip}  {a:'perete_u'} (spune U și grosimea peretelui exterior)

export const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const stem = (w) => w.slice(0, Math.max(4, Math.min(6, w.length - 1)));
const STOP = new Set(['din', 'cu', 'de', 'la', 'si', 'pe', 'in', 'un', 'una', 'cel', 'mai', 'sa', 'fie', 'pune', 'schimba', 'fa', 'vreau', 'te', 'rog', 'the', 'and']);
const words = (s) => norm(s).split(' ').filter((w) => w.length >= 3 && !STOP.has(w));

// cât de bine se potrivește numele unei opțiuni cu ce a spus omul (cuvinte comune, după rădăcină)
export function bestMatch(text, options) {
  const tw = new Set(words(text).map(stem));
  let best = null;
  for (const [key, name] of options) {
    const ws = words(name + ' ' + key.replace(/_/g, ' ')); if (!ws.length) continue;
    let sc = 0; for (const w of ws) if (tw.has(stem(w))) sc += w.length >= 5 ? 1.2 : 1;
    sc /= Math.sqrt(ws.length);
    if (sc > 0 && (!best || sc > best.sc)) best = { key, name, sc };
  }
  return best;
}

// culorile spuse cu vorbe
export const COLOR_WORDS = [
  [['alb', 'alba', 'albe', 'albi', 'white'], '#f4f3ef', 'alb'], [['negru', 'neagra', 'negre', 'negri', 'black'], '#1f2124', 'negru'],
  [['antracit', 'grafit'], '#3a3d42', 'antracit'], [['gri', 'cenusiu', 'grey', 'gray'], '#a4a8ad', 'gri'],
  [['bej', 'crem', 'beige'], '#d9cdb8', 'bej'], [['salvie', 'verde', 'verzi', 'green'], '#8a9a86', 'salvie'],
  [['albastru', 'albastra', 'albastre', 'blue', 'petrol'], '#2f5560', 'petrol'], [['bleumarin', 'navy'], '#2f3e55', null],
  [['rosu', 'rosie', 'rosii', 'bordo', 'visiniu', 'red'], '#6d2e34', 'bordo'], [['maro', 'cafeniu', 'ciocolatiu', 'brown', 'nuc'], '#6e4a32', null],
  [['lemn', 'stejar', 'wood', 'oak'], '#b98a5a', 'lemn'], [['teracota', 'caramiziu', 'portocaliu'], '#c96b4b', null],
  [['galben', 'galbena', 'mustar', 'yellow'], '#d9b44a', null], [['roz', 'pink'], '#e3b5b5', null],
];
export function colorOf(text) {
  const ws = norm(text).split(' ');
  for (const [list, hex, frame] of COLOR_WORDS) if (ws.some((w) => list.includes(w))) return { hex, frame, word: list[0] };
  return null;
}
const has = (t, ...keys) => keys.some((k) => t.includes(k));

// ctx: { rooms:[nume], fences, gates, doorStyles, windowStyles, handles, kitHandles, floors, roofs, palettes, catalog:[[type,name]] }
export function parseCommand(text, ctx) {
  const all = norm(text);
  // mai multe comenzi într-o frază: „schimbă gardul și pune acoperiș în patru ape”
  const parts = all.split(/ (?:si apoi|apoi|si|iar) (?=(?:schimba|pune|fa|adauga|sterge|scoate|aprinde|stinge|vopseste|zugraveste|culoarea|gardul|poarta|usa|usile|acoperisul|pardoseala|peretii|ferestrele|geamurile|bucataria|manerele|clantele|lumina)\b)/);
  const acts = [];
  for (const p of parts) { const a = parseOne(p, ctx); if (a) acts.push(a); }
  return acts;
}
function roomIn(t, ctx) {
  let best = null;
  for (const r of ctx.rooms || []) { const n = norm(r); const w0 = n.split(' ')[0]; if (w0.length >= 3 && t.includes(stem(w0))) { if (!best || n.length > best.length) best = r; } }
  return best;
}
function parseOne(t, ctx) {
  const col = colorOf(t);
  if (/\b(anuleaza|inapoi|undo|da inapoi)\b/.test(t)) return { a: 'anuleaza' };
  if (has(t, 'separa bucatar', 'desparte bucatar', 'perete intre bucatar')) return { a: 'separa_bucataria' };
  // pereții: structură, izolație, planșeu și „cât de cald e peretele”
  if (has(t, 'casa modular', 'casa din panour', 'panouri din fabric')) return { a: 'structura', tip: 'modular' };
  if (has(t, 'coeficient', 'cat de cald', 'cat de bine izolat', 'cat de gros', 'cat e de gros', 'grosimea perete') || /\bu (perete|peretelui)\b|\bvaloarea u\b/.test(t)) return { a: 'perete_u' };
  if (has(t, 'izola', 'polistiren', 'vata minerala', 'vata bazaltica', 'fibra de lemn')) {
    const tip = has(t, 'fara izola', 'scoate izola') ? 'fara' : has(t, 'grafit') ? 'eps_grafit' : has(t, 'fibra') ? 'fibra_lemn' : has(t, 'usoar', 'sticla') ? 'vata_usoara' : has(t, 'vata') ? 'vata' : has(t, 'polistiren', 'eps') ? 'eps' : null;
    const m = t.match(/\b(\d{1,2}) ?(cm|centimetri)?\b/), cm = m ? +m[1] : null;
    return { a: 'izolatie', tip, cm: cm && cm >= 5 && cm <= 25 ? cm : null };
  }
  if (has(t, 'planseu')) return { a: 'planseu', tip: has(t, 'modular', 'caset') ? 'modular' : has(t, 'lemn', 'grinzi') ? 'lemn' : 'beton' };
  if (/\b(peretii|pereti|peretele|zidurile|zidul|structura|casa) (din|de) (caramida|bca|beton|lemn|sip|ceramic|blocuri ceramice|boltari)/.test(t)) {
    const tip = has(t, 'ceramic', 'boltar') ? 'ceramic' : has(t, 'bca') ? 'bca' : has(t, 'beton') ? 'beton' : has(t, 'sip') ? 'sip' : has(t, 'lemn') ? 'lemn' : 'caramida';
    return { a: 'structura', tip };
  }
  if (has(t, 'instalati')) return { a: 'instalatii', on: !has(t, 'ascunde', 'opreste', 'scoate', 'inchide') };
  if (has(t, 'tapet', 'tapete')) {
    const m = bestMatch(t.replace(/tapet\w*/g, ''), ctx.wallpapers || []);
    return { a: 'tapet', tip: m ? m.key : 'tapet_in', culoare: col && col.hex, camera: roomIn(t, ctx) };
  }
  if (has(t, 'jaluz', 'rulou', 'rolet', 'plise', 'perde', 'draper', 'storuri') || /\b(rola|role) (duo|opaca|alba|gri)/.test(t) || has(t, 'rola duo')) {
    const tip = has(t, 'duo', 'zebra') ? 'duo' : has(t, 'plise') ? 'plisse' : has(t, 'opac', 'intuneric', 'blackout') ? 'verduisterend' : has(t, 'lemn') ? 'lemn' : has(t, 'jaluz') ? 'jaluzele' : has(t, 'draper') ? 'draperie' : has(t, 'perde', 'voal') ? 'voal' : 'roleta';
    return { a: 'jaluzele', tip: has(t, 'scoate', 'fara') ? 'none' : tip, culoare: col && col.hex };
  }
  if (has(t, 'termopan', 'geam triplu', 'triplu', 'hr', 'geam mat', 'geam fumuriu', 'geamuri duble', 'geam dublu')) {
    const tip = has(t, 'tripl', 'hr+++') ? 'triplu' : has(t, 'mat') ? 'mat' : has(t, 'fumuriu') ? 'fumuriu' : has(t, 'hr') ? 'hrpp' : 'dublu';
    return { a: 'geam', tip };
  }
  if (has(t, 'gard')) {
    const unde = [];
    if (has(t, 'fata', 'strada', 'drum', 'intrare')) unde.push('fata');
    if (has(t, 'vecin', 'lateral', 'stanga', 'dreapta', 'margin', 'parti')) unde.push('vecini');
    if (has(t, 'spate', 'curte', 'gradina din spate')) unde.push('spate');
    const m = bestMatch(t.replace(/\bgard(ul)?\b/g, ''), ctx.fences || []);
    let tip = m ? m.key : null;
    if (!tip) { if (has(t, 'viu', 'tuia', 'tuie', 'arbust')) tip = 'gard_viu'; else if (has(t, 'metal', 'fier')) tip = 'gard_metalic'; else if (has(t, 'zid', 'caramid', 'beton')) tip = 'gard_zidarie'; else if (has(t, 'plas')) tip = 'gard_plasa'; else if (has(t, 'lemn', 'scandur')) tip = 'gard'; }
    return { a: 'gard', tip, unde: unde.length ? unde : ['tot'], culoare: col && col.hex };
  }
  if (has(t, 'poart', 'portit')) {
    const fel = has(t, 'auto', 'masin', 'garaj', 'culisant', 'mare') ? 'auto' : has(t, 'pietonal', 'mica', 'portit', 'oameni') ? 'pietonala' : null;
    const list = (ctx.gates || []).filter(([k]) => !fel || (fel === 'auto') === /auto|batanta/.test(k));
    const m = bestMatch(t.replace(/\bpoart\w*/g, ''), list);
    return { a: 'poarta', tip: m ? m.key : null, fel };
  }
  if (has(t, 'maner', 'clant', 'buton')) {
    const unde = has(t, 'bucatar', 'dulap', 'sertar') ? 'bucatarie' : 'usi';
    const m = bestMatch(t, unde === 'bucatarie' ? ctx.kitHandles : ctx.handles);
    return { a: 'manere', model: m ? m.key : null, unde, culoare: col && col.word };
  }
  if (has(t, 'acoperis', 'tigla', 'tabla', 'invelitoare')) {
    const m = bestMatch(t.replace(/acoperis\w*/g, ''), ctx.roofs || []);
    return { a: 'acoperis', tip: m && m.sc >= 0.5 ? m.key : (has(t, 'fara acoperis', 'scoate acoperis') ? 'fara' : null), culoare: col && col.hex, invelitoare: has(t, 'tabla') ? 'tabla' : has(t, 'tigla') ? 'tigla' : null };
  }
  if (has(t, 'pardosea', 'podea', 'parchet', 'gresie', 'linoleum', 'linolium', 'laminat', 'marmur', 'beton', 'covor pvc')) {
    let m = bestMatch(t, ctx.floors || []);
    if (has(t, 'linole', 'linoli', 'pvc')) m = { key: 'linoleum' };
    return { a: 'pardoseala', tip: m ? m.key : null, camera: roomIn(t, ctx) };
  }
  if (has(t, 'ferest', 'geam')) {
    const m = bestMatch(t.replace(/\b(ferest|geam)\w*/g, ''), ctx.windowStyles || []);
    return { a: 'ferestre', stil: m && m.sc >= 0.8 ? m.key : null, culoare: col && col.frame };
  }
  if (/\b(usa|usi|usile|usii|usa de)\b/.test(t)) {
    const unde = has(t, 'intrare', 'principal', 'din fata', 'de afara') ? 'intrare' : has(t, 'toate') ? 'toate' : roomIn(t, ctx) || 'interior';
    const m = bestMatch(t.replace(/\bus[aie]\w*/g, ''), ctx.doorStyles || []);
    let stil = m && m.sc >= 0.8 ? m.key : null;
    if (!stil && has(t, 'role', 'glisant', 'culisant')) stil = has(t, 'sticl', 'geam') ? 'role_otel_sticla' : 'role_moderna';
    return { a: 'usi', stil, culoare: col && col.frame, unde };
  }
  if (has(t, 'bucatar') && (col || has(t, 'culoare', 'culoarea', 'schimba', 'blat'))) {
    const m = bestMatch(t, (ctx.palettes || []).map((p, i) => [String(i), p[2]]));
    return { a: 'bucatarie', culoare: col && col.hex, paleta: m && m.sc >= 1 ? +m.key : null };
  }
  if (has(t, 'perete', 'peret', 'fatad', 'zugrav', 'vopse')) {
    if (!col) return null;
    return { a: 'pereti', culoare: col.hex, fatada: has(t, 'fatad', 'afara', 'exterior') || null, camera: roomIn(t, ctx) };
  }
  if (has(t, 'lumin', 'lamp', 'sear', 'noapte', 'dimineat', 'ziua', 'amiaz', 'apus', 'ora ')) {
    const h = t.match(/ora (\d{1,2})/); let ora = h ? +h[1] : null;
    if (ora == null) { if (has(t, 'noapte')) ora = 22; else if (has(t, 'sear', 'apus')) ora = 19.5; else if (has(t, 'dimineat')) ora = 8; else if (has(t, 'amiaz', 'ziua')) ora = 13; }
    const lampi = has(t, 'aprin') ? 'on' : has(t, 'sting', 'stins') ? 'off' : null;
    return { a: 'lumina', ora, lampi };
  }
  if (has(t, 'sterge', 'scoate', 'elimina')) { const m = bestMatch(t, ctx.catalog || []); return m ? { a: 'sterge', tip: m.key, camera: roomIn(t, ctx) } : null; }
  if (has(t, 'adauga', 'pune', 'vreau')) { const m = bestMatch(t, ctx.catalog || []); return m && m.sc >= 0.8 ? { a: 'adauga', tip: m.key, camera: roomIn(t, ctx) } : null; }
  return null;
}

// instrucțiunile pentru AI (Gemini): aceleași acțiuni, cu listele de valori permise
export function aiPrompt(text, ctx) {
  const L = (list) => list.map(([k, n]) => `${k}=${n}`).join('; ');
  return `Ești asistentul aplicației Planora 3D (editor de case). Omul a spus: "${text}".
Transformă cererea într-o listă JSON de acțiuni, doar cu valorile permise de mai jos. Dacă ceva nu se poate, nu inventa: sari peste.
Acțiuni: {"a":"gard","tip":<gard>,"unde":["fata"|"vecini"|"spate"|"tot"]}; {"a":"poarta","tip":<poarta>,"fel":"auto"|"pietonala"};
{"a":"bucatarie","paleta":<index paletă>} sau {"a":"bucatarie","culoare":"#hex"}; {"a":"usi","stil":<stil ușă>,"culoare":<culoare tâmplărie>,"unde":"intrare"|"interior"|"toate"|<nume cameră>};
{"a":"manere","model":<mâner>,"unde":"usi"} sau {"a":"manere","model":<mâner bucătărie>,"unde":"bucatarie"}; {"a":"ferestre","stil":<stil fereastră>,"culoare":<culoare tâmplărie>};
{"a":"pardoseala","tip":<pardoseală>,"camera":<nume cameră sau null>}; {"a":"pereti","culoare":"#hex","camera":<nume>|null,"fatada":true|null};
{"a":"acoperis","tip":<acoperiș>,"culoare":"#hex","invelitoare":"tigla"|"tabla"}; {"a":"lumina","ora":0-24,"lampi":"on"|"off"|"auto"};
{"a":"adauga","tip":<obiect>,"camera":<nume>}; {"a":"sterge","tip":<obiect>,"camera":<nume>}; {"a":"tapet","tip":<tapet>,"culoare":"#hex","camera":<nume>|null}; {"a":"jaluzele","tip":"duo"|"plisse"|"roleta"|"verduisterend"|"jaluzele"|"lemn"|"draperie"|"voal"|"none"}; {"a":"geam","tip":"dublu"|"hrpp"|"triplu"|"mat"|"fumuriu"}; {"a":"separa_bucataria"}; {"a":"instalatii","on":true|false}; {"a":"structura","tip":"caramida"|"ceramic"|"bca"|"beton"|"lemn"|"sip"|"modular"}; {"a":"izolatie","tip":"fara"|"eps"|"eps_grafit"|"vata"|"vata_usoara"|"fibra_lemn"|null,"cm":5-25|null}; {"a":"planseu","tip":"beton"|"lemn"|"modular"}; {"a":"perete_u"} (când întreabă cât de cald/gros e peretele); {"a":"anuleaza"}.
Camere: ${(ctx.rooms || []).join('; ')}
Garduri: ${L(ctx.fences)}
Porți: ${L(ctx.gates)}
Stiluri uși: ${L(ctx.doorStyles)}
Stiluri ferestre: ${L(ctx.windowStyles)}
Culori tâmplărie: ${L(ctx.frameColors)}
Mânere uși: ${L(ctx.handles)}
Mânere bucătărie: ${L(ctx.kitHandles)}
Pardoseli: ${L(ctx.floors)}
Tapete: ${L(ctx.wallpapers || [])}
Acoperișuri: ${L(ctx.roofs)}
Palete bucătărie: ${(ctx.palettes || []).map((p, i) => `${i}=${p[2]}`).join('; ')}
Obiecte: ${L((ctx.catalog || []).slice(0, 400))}
Răspunde DOAR cu lista JSON, de exemplu [{"a":"gard","tip":"gard_lamele","unde":["vecini"]}].`;
}
