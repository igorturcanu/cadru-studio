// Aranjamente gata făcute pentru bucătării și băi, cu dimensiuni reale.
// Fiecare aranjament primește interiorul camerei (x1,y1,x2,y2 în metri) și întoarce lista de obiecte de pus.
// Convenție: obiectele privesc spre +z; rot 0 = spre sud (în plan, +y), 90 = spre vest, 180 = spre nord, 270 = spre est.
const r2 = (n) => Math.round(n * 100) / 100;
const KD = 0.6;                     // adâncimea blatului de bucătărie

export const KITCHEN_TYPES = ['bucatarie', 'insula', 'suspendat', 'coloana', 'hota', 'frigider', 'scaun_bar', 'masina_spalat', 'frigider_americana', 'frigider_incastrat', 'frigider_mic', 'frigider_retro', 'hota_insula', 'hota_cilindru', 'hota_tavan', 'hota_incastrata'];
export const BATH_TYPES = ['cada', 'dus', 'wc', 'lavoar', 'wc_suspendat', 'wc_clasic', 'wc_colt', 'wc_compact', 'bidet', 'lavoar_suspendat', 'lavoar_coloana', 'lavoar_dublu', 'lavoar_bol', 'lavoar_colt', 'dus_walkin', 'dus_sfert', 'dus_nisa', 'dus_italian', 'dus_cada', 'cada_libera', 'cada_picioare', 'cada_dreptunghi', 'cada_colt', 'cada_japoneza', 'oglinda_led'];

// ---- bucătării ----------------------------------------------------------------
// o linie de corpuri lipită de un perete; "side" = n | s | e | w, "from" și "len" în metri de-a lungul peretelui
function kitchenRun(b, side, from, len, tokens, out, opt = {}) {
  const [x1, y1, x2, y2] = b;
  const rot = { n: 0, s: 180, e: 90, w: 270 }[side];
  const dir = { n: [1, 0], s: [-1, 0], e: [0, 1], w: [0, -1] }[side];
  // punctul de început al liniei (în plan) și direcția locală +x
  let sx, sy;
  if (side === 'n') { sx = x1 + from; sy = y1; } else if (side === 's') { sx = x2 - from; sy = y2; }
  else if (side === 'w') { sx = x1; sy = y2 - from; } else { sx = x2; sy = y1 + from; }
  const off = (side === 'n') ? [0, 1] : (side === 's') ? [0, -1] : (side === 'w') ? [1, 0] : [-1, 0];     // spre interiorul camerei
  const fixed = { F: opt.fridgeW || 0.7, T: 0.6, A: 0.91 };
  const flex = { S: 1.2, H: 1.2, B: 1, C: 1 };
  let fixedSum = 0, flexSum = 0; for (const k of tokens) { if (fixed[k]) fixedSum += fixed[k]; else flexSum += flex[k]; }
  const unit = flexSum ? Math.max(0.6, (len - fixedSum) / flexSum) : 0;
  let pos = 0;
  for (const k of tokens) {
    const w = fixed[k] || r2(unit * flex[k]), c = pos + w / 2, depth = KD, mid = [sx + dir[0] * c, sy + dir[1] * c];
    const at = (dd) => [r2(mid[0] + off[0] * dd), r2(mid[1] + off[1] * dd)];
    if (k === 'F') { const p = at(0.68 / 2 + 0.01); out.push({ type: 'frigider', x: p[0], y: p[1], rot, extra: { w } }); }
    else if (k === 'A') { const p = at(0.74 / 2 + 0.01); out.push({ type: 'frigider_americana', x: p[0], y: p[1], rot, extra: {} }); }
    else if (k === 'T') { const p = at(depth / 2 + 0.01); out.push({ type: 'coloana', x: p[0], y: p[1], rot, extra: { w } }); }
    else {
      const p = at(depth / 2 + 0.01), ex = { w: r2(w), sink: k === 'S', hob: k === 'H', uppers: k !== 'H' && opt.uppers !== false, deco: k === 'S' };
      out.push({ type: 'bucatarie', x: p[0], y: p[1], rot, extra: ex });
      if (k === 'H') { const hp = [r2(mid[0] + dir[0] * w / 4 + off[0] * 0.25), r2(mid[1] + dir[1] * w / 4 + off[1] * 0.25)]; out.push({ type: 'hota', x: hp[0], y: hp[1], rot, extra: { w: 0.9, d: 0.5 } }); }
    }
    pos += w;
  }
}
function stools(n, cx, cy, along, gap, out) {       // n scaune de bar, în linie în jurul punctului (cx,cy)
  for (let i = 0; i < n; i++) { const o = (i - (n - 1) / 2) * gap; out.push({ type: 'scaun_bar', x: r2(cx + (along === 'x' ? o : 0)), y: r2(cy + (along === 'y' ? o : 0)), rot: 0, extra: {} }); }
}

export const KITCHENS = [
  { id: 'liniara', name: 'Liniară', size: '3,0 × 2,0 m', minW: 3.0, minD: 2.0, note: 'Totul pe un singur perete — ideală pentru garsoniere.',
    build(b, out) { const W = b[2] - b[0]; kitchenRun(b, 'n', 0, W, ['F', 'B', 'S', 'H', 'B'], out); } },
  { id: 'l', name: 'În L', size: '2,5 × 2,5 m', minW: 2.5, minD: 2.5, note: 'Două pereți: cel mai folosit aranjament.',
    build(b, out) { const W = b[2] - b[0], D = b[3] - b[1]; kitchenRun(b, 'n', 0, W, ['S', 'H', 'B'], out); kitchenRun(b, 'w', KD, D - KD, ['B', 'T', 'F'], out); } },
  { id: 'u', name: 'În U', size: '3,2 × 2,6 m', minW: 3.2, minD: 2.6, note: 'Trei pereți, culoar de 1,20 m între rânduri.',
    build(b, out) { const W = b[2] - b[0], D = b[3] - b[1]; kitchenRun(b, 'n', 0, W, ['S', 'H', 'B'], out); kitchenRun(b, 'w', KD, D - KD, ['B', 'B', 'F'], out); kitchenRun(b, 'e', KD, D - KD, ['B', 'B', 'T'], out); } },
  { id: 'u_bar', name: 'În U cu bar', size: '2,5 × 2,5 m', minW: 2.5, minD: 2.5, note: 'Un braț al U-ului e barul, cu 4 scaune.',
    build(b, out) {
      const W = b[2] - b[0], D = b[3] - b[1]; kitchenRun(b, 'n', 0, W, ['S', 'H', 'B'], out); kitchenRun(b, 'w', KD, D - KD - 0.4, ['B', 'F'], out); kitchenRun(b, 'e', KD, D - KD - 0.4, ['B', 'T'], out);
      const bw = W - 2 * KD, by = b[3] - 0.45 - 0.2; out.push({ type: 'insula', x: r2((b[0] + b[2]) / 2), y: r2(by), rot: 180, extra: { w: r2(Math.min(bw, 2.0)), d: 0.5, deco: false } });
      stools(Math.min(4, Math.max(2, Math.round(bw / 0.5))), (b[0] + b[2]) / 2, by + 0.25 + 0.3, 'x', 0.5, out);
    } },
  { id: 'insula', name: 'Cu insulă', size: '3,0 × 3,2 m', minW: 3.0, minD: 3.2, note: 'Linie pe perete + insulă 2,8 × 0,8 m, culoar 1,0 m.',
    build(b, out) {
      const W = b[2] - b[0]; kitchenRun(b, 'n', 0, W, ['A', 'S', 'H', 'B'], out);
      const iw = Math.min(2.8, W - 0.4), iy = b[1] + KD + 1.0 + 0.4;
      out.push({ type: 'insula', x: r2((b[0] + b[2]) / 2), y: r2(iy), rot: 180, extra: { w: r2(iw), d: 0.8, deco: false } });
      stools(3, (b[0] + b[2]) / 2, iy + 0.4 + 0.3, 'x', 0.55, out);
    } },
  { id: 'paralela', name: 'Paralelă (galeră)', size: '3,2 × 2,6 m', minW: 3.2, minD: 2.6, note: 'Două rânduri față în față, culoar de 1,2 m.',
    build(b, out) { const W = b[2] - b[0]; kitchenRun(b, 'n', 0, W, ['F', 'S', 'H', 'B'], out); kitchenRun(b, 's', 0, W, ['B', 'B', 'T', 'B'], out, { uppers: true }); } },
];

// ---- băi ----------------------------------------------------------------------
const put = (out, type, x, y, rot, extra = {}) => out.push({ type, x: r2(x), y: r2(y), rot, extra });
export const BATHS = [
  { id: 'mica', name: 'Mică 2,10 × 1,20', size: '2,1 × 1,2 m', minW: 2.1, minD: 1.2, note: 'Duș 80 · WC 70 · lavoar 60 cm, într-un rând.',
    build(b, out) { const [x1, y1, , y2] = b, D = y2 - y1;
      put(out, 'dus', x1 + 0.4, (y1 + y2) / 2, 0, { w: 0.8, d: Math.min(D, 1.2) }); put(out, 'wc', x1 + 0.8 + 0.35, y1 + 0.35, 0, {}); put(out, 'lavoar', x1 + 1.5 + 0.3, y1 + 0.26, 0, { w: 0.6, d: 0.48 }); } },
  { id: 'compacta', name: 'Compactă 2,40 × 1,50', size: '2,4 × 1,5 m', minW: 2.4, minD: 1.5, note: 'Duș 90 × 150 · WC 80 · lavoar 70 × 50, ușă 75 cm.',
    build(b, out) { const [x1, y1, , y2] = b;
      put(out, 'dus_italian', x1 + 0.45, (y1 + y2) / 2, 270, { w: 1.5, d: 0.9 }); put(out, 'wc_suspendat', x1 + 0.9 + 0.4, y1 + 0.28, 0, {}); put(out, 'lavoar_suspendat', x1 + 1.7 + 0.35, y1 + 0.26, 0, { w: 0.7, d: 0.5 }); } },
  { id: 'cada', name: 'Cu cadă', size: '2,4 × 1,9 m', minW: 2.4, minD: 1.9, note: 'Cadă 170 cm, WC și mobilier cu lavoar.',
    build(b, out) { const [x1, y1, x2] = b;
      put(out, 'cada_dreptunghi', x1 + 0.85, y1 + 0.375, 0, {}); put(out, 'wc', x2 - 0.35, y1 + 0.33, 0, {}); put(out, 'lavoar', x2 - 0.26, y1 + 0.75 + 0.7 + 0.1, 90, { w: 0.8, d: 0.5 }); } },
  { id: 'confort', name: 'Confort', size: '2,9 × 2,6 m', minW: 2.9, minD: 2.6, note: 'WC suspendat + bideu, duș walk-in, mobilier dublu.',
    build(b, out) { const [x1, y1, x2, y2] = b;
      put(out, 'dus_walkin', x2 - 0.6, y1 + 0.45, 0, {}); put(out, 'wc_suspendat', x1 + 0.4, y1 + 0.28, 0, {}); put(out, 'bidet', x1 + 0.4 + 0.5, y1 + 0.28, 0, {});
      put(out, 'lavoar_dublu', x1 + 0.25, (y1 + y2) / 2 + 0.5, 270, {}); put(out, 'masina_spalat', x2 - 0.3, y2 - 0.3, 180, {}); } },
  { id: 'spa', name: 'Spa', size: '3,2 × 2,8 m', minW: 3.2, minD: 2.8, note: 'Cadă liberă, duș walk-in, lavoar dublu, WC și bideu.',
    build(b, out) { const [x1, y1, x2, y2] = b, cx = (x1 + x2) / 2;
      put(out, 'cada_libera', cx - 0.3, y2 - 0.55, 180, {}); put(out, 'dus_walkin', x2 - 0.6, y1 + 0.45, 0, {}); put(out, 'lavoar_dublu', x1 + 0.25, y1 + 0.95, 270, {});
      put(out, 'wc_suspendat', x1 + 0.4, y2 - 0.3, 180, {}); put(out, 'bidet', x1 + 0.4 + 0.5, y2 - 0.3, 180, {}); } },
  { id: 'serviciu', name: 'WC de serviciu', size: '1,5 × 1,2 m', minW: 1.5, minD: 1.2, note: 'Doar WC și lavoar mic, pentru oaspeți.',
    build(b, out) { const [x1, y1] = b; put(out, 'wc_compact', x1 + 0.4, y1 + 0.32, 0, {}); put(out, 'lavoar_coloana', x1 + 0.95 + 0.25, y1 + 0.24, 0, {}); } },
];

// ---- pachete de grădină (se pun toate odată, în jurul centrului vizibil) -----------

// puncte pe o elipsă (pentru straturi curbe)
const ell = (cx, cy, rx, ry, n = 20, a0 = 0, a1 = 360) => Array.from({ length: n }, (_, i) => { const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; return [+(cx + Math.cos(a) * rx).toFixed(2), +(cy + Math.sin(a) * ry).toFixed(2)]; });
const rr = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
export const GARDENS = [
  { id: 'curte_naturala', name: 'Grădină cu straturi curbe (în jurul casei)', size: '10 × 7 m', icon: '🌳', zones: [
    ['gazon', rr(-5, -3.5, 5, 3.5)], ['pietris', ell(-2.6, -1.9, 2.3, 1.0)], ['flori', ell(2.8, -1.8, 2.0, 0.9)], ['prundis_alb', ell(3.2, 1.9, 1.7, 0.8)]],
    paths: [['pasi', 1.0, [[-3.6, 3.0], [-2, 2.2], [0, 1.6], [2, 0.6], [3.2, -0.6]]]], items: [
    ['copac_pom', -3.7, -1.9, 0, {}], ['copac_artar', 4.2, -2.6, 0, {}], ['tufa_buxus', -2.0, -0.6, 0, {}], ['tufa_buxus', -0.9, -0.9, 0, {}], ['tufa_buxus_mare', 0.6, -1.2, 0, {}],
    ['topiar_spirala', -4.2, 0.4, 0, {}], ['hosta', 2.0, -0.7, 0, {}], ['hosta', 3.4, -0.6, 0, {}], ['iarba_decorativa', 1.9, 1.4, 0, {}], ['agave', 3.4, 2.1, 0, {}],
    ['flori_hortensii', 1.5, -2.4, 0, {}], ['flori_lalele', 3.4, -2.2, 0, {}], ['bolard', -0.4, 1.0, 0, {}], ['bolard', 1.4, 0.3, 0, {}]] },
  { id: 'prundis_agave', name: 'Prundiș alb cu agave și lumini', size: '8 × 5 m', icon: '🪨', zones: [
    ['gazon', rr(-4, -2.5, 4, 2.5)], ['prundis_alb', ell(0, 0, 3.4, 1.35, 28)], ['prundis_negru', ell(-1.2, 1.7, 1.8, 0.55, 18)]],
    paths: [['pasi', 0.9, [[-4, 2.2], [-2.5, 0.2], [0, -0.1], [2.5, 0.2], [4, 1.6]]]], items: [
    ['agave', -2.2, -0.7, 0, {}], ['agave', 0.4, -0.9, 0, {}], ['agave', 2.2, 0.3, 0, {}], ['planta_rosie', -0.6, 0.7, 0, {}], ['planta_rosie', 1.6, -0.5, 0, {}],
    ['iarba_decorativa', -1.4, 0.8, 0, {}], ['iarba_decorativa', 2.8, -0.8, 0, {}], ['tuia', -3.6, -1.8, 0, {}], ['tuia', 3.6, -1.8, 0, {}], ['tuia', -3.6, -0.6, 0, {}],
    ['bolard', -2.9, 0.6, 0, {}], ['bolard', -0.9, 1.2, 0, {}], ['bolard', 1.4, 0.9, 0, {}], ['bolard', 3.0, 0.9, 0, {}], ['banda_led', 0, -1.9, 0, {}]] },
  { id: 'formala_buxus', name: 'Grădină formală cu buxus și alee', size: '8 × 6 m', icon: '🌿', zones: [
    ['gazon', rr(-4, -3, 4, 3)], ['flori', rr(-3.4, -2.4, -0.7, -0.3)], ['flori', rr(0.7, -2.4, 3.4, -0.3)], ['pietris', rr(-3.4, 0.5, -0.7, 2.5)], ['pietris', rr(0.7, 0.5, 3.4, 2.5)]],
    paths: [['dale', 1.1, [[0, -3], [0, 3]]], ['dale', 1.0, [[-4, 0], [4, 0]]]], items: [
    ['tufa_buxus', -3.2, -2.2, 0, {}], ['tufa_buxus', -0.9, -2.2, 0, {}], ['tufa_buxus', 0.9, -2.2, 0, {}], ['tufa_buxus', 3.2, -2.2, 0, {}],
    ['tufa_buxus_mare', -2.0, 1.5, 0, {}], ['tufa_buxus_mare', 2.0, 1.5, 0, {}], ['topiar_spirala', -0.9, 0.4, 0, {}], ['topiar_spirala', 0.9, 0.4, 0, {}],
    ['copac_cipres', -3.8, 2.7, 0, {}], ['copac_cipres', 3.8, 2.7, 0, {}], ['flori_trandafiri', -2.0, -1.3, 0, {}], ['flori_trandafiri', 2.0, -1.3, 0, {}], ['bolard', -0.8, 2.6, 0, {}], ['bolard', 0.8, 2.6, 0, {}]] },
  { id: 'curte_piscina', name: 'Curte cu piscină', size: '8 × 6 m', icon: '🏊', items: [
    ['piscina_dreapta', -1.4, -1.5, 0, { w: 4.4, d: 2.2 }], ['sezlong', -2.7, 1.2, 0, {}], ['sezlong', -1.7, 1.2, 0, {}],
    ['pergola', 2.4, 1.5, 0, {}], ['masa_gradina', 2.4, 1.5, 0, {}], ['lounge', 2.6, -1.6, 180, { w: 2.6 }], ['foc_gradina', 2.6, -1.6, 0, {}],
    ['perete_cascada', -3.8, 1.0, 270, {}], ['copac_palmier', -3.5, -2.6, 0, {}], ['copac_palmier', 0.6, 2.7, 0, {}],
    ['spot_sol', -3.8, -0.4, 0, {}], ['spot_sol', 1.0, -0.4, 0, {}], ['spot_sol', -3.8, -2.6, 0, {}], ['spot_sol', 1.0, -2.6, 0, {}]] },
  { id: 'mediteraneana', name: 'Mediteraneană', size: '6 × 5 m', icon: '🫒', items: [
    ['copac_maslin', -2.0, -1.3, 0, {}], ['copac_maslin', 2.2, -1.5, 0, {}], ['masa_gradina', 0, 0.2, 0, {}],
    ['scaun', -1.1, 0.2, 90, {}], ['scaun', 1.1, 0.2, 270, {}], ['scaun', 0, -0.9, 0, {}], ['scaun', 0, 1.3, 180, {}],
    ['lavanda', -1.6, 2.2, 0, {}], ['lavanda', 0, 2.2, 0, {}], ['lavanda', 1.6, 2.2, 0, {}], ['tufis', 2.6, 1.0, 0, {}], ['fantana', -2.3, 1.2, 0, {}]] },
  { id: 'moderna', name: 'Modernă minimalistă', size: '7 × 5 m', icon: '🪵', items: [
    ['gard_lamele', -1.6, -2.4, 0, {}], ['gard_lamele', 1.5, -2.4, 0, {}], ['jardiniera', -2.4, -1.8, 0, {}], ['jardiniera', 0, -1.8, 0, {}], ['jardiniera', 2.4, -1.8, 0, {}],
    ['foc_gradina', 0, 0.2, 0, {}], ['banca_moderna', -1.6, 0.2, 270, {}], ['banca_moderna', 1.6, 0.2, 90, {}],
    ['tuia', 3.2, -1.4, 0, {}], ['tuia', 3.2, 0.2, 0, {}], ['copac_magnolie', -3.0, 1.2, 0, {}], ['banda_led', 0, 2.2, 90, {}]] },
  { id: 'japoneza', name: 'Japoneză (zen)', size: '6 × 5 m', icon: '🎋', items: [
    ['iaz', 0, 0.2, 0, {}], ['bolovan', -2.3, -1.0, 0, {}], ['bolovan', 2.2, 0.8, 0, {}], ['bolovan', -1.6, 1.8, 0, {}], ['copac_cires', -2.2, 0.4, 0, {}],
    ['copac_bambus', 2.6, -1.8, 0, {}], ['copac_bambus', 3.0, -1.1, 0, {}], ['copac_bambus', 2.4, -0.9, 0, {}], ['pietre_rotunde', 0, 2.1, 90, {}],
    ['lampion', -1.0, -1.4, 0, {}], ['lampion', 1.3, -1.4, 0, {}]] },
  { id: 'cottage', name: 'Cottage cu flori', size: '6 × 5 m', icon: '🌷', items: [
    ['flori_trandafiri', -1.8, -2.0, 0, {}], ['flori_trandafiri', 1.8, -2.0, 0, {}], ['flori_margarete', -1.8, -1.0, 0, {}], ['flori_margarete', 1.8, -1.0, 0, {}],
    ['flori_lalele', 0, -2.0, 0, {}], ['banca_spatar', 0, -0.6, 0, {}], ['balansoar', 2.6, 0.8, 0, {}], ['masa_picnic', -2.0, 1.0, 0, {}],
    ['copac_cires', -2.5, -1.5, 0, {}], ['gard_sipci', -1.5, 2.4, 0, {}], ['gard_sipci', 1.5, 2.4, 0, {}]] },
  { id: 'tropicala', name: 'Tropicală cu piscină', size: '8 × 6 m', icon: '🌴', items: [
    ['piscina_ovala', -0.5, -0.8, 0, { w: 5, d: 2.8 }], ['copac_palmier', -3.3, -2.4, 0, {}], ['copac_palmier', 2.8, -2.3, 0, {}], ['copac_palmier', 3.4, 1.6, 0, {}],
    ['copac_bambus', -3.5, 0.6, 0, {}], ['copac_bambus', -3.4, -0.6, 0, {}], ['sezlong', -2.0, 1.9, 0, {}], ['sezlong', -1.0, 1.9, 0, {}], ['sezlong', 0, 1.9, 0, {}],
    ['umbrela', 1.6, 1.9, 0, { w: 2.4, d: 2.4 }], ['flori_hortensii', -2.5, 2.5, 0, {}], ['flori_hortensii', 2.0, -2.6, 0, {}], ['perete_cascada', 0, -2.8, 0, {}]] },
];

// ---- dormitoare ---------------------------------------------------------------
export const BEDROOM_TYPES = ['pat', 'noptiera', 'dulap', 'pat_platforma', 'pat_sertare', 'pat_boxspring', 'pat_fier', 'pat_capitonat', 'pat_simplu', 'dulap_lucios', 'dulap_glisant', 'dulap_sticla', 'dulap_lemn_mere', 'dulap_deschis', 'dulap_pat', 'noptiera_susp', 'noptiera_usa', 'noptiera_rotunda', 'noptiera_etajera', 'noptiera_sertar'];
const bedN = (b, out, bed, nopt, bw = 1.6) => { const cx = (b[0] + b[2]) / 2; put(out, bed, cx, b[1] + 1.05, 0, { w: bw }); for (const s of [-1, 1]) put(out, nopt, cx + s * (bw / 2 + 0.3), b[1] + 0.22, 0, {}); };
export const BEDROOMS = [
  { id: 'clasic', name: 'Clasic', size: '3,0 × 3,5 m', minW: 3.0, minD: 3.5, note: 'Pat dublu, 2 noptiere, dulap pe peretele lateral.',
    build(b, out) { bedN(b, out, 'pat', 'noptiera'); put(out, 'dulap', b[0] + 0.3, b[3] - 1.4, 270, { w: 2.0 }); } },
  { id: 'incastrat', name: 'Cu dulapuri în jurul patului', size: '4,2 × 3,0 m', minW: 4.2, minD: 3.0, note: 'Pat încastrat între dulapuri, cu panou din lamele și LED.',
    build(b, out) { put(out, 'dulap_pat', (b[0] + b[2]) / 2, b[1] + 1.15, 0, {}); } },
  { id: 'compact', name: 'Compact', size: '2,8 × 3,0 m', minW: 2.8, minD: 3.0, note: 'Pat platformă, noptieră suspendată, dulap glisant.',
    build(b, out) { const cx = b[0] + 0.9; put(out, 'pat_platforma', cx, b[1] + 1.05, 0, {}); put(out, 'noptiera_susp', cx + 1.05, b[1] + 0.2, 0, {}); put(out, 'dulap_glisant', b[2] - 0.31, (b[1] + b[3]) / 2 + 0.3, 90, { w: 2.2 }); } },
  { id: 'dressing', name: 'Cu dressing', size: '3,5 × 4,0 m', minW: 3.5, minD: 4.0, note: 'Box spring, noptiere și dressing deschis pe peretele opus.',
    build(b, out) { bedN(b, out, 'pat_boxspring', 'noptiera_usa'); put(out, 'dulap_deschis', (b[0] + b[2]) / 2, b[3] - 0.28, 180, { w: Math.min(2.7, b[2] - b[0] - 0.4) }); } },
  { id: 'suita', name: 'Suită matrimonială', size: '4,2 × 5,0 m', minW: 4.2, minD: 5.0, note: 'Pat capitonat, noptiere rotunde, dulap lucios + dressing.',
    build(b, out) { bedN(b, out, 'pat_capitonat', 'noptiera_rotunda', 1.8); put(out, 'dulap_lucios', b[0] + 0.3, b[3] - 1.6, 270, { w: 2.4 }); put(out, 'dulap_sticla', b[2] - 0.3, b[3] - 1.4, 90, { w: 2.0 }); } },
  { id: 'dublu', name: 'Camera copiilor / oaspeți', size: '2,6 × 3,0 m', minW: 2.6, minD: 3.0, note: 'Două paturi simple cu noptieră între ele.',
    build(b, out) { const cx = (b[0] + b[2]) / 2; for (const s of [-1, 1]) put(out, 'pat_simplu', cx + s * 0.75, b[1] + 1.0, 0, {}); put(out, 'noptiera_etajera', cx, b[1] + 0.2, 0, {}); put(out, 'dulap_lemn_mere', b[0] + 0.3, b[3] - 1.2, 270, { w: 2.0 }); } },
];

// ---------- asistent gratuit „descrie grădina” (reguli pe cuvinte-cheie, fără AI și fără internet) ----------
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const PLANTS = [ // cuvinte-cheie → [tip, câte]
  [/agav/, 'agave', 3], [/buxus|bile? de buxus|tufe? rotunde/, 'tufa_buxus', 4], [/topiar|spiral/, 'topiar_spirala', 2], [/nori|bonsai/, 'copac_pom', 1],
  [/hosta/, 'hosta', 3], [/iarba decor|ierburi|graminee/, 'iarba_decorativa', 3], [/lavand/, 'lavanda', 3], [/hortensi/, 'flori_hortensii', 3],
  [/trandafir/, 'flori_trandafiri', 3], [/lalel/, 'flori_lalele', 3], [/margarete/, 'flori_margarete', 3], [/floarea soarelui/, 'flori_floarea_soarelui', 3],
  [/cipres|chiparos/, 'copac_cipres', 2], [/tuia/, 'tuia', 3], [/palmier/, 'copac_palmier', 2], [/bambus/, 'copac_bambus', 2],
  [/cires/, 'copac_cires', 1], [/magnolie/, 'copac_magnolie', 1], [/maslin/, 'copac_maslin', 2], [/artar/, 'copac_artar', 1], [/stejar/, 'copac_stejar', 1], [/salcie/, 'copac_salcie', 1],
  [/bolar|lumini|lampi|iluminat/, 'bolard', 5], [/banca|banci/, 'banca_moderna', 1], [/masa|terasa cu masa/, 'masa_gradina', 1], [/fantana/, 'fantana', 1],
];
export function gardenFromText(text) {
  const s = norm(text || ''), m = s.match(/(\d+(?:[.,]\d+)?)\s*(?:x|×|pe|\*)\s*(\d+(?:[.,]\d+)?)/);
  const W = m ? Math.min(30, Math.max(4, +m[1].replace(',', '.'))) : 8, H = m ? Math.min(30, Math.max(3, +m[2].replace(',', '.'))) : 6;
  const hx = W / 2, hy = H / 2, zones = [], paths = [], items = [];
  zones.push(['gazon', rr(-hx, -hy, hx, hy)]);
  const slots = [[-W / 4, -H / 4], [W / 4, -H / 4], [W / 4, H / 4], [-W / 4, H / 4]], rx = W / 5.2, ry = H / 6.5; let si = 0; const beds = [];
  const bed = (type) => { const [cx, cy] = slots[si++ % 4]; zones.push([type, ell(cx, cy, rx, ry, 22)]); beds.push([cx, cy]); };
  if (/(prundis|pietris|bolovan).{0,12}alb|alb.{0,12}(prundis|pietris)|prundis(?!.*negru)/.test(s)) bed('prundis_alb');
  if (/(prundis|pietris).{0,12}negru|negru.{0,12}(prundis|pietris)/.test(s)) bed('prundis_negru');
  if (/pietris(?!.*(alb|negru))/.test(s) && !/prundis/.test(s)) bed('pietris');
  if (/flori|trandafir|lalel|margarete|hortensi|strat/.test(s)) bed('flori');
  if (/(iaz|apa|lac)\b/.test(s)) zones.push(['apa', ell(0, hy * 0.55, rx * 0.9, ry * 0.7, 20)]);
  if (/terasa|deck/.test(s)) zones.push(['terasa', rr(-hx * 0.35, hy * 0.45, hx * 0.35, hy)]);
  if (/alee|poteca|cale|dale|pasi|pavaj|pavele/.test(s)) {
    const mat = /pasi/.test(s) ? 'pasi' : /pavele/.test(s) ? 'pavele' : /piatra/.test(s) ? 'piatra' : 'dale';
    paths.push([mat, mat === 'pasi' ? 0.9 : 1.1, [[-hx, hy * 0.8], [-hx * 0.4, hy * 0.2], [0, 0], [hx * 0.4, -hy * 0.2], [hx, -hy * 0.7]]]);
  }
  let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const near = (b, k) => [b[0] + (rnd() - 0.5) * rx * 1.5, b[1] + (rnd() - 0.5) * ry * 1.2];
  const tall = /copac|cipres|tuia|palmier|bambus|cires|magnolie|maslin|artar|stejar|salcie|chiparos/;
  for (const [re, type, n] of PLANTS) if (re.test(s)) {
    const isTree = tall.test(type);
    for (let i = 0; i < n; i++) {
      let x, y;
      if (isTree) { const c = [[-hx * 0.85, -hy * 0.8], [hx * 0.85, -hy * 0.8], [-hx * 0.85, hy * 0.8], [hx * 0.85, hy * 0.8], [0, -hy * 0.85]][i % 5]; x = c[0]; y = c[1]; }
      else if (type === 'bolard') { x = -hx * 0.7 + i * (W * 1.4 / (n + 1)); y = hy * 0.35; }
      else if (beds.length) [x, y] = near(beds[(items.length + i) % beds.length]);
      else { x = (rnd() - 0.5) * W * 0.8; y = (rnd() - 0.5) * H * 0.8; }
      items.push([type, +x.toFixed(2), +y.toFixed(2), 0, {}]);
    }
  }
  const found = items.length || zones.length > 1 || paths.length;
  return { id: 'text', name: 'Grădina descrisă', size: `${W} × ${H} m`, zones, paths, items, found: !!found };
}
