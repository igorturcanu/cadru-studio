// Planora 3D: editor de plan 2D + vizualizare 3D + randare foto și 360°, totul în browser.
import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { shade, CATALOG, BY_TYPE, buildItem, FLOORS, floorTexture, grassTexture, WALL_COLORS, mat, WALL_FINISHES, finishTexture, roofTexture, STRUCTURES, PARTITIONS, INSULATIONS, INSUL_THICK, LAYER_MATS, defaultLayers, layerInfo, layersU, uRating, SLABS, slabLayers, KITCHEN_PALETTES, PATH_MATS, ZONE_TYPES, gardenTexture, FAMILIES, familyOf } from './catalog.js';
import { KIT_HANDLES, KIT_FRONTS } from './furniture.js';
import { KITCHENS, BATHS, KITCHEN_TYPES, BATH_TYPES, GARDENS, gardenFromText, BEDROOMS, BEDROOM_TYPES } from './layouts.js';
import { entranceDoor, interiorDoor, garageDoor, windowExtras, windowCurtain, ENTRANCE_STYLES, INTERIOR_NEW, GARAGE_STYLES, WINDOW_NEW, CURTAINS, isGarage, ROLE_STYLES } from './openings.js';
import { DOOR_SHOP, CHECKED as DOOR_CHECKED } from './usi-magazin.js';
import * as VOCE from './voce.js';
import { PRODUCTS, SHOPS, CATEGORIES as SHOP_CATS, CHECKED_SHOPS } from './magazine.js';
import { REGIONS, PRICES, TOOLS, ROOF_COVERS, PRICE_INFO, applyPriceFile, costLines } from './costs.js';
import { flowerBedZone } from './natural.js';
import { skyTexture as natureSky, treeLine, grassField } from './nature.js';
import { RoomEnvironment } from '../vendor/jsm/environments/RoomEnvironment.js';
import { M, sbox, cylinder, ball } from './realism.js';
import * as INST from './instalatii.js';
import { initCasaSmart } from './casa-smart.js';
import { initPlanuri3D } from './planuri3d.js';
import { initPlanVanzare } from './plan-vanzare.js';

const { t, LANG } = window.I18N;
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const DEG = Math.PI / 180;
function fmt(v, d = 1) { return v.toFixed(d).replace('.', LANG === 'en' ? '.' : ','); }
const STORE_KEY = 'planora-proiect-v1';

// ================= Modelul proiectului =================
let nextId = 1;
const uid = (p) => p + (nextId++).toString(36) + Math.random().toString(36).slice(2, 5);

// Un proiect are mai multe niveluri (parter, etaje). Fiecare nivel își ține pereții, golurile, camerele,
// obiectele, adnotările și grădina. P.walls, P.rooms etc. arată mereu spre nivelul curent (P.cur),
// așa că restul editorului lucrează pe nivelul ales fără să știe de celelalte.
const LEVEL_KEYS = ['walls', 'openings', 'rooms', 'items', 'labels', 'dims', 'paths', 'zones'];
const SLAB = 0.25; // grosimea planșeului dintre niveluri
function newLevel(name) { return { id: uid('L'), name, walls: [], openings: [], rooms: [], items: [], labels: [], dims: [], paths: [], zones: [] }; }
function linkLevels(p) {
  for (const k of LEVEL_KEYS) Object.defineProperty(p, k, { get() { return this.levels[this.cur][k]; }, set(v) { this.levels[this.cur][k] = v; }, enumerable: false, configurable: true });
  return p;
}
function defaultEnv() {
  return {
    hour: 15, north: 20, lights: 'auto', cutaway: false, ceiling: false, wallColor: '#f4f1ea', finish: 'vopsea', exposure: 1,
    structure: 'caramida', partition: 'bca10', insul: 'eps', insulT: 0.1, slab: 'beton', roof: 'fara', roofColor: '#a4553a', hq: false,
    gutters: true, gutterColor: '#6b6e72', allLevels: false,
  };
}
function emptyProject() { return linkLevels({ name: t('Proiect nou'), levels: [newLevel(t('Parter'))], cur: 0, env: defaultEnv() }); }
// completează câmpurile noi la proiectele salvate cu o versiune mai veche (proiectele vechi devin „Parter”)
function normalize(d) {
  const { walls, openings, rooms, items, labels, dims, paths, zones, levels, cur, env, ...rest } = d;
  let lv = Array.isArray(levels) && levels.length ? levels : [{ name: t('Parter'), walls, openings, rooms, items, labels, dims, paths, zones }];
  lv = lv.map((L, i) => { const n = newLevel(L.name || levelName(i)); for (const k of LEVEL_KEYS) n[k] = Array.isArray(L[k]) ? L[k] : []; if (L.id) n.id = L.id; return n; });
  return linkLevels({ name: t('Proiect nou'), ...rest, levels: lv, cur: Math.max(0, Math.min(lv.length - 1, cur | 0)), env: { ...defaultEnv(), ...(env || {}) } });
}
function levelName(i) { return i === 0 ? t('Parter') : `${t('Etajul')} ${i}`; }
const levelTop = (L) => (L.walls.length ? Math.max(...L.walls.map((w) => w.h)) : 2.7);
function levelElev(i) { let e = 0; for (let k = 0; k < i; k++) e += levelTop(P.levels[k]) + SLAB; return e; }
// rulează fn pe fiecare nivel, cu P.walls etc. legate de acel nivel, apoi revine la nivelul curent
function eachLevel(fn) { const k = P.cur; try { P.levels.forEach((L, i) => { P.cur = i; fn(L, i); }); } finally { P.cur = k; } }
function allRooms() { return P.levels.flatMap((L) => L.rooms); }
let P = emptyProject();

const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
const wallLen = (w) => dist(w.x1, w.y1, w.x2, w.y2);
const getWall = (id) => P.walls.find((w) => w.id === id);

// Adaugă un perete, dar sare peste porțiunile care se suprapun cu pereți existenți (camere lipite).
function addWall(x1, y1, x2, y2, extra = {}) {
  const L = dist(x1, y1, x2, y2);
  if (L < 0.05) return [];
  const ux = (x2 - x1) / L, uy = (y2 - y1) / L;
  let iv = [[0, L]];
  for (const w of P.walls) {
    const c1 = Math.abs((w.x1 - x1) * uy - (w.y1 - y1) * ux), c2 = Math.abs((w.x2 - x1) * uy - (w.y2 - y1) * ux);
    if (c1 > 0.02 || c2 > 0.02) continue;
    const t1 = (w.x1 - x1) * ux + (w.y1 - y1) * uy, t2 = (w.x2 - x1) * ux + (w.y2 - y1) * uy;
    const a = Math.min(t1, t2), b = Math.max(t1, t2);
    const out = [];
    for (const [s, e] of iv) {
      if (b <= s || a >= e) { out.push([s, e]); continue; }
      if (a > s) out.push([s, a]);
      if (b < e) out.push([b, e]);
    }
    iv = out;
  }
  const made = [];
  for (const [s, e] of iv) {
    if (e - s < 0.05) continue;
    const w = { id: uid('w'), x1: r2(x1 + ux * s), y1: r2(y1 + uy * s), x2: r2(x1 + ux * e), y2: r2(y1 + uy * e), t: 0.15, h: 2.7, color: null, ...extra };
    P.walls.push(w); made.push(w);
  }
  return made;
}
const r2 = (v) => Math.round(v * 1000) / 1000;

function addRoom(x1, y1, x2, y2, name, floor = 'stejar') {
  const a = Math.min(x1, x2), b = Math.min(y1, y2), c = Math.max(x1, x2), d = Math.max(y1, y2);
  if (c - a < 0.5 || d - b < 0.5) return null;
  addWall(a, b, c, b); addWall(c, b, c, d); addWall(c, d, a, d); addWall(a, d, a, b);
  const room = { id: uid('r'), name: name || `${t('Cameră')} ${P.rooms.length + 1}`, pts: [[a, b], [c, b], [c, d], [a, d]], floor };
  P.rooms.push(room);
  return room;
}

function nearestWall(x, y, maxD = 0.5) {
  let best = null, bd = maxD;
  for (const w of P.walls) {
    const L = wallLen(w); if (L < 0.01) continue;
    const ux = (w.x2 - w.x1) / L, uy = (w.y2 - w.y1) / L;
    const t = Math.max(0, Math.min(L, (x - w.x1) * ux + (y - w.y1) * uy));
    const px = w.x1 + ux * t, py = w.y1 + uy * t, d = dist(x, y, px, py);
    if (d < bd) { bd = d; best = { wall: w, t, d }; }
  }
  return best;
}

// modelele de goluri: fiecare unealtă pune un tip și un stil
const OPENING_TOOLS = {
  door: { type: 'door', style: 'simpla', w: 0.9, h: 2.1, sill: 0 },
  door2: { type: 'door', style: 'dubla', w: 1.4, h: 2.1, sill: 0 },
  slide: { type: 'door', style: 'glisanta', w: 1.8, h: 2.2, sill: 0 },
  window: { type: 'window', style: 'normala', w: 1.4, h: 1.4, sill: 0.9 },
  balcony: { type: 'window', style: 'balcon', w: 0.9, h: 2.2, sill: 0 },
  garage: { type: 'door', style: 'garaj', w: 2.6, h: 2.25, sill: 0 },
  glasswall: { type: 'door', style: 'glisanta', w: 3.6, h: 2.6, sill: 0 },
  pivot: { type: 'door', style: 'pivot', w: 1.3, h: 2.5, sill: 0 },
  round: { type: 'window', style: 'rotunda', w: 0.9, h: 0.9, sill: 1.2 },
  arch: { type: 'window', style: 'arcada', w: 1.2, h: 1.8, sill: 0.7 },
  slanted: { type: 'window', style: 'inclinata', w: 1.6, h: 1.8, sill: 0.6 },
};
const STYLE_NAMES = { simpla: 'Ușă simplă', dubla: 'Ușă dublă', glisanta: 'Ușă glisantă', normala: 'Fereastră', balcon: 'Ușă de balcon', garaj: 'Ușă de garaj',
  pivot: 'Ușă pivot din lemn', sticla: 'Ușă cu sticlă', clasica: 'Ușă clasică cu panouri', usa_arcada: 'Ușă arcuită',
  ent_orizontal: 'Intrare: lamele orizontale + mâner lemn', ent_labirint: 'Intrare: model geometric (labirint)', ent_vertical: 'Intrare: bare verticale cu triunghi', ent_jaluzele: 'Intrare: jaluzele + fâșie de lemn', ent_hexagon: 'Intrare: fagure hexagonal', ent_unghiular: 'Intrare: linii unghiulare', ent_grila: 'Intrare: grilă pătrată', ent_chevron: 'Intrare: lamele în V (chevron)', ent_curba_vert: 'Intrare: curbă + bare verticale', ent_curba_oriz: 'Intrare: curbă + lamele orizontale', ent_perforata: 'Intrare: oțel perforat în val', ent_vitraj: 'Intrare: dungă luminoasă verticală',
  moderna: 'Ușă modernă cu caneluri', franceza: 'Ușă franțuzească cu geam', granar: 'Ușă glisantă de hambar', role_moderna: 'Pe role: netedă (CanDo Pure, Praxis)', role_panouri: 'Pe role: albă cu panouri (Pertura 5000, Hornbach)', role_cover_sticla: 'Pe role: cu geam, industrială (CanDo Cover Glass, Praxis)', role_japandi: 'Pe role: Japandi (CanDo Elegant Flow, Praxis)', role_otel_sticla: 'Pe role: oțel negru și sticlă (Pertura 2670, Hornbach)', role_in_perete: 'Intră în perete (Eclisse Unico, Hornbach)', role_skytta: 'Pe ramă de aluminiu (IKEA SKYTTA)', loft: 'Ușă loft (oțel și sticlă)', shaker: 'Ușă shaker cu panouri', rustica: 'Ușă rustică din scânduri',
  garaj_lamele: 'Garaj: lamele de lemn', garaj_vitrat: 'Garaj: aluminiu cu sticlă', garaj_rulou: 'Garaj: rulou', garaj_batant: 'Garaj: două canaturi batante', garaj_panouri: 'Garaj: panouri cu casete',
  fixa: 'Fereastră fixă (fără ramă vizibilă)', colonial: 'Fereastră colonială cu sprosuri', tripla: 'Fereastră triplă cu fanlight', inalta: 'Fereastră îngustă înaltă', rulou: 'Fereastră cu rulou exterior',
  rotunda: 'Fereastră rotundă', arcada: 'Fereastră arcuită', inclinata: 'Fereastră înclinată', triunghi: 'Fereastră triunghiulară', panoramica: 'Fereastră panoramică', grilaj: 'Fereastră cu grilaj', obloane: 'Fereastră cu obloane' };
const DOOR_GROUPS = [['Uși pe role și glisante (magazine din Olanda)', ['granar', ...ROLE_STYLES]], ['Uși de interior', ['simpla', 'clasica', 'moderna', 'shaker', 'rustica', 'loft', 'franceza', 'dubla', 'glisanta', 'sticla', 'pivot', 'usa_arcada']], ['Uși de intrare moderne', ENTRANCE_STYLES], ['Porți de garaj', GARAGE_STYLES]];
const DOOR_STYLES = DOOR_GROUPS.flatMap(([, l]) => l);
const STYLE_DEF = Object.assign({},
  Object.fromEntries(ENTRANCE_STYLES.map((k) => [k, { type: 'door', w: 1.1, h: 2.3, sill: 0 }])),
  { moderna: { type: 'door', w: 0.9, h: 2.1, sill: 0 }, shaker: { type: 'door', w: 0.9, h: 2.1, sill: 0 }, rustica: { type: 'door', w: 0.9, h: 2.1, sill: 0 }, loft: { type: 'door', w: 0.9, h: 2.1, sill: 0 }, franceza: { type: 'door', w: 1.4, h: 2.2, sill: 0 }, granar: { type: 'door', w: 1.0, h: 2.1, sill: 0 }, role_moderna: { type: 'door', w: 0.83, h: 2.115, sill: 0 }, role_panouri: { type: 'door', w: 0.83, h: 2.115, sill: 0 }, role_cover_sticla: { type: 'door', w: 0.83, h: 2.115, sill: 0 }, role_japandi: { type: 'door', w: 0.83, h: 2.115, sill: 0 }, role_otel_sticla: { type: 'door', w: 1.0, h: 2.15, sill: 0, glass: 'mat' }, role_in_perete: { type: 'door', w: 0.83, h: 2.115, sill: 0 }, role_skytta: { type: 'door', w: 0.77, h: 1.96, sill: 0 } },
  Object.fromEntries(GARAGE_STYLES.map((k) => [k, { type: 'door', w: 2.6, h: 2.25, sill: 0 }])),
  { fixa: { type: 'window', w: 1.6, h: 1.6, sill: 0.6 }, colonial: { type: 'window', w: 1.2, h: 1.5, sill: 0.8 }, tripla: { type: 'window', w: 1.8, h: 1.5, sill: 0.8 }, inalta: { type: 'window', w: 0.5, h: 2.0, sill: 0.3 }, rulou: { type: 'window', w: 1.4, h: 1.4, sill: 0.9 } });
void WINDOW_NEW; void INTERIOR_NEW;
const WINDOW_STYLES = ['normala', 'panoramica', 'grilaj', 'obloane', 'colonial', 'fixa', 'tripla', 'inalta', 'rulou', 'arcada', 'rotunda', 'inclinata', 'triunghi', 'balcon'];
// ferestre și uși cu formă: golul din perete rămâne dreptunghiular, iar colțurile se umplu cu zidărie
const SHAPED = new Set(['rotunda', 'arcada', 'inclinata', 'triunghi', 'usa_arcada']);
function addOpening(type, x, y, opts = {}) {
  const hit = nearestWall(x, y, 0.6);
  if (!hit) return null;
  const L = wallLen(hit.wall);
  const tdef = OPENING_TOOLS[type] || OPENING_TOOLS.door;
  type = tdef.type;
  const def = { w: tdef.w, h: tdef.h, sill: tdef.sill, style: tdef.style };
  const o = { id: uid('o'), wall: hit.wall.id, type, ...def, ...opts };
  if (L < o.w + 0.1) return null;
  o.pos = Math.max(o.w / 2 + 0.05, Math.min(L - o.w / 2 - 0.05, hit.t));
  P.openings.push(o);
  return o;
}

function addItem(type, x, y, rot = 0, extra = {}) {
  const c = BY_TYPE[type];
  const it = { id: uid('i'), type, x: r2(x), y: r2(y), rot, w: c.w, d: c.d, h: c.h, color: c.color, elev: c.elev || 0, ...extra };
  // scara urcă exact până la nivelul de deasupra (înălțimea etajului plus planșeul)
  if ((c.stair || type === 'scara') && !extra.h) it.h = r2(levelTop(P.levels[P.cur]) + (type === 'scara_pod' ? 0 : SLAB));
  P.items.push(it);
  return it;
}

function polyArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length]; a += x1 * y2 - x2 * y1; }
  return Math.abs(a / 2);
}
function polyCenter(pts) {
  let x = 0, y = 0; for (const p of pts) { x += p[0]; y += p[1]; }
  return [x / pts.length, y / pts.length];
}
function inPoly(x, y, pts) {
  let ins = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}

// ================= Șabloane =================
function templateApartament() {
  P = emptyProject(); P.name = t('Apartament 2 camere');
  addRoom(0, 0, 7, 6.5, t('Living și bucătărie'), 'stejar');
  addRoom(7, 0, 11, 4, t('Dormitor'), 'frasin');
  addRoom(7, 4, 11, 6.5, t('Baie'), 'gresie');
  addOpening('door', 7, 3.3); addOpening('door', 7, 5.6, { w: 0.8 });
  addOpening('door', 1.2, 6.5, { w: 1.0 });
  addOpening('window', 3.4, 0, { w: 1.6, h: 1.5, sill: 0.8 });
  addOpening('window', 0, 3.4, { w: 1.4 });
  addOpening('window', 11, 2.0, { w: 1.4 });
  addOpening('window', 11, 5.3, { w: 0.6, h: 0.6, sill: 1.5 });
  // living
  addItem('comoda_tv', 1.4, 0.3, 0);
  addItem('covor', 1.6, 2.3, 0, { w: 2.4, d: 1.8 });
  addItem('masuta', 1.6, 2.2, 0);
  addItem('canapea', 1.6, 3.6, 180);
  addItem('fotoliu', 0.65, 1.8, 270, { color: '#c27a4e' });
  addItem('lampa', 0.4, 4.2);
  addItem('planta', 0.45, 0.45);
  addItem('raft', 3.2, 6.25, 180);
  addItem('tablou', 4.8, 6.42, 180, { w: 0.9, h: 0.6 });
  // bucătărie
  addItem('bucatarie', 5.7, 0.32, 0);
  addItem('frigider', 6.6, 1.2, 270);
  addItem('masa', 5.0, 3.4, 90, { w: 1.6 });
  for (const [x, y, r] of [[4.4, 3.0, 90], [4.4, 3.8, 90], [5.6, 3.0, 270], [5.6, 3.8, 270]]) addItem('scaun', x, y, r);
  addItem('lustra', 5.0, 3.4, 0);
  // dormitor
  addItem('pat', 9.0, 1.12, 0);
  addItem('noptiera', 7.85, 0.3); addItem('noptiera', 10.15, 0.3);
  addItem('tablou', 9.0, 0.08, 0, { w: 1.2, h: 0.5, elev: 1.25, color: '#b9673f' });
  addItem('dulap', 9.9, 3.6, 180);
  addItem('covor', 9.0, 2.75, 0, { w: 1.7, d: 0.9, color: '#9fb0b8' });
  addItem('planta', 10.6, 2.95, 0, { h: 1.0 });
  // baie
  addItem('cada', 10.08, 6.05, 0);
  addItem('wc', 10.6, 4.75, 90);
  addItem('lavoar', 8.5, 4.32, 0);
  P.env.hour = 15;
}

function templateCasa() {
  P = emptyProject(); P.name = t('Casă cu grădină');
  addRoom(0, 0, 7, 8, t('Living'), 'nuc');
  addRoom(7, 0, 11.5, 3.8, t('Bucătărie'), 'marmura');
  addRoom(7, 3.8, 11.5, 8, t('Dormitor'), 'stejar');
  addOpening('door', 3.5, 8, { w: 1.1 });
  addOpening('door', 7, 2.4); addOpening('door', 7, 5.2);
  addOpening('window', 1.6, 8, { w: 1.6, h: 1.8, sill: 0.4 });
  addOpening('window', 5.4, 8, { w: 1.6, h: 1.8, sill: 0.4 });
  addOpening('window', 0, 2.5, { w: 2.0, h: 1.6 });
  addOpening('window', 0, 5.8, { w: 1.4 });
  addOpening('window', 3.5, 0, { w: 2.4, h: 1.6 });
  addOpening('window', 9.25, 0, { w: 1.6 });
  addOpening('window', 11.5, 6, { w: 1.6 });
  addOpening('window', 9.3, 8, { w: 1.4 });
  addItem('canapea', 3.2, 3.6, 0, { w: 2.6, color: '#d8cfc0' });
  addItem('covor', 3.2, 4.8, 0, { w: 2.8, d: 2.0, color: '#7f8f86' });
  addItem('masuta', 3.2, 4.8, 0);
  addItem('fotoliu', 1.4, 4.9, 90, { color: '#4f6d8c' }); addItem('fotoliu', 5.0, 4.9, 270, { color: '#4f6d8c' });
  addItem('comoda_tv', 3.2, 7.7, 180);
  addItem('raft', 0.25, 4.3, 90); addItem('lampa', 1.0, 3.0); addItem('planta', 6.5, 0.5);
  addItem('lustra', 3.2, 4.8, 0);
  addItem('bucatarie', 9.25, 0.32, 0, { w: 3.6 });
  addItem('masa', 9.25, 2.4, 0, { w: 1.4, d: 0.8 });
  for (const [x, y, r] of [[8.85, 1.95, 0], [9.65, 1.95, 0], [8.85, 2.85, 180], [9.65, 2.85, 180]]) addItem('scaun', x, y, r);
  addItem('pat', 9.25, 6.9, 180);
  addItem('noptiera', 8.1, 7.6, 180); addItem('noptiera', 10.4, 7.6, 180);
  addItem('dulap', 10.6, 4.95, 270, { w: 1.8 });
  // grădină
  addItem('piscina', 3.5, 13.5, 90, { w: 3.5, d: 7 });
  addItem('copac', -3.5, -1.5); addItem('copac', 15.5, 11, 0, { w: 3.6, h: 6.5 }); addItem('copac', -4, 12, 0, { w: 2.6, h: 4.5 });
  for (let i = 0; i < 4; i++) addItem('tufis', 0.6 + i * 0.9, 8.9, 0, { w: 0.8, h: 0.6 });
  for (let i = 0; i < 3; i++) addItem('tufis', 8 + i * 1.2, 8.9, 0);
  addItem('masina', 14.5, 3.5, 0);
  P.env.hour = 17.5; P.env.north = 35; P.env.roof = 'doua_ape';
  // fațadă tradițională: soclu din piatră, ancadramente, ușa de la intrare cu panouri, obloane la ferestrele mici
  P.env.soclu = true; P.env.ancadrament = true;
  for (const o of P.openings) { const w = getWall(o.wall); if (!w || !exteriorSide(w)) continue; if (o.type === 'door' && (!o.style || o.style === 'simpla')) o.style = 'clasica'; if (o.type === 'window' && o.w <= 1.3 && (!o.style || o.style === 'normala')) o.style = 'obloane'; }
}

function templateCasaEtaj() {
  P = emptyProject(); P.name = t('Casă cu etaj și grădină');
  // parter
  addRoom(0, 0, 7, 8, t('Living'), 'nuc');
  addRoom(7, 0, 11.5, 3.8, t('Bucătărie'), 'marmura');
  addRoom(7, 3.8, 11.5, 8, t('Hol'), 'gresie');
  addOpening('door', 9.3, 8, { w: 1.1 });
  addOpening('door', 7, 1.9); addOpening('slide', 7, 6.4, { w: 1.6 });
  addOpening('slide', 3.5, 8, { w: 2.4 });
  addOpening('window', 0, 2.5, { w: 2.0, h: 1.6 }); addOpening('window', 0, 5.8, { w: 1.4 });
  addOpening('window', 3.5, 0, { w: 2.4, h: 1.6 }); addOpening('window', 9.25, 0, { w: 1.6 });
  addOpening('window', 11.5, 2.0, { w: 1.4 });
  addItem('canapea', 3.2, 3.4, 0, { w: 2.6, color: '#d8cfc0' });
  addItem('covor', 3.2, 4.6, 0, { w: 2.8, d: 2.0, color: '#7f8f86' }); addItem('masuta', 3.2, 4.6, 0);
  addItem('fotoliu', 1.4, 4.7, 90, { color: '#4f6d8c' }); addItem('comoda_tv', 3.2, 0.3, 0);
  addItem('lampa', 0.6, 3.0); addItem('planta', 6.5, 0.5); addItem('lustra', 3.2, 4.6, 0);
  addItem('bucatarie', 9.25, 0.32, 0, { w: 3.6 }); addItem('masa', 9.25, 2.4, 0, { w: 1.4, d: 0.8 });
  for (const [x, y, r] of [[8.85, 1.95, 0], [9.65, 1.95, 0], [8.85, 2.85, 180], [9.65, 2.85, 180]]) addItem('scaun', x, y, r);
  addItem('scara_l', 10.35, 5.0, 0, { w: 2.0, d: 2.2 });
  // grădina
  P.zones.push({ id: uid('z'), type: 'terasa', pts: [[0.5, 8.15], [6.5, 8.15], [6.5, 10.6], [0.5, 10.6]] });
  P.zones.push({ id: uid('z'), type: 'flori', pts: [[-1.6, 0.5], [-0.6, 0.5], [-0.6, 7.5], [-1.6, 7.5]] });
  P.zones.push({ id: uid('z'), type: 'apa', pts: [[1.5, 13.2], [5.5, 13.2], [5.5, 15.6], [1.5, 15.6]] });
  P.zones.push({ id: uid('z'), type: 'pietris', pts: [[12.6, 0], [16.6, 0], [16.6, 8.4], [12.6, 8.4]] });
  P.paths.push({ id: uid('a'), pts: [[9.3, 8.3], [9.3, 12], [5.8, 14.4]], w: 1.2, mat: 'pavele' });
  P.paths.push({ id: uid('a'), pts: [[9.9, 8.6], [14.6, 8.6]], w: 1.0, mat: 'dale' });
  addItem('masina', 14.6, 3.8, 0);
  addItem('copac', -4, -1.5); addItem('brad', 17.5, 13.5); addItem('pom', -3.6, 11.5); addItem('pom', 12.5, 15.5);
  addItem('gard_viu', 9, 17.2, 0, { w: 8 }); addItem('gard', 1, 17.2, 0, { w: 8 });
  addItem('pergola', 3.5, 9.4, 0, { w: 4.5, d: 2.2 }); addItem('banca', 8, 14.6, 180);
  addItem('felinar', 10.3, 11.6); addItem('felinar', -0.6, 9.2);
  for (const y of [9.4, 10.6]) addItem('bolard', 8.4, y);
  addItem('ghiveci', 8.4, 8.5); addItem('ghiveci', 10.25, 8.5); addItem('spot', 0.5, 12.6); addItem('spot', 6.4, 12.6);
  // etajul 1
  addLevel0Copy();
  P.rooms = []; P.walls = []; P.openings = [];
  addRoom(0, 0, 7, 4.2, t('Dormitor'), 'stejar'); addRoom(0, 4.2, 7, 8, t('Dormitor 2'), 'frasin');
  addRoom(7, 0, 11.5, 3.8, t('Baie'), 'gresie'); addRoom(7, 3.8, 11.5, 8, t('Hol'), 'stejar');
  addOpening('door', 7, 2.0, { w: 0.8 }); addOpening('door', 7, 5.6); addOpening('door', 7.6, 3.8);
  addOpening('window', 3.5, 0, { w: 1.8 }); addOpening('window', 0, 2.1, { w: 1.4 }); addOpening('window', 0, 6.1, { w: 1.4 });
  addOpening('balcony', 2.0, 8); addOpening('window', 5.0, 8, { w: 1.6 }); addOpening('window', 9.25, 0, { w: 0.8, h: 0.8, sill: 1.4 }); addOpening('window', 9.3, 8, { w: 1.4 });
  addItem('pat', 3.5, 1.2, 0); addItem('noptiera', 2.3, 0.3); addItem('noptiera', 4.7, 0.3); addItem('dulap', 6.6, 2.4, 270, { w: 1.8 });
  addItem('pat', 2.0, 6.7, 180, { w: 1.4 }); addItem('birou', 5.5, 4.55, 0);
  addItem('cada', 8.0, 0.4, 0); addItem('wc', 11.1, 1.2, 270); addItem('lavoar', 10.2, 3.5, 180);
  P.cur = 0; P.env.hour = 17.5; P.env.north = 35; P.env.roof = 'doua_ape'; P.env.allLevels = true;
}
// adaugă un nivel gol deasupra (folosit de șablon înainte de a desena etajul)
function addLevel0Copy() { P.levels.push(newLevel(levelName(P.levels.length))); P.cur = P.levels.length - 1; }
// o pardoseală fără pereți (galerii și holuri deschise)
function floorOnly(x1, y1, x2, y2, name, floor) { const r = { id: uid('r'), name, pts: [[x1, y1], [x2, y1], [x2, y2], [x1, y2]], floor }; P.rooms.push(r); return r; }
const setWallH = (h) => { for (const w of P.walls) w.h = h; };
// gard pe o linie, din bucăți de cel mult „max” metri, cu goluri pentru porți: gaps = [[centru, lățime]]
function fenceLine(type, x1, y1, x2, y2, gaps = [], max = 3) {
  const L = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / L, uy = (y2 - y1) / L, rot = Math.round(Math.atan2(uy, ux) / DEG);
  let segs = [[0, L]];
  // golurile se dau prin coordonata porții (x pe o linie orizontală, y pe una verticală), aici devin distanțe de la capăt
  gaps = gaps.map(([c, w]) => [Math.abs(ux) >= Math.abs(uy) ? (c - x1) / ux : (c - y1) / uy, w]);
  for (const [c, w] of gaps) segs = segs.flatMap(([a, b]) => (c + w / 2 <= a || c - w / 2 >= b ? [[a, b]] : [[a, c - w / 2], [c + w / 2, b]]).filter(([p, q]) => q - p > 0.3));
  for (const [a, b] of segs) { const n = Math.ceil((b - a) / max), sw = (b - a) / n; for (let i = 0; i < n; i++) { const m = a + (i + 0.5) * sw; addItem(type, x1 + ux * m, y1 + uy * m, rot, { w: r2(sw) }); } }
}

function templateCasaMica() {
  P = emptyProject(); P.name = t('Casă mică');
  addRoom(0, 0, 5, 7, t('Living cu bucătărie'), 'stejar');
  addRoom(5, 0, 8.5, 4, t('Dormitor'), 'frasin');
  addRoom(5, 4, 8.5, 7, t('Baie'), 'gresie');
  addOpening('door', 2.6, 7, { w: 1.0 }); addOpening('door', 5, 2.0, { w: 0.8 }); addOpening('door', 5, 5.6, { w: 0.8 });
  addOpening('window', 1.0, 7, { w: 1.2 }); addOpening('window', 0, 3.5, { w: 1.6 }); addOpening('window', 2.5, 0, { w: 1.8 });
  addOpening('window', 6.75, 0, { w: 1.4 }); addOpening('window', 8.5, 5.5, { w: 0.6, h: 0.6, sill: 1.5 });
  addItem('bucatarie', 0.32, 4.4, 90, { w: 2.8 }); addItem('masa', 2.6, 4.6, 0, { w: 1.2, d: 0.8 });
  for (const [x, y, r] of [[2.25, 4.15, 0], [2.95, 4.15, 0], [2.25, 5.05, 180], [2.95, 5.05, 180]]) addItem('scaun', x, y, r);
  addItem('canapea', 2.6, 1.6, 180, { w: 2.2, color: '#b9a88c' }); addItem('comoda_tv', 2.6, 0.3, 0); addItem('lustra', 2.6, 4.6);
  addItem('pat', 6.75, 1.25, 0, { w: 1.6 }); addItem('dulap', 8.2, 2.8, 270, { w: 1.4 });
  addItem('dus', 7.95, 6.45, 0); addItem('wc', 5.45, 6.6, 0); addItem('lavoar', 6.6, 6.75, 180);
  addItem('aplica', 1.8, 7.1, 0); addItem('aplica', 3.4, 7.1, 0);
  P.paths.push({ id: uid('a'), pts: [[2.6, 7.2], [2.6, 12]], w: 1.2, mat: 'dale' });
  P.zones.push({ id: uid('z'), type: 'flori', pts: [[3.6, 7.3], [8.5, 7.3], [8.5, 8.3], [3.6, 8.3]] });
  fenceLine('gard', -3, 12, 11.5, 12, [[2.6, 1.1]]); addItem('poarta', 2.6, 12, 0, { color: '#6b4a2f', color2: '#c9c2b4' });
  addItem('copac', -2, 3); addItem('pom', 10, 9); addItem('tufis', 9.6, 1.5); addItem('felinar', 1.6, 11.2); addItem('banca', 6.5, 10.2, 180);
  P.env.hour = 17; P.env.north = 20; P.env.roof = 'doua_ape'; P.env.roofColor = '#8a3f2c'; P.env.wallColor = '#efe6d6';
  // fațadă tradițională: soclu din piatră, ancadramente, ușa de la intrare cu panouri, obloane la ferestrele mici
  P.env.soclu = true; P.env.ancadrament = true;
  for (const o of P.openings) { const w = getWall(o.wall); if (!w || !exteriorSide(w)) continue; if (o.type === 'door' && (!o.style || o.style === 'simpla')) o.style = 'clasica'; if (o.type === 'window' && o.w <= 1.3 && (!o.style || o.style === 'normala')) o.style = 'obloane'; }
}

function templateCasaFamilie() {
  P = emptyProject(); P.name = t('Casă de familie cu 3 dormitoare și garaj');
  addRoom(0, 0, 6, 5.5, t('Living'), 'stejar'); addRoom(6, 0, 10, 5.5, t('Bucătărie'), 'gresie');
  addRoom(0, 5.5, 3.6, 9.5, t('Dormitor'), 'frasin'); addRoom(3.6, 5.5, 6.8, 9.5, t('Dormitor copii'), 'frasin'); addRoom(6.8, 5.5, 10, 9.5, t('Dormitor'), 'frasin');
  addRoom(10, 0, 14, 5.5, t('Baie'), 'gresie'); addRoom(10, 5.5, 14, 9.5, t('Birou'), 'stejar');
  addOpening('door', 3, 0, { w: 1.1 }); addOpening('door', 6, 2.6, { w: 1.0 }); addOpening('door', 2, 5.5, { w: 0.9 }); addOpening('door', 5.2, 5.5, { w: 0.9 }); addOpening('door', 8.4, 5.5, { w: 0.9 }); addOpening('door', 10, 3, { w: 0.8 });
  addOpening('window', 0, 2.7, { w: 1.8 }); addOpening('window', 4.2, 0, { w: 1.6 }); addOpening('window', 8, 0, { w: 1.4 }); addOpening('window', 1.8, 9.5, { w: 1.4 }); addOpening('window', 5.2, 9.5, { w: 1.4 }); addOpening('window', 8.4, 9.5, { w: 1.4 }); addOpening('window', 14, 7.5, { w: 1.4 });
  addItem('canapea', 3, 3.6, 180, { w: 2.4, color: '#a8a095' }); addItem('comoda_tv', 3, 0.3, 0); addItem('covor', 3, 2.2, 0, { w: 2.6, d: 1.8, color: '#c9c2b4' }); addItem('masuta', 3, 2.4);
  addItem('bucatarie', 8, 0.32, 0, { w: 3.4 }); addItem('masa', 8, 3.6, 0, { w: 1.4, d: 0.9 }); for (const [x, y, r] of [[7.4, 3.0, 0], [8.6, 3.0, 0], [7.4, 4.2, 180], [8.6, 4.2, 180]]) addItem('scaun', x, y, r);
  addItem('pat', 1.8, 7.4, 0, { w: 1.6 }); addItem('pat', 5.2, 7.4, 0, { w: 1.0 }); addItem('pat', 8.4, 7.4, 0, { w: 1.6 }); addItem('dulap', 0.35, 8.6, 90, { w: 1.2 });
  addItem('dus', 13.3, 4.7, 0); addItem('wc', 10.5, 5.0, 0); addItem('lavoar', 12.0, 5.2, 180); addItem('birou', 12, 9.1, 180);
  addItem('lustra', 3, 2.7); addItem('lustra', 8, 2.7);
  P.paths.push({ id: uid('a'), pts: [[3, -0.3], [3, -6]], w: 1.2, mat: 'pavele' }); P.zones.push({ id: uid('z'), type: 'gazon', pts: [[-4, -8], [18, -8], [18, -0.4], [-4, -0.4]] });
  P.zones.push({ id: uid('z'), type: 'flori', pts: [[5, -1.4], [10, -1.4], [10, -0.4], [5, -0.4]] });
  fenceLine('gard_forjat', -4, -8, 18, -8, [[3, 1.6]]); fenceLine('gard_forjat', -4, -8, -4, 10); fenceLine('gard_forjat', 18, -8, 18, 10);
  addItem('copac', -2, -3); addItem('copac', 16, -4); addItem('tufis', 1.4, -0.9); addItem('felinar', 1.8, -2); addItem('felinar', 4.2, -2);
  P.env.hour = 17; P.env.roof = 'patru_ape'; P.env.roofColor = '#6b3b2e'; P.env.wallColor = '#f0e8da'; P.env.soclu = true;
}
function templateCasaScandinava() {
  P = emptyProject(); P.name = t('Casă scandinavă cu terasă din lemn');
  addRoom(0, 0, 8, 6, t('Living și bucătărie'), 'frasin'); addRoom(8, 0, 12, 3, t('Baie'), 'gresie'); addRoom(8, 3, 12, 6, t('Dormitor'), 'frasin'); addRoom(0, 6, 4, 9, t('Dormitor'), 'frasin'); addRoom(4, 6, 8, 9, t('Cămară și intrare'), 'gresie');
  addOpening('door', 6, 6, { w: 1.1 }); addOpening('slide', 3, 0, { w: 3.0, h: 2.4 }); addOpening('door', 8, 4.5, { w: 0.9 }); addOpening('door', 8, 1.5, { w: 0.8 }); addOpening('door', 2, 6, { w: 0.9 });
  addOpening('window', 0, 3, { w: 2.0 }); addOpening('window', 12, 4.5, { w: 1.6 }); addOpening('window', 2, 9, { w: 1.6 }); addOpening('window', 6.5, 0, { w: 1.6 });
  addItem('canapea', 3, 3.6, 180, { w: 2.4, color: '#c9c2b4' }); addItem('covor', 3, 2.4, 0, { w: 2.8, d: 2, color: '#e3dccf' }); addItem('masuta', 3, 2.4); addItem('semineu', 0.4, 4.6, 90);
  addItem('bucatarie', 6.5, 0.32, 0, { w: 2.6 }); addItem('insula', 6.2, 2.4, 0, { w: 1.8 }); addItem('masa', 5.4, 4.4, 0, { w: 1.6, d: 0.9 });
  for (const [x, y, r] of [[4.8, 3.9, 0], [6.0, 3.9, 0], [4.8, 4.9, 180], [6.0, 4.9, 180]]) addItem('scaun', x, y, r);
  addItem('pat', 10, 4.6, 0, { w: 1.6 }); addItem('pat', 2, 7.6, 0, { w: 1.6 }); addItem('dus', 11.3, 1.3, 0); addItem('wc', 8.5, 0.6, 0); addItem('lavoar', 9.8, 0.4, 0);
  P.zones.push({ id: uid('z'), type: 'terasa', pts: [[0, -3.4], [8, -3.4], [8, -0.2], [0, -0.2]] }); P.zones.push({ id: uid('z'), type: 'gazon', pts: [[-5, -9], [17, -9], [17, -3.4], [-5, -3.4]] });
  P.paths.push({ id: uid('a'), pts: [[6, 9.2], [6, 13]], w: 1.2, mat: 'pasi' });
  addItem('masa_gradina', 3.5, -1.8); addItem('lounge', 6.5, -1.8, 180, { w: 1.8 }); addItem('copac', -3, -6); addItem('pom', 15, -6); addItem('felinar', 4.5, 11);
  P.env.hour = 18; P.env.roof = 'doua_ape'; P.env.roofColor = '#2e3135'; P.env.wallColor = '#e8e4da';
}
function templateCasaCompacta() {
  P = emptyProject(); P.name = t('Casă compactă modernă');
  addRoom(0, 0, 7, 5, t('Living și bucătărie'), 'beton'); addRoom(7, 0, 10, 2.5, t('Baie'), 'gresie'); addRoom(7, 2.5, 10, 5, t('Dormitor'), 'stejar'); addRoom(0, 5, 10, 7, t('Terasă acoperită / garaj'), 'beton');
  addOpening('slide', 3.5, 0, { w: 3.2, h: 2.5 }); addOpening('door', 5, 5, { w: 1.1 }); addOpening('door', 7, 1.2, { w: 0.8 }); addOpening('door', 7, 3.7, { w: 0.9 }); addOpening('window', 10, 3.7, { w: 1.6, h: 1.4 }); addOpening('window', 0, 2.5, { w: 2.0, h: 2.0, sill: 0.4 });
  for (const o of P.openings) o.frame = 'antracit';
  addItem('canapea', 2.6, 3.8, 180, { w: 2.6, color: '#d9d4ca' }); addItem('covor', 2.6, 2.6, 0, { w: 2.8, d: 2, color: '#8f8a80' }); addItem('comoda_tv', 0.3, 2.6, 90);
  addItem('bucatarie', 5.5, 0.32, 0, { w: 2.8 }); addItem('masa', 5.6, 3.0, 0, { w: 1.4, d: 0.9 }); for (const [x, y, r] of [[5.0, 2.5, 0], [6.2, 2.5, 0], [5.0, 3.5, 180], [6.2, 3.5, 180]]) addItem('scaun', x, y, r);
  addItem('pat', 8.6, 3.8, 0, { w: 1.6 }); addItem('dus', 9.3, 0.9, 0); addItem('wc', 7.5, 0.5, 0); addItem('lavoar', 8.5, 0.4, 0);
  P.paths.push({ id: uid('a'), pts: [[5, 7.2], [5, 12]], w: 1.4, mat: 'dale' }); P.zones.push({ id: uid('z'), type: 'pietris', pts: [[-3, 7.4], [13, 7.4], [13, 9], [-3, 9]] });
  addItem('copac', -2, 8.5); addItem('tufis', 11.5, 8.5); addItem('banda_led', 5, 12); fenceLine('gard_beton', -4, 13, 14, 13, [[5, 1.6]]);
  P.env.hour = 19; P.env.roof = 'plat_streasina'; P.env.roofColor = '#3a3c40'; P.env.wallColor = '#ece9e2';
}
function templateCasaVacanta() {
  P = emptyProject(); P.name = t('Casă de vacanță cu foișor și piscină');
  addRoom(0, 0, 6, 5, t('Living'), 'stejar'); addRoom(6, 0, 9, 2.5, t('Bucătărie'), 'gresie'); addRoom(6, 2.5, 9, 5, t('Baie'), 'gresie'); addRoom(0, 5, 4.5, 8.5, t('Dormitor'), 'frasin'); addRoom(4.5, 5, 9, 8.5, t('Dormitor'), 'frasin');
  addOpening('door', 3, 0, { w: 1.1 }); addOpening('slide', 3, 5, { w: 2.4, h: 2.4 }); addOpening('door', 6, 1.2, { w: 0.9 }); addOpening('door', 6, 3.7, { w: 0.8 }); addOpening('door', 2, 5, { w: 0.9 }); addOpening('door', 6.5, 5, { w: 0.9 });
  addOpening('window', 0, 2.5, { w: 1.8 }); addOpening('window', 9, 1.2, { w: 1.2 }); addOpening('window', 2, 8.5, { w: 1.4 }); addOpening('window', 7, 8.5, { w: 1.4 });
  addItem('canapea', 3, 3.4, 180, { w: 2.4, color: '#b9a88c' }); addItem('comoda_tv', 3, 0.3, 0); addItem('bucatarie', 7.7, 0.32, 0, { w: 2.4 }); addItem('pat', 2.2, 7.0, 0, { w: 1.6 }); addItem('pat', 6.7, 7.0, 0, { w: 1.6 });
  addItem('dus', 8.4, 3.2, 0); addItem('wc', 6.5, 4.5, 0);
  P.zones.push({ id: uid('z'), type: 'terasa', pts: [[0, 8.7], [9, 8.7], [9, 11.5], [0, 11.5]] }); P.zones.push({ id: uid('z'), type: 'gazon', pts: [[-5, -4], [20, -4], [20, 20], [-5, 20]] });
  addItem('piscina_ovala', 14, 6, 0, { w: 6, d: 3.4 }); addItem('sezlong', 11, 10, 0); addItem('sezlong', 12.2, 10, 0); addItem('foisor', 14, 13.5); addItem('copac_palmier', 12, 2); addItem('copac_palmier', 17, 10);
  P.paths.push({ id: uid('a'), pts: [[3, -0.3], [3, -4]], w: 1.2, mat: 'piatra' }); addItem('alee_solar_globuri', 3, -2, 90);
  P.env.hour = 17; P.env.roof = 'patru_ape_jos'; P.env.roofColor = '#8a3f2c'; P.env.wallColor = '#f4ede0';
}
function templateCasaModerna() {
  P = emptyProject(); P.name = t('Casă modernă cu acoperiș plat');
  addRoom(0, 0, 9, 9, t('Living și dining'), 'beton');
  addRoom(9, 0, 14, 4.5, t('Bucătărie'), 'marmura'); addRoom(9, 4.5, 14, 9, t('Birou'), 'stejar');
  addOpening('slide', 2.5, 9, { w: 3.2, h: 2.5 }); addOpening('slide', 6.6, 9, { w: 3.0, h: 2.5 });
  addOpening('door', 11.5, 9, { w: 1.1 }); addOpening('door', 9, 2.2, { w: 1.2 }); addOpening('door', 9, 6.0);
  addOpening('window', 0, 4.5, { w: 3.0, h: 2.2, sill: 0.3 }); addOpening('window', 4.5, 0, { w: 4.0, h: 1.2, sill: 1.2 });
  addOpening('window', 11.5, 0, { w: 2.4, h: 1.0, sill: 1.1 }); addOpening('window', 14, 6.8, { w: 1.8, h: 2.0, sill: 0.5 });
  for (const o of P.openings) o.frame = 'antracit';
  addItem('canapea', 3.0, 5.2, 180, { w: 3.0, color: '#d9d4ca' }); addItem('covor', 3.0, 4.0, 0, { w: 3.2, d: 2.2, color: '#8f8a80' });
  addItem('masuta', 3.0, 4.0); addItem('fotoliu', 1.0, 3.8, 90, { color: '#7a5a3c' }); addItem('comoda_tv', 3.0, 0.3, 0, { w: 2.4 });
  addItem('masa', 6.9, 2.4, 90, { w: 2.0, d: 0.95 });
  for (const [x, y, r] of [[6.45, 1.8, 90], [6.45, 2.4, 90], [6.45, 3.0, 90], [7.35, 1.8, 270], [7.35, 2.4, 270], [7.35, 3.0, 270]]) addItem('scaun', x, y, r);
  addItem('candelabru', 6.9, 2.4, 0, { w: 0.9, h: 0.9, elev: 1.75 }); addItem('planta', 0.5, 8.4); addItem('semineu', 0.4, 7.3, 90);
  addItem('bucatarie', 11.5, 0.32, 0, { w: 4.2 }); addItem('insula', 11.5, 2.5, 0, { w: 2.2 });
  addItem('birou', 11.5, 8.3, 180); addItem('raft', 13.75, 6.6, 270); addItem('scara_plutitoare', 8.4, 6.2, 180);
  for (const [x, y] of [[2, 2], [4, 2], [2, 7], [4, 7], [11.5, 1.6]]) addItem('spot_tavan', x, y);
  // grădina
  addItem('piscina', 7, 14.3, 90, { w: 3.2, d: 9 });
  P.zones.push({ id: uid('z'), type: 'terasa', pts: [[0, 9.2], [14, 9.2], [14, 12.2], [0, 12.2]] });
  P.zones.push({ id: uid('z'), type: 'gazon', pts: [[-4, 16.4], [18, 16.4], [18, 20], [-4, 20]] });
  P.paths.push({ id: uid('a'), pts: [[11.5, 12.3], [16.5, 12.3], [16.5, 20.5]], w: 1.4, mat: 'beton' });
  for (const x of [0.6, 13.4]) addItem('aplica', x, 9.1, 0);
  for (const x of [1, 4, 10, 13]) addItem('spot', x, 15.8);
  addItem('balustrada', 2.5, 16.15, 0, { w: 4.5 }); addItem('balustrada', 11.5, 16.15, 0, { w: 4.5 });
  fenceLine('gard_zidarie', -5, 21, 20, 21, [[16.5, 1.1]], 5); addItem('poarta', 16.5, 21, 0); addItem('stalp_lampa', 15.6, 21.4); addItem('stalp_lampa', 17.4, 21.4);
  addItem('copac', -3, 2); addItem('copac', 18, 3, 0, { w: 3.4, h: 6 }); addItem('ghiveci', 0.5, 9.6); addItem('ghiveci', 9.4, 9.6);
  // etaj
  addLevel0Copy();
  addRoom(0, 0, 5, 4.5, t('Dormitor'), 'stejar'); addRoom(0, 4.5, 5, 9, t('Dormitor matrimonial'), 'stejar');
  addRoom(5, 0, 9, 4.5, t('Baie'), 'marmura'); addRoom(5, 4.5, 9, 9, t('Hol'), 'stejar'); addRoom(9, 0, 14, 9, t('Dormitor 2'), 'frasin');
  addOpening('door', 5, 2.4, { w: 0.8 }); addOpening('door', 5, 6.0); addOpening('door', 7.0, 4.5, { w: 0.8 }); addOpening('door', 9, 6.0);
  addOpening('balcony', 2.5, 9, { w: 2.8, h: 2.4 }); addOpening('window', 0, 2.2, { w: 1.6 }); addOpening('window', 11.5, 9, { w: 3.0, h: 2.2, sill: 0.3 });
  addOpening('window', 11.5, 0, { w: 2.0 }); addOpening('window', 7, 0, { w: 1.4, h: 0.8, sill: 1.4 }); addOpening('window', 7, 9, { w: 1.6 });
  for (const o of P.openings) o.frame = 'antracit';
  addItem('balcon', 2.5, 9.85, 0, { w: 4.2, d: 1.6 });
  addItem('pat', 2.5, 7.7, 180); addItem('noptiera', 1.3, 8.5, 180); addItem('noptiera', 3.7, 8.5, 180);
  addItem('pat', 2.5, 1.2, 0, { w: 1.4 }); addItem('pat', 11.5, 4.5, 90); addItem('dulap', 13.7, 1.5, 270, { w: 2 });
  addItem('cada', 6.0, 0.4, 0); addItem('dus', 8.45, 0.55, 0); addItem('wc', 8.6, 2.6, 270); addItem('lavoar', 7.0, 4.15, 180, { w: 1.2 });
  P.cur = 0; P.env.hour = 16.5; P.env.north = 25; P.env.roof = 'plat'; P.env.wallColor = '#f2f1ee'; P.env.allLevels = true;
}

function templateVila() {
  P = emptyProject(); P.name = t('Vilă cu hol de onoare');
  // parter: aripa stângă, holul central dublu înalt, aripa dreaptă
  addRoom(0, 0, 7, 5, t('Bucătărie'), 'marmura'); addRoom(0, 5, 7, 14, t('Salon'), 'nuc');
  addRoom(7, 0, 15, 14, t('Hol de onoare'), 'marmura');
  addRoom(15, 0, 22, 6, t('Birou'), 'nuc'); addRoom(15, 6, 22, 14, t('Garaj'), 'beton');
  setWallH(3.2);
  addOpening('door2', 11, 14, { w: 2.0, h: 2.6 }); addOpening('window', 8.5, 14, { w: 1.4, h: 2.4, sill: 0.3 }); addOpening('window', 13.5, 14, { w: 1.4, h: 2.4, sill: 0.3 });
  addOpening('door2', 7, 9.5, { w: 2.2, h: 2.6 }); addOpening('door', 7, 2.5, { w: 1.0 }); addOpening('door2', 15, 3.0, { w: 1.6 }); addOpening('door', 15, 10, { w: 1.0 });
  addOpening('slide', 3.5, 14, { w: 3.6, h: 2.6 }); addOpening('window', 0, 9.5, { w: 2.4, h: 2.4, sill: 0.4 }); addOpening('window', 3.5, 0, { w: 2.4 });
  addOpening('window', 18.5, 0, { w: 2.4 }); addOpening('window', 22, 3, { w: 1.8 }); addOpening('slide', 18.5, 14, { w: 3.4, h: 2.4 });
  addOpening('window', 11, 0, { w: 2.0, h: 2.2, sill: 0.6 });
  for (const o of P.openings) o.frame = 'antracit';
  // holul: scara dublă, scara rulantă, lift, candelabru, coloane
  addItem('scara_imperiala', 11, 3.0, 0, { color: '#efece6' });
  addItem('scara_rulanta', 14.25, 5.0, 0, { w: 1.3, d: 6.2 });
  addItem('lift', 7.75, 1.4, 0, { w: 1.4, d: 1.4 });
  addItem('candelabru', 11, 11, 0, { w: 1.6, h: 1.5, elev: 4.7 });
  for (const x of [7.6, 14.4]) for (const y of [8.4, 13.4]) addItem('coloana_decor', x, y, 0, { h: 3.2 });
  addItem('covor', 11, 11.2, 0, { w: 3.6, d: 2.4, color: '#7a2f2f' }); addItem('planta', 8.0, 12.6); addItem('planta', 14.0, 12.6);
  // salon și bucătărie
  addItem('canapea', 3.5, 9.0, 0, { w: 3.2, color: '#e3dccd' }); addItem('canapea', 1.0, 11.0, 90, { w: 2.4, color: '#e3dccd' });
  addItem('covor', 3.5, 10.6, 0, { w: 3.6, d: 2.6, color: '#8c7c68' }); addItem('masuta', 3.5, 10.6); addItem('fotoliu', 5.9, 10.6, 270, { color: '#5a3f2f' });
  addItem('semineu', 3.5, 5.35, 0); addItem('candelabru', 3.5, 10.6, 0, { w: 1.0, h: 1.0, elev: 2.0 }); addItem('lampa', 0.6, 13.4);
  addItem('bucatarie', 3.5, 0.32, 0, { w: 6.2 }); addItem('insula', 3.5, 2.6, 0, { w: 2.6 }); addItem('frigider', 0.45, 3.6, 90);
  // birou și garaj
  addItem('birou', 18.5, 1.6, 180); addItem('scaun', 18.5, 0.9, 0); addItem('raft', 21.75, 3.0, 270); addItem('raft', 15.3, 1.0, 90);
  addItem('masina', 17.2, 10.0, 0); addItem('masina', 20.0, 10.0, 0, { color: '#1f2a36' });
  // grădina din față: alee, fântână, piscină, porți și gard
  P.paths.push({ id: uid('a'), pts: [[18.5, 14.2], [18.5, 23]], w: 4, mat: 'pavele' });
  P.paths.push({ id: uid('a'), pts: [[11, 14.6], [11, 23]], w: 2.2, mat: 'piatra' });
  P.zones.push({ id: uid('z'), type: 'terasa', pts: [[-0.5, 14.3], [7, 14.3], [7, 16.4], [-0.5, 16.4]] });
  P.zones.push({ id: uid('z'), type: 'flori', pts: [[7.6, 15.2], [9.6, 15.2], [9.6, 21.5], [7.6, 21.5]] });
  addItem('piscina', 2.5, 19.2, 90, { w: 3.5, d: 8 });
  addItem('fantana', 14.3, 18.6, 0, { w: 2.4 });
  for (const x of [9.3, 12.7]) addItem('coloana_decor', x, 14.6, 0, { h: 3.2 });
  fenceLine('gard_zidarie', -6, 24, 28, 24, [[11, 1.4], [18.5, 4.4]], 4);
  addItem('poarta', 11, 24, 0, { w: 1.4, h: 1.9 }); addItem('poarta_auto', 18.5, 24, 0, { w: 4.6, h: 1.9 });
  for (const x of [9.7, 12.3, 15.9, 21.1]) addItem('stalp_lampa', x, 24.5);
  fenceLine('gard_metalic', -6, -6, -6, 24, [], 3); fenceLine('gard_metalic', 28, -6, 28, 24, [], 3); fenceLine('gard_viu', -6, -6, 28, -6, [], 6);
  for (const x of [0.6, 6.4, 7.6, 14.4, 15.6, 21.4]) addItem('aplica', x, 14.1, 0);
  for (const y of [16, 19, 22]) { addItem('felinar', 16.0, y); addItem('felinar', 21.0, y); }
  for (const x of [9.4, 12.6]) addItem('spot', x, 15.2);
  addItem('copac', -3.5, 1, 0, { w: 4, h: 7 }); addItem('copac', 25, 2, 0, { w: 4, h: 7 }); addItem('brad', -3.5, 20); addItem('brad', 25.5, 20);
  addItem('pom', 25, 11); addItem('pergola', 3.5, -3.2, 0, { w: 5, d: 3 }); addItem('banca', 14.3, 21.3, 180);
  // etaj: galerie peste hol, golul dublu înalt de la intrare rămâne deschis
  addLevel0Copy();
  addRoom(0, 0, 4, 6, t('Baie'), 'marmura'); addRoom(4, 0, 7, 6, t('Dressing'), 'stejar'); addRoom(0, 6, 7, 14, t('Dormitor matrimonial'), 'nuc');
  addRoom(15, 0, 22, 7, t('Dormitor 2'), 'stejar'); addRoom(15, 7, 22, 14, t('Dormitor 3'), 'stejar');
  addWall(7, 0, 15, 0); addWall(7, 14, 15, 14);
  floorOnly(7, 0, 15, 8, t('Galerie'), 'marmura');
  setWallH(3.2);
  addOpening('door', 7, 3.0); addOpening('door', 7, 7.2); addOpening('door', 15, 3.5); addOpening('door', 15, 7.6); addOpening('door', 4, 3.0, { w: 0.8 });
  addOpening('window', 11, 14, { w: 5.0, h: 2.6, sill: 0.3 }); addOpening('window', 11, 0, { w: 2.0, h: 2.2, sill: 0.6 });
  addOpening('balcony', 3.5, 14, { w: 2.4, h: 2.4 }); addOpening('balcony', 18.5, 14, { w: 2.4, h: 2.4 });
  addOpening('window', 2, 0, { w: 1.2 }); addOpening('window', 0, 10, { w: 1.8 }); addOpening('window', 18.5, 0, { w: 2 }); addOpening('window', 22, 10.5, { w: 1.8 });
  for (const o of P.openings) o.frame = 'antracit';
  addItem('balustrada', 11, 8.0, 0, { w: 7.9 });
  addItem('balcon', 3.5, 14.8, 0, { w: 4.4, d: 1.5 }); addItem('balcon', 18.5, 14.8, 0, { w: 4.4, d: 1.5 });
  addItem('pat', 3.5, 9.5, 0, { w: 2.0 }); addItem('noptiera', 2.1, 6.3); addItem('noptiera', 4.9, 6.3); addItem('fotoliu', 1.0, 12.8, 45);
  addItem('cada', 1.0, 3.0, 90); addItem('dus', 3.45, 0.55, 0); addItem('wc', 0.4, 5.3, 90); addItem('lavoar', 2.0, 5.65, 180, { w: 1.4 });
  addItem('dulap', 5.5, 0.35, 0, { w: 2.4 }); addItem('dulap', 6.65, 4.0, 270, { w: 1.8 });
  addItem('pat', 18.5, 1.3, 0); addItem('pat', 18.5, 12.6, 180); addItem('dulap', 21.7, 4.0, 270); addItem('birou', 21.5, 9.0, 270);
  P.cur = 0; P.env.hour = 16; P.env.north = 30; P.env.roof = 'patru_ape'; P.env.roofColor = '#3b3e44'; P.env.wallColor = '#efe8dc'; P.env.allLevels = true;
}

function templateBloc() {
  P = emptyProject(); P.name = t('Bloc de locuințe P+3');
  // fiecare etaj: două apartamente, la mijloc casa scării cu scară și lift
  const flat = (mx, li) => {
    const X = (x) => (mx ? 24 - x : x), R = (a, b, c, d, n, f) => addRoom(X(a), b, X(c), d, n, f);
    R(0, 0, 6, 6, t('Dormitor'), 'stejar'); R(0, 6, 6, 12, t('Living'), 'stejar'); R(6, 6, 10.5, 12, t('Bucătărie'), 'gresie');
    R(6, 0, 10.5, 3, t('Baie'), 'gresie'); R(6, 3, 10.5, 6, t('Hol'), 'stejar');
    addOpening('door', X(10.5), 4.5, { w: 1.0 }); addOpening('door', X(6), 4.5, { w: 0.8 }); addOpening('door', X(8.25), 3, { w: 0.8 }); addOpening('door', X(8.25), 6, { w: 1.0 });
    addOpening('window', X(3), 0, { w: 1.6 }); addOpening('window', X(0), 3, { w: 1.2 }); addOpening('window', X(0), 9, { w: 1.6 }); addOpening('window', X(8.25), 12, { w: 1.4 });
    if (li) { addOpening('balcony', X(3), 12, { w: 2.0, h: 2.2 }); addItem('balcon', X(3), 12.75, 0, { w: 4.2, d: 1.3 }); }
    else addOpening('window', X(3), 12, { w: 2.0, h: 1.6 });
    addItem('pat', X(3), 1.15, 0, { w: 1.6 }); addItem('dulap', X(mx ? 5.65 : 0.35), 4.2, mx ? 270 : 90, { w: 1.6 });
    addItem('canapea', X(3), 7.0, 0, { w: 2.4, color: li % 2 ? '#c9b99c' : '#8fa0a8' }); addItem('masuta', X(3), 8.4); addItem('comoda_tv', X(3), 11.7, 180);
    addItem('bucatarie', X(8.25), 11.68, 180, { w: 3.8 }); addItem('masa', X(8.25), 8.6, 0, { w: 1.2, d: 0.8 });
    addItem('cada', X(8.25), 0.4, 0, { w: 1.7 }); addItem('wc', X(mx ? 6.4 : 10.1), 2.3, mx ? 90 : 270); addItem('lustra', X(3), 8.4);
  };
  const N = 4;
  for (let li = 0; li < N; li++) {
    if (li) addLevel0Copy();
    flat(false, li); flat(true, li);
    addRoom(10.5, 0, 13.5, 12, t('Casa scării'), 'gresie');
    addOpening('window', 12, 0, { w: 1.2 });
    if (li === 0) addOpening('door2', 12, 12, { w: 1.6 }); else addOpening('window', 12, 12, { w: 1.2 });
    if (li < N - 1) { addItem('scara_u', 12, 9.3, 0, { w: 2.6, d: 4.4 }); addItem('lift', 12, 3.4, 0, { w: 1.6, d: 1.6 }); }
    setWallH(2.8);
  }
  // bucătăria separată de living pe fiecare etaj (perete plin și ușă mică pe role)
  for (let i = 0; i < P.levels.length; i++) { P.cur = i; separaBucatariaNivel(); }
  // curtea blocului
  P.cur = 0;
  P.paths.push({ id: uid('a'), pts: [[12, 12.2], [12, 19]], w: 2.4, mat: 'dale' });
  P.paths.push({ id: uid('a'), pts: [[-4, 19.5], [28, 19.5]], w: 2.0, mat: 'dale' });
  P.zones.push({ id: uid('z'), type: 'pavaj', pts: [[14.5, 13.5], [27, 13.5], [27, 18.2], [14.5, 18.2]] });
  P.zones.push({ id: uid('z'), type: 'gazon', pts: [[-3, 13.5], [10, 13.5], [10, 18.2], [-3, 18.2]] });
  for (const x of [16.3, 19.1, 21.9, 24.7]) addItem('masina', x, 15.9, 0, { color: ['#a33b32', '#2f4f6f', '#d8d8d8', '#2b2b2e'][Math.round(x) % 4] });
  for (const x of [-2, 7, 17, 26]) addItem('felinar', x, 18.6);
  addItem('banca', 3, 17.6, 180); addItem('banca', 6, 17.6, 180); addItem('copac', 1, 15.3, 0, { w: 3.5, h: 6 }); addItem('copac', -5, 6, 0, { w: 4, h: 8 }); addItem('copac', 29, 6, 0, { w: 4, h: 8 });
  addItem('aplica', 11.0, 12.1, 0); addItem('aplica', 13.0, 12.1, 0);
  P.env.hour = 16.5; P.env.north = 15; P.env.roof = 'plat'; P.env.wallColor = '#e9dfcf'; P.env.allLevels = true;
}

function templateDuplex() {
  P = emptyProject(); P.name = t('Duplex (două case lipite)');
  const unit = (mx, up) => {
    const X = (x) => (mx ? 14 - x : x), R = (a, b, c, d, n, f) => addRoom(X(a), b, X(c), d, n, f), Rot = (r) => (mx ? (360 - r) % 360 : r);
    if (!up) {
      R(0, 0, 7, 6, t('Living'), 'stejar'); R(0, 6, 4, 10, t('Bucătărie'), 'gresie'); R(4, 6, 7, 10, t('Hol'), 'stejar');
      addOpening('door', X(5.0), 10, { w: 1.0 }); addOpening('door', X(5.2), 6, { w: 0.9 }); addOpening('door', X(4), 8.0, { w: 0.8 });
      addOpening('slide', X(3.2), 0, { w: 2.8 }); addOpening('window', X(2), 10, { w: 1.6 }); addOpening('window', X(0), 3, { w: 1.6 });
      addItem('canapea', X(3.2), 3.6, 180, { w: 2.4, color: mx ? '#9fb0a0' : '#c9b59a' }); addItem('masuta', X(3.2), 2.4); addItem('comoda_tv', X(3.2), 5.7, 180);
      addItem('bucatarie', X(0.32), 8.0, Rot(90), { w: 3.4 }); addItem('masa', X(2.2), 8.0, 0, { w: 1.1, d: 0.8 }); addItem('lustra', X(3.2), 3);
      addItem('scara', X(6.4), 8.0, 180, { w: 1.0, d: 3.2 }); addItem('aplica', X(4.2), 10.1, 0);
    } else {
      R(0, 0, 7, 4.5, t('Dormitor'), 'stejar'); R(0, 4.5, 4, 7, t('Baie'), 'gresie'); R(0, 7, 4, 10, t('Dormitor 2'), 'frasin'); R(4, 4.5, 7, 10, t('Hol'), 'stejar');
      addOpening('door', X(5.2), 4.5, { w: 0.9 }); addOpening('door', X(4), 5.75, { w: 0.8 }); addOpening('door', X(4), 8.5, { w: 0.8 });
      addOpening('window', X(3.5), 0, { w: 1.8 }); addOpening('window', X(2), 10, { w: 1.4 }); addOpening('window', X(0), 5.75, { w: 0.6, h: 0.6, sill: 1.5 });
      addItem('pat', X(3.5), 1.2, 0); addItem('dulap', X(0.35), 2.6, Rot(90), { w: 1.6 }); addItem('pat', X(2), 8.9, 180, { w: 1.2 });
      addItem('cada', X(2), 4.9, 0); addItem('wc', X(3.6), 6.4, Rot(270));
    }
  };
  unit(false, false); unit(true, false);
  for (const x of [5, 9]) P.paths.push({ id: uid('a'), pts: [[x, 10.2], [x, 16]], w: 1.2, mat: 'pavele_rosii' });
  P.zones.push({ id: uid('z'), type: 'terasa', pts: [[0.3, -3], [6.7, -3], [6.7, -0.2], [0.3, -0.2]] });
  P.zones.push({ id: uid('z'), type: 'terasa', pts: [[7.3, -3], [13.7, -3], [13.7, -0.2], [7.3, -0.2]] });
  fenceLine('gard', 7, -9, 7, -0.1, [], 3); fenceLine('gard', 7, 10.1, 7, 16, [], 3);
  fenceLine('gard_metalic', -4, 16, 18, 16, [[5, 1.1], [9, 1.1]], 3); addItem('poarta', 5, 16, 0); addItem('poarta', 9, 16, 0);
  fenceLine('gard_viu', -4, -9, 18, -9, [], 6);
  addItem('copac', -2.5, -6); addItem('copac', 16.5, -6); addItem('pom', 2, -6.5); addItem('pom', 12, -6.5); addItem('flori', 2, 12.5, 0, { w: 2.4 }); addItem('flori', 12, 12.5, 0, { w: 2.4 });
  addItem('masina', -2, 12, 0); addItem('masina', 16, 12, 0, { color: '#2f4f6f' }); addItem('banca', 3.5, -2.2, 0); addItem('banca', 10.5, -2.2, 0);
  addLevel0Copy(); unit(false, true); unit(true, true);
  P.cur = 0; P.env.hour = 17; P.env.north = 40; P.env.roof = 'doua_ape'; P.env.roofColor = '#55402f'; P.env.wallColor = '#e8ddd0'; P.env.allLevels = true;
}

// finisaj pe pereții de pe o linie (fațade cu lemn sau piatră)
function facade(x1, y1, x2, y2, finish, color) {
  const on = (x, y) => Math.abs((x2 - x1) * (y - y1) - (y2 - y1) * (x - x1)) < 0.02 && x >= Math.min(x1, x2) - 0.02 && x <= Math.max(x1, x2) + 0.02 && y >= Math.min(y1, y2) - 0.02 && y <= Math.max(y1, y2) + 0.02;
  for (const w of P.walls) if (on(w.x1, w.y1) && on(w.x2, w.y2)) { w.facade = finish; if (color) w.facadeColor = color; }
}
// plantări de grădină reutilizate de modele: rând de iarbă decorativă cu bolovani, lavandă, arbori
function plantRow(x1, y, x2, step = 1.1) { for (let x = x1, i = 0; x <= x2; x += step, i++) addItem(i % 4 === 3 ? 'bolovan' : 'iarba_decorativa', x, y + (i % 2) * 0.35, i * 37 % 360, i % 4 === 3 ? { w: 0.9 + (i % 3) * 0.3, d: 0.7, h: 0.5 } : {}); }
function livingSet(cx, cy, rot = 0, sofa = '#d9d4ca') {
  const R = (dx, dy) => { const a = rot * DEG; return [cx + dx * Math.cos(a) - dy * Math.sin(a), cy + dx * Math.sin(a) + dy * Math.cos(a)]; };
  addItem('covor', ...R(0, 0), rot, { w: 3.2, d: 2.3, color: '#b8ad9c' }); addItem('masuta', ...R(0, 0), rot, { w: 1.1, d: 0.6 });
  addItem('canapea', ...R(0, 1.35), rot + 180, { w: 2.8, color: sofa }); addItem('fotoliu', ...R(-1.6, -0.2), rot + 270, { color: '#8a6a4a' }); addItem('fotoliu', ...R(1.6, -0.2), rot + 90, { color: '#8a6a4a' });
  addItem('vaza', ...R(0.2, 0), rot, { elev: 0.42 }); addItem('carti', ...R(-0.3, 0.05), rot, { elev: 0.42, w: 0.3 });
}
function bedroom(cx, cy, rot = 0, big = true) {
  const R = (dx, dy) => { const a = rot * DEG; return [cx + dx * Math.cos(a) - dy * Math.sin(a), cy + dx * Math.sin(a) + dy * Math.cos(a)]; };
  addItem('pat', ...R(0, 0), rot, { w: big ? 1.8 : 1.4 }); addItem('noptiera', ...R(-(big ? 1.25 : 1.05), -0.75), rot); addItem('noptiera', ...R(big ? 1.25 : 1.05, -0.75), rot);
  addItem('lampa', ...R(-(big ? 1.25 : 1.05), -0.75), rot, { h: 0.5, elev: 0.5 }); addItem('covor', ...R(0, 0.6), rot, { w: 2.4, d: 1.6, color: '#d8cfc0' }); addItem('tablou', ...R(0, -1.08), rot, { w: 1.4, h: 0.6, elev: 1.25 });
}
function templateParterModern() {
  P = emptyProject(); P.name = t('Casă parter modernă cu streașină lată');
  addRoom(0, 0, 10, 11, t('Living, bucătărie și dining'), 'stejar');
  addRoom(10, 6, 13, 11, t('Hol'), 'gresie'); addRoom(10, 3, 13, 6, t('Baie'), 'marmura'); addRoom(10, 0, 13, 3, t('Cămară'), 'gresie');
  addRoom(13, 5, 18, 11, t('Dormitor matrimonial'), 'stejar'); addRoom(13, 0, 18, 5, t('Dormitor'), 'stejar');
  setWallH(2.9);
  addOpening('glasswall', 3.4, 11, { w: 5.6, h: 2.7 }); addOpening('glasswall', 0, 5.5, { w: 3.2, h: 2.7 });
  addOpening('door', 11.5, 11, { w: 1.1, h: 2.4 }); addOpening('window', 15.5, 11, { w: 2.6, h: 2.3, sill: 0.4 }); addOpening('window', 18, 2.5, { w: 1.8, h: 1.5 });
  addOpening('window', 5, 0, { w: 3.0, h: 1.0, sill: 1.15 }); addOpening('window', 15.5, 0, { w: 2.0, h: 1.4 }); addOpening('window', 11.5, 0, { w: 0.8, h: 0.6, sill: 1.6 }); addOpening('window', 8.4, 11, { w: 1.6, h: 2.3, sill: 0.4 });
  addOpening('door', 10, 8.5, { w: 1.0 }); addOpening('door', 13, 8.0); addOpening('door', 13, 3.0); addOpening('door', 11.5, 6, { w: 0.8 }); addOpening('door', 11.5, 3, { w: 0.8 });
  for (const o of P.openings) o.frame = 'antracit';
  facade(10, 11, 13, 11, 'lemn'); facade(13, 11, 18, 11, 'piatra'); facade(18, 0, 18, 11, 'piatra');
  // interior
  livingSet(4.2, 7.0, 0); addItem('comoda_tv', 4.2, 4.65, 0, { w: 2.4 }); addItem('planta_mare', 0.6, 10.3); addItem('planta_mare', 9.4, 4.6);
  addItem('bucatarie', 5, 0.32, 0, { w: 5.6, color: '#efeae2', color2: '#3a3a3a' }); addItem('insula', 5, 2.1, 0, { w: 2.6 });
  for (const x of [4.2, 5.0, 5.8]) addItem('scaun', x, 2.85, 180, { color: '#2b2b2e' });
  addItem('masa', 8.2, 2.6, 90, { w: 2.0, d: 0.95 }); for (const y of [2.0, 3.2]) { addItem('scaun', 7.7, y, 270); addItem('scaun', 8.7, y, 90); }
  addItem('candelabru', 8.2, 2.6, 0, { w: 0.7, h: 0.7, elev: 1.95 }); addItem('vaza', 8.2, 2.6, 0, { elev: 0.76 });
  for (const [x, y] of [[2.5, 6.5], [6, 6.5], [2.5, 9.5], [6, 9.5], [3, 1.8], [7, 1.8]]) addItem('spot_tavan', x, y);
  addItem('perdea', 0.95, 10.82, 0, { w: 0.9 }); addItem('perdea', 5.85, 10.82, 0, { w: 0.9 }); addItem('tablou', 0.06, 8.2, 270, { w: 1.6, h: 0.9, elev: 1.2 });
  addItem('oglinda', 12.9, 7.4, 90, { elev: 1.1 }); addItem('planta', 10.4, 10.5);
  addItem('cada', 11.5, 3.4, 0, { w: 1.7 }); addItem('lavoar', 12.75, 4.6, 90, { w: 1.0 }); addItem('wc', 10.3, 5.6, 270);
  bedroom(15.5, 9.8, 180); addItem('dulap', 17.7, 6.4, 90, { w: 2.0 }); addItem('perdea', 14.45, 10.82, 0, { w: 0.6 }); addItem('perdea', 16.55, 10.82, 0, { w: 0.6 });
  bedroom(15.5, 1.2, 0, false); addItem('birou', 13.5, 4.1, 270, { w: 1.2 });
  // grădina
  P.zones.push({ id: uid('z'), type: 'terasa', pts: [[0, 11.15], [10, 11.15], [10, 14.2], [0, 14.2]] });
  addItem('piscina', 4.8, 17.4, 90, { w: 3.4, d: 9 });
  P.paths.push({ id: uid('a'), pts: [[11.5, 11.2], [11.5, 25.5]], w: 1.4, mat: 'dale' });
  P.paths.push({ id: uid('a'), pts: [[-0.2, 11.2], [-3.5, 11.2]], w: 1.0, mat: 'pietris' });
  plantRow(13.4, 12.0, 17.6, 0.9); addItem('lavanda', 15.5, 13.3, 0, { w: 3.6 }); addItem('lavanda', 2.5, 20.3, 0, { w: 4.2 });
  addItem('bolovan', 9.6, 15.0, 30, { w: 1.6, d: 1.1, h: 0.8 }); addItem('bolovan', 10.3, 16.1, 120, { w: 0.9, d: 0.7, h: 0.45 });
  addItem('mesteacan', 14.5, 17); addItem('mesteacan', 16.2, 18.5, 0, { h: 8 }); addItem('copac', -4.5, -3, 0, { w: 5, h: 8 }); addItem('copac', 21, -2, 0, { w: 4.5, h: 7.5 });
  for (let y = -4; y <= 22; y += 1.4) addItem('tuia', 22.5, y); addItem('brad', -5, 20, 0, { h: 9 }); addItem('brad', -6.5, 16.5, 0, { h: 7.5 });
  addItem('ghiveci', 0.6, 13.6); addItem('banca', 2.5, 13.4, 180); addItem('aplica', 10.6, 11.1, 0); addItem('aplica', 12.4, 11.1, 0);
  for (const y of [14, 17, 20, 23]) addItem('bolard', 12.5, y);
  fenceLine('gard_metalic', -7, 26, 23, 26, [[11.5, 1.2]], 3); addItem('poarta', 11.5, 26, 0, { w: 1.2 });
  P.env.hour = 17; P.env.north = 20; P.env.roof = 'plat_streasina'; P.env.wallColor = '#f3f1ec';
}
function templateParterL() {
  P = emptyProject(); P.name = t('Casă parter în L cu curte interioară');
  addRoom(0, 0, 8, 8, t('Living'), 'nuc'); addRoom(8, 0, 13, 8, t('Bucătărie și dining'), 'nuc'); addRoom(13, 0, 16, 8, t('Hol'), 'ardezie');
  addRoom(16, 0, 19, 4, t('Baie'), 'marmura'); addRoom(19, 0, 22, 4, t('Birou'), 'nuc'); addRoom(16, 4, 22, 8, t('Hol dormitoare'), 'nuc');
  addRoom(14, 8, 18, 16, t('Dormitor 2'), 'stejar'); addRoom(18, 8, 22, 16, t('Dormitor matrimonial'), 'stejar');
  setWallH(3.0);
  addOpening('glasswall', 4, 8, { w: 6.2, h: 2.8 }); addOpening('glasswall', 10.5, 8, { w: 3.6, h: 2.8 }); addOpening('glasswall', 14, 12, { w: 4.0, h: 2.8 });
  addOpening('door2', 14.5, 0, { w: 1.6, h: 2.5 }); addOpening('window', 4, 0, { w: 4.5, h: 0.9, sill: 1.4 }); addOpening('window', 10.5, 0, { w: 2.4, h: 1.2, sill: 1.1 }); addOpening('window', 0, 4, { w: 2.4, h: 2.4, sill: 0.3 });
  addOpening('window', 20.5, 0, { w: 1.6 }); addOpening('window', 17.5, 0, { w: 0.9, h: 0.7, sill: 1.5 }); addOpening('window', 22, 12, { w: 2.2, h: 2.2, sill: 0.4 }); addOpening('window', 18, 16, { w: 1.6 }); addOpening('window', 20, 16, { w: 1.6 });
  addOpening('door2', 8, 4, { w: 2.2 }); addOpening('door2', 13, 4, { w: 1.6 }); addOpening('door', 16, 6, { w: 1.0 }); addOpening('door', 17.5, 4, { w: 0.8 }); addOpening('door', 20.5, 4, { w: 0.9 }); addOpening('door', 16, 8, { w: 0.9 }); addOpening('door', 20, 8, { w: 0.9 });
  for (const o of P.openings) o.frame = 'negru';
  facade(13, 0, 16, 0, 'lemn'); facade(0, 0, 8, 0, 'piatra'); facade(0, 0, 0, 8, 'piatra'); facade(14, 8, 14, 16, 'lemn'); facade(14, 16, 22, 16, 'lemn');
  livingSet(4, 3.6, 0, '#5d6b74'); addItem('comoda_tv', 4, 0.3, 0, { w: 2.6 }); addItem('semineu', 0.4, 6.5, 270); addItem('planta_mare', 7.4, 0.6); addItem('perdea', 1.3, 7.82, 0, { w: 0.9, color: '#f1ede5' }); addItem('perdea', 6.7, 7.82, 0, { w: 0.9, color: '#f1ede5' });
  addItem('bucatarie', 10.5, 0.32, 0, { w: 4.6, color: '#2f3135', color2: '#e9e5dd' }); addItem('masa', 10.5, 4.6, 0, { w: 2.2, d: 1.0, color: '#c49a6c' });
  for (const [x, y, r] of [[9.8, 4.0, 0], [10.5, 4.0, 0], [11.2, 4.0, 0], [9.8, 5.2, 180], [10.5, 5.2, 180], [11.2, 5.2, 180]]) addItem('scaun', x, y, r, { color: '#2b2b2e' });
  addItem('candelabru', 10.5, 4.6, 0, { w: 0.8, h: 0.8, elev: 2.05 }); addItem('vaza', 10.5, 4.6, 0, { elev: 0.76 });
  addItem('oglinda', 15.95, 2, 90); addItem('planta', 13.4, 0.5); addItem('cada', 17.5, 0.4, 0); addItem('lavoar', 18.7, 3.6, 180, { w: 1.0 }); addItem('wc', 16.4, 3.4, 270);
  officeSet(22, 2, 90, 3.6);
  bedroom(20, 14.8, 180); addItem('dulap', 21.7, 10.2, 90, { w: 2 }); bedroom(16, 14.8, 180, false);
  for (const [x, y] of [[3, 2], [6, 2], [3, 6], [6, 6], [10.5, 2]]) addItem('spot_tavan', x, y);
  // curtea interioară: piscină, terasă și grădină
  P.zones.push({ id: uid('z'), type: 'terasa', pts: [[0, 8.15], [13.85, 8.15], [13.85, 10.6], [0, 10.6]] });
  addItem('piscina', 6.5, 13.0, 90, { w: 3.2, d: 9 });
  addItem('banca', 2, 9.6, 180); addItem('ghiveci', 0.6, 10.2); addItem('ghiveci', 13.3, 10.2); plantRow(1, 15.6, 12, 1.0); addItem('mesteacan', -2, 14); addItem('mesteacan', 12.5, 17.5);
  P.paths.push({ id: uid('a'), pts: [[14.5, -0.2], [14.5, -9]], w: 1.6, mat: 'piatra' });
  P.zones.push({ id: uid('z'), type: 'pietris', pts: [[16.5, -1], [22, -1], [22, -8], [16.5, -8]] }); addItem('masina', 19.3, -4.5, 0, { color: '#e6e6e6' });
  plantRow(0.5, -1.0, 12.5, 1.0); addItem('copac', -4, -6, 0, { w: 5, h: 8 }); addItem('copac', 26, 4, 0, { w: 5, h: 8.5 }); addItem('brad', 26, 15); addItem('brad', -4, 18);
  for (const x of [13.6, 15.4]) addItem('stalp_lampa', x, -9.5); addItem('aplica', 13.3, -0.1, 180); addItem('aplica', 15.7, -0.1, 180);
  fenceLine('gard_zidarie', -6, -9.5, 27, -9.5, [[14.5, 1.4], [19.3, 4.4]], 4); addItem('poarta', 14.5, -9.5, 0, { w: 1.4 }); addItem('poarta_auto', 19.3, -9.5, 0, { w: 4.6 });
  for (let y = -8; y <= 20; y += 1.3) addItem('tuia', 27.5, y);
  P.env.hour = 16.5; P.env.north = 200; P.env.roof = 'plat_streasina'; P.env.wallColor = '#f1efea';
}
function templateParter4Ape() {
  P = emptyProject(); P.name = t('Casă parter cu acoperiș în patru ape');
  addRoom(0, 4, 9, 11, t('Living'), 'stejar'); addRoom(0, 0, 5, 4, t('Bucătărie'), 'gresie'); addRoom(5, 0, 9, 4, t('Baie'), 'gresie');
  addRoom(9, 0, 11, 11, t('Hol'), 'stejar'); addRoom(11, 5.5, 16, 11, t('Dormitor matrimonial'), 'stejar'); addRoom(11, 0, 16, 5.5, t('Dormitor 2'), 'frasin');
  setWallH(2.85);
  addOpening('glasswall', 4.5, 11, { w: 6.4, h: 2.6 }); addOpening('door', 10, 11, { w: 1.1, h: 2.3 }); addOpening('window', 13.5, 11, { w: 2.4, h: 1.9, sill: 0.6 });
  addOpening('window', 0, 7.5, { w: 2.2, h: 1.9, sill: 0.6 }); addOpening('window', 2.5, 0, { w: 1.6, h: 1.2, sill: 1.0 }); addOpening('window', 7, 0, { w: 0.8, h: 0.7, sill: 1.5 }); addOpening('window', 13.5, 0, { w: 1.8 }); addOpening('window', 16, 8.2, { w: 1.6 });
  addOpening('door2', 9, 7.5, { w: 1.6 }); addOpening('door', 5, 4, { w: 0.9 }); addOpening('door', 9, 2, { w: 0.8 }); addOpening('door', 11, 8.2); addOpening('door', 11, 2.6);
  for (const o of P.openings) o.frame = 'antracit';
  facade(9, 11, 11, 11, 'piatra'); facade(11, 11, 16, 11, 'lemn');
  livingSet(4.5, 7.2, 0, '#e8e2d6'); addItem('comoda_tv', 4.5, 4.35, 0, { w: 2.2 }); addItem('planta_mare', 8.4, 10.4); addItem('lustra', 4.5, 7.2); addItem('perdea', 1.75, 10.82, 0, { w: 0.9 }); addItem('perdea', 7.25, 10.82, 0, { w: 0.9 });
  addItem('bucatarie', 2.5, 0.32, 0, { w: 4.4 }); addItem('masa', 2.5, 2.4, 0, { w: 1.4, d: 0.8 }); for (const [x, y, r] of [[2.1, 1.95, 0], [2.9, 1.95, 0], [2.1, 2.85, 180], [2.9, 2.85, 180]]) addItem('scaun', x, y, r);
  addItem('dus', 8.45, 0.55, 0); addItem('wc', 5.4, 3.4, 270); addItem('lavoar', 6.6, 0.3, 0); addItem('oglinda', 10.9, 5, 90);
  bedroom(13.5, 9.8, 180); addItem('dulap', 15.7, 6.8, 90, { w: 1.6 }); bedroom(13.5, 1.2, 0, false);
  P.zones.push({ id: uid('z'), type: 'pavaj', pts: [[0, 11.2], [9, 11.2], [9, 13.6], [0, 13.6]] });
  addItem('piscina', 4.5, 16.4, 90, { w: 3.2, d: 7.5 }); addItem('pergola', 13.5, 13.6, 0, { w: 4.5, d: 2.6 }); addItem('banca', 13.5, 13.6, 180);
  P.paths.push({ id: uid('a'), pts: [[10, 11.2], [10, 22]], w: 1.3, mat: 'pavele' });
  P.zones.push({ id: uid('z'), type: 'flori', pts: [[-0.2, 11.8], [-1.2, 11.8], [-1.2, -0.5], [-0.2, -0.5]] });
  for (const x of [11.5, 16.5]) addItem('tufis', x, 11.7, 0, { w: 0.9, h: 0.7 }); plantRow(0.3, 19.6, 8.5, 0.9);
  addItem('copac', 20, 4, 0, { w: 5, h: 8 }); addItem('copac', -4.5, 18, 0, { w: 4.5, h: 7 }); addItem('pom', 18.5, 18); addItem('brad', -4, -3, 0, { h: 9 }); addItem('mesteacan', 18, -3);
  for (const y of [13, 16, 19]) addItem('felinar', 11.2, y);
  fenceLine('gard', -6, 22.5, 22, 22.5, [[10, 1.1]], 3); addItem('poarta', 10, 22.5, 0, { color: '#5b4030' });
  P.env.hour = 15.5; P.env.north = 15; P.env.roof = 'patru_ape_jos'; P.env.roofColor = '#3a3c40'; P.env.wallColor = '#f2efe8';
}
function templateParterGaraj() {
  P = emptyProject(); P.name = t('Casă parter cu garaj');
  addRoom(0, 4, 8, 10, t('Living'), 'stejar'); addRoom(0, 0, 5, 4, t('Bucătărie'), 'gresie'); addRoom(5, 0, 8, 4, t('Baie'), 'gresie');
  addRoom(8, 0, 10, 10, t('Hol'), 'stejar'); addRoom(10, 5, 14, 10, t('Dormitor'), 'stejar'); addRoom(10, 0, 14, 5, t('Dormitor 2'), 'stejar');
  addRoom(14, 0, 20, 10, t('Garaj'), 'beton');
  setWallH(2.9);
  addOpening('glasswall', 4, 10, { w: 5.6, h: 2.6 }); addOpening('door', 9, 10, { w: 1.1, h: 2.4 }); addOpening('window', 12, 10, { w: 2.2, h: 2.2, sill: 0.4 }); addOpening('garage', 17, 10, { w: 4.8, h: 2.4 });
  addOpening('window', 0, 7, { w: 2.0, h: 2.2, sill: 0.4 }); addOpening('window', 2.5, 0, { w: 1.6, h: 1.1, sill: 1.1 }); addOpening('window', 12, 0, { w: 1.6 }); addOpening('door', 17, 0, { w: 0.9 });
  addOpening('door2', 8, 7, { w: 1.6 }); addOpening('door', 8, 2, { w: 0.8 }); addOpening('door', 10, 7.5); addOpening('door', 10, 2.5); addOpening('door', 14, 2, { w: 0.9 }); addOpening('door', 6.5, 4, { w: 0.8 });
  for (const o of P.openings) o.frame = 'antracit';
  facade(14, 10, 20, 10, 'lemn'); facade(8, 10, 10, 10, 'lemn'); facade(20, 0, 20, 10, 'lemn');
  livingSet(4, 6.8, 0, '#cfc6b6'); addItem('comoda_tv', 4, 4.35, 0, { w: 2.2 }); addItem('planta_mare', 0.6, 9.4); addItem('perdea', 1.6, 9.82, 0, { w: 0.9 }); addItem('perdea', 6.4, 9.82, 0, { w: 0.9 });
  addItem('bucatarie', 2.5, 0.32, 0, { w: 4.4 }); addItem('insula', 2.5, 2.3, 0, { w: 1.8 }); addItem('cada', 6.5, 0.4, 0, { w: 1.6 }); addItem('wc', 7.6, 2.6, 90);
  bedroom(12, 8.8, 180, true); bedroom(12, 1.2, 0, false); addItem('masina', 17, 5, 0, { color: '#2b3a4a' }); addItem('raft', 19.75, 3, 90);
  for (const [x, y] of [[2, 6], [6, 6], [2, 9], [6, 9]]) addItem('spot_tavan', x, y);
  P.paths.push({ id: uid('a'), pts: [[17, 10.2], [17, 20]], w: 5, mat: 'pavele' }); P.paths.push({ id: uid('a'), pts: [[9, 10.2], [9, 13], [14.3, 13]], w: 1.2, mat: 'dale' });
  P.zones.push({ id: uid('z'), type: 'terasa', pts: [[0, 10.15], [7.8, 10.15], [7.8, 13], [0, 13]] });
  plantRow(0.4, 14, 7.6, 0.9); addItem('lavanda', 11.8, 11, 0, { w: 3.6 }); addItem('bolovan', 13.5, 15.5, 20, { w: 1.5, h: 0.7 });
  addItem('mesteacan', 2, 17.5); addItem('copac', -4, 2, 0, { w: 5, h: 8 }); addItem('brad', 24, 3, 0, { h: 9 }); addItem('pom', -3, 15);
  for (const x of [8.4, 9.6, 14.2, 19.8]) addItem('aplica', x, 10.1, 0);
  fenceLine('gard_metalic', -6, 20.5, 25, 20.5, [[17, 4.4], [11.5, 1.1]], 3); addItem('poarta_auto', 17, 20.5, 0, { w: 4.6 }); addItem('poarta', 11.5, 20.5, 0);
  P.paths.push({ id: uid('a'), pts: [[11.5, 20.3], [11.5, 13.2]], w: 1.1, mat: 'dale' });
  P.env.hour = 16; P.env.north = 30; P.env.roof = 'plat_streasina'; P.env.wallColor = '#f4f2ee';
}

// pune stilul și rama pe golurile deja adăugate
function setStyle(o, style, extra = {}) { if (o) Object.assign(o, { style }, extra); return o; }
// birou de lucru: bibliotecă pe perete, masa în fața ei cu fața spre cameră, colț de lectură cu fotoliu și lampă
// (cx, cy) = punctul de lângă peretele cu biblioteca; rot = direcția spre cameră (0 = +y)
function officeSet(cx, cy, rot = 0, span = 3) {
  const R = (dx, dy) => { const a = rot * DEG; return [cx + dx * Math.cos(a) - dy * Math.sin(a), cy + dx * Math.sin(a) + dy * Math.cos(a)]; };
  addItem('mobila_birou', ...R(0, 0.22), rot, { w: Math.min(3.0, span - 0.4) }); addItem('scaun_birou', ...R(0, 1.0), rot); addItem('birou_mare', ...R(0, 1.6), rot + 180, { w: Math.min(1.8, span - 0.8) });
  addItem('covor', ...R(0, 1.45), rot, { w: 2.2, d: 1.6, color: '#7b8a8f' }); addItem('fotoliu', ...R(span / 2 - 0.55, 2.7), rot + 135, { color: '#8a6a4a' }); addItem('lampa', ...R(span / 2 - 0.3, 3.05), rot); addItem('planta_mare', ...R(-span / 2 + 0.45, 2.8), rot);
}
function templateCasaTabla() {
  P = emptyProject(); P.name = t('Casă modernă cu acoperiș din tablă');
  addRoom(0, 0, 8, 8, t('Living, bucătărie și dining'), 'stejar'); addRoom(8, 4, 10, 8, t('Hol'), 'beton'); addRoom(8, 0, 10, 4, t('Baie'), 'beton');
  addRoom(10, 4, 15, 8, t('Dormitor matrimonial'), 'stejar'); addRoom(10, 0, 15, 4, t('Dormitor'), 'stejar');
  setWallH(3.0);
  addOpening('glasswall', 0, 4, { w: 5.4, h: 2.75 });
  addOpening('pivot', 9, 8, { w: 1.3, h: 2.5 });
  setStyle(addOpening('window', 4.2, 8, { w: 3.2, h: 2.3, sill: 0.3 }), 'panoramica'); setStyle(addOpening('window', 12.5, 8, { w: 2.2, h: 1.7, sill: 0.8 }), 'panoramica');
  setStyle(addOpening('window', 3, 0, { w: 2.6, h: 0.9, sill: 1.2 }), 'panoramica'); setStyle(addOpening('window', 6.6, 0, { w: 1.0, h: 1.0, sill: 1.1 }), 'rotunda');
  setStyle(addOpening('window', 9, 0, { w: 0.75, h: 0.75, sill: 1.55 }), 'rotunda'); setStyle(addOpening('window', 12.5, 0, { w: 1.8, h: 1.5, sill: 0.9 }), 'panoramica');
  setStyle(addOpening('window', 15, 6, { w: 1.5, h: 2.0, sill: 0.5 }), 'inclinata'); setStyle(addOpening('window', 15, 2, { w: 1.5, h: 2.0, sill: 0.5 }), 'inclinata');
  addOpening('door', 8, 6, { w: 1.0 }); addOpening('door', 10, 6.5); addOpening('door', 10, 2); addOpening('door', 9, 4, { w: 0.8 });
  for (const o of P.openings) o.frame = 'negru';
  facade(15, 0, 15, 8, 'lemn'); facade(8, 8, 10, 8, 'lemn'); facade(0, 0, 0, 8, 'lemn');
  livingSet(4.2, 5.6, 0, '#6f7a80'); addItem('comoda_tv', 4.2, 3.2, 0, { w: 2.4 }); addItem('planta_mare', 0.7, 7.3); addItem('semineu', 7.6, 5.6, 90);
  addItem('bucatarie', 3, 0.32, 0, { w: 5.2, color: '#2f3135', color2: '#d8d3ca' }); addItem('insula', 3, 1.9, 0, { w: 2.4, color: '#d8d3ca' });
  for (const x of [2.3, 3, 3.7]) addItem('scaun', x, 2.6, 180, { color: '#a06a3c' });
  addItem('masa', 6.6, 2.2, 90, { w: 1.8, d: 0.9, color: '#3a2a1e' }); for (const y of [1.7, 2.7]) { addItem('scaun', 6.1, y, 270); addItem('scaun', 7.1, y, 90); }
  addItem('candelabru', 6.6, 2.2, 0, { w: 0.6, h: 0.6, elev: 2.2 }); addItem('vaza', 6.6, 2.2, 0, { elev: 0.76 });
  for (const [x, y] of [[2, 4.5], [6, 4.5], [2, 7], [6, 7]]) addItem('spot_tavan', x, y, 0, { elev: 2.98 });
  addItem('dus', 9.45, 0.55, 0); addItem('lavoar', 8.6, 3.6, 270, { w: 0.9 }); addItem('wc', 9.6, 3.4, 90); addItem('oglinda', 8.06, 2.6, 270);
  bedroom(12.5, 7.0, 180); addItem('dulap', 14.7, 4.9, 90, { w: 1.4 }); bedroom(12.5, 1.0, 0, false);
  // intrare: copertină, lamele, număr, ghivece; grădină
  addItem('copertina', 9, 8.68, 0, { w: 2.2, d: 1.2, elev: 2.62 }); addItem('lamele', 10.75, 8.2, 0, { w: 1.3, h: 2.9 });
  addItem('numar_casa', 7.75, 8.17, 0, { elev: 1.8 }); addItem('ghiveci_mare', 8.0, 8.6); addItem('jardiniera', 4.2, 8.45, 0, { w: 3.0 });
  P.zones.push({ id: uid('z'), type: 'terasa', pts: [[-0.15, -0.5], [-4, -0.5], [-4, 8.5], [-0.15, 8.5]] });
  addItem('masa', -2.1, 4, 90, { w: 2, d: 0.9, color: '#8a6a4a' }); for (const y of [3.4, 4.6]) { addItem('scaun', -2.6, y, 270, { color: '#2b2b2e' }); addItem('scaun', -1.6, y, 90, { color: '#2b2b2e' }); }
  P.paths.push({ id: uid('a'), pts: [[9, 9.3], [9, 18]], w: 1.4, mat: 'dale' });
  plantRow(1, 10, 7.6, 0.9); plantRow(10.6, 10, 15, 0.9); addItem('bolovan', 6.5, 12.5, 30, { w: 1.4, h: 0.6 });
  addItem('mesteacan', -6, 10); addItem('mesteacan', 17.5, 9, 0, { h: 8 }); addItem('brad', -7, -4, 0, { h: 10 }); addItem('brad', 19, -3, 0, { h: 9 }); addItem('copac', 4, -8, 0, { w: 6, h: 9 }); addItem('copac', 14, -7.5, 0, { w: 5, h: 8 });
  for (const y of [11, 14, 17]) addItem('bolard', 9.9, y);
  fenceLine('gard_metalic', -9, 18.5, 22, 18.5, [[9, 1.2]], 3); addItem('poarta', 9, 18.5, 0, { w: 1.2 });
  P.env.hour = 17.5; P.env.north = 10; P.env.roof = 'doua_ape_modern'; P.env.roofCover = 'tabla'; P.env.roofColor = '#2e3135'; P.env.wallColor = '#f4f3ef';
}
function templateCasaOApa() {
  P = emptyProject(); P.name = t('Casă cu acoperiș într-o apă');
  addRoom(0, 0, 7.5, 9, t('Living și bucătărie'), 'nuc'); addRoom(7.5, 5, 10, 9, t('Hol'), 'ardezie'); addRoom(7.5, 2.5, 10, 5, t('Baie'), 'marmura'); addRoom(7.5, 0, 10, 2.5, t('Cămară'), 'ardezie');
  addRoom(10, 4.5, 14, 9, t('Dormitor matrimonial'), 'nuc'); addRoom(10, 0, 14, 4.5, t('Dormitor'), 'nuc');
  setWallH(2.9);
  addOpening('glasswall', 3.6, 9, { w: 5.6, h: 2.6 }); setStyle(addOpening('door', 8.75, 9, { w: 1.1, h: 2.4 }), 'sticla');
  setStyle(addOpening('window', 12, 9, { w: 2.4, h: 2.2, sill: 0.4 }), 'panoramica'); setStyle(addOpening('window', 0, 4.5, { w: 2.2, h: 2.2, sill: 0.4 }), 'panoramica');
  setStyle(addOpening('window', 3.7, 0, { w: 3, h: 0.7, sill: 1.6 }), 'panoramica'); setStyle(addOpening('window', 8.75, 0, { w: 0.6, h: 0.6, sill: 1.6 }), 'rotunda');
  setStyle(addOpening('window', 14, 6.7, { w: 0.9, h: 0.9, sill: 1.2 }), 'rotunda'); setStyle(addOpening('window', 12, 0, { w: 1.8, h: 1.5, sill: 0.9 }), 'panoramica');
  addOpening('door', 7.5, 7, { w: 1.0 }); addOpening('door', 10, 6.8); addOpening('door', 10, 2.2); addOpening('door', 8.75, 5, { w: 0.8 }); addOpening('door', 8.75, 2.5, { w: 0.8 });
  for (const o of P.openings) o.frame = 'antracit';
  facade(7.5, 9, 14, 9, 'lemn'); facade(14, 0, 14, 9, 'lemn');
  livingSet(3.6, 6.4, 0, '#d9d4ca'); addItem('comoda_tv', 3.6, 4.0, 0, { w: 2.2 }); addItem('planta_mare', 7, 8.4);
  addItem('bucatarie', 3.7, 0.32, 0, { w: 5.2, color: '#f1ede6', color2: '#3a3a3a' }); addItem('masa', 3.7, 2.2, 0, { w: 1.8, d: 0.9, color: '#c49a6c' });
  for (const [x, y, r] of [[3.2, 1.7, 0], [4.2, 1.7, 0], [3.2, 2.7, 180], [4.2, 2.7, 180]]) addItem('scaun', x, y, r, { color: '#2b2b2e' });
  addItem('cada', 8.75, 2.9, 0, { w: 1.6 }); addItem('lavoar', 9.6, 4.3, 90, { w: 0.8 }); bedroom(12, 7.9, 180); bedroom(12, 1.1, 0, false); addItem('dulap', 13.7, 5.6, 90, { w: 1.4 });
  addItem('lamele', 10.9, 9.15, 0, { w: 1.6, h: 2.8 }); addItem('jardiniera', 12, 9.45, 0, { w: 2.4 }); addItem('numar_casa', 7.9, 9.17, 0, { elev: 1.9 }); addItem('ghiveci_mare', 7.9, 9.6);
  P.zones.push({ id: uid('z'), type: 'terasa', pts: [[0, 9.15], [6.6, 9.15], [6.6, 12], [0, 12]] }); addItem('banca', 2, 11.5, 180);
  P.paths.push({ id: uid('a'), pts: [[8.75, 9.3], [8.75, 17]], w: 1.3, mat: 'piatra' });
  plantRow(0.5, 13, 6.5, 0.9); addItem('lavanda', 12, 11, 0, { w: 3.6 }); addItem('bolovan', 5, 14.6, 10, { w: 1.6, h: 0.7 });
  addItem('copac', -5, 4, 0, { w: 5.5, h: 8.5 }); addItem('mesteacan', 16.5, 12); addItem('brad', 18, -2, 0, { h: 9 }); addItem('brad', -4.5, -4, 0, { h: 8 });
  fenceLine('gard', -7, 17.5, 20, 17.5, [[8.75, 1.1]], 3); addItem('poarta', 8.75, 17.5, 0, { color: '#5b4030' });
  P.env.hour = 16.5; P.env.north = 25; P.env.roof = 'o_apa'; P.env.roofCover = 'tabla'; P.env.roofColor = '#3a3d42'; P.env.wallColor = '#efede8';
}
function templateVilaClasica() {
  P = emptyProject(); P.name = t('Vilă clasică cu ferestre arcuite');
  addRoom(0, 0, 7, 10, t('Salon'), 'nuc'); addRoom(7, 4, 10, 10, t('Hol'), 'marmura'); addRoom(7, 0, 10, 4, t('Baie'), 'marmura'); addRoom(10, 0, 16, 10, t('Bucătărie și dining'), 'stejar');
  setWallH(3.1);
  addOpening('door', 8.5, 10, { w: 1.5, h: 2.6 }); setStyle(P.openings[P.openings.length - 1], 'clasica');
  for (const x of [2, 5, 12, 14.5]) setStyle(addOpening('window', x, 10, { w: 1.25, h: 2.3, sill: 0.45 }), 'arcada');
  for (const x of [2, 5, 12, 14.5]) setStyle(addOpening('window', x, 0, { w: 1.2, h: 1.6, sill: 0.9 }), 'obloane');
  setStyle(addOpening('window', 0, 5, { w: 1.2, h: 1.6, sill: 0.9 }), 'obloane'); setStyle(addOpening('window', 16, 5, { w: 1.2, h: 1.6, sill: 0.9 }), 'obloane');
  setStyle(addOpening('window', 8.5, 0, { w: 0.7, h: 0.7, sill: 1.6 }), 'rotunda');
  addOpening('door2', 7, 7, { w: 1.4 }); addOpening('door2', 10, 7, { w: 1.4 }); addOpening('door', 8.5, 4, { w: 0.8 });
  for (const o of P.openings) { o.frame = 'alb'; o.glaf = 'piatra'; }
  addItem('canapea', 3.5, 6.4, 180, { w: 2.6, color: '#7d8c7a' }); addItem('fotoliu', 1.5, 4.6, 270, { color: '#a88b62' }); addItem('fotoliu', 5.5, 4.6, 90, { color: '#a88b62' });
  addItem('covor', 3.5, 4.8, 0, { w: 3.4, d: 2.6, color: '#b49f80' }); addItem('masuta', 3.5, 4.8, 0); addItem('semineu', 3.5, 0.4, 0); addItem('tablou', 3.5, 0.1, 0, { w: 1.2, h: 0.8, elev: 1.7, color: '#8a5a35' });
  addItem('candelabru', 3.5, 5, 0, { w: 1.0, h: 0.9, elev: 2.0 }); addItem('planta_mare', 0.6, 9.4); addItem('perdea', 2, 9.82, 0, { w: 1.6 }); addItem('perdea', 5, 9.82, 0, { w: 1.6 });
  addItem('candelabru', 8.5, 7, 0, { w: 0.8, h: 0.8, elev: 2.1 }); addItem('oglinda', 7.06, 8.5, 270, { elev: 1.2 }); addItem('ghiveci', 9.5, 9.5);
  addItem('cada', 8.5, 0.45, 0, { w: 1.6 }); addItem('lavoar', 9.6, 3.0, 90, { w: 0.8 });
  addItem('bucatarie', 13, 0.32, 0, { w: 5.4, color: '#e8e1d3', color2: '#3a3530' }); addItem('masa', 13, 6.5, 0, { w: 2.4, d: 1.1, color: '#6b3f22' });
  for (const [x, y, r] of [[12.2, 5.85, 0], [13.8, 5.85, 0], [12.2, 7.15, 180], [13.8, 7.15, 180]]) addItem('scaun', x, y, r, { color: '#6b3f22' });
  addItem('candelabru', 13, 6.5, 0, { w: 0.9, h: 0.8, elev: 2.1 }); addItem('vaza', 13, 6.5, 0, { elev: 0.76 });
  // etaj
  addLevel0Copy();
  addRoom(0, 0, 7, 10, t('Dormitor matrimonial'), 'stejar'); addRoom(7, 4, 10, 10, t('Hol'), 'stejar'); addRoom(7, 0, 10, 4, t('Baie'), 'marmura'); addRoom(10, 5, 16, 10, t('Dormitor'), 'stejar'); addRoom(10, 0, 16, 5, t('Birou'), 'stejar');
  setWallH(2.9);
  setStyle(addOpening('window', 8.5, 10, { w: 1.4, h: 2.3, sill: 0 }), 'arcada');
  for (const x of [2, 5, 12, 14.5]) setStyle(addOpening('window', x, 10, { w: 1.2, h: 1.6, sill: 0.8 }), 'obloane');
  for (const x of [2, 5, 13]) setStyle(addOpening('window', x, 0, { w: 1.2, h: 1.5, sill: 0.9 }), 'obloane');
  setStyle(addOpening('window', 8.5, 0, { w: 0.7, h: 0.7, sill: 1.5 }), 'rotunda');
  addOpening('door', 7, 7); addOpening('door', 10, 7.5); addOpening('door', 10, 2.5); addOpening('door', 8.5, 4, { w: 0.8 });
  for (const o of P.openings) { o.frame = 'alb'; o.glaf = 'piatra'; }
  bedroom(3.5, 1.2, 0); addItem('dulap', 6.7, 6, 90, { w: 2 }); bedroom(13, 8.8, 180, false); officeSet(13, 5, 180, 5.6);
  addItem('balcon', 8.5, 10.7, 0, { w: 3.0, d: 1.2 });
  addItem('scara', 8.6, 6.4, 0, { w: 1.0, d: 3.2 });
  P.cur = 0;
  addItem('coloana_decor', 7.4, 11.5); addItem('coloana_decor', 9.6, 11.5); addItem('trepte', 8.5, 10.6, 0, { w: 2.8, d: 1.1, h: 0.17 });
  P.zones.push({ id: uid('z'), type: 'pavaj', pts: [[6.5, 10.2], [10.5, 10.2], [10.5, 12.3], [6.5, 12.3]] });
  P.paths.push({ id: uid('a'), pts: [[8.5, 12.3], [8.5, 22]], w: 2.0, mat: 'pietris' });
  addItem('fantana', 8.5, 17, 0); for (const x of [6.3, 10.7]) addItem('tuia', x, 12.6); for (const x of [1, 3, 5, 12, 14, 16]) addItem('tufis', x, 10.8, 0, { w: 1.0, h: 0.9 });
  addItem('flori', 3, 14, 0, { w: 4, d: 1.2 }); addItem('flori', 14, 14, 0, { w: 4, d: 1.2 });
  addItem('copac', -5, 3, 0, { w: 6, h: 9 }); addItem('copac', 21, 4, 0, { w: 6, h: 9.5 }); addItem('brad', -6, 16, 0, { h: 10 }); addItem('brad', 22, 17, 0, { h: 10 });
  for (const x of [5.5, 11.5]) addItem('felinar', x, 20);
  fenceLine('gard_zidarie', -8, 23, 25, 23, [[8.5, 4.4]], 4); addItem('poarta_auto', 8.5, 23, 0, { w: 4.4, color: '#1f2124' });
  P.env.hour = 16; P.env.north = 20; P.env.roof = 'patru_ape'; P.env.roofCover = 'tigla'; P.env.roofColor = '#8a3f2c'; P.env.wallColor = '#efe3cc';
  P.env.soclu = true; P.env.ancadrament = true; P.env.brau = true; P.env.allLevels = true;
}
function templateEtajModern() {
  P = emptyProject(); P.name = t('Casă modernă cu etaj și streșini din lemn');
  addRoom(0, 0, 9, 10, t('Living, bucătărie și dining'), 'stejar'); addRoom(9, 4, 12, 10, t('Hol'), 'beton'); addRoom(9, 0, 12, 4, t('Baie'), 'marmura'); addRoom(12, 0, 18.5, 10, t('Garaj'), 'beton');
  setWallH(3.0);
  addOpening('glasswall', 4.2, 10, { w: 6.0, h: 2.75 }); addOpening('glasswall', 0, 5, { w: 3.4, h: 2.75 });
  addOpening('pivot', 10.5, 10, { w: 1.3, h: 2.6 }); setStyle(addOpening('garage', 15.25, 10, { w: 5.0, h: 2.4 }), 'garaj', { frame: 'lemn' });
  setStyle(addOpening('window', 4.5, 0, { w: 3.2, h: 1.0, sill: 1.15 }), 'panoramica'); setStyle(addOpening('window', 10.5, 0, { w: 0.8, h: 0.6, sill: 1.7 }), 'panoramica');
  setStyle(addOpening('window', 18.5, 5, { w: 1.6, h: 0.6, sill: 1.7 }), 'panoramica');
  addOpening('door', 9, 7.5, { w: 1.0 }); addOpening('door', 10.5, 4, { w: 0.8 }); addOpening('door', 12, 8.8, { w: 0.9 });
  for (const o of P.openings) if (!isGarage(o.style)) o.frame = 'negru';
  facade(9, 10, 12, 10, 'piatra'); facade(12, 0, 18.5, 0, 'vopsea', '#2f3236'); facade(18.5, 0, 18.5, 10, 'vopsea', '#2f3236');
  livingSet(3.8, 7.2, 0, '#d9d4ca'); addItem('comoda_tv', 3.8, 4.8, 0, { w: 2.4 }); addItem('planta_mare', 0.6, 9.4); addItem('semineu', 8.6, 7.2, 90);
  addItem('bucatarie', 4.4, 0.32, 0, { w: 5.6, color: '#2f3135', color2: '#d8d3ca' }); addItem('insula', 4.4, 2.0, 0, { w: 2.6, color: '#d8d3ca' });
  for (const x of [3.6, 4.4, 5.2]) addItem('scaun', x, 2.75, 180, { color: '#a06a3c' });
  addItem('masa', 7.6, 2.6, 90, { w: 2.0, d: 0.95, color: '#3a2a1e' }); for (const y of [2.0, 3.2]) { addItem('scaun', 7.1, y, 270); addItem('scaun', 8.1, y, 90); }
  addItem('candelabru', 7.6, 2.6, 0, { w: 0.6, h: 0.6, elev: 2.2 }); for (const [x, y] of [[2, 5], [6, 5], [2, 8.5], [6, 8.5]]) addItem('spot_tavan', x, y, 0, { elev: 2.98 });
  addItem('scara_plutitoare', 10.5, 6.6, 0, { w: 0.95, d: 3.3, h: 3.25, color: '#3b2a20' }); addItem('planta_mare', 9.5, 5.0);
  addItem('dus', 9.5, 0.55, 0); addItem('lavoar', 11.6, 2.4, 90, { w: 0.9 }); addItem('wc', 9.4, 3.3, 270);
  addItem('masina', 15.25, 5.2, 0); addItem('raft', 18.2, 3, 270);
  // etaj: retras 1,5 m de la fațadă, cu terasă pe streașina dintre etaje
  addLevel0Copy();
  addRoom(0, 0, 6, 8.5, t('Dormitor matrimonial'), 'stejar'); addRoom(6, 3, 12, 8.5, t('Hol'), 'stejar'); addRoom(6, 0, 12, 3, t('Baie'), 'marmura');
  addRoom(12, 4.5, 16, 8.5, t('Birou'), 'nuc'); addRoom(12, 0, 16, 4.5, t('Dormitor'), 'stejar');
  setWallH(2.9);
  addOpening('glasswall', 3, 8.5, { w: 4.4, h: 2.55 }); setStyle(addOpening('window', 9, 8.5, { w: 3.6, h: 2.5, sill: 0.1 }), 'panoramica'); setStyle(addOpening('window', 14, 8.5, { w: 2.6, h: 2.3, sill: 0.3 }), 'panoramica');
  setStyle(addOpening('window', 3, 0, { w: 2.4, h: 1.4, sill: 0.9 }), 'panoramica'); setStyle(addOpening('window', 9, 0, { w: 1.4, h: 0.7, sill: 1.6 }), 'panoramica'); setStyle(addOpening('window', 14, 0, { w: 2.0, h: 1.5, sill: 0.8 }), 'panoramica');
  setStyle(addOpening('window', 0, 4.2, { w: 0.8, h: 2.3, sill: 0.2 }), 'panoramica'); setStyle(addOpening('window', 16, 2.2, { w: 1.4, h: 1.5, sill: 0.8 }), 'panoramica');
  addOpening('door', 6, 5.5); addOpening('door', 12, 6.5); addOpening('door', 12, 3.75, { w: 0.8 }); addOpening('door', 8, 3, { w: 0.8 });
  for (const o of P.openings) o.frame = 'negru';
  facade(12, 8.5, 16, 8.5, 'lemn'); facade(16, 0, 16, 8.5, 'lemn'); facade(6, 8.5, 12, 8.5, 'vopsea', '#2f3236'); facade(0, 0, 0, 8.5, 'vopsea', '#2f3236');
  bedroom(3, 1.2, 0); addItem('dulap', 5.7, 5.5, 90, { w: 1.8 }); addItem('perdea', 0.9, 8.32, 0, { w: 0.8 });
  bedroom(14, 1.1, 0, false); officeSet(14, 4.75, 0, 4);
  addItem('canapea', 8, 6.4, 180, { w: 2.2, color: '#6f7a80' }); addItem('covor', 8, 5.6, 0, { w: 2.4, d: 1.6, color: '#b8ad9c' }); addItem('planta_mare', 6.5, 8.0);
  addItem('cada', 9, 0.45, 0, { w: 1.7 }); addItem('lavoar', 11.6, 1.5, 90, { w: 1.0 });
  // terasa de pe streașină, cu parapet din sticlă
  for (const [x, w] of [[2.0, 5.0], [7.0, 5.0], [12.0, 5.0], [17.0, 5.0]]) addItem('balustrada', x - 1.05, 11.0, 0, { w });
  addItem('balustrada', -1.05, 9.75, 90, { w: 2.5 });
  addItem('fotoliu', 1.5, 9.8, 180, { color: '#d9d4ca' }); addItem('masuta', 2.6, 9.8); addItem('ghiveci_mare', 6.2, 10.4); addItem('ghiveci_mare', 16.6, 9.2);
  P.cur = 0;
  // intrare și curte
  // curtea laterală: terasă cu canapea în L, vatră de foc, alee din dale spre spate și spoturi în sol
  P.zones.push({ id: uid('z'), type: 'terasa', pts: [[-0.15, 0.6], [-6, 0.6], [-6, 9.4], [-0.15, 9.4]] });
  addItem('lounge', -3.6, 2.4, 0, { w: 3.2, d: 2.4 }); addItem('foc_gradina', -2.6, 4.6, 0, { w: 1.0 }); addItem('ghiveci_mare', -5.5, 8.8); addItem('ghiveci_mare', -0.7, 8.9);
  addItem('alee_dale', -3.2, -4, 0, { w: 1.1, d: 7 });
  for (const [x, y] of [[-6, -3], [-4, -6], [22, -4], [-4.5, 13], [9, -8], [-1.2, 11.6], [7.6, 11.6]]) addItem('spot_sol', x + 0.7, y + 0.7);
  addItem('trepte', 10.5, 10.75, 0, { w: 2.6, d: 1.4, h: 0.17 }); addItem('numar_casa', 11.75, 10.17, 0, { elev: 1.9 }); addItem('lamele', 8.6, 10.2, 0, { w: 0.8, h: 2.9 });
  addItem('aplica', 12.4, 10.15, 0); addItem('aplica', 18.1, 10.15, 0);
  P.paths.push({ id: uid('a'), pts: [[15.25, 10.2], [15.25, 20]], w: 5.2, mat: 'beton' });
  P.paths.push({ id: uid('a'), pts: [[10.5, 11.5], [10.5, 20]], w: 1.6, mat: 'dale' });
  addItem('jardiniera', 4.2, 11.2, 0, { w: 5.0 }); for (const x of [1.5, 3.3, 5.1, 6.9]) addItem('iarba_decorativa', x, 13); addItem('bolovan', 7.6, 14.2, 20, { w: 1.3, h: 0.6 });
  plantRow(0.5, 15.5, 8.5, 1.0); addItem('lavanda', 4.5, 17.5, 0, { w: 6 }); for (const y of [13, 16, 19]) addItem('bolard', 11.6, y);
  addItem('brad', -6, -3, 0, { h: 12 }); addItem('brad', -4, -6, 0, { h: 10 }); addItem('brad', 22, -4, 0, { h: 11 }); addItem('brad', 24, 3, 0, { h: 9 }); addItem('mesteacan', -4.5, 13); addItem('copac', 9, -8, 0, { w: 6, h: 9 });
  for (let y = -3; y <= 19; y += 1.4) addItem('tuia', -7.5, y);
  fenceLine('gard_metalic', -8, 21, 24, 21, [[15.25, 5.4], [10.5, 1.2]], 3); addItem('poarta_auto', 15.25, 21, 0, { w: 5.4 }); addItem('poarta', 10.5, 21, 0, { w: 1.2 });
  P.env.hour = 16.5; P.env.north = 15; P.env.roof = 'plat_streasina'; P.env.cornisa = true; P.env.fasciaColor = '#2c2f33'; P.env.wallColor = '#f4f3ef'; P.env.allLevels = true;
}
function templateCurteLux() {
  P = emptyProject(); P.name = t('Casă parter cu curte de lux luminată');
  addRoom(0, 0, 10, 9, t('Living, bucătărie și dining'), 'stejar'); addRoom(10, 0, 12.5, 9, t('Hol'), 'beton'); addRoom(12.5, 4.5, 18, 9, t('Dormitor matrimonial'), 'stejar'); addRoom(12.5, 0, 15.5, 4.5, t('Baie'), 'marmura'); addRoom(15.5, 0, 18, 4.5, t('Birou'), 'nuc');
  setWallH(3.1);
  addOpening('glasswall', 5, 9, { w: 8.0, h: 2.85 }); addOpening('glasswall', 15.25, 9, { w: 4.6, h: 2.85 }); addOpening('pivot', 11.25, 0, { w: 1.4, h: 2.7 });
  setStyle(addOpening('window', 4, 0, { w: 4.0, h: 1.0, sill: 1.3 }), 'panoramica'); setStyle(addOpening('window', 16.75, 0, { w: 1.6, h: 1.6, sill: 0.8 }), 'panoramica'); setStyle(addOpening('window', 14, 0, { w: 0.9, h: 0.6, sill: 1.7 }), 'panoramica');
  addOpening('door2', 10, 4.5, { w: 1.6 }); addOpening('door', 12.5, 6.75, { w: 0.9 }); addOpening('door', 12.5, 2.25, { w: 0.8 }); addOpening('door', 15.5, 2.25, { w: 0.9 });
  for (const o of P.openings) o.frame = 'negru';
  facade(10, 0, 12.5, 0, 'lemn'); facade(0, 0, 0, 9, 'piatra'); facade(18, 0, 18, 9, 'vopsea', '#2f3236'); facade(10, 9, 12.5, 9, 'piatra');
  livingSet(3.2, 6.2, 0, '#e3ddd2'); addItem('comoda_tv', 3.2, 3.6, 0, { w: 2.4 }); addItem('planta_mare', 0.6, 8.4); addItem('semineu', 0.35, 6, 270);
  addItem('bucatarie', 7.8, 0.32, 0, { w: 4.2, color: '#2f3135', color2: '#d8d3ca' }); addItem('insula', 7.8, 2.2, 0, { w: 2.6, color: '#d8d3ca' });
  for (const x of [7.0, 7.8, 8.6]) addItem('scaun', x, 2.95, 180, { color: '#a06a3c' });
  addItem('masa', 7.8, 5.8, 90, { w: 2.0, d: 0.95, color: '#3a2a1e' }); for (const y of [5.2, 6.4]) { addItem('scaun', 7.3, y, 270); addItem('scaun', 8.3, y, 90); }
  addItem('candelabru', 7.8, 5.8, 0, { w: 0.6, h: 0.6, elev: 2.3 }); for (const [x, y] of [[2, 4], [5, 4], [2, 7.5], [5, 7.5], [11.25, 2], [11.25, 6]]) addItem('spot_tavan', x, y, 0, { elev: 3.08 });
  bedroom(15.25, 5.6, 180); addItem('dus', 13.1, 0.55, 0); addItem('lavoar', 15.2, 2.8, 90, { w: 0.9 }); addItem('wc', 13, 3.6, 270); officeSet(18, 2.25, 90, 3.6);
  // curtea: terasă din lemn sub pergolă cu LED, piscină cu cascadă pe perete, iaz cu nuferi, alei din pietre rotunde
  P.zones.push({ id: uid('z'), type: 'terasa', pts: [[0, 9.15], [18, 9.15], [18, 12.2], [0, 12.2]] });
  // deck în jurul piscinei (nu peste ea)
  for (const [a, b, c, d] of [[7.6, 12.2, 17.4, 14.2], [7.6, 17.8, 17.4, 18.7], [7.6, 14.2, 8.5, 17.8], [16.5, 14.2, 17.4, 17.8]]) P.zones.push({ id: uid('z'), type: 'terasa', pts: [[a, b], [c, b], [c, d], [a, d]] });
  addItem('pergola_led', 4.2, 10.7, 0, { w: 7.0, d: 3.0, h: 2.75 }); addItem('lounge', 3.2, 10.75, 0, { w: 3.4, d: 2.3 }); addItem('masuta', 4.2, 11.2, 0, { w: 1.0, d: 0.6 });
  for (const x of [1.4, 7.0]) addItem('lampion_agatat', x, 10.9, 0, { elev: 1.95 }); addItem('lampion', 6.2, 11.6); addItem('lampion', 0.5, 11.8, 0, { w: 0.3, h: 0.45 });
  addItem('piscina', 12.5, 16.0, 0, { w: 7.4, d: 3.0 }); for (const x of [10.0, 11.6, 13.2]) addItem('sezlong', x, 13.4, 180);
  addItem('perete_cascada', 12.5, 19.6, 180, { w: 2.6, d: 0.85, h: 2.5 }); addItem('palmier', 8.8, 19.7, 0, { h: 4.6 }); addItem('palmier', 16.3, 19.7, 0, { h: 5.0 }); addItem('palmier', 17.6, 13.2, 0, { h: 4.0 });
  for (const x of [8.8, 16.3]) addItem('spot_sol', x + 0.5, 19.3); addItem('ghiveci_mare', 17.4, 10.0);
  addItem('iaz', 2.3, 17.6, 0, { w: 3.6, d: 2.3 }); addItem('balansoar', 6.0, 18.4, 180); addItem('lampion', 6.9, 18.1);
  addItem('pietre_rotunde', 5.2, 15.0, 0, { w: 0.75, d: 5.0 }); addItem('foc_gradina', 3.8, 14.2, 0, { w: 0.9 });
  addItem('copac', 0.6, 13.6, 0, { w: 3.0, h: 4.6, color: '#a2402c' }); addItem('mesteacan', 17.5, 20, 0, { h: 6 });
  addItem('bordura_pietris', 4, 20.4, 90, { w: 0.8, d: 7.6 }); addItem('bordura_pietris', -0.35, 15.5, 0, { w: 0.7, d: 9.2 });
  for (const [x, y] of [[1, 20.4], [2.6, 20.5], [4.4, 20.3], [6.3, 20.5], [-0.35, 13.2], [-0.4, 15.6], [-0.3, 19.2]]) addItem('tufis', x, y, 0, { w: 0.8, h: 0.7 });
  for (const [x, y] of [[1.8, 20.3], [3.5, 20.6], [5.4, 20.4], [-0.4, 14.4], [-0.35, 17.6]]) addItem('iarba_decorativa', x, y, 0, { w: 0.7, h: 0.8 });
  for (const y of [13.2, 15.4, 17.6]) addItem('bolard', 6.0, y);
  addItem('banda_led', 7.55, 15.45, 0, { d: 6.5 });
  // zidurile curții: zid cu LED în spate, gard din lamele cu iederă la stânga, zid cu nișe rotunde la dreapta
  fenceLine('perete_led', 19, 21, -1, 21, [], 4); fenceLine('gard_lamele', -1, 21, -1, 9.2, [], 3); fenceLine('perete_nise', 18.6, 9.4, 18.6, 21, [], 4);
  // fața casei
  addItem('trepte', 11.25, -0.75, 180, { w: 2.6, d: 1.4, h: 0.17 }); addItem('numar_casa', 12.2, -0.17, 180, { elev: 1.9 }); addItem('aplica', 10.4, -0.15, 180); addItem('aplica', 12.1, -0.15, 180);
  P.paths.push({ id: uid('a'), pts: [[11.25, -1.5], [11.25, -9]], w: 1.6, mat: 'dale' }); for (const y of [-3, -5.5, -8]) addItem('bolard', 12.4, y);
  addItem('jardiniera', 4, -0.6, 0, { w: 6 }); plantRow(0.5, -2.6, 8.5, 1.0); addItem('copac', -4, -5, 0, { w: 5, h: 8 }); addItem('brad', 23, 3, 0, { h: 9 }); addItem('brad', -5, 16, 0, { h: 10 }); addItem('brad', 23, 17, 0, { h: 11 });
  P.env.hour = 19; P.env.north = 200; P.env.roof = 'plat_streasina'; P.env.fasciaColor = '#2c2f33'; P.env.wallColor = '#f4f3ef';
}
// vilă modernă neagră cu etaj în consolă: ramă portal, lamele, zid din piatră, trepte cu LED, terasă peste garaj
function templateVilaNeagra(alba = false) {
  P = emptyProject(); P.name = alba ? t('Vilă albă contemporană cu ramă neagră') : t('Vilă modernă neagră cu etaj în consolă');
  // parter: living deschis, hol cu scară, baie, spălătorie și garaj dublu
  addRoom(0, 0, 10, 12, t('Living, bucătărie și dining'), 'stejar'); addRoom(10, 5, 14, 12, t('Hol'), 'marmura');
  addRoom(10, 2.5, 14, 5, t('Baie'), 'marmura'); addRoom(10, 0, 14, 2.5, t('Spălătorie'), 'gresie'); addRoom(14, 0, 20, 12, t('Garaj'), 'beton');
  setWallH(3.2);
  addOpening('glasswall', 5, 12, { w: 7.4, h: 2.95 }); addOpening('pivot', 11.3, 12, { w: 1.4, h: 2.95 }); setStyle(addOpening('window', 13.05, 12, { w: 1.5, h: 2.95, sill: 0 }), 'fixa');
  setStyle(addOpening('garage', 17, 12, { w: 5.0, h: 2.7 }), 'garaj', { frame: 'lemn' });
  addOpening('glasswall', 6.4, 0, { w: 6.4, h: 2.95 }); addOpening('glasswall', 0, 8.2, { w: 4.6, h: 2.95 });
  setStyle(addOpening('window', 12, 0, { w: 1.6, h: 0.6, sill: 1.8 }), 'panoramica'); setStyle(addOpening('window', 20, 6, { w: 2.4, h: 0.5, sill: 2.0 }), 'panoramica');
  addOpening('door', 10, 9.6, { w: 1.0 }); addOpening('door', 14, 10.6, { w: 0.9 }); addOpening('door', 11.2, 5, { w: 0.8 }); addOpening('door', 12.8, 2.5, { w: 0.8 });
  for (const o of P.openings) if (!isGarage(o.style)) o.frame = 'negru';
  const dk = alba ? null : '#2b2d31';
  if (dk) { facade(0, 0, 20, 0, 'vopsea', dk); facade(20, 0, 20, 12, 'vopsea', dk); facade(0, 12, 20, 12, 'vopsea', dk); facade(0, 0, 0, 12, 'vopsea', dk); }
  facade(10, 12, 14, 12, 'piatra'); facade(14, 12, 20, 12, 'lemn');
  // interior parter
  addItem('bucatarie', 0.32, 3.4, 270, { w: 5.0, color: '#26282b', color2: '#d8d3ca' }); addItem('insula', 2.2, 3.4, 270, { w: 2.6, color: '#d8d3ca' });
  addItem('masa', 6.3, 3.4, 0, { w: 2.4, d: 1.0, color: '#3a2a1e' }); for (const x of [5.6, 7.0]) { addItem('scaun', x, 4.15, 180); addItem('scaun', x, 2.65, 0); }
  addItem('candelabru', 6.3, 3.4, 0, { w: 0.6, h: 0.6, elev: 2.4 });
  livingSet(5.4, 9.4, 0, '#d9d4ca'); addItem('semineu', 9.62, 7.4, 270); addItem('planta_mare', 0.6, 11.4); addItem('planta_mare', 9.4, 11.4);
  for (const [x, y] of [[2.5, 6.5], [7.5, 6.5], [2.5, 10], [7.5, 10], [4.5, 1.5], [8, 1.5]]) addItem('spot_tavan', x, y, 0, { elev: 3.18 });
  addItem('scara_plutitoare', 13.4, 6.9, 0, { w: 0.95, d: 3.3, h: 3.45, color: '#2a2b2d' }); addItem('planta_mare', 10.6, 11.3); addItem('banca_moderna', 10.5, 7.5, 90);
  addItem('dus_walkin', 10.6, 3.75, 90); addItem('lavoar_suspendat', 13.6, 3.75, 270); addItem('wc_suspendat', 12.2, 4.6, 180); addItem('masina_spalat', 10.5, 0.5, 0);
  addItem('masina', 17, 6.5, 0, { color: '#1c1d20' }); addItem('raft', 19.6, 2.5, 270);
  // soffit sub consola etajului, cu spoturi și LED
  addItem('soffit', 7, 13.3, 0, { w: 14.2, d: 2.6, h: 0.24, elev: 3.2, color: '#1d1f22' });
  addItem('zid_piatra', 10.05, 13.25, 90, { w: 2.5, d: 0.45, h: 3.2 });
  addItem('trepte_led', 11.8, 12.85, 0, { w: 4.0, d: 1.5, h: 0.16 });
  addItem('numar_casa', 13.95, 12.15, 0, { elev: 1.7 });
  // etaj: iese 2,5 m în consolă peste intrare și living, terasă deasupra garajului
  addLevel0Copy();
  addRoom(0, 5, 6, 14.5, t('Dormitor matrimonial'), 'stejar'); addRoom(0, 1, 6, 5, t('Baie'), 'marmura'); addRoom(6, 5, 14, 9, t('Hol'), 'stejar');
  addRoom(6, 9, 10, 14.5, t('Dormitor'), 'stejar'); addRoom(10, 9, 14, 14.5, t('Dormitor'), 'stejar'); addRoom(6, 1, 10, 5, t('Baie'), 'marmura'); addRoom(10, 1, 14, 5, t('Birou'), 'nuc');
  setWallH(3.0);
  setStyle(addOpening('window', 3, 14.5, { w: 4.8, h: 2.6, sill: 0.15 }), 'fixa'); setStyle(addOpening('window', 8, 14.5, { w: 3.0, h: 2.6, sill: 0.15 }), 'fixa');
  setStyle(addOpening('window', 12, 14.5, { w: 2.6, h: 2.4, sill: 0.3 }), 'fixa');
  addOpening('glasswall', 14, 7, { w: 2.8, h: 2.6 }); setStyle(addOpening('window', 0, 8.2, { w: 0.9, h: 2.4, sill: 0.3 }), 'inalta'); setStyle(addOpening('window', 0, 12.4, { w: 2.6, h: 2.2, sill: 0.3 }), 'fixa');
  setStyle(addOpening('window', 3, 1, { w: 2.4, h: 1.0, sill: 1.3 }), 'panoramica'); setStyle(addOpening('window', 8, 1, { w: 1.6, h: 1.0, sill: 1.3 }), 'panoramica'); setStyle(addOpening('window', 12, 1, { w: 2.4, h: 1.6, sill: 0.8 }), 'panoramica');
  addOpening('door', 6, 7.2); addOpening('door', 3, 5, { w: 0.8 }); addOpening('door', 8, 9); addOpening('door', 11.5, 9); addOpening('door', 8, 5, { w: 0.8 }); addOpening('door', 11.5, 5);
  for (const o of P.openings) o.frame = 'negru';
  if (dk) { facade(0, 1, 14, 1, 'vopsea', dk); facade(14, 1, 14, 14.5, 'vopsea', dk); facade(0, 14.5, 14, 14.5, 'vopsea', dk); facade(0, 1, 0, 14.5, 'vopsea', dk); }
  facade(0, 14.5, 10, 14.5, 'lemn'); facade(6, 1, 14, 1, 'lemn');
  bedroom(3, 6.2, 0); addItem('dulap', 0.35, 11.2, 270, { w: 2.4 }); addItem('fotoliu', 4.8, 13.4, 200, { color: '#d9d4ca' });
  bedroom(8, 10.1, 0, false); bedroom(12, 10.1, 0, false);
  addItem('cada_libera', 3, 2.3, 0); addItem('lavoar_dublu', 5.6, 3, 270); addItem('wc_suspendat', 0.45, 4.2, 90); addItem('dus_walkin', 8, 1.6, 0); addItem('lavoar_suspendat', 9.6, 3.6, 270); addItem('wc_suspendat', 6.45, 4.2, 90);
  officeSet(12, 1.3, 0, 3); addItem('canapea', 9.5, 7.0, 90, { w: 2.0, color: '#6f7a80' }); addItem('planta_mare', 6.6, 8.5);
  // ramă portal în jurul volumului din consolă și lamele în fața dormitorului mic
  addItem('rama_portal', 5, 15.1, 0, { w: 10.7, d: 1.2, h: 3.65, elev: -0.3, t: 0.35, color: alba ? '#1c1d20' : '#e8e5de' });
  addItem('lamele_fatada', 12, 14.72, 0, { w: 3.6, d: 0.22, h: 3.0, color: '#141517' });
  // terasa de peste garaj: deck, parapet din sticlă, pergolă cu LED, lounge
  addItem('volum', 17.55, 6, 0, { w: 7.1, d: 14.2, h: 0.03, fin: 'vopsea', color: '#8a6a4a' });
  addItem('balustrada', 17.55, 13.0, 0, { w: 7.0 }); addItem('balustrada', 21.05, 6, 90, { w: 14.0 }); addItem('balustrada', 17.55, -1.0, 0, { w: 7.0 });
  addItem('pergola_led', 17.8, 9.6, 0, { w: 5.0, d: 3.6, h: 2.6 }); addItem('lounge', 17.8, 9.6, 0, { w: 3.2, d: 2.3 }); addItem('ghiveci_mare', 15, 12.4); addItem('ghiveci_mare', 20.5, 12.4); addItem('ghiveci_mare', 20.5, 0); addItem('sezlong', 16.4, 3, 0); addItem('sezlong', 18.4, 3, 0);
  P.cur = 0;
  // curtea din față: alee din dale mari, bolarzi, palmieri, ierburi și pietriș alb
  P.paths.push({ id: uid('a'), pts: [[11.8, 13.6], [11.8, 24]], w: 1.8, mat: 'dale' }); P.paths.push({ id: uid('a'), pts: [[17, 12.2], [17, 24]], w: 5.4, mat: 'pavele' });
  P.zones.push({ id: uid('z'), type: 'prundis_alb', pts: [[0.2, 12.4], [9.6, 12.4], [9.6, 15.2], [0.2, 15.2]] });
  for (const y of [15.5, 18, 20.5, 23]) { addItem('bolard_cub', 10.6, y); addItem('banda_led', 13.0, y, 90, { w: 2.0 }); }
  for (const y of [14.5, 18.5, 22.5]) addItem('spot_sol', 14.0, y);
  addItem('palmier', -4.6, 18.5, 0, { h: 5.4 }); addItem('palmier', 9.0, 20.2, 0, { h: 4.4 }); addItem('palmier', 21.4, 15.0, 0, { h: 5.0 });
  plantRow(0.6, 16.0, 9.0, 1.2); addItem('jardiniera', 5, 12.75, 0, { w: 7.0, color: '#1d1f22' });
  for (const x of [0.6, 3.2, 6.0, 8.8]) addItem('spot_sol', x, 15.4);
  fenceLine('gard_lamele', -6, 25, 9, 25, [], 3); fenceLine('gard_lamele', 21, 25, 26, 25, [], 3);
  addItem('poarta_auto_lamele', 17, 25, 0, { w: 6.0 }); addItem('poarta_lamele', 11.8, 25, 0, { w: 1.6 }); fenceLine('perete_led', 13, 25, 14, 25, [], 1); fenceLine('perete_led', 9, 25, 10.8, 25, [], 2);
  // spate: terasă cu piscină, șezlonguri, foc de grădină și copaci
  P.zones.push({ id: uid('z'), type: 'terasa', pts: [[-1, -0.15], [11, -0.15], [11, -4.5], [-1, -4.5]] });
  addItem('piscina', 5, -7.6, 0, { w: 9.0, d: 3.6 }); for (const x of [1.5, 3, 7, 8.5]) addItem('sezlong', x, -4.0, 0);
  P.zones.push({ id: uid('z'), type: 'pavaj', pts: [[-1, -4.5], [11, -4.5], [11, -10.4], [-1, -10.4]] });
  addItem('foc_gradina', -3.6, -3, 0, { w: 1.0 }); addItem('lounge', -3.6, -5.2, 0, { w: 3.0, d: 2.2 }); addItem('palmier', -1.8, -11, 0, { h: 5 }); addItem('palmier', 12, -9, 0, { h: 4.6 });
  for (const [x, y] of [[-8, 4], [-7, 14], [26, 3], [26, 18], [24, -8], [-7, -9]]) addItem('tuia', x, y, 0, { h: 4.2 });
  addItem('copac', -10, 24, 0, { w: 5, h: 7 }); addItem('copac', 25, 11, 0, { w: 5, h: 7.5 });
  P.env.hour = 17.6; P.env.lights = 'on'; P.env.north = 200; P.env.roof = 'plat_streasina'; P.env.cornisa = true; P.env.fasciaColor = '#1a1b1d'; P.env.wallColor = '#f3f1ec'; P.env.allLevels = true;
  if (alba) { P.env.fasciaColor = '#f3f1ec'; P.env.hour = 16.5; P.env.lights = 'auto'; }
}
// modelele din galerie: [cheie, nume, descriere]
const TEMPLATES = [
  ['vila_neagra', 'Vilă modernă neagră cu etaj în consolă', '430 m² pe două niveluri, etaj în consolă cu ramă portal, lemn și lamele de aluminiu, zid din piatră luminat, trepte plutitoare cu LED, garaj dublu cu terasă deasupra, piscină și palmieri.'],
  ['vila_alba', 'Vilă albă contemporană cu ramă neagră', '430 m² pe două niveluri, volum alb în consolă cu ramă portal neagră, lemn pe fațadă, zid din piatră, garaj dublu cu terasă și pergolă, piscină și palmieri.'],
  ['curte_lux', 'Casă parter cu curte de lux luminată', '160 m², curte de seară cu pergolă cu LED, piscină cu cascadă pe perete, iaz cu nuferi, balansoar, palmieri, zid cu nișe rotunde și gard din lamele cu iederă.'],
  ['etaj_modern', 'Casă modernă cu etaj și streșini din lemn', '235 m² pe două niveluri, streșini late cu lambriu de lemn și LED, terasă cu parapet din sticlă, garaj cu ușă din lemn, rame negre, piatră și lemn pe fațadă.'],
  ['casa_tabla', 'Casă modernă cu acoperiș din tablă', '120 m², acoperiș în două ape fără streașină, tablă fălțuită, ușă pivot, ferestre rotunde și înclinate, fațadă cu lemn.'],
  ['casa_o_apa', 'Casă cu acoperiș într-o apă', '125 m², acoperiș modern într-o singură pantă, perete de sticlă, ușă cu sticlă, lamele de lemn, ferestre rotunde.'],
  ['vila_clasica', 'Vilă clasică cu ferestre arcuite', '320 m² pe două niveluri, ferestre arcuite, obloane, soclu din piatră, ancadramente, coloane, balcon și fântână.'],
  ['parter_modern', 'Casă parter modernă cu streașină lată', '150 m², living deschis cu pereți de sticlă, streașină cu lemn și LED, fațadă cu lemn și piatră, piscină, terasă și grădină cu ierburi decorative.'],
  ['parter_l', 'Casă parter în L cu curte interioară', '175 m², curte cu piscină între cele două aripi, pereți de sticlă spre curte, garaj descoperit, gard din zidărie.'],
  ['parter_4ape', 'Casă parter cu acoperiș în patru ape', '140 m², acoperiș jos cu streașină lată, living cu perete de sticlă, piscină, pergolă și gard din lemn.'],
  ['parter_garaj', 'Casă parter cu garaj', '200 m², garaj închis cu ușă secțională, placare cu lemn, alee pentru mașină și poartă culisantă.'],
  ['vila', 'Vilă cu hol de onoare', '2 niveluri, 610 m², hol dublu înalt cu scară imperială, scară rulantă, lift și candelabru, garaj dublu, piscină, fântână, porți și gard din zidărie.'],
  ['casa_moderna', 'Casă modernă cu acoperiș plat', '2 niveluri, 250 m², pereți de sticlă, balcon cu parapet din sticlă, piscină lungă, spoturi și aplice.'],
  ['bloc', 'Bloc de locuințe P+3', '4 niveluri, 8 apartamente cu 2 camere, casa scării cu lift, balcoane și parcare.'],
  ['duplex', 'Duplex (două case lipite)', '2 locuințe oglindite, câte 2 niveluri, grădini separate, porți și gard metalic.'],
  ['casa_etaj', 'Casă cu etaj și grădină', 'Parter și etaj, scară în L, alei, terasă, iaz și lumini de grădină.'],
  ['casa', 'Casă cu grădină', 'Un nivel, 3 camere, piscină și copaci.'],
  ['casa_familie', 'Casă de familie cu 3 dormitoare și garaj', '140 m², living, bucătărie, 3 dormitoare, birou, baie, alee cu pavele și gard din fier forjat.'],
  ['casa_scandinava', 'Casă scandinavă cu terasă din lemn', '95 m², acoperiș în două ape, living larg cu ieșire pe terasă din lemn, 2 dormitoare și baie.'],
  ['casa_compacta', 'Casă compactă modernă', '70 m², acoperiș plat cu streașină, perete glisant spre terasă, gard din beton și alee cu LED.'],
  ['casa_vacanta', 'Casă de vacanță cu foișor și piscină', '75 m², terasă din lemn, piscină ovală, foișor, palmieri și șezlonguri.'],
  ['casa_mica', 'Casă mică', '60 m², living cu bucătărie, dormitor și baie, gard și poartă din lemn.'],
  ['apartament', 'Apartament 2 camere', 'Plan de apartament mobilat.'],
  ['gol', 'Plan gol', 'Începi de la zero: desenezi pereții, ușile și ferestrele.'],
];

// ================= Istoric (anulare / refacere) și salvare =================
let history = [], hIndex = -1;
function snapshot() { return JSON.stringify(P); }
function commit() {
  const s = snapshot();
  if (history[hIndex] === s) return;
  history = history.slice(0, hIndex + 1); history.push(s);
  if (history.length > 120) history.shift();
  hIndex = history.length - 1;
  if (!lsSet(STORE_KEY, s)) lsOk(false);
  scheduleStore();
  updateUndo();
}
function restore(s) { P = normalize(JSON.parse(s)); sel = null; refreshAll(); }
function undo() { if (hIndex > 0) { hIndex--; restore(history[hIndex]); updateUndo(); saveLocal(); } }
function redo() { if (hIndex < history.length - 1) { hIndex++; restore(history[hIndex]); updateUndo(); saveLocal(); } }
function saveLocal() { if (!lsSet(STORE_KEY, snapshot())) lsOk(false); }
function updateUndo() { $('#undo').disabled = hIndex <= 0; $('#redo').disabled = hIndex >= history.length - 1; }

function changed(rebuild = true) {
  if (rebuild) rebuild3D();
  draw2D(); renderProps(); commit();
}
// ================= Niveluri =================
function syncLevelUI() {
  const html = P.levels.map((L, i) => `<button class="chip ${i === P.cur ? 'on' : ''}" data-lvl="${i}" title="${esc(L.name)}">${esc(L.name)}</button>`).join('') + `<button class="chip" data-lvladd title="${t('Adaugă nivel deasupra')}">＋ ${t('Nivel')}</button>`;
  $$('.lvlbar').forEach((bar) => { bar.innerHTML = html; });
  $('#lvlAllBtn').hidden = P.levels.length < 2; $('#lvlAllBtn').classList.toggle('on', !!P.env.allLevels);
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('.lvlbar [data-lvl], .lvlbar [data-lvladd]'); if (!b) return;
  if (b.hasAttribute('data-lvladd')) addLevel(); else setLevel(+b.dataset.lvl);
});
function setLevel(i) {
  if (i === P.cur || !P.levels[i]) return;
  const dy = levelElev(i) - levelElev(P.cur);
  P.cur = i; sel = null; wallChain = null; pathDraft = null;
  // camera urcă sau coboară odată cu nivelul (în modul persoană rămâi la înălțimea ochilor)
  camera.position.y += dy; controls.target.y += dy; controls.update();
  syncLevelUI(); rebuild3D(); draw2D(); renderProps(); commit();
  toast(`${t('Lucrezi pe')}: ${P.levels[i].name}`);
}
function addLevel() {
  const topI = P.levels.length - 1, src = P.levels[topI], L = newLevel(levelName(topI + 1));
  const keep = P.cur; P.cur = topI; const ext = new Map(src.walls.map((w) => [w.id, isExterior(w)])); P.cur = keep;
  const ids = {};
  for (const w of src.walls) { const nw = { ...w, id: uid('w') }; ids[w.id] = nw.id; L.walls.push(nw); }
  for (const o of src.openings) {
    if (!ids[o.wall]) continue;
    if (o.type === 'window') L.openings.push({ ...o, id: uid('o'), wall: ids[o.wall] });
    else if (ext.get(o.wall)) L.openings.push({ ...o, id: uid('o'), wall: ids[o.wall], type: 'window', style: 'normala', w: Math.min(1.4, o.w + 0.3), h: 1.4, sill: 0.9 });
    else L.openings.push({ ...o, id: uid('o'), wall: ids[o.wall] });
  }
  for (const r of src.rooms) L.rooms.push({ ...r, id: uid('r'), pts: r.pts.map((p) => [...p]) });
  P.levels.push(L);
  const dy = levelElev(topI + 1) - levelElev(P.cur);
  P.cur = topI + 1; sel = null;
  camera.position.y += dy; controls.target.y += dy; controls.update();
  syncLevelUI(); changed();
  toast(t('Nivel adăugat. Pune o scară pe nivelul de jos ca să urci.'));
}
function deleteLevel() {
  if (P.levels.length < 2) return;
  if (!confirm(t('Ștergi nivelul') + ` „${P.levels[P.cur].name}”?`)) return;
  const dy = -levelElev(P.cur);
  P.levels.splice(P.cur, 1); P.cur = Math.max(0, P.cur - 1); sel = null;
  camera.position.y += dy + levelElev(P.cur); controls.target.y += dy + levelElev(P.cur); controls.update();
  syncLevelUI(); changed();
}
$('#lvlAllBtn').addEventListener('click', () => { P.env.allLevels = !P.env.allLevels; syncLevelUI(); rebuild3D(); commit(); });

function refreshAll() { syncLevelUI(); if ($('#instBtn')) { $('#instBtn').classList.toggle('on', instState().on); $('#doorBtn').classList.toggle('on', instState().doors); } $('#hqBtn').classList.toggle('on', !!P.env.hq); $('#cutBtn').classList.toggle('on', !!P.env.cutaway); $('#explodeBtn').classList.toggle('on', !!P.env.explode); $('#projName').value = P.name; rebuild3D(); draw2D(); renderProps(); applyEnv(); }

// ================= Vizualizarea 2D =================
const c2d = $('#c2d'), g2 = c2d.getContext('2d');
const view = { s: 50, ox: 60, oy: 60 };
let tool = 'select', sel = null; // sel = {kind:'item'|'wall'|'room'|'opening', id}
let hover = null, drag = null, wallChain = null, roomDraft = null, measure = null, mouseW = null, pathDraft = null;
const ZONE_TINT = { gazon: '#a9d18e', flori: '#eab0c6', pietris: '#e2dccf', terasa: '#d9b98f', pavaj: '#cdc7bd', apa: '#93cbe6' };
const PATH_TINT = { pavele: '#bdb6ac', pavele_rosii: '#c98f77', dale: '#d3cfc7', piatra: '#aaa59c', pietris: '#ded8cb', lemn: '#b98c5e' };
let dpr = 1;

const toS = (x, y) => [x * view.s + view.ox, y * view.s + view.oy];
const toW = (px, py) => [(px - view.ox) / view.s, (py - view.oy) / view.s];
const snapV = (v, e) => (e && e.shiftKey ? r2(v) : Math.round(v / 0.05) * 0.05);

function resize2D() {
  const r = c2d.getBoundingClientRect();
  dpr = Math.min(2, window.devicePixelRatio || 1);
  c2d.width = Math.max(1, r.width * dpr); c2d.height = Math.max(1, r.height * dpr);
  draw2D();
}

function bounds() {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  const add = (x, y) => { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); };
  for (const w of P.walls) { add(w.x1, w.y1); add(w.x2, w.y2); }
  for (const it of P.items) { const r = Math.max(it.w, it.d) / 2; add(it.x - r, it.y - r); add(it.x + r, it.y + r); }
  for (const z of P.zones) z.pts.forEach((p) => add(...p));
  for (const pa of P.paths) pa.pts.forEach((p) => add(...p));
  if (!isFinite(a)) return { x1: -1, y1: -1, x2: 8, y2: 6 };
  return { x1: a, y1: b, x2: c, y2: d };
}
function zoomFit() {
  const r = c2d.getBoundingClientRect(), b = bounds();
  const pad = 40, w = Math.max(1, b.x2 - b.x1), h = Math.max(1, b.y2 - b.y1);
  view.s = Math.max(8, Math.min(140, Math.min((r.width - pad * 2) / w, (r.height - pad * 2 - 30) / h)));
  view.ox = (r.width - w * view.s) / 2 - b.x1 * view.s;
  view.oy = (r.height - h * view.s) / 2 - b.y1 * view.s - 10;
  draw2D();
}

const FLOOR_TINT = { stejar: '#efe2cf', nuc: '#e2d3c5', frasin: '#f5eee0', gresie: '#eef0f2', marmura: '#f3f3f1', ardezie: '#dfe1e4', beton: '#e6e5e2' };

// planStyle: null = editorul; { accent, mobila } = planul de vânzare (alb, pereți negri, fără grilă și ajutoare)
let planStyle = null;
function draw2D() {
  const r = c2d.getBoundingClientRect(), W = r.width, H = r.height;
  g2.setTransform(dpr, 0, 0, dpr, 0, 0);
  g2.fillStyle = planStyle ? '#ffffff' : '#fbfcfd'; g2.fillRect(0, 0, W, H);
  if (planStyle) return drawSalePlan();
  // grilă
  const step = view.s >= 30 ? 0.5 : 1;
  const [wx0, wy0] = toW(0, 0), [wx1, wy1] = toW(W, H);
  g2.lineWidth = 1;
  for (let x = Math.floor(wx0 / step) * step; x <= wx1; x += step) {
    const [sx] = toS(x, 0); g2.strokeStyle = Math.abs(x % 1) < 1e-6 ? '#e3e8ee' : '#f0f3f6';
    g2.beginPath(); g2.moveTo(Math.round(sx) + 0.5, 0); g2.lineTo(Math.round(sx) + 0.5, H); g2.stroke();
  }
  for (let y = Math.floor(wy0 / step) * step; y <= wy1; y += step) {
    const [, sy] = toS(0, y); g2.strokeStyle = Math.abs(y % 1) < 1e-6 ? '#e3e8ee' : '#f0f3f6';
    g2.beginPath(); g2.moveTo(0, Math.round(sy) + 0.5); g2.lineTo(W, Math.round(sy) + 0.5); g2.stroke();
  }
  drawUnderlay();
  // nivelul de dedesubt, estompat, ca reper pentru etaj
  const below = P.levels[P.cur - 1];
  if (below) {
    g2.lineCap = 'square'; g2.strokeStyle = 'rgba(45,49,56,.16)';
    for (const w of below.walls) { const [a, b] = toS(w.x1, w.y1), [c, d] = toS(w.x2, w.y2); g2.lineWidth = Math.max(2, w.t * view.s); g2.beginPath(); g2.moveTo(a, b); g2.lineTo(c, d); g2.stroke(); }
    g2.lineCap = 'butt'; g2.setLineDash([5, 4]); g2.strokeStyle = 'rgba(194,65,12,.55)'; g2.lineWidth = 1.5;
    for (const h of stairHoles(P.cur - 1)) { g2.beginPath(); h.forEach(([x, y], i) => { const [sx, sy] = toS(x, y); i ? g2.lineTo(sx, sy) : g2.moveTo(sx, sy); }); g2.closePath(); g2.stroke(); }
    g2.setLineDash([]);
  }
  // grădina: zone și alei
  for (const z of P.zones) {
    g2.beginPath(); z.pts.forEach(([x, y], i) => { const [sx, sy] = toS(x, y); i ? g2.lineTo(sx, sy) : g2.moveTo(sx, sy); }); g2.closePath();
    g2.fillStyle = ZONE_TINT[z.type] || '#a9d18e'; g2.fill();
    g2.strokeStyle = isSel('zone', z.id) ? '#2a7de1' : 'rgba(60,90,50,.35)'; g2.lineWidth = isSel('zone', z.id) ? 3 : 1; g2.stroke();
    if (view.s >= 18) { const [cx, cy] = toS(...polyCenter(z.pts)); g2.font = '11px system-ui, sans-serif'; g2.fillStyle = 'rgba(29,39,51,.6)'; g2.textAlign = 'center'; g2.textBaseline = 'middle'; g2.fillText(t((ZONE_TYPES[z.type] || ZONE_TYPES.gazon).name), cx, cy); }
  }
  const strokePath = (pts, w, col) => { g2.lineJoin = 'round'; g2.lineCap = 'round'; g2.strokeStyle = col; g2.lineWidth = Math.max(2, w * view.s); g2.beginPath(); pts.forEach(([x, y], i) => { const [sx, sy] = toS(x, y); i ? g2.lineTo(sx, sy) : g2.moveTo(sx, sy); }); g2.stroke(); g2.lineJoin = 'miter'; g2.lineCap = 'butt'; };
  for (const pa of P.paths) {
    if (isSel('path', pa.id)) strokePath(pa.pts, pa.w + 6 / view.s, '#2a7de1');
    strokePath(pa.pts, pa.w, PATH_TINT[pa.mat] || '#bdb6ac');
  }
  if (pathDraft) strokePath(mouseW ? [...pathDraft, mouseW] : pathDraft, 1.2, 'rgba(42,125,225,.45)');
  // camere
  for (const rm of P.rooms) {
    g2.beginPath(); rm.pts.forEach(([x, y], i) => { const [sx, sy] = toS(x, y); i ? g2.lineTo(sx, sy) : g2.moveTo(sx, sy); }); g2.closePath();
    g2.fillStyle = FLOOR_TINT[rm.floor] || '#efe7da'; g2.fill();
    if (isSel('room', rm.id)) { g2.strokeStyle = '#2a7de1'; g2.lineWidth = 3; g2.setLineDash([8, 5]); g2.stroke(); g2.setLineDash([]); }
  }
  // obiecte joase (covoare, piscine) sub pereți
  const low = P.items.filter((i) => i.h <= 0.06), rest = P.items.filter((i) => i.h > 0.06);
  low.forEach(drawItem2D);
  // pereți
  g2.lineCap = 'square';
  for (const w of P.walls) {
    const [a, b] = toS(w.x1, w.y1), [c, d] = toS(w.x2, w.y2);
    g2.strokeStyle = isSel('wall', w.id) ? '#2a7de1' : (hover && hover.kind === 'wall' && hover.id === w.id ? '#4a5563' : '#2d3138');
    g2.lineWidth = Math.max(3, w.t * view.s);
    g2.beginPath(); g2.moveTo(a, b); g2.lineTo(c, d); g2.stroke();
  }
  g2.lineCap = 'butt';
  // goluri (uși, ferestre)
  // sectorul de deschidere al ușilor: colorat plin, roșu când o piesă de mobilier intră în el
  const swings = INST.swingSectors(P), swingPath = (poly) => { g2.beginPath(); poly.forEach(([x, y], i) => { const [sx, sy] = toS(x, y); i ? g2.lineTo(sx, sy) : g2.moveTo(sx, sy); }); g2.closePath(); };
  for (const z of swings) { swingPath(z.poly); g2.fillStyle = z.hits.length ? 'rgba(229,72,77,.28)' : 'rgba(42,125,225,.10)'; g2.fill(); }
  for (const o of P.openings) drawOpening2D(o);
  rest.sort((a, b) => (a.elev || 0) - (b.elev || 0)).forEach(drawItem2D);
  for (const z of swings) if (z.hits.length) {
    swingPath(z.poly); g2.fillStyle = 'rgba(229,72,77,.30)'; g2.fill(); g2.strokeStyle = 'rgba(200,40,45,.9)'; g2.lineWidth = 1.5; g2.stroke();
    if (view.s >= 18) {
      const [cx, cy] = toS(z.poly.reduce((a, p) => a + p[0], 0) / z.poly.length, z.poly.reduce((a, p) => a + p[1], 0) / z.poly.length);
      const txt = '🚪 ' + t('Ușa lovește') + ': ' + z.hits.map((it) => t((BY_TYPE[it.type] || {}).name || it.type)).join(', ');
      g2.font = '600 11px system-ui, sans-serif'; g2.textAlign = 'center'; g2.textBaseline = 'middle';
      const tw = g2.measureText(txt).width + 10; g2.fillStyle = 'rgba(200,40,45,.92)'; roundRect(cx - tw / 2, cy - 9, tw, 18, 5); g2.fill();
      g2.fillStyle = '#fff'; g2.fillText(txt, cx, cy + 1);
    }
  }
  // etichete camere
  g2.textAlign = 'center'; g2.textBaseline = 'middle';
  for (const rm of P.rooms) {
    const [cx, cy] = toS(...polyCenter(rm.pts));
    if (view.s < 18) continue;
    g2.font = '600 12px system-ui, sans-serif'; g2.fillStyle = 'rgba(29,39,51,.75)';
    g2.fillText(rm.name, cx, cy - 8);
    g2.font = '11px system-ui, sans-serif'; g2.fillStyle = 'rgba(29,39,51,.55)';
    g2.fillText(fmt(polyArea(rm.pts)) + ' m²', cx, cy + 8);
  }
  // cote pentru peretele selectat
  if (sel && sel.kind === 'wall') { const w = getWall(sel.id); if (w) { dimLine(w.x1, w.y1, w.x2, w.y2, w.t / 2 + 0.35); drawHandle(w.x1, w.y1); drawHandle(w.x2, w.y2); } }
  // previzualizări pentru unelte
  if (wallChain && mouseW) {
    const p = wallChain[wallChain.length - 1];
    const [a, b] = toS(p[0], p[1]), [c, d] = toS(mouseW[0], mouseW[1]);
    g2.strokeStyle = 'rgba(42,125,225,.6)'; g2.lineWidth = Math.max(3, 0.15 * view.s); g2.lineCap = 'square';
    g2.beginPath(); g2.moveTo(a, b); g2.lineTo(c, d); g2.stroke(); g2.lineCap = 'butt';
    dimLine(p[0], p[1], mouseW[0], mouseW[1], 0.4);
  }
  if (roomDraft) {
    const { x1, y1, x2, y2 } = roomDraft;
    const [a, b] = toS(Math.min(x1, x2), Math.min(y1, y2));
    g2.fillStyle = 'rgba(42,125,225,.12)'; g2.strokeStyle = '#2a7de1'; g2.lineWidth = 2;
    g2.fillRect(a, b, Math.abs(x2 - x1) * view.s, Math.abs(y2 - y1) * view.s);
    g2.strokeRect(a, b, Math.abs(x2 - x1) * view.s, Math.abs(y2 - y1) * view.s);
    dimLine(Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.min(y1, y2), 0.35);
    dimLine(Math.max(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2), 0.35);
  }
  for (const d of P.dims) { dimLine(d.x1, d.y1, d.x2, d.y2, 0, isSel('dim', d.id) ? '#2a7de1' : '#334155'); for (const [x, y] of [[d.x1, d.y1], [d.x2, d.y2]]) { const [sx, sy] = toS(x, y); g2.fillStyle = isSel('dim', d.id) ? '#2a7de1' : '#334155'; g2.fillRect(sx - 2.5, sy - 2.5, 5, 5); } }
  for (const l of P.labels) {
    const [sx, sy] = toS(l.x, l.y);
    g2.font = `600 ${l.size || 14}px system-ui, sans-serif`; g2.textAlign = 'center'; g2.textBaseline = 'middle';
    const tw = g2.measureText(l.text).width + 12, th = (l.size || 14) + 8;
    g2.fillStyle = 'rgba(255,255,255,.9)'; g2.strokeStyle = isSel('label', l.id) ? '#2a7de1' : 'rgba(30,40,50,.25)'; g2.lineWidth = isSel('label', l.id) ? 2 : 1;
    roundRect(sx - tw / 2, sy - th / 2, tw, th, 5); g2.fill(); g2.stroke();
    g2.fillStyle = '#1d2733'; g2.fillText(l.text, sx, sy + 1);
  }
  if (measure) { g2.setLineDash([6, 4]); dimLine(measure.x1, measure.y1, measure.x2, measure.y2, 0, measure.keep ? '#334155' : '#c2410c'); g2.setLineDash([]); }
  if (OPENING_TOOLS[tool] && mouseW) {
    const hit = nearestWall(mouseW[0], mouseW[1], 0.6);
    if (hit) { const w = hit.wall, L = wallLen(w), ux = (w.x2 - w.x1) / L, uy = (w.y2 - w.y1) / L; const half = OPENING_TOOLS[tool].w / 2;
      const [a, b] = toS(w.x1 + ux * (hit.t - half), w.y1 + uy * (hit.t - half)), [c, d] = toS(w.x1 + ux * (hit.t + half), w.y1 + uy * (hit.t + half));
      g2.strokeStyle = 'rgba(232,137,43,.85)'; g2.lineWidth = Math.max(4, w.t * view.s + 2); g2.beginPath(); g2.moveTo(a, b); g2.lineTo(c, d); g2.stroke(); }
  }
  { const I = instState();
    if (I.on && instPlan && instPlan.levels[P.cur]) INST.draw2D(g2, toS, instPlan.levels[P.cur], I, view.s);
    if (I.doors) for (const z of INST.checkDoors(P.levels[P.cur])) {
      g2.fillStyle = z.hits.length ? 'rgba(229,72,77,.45)' : 'rgba(47,179,107,.22)';
      g2.beginPath(); z.poly.forEach(([x, y], i) => { const [sx, sy] = toS(x, y); i ? g2.lineTo(sx, sy) : g2.moveTo(sx, sy); }); g2.closePath(); g2.fill();
    } }
  drawScale(W, H);
}

// Planul de vânzare: ca planurile din anunțuri (pereți negri plini, camere albe sau nuanța firmei,
// mobila în contur subțire, numele și m² mari pe fiecare cameră). Folosește aceleași date ca editorul.
function drawSalePlan() {
  const st = planStyle, k = view.s / 50;
  const poly = (pts) => { g2.beginPath(); pts.forEach(([x, y], i) => { const [sx, sy] = toS(x, y); i ? g2.lineTo(sx, sy) : g2.moveTo(sx, sy); }); g2.closePath(); };
  for (const rm of P.rooms) { poly(rm.pts); g2.fillStyle = rm.terasa ? '#f1f1ef' : (st.accent ? hexA(st.accent, 0.10) : '#ffffff'); g2.fill(); }
  if (st.mobila !== false) for (const it of P.items) {
    const c = BY_TYPE[it.type] || {}; if (it.h <= 0.02 && !/piscin/.test(it.type)) continue;
    const [sx, sy] = toS(it.x, it.y); g2.save(); g2.translate(sx, sy); g2.rotate(it.rot * DEG);
    const w = it.w * view.s, d = it.d * view.s;
    g2.fillStyle = it.type === 'scara' ? '#ffffff' : 'rgba(255,255,255,.85)'; g2.strokeStyle = '#8a8f96'; g2.lineWidth = Math.max(0.8, 1.1 * k);
    roundRect(-w / 2, -d / 2, w, d, Math.min(4 * k, w / 6, d / 6)); g2.fill(); g2.stroke();
    if (it.type === 'scara') { const n = Math.max(4, Math.round(it.d / 0.27)); g2.beginPath(); for (let i = 1; i < n; i++) { const y = -d / 2 + d * i / n; g2.moveTo(-w / 2, y); g2.lineTo(w / 2, y); } g2.stroke(); }
    void c; g2.restore();
  }
  g2.lineCap = 'square'; g2.strokeStyle = '#151515';
  for (const w of P.walls) { const [a, b] = toS(w.x1, w.y1), [c, d] = toS(w.x2, w.y2); g2.lineWidth = Math.max(2, w.t * view.s); g2.beginPath(); g2.moveTo(a, b); g2.lineTo(c, d); g2.stroke(); }
  g2.lineCap = 'butt';
  for (const o of P.openings) drawOpening2D(o);
  g2.textAlign = 'center'; g2.textBaseline = 'middle';
  for (const rm of P.rooms) {
    const [cx, cy] = toS(...polyCenter(rm.pts)), A = polyArea(rm.pts); if (A < 0.6) continue;
    const big = Math.max(9, Math.min(15 * k, Math.sqrt(A) * 4.2 * k)), arie = st.arie ? st.arie(rm) : A;
    // contur alb în jurul literelor, ca textul să se citească și peste mobilă
    const scrie = (s2, y, cul) => { g2.lineJoin = 'round'; g2.strokeStyle = 'rgba(255,255,255,.92)'; g2.lineWidth = Math.max(3, big * 0.28); g2.strokeText(s2, cx, y); g2.fillStyle = cul; g2.fillText(s2, cx, y); g2.lineJoin = 'miter'; };
    g2.font = `600 ${big}px system-ui, sans-serif`; scrie(rm.name, cy - big * 0.62, '#1b1b1b');
    g2.font = `${big * 0.86}px system-ui, sans-serif`; scrie(fmt(arie) + ' m²', cy + big * 0.62, st.accent || '#4a4f56');
  }
  for (const l of P.labels) { const [sx, sy] = toS(l.x, l.y); g2.font = `600 ${(l.size || 14) * k}px system-ui, sans-serif`; g2.fillStyle = '#1b1b1b'; g2.fillText(l.text, sx, sy); }
}

function isSel(kind, id) { return sel && sel.kind === kind && sel.id === id; }
function drawHandle(x, y) { const [sx, sy] = toS(x, y); g2.fillStyle = '#fff'; g2.strokeStyle = '#2a7de1'; g2.lineWidth = 2; g2.beginPath(); g2.arc(sx, sy, 6, 0, Math.PI * 2); g2.fill(); g2.stroke(); }

function dimLine(x1, y1, x2, y2, off, color = '#2a7de1') {
  const L = dist(x1, y1, x2, y2); if (L < 0.01) return;
  const nx = -(y2 - y1) / L * off, ny = (x2 - x1) / L * off;
  const [a, b] = toS(x1 + nx, y1 + ny), [c, d] = toS(x2 + nx, y2 + ny);
  g2.strokeStyle = color; g2.lineWidth = 1.2; g2.beginPath(); g2.moveTo(a, b); g2.lineTo(c, d); g2.stroke();
  const label = fmt(L, 2) + ' m';
  g2.font = '600 11px system-ui, sans-serif';
  const tw = g2.measureText(label).width + 8;
  g2.fillStyle = '#fff'; g2.fillRect((a + c) / 2 - tw / 2, (b + d) / 2 - 8, tw, 16);
  g2.fillStyle = color; g2.textAlign = 'center'; g2.textBaseline = 'middle'; g2.fillText(label, (a + c) / 2, (b + d) / 2);
}

function drawOpening2D(o) {
  const w = getWall(o.wall); if (!w) return;
  const L = wallLen(w), ux = (w.x2 - w.x1) / L, uy = (w.y2 - w.y1) / L, nx = -uy, ny = ux;
  const s0 = o.pos - o.w / 2, s1 = o.pos + o.w / 2;
  const p0 = [w.x1 + ux * s0, w.y1 + uy * s0], p1 = [w.x1 + ux * s1, w.y1 + uy * s1];
  const [a, b] = toS(...p0), [c, d] = toS(...p1);
  g2.strokeStyle = planStyle ? '#ffffff' : '#fbfcfd'; g2.lineWidth = Math.max(3, w.t * view.s) + 1.5;
  g2.beginPath(); g2.moveTo(a, b); g2.lineTo(c, d); g2.stroke();
  const selC = isSel('opening', o.id) ? '#2a7de1' : planStyle ? '#2b2b2b' : '#3a4350';
  if (o.type === 'window') {
    const off = w.t / 2 * (o.style === 'balcon' ? 0.3 : 0.6);
    g2.strokeStyle = selC; g2.lineWidth = 1.4;
    for (const k of [-off, 0, off]) {
      const [e, f] = toS(p0[0] + nx * k, p0[1] + ny * k), [g, h] = toS(p1[0] + nx * k, p1[1] + ny * k);
      g2.beginPath(); g2.moveTo(e, f); g2.lineTo(g, h); g2.stroke();
    }
  } else if (isGarage(o.style)) {
    // ușa de garaj se ridică spre tavan: linie punctată în interior, pe adâncimea ușii
    g2.strokeStyle = selC; g2.lineWidth = 1; g2.setLineDash([5, 4]);
    for (const k of [0.3, 2.2]) { const [e1, f1] = toS(p0[0] - nx * k, p0[1] - ny * k), [e2, f2] = toS(p1[0] - nx * k, p1[1] - ny * k); g2.beginPath(); g2.moveTo(e1, f1); g2.lineTo(e2, f2); g2.stroke(); }
    g2.setLineDash([]);
  } else if (o.style === 'role_in_perete') {
    // ușa intră în perete: punctat în grosimea peretelui, unde se ascunde caseta
    g2.strokeStyle = selC; g2.lineWidth = 1; g2.setLineDash([4, 3]);
    const sg = o.flip ? -1 : 1, q = (s, n) => toS(w.x1 + ux * s + nx * n, w.y1 + uy * s + ny * n);
    for (const n of [-w.t * 0.2, w.t * 0.2]) { const [e1, f1] = q(sg > 0 ? s1 : s0, n), [e2, f2] = q(sg > 0 ? s1 + o.w : s0 - o.w, n); g2.beginPath(); g2.moveTo(e1, f1); g2.lineTo(e2, f2); g2.stroke(); }
    g2.setLineDash([]);
  } else if (o.style === 'granar' || (o.style || '').startsWith('role_')) {
    // ușă pe role: foaia stă pe perete și alunecă într-o parte (linia plină = ușa, punctat = unde ajunge deschisă)
    g2.strokeStyle = selC; g2.lineWidth = 3;
    const off = w.t / 2 + 0.05, sg = o.flip ? -1 : 1, q = (s, n) => toS(w.x1 + ux * s + nx * n, w.y1 + uy * s + ny * n);
    let [e1, f1] = q(s0 - 0.06, off), [e2, f2] = q(s1 + 0.06, off); g2.beginPath(); g2.moveTo(e1, f1); g2.lineTo(e2, f2); g2.stroke();
    g2.lineWidth = 1; g2.setLineDash([4, 3]);
    [e1, f1] = q(sg > 0 ? s1 : s0, off); [e2, f2] = q(sg > 0 ? s1 + o.w + 0.1 : s0 - o.w - 0.1, off); g2.beginPath(); g2.moveTo(e1, f1); g2.lineTo(e2, f2); g2.stroke(); g2.setLineDash([]);
  } else if (o.style === 'glisanta') {
    g2.strokeStyle = selC; g2.lineWidth = 2;
    const off = w.t * 0.18, k = 0.55;
    const q = (s, n) => toS(w.x1 + ux * s + nx * n, w.y1 + uy * s + ny * n);
    let [e1, f1] = q(s0, -off), [e2, f2] = q(s0 + o.w * k, -off); g2.beginPath(); g2.moveTo(e1, f1); g2.lineTo(e2, f2); g2.stroke();
    [e1, f1] = q(s1 - o.w * k, off); [e2, f2] = q(s1, off); g2.beginPath(); g2.moveTo(e1, f1); g2.lineTo(e2, f2); g2.stroke();
  } else if (o.style === 'dubla') {
    const hw = o.w / 2, pm = [w.x1 + ux * o.pos, w.y1 + uy * o.pos];
    g2.strokeStyle = selC;
    for (const [pp, dirx, diry] of [[p0, ux, uy], [p1, -ux, -uy]]) {
      const [a1, b1] = toS(...pp), [e, f] = toS(pp[0] + nx * hw, pp[1] + ny * hw);
      g2.lineWidth = 2; g2.beginPath(); g2.moveTo(a1, b1); g2.lineTo(e, f); g2.stroke();
      g2.lineWidth = 1; g2.setLineDash([4, 3]);
      const ang0 = Math.atan2(ny, nx), ang1 = Math.atan2(diry, dirx);
      g2.beginPath(); g2.arc(a1, b1, hw * view.s, ang0, ang1, angleDiff(ang0, ang1) < 0); g2.stroke(); g2.setLineDash([]);
    }
    void pm;
  } else {
    // ușă: foaia și arcul de deschidere
    const leaf = [p0[0] + nx * o.w, p0[1] + ny * o.w];
    const [e, f] = toS(...leaf);
    g2.strokeStyle = selC; g2.lineWidth = 2; g2.beginPath(); g2.moveTo(a, b); g2.lineTo(e, f); g2.stroke();
    g2.lineWidth = 1; g2.setLineDash([4, 3]);
    const ang0 = Math.atan2(ny, nx), ang1 = Math.atan2(uy, ux);
    g2.beginPath(); g2.arc(a, b, o.w * view.s, ang0, ang1, angleDiff(ang0, ang1) < 0); g2.stroke(); g2.setLineDash([]);
  }
}
const angleDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

const iconCache = {};
function drawItem2D(it) {
  const c = BY_TYPE[it.type] || {};
  const [sx, sy] = toS(it.x, it.y);
  g2.save(); g2.translate(sx, sy); g2.rotate(it.rot * DEG);
  const w = it.w * view.s, d = it.d * view.s;
  const selected = isSel('item', it.id), hov = hover && hover.kind === 'item' && hover.id === it.id;
  g2.fillStyle = hexA(it.color, it.h <= 0.06 ? 0.55 : 0.9);
  g2.strokeStyle = selected ? '#2a7de1' : 'rgba(30,40,50,.55)';
  g2.lineWidth = selected ? 2.5 : hov ? 1.8 : 1;
  if (it.elev > 0.5) g2.setLineDash([4, 3]);
  roundRect(-w / 2, -d / 2, w, d, Math.min(6, w / 6, d / 6)); g2.fill(); g2.stroke(); g2.setLineDash([]);
  // marcaj pentru „fața” obiectului
  if (it.h > 0.06 && d > 14) { g2.strokeStyle = 'rgba(255,255,255,.7)'; g2.lineWidth = 2; g2.beginPath(); g2.moveTo(-w / 2 + 4, d / 2 - 3); g2.lineTo(w / 2 - 4, d / 2 - 3); g2.stroke(); }
  const fs = Math.min(w, d) * 0.55;
  if (fs >= 9) { g2.rotate(-it.rot * DEG); g2.font = `${Math.min(28, fs)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji"`; g2.textAlign = 'center'; g2.textBaseline = 'middle'; g2.fillText(c.icon || '', 0, 1); g2.rotate(it.rot * DEG); }
  if (selected) {
    g2.strokeStyle = '#2a7de1'; g2.lineWidth = 1.5; g2.beginPath(); g2.moveTo(0, -d / 2); g2.lineTo(0, -d / 2 - 22); g2.stroke();
    g2.fillStyle = '#fff'; g2.beginPath(); g2.arc(0, -d / 2 - 26, 7, 0, Math.PI * 2); g2.fill(); g2.stroke();
    g2.fillStyle = '#2a7de1'; g2.font = '10px system-ui'; g2.textAlign = 'center'; g2.textBaseline = 'middle'; g2.fillText('⟳', 0, -d / 2 - 26);
  }
  g2.restore();
}
function roundRect(x, y, w, h, r) { g2.beginPath(); g2.moveTo(x + r, y); g2.arcTo(x + w, y, x + w, y + h, r); g2.arcTo(x + w, y + h, x, y + h, r); g2.arcTo(x, y + h, x, y, r); g2.arcTo(x, y, x + w, y, r); g2.closePath(); }
function hexA(hex, a) { const c = new THREE.Color(hex); return `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${a})`; }

function drawScale(W, H) {
  g2.save();
  const m = view.s >= 40 ? 1 : view.s >= 15 ? 2 : 5, len = m * view.s, x = 14, y = H - 54;
  g2.strokeStyle = '#3a4350'; g2.lineWidth = 2; g2.beginPath(); g2.moveTo(x, y - 5); g2.lineTo(x, y); g2.lineTo(x + len, y); g2.lineTo(x + len, y - 5); g2.stroke();
  g2.fillStyle = '#3a4350'; g2.font = '11px system-ui'; g2.textAlign = 'left'; g2.textBaseline = 'bottom'; g2.fillText(`${m} m`, x + 4, y - 4);
  // busolă
  const cx = W - 34, cy = H - 70; g2.translate(cx, cy); g2.rotate(-P.env.north * DEG);
  g2.fillStyle = '#c2410c'; g2.beginPath(); g2.moveTo(0, -16); g2.lineTo(6, 4); g2.lineTo(0, 0); g2.lineTo(-6, 4); g2.closePath(); g2.fill();
  g2.fillStyle = '#3a4350'; g2.font = '700 10px system-ui'; g2.textAlign = 'center'; g2.textBaseline = 'bottom'; g2.fillText('N', 0, -17);
  g2.restore();
}

// ---------- interacțiuni 2D ----------
function hitTest(x, y) {
  for (const l of P.labels) {
    g2.font = `600 ${l.size || 14}px system-ui, sans-serif`;
    const tw = (g2.measureText(l.text).width + 12) / view.s, th = ((l.size || 14) + 8) / view.s;
    if (Math.abs(x - l.x) < tw / 2 && Math.abs(y - l.y) < th / 2) return { kind: 'label', id: l.id };
  }
  for (const d of P.dims) {
    const L = dist(d.x1, d.y1, d.x2, d.y2), ux = (d.x2 - d.x1) / L, uy = (d.y2 - d.y1) / L;
    const t = (x - d.x1) * ux + (y - d.y1) * uy, n = Math.abs((x - d.x1) * uy - (y - d.y1) * ux);
    if (t > 0 && t < L && n < 8 / view.s) return { kind: 'dim', id: d.id };
  }
  const order = [...P.items].sort((a, b) => (b.elev || 0) - (a.elev || 0) || b.h - a.h);
  for (const it of order) {
    const dx = x - it.x, dy = y - it.y, a = -it.rot * DEG;
    const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
    if (Math.abs(lx) <= it.w / 2 && Math.abs(ly) <= it.d / 2 && it.h > 0.06) return { kind: 'item', id: it.id };
  }
  for (const o of P.openings) {
    const w = getWall(o.wall); if (!w) continue;
    const L = wallLen(w), ux = (w.x2 - w.x1) / L, uy = (w.y2 - w.y1) / L;
    const t = (x - w.x1) * ux + (y - w.y1) * uy, n = Math.abs((x - w.x1) * uy - (y - w.y1) * ux);
    if (n < w.t / 2 + 0.12 && Math.abs(t - o.pos) < o.w / 2) return { kind: 'opening', id: o.id };
  }
  const nw = nearestWall(x, y, 0.12 + 6 / view.s);
  if (nw && nw.d < nw.wall.t / 2 + 6 / view.s) return { kind: 'wall', id: nw.wall.id };
  for (const it of order) {
    const dx = x - it.x, dy = y - it.y, a = -it.rot * DEG;
    const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
    if (Math.abs(lx) <= it.w / 2 && Math.abs(ly) <= it.d / 2) return { kind: 'item', id: it.id };
  }
  for (let i = P.rooms.length - 1; i >= 0; i--) if (inPoly(x, y, P.rooms[i].pts)) return { kind: 'room', id: P.rooms[i].id };
  for (const pa of P.paths) for (let i = 0; i < pa.pts.length - 1; i++) {
    const [ax, ay] = pa.pts[i], [bx, by] = pa.pts[i + 1], L = dist(ax, ay, bx, by) || 1e-6;
    const tt = Math.max(0, Math.min(L, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / L));
    if (dist(x, y, ax + (bx - ax) * tt / L, ay + (by - ay) * tt / L) < pa.w / 2 + 3 / view.s) return { kind: 'path', id: pa.id };
  }
  for (let i = P.zones.length - 1; i >= 0; i--) if (inPoly(x, y, P.zones[i].pts)) return { kind: 'zone', id: P.zones[i].id };
  return null;
}

function snapToEndpoint(x, y, e) {
  if (e && e.shiftKey) return [x, y];
  const tol = 12 / view.s;
  for (const w of P.walls) for (const [px, py] of [[w.x1, w.y1], [w.x2, w.y2]]) if (dist(x, y, px, py) < tol) return [px, py];
  return [snapV(x, e), snapV(y, e)];
}

function rotHandleHit(x, y) {
  if (!sel || sel.kind !== 'item') return false;
  const it = P.items.find((i) => i.id === sel.id); if (!it) return false;
  const a = it.rot * DEG, off = it.d / 2 + 26 / view.s;
  const hx = it.x + Math.sin(a) * off, hy = it.y - Math.cos(a) * off;
  return dist(x, y, hx, hy) < 10 / view.s;
}
function endpointHit(x, y) {
  if (!sel || sel.kind !== 'wall') return null;
  const w = getWall(sel.id); if (!w) return null;
  if (dist(x, y, w.x1, w.y1) < 9 / view.s) return [w.x1, w.y1];
  if (dist(x, y, w.x2, w.y2) < 9 / view.s) return [w.x2, w.y2];
  return null;
}

c2d.addEventListener('pointerdown', (e) => {
  c2d.setPointerCapture(e.pointerId);
  const [x, y] = toW(e.offsetX, e.offsetY);
  if (e.button === 1 || e.button === 2) { drag = { kind: 'pan', sx: e.offsetX, sy: e.offsetY, ox: view.ox, oy: view.oy }; return; }
  if (tool === 'wall') {
    const p = snapToEndpoint(x, y, e);
    if (!wallChain) wallChain = [p];
    else {
      const q = wallChain[wallChain.length - 1];
      addWall(q[0], q[1], p[0], p[1]); wallChain.push(p);
      if (wallChain.length > 2 && dist(p[0], p[1], wallChain[0][0], wallChain[0][1]) < 0.01) { endWall(); }
      changed();
    }
    return;
  }
  if (tool === 'room' || tool === 'zone') { const [sx, sy] = [snapV(x, e), snapV(y, e)]; roomDraft = { x1: sx, y1: sy, x2: sx, y2: sy, zone: tool === 'zone' }; return; }
  if (tool === 'path') {
    const p = [snapV(x, e), snapV(y, e)];
    if (!pathDraft) pathDraft = [p];
    else { const q = pathDraft[pathDraft.length - 1]; if (dist(p[0], p[1], q[0], q[1]) > 0.1) pathDraft.push(p); }
    draw2D(); return;
  }
  if (tool === 'measure') { const p = snapToEndpoint(x, y, e); measure = { x1: p[0], y1: p[1], x2: p[0], y2: p[1], active: true }; return; }
  if (tool === 'text') {
    const t = prompt(t('Textul etichetei:'), t('Etichetă'));
    if (t && t.trim()) { const l = { id: uid('t'), x: r2(x), y: r2(y), text: t.trim().slice(0, 80), size: 14 }; P.labels.push(l); sel = { kind: 'label', id: l.id }; changed(false); }
    return;
  }
  if (tool === 'dim') { const p = snapToEndpoint(x, y, e); measure = { x1: p[0], y1: p[1], x2: p[0], y2: p[1], active: true, keep: true }; return; }
  if (OPENING_TOOLS[tool]) {
    const o = addOpening(tool, x, y);
    if (o) { sel = { kind: 'opening', id: o.id }; changed(); } else toast(t('Pune ușa sau fereastra pe un perete destul de lung.'));
    return;
  }
  // selectare
  if (rotHandleHit(x, y)) { drag = { kind: 'rotate', id: sel.id }; return; }
  const ep = endpointHit(x, y);
  if (ep) { drag = { kind: 'endpoint', from: ep, cur: ep }; return; }
  const h = hitTest(x, y);
  sel = h; renderProps();
  if (h && h.kind === 'item') { const it = P.items.find((i) => i.id === h.id); drag = { kind: 'item', id: h.id, dx: x - it.x, dy: y - it.y, moved: false }; }
  else if (h && h.kind === 'opening') drag = { kind: 'opening', id: h.id };
  else if (h && h.kind === 'label') { const l = P.labels.find((i) => i.id === h.id); drag = { kind: 'label', id: h.id, dx: x - l.x, dy: y - l.y }; }
  else if (h && (h.kind === 'path' || h.kind === 'zone')) drag = { kind: 'shape', obj: findSel(), lx: snapV(x, e), ly: snapV(y, e) };
  else if (!h || h.kind === 'room') drag = { kind: 'pan', sx: e.offsetX, sy: e.offsetY, ox: view.ox, oy: view.oy, click: true };
  draw2D(); highlight3D();
});

c2d.addEventListener('pointermove', (e) => {
  const [x, y] = toW(e.offsetX, e.offsetY);
  mouseW = tool === 'wall' ? snapToEndpoint(x, y, e) : [x, y];
  if (tool === 'wall' && wallChain && !e.shiftKey) {
    // aliniere orizontală / verticală
    const q = wallChain[wallChain.length - 1];
    if (Math.abs(mouseW[0] - q[0]) < 0.25) mouseW[0] = q[0];
    if (Math.abs(mouseW[1] - q[1]) < 0.25) mouseW[1] = q[1];
  }
  if (roomDraft) { roomDraft.x2 = snapV(x, e); roomDraft.y2 = snapV(y, e); }
  if (measure && measure.active) { const p = snapToEndpoint(x, y, e); measure.x2 = p[0]; measure.y2 = p[1]; }
  if (drag) {
    if (drag.kind === 'pan') { view.ox = drag.ox + e.offsetX - drag.sx; view.oy = drag.oy + e.offsetY - drag.sy; if (Math.abs(e.offsetX - drag.sx) + Math.abs(e.offsetY - drag.sy) > 3) drag.click = false; }
    else if (drag.kind === 'item') {
      const it = P.items.find((i) => i.id === drag.id);
      it.x = r2(snapV(x - drag.dx, e)); it.y = r2(snapV(y - drag.dy, e)); drag.moved = true;
      moveItem3D(it);
    } else if (drag.kind === 'rotate') {
      const it = P.items.find((i) => i.id === drag.id);
      let a = Math.atan2(x - it.x, -(y - it.y)) / DEG;
      if (!e.shiftKey) a = Math.round(a / 15) * 15;
      it.rot = (a + 360) % 360; drag.moved = true; moveItem3D(it);
    } else if (drag.kind === 'opening') {
      const o = P.openings.find((i) => i.id === drag.id), w = getWall(o.wall), L = wallLen(w);
      const t = (x - w.x1) * (w.x2 - w.x1) / L + (y - w.y1) * (w.y2 - w.y1) / L;
      o.pos = r2(Math.max(o.w / 2 + 0.05, Math.min(L - o.w / 2 - 0.05, snapV(t, e)))); drag.moved = true;
    } else if (drag.kind === 'label') {
      const l = P.labels.find((i) => i.id === drag.id); l.x = r2(x - drag.dx); l.y = r2(y - drag.dy); drag.moved = true;
    } else if (drag.kind === 'shape') {
      const nx = snapV(x, e), ny = snapV(y, e), dx = nx - drag.lx, dy = ny - drag.ly;
      if (dx || dy) { for (const p of drag.obj.pts) { p[0] = r2(p[0] + dx); p[1] = r2(p[1] + dy); } drag.lx = nx; drag.ly = ny; drag.moved = true; }
    } else if (drag.kind === 'endpoint') {
      const p = [snapV(x, e), snapV(y, e)];
      moveVertex(drag.cur, p); drag.cur = p; drag.moved = true;
    }
  } else if (tool === 'select') {
    const h = rotHandleHit(x, y) || endpointHit(x, y) ? null : hitTest(x, y);
    const k = h ? h.kind + h.id : '', hk = hover ? hover.kind + hover.id : '';
    hover = h; c2d.style.cursor = rotHandleHit(x, y) || endpointHit(x, y) ? 'grab' : h && h.kind !== 'room' ? 'move' : 'default';
    if (k === hk) return;
  } else c2d.style.cursor = 'crosshair';
  draw2D();
});

c2d.addEventListener('pointerup', () => {
  if (roomDraft) {
    const { x1, y1, x2, y2, zone } = roomDraft; roomDraft = null;
    if (zone) {
      const a = Math.min(x1, x2), b = Math.min(y1, y2), c = Math.max(x1, x2), d = Math.max(y1, y2);
      if (c - a >= 0.3 && d - b >= 0.3) { const z = { id: uid('z'), type: zoneType, pts: [[a, b], [c, b], [c, d], [a, d]] }; P.zones.push(z); sel = { kind: 'zone', id: z.id }; changed(); } else draw2D();
    } else {
      const rm = addRoom(x1, y1, x2, y2);
      if (rm) { sel = { kind: 'room', id: rm.id }; changed(); } else draw2D();
    }
  }
  if (measure && measure.active) {
    measure.active = false; const L = dist(measure.x1, measure.y1, measure.x2, measure.y2);
    if (measure.keep) { if (L > 0.05) { const d = { id: uid('d'), x1: measure.x1, y1: measure.y1, x2: measure.x2, y2: measure.y2 }; P.dims.push(d); sel = { kind: 'dim', id: d.id }; } measure = null; changed(false); }
    else if (L > 0.01) toast(`${t('Distanța')}: ${fmt(L, 2)} m`);
  }
  if (drag) {
    if (drag.kind === 'pan' && drag.click) { sel = hitTest(...toW(drag.sx, drag.sy)); renderProps(); highlight3D(); draw2D(); if (sel && (sel.kind === 'wall' || sel.kind === 'opening') && matchMedia('(max-width: 1000px)').matches) $('#right').classList.add('show'); }
    if (drag.moved) changed();
  }
  drag = null;
});
c2d.addEventListener('dblclick', (e) => {
  if (wallChain) { endWall(); return; } if (pathDraft) { endPath(); return; }
  // dublu clic pe un perete, o ușă sau o fereastră: deschide mărimile ca să le scrii direct
  const r = c2d.getBoundingClientRect(), h = hitTest(...toW(e.clientX - r.left, e.clientY - r.top));
  if (h && (h.kind === 'wall' || h.kind === 'opening' || h.kind === 'item')) { sel = h; renderProps(); highlight3D(); draw2D(); focusSize(); }
});
function focusSize() {
  $('#right').classList.add('show'); $('#left').classList.remove('show');
  const inp = $('#props [data-k="len"], #props [data-k="w"]'); if (inp) { inp.focus(); inp.select(); }
}
c2d.addEventListener('contextmenu', (e) => e.preventDefault());
c2d.addEventListener('wheel', (e) => {
  e.preventDefault();
  const f = Math.exp(-e.deltaY * 0.0015), ns = Math.max(6, Math.min(250, view.s * f));
  const [x, y] = toW(e.offsetX, e.offsetY);
  view.s = ns; view.ox = e.offsetX - x * ns; view.oy = e.offsetY - y * ns; draw2D();
}, { passive: false });

function endWall() { wallChain = null; mouseW = null; draw2D(); }
let zoneType = 'gazon', pathMat = 'pavele';
function endPath() {
  const pts = pathDraft; pathDraft = null; mouseW = null;
  if (pts && pts.length >= 2) { const pa = { id: uid('a'), pts, w: 1.2, mat: pathMat }; P.paths.push(pa); sel = { kind: 'path', id: pa.id }; changed(); } else draw2D();
}

function moveVertex(from, to) {
  const eq = (x, y) => Math.abs(x - from[0]) < 0.005 && Math.abs(y - from[1]) < 0.005;
  for (const w of P.walls) {
    if (eq(w.x1, w.y1)) { w.x1 = to[0]; w.y1 = to[1]; }
    if (eq(w.x2, w.y2)) { w.x2 = to[0]; w.y2 = to[1]; }
  }
  for (const rm of P.rooms) for (const p of rm.pts) if (eq(p[0], p[1])) { p[0] = to[0]; p[1] = to[1]; }
  for (const o of P.openings) { const w = getWall(o.wall); if (w) { const L = wallLen(w); o.pos = Math.max(o.w / 2, Math.min(L - o.w / 2, o.pos)); } }
  rebuild3D();
}

function setTool(tl) {
  if (pathDraft && tl !== 'path') endPath();
  tool = tl; wallChain = null; roomDraft = null; measure = null;
  $$('.tool[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === tl));
  const hints = {
    select: 'Clic pe un obiect ca să-l selectezi. Trage de el ca să-l muți. Trage pe fundal ca să muți planul.',
    room: 'Trage un dreptunghi: se creează camera cu pereții ei. Camerele lipite împart același perete.',
    wall: 'Clic pentru fiecare colț. Dublu-clic sau Esc ca să termini. Shift dezactivează alinierea.',
    door: 'Clic pe un perete ca să pui o ușă. Apoi o poți trage de-a lungul peretelui.',
    window: 'Clic pe un perete ca să pui o fereastră. Lățimea și înălțimea le schimbi în dreapta.',
    measure: 'Trage între două puncte ca să afli distanța.',
    door2: 'Clic pe un perete ca să pui o ușă dublă (1,40 m).',
    slide: 'Clic pe un perete ca să pui o ușă glisantă din sticlă (1,80 m).',
    balcony: 'Clic pe un perete exterior ca să pui o ușă de balcon (ușă-fereastră).',
    dim: 'Trage între două puncte ca să pui o cotă care rămâne pe plan.',
    text: 'Clic pe plan ca să scrii o etichetă. Apoi o poți muta cu mouse-ul.',
    path: 'Clic pentru fiecare punct al aleii. Dublu-clic sau Esc ca să termini. Materialul și lățimea le schimbi în dreapta.',
    zone: 'Trage un dreptunghi în grădină: gazon, strat de flori, pietriș, terasă, pavaj sau iaz.',
  };
  $('#toolHint').textContent = t(hints[tl]);
  c2d.style.cursor = tl === 'select' ? 'default' : 'crosshair';
  draw2D();
}
$$('.tool[data-tool]').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));

// ================= Scena 3D =================
// ---------- Culori vii ----------
// ACES (filtrul de ton folosit înainte) spălăcește culorile și trage roșul spre portocaliu.
// „Culori vii” folosește curba neutră Khronos PBR Neutral (păstrează nuanța: roșul rămâne roșu,
// verdele verde, albastrul albastru) plus puțină vibranță și contrast, ca detaliile să fie pronunțate.
const VIVID_OK = THREE.ShaderChunk.tonemapping_pars_fragment.includes('vec3 CustomToneMapping( vec3 color ) { return color; }');
if (!VIVID_OK) console.warn('Culori vii: three.js nu mai are locul pentru filtrul propriu; folosesc ACES.');
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  `vec3 CustomToneMapping( vec3 color ) {
  color *= toneMappingExposure * 1.05;
  float x = min( color.r, min( color.g, color.b ) );
  float off = 0.5 * ( x < 0.08 ? x - 6.25 * x * x : 0.04 );
  color -= off;
  float peak = max( color.r, max( color.g, color.b ) );
  if ( peak >= 0.76 ) {
    float d = 0.24;
    float np = 1.0 - d * d / ( peak + d - 0.76 );
    color *= np / peak;
    float g = 1.0 - 1.0 / ( 0.15 * ( peak - np ) + 1.0 );
    color = mix( color, vec3( np ), g );
  }
  color = clamp( color, 0.0, 1.0 );
  float l = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );
  float s = max( color.r, max( color.g, color.b ) ) - min( color.r, min( color.g, color.b ) );
  color = clamp( mix( vec3( l ), color, 1.0 + 0.3 * ( 1.0 - s ) * ( 1.0 - s ) ), 0.0, 1.0 );
  vec3 pc = pow( max( color, 0.0 ), vec3( 0.4545 ) );
  pc = mix( pc, pc * pc * ( 3.0 - 2.0 * pc ), 0.22 );
  color = pow( pc, vec3( 2.2 ) );
  return clamp( color, 0.0, 1.0 );
}`);
const toneFor = () => (P.env.vivid === false || !VIVID_OK ? THREE.ACESFilmicToneMapping : THREE.CustomToneMapping);
const host3 = $('#v3d');
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: false });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.CustomToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;
host3.prepend(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 400);
camera.position.set(14, 12, 16);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.maxPolarAngle = Math.PI * 0.495; controls.target.set(5, 0, 3);

const hemi = new THREE.HemisphereLight('#cfe3f7', '#8b7b66', 0.6); scene.add(hemi);
const sun = new THREE.DirectionalLight('#fff3e0', 3); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
scene.add(sun); scene.add(sun.target);
const fill = new THREE.AmbientLight('#ffffff', 0.15); scene.add(fill);
// lumină ambientală dintr-o „cameră de studio” virtuală: reflexii și umbre moi pe toate suprafețele
const pmrem = new THREE.PMREMGenerator(renderer);
const roomEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; let skyEnv = null;
scene.environment = roomEnv;

scene.fog = new THREE.Fog('#cfe1f1', 60, 230);
// natura din jur: pădurea de la orizont și iarba cu fire (se refac doar când se schimbă casa sau grădina)
let natureGrp = new THREE.Group(); scene.add(natureGrp); let natureKey = '';
function updateNature() {
  const L0 = P.levels[0], on = P.env.grass3d !== false;
  const hb = houseBounds(), b = bounds();
  const key = JSON.stringify([on, hb, b, L0.rooms.map((r) => r.pts), L0.paths, L0.zones, L0.items.filter((it) => NO_GRASS.has(it.type)).map((it) => [it.x, it.y, it.w, it.d, it.rot])]);
  if (key === natureKey) return; natureKey = key;
  scene.remove(natureGrp); natureGrp.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  natureGrp = new THREE.Group(); scene.add(natureGrp);
  const c = new THREE.Vector3((b.x1 + b.x2) / 2, 0, (b.y1 + b.y2) / 2), R = Math.max(14, Math.hypot(b.x2 - b.x1, b.y2 - b.y1) / 2);
  natureGrp.add(treeLine(c, Math.max(110, R * 4.5), 420));
  if (!on || !L0.walls.length) return;
  const pad = 7, area = { x1: b.x1 - pad, z1: b.y1 - pad, x2: b.x2 + pad, z2: b.y2 + pad };
  const blocks = L0.items.filter((it) => NO_GRASS.has(it.type)).map((it) => { const a = it.rot * DEG, cs = Math.abs(Math.cos(a)), sn = Math.abs(Math.sin(a)); const hw = (it.w * cs + it.d * sn) / 2 + 0.25, hd = (it.w * sn + it.d * cs) / 2 + 0.25; return [it.x - hw, it.y - hd, it.x + hw, it.y + hd]; });
  const rooms = L0.rooms.map((r) => r.pts), zones = L0.zones.filter((z) => z.type !== 'gazon').map((z) => z.pts);
  const segs = L0.paths.flatMap((pa) => pa.pts.slice(1).map((q, i) => [pa.pts[i], q, pa.w / 2 + 0.05]));
  const skip = (x, z) => {
    for (const [a, bb, c2, d] of blocks) if (x > a && x < c2 && z > bb && z < d) return true;
    for (const pts of rooms) if (inPoly(x, z, pts)) return true;
    for (const pts of zones) if (inPoly(x, z, pts)) return true;
    for (const [p1, p2, w] of segs) { const dx = p2[0] - p1[0], dz = p2[1] - p1[1], L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - p1[0]) * dx + (z - p1[1]) * dz) / L2)); if (Math.hypot(x - p1[0] - dx * t, z - p1[1] - dz * t) < w) return true; }
    // pereții exteriori: iarba nu iese prin perete
    for (const w of L0.walls) { const dx = w.x2 - w.x1, dz = w.y2 - w.y1, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - w.x1) * dx + (z - w.y1) * dz) / L2)); if (Math.hypot(x - w.x1 - dx * t, z - w.y1 - dz * t) < w.t / 2 + 0.08) return true; }
    return false;
  };
  natureGrp.add(grassField(area, skip, P.env.hq ? 60 : 40));
}
const NO_GRASS = new Set(['piscina', 'fantana', 'masina', 'bolovan', 'gard_zidarie', 'gard_metalic', 'poarta', 'poarta_auto', 'stalp_lampa', 'pergola', 'banca', 'balcon', 'coloana_decor', 'scara_imperiala']);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ map: grassTexture(), roughness: 1 }));
ground.material.map.repeat.set(100, 100);
ground.rotation.x = -Math.PI / 2; ground.position.y = -0.01; ground.receiveShadow = true; scene.add(ground);

let root = new THREE.Group(); scene.add(root);
let world = root; // grupul în care se construiește nivelul curent (în afara construcției arată spre root)
const itemObjs = new Map();
let selBox = null;

function skyTexture(top, mid, bottom) {
  const cv = document.createElement('canvas'); cv.width = 4; cv.height = 256;
  const g = cv.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, top); gr.addColorStop(0.48, mid); gr.addColorStop(0.5, mid); gr.addColorStop(1, bottom);
  g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(cv); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function sunState() {
  const h = P.env.hour, t = (h - 6) / 12;
  const el = Math.sin(Math.PI * Math.max(-0.15, Math.min(1.15, t))) * 58 * DEG;
  const az = (-90 + 180 * t + P.env.north) * DEG;
  return { el, az, day: THREE.MathUtils.smoothstep(el, -0.05, 0.25) };
}
function lightsOn() {
  if (P.env.lights === 'on') return true;
  if (P.env.lights === 'off') return false;
  const h = P.env.hour; return h < 7.5 || h > 18.3;
}

let sceneCenter = new THREE.Vector3(5, 0, 3), sceneRadius = 10;
function applyEnv() {
  renderer.toneMapping = toneFor(); invalidate();
  const { el, az, day } = sunState();
  const dir = new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az));
  sun.position.copy(sceneCenter).addScaledVector(dir, sceneRadius * 2.5);
  sun.target.position.copy(sceneCenter);
  const warm = THREE.MathUtils.smoothstep(el, 0, 0.45);
  sun.color.set('#ff9a52').lerp(new THREE.Color('#fff5e8'), warm);
  sun.intensity = 3.2 * THREE.MathUtils.smoothstep(el, -0.02, 0.2);
  if (el <= 0.02) { // lumina lunii
    sun.position.copy(sceneCenter).add(new THREE.Vector3(-0.5, 0.8, 0.4).normalize().multiplyScalar(sceneRadius * 2.5));
    sun.color.set('#8fa6d8'); sun.intensity = 0.35;
  }
  baseLight.hemi = 0.22 + 0.4 * day; baseLight.fill = 0.06 + 0.06 * day; baseLight.day = day;
  hemi.color.set('#3a4d75').lerp(new THREE.Color('#cfe3f7'), day);
  const sc = sun.shadow.camera, r = sceneRadius * 1.3;
  sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r; sc.near = 0.5; sc.far = sceneRadius * 6; sc.updateProjectionMatrix();
  // cu „Culori vii” cerul de zi e albastru curat, nu alb-cenușiu
  const viv = P.env.vivid !== false;
  const top = new THREE.Color('#0b1426').lerp(new THREE.Color(viv ? '#3a7ed8' : '#5d8fc9'), day);
  const mid = new THREE.Color('#1c2740').lerp(new THREE.Color(warm < 0.6 && day > 0.05 ? '#f3b58a' : viv ? '#b2d2f2' : '#cfe1f1'), day);
  const bot = new THREE.Color('#141a22').lerp(new THREE.Color('#9fb08f'), day);
  if (scene.background) scene.background.dispose();
  scene.background = natureSky({ top: '#' + top.getHexString(), mid: '#' + mid.getHexString(), bottom: '#' + bot.getHexString(), sunDir: dir, sunColor: '#' + sun.color.getHexString(), day, cloudiness: P.env.clouds ?? 1 });
  // ceața de la orizont are culoarea cerului de jos, ca pădurea și iarba să se piardă natural în depărtare
  // afară reflexiile (geamuri, apă, mașini) arată cerul adevărat, nu o cameră de studio
  if (skyEnv) skyEnv.dispose(); skyEnv = pmrem.fromEquirectangular(scene.background).texture;
  scene.fog.color.copy(mid).lerp(bot, 0.35); scene.fog.near = Math.max(50, sceneRadius * 3.5); scene.fog.far = scene.fog.near + 200;
  baseLight.exposure = P.env.exposure * (0.85 + 0.35 * (1 - day));
  applyInterior(true);
  ground.material.color.set(viv ? '#f2f2e4' : '#ffffff').multiplyScalar(0.35 + 0.65 * day);
  if (lastLights !== lightsOn()) rebuild3D();
}
let lastLights = null;
const baseLight = { hemi: 0.8, fill: 0.15, exposure: 1, day: 1 };
let wasInside = null;
// În interior lumina indirectă (reflectată de pereți) lipsește dintr-o randare simplă, așa că o compensăm.
function applyInterior(force) {
  const inside = cameraInside();
  const db = $('#walkDoor'); if (db) db.textContent = (inside ? '🚪 ' : '🏠 ') + t(inside ? 'Ieși afară' : 'Intră în casă');
  if (!force && inside === wasInside) return;
  wasInside = inside;
  const d = baseLight.day;
  hemi.intensity = baseLight.hemi * (inside ? 1.7 : 1);
  scene.environment = inside || !skyEnv ? roomEnv : skyEnv;
  // în interior lumina reflectată de podea luminează tavanul
  hemi.groundColor.set(inside ? '#cbbfae' : '#8b7b66');
  fill.intensity = baseLight.fill + (inside ? 0.2 * d + 0.04 : 0);
  renderer.toneMappingExposure = baseLight.exposure * (inside ? 1.25 : 1);
  // tavanul primește lumina reflectată de podea și pereți (simulată cu o ușoară emisie, mai slabă noaptea)
  root.traverse((o) => { if (o.userData.ceiling) { o.visible = P.env.ceiling || inside; o.material.emissiveIntensity = 0.06 + 0.3 * d; } if (o.userData.roof) o.visible = !inside; });
  // intensitatea luminii de mediu: mai mare ziua și în interior, aproape stinsă noaptea
  const envK = 0.04 + d * (inside ? 0.95 : 0.4);
  const seen = new Set();
  scene.traverse((m) => { const mm = m.material; if (mm && mm.isMeshStandardMaterial && !seen.has(mm)) { seen.add(mm); mm.envMapIntensity = envK * (mm.userData.envBoost || 1); } });
}

function disposeGroup(g) { g.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }

// ---------- instalații și verificarea ușilor ----------
let instPlan = null, instGroups = [];
function instState() { return Object.assign({ on: false, el: true, apa: true, canal: true, net: true, gaz: true, caldura: true, solar: true, heat: 'mixt', flow: true, doors: false }, P.env.inst || {}); }
function instOpts() { const I = instState(); return { slab: SLAB, gaz: I.gaz, heat: I.caldura ? I.heat : 'niciuna', solar: I.solar, roof: P.env.roof, north: P.env.north }; }
// peretele dintre bucătărie și living: perete plin (nu se vede în bucătărie, mirosul rămâne acolo)
// și o ușă mică pe role, care alunecă pe perete într-o parte: nu se deschide înăuntru sau în afară, nu ocupă loc
// fișa ușii din magazin: magazin, preț verificat, mărimi, culori, geam, șină, în ce parte alunecă, montaj
function doorShopInfo(o) {
  const d = DOOR_SHOP[o.style], opt = (k, list, cur) => list.length > 1 ? `<div class="gal">${list.map(([v, n]) => `<button data-set="${k}" data-val="${v}" class="${cur === v ? 'on' : ''}">${esc(t(n))}</button>`).join('')}</div>` : `<p class="hint" style="margin:2px 0">${esc(t(list[0][1]))}</p>`;
  return `<div class="card" style="background:#f6f7f9;border-radius:10px;padding:10px;margin:8px 0">
    <b>🛒 ${esc(t(d.nume))}</b><br><span class="hint">${esc(d.magazin)} · ${esc(t('verificat la'))} ${esc(DOOR_CHECKED)}</span>
    <p style="margin:6px 0">${esc(t(d.descriere))}</p>
    <div class="stat" style="gap:10px"><span>${t('Preț')}</span><b style="text-align:right">${esc(t(d.pret))}</b></div>
    <div class="stat" style="gap:10px"><span>${t('Mărimi')}</span><b style="text-align:right">${esc(t(d.marimi))}</b></div>
    <h3 style="margin-top:8px">${t('Culori în magazin')}</h3>${opt('frame', d.culori, o.frame)}
    ${d.sticla ? `<h3 style="margin-top:8px">${t('Geam')}</h3>${opt('glass', d.sticla, o.glass || d.sticla[0][0])}` : ''}
    <h3 style="margin-top:8px">${t('Șina')}</h3>${opt('rail', d.sina, o.rail || d.sina[0][0])}
    <h3 style="margin-top:8px">${t('În ce parte se deschide')}</h3><div class="gal"><button data-set="flip" data-val="" class="${o.flip ? '' : 'on'}">${t('Alunecă spre dreapta')}</button><button data-set="flip" data-val="1" class="${o.flip ? 'on' : ''}">${t('Alunecă spre stânga')}</button></div>
    <details style="margin-top:8px"><summary><b>${t('Cum se montează')}</b></summary><p style="margin:4px 0">${esc(t(d.montaj))}</p></details>
    <p class="hint" style="margin:6px 0 0"><a href="${esc(d.link)}" target="_blank" rel="noopener">${t('Vezi produsul la')} ${esc(d.magazin)}</a> · ${t('prețurile se pot schimba')}</p></div>`;
}
function separaBucatariaNivel() {
  let n = 0; const L = P.levels[P.cur], kind = (r) => INST.roomKind(r, P.items);
  for (const k of P.rooms.filter((r) => kind(r) === 'bucatarie')) for (const l of P.rooms.filter((r) => kind(r) === 'living')) {
    const e = INST.sharedEdge(k, l, L); if (!e) continue;
    const len = dist(e.x1, e.y1, e.x2, e.y2), ux = (e.x2 - e.x1) / len, uy = (e.y2 - e.y1) / len;
    addWall(e.x1, e.y1, e.x2, e.y2, { t: 0.12, h: levelTop(L) });
    // scoatem geamul fix pus de versiunea veche, ca peretele să fie plin
    for (const p of e.ops) if (p.o.type === 'window' && p.o.style === 'fixa' && p.o.sill <= 0.15) P.openings.splice(P.openings.indexOf(p.o), 1);
    const W = 0.8, door = e.ops.find((p) => p.o.type === 'door');
    // ușa la capătul fără mobilă în cale; ușa alunecă spre mijlocul peretelui, unde e loc
    const room = () => P.items.filter((it) => inPoly(it.x, it.y, k.pts) || inPoly(it.x, it.y, l.pts));
    const free = (c) => { const x = e.x1 + ux * c, y = e.y1 + uy * c; return Math.min(9, ...room().map((it) => dist(x, y, it.x, it.y) - Math.max(it.w, it.d) / 2)); };
    const placeAt = door ? null : (free(0.55) >= free(len - 0.55) ? 0.55 : len - 0.55);
    const o = door ? door.o : addOpening('door', e.x1 + ux * placeAt, e.y1 + uy * placeAt, { w: W, h: 2.1 });
    if (!o) continue;
    Object.assign(o, { style: 'role_moderna', w: Math.min(o.w, 0.9), frame: 'alb', rail: 'modern' });
    // în ce parte alunecă: spre partea peretelui cu mai mult loc
    const wl = getWall(o.wall), wlen2 = wl ? wallLen(wl) : len;
    o.flip = o.pos > wlen2 / 2;
    n++;
  }
  return n;
}
function separaBucataria() { let n = 0; eachLevel(() => { n += separaBucatariaNivel(); }); changed(); toast(n ? `${t('Bucătăria e separată de living: perete plin și ușă pe role')}: ${n}` : t('Nu am găsit o bucătărie lipită de living.')); return n; }
function setInst(o) { P.env.inst = Object.assign(instState(), o); rebuild3D(); draw2D(); syncInstUI(); }
function doorZones3D(L) {
  const g = new THREE.Group();
  for (const z of INST.checkDoors(L)) {
    const bad = z.hits.length > 0, sh = new THREE.Shape(z.poly.map(([x, y]) => new THREE.Vector2(x, y)));
    const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), new THREE.MeshBasicMaterial({ color: bad ? '#e5484d' : '#2fb36b', transparent: true, opacity: bad ? 0.55 : 0.28, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = Math.PI / 2; m.position.y = 0.02; m.renderOrder = 6; g.add(m);
  }
  return g;
}
function syncInstUI() {
  const I = instState();
  $('#instBtn').classList.toggle('on', I.on); $('#doorBtn').classList.toggle('on', I.doors);
  if ($('#mInst').classList.contains('open')) renderInst();
}
function renderInst() {
  const I = instState(), plan = INST.planHouse(P.levels, instOpts()), rows = INST.qtyRows(plan.total);
  const G = { el: '⚡ Electricitate', apa: '💧 Apă', canal: '🚽 Canalizare', gaz: '🔥 Gaz', caldura: '🌡 Încălzire', solar: '☀️ Panouri solare', net: '🌐 Internet și TV', buc: '🔩 Piese și cifre' };
  const chk = (k, label) => `<label class="row" style="gap:6px"><input type="checkbox" data-inst="${k}" ${I[k] ? 'checked' : ''}> ${esc(t(label))}</label>`;
  let h = `<div class="row" style="flex-wrap:wrap;gap:14px;margin-bottom:10px">${chk('on', 'Arată instalațiile în 3D și pe plan')}${chk('el', 'Electricitate')}${chk('apa', 'Apă')}${chk('canal', 'Canalizare')}${chk('net', 'Internet și TV')}${chk('gaz', 'Gaz (plită și centrală pe gaz)')}${chk('caldura', 'Încălzire')}${chk('solar', 'Panouri solare')}${chk('flow', 'Apa curge (animație)')}</div>`;
  h += `<div class="row" style="flex-wrap:wrap;gap:10px;margin-bottom:10px"><label>${esc(t('Încălzire'))}: <select id="instHeat">${[['mixt', 'Mixt: pardoseală în baie, bucătărie, hol; calorifere în rest'], ['calorifere', 'Doar calorifere'], ['pardoseala', 'Doar în pardoseală']].map(([v, n]) => `<option value="${v}" ${I.heat === v ? 'selected' : ''}>${esc(t(n))}</option>`).join('')}</select></label><button class="btn" id="instKitchen">🍳 ${esc(t('Separă bucătăria de living (perete plin + ușă pe role)'))}</button></div>`;
  if (I.solar && plan.total.solar) h += `<p>☀️ <b>${plan.total.solar.n} ${esc(t('panouri'))}, ${plan.total.solar.kwp} kWp</b> · ~${plan.total.solar.kwh} kWh ${esc(t('pe an (estimare)'))}. ${esc(t('Drumul curentului: panouri (curent continuu) → cabluri DC cu siguranțe → invertor → tablou → prizele casei; ce nu consumi merge în rețea prin contorul bidirecțional sau se încarcă în baterie.'))}</p>`;
  if (plan.total.apartamente) h += `<p><b>🏢 ${plan.total.apartamente} ${esc(t('apartamente'))}</b>: ${esc(t('fiecare are tabloul lui electric, contor de apă, distribuitor, centrală și contor de gaz; coloanele blocului urcă prin casa scării.'))}</p>`;
  h += `<p class="hint">${esc(t('Atinge orice țeavă, cablu, robinet sau priză în 3D ca să vezi ce este și cum se schimbă.'))}</p>`;
  h += `<table class="qty"><tbody>`;
  for (const g of Object.keys(G)) {
    const rs = rows.filter((r) => r.g === g); if (!rs.length) continue;
    h += `<tr><th colspan="2">${esc(t(G[g]))}</th></tr>` + rs.map((r) => `<tr><td>${r.color ? `<span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${r.color};margin-right:6px"></span>` : ''}${esc(t(r.name))}</td><td><b>${r.val}</b> ${r.unit}</td></tr>`).join('');
  }
  h += `</tbody></table><p class="hint">${esc(t('Lungimile includ 10% rezervă. Traseele sunt calculate automat din plan: cablurile pe sub tavan, țevile de apă în șapă, canalizarea sub podea cu pantă de 2%. Este o estimare pentru ofertă și prezentare; proiectul de execuție îl face un electrician / instalator autorizat.'))}</p>`;
  // ușile
  const res = INST.checkDoors(P.levels[P.cur]), bad = res.filter((z) => z.hits.length);
  h += `<h3 style="margin:16px 0 6px">🚪 ${esc(t('Ușile'))} (${esc(levelName(P.cur))})</h3>`;
  h += `<div class="row" style="flex-wrap:wrap;gap:10px">${chk('doors', 'Arată zonele din fața ușilor')}<button class="btn primary" id="doorFix" ${bad.length ? '' : 'disabled'}>🛠 ${esc(t('Mută obiectele care blochează ușile'))}</button></div>`;
  if (!res.length) h += `<p class="hint">${esc(t('Nu există uși pe acest nivel.'))}</p>`;
  else if (!bad.length) h += `<p>✅ ${esc(t('Toate ușile au cel puțin 90 cm liberi în față, pe ambele părți.'))} (${res.length / 2 | 0} ${esc(t('uși'))})</p>`;
  else h += `<ul>` + bad.map((z) => `<li>⚠ ${esc(t(STYLE_NAMES[z.o.style] || 'Ușă'))}, ${Math.round(z.o.w * 100)} cm: ${z.hits.map((x) => esc(t((BY_TYPE[x.it.type] || {}).name || x.it.type)) + (INST.FIXED.test(x.it.type) ? ` <small>(${esc(t('fix: mută ușa'))})</small>` : '')).join(', ')} <button class="btn" data-door-sel="${z.hits[0].it.id}">${esc(t('Arată'))}</button></li>`).join('') + `</ul>`;
  h += `<h3 style="margin:16px 0 6px">🔧 ${esc(t('Cum se schimbă și se repară'))}</h3>` + INST.MAINTENANCE.map(([a, b]) => `<details style="margin:4px 0"><summary><b>${esc(t(a))}</b></summary><p style="margin:4px 0 8px">${esc(t(b))}</p></details>`).join('');
  $('#instBody').innerHTML = h;
  $$('#instBody [data-inst]').forEach((el) => el.addEventListener('change', () => setInst({ [el.dataset.inst]: el.checked })));
  $('#instHeat').addEventListener('change', (e) => setInst({ heat: e.target.value }));
  $('#instKitchen').addEventListener('click', () => { separaBucataria(); renderInst(); });
  const fx = $('#doorFix'); if (fx) fx.addEventListener('click', () => { const mv = INST.fixDoors(P.levels[P.cur]); toast(`${t('Obiecte mutate')}: ${mv.length}`); changed(); renderInst(); });
  $$('#instBody [data-door-sel]').forEach((b) => b.addEventListener('click', () => { sel = { kind: 'item', id: b.dataset.doorSel }; renderProps(); draw2D(); highlight3D(); $('#mInst').classList.remove('open'); }));
}

function rebuild3D() { invalidate();
  scene.remove(root); disposeGroup(root);
  root = new THREE.Group(); scene.add(root); itemObjs.clear();
  lastLights = lightsOn();
  const keep = P.cur, last = P.levels.length - 1;
  // nivelurile de sub cel curent se văd mereu; cele de deasupra doar cu „Toate nivelurile”
  const show = (P.env.allLevels || P.env.explode) && !P.env.cutaway ? last : keep;
  const GAP = P.env.explode ? 2.4 : 0;
  const IN = instState(); instGroups = [];
  instPlan = IN.on ? INST.planHouse(P.levels, instOpts()) : null;
  try {
    for (let i = 0; i <= show; i++) {
      P.cur = i;
      world = new THREE.Group(); world.position.y = levelElev(i) + i * GAP; world.userData.level = i; root.add(world);
      buildLevel3D(i, i === last, i === keep);
      if (instPlan) {
        // vedere „cu raze X”: pereții și mobila devin aproape transparente, instalațiile rămân la vedere
        world.traverse((o) => { if (o.isMesh && o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; const cl = ms.map((m) => { const c = m.clone(); c.transparent = true; c.opacity = Math.min(c.opacity ?? 1, 0.16); c.depthWrite = false; return c; }); o.material = Array.isArray(o.material) ? cl : cl[0]; o.castShadow = false; } });
        const g = INST.build3D(instPlan.levels[i], { show: IN, flow: IN.flow }); world.add(g); instGroups.push(g);
      }
      if (IN.doors && i === keep) world.add(doorZones3D(P.levels[i]));
      if (GAP && i === last) world.children.forEach((c) => { if (c.userData.roof) c.position.y += GAP * 1.15; });
      if (i !== keep) world.traverse((o) => { delete o.userData.ref; });
    }
  } finally { P.cur = keep; world = root; }
  // centrul scenei pentru umbre
  const b = bounds();
  sceneCenter.set((b.x1 + b.x2) / 2, 0, (b.y1 + b.y2) / 2);
  sceneRadius = Math.max(6, Math.hypot(b.x2 - b.x1, b.y2 - b.y1) / 2 + 1 + levelElev(show) * 0.5);
  updateNature();
  applyEnv();
  highlight3D();
}
// golurile din planșeu deasupra scărilor unui nivel
function stairHoles(li) {
  const L = P.levels[li]; if (!L) return [];
  return L.items.filter((it) => (BY_TYPE[it.type] || {}).stair && it.type !== 'scara_pod' || it.type === 'scara').map((it) => {
    const a = it.rot * DEG, c = Math.cos(a), sn = Math.sin(a), hw = it.w / 2 + 0.05, hd = it.d / 2 + 0.05;
    return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([u, v]) => [it.x + u * c - v * sn, it.y + u * sn + v * c]);
  });
}
function roomShape(rm, holes) {
  const shape = new THREE.Shape(rm.pts.map(([x, y]) => new THREE.Vector2(x, -y)));
  for (const h of holes) if (inPoly(...polyCenter(h), rm.pts)) shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, -y)).reverse()));
  return shape;
}
function buildLevel3D(li, isTop, isCur) {
  const wallH = (w) => P.env.cutaway ? Math.min(1.0, w.h) : w.h;
  const floorHoles = li > 0 ? stairHoles(li - 1) : [], ceilHoles = li < P.levels.length - 1 ? stairHoles(li) : [];
  const ceilY = P.walls.length ? Math.min(...P.walls.map((w) => w.h)) : 2.7;
  // podele
  for (const rm of P.rooms) {
    const shape = roomShape(rm, floorHoles);
    const geo = new THREE.ShapeGeometry(shape);
    const f = FLOORS[rm.floor] || FLOORS.stejar, tex = floorTexture(rm.floor);
    const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / f.size, uv.getY(i) / f.size);
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: rm.floor === 'marmura' ? 0.25 : 0.6 }));
    m.rotation.x = -Math.PI / 2; m.position.y = 0.003; m.receiveShadow = true; m.userData.ref = { kind: 'room', id: rm.id };
    world.add(m);
    if (!P.env.cutaway) {
      // tavanul apare doar când camera e în interior (sau când e bifat „Tavan mereu”)
      const cg = new THREE.ShapeGeometry(ceilHoles.length ? roomShape(rm, ceilHoles) : shape); const cm = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ color: '#fbfaf7', roughness: 0.9, side: THREE.DoubleSide, emissive: '#fbfaf7', emissiveIntensity: 0.06 + 0.3 * baseLight.day }));
      // fața tavanului privește în jos (oglindit + rotit), ca umbrele de contact să-l vadă din cameră
      cm.scale.y = -1; cm.rotation.x = Math.PI / 2; cm.position.y = ceilY; cm.receiveShadow = true; cm.castShadow = true;
      cm.userData.ceiling = true; world.add(cm);
    }
  }
  // pereți cu goluri
  for (const w of P.walls) {
    const L = wallLen(w); if (L < 0.01) continue;
    const H = wallH(w), t = w.t, ang = Math.atan2(w.y2 - w.y1, w.x2 - w.x1);
    const grp = new THREE.Group();
    grp.position.set((w.x1 + w.x2) / 2, 0, (w.y1 + w.y2) / 2); grp.rotation.y = -ang;
    const fin = WALL_FINISHES[w.finish || P.env.finish] ? (w.finish || P.env.finish) : 'vopsea';
    const outSide = exteriorSide(w), fac = outSide && WALL_FINISHES[w.facade] ? w.facade : null;
    // fațada (lemn, piatră…) doar pe partea de afară; înăuntru rămâne finisajul camerei
    const wm0 = wallMaterial(fin, w.color || P.env.wallColor), fsz = WALL_FINISHES[fac || fin].size;
    const wm = fac ? [wm0, wm0, wm0, wm0, wm0, wm0].map((m2, i) => (i === (outSide > 0 ? 4 : 5) ? wallMaterial(fac, w.facadeColor || w.color || P.env.wallColor) : m2)) : wm0;
    const piece = (u0, u1, y0, y1) => {
      if (u1 - u0 < 0.001 || y1 - y0 < 0.001) return;
      const geo = new THREE.BoxGeometry(u1 - u0, y1 - y0, t);
      boxUV(geo, (u0 + u1) / 2 + L / 2 + w.x1 + w.y1, (y0 + y1) / 2, fsz);
      const m = new THREE.Mesh(geo, wm);
      m.position.set((u0 + u1) / 2, (y0 + y1) / 2, 0); m.castShadow = true; m.receiveShadow = true; m.userData.ref = { kind: 'wall', id: w.id };
      grp.add(m);
    };
    const ops = P.openings.filter((o) => o.wall === w.id).sort((a, b) => a.pos - b.pos);
    // la etaje peretele continuă în jos pe grosimea planșeului, ca fațada să fie continuă
    if (li > 0 && !P.env.cutaway) piece(-L / 2 - t / 2, L / 2 + t / 2, -SLAB, 0);
    let u = -L / 2 - t / 2;
    for (const o of ops) {
      const a = o.pos - o.w / 2 - L / 2, b = o.pos + o.w / 2 - L / 2;
      piece(u, a, 0, H);
      piece(a, b, 0, Math.min(H, o.sill));
      if (o.sill + o.h < H) piece(a, b, o.sill + o.h, H);
      if (o.sill < H) buildOpening3D(grp, o, a, b, t, Math.min(H, o.sill + o.h), outSide, wm0);
      u = b;
    }
    piece(u, L / 2 + t / 2, 0, H);
    // plinte albe pe fețele dinăuntru, întrerupte în dreptul ușilor
    { const sk = M.lacquer('#f4f3ef', { roughness: 0.5 }); let s0 = -L / 2 + t / 2;
      const spans = []; for (const o of ops) { if (o.sill > 0.1) continue; spans.push([s0, o.pos - o.w / 2 - L / 2]); s0 = o.pos + o.w / 2 - L / 2; }
      spans.push([s0, L / 2 - t / 2]);
      for (const [x0, x1] of spans) { if (x1 - x0 < 0.05) continue;
        for (const sd of [-1, 1]) { if (outSide && Math.sign(outSide) === sd) continue;
          grp.add(sbox(x1 - x0, 0.09, 0.014, 0.003, sk, (x0 + x1) / 2, 0, sd * (t / 2 + 0.007), { seg: 1 })); } } }
    if (outSide && !P.env.cutaway) facadeDecor(grp, w, ops, L, t, H, outSide, li);
    world.add(grp);
  }
  if (isTop) buildRoof();
  else if (P.env.cornisa && !P.env.cutaway && P.walls.length) { const g = new THREE.Group(); overhangSlab(g, Math.max(...P.walls.map((w) => w.h)), SLAB - 0.02); world.add(g); }
  buildGarden3D();
  // obiecte
  const on = lightsOn();
  for (const it of P.items) {
    const o = buildItem(it, on);
    o.position.set(it.x, it.elev || 0, it.y); o.rotation.y = -it.rot * DEG;
    o.traverse((m) => { m.userData.ref = { kind: 'item', id: it.id }; });
    world.add(o); if (isCur) itemObjs.set(it.id, o);
  }
}
// +1 dacă exteriorul e pe fața +z a peretelui (în sistemul lui local), -1 pe fața -z, 0 dacă e perete interior
function exteriorSide(w) {
  const L = wallLen(w); if (L < 0.01) return 0;
  const nx = -(w.y2 - w.y1) / L, ny = (w.x2 - w.x1) / L, mx = (w.x1 + w.x2) / 2, my = (w.y1 + w.y2) / 2, o = w.t / 2 + 0.3;
  const p = inAnyRoom(mx + nx * o, my + ny * o), m = inAnyRoom(mx - nx * o, my - ny * o);
  return p && !m ? -1 : !p && m ? 1 : !p && !m ? 1 : 0;
}

// ---------- grădina: alei și zone (gazon, flori, pietriș, terasă, pavaj, apă) ----------
const gMats = new Map();
function gardenMat(kind, id) {
  const k = kind + id;
  if (!gMats.has(k)) {
    const water = kind === 'zone' && ZONE_TYPES[id] && ZONE_TYPES[id].water;
    gMats.set(k, water ? new THREE.MeshPhysicalMaterial({ color: '#2f7fa6', roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.88, clearcoat: 1 })
      : (() => { const tx = gardenTexture(kind, id), hard = kind === 'path' || id === 'pavaj' || id === 'pietris'; return new THREE.MeshStandardMaterial({ map: tx, bumpMap: hard ? tx : null, bumpScale: 1.4, roughness: id === 'terasa' || id === 'lemn' ? 0.7 : 0.95 }); })());
  }
  return gMats.get(k);
}
// o suprafață plată din puncte de plan, cu textura la scară reală (size = metri pe textură)
function flatPoly(pts, y, m, size, ref) {
  const geo = new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z))));
  const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / size, uv.getY(i) / size);
  const mesh = new THREE.Mesh(geo, m); mesh.rotation.x = -Math.PI / 2; mesh.position.y = y; mesh.receiveShadow = true;
  if (ref) mesh.userData.ref = ref;
  world.add(mesh); return mesh;
}
function buildGarden3D() {
  for (const z of P.zones) {
    const def = ZONE_TYPES[z.type] || ZONE_TYPES.gazon, ref = { kind: 'zone', id: z.id };
    if (def.water) {
      flatPoly(z.pts, 0.014, gardenMat('zone', z.type), def.size, ref);
      // bordura din piatră a iazului
      const stone = mat('#bdb6a8', { roughness: 0.9 });
      z.pts.forEach((p, i) => { const q = z.pts[(i + 1) % z.pts.length], L = dist(p[0], p[1], q[0], q[1]);
        const m = new THREE.Mesh(new THREE.BoxGeometry(L + 0.3, 0.1, 0.3), stone); m.position.set((p[0] + q[0]) / 2, 0.05, (p[1] + q[1]) / 2); m.rotation.y = -Math.atan2(q[1] - p[1], q[0] - p[0]); m.castShadow = m.receiveShadow = true; m.userData.ref = ref; world.add(m); });
      continue;
    }
    flatPoly(z.pts, z.type === 'terasa' ? 0.1 : 0.008, gardenMat('zone', z.type), def.size, ref);
    if (z.type === 'terasa') { // marginea deck-ului
      const edge = mat('#7d5532', { roughness: 0.8 });
      z.pts.forEach((p, i) => { const q = z.pts[(i + 1) % z.pts.length], L = dist(p[0], p[1], q[0], q[1]);
        const m = new THREE.Mesh(new THREE.BoxGeometry(L, 0.1, 0.04), edge); m.position.set((p[0] + q[0]) / 2, 0.05, (p[1] + q[1]) / 2); m.rotation.y = -Math.atan2(q[1] - p[1], q[0] - p[0]); m.castShadow = true; m.userData.ref = ref; world.add(m); });
    }
    if (def.kerb) { // bordură din piatră/beton în jurul stratului
      const kb = mat(def.kerb, { roughness: 0.85 });
      z.pts.forEach((p, i) => { const q = z.pts[(i + 1) % z.pts.length], L = dist(p[0], p[1], q[0], q[1]);
        const m = new THREE.Mesh(new THREE.BoxGeometry(L + 0.04, 0.09, 0.09), kb); m.position.set((p[0] + q[0]) / 2, 0.045, (p[1] + q[1]) / 2); m.rotation.y = -Math.atan2(q[1] - p[1], q[0] - p[0]); m.castShadow = m.receiveShadow = true; m.userData.ref = ref; world.add(m); });
    }
    if (def.flowers) {
      flowerBedZone(world, z.pts, polyArea(z.pts), z.colors, inPoly, 7 + (z.id.length));
      continue;
    }
    if (false) {
      // flori: tulpini cu frunze și flori colorate, distribuite întâmplător în strat
      const xs = z.pts.map((p) => p[0]), ys = z.pts.map((p) => p[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const n = Math.min(1600, Math.round(polyArea(z.pts) * 28));
      let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      const leaf = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 7, 5), mat('#3f6e34', { roughness: 0.9 }), n);
      const bloom = new THREE.InstancedMesh(new THREE.SphereGeometry(0.05, 7, 5), new THREE.MeshStandardMaterial({ roughness: 0.6 }), n);
      const cols = (z.colors || ['#e0457b', '#f4c430', '#f7f2ea', '#9b59d0', '#ff7a3d']).map((c) => new THREE.Color(c));
      const mtx = new THREE.Matrix4(); let k = 0;
      for (let i = 0; i < n * 3 && k < n; i++) {
        const x = x0 + rnd() * (x1 - x0), y = y0 + rnd() * (y1 - y0);
        if (!inPoly(x, y, z.pts)) continue;
        const sc = 0.7 + rnd() * 0.6;
        mtx.makeScale(sc, sc * 0.8, sc).setPosition(x, 0.1 * sc, y); leaf.setMatrixAt(k, mtx);
        mtx.makeScale(sc, sc, sc).setPosition(x + (rnd() - 0.5) * 0.05, 0.2 * sc + 0.05, y + (rnd() - 0.5) * 0.05); bloom.setMatrixAt(k, mtx);
        bloom.setColorAt(k, cols[Math.floor(rnd() * cols.length)]); k++;
      }
      leaf.count = bloom.count = k; leaf.castShadow = true;
      leaf.userData.ref = bloom.userData.ref = ref; world.add(leaf, bloom);
    }
  }
  for (const pa of P.paths) {
    if (pa.pts.length < 2) continue;
    const m = gardenMat('path', pa.mat), size = (PATH_MATS[pa.mat] || PATH_MATS.pavele).size, hw = pa.w / 2, ref = { kind: 'path', id: pa.id };
    for (let i = 0; i < pa.pts.length - 1; i++) {
      const [ax, ay] = pa.pts[i], [bx, by] = pa.pts[i + 1], L = dist(ax, ay, bx, by); if (L < 0.01) continue;
      const nx = -(by - ay) / L * hw, ny = (bx - ax) / L * hw;
      flatPoly([[ax + nx, ay + ny], [bx + nx, by + ny], [bx - nx, by - ny], [ax - nx, ay - ny]], 0.016, m, size, ref);
    }
    // borduri din beton pe margini, ca la un trotuar real (nu la lemn și piatră naturală)
    if (['pavele', 'pavele_rosii', 'dale', 'pietris', 'beton'].includes(pa.mat) && pa.w >= 0.6) {
      const km = mat(pa.mat === 'pietris' ? '#8f8b84' : '#cfcbc3', { roughness: 0.9 }), kw = pa.mat === 'pietris' ? 0.035 : 0.07;
      for (let i = 0; i < pa.pts.length - 1; i++) {
        const [ax, ay] = pa.pts[i], [bx, by] = pa.pts[i + 1], L = dist(ax, ay, bx, by); if (L < 0.05) continue;
        const nx = -(by - ay) / L, ny = (bx - ax) / L;
        for (const sd of [-1, 1]) {
          const o = sd * (hw + kw / 2 - 0.005), kb = sbox(L + (i < pa.pts.length - 2 ? 0 : 0.03), 0.075, kw, 0.012, km, (ax + bx) / 2 + nx * o, 0, (ay + by) / 2 + ny * o, { seg: 2 });
          kb.rotation.y = -Math.atan2(by - ay, bx - ax); kb.userData.ref = ref; world.add(kb);
        }
      }
    }
    // îmbinări rotunjite la colțuri
    for (let i = 1; i < pa.pts.length - 1; i++) { const [cx, cy] = pa.pts[i]; flatPoly([...Array(20)].map((_, j) => [cx + Math.cos(j / 20 * Math.PI * 2) * hw, cy + Math.sin(j / 20 * Math.PI * 2) * hw]), 0.015, m, size, ref); }
  }
}

const wallMats = new Map();
function wallMaterial(fin, color) {
  const f = WALL_FINISHES[fin], key = fin + (f.tint ? color : '');
  if (!wallMats.has(key)) wallMats.set(key, new THREE.MeshStandardMaterial({ map: finishTexture(fin), color: f.tint ? color : '#ffffff', roughness: f.rough }));
  return wallMats.get(key);
}
// coordonate de textură la scară reală (metri), continue între bucățile aceluiași perete
function boxUV(geo, ox, oy, size) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + ox, y = p.getY(i) + oy, z = p.getZ(i);
    if (Math.abs(n.getY(i)) > 0.5) uv.setXY(i, x / size, z / size);
    else if (Math.abs(n.getX(i)) > 0.5) uv.setXY(i, z / size, y / size);
    else uv.setXY(i, x / size, y / size);
  }
}

// placă groasă care iese 1,1 m peste pereți, dedesubt lambriu de lemn și bandă LED
// (acoperișul „plat cu streașină” și streașinile dintre etaje)
function overhangSlab(grp, H, th) {
  const o = 1.1, edge = mat(P.env.fasciaColor || '#f4f3ef', { roughness: 0.6 });
  const woodTex = finishTexture('lemn').clone(); woodTex.needsUpdate = true; woodTex.repeat.set(1, 1);
  const soffit = new THREE.MeshStandardMaterial({ map: woodTex, color: '#c08a5a', roughness: 0.7 });
  const on = lightsOn(), led = new THREE.MeshStandardMaterial({ color: '#fff6e0', emissive: '#ffd9a0', emissiveIntensity: on ? 2.2 : 0.15 });
  const rects = P.rooms.map((rm) => { const xs = rm.pts.map((p) => p[0]), ys = rm.pts.map((p) => p[1]); return [Math.min(...xs) - o, Math.min(...ys) - o, Math.max(...xs) + o, Math.max(...ys) + o]; });
  rects.forEach(([a, b, c, d], i) => {
    const y = H + 0.012 + th / 2 + i * 0.002; // puțin peste tavan, ca să nu se suprapună cu el
    const slab = new THREE.Mesh(new THREE.BoxGeometry(c - a, th, d - b), [edge, edge, edge, soffit, edge, edge]);
    slab.position.set((a + c) / 2, y, (b + d) / 2); slab.castShadow = slab.receiveShadow = true; grp.add(slab);
    const uv = slab.geometry.attributes.uv; for (let k = 12; k < 16; k++) uv.setXY(k, uv.getX(k) * (c - a) / 1.6, uv.getY(k) * (d - b) / 1.6);
    for (const [w2, d2, x, z] of [[c - a - 0.5, 0.04, (a + c) / 2, b + 0.25], [c - a - 0.5, 0.04, (a + c) / 2, d - 0.25], [0.04, d - b - 0.5, a + 0.25, (b + d) / 2], [0.04, d - b - 0.5, c - 0.25, (b + d) / 2]]) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(w2, 0.015, d2), led); l.position.set(x, H - 0.008 + i * 0.002, z); grp.add(l);
    }
  });
}
// ---------- acoperiș ----------
function buildRoof() {
  if (P.env.roof === 'fara' || P.env.cutaway || !P.walls.length) return;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, H = 0;
  for (const w of P.walls) { x0 = Math.min(x0, w.x1, w.x2); x1 = Math.max(x1, w.x1, w.x2); z0 = Math.min(z0, w.y1, w.y2); z1 = Math.max(z1, w.y1, w.y2); H = Math.max(H, w.h); }
  const tmax = Math.max(...P.walls.map((w) => w.t)) / 2;
  x0 -= tmax; x1 += tmax; z0 -= tmax; z1 += tmax;
  const grp = new THREE.Group(); grp.userData.roof = true;
  const cover = P.env.roofCover || 'tigla';
  const rm = new THREE.MeshStandardMaterial({ map: roofTexture(cover), color: P.env.roofColor, roughness: cover === 'tabla' ? 0.42 : 0.8, metalness: cover === 'tabla' ? 0.35 : 0, side: THREE.DoubleSide });
  const wm = wallMaterial(WALL_FINISHES[P.env.finish] ? P.env.finish : 'vopsea', P.env.wallColor);
  if (P.env.roof === 'plat_streasina') { overhangSlab(grp, H, 0.34); world.add(grp); return; }
  if (P.env.roof === 'plat') {
    const o = 0.15, geo = new THREE.BoxGeometry(x1 - x0 + 2 * o, 0.3, z1 - z0 + 2 * o);
    const m = new THREE.Mesh(geo, mat('#8b8d90', { roughness: 0.9 })); m.position.set((x0 + x1) / 2, H + 0.15, (z0 + z1) / 2); m.castShadow = m.receiveShadow = true; grp.add(m);
    const atic = (w, d, x, z) => { const k = new THREE.Mesh(new THREE.BoxGeometry(w, 0.45, d), wm); k.position.set(x, H + 0.3 + 0.225, z); k.castShadow = true; grp.add(k); };
    atic(x1 - x0 + 2 * o, 0.15, (x0 + x1) / 2, z0 - o + 0.075); atic(x1 - x0 + 2 * o, 0.15, (x0 + x1) / 2, z1 + o - 0.075);
    atic(0.15, z1 - z0 + 2 * o, x0 - o + 0.075, (z0 + z1) / 2); atic(0.15, z1 - z0 + 2 * o, x1 + o - 0.075, (z0 + z1) / 2);
    world.add(grp); return;
  }
  // lucrăm cu axa lungă pe „a” și cea scurtă pe „b”, apoi convertim în x/z
  const alongX = x1 - x0 >= z1 - z0;
  const A0 = alongX ? x0 : z0, A1 = alongX ? x1 : z1, B0 = alongX ? z0 : x0, B1 = alongX ? z1 : x1;
  const P3 = (a, y, b) => (alongX ? [a, y, b] : [b, y, a]);
  const mesh = (arr, m2, uvArr) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); if (uvArr) g.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2)); g.computeVertexNormals(); const mm = new THREE.Mesh(g, m2); mm.castShadow = mm.receiveShadow = true; grp.add(mm); return mm; };
  const gableMat = new THREE.MeshStandardMaterial({ map: wm.map, color: wm.color, roughness: wm.roughness, side: THREE.DoubleSide });
  if (P.env.roof === 'o_apa') {
    // acoperiș într-o singură apă (modern): pantă mică de 10°, partea înaltă spre b0, pereții se ridică sub pantă
    const ko = Math.tan(10 * DEG), oo = 0.6, eA0 = A0 - oo, eA1 = A1 + oo, eB0 = B0 - oo, eB1 = B1 + oo, base = H + 0.22, y = (b) => base + (eB1 - b) * ko;
    const S = 1.6, pos = [], uv = [], q = [[eA0, eB0], [eA1, eB0], [eA1, eB1], [eA0, eB1]];
    const sv = (b) => (b - eB0) / Math.cos(10 * DEG) / S;
    const v = q.map(([a, b]) => P3(a, y(b), b)), vu = q.map(([a, b]) => [a / S, sv(b)]);
    pos.push(...v[0], ...v[1], ...v[2], ...v[0], ...v[2], ...v[3]); uv.push(...vu[0], ...vu[1], ...vu[2], ...vu[0], ...vu[2], ...vu[3]);
    mesh(pos, rm, uv);
    // grosimea acoperișului: atic subțire pe margini
    const fm = mat(P.env.roofColor, { roughness: 0.5, metalness: 0.2 }), th = 0.22;
    for (const [a0, b0, a1, b1] of [[eA0, eB0, eA1, eB0], [eA0, eB1, eA1, eB1], [eA0, eB0, eA0, eB1], [eA1, eB0, eA1, eB1]]) {
      const pp = [P3(a0, y(b0), b0), P3(a1, y(b1), b1), P3(a1, y(b1) - th, b1), P3(a0, y(b0) - th, b0)];
      mesh([...pp[0], ...pp[1], ...pp[2], ...pp[0], ...pp[2], ...pp[3]], new THREE.MeshStandardMaterial({ color: fm.color, roughness: 0.5, side: THREE.DoubleSide }));
    }
    // pereții de sub pantă
    const gp = [], quad = (p1, p2, p3, p4) => gp.push(...p1, ...p2, ...p3, ...p1, ...p3, ...p4);
    quad(P3(A0, H, B0), P3(A1, H, B0), P3(A1, y(B0), B0), P3(A0, y(B0), B0));
    quad(P3(A0, H, B1), P3(A1, H, B1), P3(A1, y(B1), B1), P3(A0, y(B1), B1));
    for (const a of [A0, A1]) quad(P3(a, H, B0), P3(a, H, B1), P3(a, y(B1), B1), P3(a, y(B0), B0));
    const guv = []; for (let i = 0; i < gp.length; i += 3) guv.push(((alongX ? gp[i] : gp[i + 2]) + (alongX ? gp[i + 2] : gp[i])) / 2, gp[i + 1] / 2);
    mesh(gp, gableMat, guv);
    world.add(grp); return;
  }
  const modern = P.env.roof === 'doua_ape_modern';
  const low = P.env.roof === 'patru_ape_jos', ANG = (low ? 20 : modern ? 40 : 32) * DEG;
  const k = Math.tan(ANG), o = low ? 0.95 : modern ? 0.06 : 0.45;
  const eA0 = A0 - o, eA1 = A1 + o, eB0 = B0 - o, eB1 = B1 + o, hs = (eB1 - eB0) / 2, Bm = (B0 + B1) / 2;
  const He = H - o * k, Hr = He + hs * k;
  const pos = [], uvs = [], gpos = [];
  const slopeLen = hs / Math.cos(ANG), S = 1.6;
  const tri = (arr, p1, p2, p3, uvArr) => { arr.push(...p1, ...p2, ...p3); if (uvArr) uvs.push(...uvArr); };
  // fiecare punct: [a, y, b]; UV: u = a, v = distanța pe pantă
  const sv = (y) => ((Hr - y) / k) / Math.cos(ANG) / S;
  const hip = P.env.roof === 'patru_ape' || low;
  const rA0 = hip ? eA0 + hs : eA0, rA1 = hip ? eA1 - hs : eA1;
  for (const side of [0, 1]) {
    const eb = side ? eB1 : eB0;
    const q = [[eA0, He, eb], [eA1, He, eb], [rA1, Hr, Bm], [rA0, Hr, Bm]];
    const qq = q.map(([a, y, b]) => P3(a, y, b)), qu = q.map(([a, y]) => [a / S, sv(y)]);
    tri(pos, qq[0], qq[1], qq[2], [...qu[0], ...qu[1], ...qu[2]]);
    tri(pos, qq[0], qq[2], qq[3], [...qu[0], ...qu[2], ...qu[3]]);
  }
  if (hip) {
    for (const [ea, ra] of [[eA0, rA0], [eA1, rA1]]) {
      const t3 = [[ea, He, eB0], [ea, He, eB1], [ra, Hr, Bm]];
      tri(pos, ...t3.map(([a, y, b]) => P3(a, y, b)), t3.flatMap(([, y, b]) => [b / S, sv(y)]));
    }
  } else {
    // frontoane (triunghiurile de zid de la capete)
    for (const a of [A0, A1]) tri(gpos, P3(a, H, B0), P3(a, H, B1), P3(a, Hr - o * k * 0 - (o) * 0, Bm));
  }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); rg.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); rg.computeVertexNormals();
  const roof = new THREE.Mesh(rg, rm); roof.castShadow = true; roof.receiveShadow = true; grp.add(roof);
  if (gpos.length) {
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gpos, 3));
    const guv = []; for (let i = 0; i < gpos.length; i += 3) guv.push((alongX ? gpos[i + 2] : gpos[i]) / 2, gpos[i + 1] / 2);
    gg.setAttribute('uv', new THREE.Float32BufferAttribute(guv, 2)); gg.computeVertexNormals();
    const gm = new THREE.Mesh(gg, new THREE.MeshStandardMaterial({ map: wm.map, color: wm.color, roughness: wm.roughness, side: THREE.DoubleSide })); gm.castShadow = true; gm.receiveShadow = true; grp.add(gm);
  }
  if (low) {
    // dedesubtul streașinii late: tavan alb drept, de la perete până la margine
    const sm = mat('#f2f0ea', { roughness: 0.8 });
    const so = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 + 2 * o, 0.03, z1 - z0 + 2 * o), sm); so.position.set((x0 + x1) / 2, He - 0.05, (z0 + z1) / 2); so.receiveShadow = true; grp.add(so);
  }
  // streașina: o margine subțire
  const fascia = modern ? mat(P.env.roofColor, { roughness: 0.5, metalness: 0.3 }) : mat('#f2efe9');
  for (const eb of [eB0, eB1]) { const f = new THREE.Mesh(new THREE.BoxGeometry(alongX ? eA1 - eA0 : 0.04, 0.16, alongX ? 0.04 : eA1 - eA0), fascia); const c = P3((eA0 + eA1) / 2, He - 0.06, eb); f.position.set(...c); grp.add(f); }
  void slopeLen;
  if (P.env.gutters && !modern) {
    // jgheaburi semirotunde sub streașină și burlane la colțuri, până la pământ
    const gm = new THREE.MeshStandardMaterial({ color: P.env.gutterColor, roughness: 0.4, metalness: 0.2, side: THREE.DoubleSide });
    const pipe = (p1, p2, r) => {
      const a = new THREE.Vector3(...p1), b = new THREE.Vector3(...p2), len = a.distanceTo(b);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 12), gm);
      m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); m.castShadow = true; grp.add(m);
    };
    const gutter = (a0, a1, b, outward, along) => {
      // „along” = true: jgheabul merge pe axa a; altfel pe axa b
      const len = Math.abs(a1 - a0), half = new THREE.CylinderGeometry(0.075, 0.075, len, 14, 1, true, 0, Math.PI);
      const m = new THREE.Mesh(half, gm); m.castShadow = true;
      const g = new THREE.Group(); g.add(m); m.rotation.z = -Math.PI / 2;
      const mid = (a0 + a1) / 2, pos = along ? P3(mid, He - 0.07, b + outward * 0.08) : P3(b + outward * 0.08, He - 0.07, mid);
      g.position.set(...pos);
      const dirX = along ? alongX : !alongX; if (!dirX) g.rotation.y = Math.PI / 2;
      grp.add(g);
    };
    for (const [eb, sg] of [[eB0, -1], [eB1, 1]]) {
      gutter(eA0, eA1, eb, sg, true);
      const wallB = (sg < 0 ? B0 : B1) + sg * 0.09;
      for (const a of [A0 + 0.25, A1 - 0.25]) {
        pipe(P3(a, He - 0.1, eb + sg * 0.08), P3(a, He - 0.45, wallB), 0.045);
        pipe(P3(a, He - 0.45, wallB), P3(a, 0.2, wallB), 0.045);
        pipe(P3(a, 0.2, wallB), P3(a, 0.05, wallB + sg * 0.18), 0.045);
      }
    }
    if (hip) for (const [ea, sg] of [[eA0, -1], [eA1, 1]]) gutter(eB0, eB1, ea, sg, false);
  }
  world.add(grp);
}

// geam termopan: transparent, dar cu reflexia cerului (mai puternică privit din unghi)
const GLASS = new THREE.MeshPhysicalMaterial({ color: '#b9ccd6', transparent: true, opacity: 0.3, roughness: 0.02, metalness: 0.1, reflectivity: 0.9, clearcoat: 1, clearcoatRoughness: 0, depthWrite: false });
GLASS.userData.envBoost = 4;
const FRAME_COLORS = { alb: ['PVC alb', '#f7f7f5'], antracit: ['Antracit', '#3a3d42'], lemn: ['Lemn', '#8a5a35'], negru: ['Negru', '#1f2124'], gri: ['Gri deschis', '#a4a8ad'], salvie: ['Verde salvie', '#8a9a86'], bej: ['Bej', '#d9cdb8'], petrol: ['Albastru petrol', '#2f5560'], bordo: ['Bordo', '#6d2e34'] };
// tipuri de geam la ferestre (U = cât de bine izolează, mai mic = mai bine)
const GLAZING = { dublu: ['Geam dublu (termopan simplu)', 'U ≈ 2,9'], hrpp: ['HR++ (dublu cu strat și gaz)', 'U ≈ 1,2'], triplu: ['Triplu HR+++', 'U ≈ 0,9 (cere toc nou, mai gros)'], mat: ['Geam mat (baie, intimitate)', 'nu se vede prin el'], fumuriu: ['Geam fumuriu (soare puternic)', 'reduce căldura soarelui'] };
const GLASS_MAT = new THREE.MeshPhysicalMaterial({ color: '#eef2f3', transparent: true, opacity: 0.85, roughness: 0.75, depthWrite: false });
const GLASS_TRIPLU = GLASS.clone(); GLASS_TRIPLU.color.set('#a9c4c1'); GLASS_TRIPLU.opacity = 0.36;
const GLASS_FUM = GLASS.clone(); GLASS_FUM.color.set('#55606a'); GLASS_FUM.opacity = 0.5;
const glassOf = (o) => (o.glazing === 'mat' ? GLASS_MAT : o.glazing === 'triplu' ? GLASS_TRIPLU : o.glazing === 'fumuriu' ? GLASS_FUM : GLASS);
const OCTX = { FRAME_COLORS, GLASS, mat };
// produsele din magazin (magazin.json): culori de bucătărie, faianță, uși/ferestre, pereți; se pot schimba fără cod
const SHOP = { faianta: [], pereti: [], magazine: [] };
fetch('magazin.json', { cache: 'no-store' }).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then((j) => {
  for (const f of j.fatade_bucatarie || []) if (!KITCHEN_PALETTES.some((p) => p[2] === f[2])) KITCHEN_PALETTES.push(f);
  for (const [id, n, hx] of j.culori_usi_ferestre || []) FRAME_COLORS[id] = [n, hx];
  for (const c of j.culori_pereti || []) if (!WALL_COLORS.some((w) => w[1] === c[1])) WALL_COLORS.push(c);
  SHOP.magazine = j.magazine || []; SHOP.faianta = j.faianta || []; SHOP.pereti = j.culori_pereti || [];
  renderProps();
}).catch((e) => { console.warn('magazin.json', e); toast(t('Produsele magazinului nu s-au încărcat; se folosesc culorile de bază.'), 5000); });
const GLAF_TYPES = { antracit: ['Aluminiu antracit', '#3a3d42'], alb: ['Aluminiu alb', '#eeeeec'], maro: ['Aluminiu maro', '#5b4030'], piatra: ['Piatră (travertin)', '#d2c9b8'], tabla: ['Tablă zincată', '#a9adb1'], fara: ['Fără glaf', ''] };
// soclu din piatră, ancadramente albe în jurul ferestrelor și brâu sub streașină, doar pe fața de afară
function facadeDecor(grp, w, ops, L, t, H, s, li) {
  const e = P.env; if (!e.soclu && !e.ancadrament && !e.brau) return;
  const z0 = s * t / 2, deco = mat(e.decoColor || '#f5f3ee', { roughness: 0.55 });
  const fx = (len, hgt, dep, x, y, m2, uvSize) => {
    if (len < 0.01) return;
    const geo = new THREE.BoxGeometry(len, hgt, dep); if (uvSize) boxUV(geo, x + w.x1 + w.y1, y, uvSize);
    const k = new THREE.Mesh(geo, m2); k.position.set(x, y, z0 + s * dep / 2); k.castShadow = k.receiveShadow = true; grp.add(k);
  };
  // o bandă pe toată lungimea, întreruptă de golurile care o ating
  const band = (y0, y1, dep, m2, uvSize, cut) => {
    let u = -L / 2 - t / 2 - dep;
    for (const o of ops) { if (!cut(o)) continue; const a = o.pos - o.w / 2 - L / 2, b = o.pos + o.w / 2 - L / 2; fx(a - u, y1 - y0, dep, (u + a) / 2, (y0 + y1) / 2, m2, uvSize); u = b; }
    fx(L / 2 + t / 2 + dep - u, y1 - y0, dep, (u + L / 2 + t / 2 + dep) / 2, (y0 + y1) / 2, m2, uvSize);
  };
  if (e.soclu && li === 0) band(0, 0.5, 0.04, wallMaterial(e.socluFin || 'piatra', '#c9c2b6'), WALL_FINISHES[e.socluFin || 'piatra'].size, (o) => o.sill < 0.5);
  if (e.brau) band(H - 0.24, H - 0.04, 0.06, deco, 0, (o) => o.sill + o.h > H - 0.26);
  if (e.ancadrament) for (const o of ops) {
    if (o.type !== 'window' || SHAPED.has(o.style)) continue;
    const a = o.pos - o.w / 2 - L / 2, b = o.pos + o.w / 2 - L / 2, top = Math.min(H, o.sill + o.h), bw = 0.12, mid = (a + b) / 2;
    fx(b - a + 2 * bw + 0.06, 0.14, 0.035, mid, top + 0.07, deco); fx(b - a + 2 * bw, 0.04, 0.05, mid, top + 0.16, deco);
    fx(bw, top - o.sill, 0.03, a - bw / 2, (top + o.sill) / 2, deco); fx(bw, top - o.sill, 0.03, b + bw / 2, (top + o.sill) / 2, deco);
    if (o.sill > 0.1) fx(b - a + 2 * bw + 0.04, 0.06, 0.035, mid, o.sill - 0.09, deco);
  }
}
// conturul unei ferestre sau uși cu formă, în coordonatele peretelui (x de-a lungul peretelui, y în sus), în sens trigonometric
function openingOutline(o, a, b, top) {
  const st = o.style, w = b - a, mid = (a + b) / 2, y0 = o.type === 'door' ? 0 : o.sill, h = top - y0, e = 0.004;
  let pts = null;
  if (st === 'rotunda') { const r = Math.min(w, h) / 2, cy = y0 + h / 2; pts = Array.from({ length: 56 }, (_, i) => { const q = i / 56 * Math.PI * 2 - Math.PI / 2; return [mid + Math.cos(q) * r, cy + Math.sin(q) * r]; }); }
  else if (st === 'arcada' || st === 'usa_arcada') { const r = Math.min(w / 2, h), ys = top - r; pts = [[a, y0], [b, y0], [b, ys]]; for (let i = 1; i < 28; i++) { const q = i / 28 * Math.PI; pts.push([mid + Math.cos(q) * r * w / 2 / r, ys + Math.sin(q) * r]); } pts.push([a, ys]); }
  else if (st === 'inclinata') pts = [[a, y0], [b, y0], [b, y0 + h * 0.52], [a, top]];
  else if (st === 'triunghi') pts = [[a, y0], [b, y0], [mid, top]];
  if (!pts) return null;
  return pts.map(([x, y]) => [Math.min(b - e, Math.max(a + e, x)), Math.min(top - e, Math.max(y0 + e, y))]);
}
// contur micșorat spre interior cu d (pentru ramă)
function insetOutline(pts, d) {
  const n = pts.length, res = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i + n - 1) % n], p1 = pts[i], p2 = pts[(i + 1) % n];
    const e1 = [p1[0] - p0[0], p1[1] - p0[1]], e2 = [p2[0] - p1[0], p2[1] - p1[1]];
    const l1 = Math.hypot(...e1) || 1, l2 = Math.hypot(...e2) || 1, n1 = [-e1[1] / l1, e1[0] / l1], n2 = [-e2[1] / l2, e2[0] / l2];
    let nx = n1[0] + n2[0], ny = n1[1] + n2[1]; const ln = Math.hypot(nx, ny) || 1; nx /= ln; ny /= ln;
    const k = Math.min(3, 1 / Math.max(0.2, nx * n1[0] + ny * n1[1]));
    res.push([p1[0] + nx * d * k, p1[1] + ny * d * k]);
  }
  return res;
}
const toShape = (pts) => { const sh = new THREE.Shape(); sh.moveTo(...pts[0]); for (const p of pts.slice(1)) sh.lineTo(...p); sh.closePath(); return sh; };
const toPath = (pts) => { const pa = new THREE.Path(); pa.moveTo(...pts[0]); for (const p of pts.slice(1)) pa.lineTo(...p); pa.closePath(); return pa; };
function extrude(shape, depth, material, z = 0) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 24 }); g.translate(0, 0, z - depth / 2);
  const m = new THREE.Mesh(g, material); m.castShadow = true; m.receiveShadow = true; return m;
}
function buildOpening3D(grp, o, a, b, t, top, outSide = 0, wallMat = null) {
  const frame = mat((FRAME_COLORS[o.frame] || FRAME_COLORS.alb)[1], { roughness: 0.5 }), wood = mat('#9a6b43', { roughness: 0.6 });
  const fw = 0.05, mid = (a + b) / 2, w = b - a;
  const outline = SHAPED.has(o.style) ? openingOutline(o, a, b, top) : null;
  if (outline) {
    // zidăria din jurul formei: dreptunghiul golului minus forma
    const y0 = o.type === 'door' ? 0 : o.sill, rect = toShape([[a, y0], [b, y0], [b, top], [a, top]]); rect.holes.push(toPath(outline));
    const fill = extrude(rect, t, wallMat || mat('#f4f1ea')); fill.userData.ref = { kind: 'opening', id: o.id }; grp.add(fill);
    // rama pe contur și geamul (sau foaia ușii)
    const inner = insetOutline(outline, o.type === 'door' ? 0.07 : fw), ring = toShape(outline); ring.holes.push(toPath(inner));
    grp.add(extrude(ring, t * 0.6, o.type === 'door' ? mat('#3a2a1e', { roughness: 0.6 }) : frame));
    if (o.type === 'door') {
      // ușă arcuită: foaie de lemn masiv cu scânduri verticale și ținte, închisă
      const leaf = extrude(toShape(inner), 0.06, mat('#7a4e2c', { roughness: 0.55 })); grp.add(leaf);
      const iw = b - a - 0.14, n = Math.max(4, Math.round(iw / 0.16));
      for (let i = 1; i < n; i++) for (const sd of [-1, 1]) { const ln = new THREE.Mesh(new THREE.BoxGeometry(0.008, top - 0.3, 0.004), mat('#5a3820')); ln.position.set(a + 0.07 + i * iw / n, (top - 0.3) / 2 + 0.05, sd * 0.032); grp.add(ln); }
      for (const sd of [-1, 1]) { const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.012, 8, 20), mat('#2b2b2e', { metalness: 0.7, roughness: 0.35 })); ring2.position.set(b - 0.28, 1.05, sd * 0.05); grp.add(ring2); }
    } else {
      grp.add(extrude(toShape(inner), 0.012, glassOf(o)));
      if (o.style === 'rotunda') for (const rot of [0, Math.PI / 2]) { const bar = new THREE.Mesh(new THREE.BoxGeometry(Math.min(w, top - o.sill) - 0.08, 0.03, 0.04), frame); bar.position.set(mid, o.sill + (top - o.sill) / 2, 0); bar.rotation.z = rot; grp.add(bar); }
      if (o.style === 'arcada') { const bar = new THREE.Mesh(new THREE.BoxGeometry(fw * 0.8, top - o.sill - 0.08, t * 0.5), frame); bar.position.set(mid, (top + o.sill) / 2, 0); grp.add(bar); const r = w / 2, hb = new THREE.Mesh(new THREE.BoxGeometry(w - 0.06, fw * 0.8, t * 0.5), frame); hb.position.set(mid, top - r, 0); grp.add(hb); }
      if (o.sill >= 0.05) { const sill = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.03, t + 0.1), mat('#e9e6df', { roughness: 0.5 })); sill.position.set(mid, o.sill - 0.015, 0); sill.castShadow = sill.receiveShadow = true; grp.add(sill); }
    }
    return;
  }
  if (o.type === 'window') {
    const h = top - o.sill;
    const add = (bw, bh, bd, x, y, m) => { const k = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), m); k.position.set(x, y, 0); k.castShadow = true; grp.add(k); };
    add(w, fw, t * 0.6, mid, o.sill + fw / 2, frame); add(w, fw, t * 0.6, mid, top - fw / 2, frame);
    add(fw, h, t * 0.6, a + fw / 2, o.sill + h / 2, frame); add(fw, h, t * 0.6, b - fw / 2, o.sill + h / 2, frame);
    if (w > 1.1 && !['panoramica', 'fixa', 'tripla', 'inalta', 'colonial'].includes(o.style)) add(fw * 0.8, h, t * 0.5, mid, o.sill + h / 2, frame);
    if (o.style === 'grilaj') {
      // grilaj (baghete) în carouri, pe ambele fețe ale geamului
      const cols = Math.max(2, Math.round(w / 0.42)), rows = Math.max(2, Math.round(h / 0.42));
      for (let i = 1; i < cols; i++) add(0.025, h - fw, 0.03, a + i * w / cols, o.sill + h / 2, frame);
      for (let j = 1; j < rows; j++) add(w - fw, 0.025, 0.03, mid, o.sill + j * h / rows, frame);
    }
    windowExtras(grp, o, a, b, top, t, outSide, OCTX, add);
    if (o.style === 'obloane' && outSide) {
      // obloane cu lamele, deschise lângă fereastră, pe fața de afară
      const om = mat(o.frame === 'alb' || !o.frame ? '#56695d' : (FRAME_COLORS[o.frame] || FRAME_COLORS.alb)[1], { roughness: 0.6 }), z = outSide * (t / 2 + 0.03);
      for (const sd of [-1, 1]) {
        const cx = sd < 0 ? a - w / 4 - 0.02 : b + w / 4 + 0.02, pw = w / 2;
        const k = new THREE.Mesh(new THREE.BoxGeometry(pw, h, 0.03), om); k.position.set(cx, o.sill + h / 2, z); k.castShadow = true; grp.add(k);
        const n = Math.round(h / 0.07);
        for (let i = 1; i < n; i++) { const l = new THREE.Mesh(new THREE.BoxGeometry(pw - 0.08, 0.012, 0.02), mat(shade(om.color.getHexString ? '#' + om.color.getHexString() : '#56695d', -0.08))); l.position.set(cx, o.sill + i * h / n, z + outSide * 0.02); l.rotation.x = outSide * 0.5; grp.add(l); }
      }
    }
    const glass = new THREE.Mesh(new THREE.BoxGeometry(w - fw, h - fw, 0.01), glassOf(o));
    glass.position.set(mid, o.sill + h / 2, 0); grp.add(glass);
    windowCurtain(grp, o, a, b, top, t, outSide, OCTX);
    if (!outSide || o.sill < 0.05) {
      if (o.sill >= 0.05) { const sill = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.03, t + 0.08), frame); sill.position.set(mid, o.sill - 0.015, 0); sill.castShadow = true; sill.receiveShadow = true; grp.add(sill); }
    } else {
      const s = outSide, gt = GLAF_TYPES[o.glaf || 'antracit'] || GLAF_TYPES.antracit, out = o.glafOut != null ? o.glafOut : 0.05;
      // pervazul interior
      const pv = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, 0.025, t / 2 + 0.03), mat('#f3f1ec', { roughness: 0.4 }));
      pv.position.set(mid, o.sill - 0.0125, -s * (t / 4 + 0.015)); pv.castShadow = pv.receiveShadow = true; grp.add(pv);
      if (gt[1]) {
        // glaful exterior, ușor înclinat spre afară, cu lăcrimar (muchia de picurare) ca apa să nu curgă pe fațadă
        const gm = mat(gt[1], { roughness: o.glaf === 'piatra' ? 0.8 : 0.35, metalness: o.glaf === 'piatra' ? 0 : 0.4 });
        const gd = t / 2 + out, gl = new THREE.Group(); gl.position.set(mid, o.sill - 0.012, 0); gl.rotation.x = s * 0.06; grp.add(gl);
        const plate = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, o.glaf === 'piatra' ? 0.03 : 0.012, gd), gm); plate.position.z = s * gd / 2; plate.castShadow = plate.receiveShadow = true; gl.add(plate);
        const drip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 0.04, 0.012), gm); drip.position.set(0, -0.02, s * gd); drip.castShadow = true; gl.add(drip);
        for (const ex of [-1, 1]) { const cap = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.035, gd), gm); cap.position.set(ex * (w / 2 + 0.03), 0.015, s * gd / 2); gl.add(cap); }
      }
    }
  } else if (ENTRANCE_STYLES.includes(o.style)) {
    entranceDoor(grp, o, a, b, top, t, OCTX); doorCasing(grp, a, b, top, t, 0.06);
  } else if (INTERIOR_NEW.includes(o.style)) {
    interiorDoor(grp, o, a, b, top, t, OCTX); doorCasing(grp, a, b, top, t);
  } else if (isGarage(o.style) && o.style !== 'garaj') {
    garageDoor(grp, o, a, b, top, t, OCTX);
  } else if (o.style === 'garaj') {
    // ușă de garaj secțională: panouri orizontale cu nervuri, în culoarea tâmplăriei
    const col = (FRAME_COLORS[o.frame] || FRAME_COLORS.antracit)[1], wood = o.frame === 'lemn';
    let pm = mat(col, { roughness: 0.45, metalness: 0.3 }), rib = mat(shade(col, -0.06), { roughness: 0.5, metalness: 0.3 });
    if (wood) { const wt = finishTexture('lemn').clone(); wt.needsUpdate = true; wt.repeat.set(w / 1.6, top / 1.6); pm = new THREE.MeshStandardMaterial({ map: wt, color: '#c48a58', roughness: 0.6 }); rib = mat('#6e4526', { roughness: 0.7 }); }
    const add = (bw, bh, bd, x, y, z, m) => { const k = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), m); k.position.set(x, y, z); k.castShadow = true; k.receiveShadow = true; grp.add(k); };
    add(w, top, 0.04, mid, top / 2, 0, pm);
    const n = Math.max(4, Math.round(top / 0.55));
    for (let i = 1; i < n; i++) for (const sd of [-1, 1]) add(w - 0.04, 0.025, 0.012, mid, i * top / n, sd * 0.026, rib);
    for (const sd of [-1, 1]) for (let i = 0; i < n; i++) add(w - 0.1, 0.008, 0.006, mid, (i + 0.5) * top / n, sd * 0.024, rib);
    add(0.06, top, t + 0.02, a + 0.03, top / 2, 0, mat('#2b2d31')); add(0.06, top, t + 0.02, b - 0.03, top / 2, 0, mat('#2b2d31')); add(w, 0.06, t + 0.02, mid, top - 0.03, 0, mat('#2b2d31'));
  } else if (o.style === 'glisanta') {
    const alu = mat('#3a3d42', { roughness: 0.4, metalness: 0.5 });
    const add = (bw, bh, bd, x, y, z, m) => { const k = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), m); k.position.set(x, y, z); k.castShadow = true; grp.add(k); };
    add(fw, top, t * 0.7, a + fw / 2, top / 2, 0, alu); add(fw, top, t * 0.7, b - fw / 2, top / 2, 0, alu); add(w, fw, t * 0.7, mid, top - fw / 2, 0, alu); add(w, 0.03, t * 0.7, mid, 0.015, 0, alu);
    const pw = (w - 2 * fw) * 0.55, glass = GLASS;
    for (const [x, z] of [[a + fw + pw / 2, -t * 0.15], [b - fw - pw / 2 - (w - 2 * fw) * 0.25, t * 0.15]]) {
      add(pw, 0.04, 0.04, x, top - fw - 0.02, z, alu); add(pw, 0.06, 0.04, x, 0.06, z, alu);
      add(0.04, top - fw, 0.04, x - pw / 2 + 0.02, (top - fw) / 2, z, alu); add(0.04, top - fw, 0.04, x + pw / 2 - 0.02, (top - fw) / 2, z, alu);
      const g = new THREE.Mesh(new THREE.BoxGeometry(pw - 0.06, top - fw - 0.1, 0.01), glass); g.position.set(x, (top - fw) / 2 + 0.03, z); grp.add(g);
    }
  } else if (o.style === 'pivot') {
    // ușă pivot: foaie lată din lemn cu șanțuri verticale, mâner bară lung, ușor rotită pe pivot
    const fr = mat('#26282b', { roughness: 0.5, metalness: 0.4 }), slat = mat('#a06a3c', { roughness: 0.55 }), groove = mat('#5a3a20');
    const add = (bw, bh, bd, x, y, z, m2, g2 = grp) => { const k = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), m2); k.position.set(x, y, z); k.castShadow = true; k.receiveShadow = true; g2.add(k); return k; };
    add(0.06, top, t + 0.02, a + 0.03, top / 2, 0, fr); add(0.06, top, t + 0.02, b - 0.03, top / 2, 0, fr); add(w, 0.06, t + 0.02, mid, top - 0.03, 0, fr);
    const lw = w - 0.12, pv = new THREE.Group(); pv.position.set(a + 0.06 + lw * 0.3, 0, 0); pv.rotation.y = -18 * DEG; grp.add(pv);
    add(lw, top - 0.08, 0.07, lw * 0.2, (top - 0.08) / 2, 0, slat, pv);
    const n = Math.round(lw / 0.12); for (let i = 1; i < n; i++) for (const sd of [-1, 1]) add(0.01, top - 0.12, 0.004, -lw * 0.3 + i * lw / n, (top - 0.08) / 2, sd * 0.036, groove, pv);
    for (const sd of [-1, 1]) { add(0.03, 1.4, 0.03, lw * 0.6, 1.05, sd * 0.08, fr, pv); for (const y of [0.4, 1.7]) add(0.03, 0.03, 0.06, lw * 0.6, y, sd * 0.05, fr, pv); }
  } else if (o.style === 'sticla') {
    // ușă din aluminiu cu sticlă pe toată înălțimea
    const alu = mat((FRAME_COLORS[o.frame] || FRAME_COLORS.antracit)[1], { roughness: 0.4, metalness: 0.5 });
    const add = (bw, bh, bd, x, y, z, m2, g2 = grp) => { const k = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), m2); k.position.set(x, y, z); k.castShadow = true; g2.add(k); };
    add(fw, top, t * 0.7, a + fw / 2, top / 2, 0, alu); add(fw, top, t * 0.7, b - fw / 2, top / 2, 0, alu); add(w, fw, t * 0.7, mid, top - fw / 2, 0, alu);
    const lw = w - 2 * fw, pv = new THREE.Group(); pv.position.set(a + fw, 0, t / 2 - 0.03); pv.rotation.y = -35 * DEG; grp.add(pv);
    add(0.07, top - fw, 0.05, 0.035, (top - fw) / 2, 0, alu, pv); add(0.07, top - fw, 0.05, lw - 0.035, (top - fw) / 2, 0, alu, pv);
    add(lw, 0.07, 0.05, lw / 2, top - fw - 0.035, 0, alu, pv); add(lw, 0.18, 0.05, lw / 2, 0.09, 0, alu, pv);
    const g = new THREE.Mesh(new THREE.BoxGeometry(lw - 0.14, top - fw - 0.25, 0.012), GLASS); g.position.set(lw / 2, (top - fw) / 2 + 0.05, 0); pv.add(g);
    add(0.025, 0.9, 0.025, lw - 0.12, 1.05, 0.06, mat('#c9ccd0', { metalness: 0.8, roughness: 0.25 }), pv);
  } else if (o.style === 'clasica') {
    // ușă clasică: lemn cu 6 panouri în relief, toc lat și clanță de alamă
    const add = (bw, bh, bd, x, y, z, m2, g2 = grp) => { const k = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), m2); k.position.set(x, y, z); k.castShadow = true; k.receiveShadow = true; g2.add(k); };
    const wd = mat('#6b3f22', { roughness: 0.45 }), pn = mat('#7c4a29', { roughness: 0.4 }), trim = mat('#f1eee8', { roughness: 0.5 });
    add(0.1, top + 0.1, t + 0.06, a - 0.02, (top + 0.1) / 2, 0, trim); add(0.1, top + 0.1, t + 0.06, b + 0.02, (top + 0.1) / 2, 0, trim); add(w + 0.24, 0.12, t + 0.06, mid, top + 0.04, 0, trim);
    const lw = w - 0.06, pv = new THREE.Group(); pv.position.set(a + 0.03, 0, t / 2 - 0.03); pv.rotation.y = -25 * DEG; grp.add(pv);
    add(lw, top - 0.03, 0.05, lw / 2, (top - 0.03) / 2, 0, wd, pv);
    const cols = lw > 1.1 ? 3 : 2, ph = [0.55, 0.75, 0.55], gap = 0.1, pw = (lw - gap * (cols + 1)) / cols;
    let y = 0.18; for (const hh of ph) { const hp = hh * (top - 0.5) / 1.85; for (let c = 0; c < cols; c++) for (const sd of [-1, 1]) add(pw, hp, 0.018, gap + pw / 2 + c * (pw + gap), y + hp / 2, sd * 0.03, pn, pv); y += hp + 0.12; }
    const brass = mat('#c9a95b', { metalness: 0.85, roughness: 0.25 });
    for (const sd of [-1, 1]) { const k = new THREE.Mesh(new THREE.SphereGeometry(0.035, 14, 10), brass); k.position.set(lw - 0.09, 1.0, sd * 0.06); pv.add(k); add(0.05, 0.22, 0.008, lw - 0.09, 1.0, sd * 0.03, brass, pv); }
  } else if (o.style === 'dubla') {
    const add = (bw, bh, x, y) => { const k = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, t + 0.02), frame); k.position.set(x, y, 0); k.castShadow = true; grp.add(k); };
    add(fw, top, a + fw / 2, top / 2); add(fw, top, b - fw / 2, top / 2); add(w, fw, mid, top - fw / 2);
    doorCasing(grp, a, b, top, t, 0.08);
    const leafW = (w - 2 * fw) / 2;
    for (const [px, sgn] of [[a + fw, 1], [b - fw, -1]]) {
      const pivot = new THREE.Group(); pivot.position.set(px, 0, t / 2); pivot.rotation.y = -sgn * 55 * DEG;
      const lf = doorLeaf(leafW, top - fw - 0.01, o); if (sgn < 0) lf.scale.x = -1; pivot.add(lf);
      grp.add(pivot);
    }
  } else {
    const add = (bw, bh, x, y) => { const k = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, t + 0.02), frame); k.position.set(x, y, 0); k.castShadow = true; grp.add(k); };
    add(fw, top, a + fw / 2, top / 2); add(fw, top, b - fw / 2, top / 2); add(w, fw, mid, top - fw / 2);
    doorCasing(grp, a, b, top, t);
    const leafW = w - 2 * fw, pivot = new THREE.Group();
    pivot.position.set(a + fw, 0, t / 2); pivot.rotation.y = -65 * DEG;
    pivot.add(doorLeaf(leafW, top - fw - 0.01, o));
    grp.add(pivot);
  }
}
const HANDLES = {
  inox: ['Clanță inox', 'lever', 'brushed'], negru: ['Clanță neagră mată', 'lever', 'black'], alama: ['Clanță alamă', 'lever', 'brass'], crom: ['Clanță cromată', 'lever', 'chrome'], bronz: ['Clanță bronz antic', 'lever', 'bronze'],
  patrat_negru: ['Pătrată neagră', 'square', 'black'], patrat_inox: ['Pătrată inox', 'square', 'brushed'], patrat_alama: ['Pătrată alamă', 'square', 'brass'],
  bila_alama: ['Buton sferic alamă', 'ball', 'brass'], bila_neagra: ['Buton sferic negru', 'ball', 'black'],
  oval_negru: ['Buton oval negru', 'oval', 'black'], oval_alama: ['Buton oval alamă', 'oval', 'brass'], oval_inox: ['Buton oval inox', 'oval', 'brushed'],
  bara_inox: ['Mâner bară inox', 'pull', 'brushed'], bara_neagra: ['Mâner bară negru', 'pull', 'black'], bara_alama: ['Mâner bară alamă', 'pull', 'brass'],
};
const handleMat = (k) => k === 'black' ? M.blackMetal() : k === 'brass' ? M.brass() : k === 'chrome' ? M.chrome() : k === 'bronze' ? M.metal('#7a5a38', { roughness: 0.4 }) : M.brushed('#c8cbd0', { roughness: 0.3 });
// ancadrament în jurul golului de ușă, pe ambele fețe ale peretelui
function doorCasing(grp, a, b, top, t, cw = 0.07) {
  const m = M.lacquer('#f6f5f1', { roughness: 0.45 });
  for (const sd of [-1, 1]) {
    const z = sd * (t / 2 + 0.007);
    grp.add(sbox(cw, top + cw, 0.016, 0.003, m, a - cw / 2, 0, z, { seg: 1 }));
    grp.add(sbox(cw, top + cw, 0.016, 0.003, m, b + cw / 2, 0, z, { seg: 1 }));
    grp.add(sbox(b - a, cw, 0.016, 0.003, m, (a + b) / 2, top, z, { seg: 1 }));
  }
}
// foaie de ușă cu panouri în relief, clanță de inox și balamale; originea la balamale, foaia merge spre +x
function doorLeaf(leafW, leafH, o) {
  const g = new THREE.Group(), col = o.frame === 'lemn' ? null : ((FRAME_COLORS[o.frame] || FRAME_COLORS.alb)[1]);
  const base = col ? M.lacquer(col, { roughness: 0.4, clearcoat: 0.3 }) : M.wood('#c79a63', 'stejar', { roughness: 0.5 });
  const raised = col ? M.lacquer(col, { roughness: 0.36, clearcoat: 0.35 }) : M.wood('#bf8f58', 'stejar', { roughness: 0.45 });
  const th = 0.04;
  g.add(sbox(leafW, leafH, th, 0.003, base, leafW / 2, 0, th / 2, { seg: 1 }));
  const st = 0.1, rl = 0.12, bot = 0.16, mid = leafH * 0.52;
  for (const sd of [-1, 1]) {
    const zz = th / 2 + sd * (th / 2 + 0.004);
    g.add(sbox(st, leafH - 0.04, 0.012, 0.003, raised, st / 2 + 0.01, 0.02, zz, { seg: 1 }));
    g.add(sbox(st, leafH - 0.04, 0.012, 0.003, raised, leafW - st / 2 - 0.01, 0.02, zz, { seg: 1 }));
    g.add(sbox(leafW - 2 * st - 0.02, rl, 0.012, 0.003, raised, leafW / 2, leafH - rl - 0.02, zz, { seg: 1 }));
    g.add(sbox(leafW - 2 * st - 0.02, bot, 0.012, 0.003, raised, leafW / 2, 0.02, zz, { seg: 1 }));
    g.add(sbox(leafW - 2 * st - 0.02, 0.09, 0.012, 0.003, raised, leafW / 2, mid, zz, { seg: 1 }));
  }
  const [, shape, mk] = HANDLES[o.handle] || HANDLES.inox, hx = leafW - 0.055, hy = 1.0, steel = handleMat(mk);
  for (const sd of [-1, 1]) {
    const zb = th / 2 + sd * (th / 2);
    if (shape === 'ball' || shape === 'oval') { g.add(ball(shape === 'ball' ? 0.03 : 0.028, steel, hx, hy, zb + sd * 0.045, 1, shape === 'oval' ? 1.3 : 1, 1)); const r0 = cylinder(0.022, 0.022, 0.012, steel, hx, hy, zb + sd * 0.012, 16); r0.rotation.x = Math.PI / 2; g.add(r0); continue; }
    if (shape === 'pull') { g.add(sbox(0.022, 0.5, 0.022, 0.008, steel, hx - 0.04, hy - 0.25, zb + sd * 0.04, { seg: 1 })); continue; }
    if (shape === 'square') { g.add(sbox(0.05, 0.05, 0.012, 0.002, steel, hx, hy - 0.025, zb + sd * 0.008, { seg: 1 })); g.add(sbox(0.14, 0.018, 0.022, 0.003, steel, hx - 0.05, hy - 0.009, zb + sd * 0.03, { seg: 1 })); continue; }
    const rose = cylinder(0.026, 0.026, 0.012, steel, 0, 0, 0, 20);
    rose.rotation.x = Math.PI / 2; rose.position.set(hx, hy, zb + sd * 0.014); g.add(rose);
    g.add(sbox(0.13, 0.02, 0.018, 0.008, steel, hx - 0.05, hy - 0.01, zb + sd * 0.03, { seg: 1 }));
  }
  const hm = M.brushed('#9ea3a8');
  for (const y of [0.22, 1.05, 1.9]) if (y < leafH) g.add(cylinder(0.009, 0.009, 0.1, hm, 0, y - 0.05, th / 2, 10));
  return g;
}

function moveItem3D(it) {
  const o = itemObjs.get(it.id);
  if (o) { o.position.set(it.x, it.elev || 0, it.y); o.rotation.y = -it.rot * DEG; }
  draw2D(); highlight3D();
}

function highlight3D() { invalidate();
  if (selBox) { scene.remove(selBox); selBox.geometry.dispose(); selBox = null; }
  if (sel && sel.kind === 'item' && itemObjs.get(sel.id)) {
    selBox = new THREE.BoxHelper(itemObjs.get(sel.id), 0x2a7de1); scene.add(selBox);
  }
}

// selectare în 3D
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
let downAt = null;
renderer.domElement.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 4) return;
  const r = renderer.domElement.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  if (instGroups.length) { const ih = ray.intersectObjects(instGroups, true).find((h) => h.object.userData.instLabel); if (ih) { toast(t(ih.object.userData.instLabel), 6000); return; } }
  const hit = ray.intersectObjects(world.children, true).find((h) => h.object.userData.ref);
  sel = hit ? hit.object.userData.ref : null;
  renderProps(); draw2D(); highlight3D();
});

function cameraInside(cam = camera) {
  const show = P.env.allLevels && !P.env.cutaway ? P.levels.length - 1 : P.cur, { x, y, z } = cam.position;
  let e = 0;
  for (let i = 0; i <= show; i++) {
    const L = P.levels[i], top = levelTop(L);
    if (y > e && y < e + top - 0.1 && L.rooms.some((r) => inPoly(x, z, r.pts))) return true;
    e += top + SLAB;
  }
  return false;
}
function updateCeiling(force) { applyInterior(force); }

function resize3D() { invalidate();
  const r = host3.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return;
  renderer.setSize(r.width, r.height, false);
  camera.aspect = r.width / r.height; camera.updateProjectionMatrix();
}

// Modulele pentru umbrele de contact se descarcă doar când e nevoie de ele
// (la „Calitate înaltă” sau la randare), ca editorul să pornească mai repede.
let PP = null, ppLoading = null;
function loadPP() {
  if (!ppLoading) ppLoading = Promise.all([
    import('../vendor/jsm/postprocessing/EffectComposer.js'), import('../vendor/jsm/postprocessing/RenderPass.js'),
    import('../vendor/jsm/postprocessing/GTAOPass.js'), import('../vendor/jsm/postprocessing/OutputPass.js'),
  ]).then(([a, b, c, d]) => { PP = { ...a, ...b, ...c, ...d }; invalidate(); return PP; })
    .catch((e) => { ppLoading = null; console.warn('umbre de contact', e); toast(t('Umbrele de contact nu s-au încărcat; randez fără ele.')); throw e; });
  return ppLoading;
}
// randare cu umbre de contact (ambient occlusion)
function makeComposer(cam, w, h) {
  const { EffectComposer, RenderPass, GTAOPass, OutputPass } = PP;
  const comp = new EffectComposer(renderer);
  comp.setPixelRatio(renderer.getPixelRatio()); comp.setSize(w, h);
  comp.addPass(new RenderPass(scene, cam));
  const ao = new GTAOPass(scene, cam, w, h);
  ao.blendIntensity = 1.0;
  ao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.5, thickness: 1.5, scale: 1.4, samples: 16, distanceFallOff: 1 });
  ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
  comp.addPass(ao); comp.addPass(new OutputPass());
  comp.aoPass = ao;
  return comp;
}
let liveComp = null;
function liveComposer() {
  const r = host3.getBoundingClientRect();
  if (!liveComp || liveComp.w !== r.width || liveComp.h !== r.height) {
    if (liveComp) { liveComp.aoPass.dispose(); liveComp.dispose(); }
    liveComp = makeComposer(camera, r.width, r.height); liveComp.w = r.width; liveComp.h = r.height;
  }
  return liveComp;
}

let rendering = false;
// Vederea 3D se desenează doar când se schimbă ceva (camera, proiectul, selecția, lumina),
// nu de 60 de ori pe secundă. În modul „Calitate înaltă” umbrele de contact se calculează
// când camera stă pe loc, iar în timpul mișcării se folosește desenarea rapidă.
let dirty = true, lastChange = 0, aoDone = false, lastDraw = 0;
function invalidate() { dirty = true; lastChange = performance.now(); aoDone = false; }
window.__frames = 0;
function loop() {
  requestAnimationFrame(loop);
  if (rendering) return;
  const now = performance.now();
  walkStep(now);
  if (controls.update()) invalidate();
  if (instGroups.length && instState().flow) { const dt = Math.min(0.05, (now - (loop.t || now)) / 1000); for (const g of instGroups) INST.animate(g, dt); if (instGroups.some((g) => g.userData.anim.length)) invalidate(); }
  loop.t = now;
  if (P.env.hq && !PP && !ppLoading) loadPP().catch(() => { P.env.hq = false; $('#hqBtn').classList.remove('on'); });
  const wantAO = P.env.hq && PP && !aoDone && now - lastChange > 160;
  if (!dirty && !wantAO && now - lastDraw < 2000) return;
  if (host3.offsetWidth <= 2) return;
  updateCeiling();
  if (selBox) selBox.update();
  if (wantAO) { liveComposer().render(); aoDone = true; } else renderer.render(scene, camera);
  dirty = false; lastDraw = now; window.__frames++;
}
controls.addEventListener('change', invalidate);
for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown', 'input', 'change', 'click']) window.addEventListener(ev, () => { dirty = true; }, { passive: true, capture: true });

// ---------- modul „persoană” ----------
// Camera stă la înălțimea ochilor și se rotește pe loc (360°), ca un om care privește în jur.
// Rotița, W/S sau săgețile te duc înainte și înapoi, A/D în lateral, dublu-clic pe podea te duce acolo.
// Pereții te opresc, ușile te lasă să treci. Modificările din proiect nu mută camera.
let walk = false, walkAnim = null, walkT = 0;
const walkKeys = new Set();
const EYE = 1.6;
function lookAhead(dist = 0.05) {
  const d = new THREE.Vector3(); camera.getWorldDirection(d);
  controls.target.copy(camera.position).addScaledVector(d, dist);
}
function setWalk(on) {
  walk = on; walkKeys.clear();
  controls.enableZoom = !on; controls.enablePan = !on;
  controls.rotateSpeed = on ? 0.45 : 1;
  controls.minDistance = on ? 0.01 : 0.2;
  controls.minPolarAngle = on ? 0.2 : 0; controls.maxPolarAngle = on ? Math.PI - 0.2 : Math.PI * 0.495;
  if (on) lookAhead();
  $('#walkHint').hidden = !on;
  invalidate();
}
function levelAt(y) { let e = 0; for (let i = 0; i < P.levels.length; i++) { const top = levelTop(P.levels[i]); if (y < e + top + SLAB) return i; e += top + SLAB; } return P.levels.length - 1; }
function blocked(x, z) {
  const L = P.levels[levelAt(camera.position.y)];
  for (const w of L.walls) {
    const len = wallLen(w); if (len < 0.01) continue;
    const ux = (w.x2 - w.x1) / len, uy = (w.y2 - w.y1) / len, tt = (x - w.x1) * ux + (z - w.y1) * uy;
    if (tt < -0.25 || tt > len + 0.25) continue;
    const tc = Math.max(0, Math.min(len, tt));
    if (dist(x, z, w.x1 + ux * tc, w.y1 + uy * tc) > w.t / 2 + 0.22) continue;
    if (!L.openings.some((o) => o.wall === w.id && (o.type === 'door' || o.sill < 0.3) && Math.abs(tt - o.pos) < o.w / 2 - 0.08)) return true;
  }
  return false;
}
function walkBy(dx, dz) {
  const p = camera.position;
  if (!blocked(p.x, p.z) && blocked(p.x + dx, p.z + dz)) {
    if (!blocked(p.x + dx, p.z)) dz = 0; else if (!blocked(p.x, p.z + dz)) dx = 0; else return;
  }
  p.x += dx; p.z += dz; controls.target.x += dx; controls.target.z += dz; invalidate();
}
function walkStep(now) {
  const dt = Math.min(0.05, (now - walkT) / 1000); walkT = now;
  if (walkAnim) {
    const k = Math.min(1, (now - walkAnim.t0) / 450), e = k * k * (3 - 2 * k);
    const np = walkAnim.from.clone().lerp(walkAnim.to, e), d = np.clone().sub(camera.position);
    camera.position.add(d); controls.target.add(d); invalidate();
    if (k >= 1) walkAnim = null;
  }
  if (!walk || !walkKeys.size) return;
  const f = new THREE.Vector3(); camera.getWorldDirection(f); f.y = 0; if (f.lengthSq() < 1e-6) return; f.normalize();
  let mx = 0, mz = 0;
  if (walkKeys.has('w')) { mx += f.x; mz += f.z; } if (walkKeys.has('s')) { mx -= f.x; mz -= f.z; }
  if (walkKeys.has('d')) { mx -= f.z; mz += f.x; } if (walkKeys.has('a')) { mx += f.z; mz -= f.x; }
  const L = Math.hypot(mx, mz); if (!L) return;
  const sp = (walkKeys.has('shift') ? 3.2 : 1.4) * dt / L;
  walkBy(mx * sp, mz * sp);
}
renderer.domElement.addEventListener('wheel', (e) => {
  if (!walk) return; e.preventDefault();
  const f = new THREE.Vector3(); camera.getWorldDirection(f); f.y = 0; f.normalize();
  const st = Math.max(-0.45, Math.min(0.45, -e.deltaY * 0.003));
  walkBy(f.x * st, f.z * st);
}, { passive: false });
renderer.domElement.addEventListener('dblclick', (e) => {
  if (!walk) return;
  const r = renderer.domElement.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObjects([root, ground], true).find((h) => h.face && h.object.visible && h.face.normal.clone().transformDirection(h.object.matrixWorld).y > 0.7 && h.point.y < camera.position.y);
  if (!hit) return;
  const d = new THREE.Vector3(hit.point.x - camera.position.x, 0, hit.point.z - camera.position.z);
  const L = d.length(); if (L < 0.3) return;
  d.multiplyScalar((L - 0.25) / L);
  walkAnim = { from: camera.position.clone(), to: new THREE.Vector3(camera.position.x + d.x, hit.point.y + EYE, camera.position.z + d.z), t0: performance.now() };
});
const WALK_KEYS = { w: 'w', arrowup: 'w', s: 's', arrowdown: 's', a: 'a', arrowleft: 'a', d: 'd', arrowright: 'd', shift: 'shift' };
window.addEventListener('keydown', (e) => {
  if (!walk || e.ctrlKey || e.metaKey || e.target.matches('input, select, textarea')) return;
  const k = WALK_KEYS[e.key.toLowerCase()]; if (!k) return;
  e.preventDefault(); walkKeys.add(k); invalidate();
});
window.addEventListener('keyup', (e) => { const k = WALK_KEYS[e.key.toLowerCase()]; if (k) walkKeys.delete(k); });
window.addEventListener('blur', () => walkKeys.clear());
// ușile spre exterior de la parter: punctul din fața ușii, afară și înăuntru
function outerDoors() {
  const k = P.cur, res = [];
  try {
    P.cur = 0;
    for (const o of P.openings) {
      if (o.type !== 'door' && o.style !== 'balcon') continue;
      const w = getWall(o.wall); if (!w) continue;
      const sd = exteriorSide(w); if (!sd || !isExterior(w)) continue;
      const L = wallLen(w), ux = (w.x2 - w.x1) / L, uy = (w.y2 - w.y1) / L, nx = -uy * sd, ny = ux * sd;
      res.push({ px: w.x1 + ux * o.pos, py: w.y1 + uy * o.pos, nx, ny });
    }
  } finally { P.cur = k; }
  return res;
}
function goThroughDoor() {
  const inside = cameraInside(), d = outerDoors();
  if (!d.length) { toast(t('Casa nu are o ușă spre exterior la parter.')); return; }
  const { x, z } = camera.position, best = d.sort((a, b) => Math.hypot(a.px - x, a.py - z) - Math.hypot(b.px - x, b.py - z))[0];
  if (P.cur !== 0) setLevel(0);
  if (inside && P.levels.length > 1 && !P.env.allLevels) { P.env.allLevels = true; syncLevelUI(); rebuild3D(); }
  const k = inside ? 2.4 : -1.5, ex = best.px + best.nx * k, ez = best.py + best.ny * k, look = inside ? 2 : -1.2;
  walkAnim = null; camera.position.set(ex, EYE, ez); controls.target.set(ex + best.nx * look, EYE - 0.1, ez + best.ny * look);
  camera.lookAt(controls.target); controls.update(); applyInterior(true); invalidate();
}
$('#walkDoor').addEventListener('click', goThroughDoor);
$$('#walkHint [data-walk]').forEach((b) => {
  const k = b.dataset.walk, off = () => walkKeys.delete(k);
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); walkKeys.add(k); invalidate(); });
  b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off);
});

function houseBounds() {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const L of P.levels) for (const w of L.walls) { a = Math.min(a, w.x1, w.x2); b = Math.min(b, w.y1, w.y2); c = Math.max(c, w.x1, w.x2); d = Math.max(d, w.y1, w.y2); }
  return isFinite(a) ? { x1: a, y1: b, x2: c, y2: d } : bounds();
}
function setCam(kind) {
  $$('#camBtns .chip').forEach((b) => b.classList.toggle('on', b.dataset.cam === kind));
  const b = bounds(), cx = (b.x1 + b.x2) / 2, cz = (b.y1 + b.y2) / 2, el = levelElev(P.cur);
  const R = Math.max(b.x2 - b.x1, b.y2 - b.y1) * Math.max(0.8, 1.1 / Math.max(0.3, camera.aspect));
  setWalk(false);
  if (kind === 'top') { camera.position.set(cx, el + R * 1.6 + 4, cz + 0.01); controls.target.set(cx, el, cz); camera.fov = 50; }
  else if (kind === 'persp') { camera.position.set(cx + R * 0.55, el + R * 0.85 + 3, cz + R * 0.95); controls.target.set(cx, el, cz); camera.fov = 45; }
  else if (kind === 'exterior' || kind === 'gradina') {
    // afară, la înălțimea ochilor, cu toată casa (toate nivelurile) vizibilă
    if (!P.env.allLevels && P.levels.length > 1) { P.env.allLevels = true; syncLevelUI(); rebuild3D(); }
    const h = houseBounds(), hx = (h.x1 + h.x2) / 2, hz = (h.y1 + h.y2) / 2;
    if (kind === 'exterior') { camera.position.set(hx - R * 0.65, EYE, hz + R * 1.25); camera.fov = 55; }
    else {
      // în grădină: în capătul cu cea mai multă grădină, privind spre casă
      const f = (() => { let a = Infinity, bb = Infinity, c = -Infinity, d = -Infinity; const add = (x, y) => { a = Math.min(a, x); bb = Math.min(bb, y); c = Math.max(c, x); d = Math.max(d, y); };
        for (const L of P.levels) { for (const it of L.items) add(it.x, it.y); for (const z of L.zones) z.pts.forEach((p) => add(...p)); for (const pa of L.paths) pa.pts.forEach((p) => add(...p)); }
        return isFinite(a) ? { x1: Math.min(a, h.x1), y1: Math.min(bb, h.y1), x2: Math.max(c, h.x2), y2: Math.max(d, h.y2) } : h; })();
      // dintr-un colț al grădinii se vede mai mult decât din mijlocul laturii
      const cxs = hx - f.x1 > f.x2 - hx ? f.x1 + 0.6 : f.x2 - 0.6, czs = hz - f.y1 > f.y2 - hz ? f.y1 + 0.6 : f.y2 - 0.6;
      const opts = [[f.y2 - h.y2, cxs, f.y2 - 0.6], [h.y1 - f.y1, cxs, f.y1 + 0.6], [f.x2 - h.x2, f.x2 - 0.6, czs], [h.x1 - f.x1, f.x1 + 0.6, czs]].sort((p, q) => q[0] - p[0]);
      const [ext, px, pz] = opts[0];
      if (ext < 3) camera.position.set(hx + 2, EYE, h.y2 + 9); else camera.position.set(px, EYE, pz);
      camera.fov = Math.min(90, Math.max(62, 2 * Math.atan(Math.tan(42 * DEG) / camera.aspect) / DEG));
    }
    controls.target.set(hx, kind === 'gradina' ? 0.9 : 1.6, hz); camera.lookAt(controls.target);
    camera.updateProjectionMatrix(); setWalk(true); controls.update(); return;
  }
  else if (kind === 'interior') {
    const rm = [...P.rooms].sort((a, c) => polyArea(c.pts) - polyArea(a.pts))[0];
    if (!rm) return setCam('persp');
    const xs = rm.pts.map((p) => p[0]), ys = rm.pts.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    // din dreptul peretelui de jos, privind spre peretele opus, apoi te poți roti pe loc
    camera.position.set((x0 + x1) / 2 + (x1 - x0) * 0.12, el + EYE, y1 - 0.75); controls.target.set((x0 + x1) / 2 - (x1 - x0) * 0.05, el + 1.2, y0 + 0.5); camera.fov = 68;
    camera.lookAt(controls.target);
    if (P.env.cutaway) { P.env.cutaway = false; $('#cutBtn').classList.remove('on'); rebuild3D(); }
    camera.updateProjectionMatrix(); setWalk(true); controls.update(); return;
  }
  camera.updateProjectionMatrix(); controls.update();
}
$$('#camBtns .chip').forEach((b) => b.addEventListener('click', () => setCam(b.dataset.cam)));
$('#hqBtn').addEventListener('click', () => { P.env.hq = !P.env.hq; $('#hqBtn').classList.toggle('on', P.env.hq); commit(); });
$('#explodeBtn').addEventListener('click', () => { P.env.explode = !P.env.explode; if (P.env.explode) { P.env.cutaway = false; $('#cutBtn').classList.remove('on'); } $('#explodeBtn').classList.toggle('on', !!P.env.explode); rebuild3D(); commit(); });

// ---------- comenzi pe voce: „schimbă gardul spre vecini”, „bucătăria albă”, „pune acoperiș în patru ape” ----------
const FENCE_TYPES = CATALOG.filter((c) => /^gard/.test(c.type)).map((c) => [c.type, c.name]);
const GATE_TYPES = CATALOG.filter((c) => /^poarta/.test(c.type)).map((c) => [c.type, c.name]);
function voiceCtx() {
  return {
    rooms: [...new Set(P.levels.flatMap((L) => L.rooms.map((r) => r.name)))], fences: FENCE_TYPES, gates: GATE_TYPES,
    doorStyles: DOOR_STYLES.map((k) => [k, STYLE_NAMES[k] || k]), windowStyles: WINDOW_STYLES.map((k) => [k, STYLE_NAMES[k] || k]),
    frameColors: Object.entries(FRAME_COLORS).map(([k, [n]]) => [k, n]), handles: Object.entries(HANDLES).map(([k, [n]]) => [k, n]),
    kitHandles: Object.entries(KIT_HANDLES).map(([k, [n]]) => [k, n]), floors: Object.entries(FLOORS).map(([k, f]) => [k, f.name]),
    roofs: [['fara', 'Fără acoperiș'], ['doua_ape', 'În două ape'], ['patru_ape', 'În patru ape'], ['patru_ape_jos', 'În patru ape, jos, cu streașină lată'], ['plat', 'Terasă (plat)'], ['plat_streasina', 'Plat cu streașină lată și LED'], ['doua_ape_modern', 'În două ape, modern, fără streașină'], ['o_apa', 'Într-o apă (modern)']],
    palettes: KITCHEN_PALETTES, catalog: CATALOG.map((c) => [c.type, c.name]),
    wallpapers: Object.entries(WALL_FINISHES).filter(([k]) => k.startsWith('tapet')).map(([k, f]) => [k, f.name]),
  };
}
// conturul casei la parter și partea din față (unde e ușa de intrare)
// obiecte care stau afară: grădină, panouri la sol, stâlpi, camere de exterior
const OUTDOOR = (c) => !!c && (['Exterior', 'Grădină'].includes(c.cat) || /^(panou_pv_sol|panou_termosolar|statie_ev|cutie_postala_stalp|cutie_postala_colet|proiector_led|lampa_solara)$/.test(c.type));
let outN = 0;
function outdoorSpot(c) { const F = houseFrame(), g = 2.5 + Math.max(c.w, c.d) / 2, k = ((outN++ % 5) - 2) * 3.2; return [F.cx - F.front[0] * ((F.x1 - F.x0) / 2 + g) + F.front[1] * k, F.cy - F.front[1] * ((F.y1 - F.y0) / 2 + g) + F.front[0] * k]; }
function houseFrame() {
  const L = P.levels[0]; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const w of L.walls) { x0 = Math.min(x0, w.x1, w.x2); x1 = Math.max(x1, w.x1, w.x2); y0 = Math.min(y0, w.y1, w.y2); y1 = Math.max(y1, w.y1, w.y2); }
  let front = [0, 1], doorAt = null;
  for (const o of L.openings) {
    if (o.type !== 'door') continue; const w = L.walls.find((x) => x.id === o.wall); if (!w) continue;
    const l = Math.hypot(w.x2 - w.x1, w.y2 - w.y1), px = w.x1 + (w.x2 - w.x1) * o.pos / l, py = w.y1 + (w.y2 - w.y1) * o.pos / l;
    const side = [[Math.abs(py - y1), [0, 1]], [Math.abs(py - y0), [0, -1]], [Math.abs(px - x1), [1, 0]], [Math.abs(px - x0), [-1, 0]]].sort((a, b) => a[0] - b[0])[0];
    if (side[0] < 0.3) { front = side[1]; doorAt = [px, py]; if (!/garaj/.test(o.style || '')) break; }
  }
  return { x0, y0, x1, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, front, doorAt };
}
function fenceSide(it, F) {
  const dx = it.x - F.cx, dy = it.y - F.cy, d = Math.hypot(dx, dy) || 1, dot = (dx * F.front[0] + dy * F.front[1]) / d;
  return dot > 0.6 ? 'fata' : dot < -0.6 ? 'spate' : 'vecini';
}
function applyVoice(acts) {
  const done = [], cur = P.cur, F = houseFrame();
  const roomsNamed = (name) => P.levels.flatMap((L, li) => L.rooms.filter((r) => !name || VOCE.norm(r.name).includes(VOCE.norm(name).split(' ')[0])).map((r) => ({ r, li })));
  for (const a of acts) {
    try {
      if (a.a === 'anuleaza') { undo(); done.push(t('Am anulat ultima schimbare')); continue; }
      if (a.a === 'gard') {
        const tip = a.tip && BY_TYPE[a.tip] ? a.tip : 'gard_lamele', def = BY_TYPE[tip], unde = (a.unde || ['tot']).includes('tot') ? ['fata', 'vecini', 'spate'] : a.unde;
        const L = P.levels[0], have = L.items.filter((it) => /^gard/.test(it.type));
        let n = 0; const sides = new Set();
        for (const it of have) { const sd = fenceSide(it, F); if (!unde.includes(sd)) continue; Object.assign(it, { type: tip, h: def.h, d: def.d }); if (a.culoare) it.color = a.culoare; n++; sides.add(sd); }
        // unde nu e gard încă: îl tragem pe marginea curții (5 m în față și în spate, 3 m lateral), cu loc pentru poartă în față
        P.cur = 0;
        const mF = 5, mS = 3, f = F.front, X0 = F.x0 - (f[0] < 0 ? mF : f[0] > 0 ? mF : mS), X1 = F.x1 + (f[0] > 0 ? mF : f[0] < 0 ? mF : mS), Y0 = F.y0 - (f[1] < 0 ? mF : f[1] > 0 ? mF : mS), Y1 = F.y1 + (f[1] > 0 ? mF : f[1] < 0 ? mF : mS);
        const lines = { fata: [], spate: [], vecini: [] };
        const edge = { top: [X0, Y0, X1, Y0], bottom: [X0, Y1, X1, Y1], left: [X0, Y0, X0, Y1], right: [X1, Y0, X1, Y1] };
        const fk = f[1] > 0 ? 'bottom' : f[1] < 0 ? 'top' : f[0] > 0 ? 'right' : 'left', bk = { bottom: 'top', top: 'bottom', right: 'left', left: 'right' }[fk];
        lines.fata.push(fk); lines.spate.push(bk); lines.vecini.push(...['top', 'bottom', 'left', 'right'].filter((k) => k !== fk && k !== bk));
        for (const sd of unde) {
          if (sides.has(sd) || have.some((it) => fenceSide(it, F) === sd)) continue;
          for (const k of lines[sd]) {
            const [ax, ay, bx, by] = edge[k], gaps = [];
            if (sd === 'fata') { const g = F.doorAt ? (ay === by ? F.doorAt[0] : F.doorAt[1]) : (ay === by ? (ax + bx) / 2 : (ay + by) / 2); gaps.push([g, 1.3], [g + 3.2 * (ay === by ? 1 : 1), 4.4]); }
            fenceLine(tip, ax, ay, bx, by, gaps);
            if (sd === 'fata') { const g = gaps[0][0], g2 = gaps[1][0], rot = ay === by ? 0 : 90; addItem('poarta', ay === by ? g : ax, ay === by ? ay : g, rot); addItem('poarta_auto', ay === by ? g2 : ax, ay === by ? ay : g2, rot); }
            n++;
          }
        }
        P.cur = cur;
        done.push(`${t('Gard')}: ${t(def.name)} (${unde.map((u) => t({ fata: 'în față', vecini: 'spre vecini', spate: 'în spate' }[u])).join(', ')})`);
      } else if (a.a === 'poarta') {
        const L = P.levels[0]; let n = 0;
        const auto = (k) => /auto|batanta/.test(k);
        let tip = a.tip && BY_TYPE[a.tip] ? a.tip : null;
        for (const it of L.items.filter((x) => /^poarta/.test(x.type))) {
          if (a.fel && (a.fel === 'auto') !== auto(it.type)) continue;
          const nt = tip && auto(tip) === auto(it.type) ? tip : tip ? null : null; if (!nt) continue;
          Object.assign(it, { type: nt, w: BY_TYPE[nt].w, h: BY_TYPE[nt].h, d: BY_TYPE[nt].d }); n++;
        }
        if (!n && tip) { const fr = houseFrame(); P.cur = 0; addItem(tip, fr.cx + fr.front[0] * ((fr.x1 - fr.x0) / 2 + 5), fr.cy + fr.front[1] * ((fr.y1 - fr.y0) / 2 + 5), fr.front[0] ? 90 : 0); P.cur = cur; n = 1; }
        if (n) done.push(`${t('Poartă')}: ${t(BY_TYPE[tip].name)}`);
      } else if (a.a === 'bucatarie') {
        const pal = a.paleta != null ? KITCHEN_PALETTES[a.paleta] : null; let n = 0;
        for (const L of P.levels) for (const it of L.items) if (BY_TYPE[it.type] && BY_TYPE[it.type].kitchen) { it.color = pal ? pal[0] : a.culoare; if (pal && BY_TYPE[it.type].c2) it.color2 = pal[1]; else if (a.blat && BY_TYPE[it.type].c2) it.color2 = a.blat; n++; }
        if (n) done.push(`${t('Bucătăria')}: ${pal ? t(pal[2]) : t('culoare nouă')}`);
      } else if (a.a === 'usi' || a.a === 'ferestre') {
        const isDoor = a.a === 'usi'; let n = 0;
        P.levels.forEach((L, li) => {
          const rooms = L.rooms, named = typeof a.unde === 'string' && !['intrare', 'interior', 'toate'].includes(a.unde) ? rooms.filter((r) => VOCE.norm(r.name).includes(VOCE.norm(a.unde).split(' ')[0])) : null;
          for (const o of L.openings) {
            if ((o.type === 'door') !== isDoor || (isDoor && isGarage(o.style))) continue;
            const w = L.walls.find((x) => x.id === o.wall); if (!w) continue;
            const l = Math.hypot(w.x2 - w.x1, w.y2 - w.y1), px = w.x1 + (w.x2 - w.x1) * o.pos / l, py = w.y1 + (w.y2 - w.y1) * o.pos / l;
            const nx = -(w.y2 - w.y1) / l, ny = (w.x2 - w.x1) / l, o2 = w.t / 2 + 0.3;
            const inA = rooms.some((r) => inPoly(px + nx * o2, py + ny * o2, r.pts)), inB = rooms.some((r) => inPoly(px - nx * o2, py - ny * o2, r.pts));
            const ext = !(inA && inB);
            if (isDoor) {
              if (a.unde === 'intrare' && !ext) continue; if ((a.unde === 'interior' || !a.unde) && ext) continue;
              if (named && !named.some((r) => inPoly(px + nx * o2, py + ny * o2, r.pts) || inPoly(px - nx * o2, py - ny * o2, r.pts))) continue;
            }
            if (a.stil) { const d = STYLE_DEF[a.stil] || {}; o.style = a.stil; if (d.glass) o.glass = d.glass; }
            if (a.culoare && FRAME_COLORS[a.culoare]) o.frame = a.culoare;
            n++;
          }
        });
        if (n) done.push(`${t(isDoor ? 'Uși' : 'Ferestre')} (${n}): ${[a.stil && t(STYLE_NAMES[a.stil]), a.culoare && FRAME_COLORS[a.culoare] && t(FRAME_COLORS[a.culoare][0])].filter(Boolean).join(', ')}`);
      } else if (a.a === 'manere') {
        let n = 0, model = a.model;
        if (a.unde === 'bucatarie') {
          if (!model || !KIT_HANDLES[model]) model = a.culoare === 'negru' ? 'bara_neagra' : 'bara_inox';
          for (const L of P.levels) for (const it of L.items) if (BY_TYPE[it.type] && BY_TYPE[it.type].kitchen) { it.handle = model; n++; }
          if (n) done.push(`${t('Mânere bucătărie')}: ${t(KIT_HANDLES[model][0])}`);
        } else {
          if (!model || !HANDLES[model]) model = a.culoare === 'negru' ? 'negru' : a.culoare === 'alama' ? 'alama' : 'inox';
          for (const L of P.levels) for (const o of L.openings) if (o.type === 'door' && !isGarage(o.style)) { o.handle = model; n++; }
          if (n) done.push(`${t('Clanțe')}: ${t(HANDLES[model][0])}`);
        }
      } else if (a.a === 'pardoseala') {
        const tip = FLOORS[a.tip] ? a.tip : null; if (!tip) continue;
        const list = roomsNamed(a.camera); for (const { r } of list) r.floor = tip;
        if (list.length) done.push(`${t('Pardoseală')}: ${t(FLOORS[tip].name)}${a.camera ? ' (' + a.camera + ')' : ''}`);
      } else if (a.a === 'pereti') {
        if (a.fatada || !a.camera) { if (a.fatada) { P.env.wallColor = a.culoare; done.push(t('Fațada a fost revopsită')); continue; } }
        let n = 0; for (const { r, li } of roomsNamed(a.camera)) { const keep = P.cur; P.cur = li; for (const w of roomWalls(r)) { w.finish = 'vopsea'; w.color = a.culoare; n++; } P.cur = keep; }
        if (n) done.push(`${t('Pereți revopsiți')}${a.camera ? ' (' + a.camera + ')' : ''}`);
      } else if (a.a === 'acoperis') {
        if (a.tip) P.env.roof = a.tip; if (a.culoare) P.env.roofColor = a.culoare; if (a.invelitoare) P.env.roofCover = a.invelitoare;
        done.push(`${t('Acoperiș')}: ${[a.tip && t(voiceCtx().roofs.find(([k]) => k === a.tip)?.[1] || a.tip), a.invelitoare && t(a.invelitoare === 'tabla' ? 'tablă' : 'țiglă'), a.culoare && t('culoare nouă')].filter(Boolean).join(', ')}`);
      } else if (a.a === 'lumina') {
        if (a.ora != null) P.env.hour = Math.max(5, Math.min(23, a.ora)); if (a.lampi) P.env.lights = a.lampi;
        applyEnv(); done.push(`${t('Lumină')}: ${a.ora != null ? t('ora') + ' ' + a.ora : ''} ${a.lampi ? t(a.lampi === 'on' ? 'lămpi aprinse' : a.lampi === 'off' ? 'lămpi stinse' : 'lămpi automat') : ''}`);
      } else if (a.a === 'adauga') {
        const c = BY_TYPE[a.tip]; if (!c) continue;
        if (OUTDOOR(c)) { const [ox, oy] = outdoorSpot(c); addItem(a.tip, ox, oy, 0); done.push(`${t('Am adăugat')}: ${t(c.name)} (${t('în grădină, în spatele casei')})`); continue; }
        const EN = { baie: 'bath', bucatarie: 'kitchen', dormitor: 'bedroom', living: 'living', hol: 'hall' }, cam = a.camera && VOCE.norm(a.camera).split(' ')[0];
        const target = roomsNamed(a.camera)[0] || (cam && EN[cam] && roomsNamed(EN[cam])[0]) || { r: P.rooms[0], li: P.cur };
        if (!target.r) continue;
        const keep = P.cur; P.cur = target.li; const [cx, cy] = polyCenter(target.r.pts); addItem(a.tip, cx, cy, 0); P.cur = keep;
        done.push(`${t('Am adăugat')}: ${t(c.name)} (${target.r.name})`);
      } else if (a.a === 'sterge') {
        let n = 0; for (const L of P.levels) { const before = L.items.length; L.items = L.items.filter((it) => !(it.type === a.tip && (!a.camera || L.rooms.some((r) => VOCE.norm(r.name).includes(VOCE.norm(a.camera).split(' ')[0]) && inPoly(it.x, it.y, r.pts))))); n += before - L.items.length; }
        if (n) done.push(`${t('Am șters')}: ${t((BY_TYPE[a.tip] || {}).name || a.tip)} (${n})`);
      } else if (a.a === 'tapet') {
        const tip = WALL_FINISHES[a.tip] ? a.tip : 'tapet_in'; let n = 0;
        for (const { r, li } of roomsNamed(a.camera)) { const keep = P.cur; P.cur = li; for (const w of roomWalls(r)) { w.finish = tip; if (a.culoare) w.color = a.culoare; n++; } P.cur = keep; }
        if (n) done.push(`${t('Tapet')}: ${t(WALL_FINISHES[tip].name)}${a.camera ? ' (' + a.camera + ')' : ''}`);
      } else if (a.a === 'jaluzele') {
        let n = 0; for (const L of P.levels) for (const o of L.openings) if (o.type === 'window') { o.curtain = a.tip; if (a.culoare) o.curtainColor = a.culoare; n++; }
        if (n) done.push(`${t('Ferestre')} (${n}): ${t(CURTAINS[a.tip] || a.tip)}`);
      } else if (a.a === 'geam') {
        let n = 0; for (const L of P.levels) for (const o of L.openings) if (o.type === 'window') { o.glazing = a.tip; n++; }
        if (n) done.push(`${t('Geam')}: ${t((GLAZING[a.tip] || [a.tip])[0])} (${n})`);
      } else if (a.a === 'separa_bucataria') { const n = separaBucataria(); if (n) done.push(t('Bucătăria e separată de living')); }
      else if (a.a === 'instalatii') { setInst({ on: !!a.on }); done.push(t(a.on ? 'Instalațiile sunt la vedere' : 'Instalațiile sunt ascunse')); }
    } catch (e) { console.warn('voce', a, e); }
  }
  P.cur = cur;
  if (done.length && !(acts.length === 1 && acts[0].a === 'anuleaza')) { changed(); rebuild3D(); applyEnv(); }
  return done;
}
async function aiVoice(text) {
  let key = null, model = 'gemini-flash-latest';
  try { key = localStorage.getItem(PF_KEY); model = localStorage.getItem(PF_MODEL) || model; } catch (e) { }
  if (!key) return null;
  const ac = new AbortController(), to = setTimeout(() => ac.abort(), 60000);
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ contents: [{ parts: [{ text: VOCE.aiPrompt(text, voiceCtx()) }] }], generationConfig: { temperature: 0.1, responseMimeType: 'application/json' } }), signal: ac.signal,
  }).catch((e) => { throw e.name === 'AbortError' ? new Error(t('Gemini nu a răspuns în 60 de secunde.')) : e; }).finally(() => clearTimeout(to));
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error((j.error && j.error.message) || `HTTP ${r.status}`);
  const out = (((j.candidates || [])[0] || {}).content || {}).parts?.map((p) => p.text || '').join('') || '[]';
  const arr = JSON.parse(out.replace(/^```json|```$/g, '').trim()); return Array.isArray(arr) ? arr : [arr];
}
async function runVoice(text) {
  text = String(text || '').trim(); if (!text) return;
  const log = $('#voiceLog'), line = (h) => { log.insertAdjacentHTML('afterbegin', `<div style="margin:4px 0">${h}</div>`); };
  line(`🗣 <b>${esc(text)}</b>`);
  let acts = VOCE.parseCommand(text, voiceCtx()), how = 'local';
  const hasKey = (() => { try { return !!localStorage.getItem(PF_KEY); } catch (e) { return false; } })();
  if (hasKey) { try { const ai = await aiVoice(text); if (ai && ai.length) { acts = ai; how = 'ai'; } } catch (e) { line(`<span class="hint">${esc(t('AI nu a răspuns, folosesc varianta simplă'))}: ${esc(e.message)}</span>`); } }
  const done = acts.length ? applyVoice(acts) : [];
  if (done.length) { line(done.map((d) => `✅ ${esc(d)}`).join('<br>')); toast(done.join(' · '), 4000); speakBack(t('Gata') + '. ' + done.join('. ') + '.'); }
  else { speakBack(t('Nu am înțeles ce să schimb. Spune din nou, mai simplu.')); line(`🤔 ${esc(t('Nu am înțeles ce să schimb. Încearcă de exemplu: „pune gard din lamele spre vecini”, „bucătăria verde salvie”, „ușile pe role albe”, „acoperiș în patru ape cu țiglă”, „pardoseală linoleum în dormitor”, „seara cu lămpile aprinse”.'))}${how === 'local' && !hasKey ? '<br>' + esc(t('Pentru fraze mai libere, pune cheia Gemini la „Plan din poză”: atunci înțelege și AI-ul.')) : ''}`); }
}
let voiceRec = null;
// răspunsul vorbit: vocea Glas din Cadru Studio (voce/spune.js), altfel vocea browserului
const voiceReplyOn = () => { try { return localStorage.getItem('planora-voce-raspuns') !== '0'; } catch (e) { return true; } };
let glasSpune = null;
async function speakBack(text) {
  if (!voiceReplyOn()) return;
  const lang = document.documentElement.lang || 'ro';
  try { glasSpune = glasSpune || await import('../../voce/spune.js'); await glasSpune.spune(text, { lang }); }
  catch (e) { try { const u = new SpeechSynthesisUtterance(text); u.lang = lang; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e2) {} }
}
function stopSpeaking() { try { glasSpune && glasSpune.opreste(); speechSynthesis.cancel(); } catch (e) {} }
function startVoice() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { toast(t('Browserul nu are recunoaștere vocală. Scrie comanda în căsuță (sau folosește Chrome).'), 5000); $('#voiceText').focus(); return; }
  if (voiceRec) { voiceRec.stop(); return; }
  stopSpeaking(); // să nu se audă pe sine
  const rec = new SR(); voiceRec = rec;
  rec.lang = { ro: 'ro-RO', en: 'en-US', ru: 'ru-RU', fr: 'fr-FR', de: 'de-DE' }[LANG] || 'ro-RO'; rec.interimResults = true; rec.maxAlternatives = 1;
  $('#voiceMic').classList.add('on'); $('#voiceMic').textContent = '⏺ ' + t('Ascult… (atinge ca să oprești)');
  rec.onresult = (e) => { let fin = '', tmp = ''; for (const r of e.results) (r.isFinal ? (fin += r[0].transcript) : (tmp += r[0].transcript)); $('#voiceText').value = fin || tmp; if (fin) runVoice(fin); };
  rec.onerror = (e) => { if (e.error !== 'no-speech' && e.error !== 'aborted') toast(t('Microfonul nu merge') + ': ' + e.error, 4000); };
  rec.onend = () => { voiceRec = null; $('#voiceMic').classList.remove('on'); $('#voiceMic').textContent = '🎤 ' + t('Vorbește'); };
  try { rec.start(); } catch (e) { rec.onend(); }
}

// ---------- produse din magazinele din Olanda, Moldova și România: le alegi și le pui direct în casă ----------
const shopState = { tara: 'toate', cat: 'tapet' };
function renderShops() {
  const list = PRODUCTS.filter((p) => p.cat === shopState.cat && (shopState.tara === 'toate' || SHOPS[p.shop][1] === shopState.tara));
  const selRoom = sel && sel.kind === 'room' ? P.rooms.find((r) => r.id === sel.id) : null, selWin = sel && sel.kind === 'opening' ? P.openings.find((o) => o.id === sel.id) : null;
  const where = selRoom ? `${t('în camera selectată')}: <b>${esc(selRoom.name)}</b>` : selWin ? t('pe fereastra selectată') : t('Selectează întâi o cameră (sau o fereastră) pe plan; altfel se pune peste tot / în prima cameră.');
  $('#shopBody').innerHTML = `<div class="row" style="flex-wrap:wrap;gap:6px;margin-bottom:8px">${[['toate', '🌍 Toate'], ['NL', '🇳🇱 Olanda'], ['MD', '🇲🇩 Moldova'], ['RO', '🇷🇴 România']].map(([v, n]) => `<button class="chip ${shopState.tara === v ? 'on' : ''}" data-tara="${v}">${esc(t(n))}</button>`).join('')}</div>
    <div class="gal" style="margin-bottom:8px">${SHOP_CATS.map(([v, n]) => `<button data-scat="${v}" class="${shopState.cat === v ? 'on' : ''}">${esc(t(n))}</button>`).join('')}</div>
    <p class="hint" style="margin:4px 0 8px">${where} · ${esc(t('verificat la'))} ${esc(CHECKED_SHOPS)}; ${esc(t('prețurile se pot schimba'))}</p>
    ${list.length ? list.map((p, i) => { const [sn, tara] = SHOPS[p.shop]; return `<div class="card" style="background:#f6f7f9;border-radius:10px;padding:10px;margin:6px 0">
      <b>${esc(t(p.name))}</b><br><span class="hint">${({ NL: '🇳🇱', MD: '🇲🇩', RO: '🇷🇴' })[tara]} ${esc(sn)} · ${esc(t(p.pret))}</span>
      <p style="margin:6px 0">${esc(t(p.det))}</p>
      <div class="row" style="gap:8px;flex-wrap:wrap">${p.aplica ? `<button class="btn primary" data-shopuse="${PRODUCTS.indexOf(p)}">✨ ${esc(t('Pune în casă'))}</button>` : ''}<a class="btn" href="${esc(p.link)}" target="_blank" rel="noopener">${esc(t('Vezi la'))} ${esc(sn)}</a></div></div>`; }).join('') : `<p class="hint">${esc(t('Nu am încă produse din această țară la categoria asta.'))}</p>`}`;
  $$('#shopBody [data-tara]').forEach((b) => b.addEventListener('click', () => { shopState.tara = b.dataset.tara; renderShops(); }));
  $$('#shopBody [data-scat]').forEach((b) => b.addEventListener('click', () => { shopState.cat = b.dataset.scat; renderShops(); }));
  $$('#shopBody [data-shopuse]').forEach((b) => b.addEventListener('click', () => { const msg = useProduct(PRODUCTS[+b.dataset.shopuse], selRoom, selWin); toast(msg, 4000); renderShops(); }));
}
function useProduct(p, room, win) {
  const a = p.aplica, rooms = room ? [room] : P.rooms;
  if (a.finish) { let n = 0; for (const r of rooms) for (const w of roomWalls(r)) { w.finish = a.finish; if (a.color) w.color = a.color; n++; } changed(); return `${t('Tapetul e pus')}: ${t(p.name)} (${room ? room.name : t('toate camerele')})`; }
  if (a.curtain) { const ws = win && win.type === 'window' ? [win] : P.openings.filter((o) => o.type === 'window'); for (const o of ws) { o.curtain = a.curtain; if (a.curtainColor) o.curtainColor = a.curtainColor; } changed(); return `${t(p.name)}: ${ws.length} ${t('ferestre')}`; }
  if (a.glazing) { let n = 0; for (const L of P.levels) for (const o of L.openings) if (o.type === 'window') { o.glazing = a.glazing; n++; } changed(); return `${t(p.name)}: ${n} ${t('ferestre')}`; }
  if (a.door) return applyVoice([{ a: 'usi', stil: a.door, unde: 'interior' }]).join(' · ') || t('Nu am găsit uși de interior.');
  if (a.handle) return applyVoice([{ a: 'manere', model: a.handle, unde: 'usi' }]).join(' · ');
  if (a.floor) { for (const r of rooms) r.floor = a.floor; changed(); return `${t('Pardoseală')}: ${t(p.name)}`; }
  if (a.lights) { P.env.lights = a.lights; if (P.env.hour < 18) P.env.hour = 19.5; applyEnv(); changed(); return t('Lămpile sunt aprinse (seara), ca să vezi lumina caldă.'); }
  if (a.item) {
    if (OUTDOOR(BY_TYPE[a.item])) { // obiect de grădină: în spatele casei, la 2,5 m de perete, unul lângă altul
      const [x, y] = outdoorSpot(BY_TYPE[a.item]);
      const it = addItem(a.item, x, y, 0); if (it && a.size) Object.assign(it, a.size); if (it && a.color) it.color = a.color;
      changed(); return `${t(p.name)}: ${t('în grădină, în spatele casei')}`;
    }
    const pref = { hol: /hol|hall|intrare|entr|antre/, smart: /hol|hall|intrare|living/, electrice: /hol|hall|debara|tehnic|garaj|garage/, bricolaj: /garaj|garage|atelier|debara|tehnic/, mobila: /living|dormitor|bedroom|sufrag/, decor: /living|sufrag|dormitor/, solare: /garaj|garage|tehnic|debara/, saune: /baie|bath|sauna|spa|subsol/, baie: /baie|bath|wc/, dus: /baie|bath/, spalat: /baie|bath|spalat|debara/, chiuvete: /bucat|kitchen/, dulapuri: /dormitor|hol|bedroom|dressing/, dining: /bucat|living|dining|sufrag|kitchen/ }[p.cat];
    const fits = (x) => !pref || pref.test(VOCE.norm(x.name));
    const r = (room && fits(room) ? room : null) || P.rooms.find(fits) || room || P.rooms[0]; if (!r) return t('Desenează întâi o cameră.');
    const [cx, cy] = polyCenter(r.pts), def = BY_TYPE[a.item];
    const it = addItem(a.item, cx, cy, 0); if (it && a.color) it.color = a.color; if (it && a.size) Object.assign(it, a.size); if (it && a.variant) it.variant = a.variant;
    if (a.chairs && def) { const sx = def.w / 2 + 0.3, sy = def.d / 2 + 0.3; for (const [dx, dy, rot] of [[-def.w / 4, -sy, 180], [def.w / 4, -sy, 180], [-def.w / 4, sy, 0], [def.w / 4, sy, 0]]) addItem(a.chairs, cx + dx, cy + dy, rot); void sx; }
    if (a.also && BY_TYPE[a.also]) addItem(a.also, cx + 0.6, cy, 0);
    changed(); return `${t('Am pus')}: ${t(p.name)} (${r.name}). ${t('Trage-l pe plan unde vrei.')}`;
  }
  return '';
}
$('#shopBtn').addEventListener('click', () => { renderShops(); openModal('#mShop'); });

$('#voiceBtn').addEventListener('click', () => { openModal('#mVoice'); });
$('#voiceReply').checked = voiceReplyOn();
$('#voiceReply').addEventListener('change', (e) => { try { localStorage.setItem('planora-voce-raspuns', e.target.checked ? '1' : '0'); } catch (er) {} if (!e.target.checked) stopSpeaking(); });
$('#voiceMic').addEventListener('click', startVoice);
$('#voiceGo').addEventListener('click', () => runVoice($('#voiceText').value));
$('#voiceText').addEventListener('keydown', (e) => { if (e.key === 'Enter') runVoice($('#voiceText').value); });

$('#instBtn').addEventListener('click', () => { const on = !instState().on; setInst({ on }); if (on) { renderInst(); openModal('#mInst'); } commit(); });
$('#doorBtn').addEventListener('click', () => { setInst({ doors: !instState().doors }); renderInst(); openModal('#mInst'); });
$('#cutBtn').addEventListener('click', () => { P.env.cutaway = !P.env.cutaway; $('#cutBtn').classList.toggle('on', P.env.cutaway); changed(); });

// ================= Panoul de proprietăți =================
const props = $('#props');
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function num(label, key, val, step = 0.05, min = 0, max = 50, unit = 'm') {
  return `<div class="field"><label>${label}</label><input type="number" data-k="${key}" value="${+(+val).toFixed(3)}" step="${step}" min="${min}" max="${max}" title="${unit}"></div>`;
}

function colorRow(label, key, val, presets) {
  return `<div class="field"><label>${label}</label><div class="colrow"><input type="color" data-k="${key}" value="${val}">${presets ? `<div class="swatches">${presets}</div>` : ''}</div></div>`;
}
function finishButtons(cur, attr) {
  return `<div class="finishes">${Object.entries(WALL_FINISHES).map(([id, f]) => `<button ${attr}="${id}" class="${cur === id ? 'on' : ''}"><canvas data-fprev="${id}"></canvas>${t(f.name)}</button>`).join('')}</div>`;
}
const ACC = {};
function renderProps() {
  const s = sel && findSel();
  if (!s) return renderEnvPanel();
  let h = '';
  if (sel.kind === 'item') {
    const it = s, c = BY_TYPE[it.type];
    const fam = familyOf(it.type), lk = KITCHEN_TYPES.includes(it.type) ? ['k', KITCHENS] : BATH_TYPES.includes(it.type) ? ['b', BATHS] : BEDROOM_TYPES.includes(it.type) ? ['d', BEDROOMS] : null;
    const acc = (id, title, body, open) => `<details class="acc" data-acc="${id}" ${(ACC[id] ?? open) ? 'open' : ''}><summary>${title}</summary><div class="acc-b">${body}</div></details>`;
    h += `<div class="obj-head"><span class="em">${c.icon}</span><div><b>${esc(t(c.name))}</b><small>${esc(t(c.cat))} · ${it.w.toFixed(2)} × ${it.d.toFixed(2)} m</small></div></div>`;
    if (lk) h += acc('lay', `⭐ ${t('Altă variantă pentru toată camera')}`, `<p class="hint" style="margin-top:0">${t('Înlocuiește tot aranjamentul din cameră cu altul gata făcut.')}</p><div class="gal">${lk[1].map((L) => `<button data-itemlay="${lk[0]}:${L.id}">${esc(t(L.name))} <small>${esc(L.size)}</small></button>`).join('')}</div>`, true);
    if (fam) h += acc('model', `🔄 ${t('Schimbă modelul')}`, `<p class="hint" style="margin-top:0">${esc(t(fam[0]))}: ${t('apeși pe un model și îl înlocuiește pe loc, în același loc din casă.')}</p><div class="gal">${fam[1].filter((ty) => BY_TYPE[ty]).map((ty) => `<button data-swap="${ty}" class="${ty === it.type ? 'on' : ''}"><span>${BY_TYPE[ty].icon}</span>${esc(t(BY_TYPE[ty].name))}</button>`).join('')}</div>`, true);
    h += acc('col', `🎨 ${t('Culori și design')}`, `
      ${colorRow(t(c.c1n || 'Culoare'), 'color', it.color)}
      ${c.c2 ? colorRow(t(c.c2n || 'Culoare 2'), 'color2', it.color2 || c.c2) : ''}
      ${c.kitchen ? `<h3 style="margin-top:12px">${t('Palete pentru bucătărie')}</h3><div class="palettes">${KITCHEN_PALETTES.map(([f, b2, n], i) => `<button data-pal="${i}" title="${t(n)}"><span style="background:${f}"></span><span style="background:${b2}"></span></button>`).join('')}</div>
        <label class="chk"><input type="checkbox" id="palAll" checked> ${t('Aplică la toată bucătăria')}</label>` : ''}
      ${c.kitchen || ['dulap', 'comoda_tv', 'noptiera', 'mobila_birou', 'birou_mare'].includes(it.type) ? `<h3 style="margin-top:12px">${t('Mânere')}</h3><div class="gal">${Object.entries(KIT_HANDLES).map(([id, [n]]) => `<button data-set="handle" data-val="${id}" class="${(it.handle || 'bara_inox') === id ? 'on' : ''}">${esc(t(n))}</button>`).join('')}</div>${c.kitchen ? `<label class="chk"><input type="checkbox" id="handleAll" checked> ${t('Aplică la toată bucătăria')}</label>` : ''}` : ''}`, true);
    h += acc('dim', `📐 ${t('Dimensiuni și poziție')}`, `
      ${num(t('Lățime'), 'w', it.w, 0.05, 0.05)}${num(t('Adâncime'), 'd', it.d, 0.05, 0.02)}${num(t('Înălțime'), 'h', it.h, 0.05, 0.01)}
      ${num(t('De la podea'), 'elev', it.elev || 0, 0.05, 0, 5)}
      <div class="field"><label>${t('Rotire')}</label><input type="range" data-k="rot" min="0" max="359" step="1" value="${it.rot}"></div>`, false);
    if (it.h > 0.06 && (it.elev || 0) < 1.2) h += acc('fit', `📏 ${t('Încape?')}`, fitPanel(it), /^canapea|^pat|^dulap|^masa/.test(it.type));
    if (SHOP.magazine.length) h += acc('shop', `🛒 ${t('Unde găsești ceva asemănător')}`, `<div class="gal">${SHOP.magazine.map((m) => `<a class="btn sm" target="_blank" rel="noopener" href="${esc(m.cauta ? m.cauta.replace('{q}', encodeURIComponent(c.name)) : m.url)}" title="${esc(t(m.ce || ''))}">${m.tara === 'MD' ? '🇲🇩' : '🇳🇱'} ${esc(t(m.nume))}</a>`).join('')}</div><p class="hint">${t('Prețurile le vezi pe site-ul magazinului (se schimbă des).')}</p>`, false);
    h += `<div class="obj-actions"><button class="btn" data-act="rot90">⟳ 90°</button><button class="btn" data-act="dup">${t('Dublează')}</button><button class="btn danger" data-act="del">${t('Șterge')}</button></div>`;
  } else if (sel.kind === 'wall') {
    const w = s, ext = isExterior(w);
    h += `<div class="sec"><h3>${t('Perete')} · ${ext ? t('exterior') : t('interior')}</h3>
      ${num(t('Lungime'), 'len', wallLen(w), 0.05, 0.1)}${num(t('Grosime'), 't', w.t, 0.01, 0.05, 1)}${num(t('Înălțime'), 'h', w.h, 0.05, 0.5, 8)}
      <div class="row" style="margin-top:0">${[0.1, 0.15, 0.25, 0.3, 0.4].map((v) => `<button class="btn sm" data-thick="${v}">${Math.round(v * 100)} cm</button>`).join('')}</div>
      <h3 style="margin-top:14px">${t('Finisaj')}</h3>${finishButtons(w.finish || P.env.finish, 'data-wfin')}
      ${exteriorSide(w) ? `<h3 style="margin-top:14px">${t('Fațadă (doar afară)')}</h3><div class="row" style="margin:0 0 6px"><button class="btn${w.facade ? '' : ' on'}" data-wfac="">${t('La fel ca înăuntru')}</button></div>${finishButtons(w.facade || '', 'data-wfac')}` : ''}
      ${colorRow(t('Culoare'), 'color', w.color || P.env.wallColor, WALL_COLORS.map(([c, n]) => `<button class="sw ${((w.color || P.env.wallColor) === c) ? 'on' : ''}" style="background:${c}" title="${t(n)}" data-wc="${c}"></button>`).join(''))}
      <p class="hint">${t('Culoarea colorează vopseaua și faianța. Cărămida, piatra, lemnul și betonul au culoarea lor.')}</p>
      <h3 style="margin-top:14px">${t('Adaugă în perete')}</h3>
      <div class="row" style="margin-top:0">${[['window', '🪟', 'Fereastră'], ['door', '🚪', 'Ușă'], ['door2', '🚪🚪', 'Ușă dublă'], ['slide', '↔', 'Ușă glisantă'], ['balcony', '🌇', 'Ușă de balcon'], ['glasswall', '🔲', 'Perete de sticlă'], ['garage', '🚗', 'Ușă de garaj']].map(([k, i, n]) => `<button class="btn sm" data-act="${k}">${i} ${t(n)}</button>`).join('')}</div>
      <p class="hint">${t('Se pune în primul loc liber de pe perete; apoi o tragi unde vrei și îi scrii lățimea și înălțimea.')}</p>
      <div class="row"><button class="btn" data-act="wallreset">${t('Ca restul casei')}</button><button class="btn danger" data-act="del">${t('Șterge')}</button></div>
      <p class="hint">${t('Trage de cercurile de la capete ca să muți colțurile.')}</p></div>`;
  } else if (sel.kind === 'opening') {
    const o = s, styles = o.type === 'door' ? DOOR_STYLES : WINDOW_STYLES, groups = o.type === 'door' ? DOOR_GROUPS : [['Modele de ferestre', WINDOW_STYLES]];
    h += `<div class="sec"><h3>${t(STYLE_NAMES[o.style || (o.type === 'door' ? 'simpla' : 'normala')])}</h3>
      ${groups.map(([gn, list]) => `<h3 style="margin-top:10px">${t(gn)}</h3><div class="gal">${list.map((st) => `<button data-style="${st}" class="${(o.style || styles[0]) === st ? 'on' : ''}">${esc(t(STYLE_NAMES[st]))}</button>`).join('')}</div>`).join('')}
      <div class="field"><label>${t('Model')}</label><select data-k="style">${styles.map((st) => `<option value="${st}" ${(o.style || styles[0]) === st ? 'selected' : ''}>${t(STYLE_NAMES[st])}</option>`).join('')}</select></div>
      ${o.type === 'door' && DOOR_SHOP[o.style] ? doorShopInfo(o) : ''}
      ${num(t('Lățime'), 'w', o.w, 0.05, 0.3, 6)}${num(t('Înălțime'), 'h', o.h, 0.05, 0.3, 4)}${num(t('Parapet'), 'sill', o.sill, 0.05, 0, 3)}${num(t('Poziție'), 'pos', o.pos, 0.05, 0, 50)}
      ${o.type === 'door' && !isGarage(o.style) && !ENTRANCE_STYLES.includes(o.style) ? `<h3 style="margin-top:12px">${t('Mâner ușă')}</h3><div class="gal">${Object.entries(HANDLES).map(([id, [n]]) => `<button data-set="handle" data-val="${id}" class="${(o.handle || 'inox') === id ? 'on' : ''}">${esc(t(n))}</button>`).join('')}</div>` : ''}
      ${o.type === 'door' ? `<h3 style="margin-top:12px">${t(isGarage(o.style) ? 'Culoare poartă garaj' : 'Culoare ușă')}</h3><div class="sws">${Object.entries(FRAME_COLORS).map(([id, [n, hx]]) => `<button class="sw ${(o.frame || (isGarage(o.style) ? 'antracit' : ENTRANCE_STYLES.includes(o.style) ? 'negru' : 'alb')) === id ? 'on' : ''}" style="background:${hx}" title="${esc(t(n))}" data-set="frame" data-val="${id}"></button>`).join('')}</div>` : ''}
      ${o.type === 'window' ? `<h3 style="margin-top:12px">${t('Tip de geam')}</h3><div class="gal">${Object.entries(GLAZING).map(([id, [n, u]]) => `<button data-set="glazing" data-val="${id}" class="${(o.glazing || 'hrpp') === id ? 'on' : ''}" title="${esc(t(u))}">${esc(t(n))}</button>`).join('')}</div><p class="hint" style="margin:4px 0">${esc(t((GLAZING[o.glazing || 'hrpp'] || GLAZING.hrpp)[1]))}</p>` : ''}
      ${o.type === 'window' ? `<h3 style="margin-top:12px">${t('Tâmplărie')}</h3><div class="sws">${Object.entries(FRAME_COLORS).map(([id, [n, hx]]) => `<button class="sw ${(o.frame || 'alb') === id ? 'on' : ''}" style="background:${hx}" title="${esc(t(n))}" data-set="frame" data-val="${id}"></button>`).join('')}</div>
      <h3 style="margin-top:12px">${t('Perdele și jaluzele')}</h3><div class="gal">${Object.entries(CURTAINS).map(([id, n]) => `<button data-set="curtain" data-val="${id}" class="${(o.curtain || 'none') === id ? 'on' : ''}">${esc(t(n))}</button>`).join('')}</div>
      ${['draperie', 'roleta'].includes(o.curtain) ? `<div class="sws" style="margin-top:6px">${['#cfc3ae', '#e9e2d4', '#8a9a86', '#b4704a', '#3a3d42', '#6d2e34', '#2f5560'].map((hx) => `<button class="sw ${o.curtainColor === hx ? 'on' : ''}" style="background:${hx}" data-set="curtainColor" data-val="${hx}"></button>`).join('')}</div>` : ''}
      <h3 style="margin-top:12px">${t('Scurgerea apei')}</h3>
      <div class="field"><label>${t('Glaf exterior')}</label><select data-k="glaf">${Object.entries(GLAF_TYPES).map(([id, [n]]) => `<option value="${id}" ${(o.glaf || 'antracit') === id ? 'selected' : ''}>${t(n)}</option>`).join('')}</select></div>
      ${num(t('Ieșire glaf'), 'glafOut', o.glafOut != null ? o.glafOut : 0.05, 0.01, 0.02, 0.15)}
      <p class="hint">${t('Glaful iese în afara fațadei și are lăcrimar, ca apa de ploaie să picure departe de perete. În interior se pune pervazul.')}</p>` : ''}
      <div class="row"><button class="btn danger" data-act="del">${t('Șterge')}</button></div></div>`;
  } else if (sel.kind === 'room') {
    const rm = s;
    h += `<div class="sec"><h3>${t('Cameră')}</h3>
      <div class="field"><label>${t('Nume')}</label><input type="text" data-k="name" value="${esc(rm.name)}"></div>
      <div class="stat"><span>${t('Suprafață')}</span><b>${fmt(polyArea(rm.pts), 2)} m²</b></div>
      <h3 style="margin-top:12px">${t('Pardoseală')}</h3>
      <div class="floors">${Object.entries(FLOORS).map(([id, f]) => `<button data-floor="${id}" class="${rm.floor === id ? 'on' : ''}"><canvas data-prev="${id}"></canvas>${t(f.name)}</button>`).join('')}</div>
      ${(() => { const bb = roomInner(rm), W = bb[2] - bb[0], D = bb[3] - bb[1]; const gal = (kind, list) => list.map((L) => { const ok = (W >= L.minW - 0.05 && D >= L.minD - 0.05) || (D >= L.minW - 0.05 && W >= L.minD - 0.05); return `<button data-layout="${kind}:${L.id}" class="${ok ? '' : 'dim'}" title="${esc(t(L.note))}"><b>${esc(t(L.name))}</b><br><small>${esc(L.size)}${ok ? '' : ' · ' + t('prea mică')}</small></button>`; }).join(''); return `<h3 style="margin-top:12px">${t('Aranjează bucătăria')}</h3><p class="hint" style="margin-top:0">${t('Camera are')} ${fmt(W, 2)} × ${fmt(D, 2)} m. ${t('Alege un aranjament — mobila se pune singură, apoi o poți schimba bucată cu bucată.')}</p><div class="gal">${gal('k', KITCHENS)}</div><h3 style="margin-top:12px">${t('Aranjează baia')}</h3><div class="gal">${gal('b', BATHS)}</div><h3 style="margin-top:12px">${t('Aranjează dormitorul')}</h3><div class="gal">${gal('d', BEDROOMS)}</div>`; })()}
      <h3 style="margin-top:12px">${t('Pereții camerei')}</h3>
      <p class="hint" style="margin-top:0">${t('Aplică un finisaj pe toți pereții acestei camere (de exemplu faianță în baie).')}</p>
      ${finishButtons('', 'data-rfin')}
      ${colorRow(t('Culoare pereți'), 'roomcolor', P.env.wallColor)}
      ${SHOP.faianta.length ? `<h3 style="margin-top:12px">${t('Faianță din magazin')}</h3><div class="sws">${SHOP.faianta.map(([hx, n]) => `<button class="sw" style="background:${hx}" title="${esc(t(n))}" data-rtile="${hx}"></button>`).join('')}</div>` : ''}
      ${SHOP.pereti.length ? `<h3 style="margin-top:12px">${t('Vopsea din magazin')}</h3><div class="sws">${SHOP.pereti.map(([hx, n]) => `<button class="sw" style="background:${hx}" title="${esc(t(n))}" data-rpaint="${hx}"></button>`).join('')}</div>` : ''}
      <div class="row"><button class="btn danger" data-act="del">${t('Șterge camera')}</button></div></div>`;
  } else if (sel.kind === 'label') {
    const l = s;
    h += `<div class="sec"><h3>${t('Etichetă')}</h3>
      <div class="field"><label>${t('Text')}</label><input type="text" data-k="text" value="${esc(l.text)}"></div>
      ${num(t('Mărime'), 'size', l.size || 14, 1, 9, 40, 'px')}
      <div class="row"><button class="btn danger" data-act="del">${t('Șterge')}</button></div></div>`;
  } else if (sel.kind === 'path') {
    const pa = s, len = pa.pts.reduce((a, p, i) => i ? a + dist(...pa.pts[i - 1], ...p) : 0, 0);
    h += `<div class="sec"><h3>🟫 ${t('Alee')}</h3>
      <div class="field"><label>${t('Material')}</label><select data-k="mat">${Object.entries(PATH_MATS).map(([id, m]) => `<option value="${id}" ${pa.mat === id ? 'selected' : ''}>${t(m.name)}</option>`).join('')}</select></div>
      ${num(t('Lățime'), 'w', pa.w, 0.05, 0.4, 6)}
      <div class="stat"><span>${t('Lungime')}</span><b>${fmt(len, 2)} m</b></div><div class="stat"><span>${t('Suprafață')}</span><b>${fmt(len * pa.w, 2)} m²</b></div>
      <div class="row"><button class="btn danger" data-act="del">${t('Șterge')}</button></div></div>`;
  } else if (sel.kind === 'zone') {
    const z = s;
    h += `<div class="sec"><h3>🌱 ${t('Zonă de grădină')}</h3>
      <div class="field"><label>${t('Tip')}</label><select data-k="type">${Object.entries(ZONE_TYPES).map(([id, m]) => `<option value="${id}" ${z.type === id ? 'selected' : ''}>${t(m.name)}</option>`).join('')}</select></div>
      <div class="stat"><span>${t('Suprafață')}</span><b>${fmt(polyArea(z.pts), 2)} m²</b></div>
      <div class="row"><button class="btn danger" data-act="del">${t('Șterge')}</button></div></div>`;
  } else if (sel.kind === 'dim') {
    const d = s;
    h += `<div class="sec"><h3>${t('Cotă')}</h3><div class="stat"><span>${t('Lungime')}</span><b>${fmt(dist(d.x1, d.y1, d.x2, d.y2), 2)} m</b></div>
      <div class="row"><button class="btn danger" data-act="del">${t('Șterge')}</button></div></div>`;
  }
  props.innerHTML = h + envHTML(true);
  bindProps(s);
  drawFloorPreviews();
}

const GUTTER_COLORS = [['#6b6e72', 'Gri'], ['#eeeeec', 'Alb'], ['#5b4030', 'Maro'], ['#3a3d42', 'Antracit'], ['#b87333', 'Cupru']];
function levelsHTML() {
  const L = P.levels[P.cur];
  return `<div class="sec"><h3>🏢 ${t('Niveluri')}</h3>
    <div class="lvls">${P.levels.map((x, i) => `<button class="chip ${i === P.cur ? 'on' : ''}" data-lvl="${i}">${esc(x.name)}</button>`).join('')}</div>
    <div class="field"><label>${t('Nume nivel')}</label><input type="text" id="lvlName" value="${esc(L.name)}"></div>
    <div class="stat"><span>${t('Cota pardoselii')}</span><b>+${fmt(levelElev(P.cur), 2)} m</b></div>
    <div class="stat"><span>${t('Înălțime nivel')}</span><b>${fmt(levelTop(L), 2)} m</b></div>
    <div class="row"><button class="btn primary" data-act="lvlAdd">＋ ${t('Adaugă nivel deasupra')}</button>${P.levels.length > 1 ? `<button class="btn danger" data-act="lvlDel">${t('Șterge nivelul')}</button>` : ''}</div>
    <p class="hint">${t('Nivelul nou copiază pereții, ferestrele și camerele de dedesubt; ușile de la intrare devin ferestre. Scările urcă singure până la nivelul de deasupra.')}</p></div>`;
}
function envHTML(collapsed) {
  const e = P.env, hh = Math.floor(e.hour), mm = Math.round((e.hour - hh) * 60);
  const roofOpts = [['fara', 'Fără acoperiș'], ['doua_ape', 'În două ape'], ['patru_ape', 'În patru ape'], ['patru_ape_jos', 'În patru ape, jos, cu streașină lată'], ['plat', 'Terasă (plat)'], ['plat_streasina', 'Plat cu streașină lată și LED'], ['doua_ape_modern', 'În două ape, modern, fără streașină'], ['o_apa', 'Într-o apă (modern)']];
  const roofCols = [['#a4553a', 'Teracotă'], ['#3d4045', 'Antracit'], ['#6b4a3a', 'Maro'], ['#4d6650', 'Verde'], ['#8a8f96', 'Gri']];
  return `<div class="sec"><h3>${t('Lumină și ambient')}</h3>
    <div class="field"><label>${t('Ora zilei')} <b id="hourLbl">${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}</b></label><input type="range" data-env="hour" min="5" max="22" step="0.25" value="${e.hour}"></div>
    <div class="field"><label>${t('Orientare nord')}</label><input type="range" data-env="north" min="0" max="359" step="1" value="${e.north}"></div>
    <div class="field"><label>${t('Expunere')}</label><input type="range" data-env="exposure" min="0.4" max="2" step="0.05" value="${e.exposure}"></div>
    <div class="field"><label>${t('Lămpi')}</label><select data-env="lights"><option value="auto" ${e.lights === 'auto' ? 'selected' : ''}>${t('Automat (seara)')}</option><option value="on" ${e.lights === 'on' ? 'selected' : ''}>${t('Aprinse')}</option><option value="off" ${e.lights === 'off' ? 'selected' : ''}>${t('Stinse')}</option></select></div>
    <div class="field"><label>${t('Tavan mereu')}</label><input type="checkbox" data-env="ceiling" ${e.ceiling ? 'checked' : ''} style="justify-self:start"></div>
    <div class="field"><label>${t('Culori vii')}</label><input type="checkbox" data-env="vivid" ${e.vivid !== false ? 'checked' : ''} style="justify-self:start"></div>
    <div class="field"><label>${t('Iarbă 3D')}</label><input type="checkbox" data-env="grass3d" ${e.grass3d !== false ? 'checked' : ''} style="justify-self:start"></div>
  </div>
  <div class="sec"><h3>${t('Acoperiș')}</h3>
    <div class="field"><label>${t('Tip')}</label><select data-env="roof">${roofOpts.map(([v, n]) => `<option value="${v}" ${e.roof === v ? 'selected' : ''}>${t(n)}</option>`).join('')}</select></div>
    <div class="field"><label>${t('Țiglă')}</label><div class="swatches">${roofCols.map(([c, n]) => `<button class="sw ${e.roofColor === c ? 'on' : ''}" style="background:${c}" title="${t(n)}" data-roofc="${c}"></button>`).join('')}</div></div>
    <div class="field"><label>${t('Învelitoare')}</label><select data-env="roofCover">${[['tigla', 'Țiglă'], ['tabla', 'Tablă fălțuită'], ['sindrila', 'Șindrilă bituminoasă']].map(([v, n]) => `<option value="${v}" ${(e.roofCover || 'tigla') === v ? 'selected' : ''}>${t(n)}</option>`).join('')}</select></div>
    <div class="field"><label>${t('Jgheaburi și burlane')}</label><input type="checkbox" data-env="gutters" ${e.gutters ? 'checked' : ''} style="justify-self:start"></div>
    ${e.gutters ? `<div class="field"><label>${t('Culoare')}</label><div class="swatches">${GUTTER_COLORS.map(([c, n]) => `<button class="sw ${e.gutterColor === c ? 'on' : ''}" style="background:${c}" title="${t(n)}" data-gutc="${c}"></button>`).join('')}</div></div>` : ''}
    <p class="hint">${t('Acoperișul este pus pe ultimul nivel. Jgheaburile duc apa la burlanele din colțuri.')}</p>
  </div>
  <div class="sec"><h3>${t('Decor de fațadă')}</h3>
    <div class="field"><label>${t('Soclu din piatră')}</label><input type="checkbox" data-env="soclu" ${e.soclu ? 'checked' : ''} style="justify-self:start"></div>
    <div class="field"><label>${t('Ancadramente la ferestre')}</label><input type="checkbox" data-env="ancadrament" ${e.ancadrament ? 'checked' : ''} style="justify-self:start"></div>
    <div class="field"><label>${t('Brâu sub streașină')}</label><input type="checkbox" data-env="brau" ${e.brau ? 'checked' : ''} style="justify-self:start"></div>
    <div class="field"><label>${t('Streașini între etaje (lemn și LED)')}</label><input type="checkbox" data-env="cornisa" ${e.cornisa ? 'checked' : ''} style="justify-self:start"></div>
  </div>
  ${collapsed ? '' : `<div class="sec"><h3>${t('Pereții casei')}</h3>
    ${finishButtons(e.finish, 'data-envfin')}
    ${colorRow(t('Culoare'), 'envcolor', e.wallColor, WALL_COLORS.map(([c, n]) => `<button class="sw ${e.wallColor === c ? 'on' : ''}" style="background:${c}" title="${t(n)}" data-envwc="${c}"></button>`).join(''))}
  </div>` + materialsHTML()}`;
}

// ---------- structura și calculul materialelor ----------
function inAnyRoom(x, y) { return P.rooms.some((r) => inPoly(x, y, r.pts)); }
function isExterior(w) {
  const L = wallLen(w); if (L < 0.01) return true;
  const nx = -(w.y2 - w.y1) / L, ny = (w.x2 - w.x1) / L, mx = (w.x1 + w.x2) / 2, my = (w.y1 + w.y2) / 2, o = w.t / 2 + 0.2;
  return !(inAnyRoom(mx + nx * o, my + ny * o) && inAnyRoom(mx - nx * o, my - ny * o));
}
// straturile peretelui exterior, de la interior spre exterior: cele modificate de om sau cele propuse din structură + izolație
function insulThickSel() { const e = P.env; return (INSULATIONS[e.insul] || INSULATIONS.fara).l ? (parseFloat(e.insulT) || 0) : 0; }
function curLayers() {
  const L = P.env.layers;
  if (Array.isArray(L) && L.length && L.some((x) => x.m === 'core') && L.every((x) => (x.m === 'core' || LAYER_MATS[x.m]) && x.t > 0)) return L;
  return defaultLayers(P.env.structure, P.env.insul, insulThickSel());
}
const layersT = (L) => L.reduce((s2, x) => s2 + x.t, 0);
// grosimea izolațiilor din secțiune (tot ce e în afara zidului de bază nu se numără la zidărie)
function insulThick() { return curLayers().filter((x) => LAYER_MATS[x.m] && LAYER_MATS[x.m].ins).reduce((s2, x) => s2 + x.t, 0); }
function quantities() {
  const lay = curLayers(), ins = insulThick(), coreT = (lay.find((x) => x.m === 'core') || { t: 0.25 }).t, extra = layersT(lay) - coreT;
  const res = { ext: { len: 0, area: 0, vol: 0 }, int: { len: 0, area: 0, vol: 0 }, paint: 0, floors: {}, paths: {}, zones: {}, windows: { n: 0, area: 0, sills: 0 }, doors: 0, slab: 0, extGround: 0 };
  eachLevel((Lv, li) => {
  for (const o of P.openings) { if (o.type === 'window' && o.style !== 'balcon') { res.windows.n++; res.windows.area += o.w * o.h; const w = getWall(o.wall); if (w && isExterior(w)) res.windows.sills += o.w + 0.06; } else if (o.type === 'window') { res.windows.n++; res.windows.area += o.w * o.h; } else res.doors++; }
  for (const pa of P.paths) { let L = 0; for (let i = 1; i < pa.pts.length; i++) L += dist(...pa.pts[i - 1], ...pa.pts[i]); res.paths[pa.mat] = (res.paths[pa.mat] || 0) + L * pa.w; }
  for (const z of P.zones) res.zones[z.type] = (res.zones[z.type] || 0) + polyArea(z.pts);
  if (li > 0) res.slab += P.rooms.reduce((a, r) => a + polyArea(r.pts), 0);
  for (const w of P.walls) {
    const L = wallLen(w), ops = P.openings.filter((o) => o.wall === w.id).reduce((s2, o) => s2 + o.w * Math.min(o.h, w.h - o.sill), 0);
    const area = Math.max(0, L * w.h - ops), k = isExterior(w) ? res.ext : res.int;
    // la peretele exterior izolația nu e zidărie: volumul se ia doar din zidul de bază
    const core = k === res.ext && extra > 0.001 ? Math.max(w.t - extra, Math.min(w.t, coreT)) : w.t;
    k.len += L; k.area += area; k.vol += area * core;
    if (li === 0 && k === res.ext) res.extGround += L;
    const fin = w.finish || P.env.finish;
    if (fin === 'vopsea') res.paint += area * (isExterior(w) ? 1 : 2);
  }
  for (const r of P.rooms) res.floors[r.floor] = (res.floors[r.floor] || 0) + polyArea(r.pts);
  });
  // jgheaburi pe streașini și burlane la colțuri (acoperiș înclinat, pe ultimul nivel)
  res.gutter = 0; res.downpipes = 0;
  if (P.env.gutters && ['doua_ape', 'patru_ape', 'patru_ape_jos'].includes(P.env.roof)) {
    const k = P.cur; P.cur = P.levels.length - 1; const b = bounds(); P.cur = k;
    const A = Math.max(b.x2 - b.x1, b.y2 - b.y1) + 0.9, B = Math.min(b.x2 - b.x1, b.y2 - b.y1) + 0.9;
    res.gutter = 2 * A + (P.env.roof !== 'doua_ape' ? 2 * B : 0); res.downpipes = 4; res.pipeLen = levelElev(P.levels.length - 1) + levelTop(P.levels[P.levels.length - 1]);
  }
  res.roofArea = roofAreaOf();
  res.insul = { t: ins, vol: res.ext.area * ins, layers: lay.filter((x) => x.m !== 'core').map((x) => ({ m: x.m, t: x.t, area: res.ext.area, vol: res.ext.area * x.t })) };
  return res;
}
function qty(def, part) {
  if (def.perM2) return `${fmt(part.area * def.perM2, 0)} ${t(def.unit)}`;
  return def.perM3 >= 5 ? `~${Math.ceil(part.vol * def.perM3).toLocaleString(LANG)} ${t(def.unit)}` : `${fmt(part.vol * def.perM3, 2)} ${t(def.unit)}`;
}
function materialsHTML() {
  const e = P.env;
  return `<div class="sec"><h3>${t('Din ce se construiește casa')}</h3>
    <div class="field"><label>${t('Pereți exteriori')}</label><select data-env="structure">${Object.entries(STRUCTURES).map(([id, d]) => `<option value="${id}" ${e.structure === id ? 'selected' : ''}>${t(d.name)} · ${Math.round(d.t * 100)} cm</option>`).join('')}</select></div>
    <div class="field"><label>${t('Izolație exterioară')}</label><select data-env="insul">${Object.entries(INSULATIONS).map(([id, d]) => `<option value="${id}" ${e.insul === id ? 'selected' : ''}>${t(d.name)}${d.l ? ` · λ ${String(d.l).replace('.', ',')}` : ''}</option>`).join('')}</select></div>
    ${(INSULATIONS[e.insul] || INSULATIONS.fara).l ? `<div class="field"><label>${t('Grosimea izolației')}</label><select data-env="insulT">${INSUL_THICK.map((v) => `<option value="${v}" ${Math.abs(parseFloat(e.insulT) - v) < 0.001 ? 'selected' : ''}>${Math.round(v * 100)} cm</option>`).join('')}</select></div>
    <p class="hint">${t((INSULATIONS[e.insul]).note)}</p>` : ''}
    ${uBox()}
    ${layersHTML()}
    ${slabHTML()}
    <div class="field"><label>${t('Pereți interiori')}</label><select data-env="partition">${Object.entries(PARTITIONS).map(([id, d]) => `<option value="${id}" ${e.partition === id ? 'selected' : ''}>${t(d.name)}</option>`).join('')}</select></div>
    <div class="row" style="margin-top:2px"><button class="btn primary" data-act="applyT">${t('Aplică grosimile pe plan')}</button></div>
    ${qtyTable('qty')}
    <p class="hint">${t('Cantitățile sunt estimative, fără pierderi și fără fundație. Golurile ușilor și ferestrelor sunt scăzute.')}</p>
  </div>`;
}
// „Secțiune de perete”: desenul straturilor (interior → exterior) și lista lor, de modificat
function layerSVG(L, st, ends = ['interior', 'exterior']) {
  const W = 300, H = 120, tot = layersT(L), min = 3, free = W - 20 - L.length * min;
  let x = 10, defs = '', body = '';
  defs += `<pattern id="pt-brick" width="14" height="8" patternUnits="userSpaceOnUse"><path d="M0 0H14M0 4H14M7 0V4M0 4V8M14 4V8" stroke="rgba(255,255,255,.45)" stroke-width="0.8" fill="none"/></pattern>`;
  defs += `<pattern id="pt-dots" width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="2.5" cy="2.5" r="0.9" fill="rgba(0,0,0,.22)"/></pattern>`;
  defs += `<pattern id="pt-wool" width="8" height="6" patternUnits="userSpaceOnUse"><path d="M0 3Q2 0 4 3T8 3" stroke="rgba(0,0,0,.25)" stroke-width="0.8" fill="none"/></pattern>`;
  defs += `<pattern id="pt-fibre" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 6L6 0" stroke="rgba(0,0,0,.2)" stroke-width="0.7"/></pattern>`;
  L.forEach((ly, i) => {
    const d = layerInfo(ly, st), w = min + free * ly.t / tot;
    body += `<g data-li="${i}"><title>${i + 1}. ${esc(t(d.name))} · ${fmt(ly.t * 1000, ly.t < 0.001 ? 1 : 0)} mm</title><rect x="${x.toFixed(1)}" y="12" width="${w.toFixed(1)}" height="${H - 30}" fill="${d.color}" stroke="rgba(0,0,0,.25)" stroke-width="0.5"/>${d.pat ? `<rect x="${x.toFixed(1)}" y="12" width="${w.toFixed(1)}" height="${H - 30}" fill="url(#pt-${d.pat})"/>` : ''}${w > 11 ? `<text x="${(x + w / 2).toFixed(1)}" y="${H - 9}" font-size="9" text-anchor="middle" fill="#555">${i + 1}</text>` : ''}</g>`;
    x += w;
  });
  return `<svg class="laysvg" viewBox="0 0 ${W} ${H}" width="100%" style="display:block;background:#fafaf8;border:1px solid #e6e3dc;border-radius:8px"><defs>${defs}</defs>
    <text x="10" y="9" font-size="8.5" fill="#777">${esc(t(ends[0]))}</text><text x="${W - 10}" y="9" font-size="8.5" fill="#777" text-anchor="end">${esc(t(ends[1]))}</text>${body}</svg>`;
}
// planșeul dintre niveluri: tipul și straturile lui, de sus în jos
function slabHTML() {
  const e = P.env, id = SLABS[e.slab] ? e.slab : 'beton', L = slabLayers(id), tot = layersT(L);
  return `<div class="field"><label>${t('Planșeu între niveluri')}</label><select data-env="slab">${Object.entries(SLABS).map(([k, d]) => `<option value="${k}" ${id === k ? 'selected' : ''}>${esc(t(d.name))}</option>`).join('')}</select></div>
    <div class="slabsec" style="margin:4px 0 10px">${layerSVG(L, e.structure, ['sus', 'jos'])}
    <div style="font-size:11.5px;color:#666;margin-top:4px">${L.map((x, i) => `${i + 1}. ${esc(t(layerInfo(x, e.structure).name))} ${fmt(x.t * 1000, 0)} mm`).join(' · ')}</div>
    <div class="stat"><span>${t('Grosime planșeu')}</span><b data-slabt="${tot.toFixed(4)}">${fmt(tot * 100, 1)} cm</b></div>
    <p class="hint">${esc(t(SLABS[id].note))}</p></div>`;
}
function layersHTML() {
  const e = P.env, L = curLayers(), st = e.structure, custom = Array.isArray(e.layers);
  const opts = (cur) => Object.entries(LAYER_MATS).filter(([k, d]) => !d.slab || k === cur).map(([k, d]) => `<option value="${k}" ${cur === k ? 'selected' : ''}>${esc(t(d.name))}</option>`).join('');
  const rows = L.map((ly, i) => {
    const d = layerInfo(ly, st), mm = +(ly.t * 1000).toFixed(1);
    return `<div class="layrow" style="display:grid;grid-template-columns:12px 12px minmax(0,1fr) 52px auto;gap:4px;align-items:center;margin:3px 0">
      <span style="width:12px;height:12px;border-radius:3px;background:${d.color};border:1px solid rgba(0,0,0,.2)"></span><small>${i + 1}</small>
      ${d.core ? `<span style="font-size:12.5px"><b>${esc(t(d.name))}</b> <small class="hint">(${esc(t('structura'))})</small></span>` : `<select data-laym="${i}" style="min-width:0">${opts(ly.m)}</select>`}
      <input type="number" data-layt="${i}" value="${mm}" min="0.1" max="600" step="${mm < 1 ? 0.1 : 1}" title="mm" style="width:52px;padding:4px">
      <span style="white-space:nowrap;display:flex;gap:2px">${[['◀', `data-laymv="${i}:-1"`, t('Mută spre interior'), !i], ['▶', `data-laymv="${i}:1"`, t('Mută spre exterior'), i === L.length - 1], ['✕', `data-laydel="${i}"`, t('Șterge stratul'), d.core]].map(([s2, at, ti, off]) => `<button class="btn" ${at} title="${ti}" ${off ? 'disabled style="visibility:hidden;padding:2px 5px;font-size:11px;min-width:0"' : 'style="padding:2px 5px;font-size:11px;min-width:0"'}>${s2}</button>`).join('')}</span>
    </div>`;
  }).join('');
  return `<div class="laysec" style="margin:8px 0 10px">
    <div style="font-weight:600;font-size:13px;margin:6px 0 4px">${t('Secțiune de perete')}</div>
    ${layerSVG(L, st)}
    <div style="font-size:11px;color:#777;margin:4px 0 2px">${t('Straturi, de la interior spre exterior (grosimea în mm)')}</div>
    ${rows}
    <div class="row" style="margin-top:4px;gap:6px;flex-wrap:wrap"><select data-layadd style="flex:1;min-width:0"><option value="">+ ${t('Adaugă strat')}…</option>${opts('')}</select>${custom ? `<button class="btn" data-act="layReset">${t('Straturile propuse')}</button>` : ''}</div>
  </div>`;
}
// coeficientul U al peretelui exterior, cu nota orientativă
function uBox() {
  const e = P.env, L = curLayers(), u = layersU(L, e.structure), [lbl, col] = uRating(u);
  const tot = layersT(L);
  return `<div class="stat" data-u="${u.toFixed(3)}"><span>${t('Coeficient U perete exterior')}</span><b style="color:${col}">${fmt(u, 2)} W/m²K · ${t(lbl)}</b></div>
    <div class="stat"><span>${t('Grosime perete exterior')}</span><b data-tot="${tot.toFixed(4)}">${fmt(tot * 100, 1)} cm</b></div>
    <p class="hint">${t('U arată câtă căldură trece prin 1 m² de perete: cu cât e mai mic, cu atât casa e mai caldă. Nota e orientativă, pentru case noi: până la 0,25 e bine, până la 0,15 foarte bine. Calculul exact îl face proiectantul.')}</p>`;
}
function roofAreaOf() {
  const e = P.env, top = P.levels.length - 1;
  if (e.roof === 'fara' || !P.levels[top].walls.length) return 0;
  const k = P.cur; P.cur = top; const b = bounds(); P.cur = k; const A = (b.x2 - b.x1 + 0.9) * (b.y2 - b.y1 + 0.9);
  if (e.roof === 'plat_streasina') return P.levels[top].rooms.reduce((s2, r) => s2 + polyArea(r.pts), 0) * 1.35;
  if (e.roof === 'o_apa') return A * 1.3 / Math.cos(10 * DEG);
  return e.roof === 'plat' ? A : A / Math.cos((e.roof === 'patru_ape_jos' ? 20 : e.roof === 'doua_ape_modern' ? 40 : 32) * DEG);
}
function qtyTable(cls) {
  const e = P.env, q = quantities(), S = STRUCTURES[e.structure] || STRUCTURES.caramida, Pt = PARTITIONS[e.partition] || PARTITIONS.bca10;
  const roofArea = roofAreaOf();
  return `<table class="${cls}">
      <tr><th colspan="2">${t('Pereți exteriori')} · ${t(S.name)}</th></tr>
      <tr><td>${t('Lungime / suprafață')}</td><td>${fmt(q.ext.len)} m · ${fmt(q.ext.area)} m²</td></tr>
      <tr><td>${t('Volum zidărie')}</td><td>${fmt(q.ext.vol, 2)} m³</td></tr>
      <tr><td>${t('Necesar')} <small>(${t(S.note)})</small></td><td><b>${qty(S, q.ext)}</b></td></tr>
      ${q.insul.layers.filter((x) => LAYER_MATS[x.m].ins).map((x) => `<tr><td>${t(LAYER_MATS[x.m].name)} <small>(${fmt(x.t * 100, 1)} cm)</small></td><td><b>${fmt(x.area)} m² · ${fmt(x.vol, 2)} m³</b></td></tr>`).join('')}
      <tr><td>${t('Coeficient U')}</td><td>${fmt(layersU(curLayers(), e.structure), 2)} W/m²K</td></tr>
      <tr><th colspan="2">${t('Pereți interiori')} · ${t(Pt.name)}</th></tr>
      <tr><td>${t('Lungime / suprafață')}</td><td>${fmt(q.int.len)} m · ${fmt(q.int.area)} m²</td></tr>
      <tr><td>${t('Necesar')}</td><td><b>${qty(Pt, q.int)}</b></td></tr>
      <tr><th colspan="2">${t('Finisaje')}</th></tr>
      ${Object.entries(q.floors).map(([f, a]) => `<tr><td>${t(FLOORS[f] ? FLOORS[f].name : f)}</td><td>${fmt(a)} m² <small>(+10%: ${fmt(a * 1.1)})</small></td></tr>`).join('')}
      <tr><td>${t('Vopsea lavabilă')} <small>(${t('2 straturi')})</small></td><td>~${Math.ceil(q.paint * 2 * 0.12)} L</td></tr>
      ${roofArea ? `<tr><td>${t('Acoperiș')}</td><td>${fmt(roofArea)} m²</td></tr>` : ''}
      ${q.slab ? `<tr><td>${t('Planșeu între niveluri')} <small>(${esc(t((SLABS[e.slab] || SLABS.beton).name))})</small></td><td>${fmt(q.slab)} m²${(e.slab || 'beton') === 'beton' ? ` · ${fmt(q.slab * 0.18, 1)} m³ ${t('beton')}` : ''}</td></tr>` : ''}
      <tr><th colspan="2">${t('Tâmplărie și scurgerea apei')}</th></tr>
      <tr><td>${t('Ferestre')}</td><td>${q.windows.n} ${t('buc')} · ${fmt(q.windows.area)} m² ${t('geam')}</td></tr>
      <tr><td>${t('Uși')}</td><td>${q.doors} ${t('buc')}</td></tr>
      ${q.windows.sills ? `<tr><td>${t('Glafuri exterioare')}</td><td>${fmt(q.windows.sills)} m</td></tr>` : ''}
      ${q.gutter ? `<tr><td>${t('Jgheaburi')}</td><td>${fmt(q.gutter)} m</td></tr><tr><td>${t('Burlane')}</td><td>${q.downpipes} × ${fmt(q.pipeLen)} m</td></tr>` : ''}
      ${Object.keys(q.paths).length + Object.keys(q.zones).length ? `<tr><th colspan="2">${t('Grădină')}</th></tr>` : ''}
      ${Object.entries(q.paths).map(([m, a]) => `<tr><td>${t('Alee')}: ${t((PATH_MATS[m] || PATH_MATS.pavele).name)}</td><td>${fmt(a)} m²</td></tr>`).join('')}
      ${Object.entries(q.zones).map(([z, a]) => `<tr><td>${t((ZONE_TYPES[z] || ZONE_TYPES.gazon).name)}</td><td>${fmt(a)} m²</td></tr>`).join('')}
    </table>`;
}

function renderEnvPanel() {
  const all = (k) => P.levels.flatMap((L) => L[k]);
  const area = allRooms().reduce((s2, r) => s2 + polyArea(r.pts), 0);
  const wl = all('walls').reduce((s2, w) => s2 + wallLen(w), 0), ops = all('openings');
  props.innerHTML = `<div class="sec"><h3>${t('Proiect')}</h3>
    <div class="stat"><span>${t('Suprafață camere')}</span><b>${fmt(area)} m²</b></div>
    <div class="stat"><span>${t('Niveluri')}</span><b>${P.levels.length}</b></div>
    <div class="stat"><span>${t('Camere')}</span><b>${allRooms().length}</b></div>
    <div class="stat"><span>${t('Lungime pereți')}</span><b>${fmt(wl)} m</b></div>
    <div class="stat"><span>${t('Uși / ferestre')}</span><b>${ops.filter((o) => o.type === 'door').length} / ${ops.filter((o) => o.type === 'window').length}</b></div>
    <div class="stat"><span>${t('Obiecte')}</span><b>${all('items').length}</b></div>
    <p class="hint">${t('Selectează o cameră ca să-i schimbi pardoseala, sau un perete ca să-i schimbi culoarea.')}</p></div>` + levelsHTML() + envHTML(false);
  bindProps(null);
  drawFloorPreviews();
}

function findSel() {
  if (!sel) return null;
  const list = { item: P.items, wall: P.walls, room: P.rooms, opening: P.openings, label: P.labels, dim: P.dims, path: P.paths, zone: P.zones }[sel.kind];
  return list && list.find((x) => x.id === sel.id);
}

function roomInner(rm) {
  const xs = rm.pts.map((p) => p[0]), ys = rm.pts.map((p) => p[1]), th = (roomWalls(rm)[0] || { t: 0.15 }).t / 2 + 0.01;
  return [Math.min(...xs) + th, Math.min(...ys) + th, Math.max(...xs) - th, Math.max(...ys) - th];
}
function applyLayout(rm, key) {
  const [kind, id] = key.split(':'), L = (kind === 'k' ? KITCHENS : kind === 'd' ? BEDROOMS : BATHS).find((x) => x.id === id); if (!L) return;
  let b = roomInner(rm), W = b[2] - b[0], D = b[3] - b[1], tooSmall = W < L.minW - 0.05 || D < L.minD - 0.05;
  if (tooSmall && D >= L.minW - 0.05 && W >= L.minD - 0.05) tooSmall = false;
  const types = kind === 'k' ? KITCHEN_TYPES : kind === 'd' ? BEDROOM_TYPES : BATH_TYPES;
  const keep = P.items.filter((it) => !(types.includes(it.type) && inPoly(it.x, it.y, rm.pts))); P.items.length = 0; P.items.push(...keep);
  const out = []; L.build(b, out);
  for (const o of out) addItem(o.type, o.x, o.y, o.rot, o.extra);
  changed();
  toast(tooSmall ? `${L.name}: ${t('camera e mai mică decât cei')} ${L.size} ${t('recomandați — verifică așezarea.')}` : `${t('Aranjament pus')}: ${L.name} (${L.size}).`);
}
function roomWalls(rm) {
  // pereții care stau pe conturul camerei
  const onEdge = (x, y) => rm.pts.some((p, i) => { const q = rm.pts[(i + 1) % rm.pts.length]; const L = dist(p[0], p[1], q[0], q[1]); const tt = ((x - p[0]) * (q[0] - p[0]) + (y - p[1]) * (q[1] - p[1])) / (L * L); const px = p[0] + (q[0] - p[0]) * tt, py = p[1] + (q[1] - p[1]) * tt; return tt >= -0.01 && tt <= 1.01 && dist(x, y, px, py) < 0.02; });
  return P.walls.filter((w) => onEdge((w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2));
}

function bindProps(obj) {
  props.querySelectorAll('[data-k]').forEach((inp) => {
    const k = inp.dataset.k;
    const apply = (final) => {
      let v = inp.type === 'number' || inp.type === 'range' ? parseFloat(inp.value) : inp.value;
      if (inp.type === 'number' && !isFinite(v)) return;
      if (k === 'envcolor') { P.env.wallColor = v; }
      else if (k === 'roomcolor') { for (const w of roomWalls(obj)) w.color = v; }
      else if (sel.kind === 'wall' && k === 'len') {
        const L = wallLen(obj); if (v < 0.1) return;
        const ux = (obj.x2 - obj.x1) / L, uy = (obj.y2 - obj.y1) / L;
        moveVertex([obj.x2, obj.y2], [r2(obj.x1 + ux * v), r2(obj.y1 + uy * v)]);
      } else obj[k] = v;
      if (sel && sel.kind === 'path' && k === 'mat') pathMat = v;
      if (sel && sel.kind === 'zone' && k === 'type') zoneType = v;
      if (sel && sel.kind === 'opening') {
        if (k === 'style') { const d = Object.values(OPENING_TOOLS).find((x) => x.style === v) || STYLE_DEF[v]; if (d) Object.assign(obj, { w: d.w, h: d.h, sill: d.sill }); }
        const w = getWall(obj.wall), L = wallLen(w); obj.pos = Math.max(obj.w / 2 + 0.02, Math.min(L - obj.w / 2 - 0.02, obj.pos));
      }
      if (final) { changed(); } else { rebuild3D(); draw2D(); }
    };
    inp.addEventListener('input', () => apply(false));
    inp.addEventListener('change', () => apply(true));
  });
  props.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => act(b.dataset.act, obj)));
  props.querySelectorAll('[data-wc]').forEach((b) => b.addEventListener('click', () => { obj.color = b.dataset.wc === P.env.wallColor ? null : b.dataset.wc; changed(); }));
  props.querySelectorAll('[data-thick]').forEach((b) => b.addEventListener('click', () => { obj.t = +b.dataset.thick; changed(); }));
  props.querySelectorAll('[data-wfin]').forEach((b) => b.addEventListener('click', () => { obj.finish = b.dataset.wfin; changed(); }));
  props.querySelectorAll('[data-wfac]').forEach((b) => b.addEventListener('click', () => { if (b.dataset.wfac) obj.facade = b.dataset.wfac; else delete obj.facade; changed(); }));
  props.querySelectorAll('[data-rfin]').forEach((b) => b.addEventListener('click', () => { for (const w of roomWalls(obj)) w.finish = b.dataset.rfin; changed(); toast(t('Finisaj aplicat pe pereții camerei.')); }));
  props.querySelectorAll('[data-envfin]').forEach((b) => b.addEventListener('click', () => { P.env.finish = b.dataset.envfin; for (const w of P.walls) delete w.finish; changed(); }));
  props.querySelectorAll('[data-layout]').forEach((b) => b.addEventListener('click', () => applyLayout(obj, b.dataset.layout)));
  props.querySelectorAll('[data-floor]').forEach((b) => b.addEventListener('click', () => { obj.floor = b.dataset.floor; changed(); }));
  props.querySelectorAll('[data-envwc]').forEach((b) => b.addEventListener('click', () => { P.env.wallColor = b.dataset.envwc; for (const w of P.walls) w.color = null; changed(); }));
  props.querySelectorAll('[data-roofc]').forEach((b) => b.addEventListener('click', () => { P.env.roofColor = b.dataset.roofc; changed(); }));
  props.querySelectorAll('[data-gutc]').forEach((b) => b.addEventListener('click', () => { P.env.gutterColor = b.dataset.gutc; changed(); }));
  props.querySelectorAll('[data-lvl]').forEach((b) => b.addEventListener('click', () => setLevel(+b.dataset.lvl)));
  const ln = props.querySelector('#lvlName'); if (ln) ln.addEventListener('change', () => { P.levels[P.cur].name = ln.value.trim() || levelName(P.cur); syncLevelUI(); renderProps(); commit(); });
  props.querySelectorAll('details[data-acc]').forEach((d) => d.addEventListener('toggle', () => { ACC[d.dataset.acc] = d.open; }));
  props.querySelectorAll('[data-itemlay]').forEach((b) => b.addEventListener('click', () => {
    const rm = P.rooms.find((r) => inPoly(obj.x, obj.y, r.pts)); if (!rm) return toast(t('Obiectul nu e într-o cameră.'));
    sel = { kind: 'room', id: rm.id }; applyLayout(rm, b.dataset.itemlay);
  }));
  props.querySelectorAll('[data-swap]').forEach((b) => b.addEventListener('click', () => {
    const d = BY_TYPE[b.dataset.swap]; if (!d) return;
    Object.assign(obj, { type: d.type, w: d.w, d: d.d, h: d.h, color: d.color, color2: d.c2, elev: d.elev || 0 }); changed();
  }));
  props.querySelectorAll('[data-style]').forEach((b) => b.addEventListener('click', () => {
    const v = b.dataset.style, wasG = isGarage(obj.style), nowG = isGarage(v), d = STYLE_DEF[v] || Object.values(OPENING_TOOLS).find((x) => x.style === v);
    obj.style = v; if (d && (wasG !== nowG || d.type !== obj.type)) Object.assign(obj, { w: d.w, h: d.h, sill: d.sill });
    if (d && DOOR_SHOP[v]) { Object.assign(obj, { w: d.w, h: d.h, sill: 0 }); if (d.glass) obj.glass = d.glass; const c0 = DOOR_SHOP[v].culori[0][0]; if (!DOOR_SHOP[v].culori.some(([k]) => k === obj.frame)) obj.frame = c0; }
    const wl = getWall(obj.wall), L = wallLen(wl); obj.pos = Math.max(obj.w / 2 + 0.02, Math.min(L - obj.w / 2 - 0.02, obj.pos)); changed();
  }));
  props.querySelectorAll('[data-set]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.set, v = b.dataset.val;
    const all = sel.kind === 'item' && k === 'handle' && $('#handleAll') && $('#handleAll').checked;
    const targets = all ? P.items.filter((i) => BY_TYPE[i.type] && BY_TYPE[i.type].kitchen) : [obj];
    for (const i of targets) i[k] = v; changed();
  }));
  props.querySelectorAll('[data-rtile]').forEach((b) => b.addEventListener('click', () => { for (const w of roomWalls(obj)) { w.finish = 'faianta'; w.color = b.dataset.rtile; } changed(); toast(t('Faianța a fost aplicată pe pereții camerei.')); }));
  props.querySelectorAll('[data-rpaint]').forEach((b) => b.addEventListener('click', () => { for (const w of roomWalls(obj)) { w.finish = 'vopsea'; w.color = b.dataset.rpaint; } changed(); }));
  props.querySelectorAll('[data-pal]').forEach((b) => b.addEventListener('click', () => {
    const [f, top] = KITCHEN_PALETTES[+b.dataset.pal];
    const all = $('#palAll') && $('#palAll').checked;
    const targets = all ? P.items.filter((i) => BY_TYPE[i.type] && BY_TYPE[i.type].kitchen) : [obj];
    for (const i of targets) { i.color = f; if (BY_TYPE[i.type].c2) i.color2 = top; }
    changed();
  }));
  // secțiunea de perete: orice schimbare salvează straturile proprii în P.env.layers
  const layEdit = (fn) => { const L = curLayers().map((x) => ({ ...x })); fn(L); P.env.layers = L; renderProps(); commit(); };
  props.querySelectorAll('[data-laym]').forEach((sl) => sl.addEventListener('change', () => layEdit((L) => { L[+sl.dataset.laym].m = sl.value; })));
  props.querySelectorAll('[data-layt]').forEach((inp) => inp.addEventListener('change', () => { const v = parseFloat(inp.value); if (v > 0) layEdit((L) => { L[+inp.dataset.layt].t = Math.min(0.6, v / 1000); }); }));
  props.querySelectorAll('[data-laymv]').forEach((b) => b.addEventListener('click', () => { const [i, d] = b.dataset.laymv.split(':').map(Number); layEdit((L) => { const j = i + d; if (j >= 0 && j < L.length) [L[i], L[j]] = [L[j], L[i]]; }); }));
  props.querySelectorAll('[data-laydel]').forEach((b) => b.addEventListener('click', () => layEdit((L) => { L.splice(+b.dataset.laydel, 1); })));
  props.querySelectorAll('[data-layadd]').forEach((sl) => sl.addEventListener('change', () => { const m = sl.value; if (!LAYER_MATS[m]) return; layEdit((L) => {
    // un finisaj de fațadă nou îl înlocuiește pe cel de afară; izolațiile și membrana intră sub finisaj
    const FIN = ['tencuiala_dec', 'clincher', 'lambriu'], last = L.length - 1, iDec = L.findIndex((x) => FIN.includes(x.m));
    if (FIN.includes(m) && FIN.includes(L[last].m)) { L[last] = { m, t: LAYER_MATS[m].t }; return; }
    // plăcile de interior intră chiar înaintea zidului de bază, restul sub finisajul de afară
    const at = LAYER_MATS[m].side === 'in' ? L.findIndex((x) => x.m === 'core') : iDec >= 0 ? iDec : L.length; L.splice(at, 0, { m, t: LAYER_MATS[m].t });
  }); }));
  props.querySelectorAll('[data-env]').forEach((inp) => {
    const k = inp.dataset.env;
    const apply = (final) => {
      P.env[k] = inp.type === 'checkbox' ? inp.checked : inp.tagName === 'SELECT' ? inp.value : parseFloat(inp.value);
      if (k === 'hour') { const hh = Math.floor(P.env.hour), mm = Math.round((P.env.hour - hh) * 60); const l = $('#hourLbl'); if (l) l.textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`; }
      if (['ceiling', 'roof', 'gutters', 'grass3d', 'roofCover', 'soclu', 'ancadrament', 'brau', 'cornisa'].includes(k)) rebuild3D();
      if (k === 'gutters') renderProps();
      if (k === 'insulT') P.env.insulT = parseFloat(inp.value);
      if (k === 'structure' || k === 'insul' || k === 'insulT') delete P.env.layers; // alegerea nouă propune iar straturile
      // casa modulară vine cu fibră de lemn de 10 cm și planșeu din casete (peretele de ~35 cm din clip)
      if (k === 'structure' && P.env.structure === 'modular') Object.assign(P.env, { insul: 'fibra_lemn', insulT: 0.1, slab: 'modular' });
      if (k === 'structure' || k === 'partition' || k === 'insul' || k === 'insulT' || k === 'slab') renderProps();
      applyEnv(); draw2D();
      if (final) commit();
    };
    inp.addEventListener('input', () => apply(false));
    inp.addEventListener('change', () => apply(true));
  });
}

// „Încape?”: mărimile reale din magazin + ce lovește piesa în casă
function fitPanel(it) {
  const r = INST.fitCheck(P, it), nm = (o) => t((BY_TYPE[o.type] || {}).name || o.type), cm = (v) => Math.round(v * 100);
  const ok = (m) => `<li style="color:#1f7a4a">✓ ${m}</li>`, bad = (m) => `<li style="color:#b42318">⚠ ${m}</li>`;
  const li = [
    r.walls.length ? bad(t('Intră în perete. Mut-o sau alege una mai mică.')) : ok(t('Nu intră în pereți.')),
    r.items.length ? bad(t('Se suprapune cu') + ': ' + esc(r.items.map(nm).join(', '))) : ok(t('Nu se suprapune cu alte obiecte.')),
    r.swing ? bad(t('Ușa lovește piesa când se deschide (sectorul roșu din plan).')) : ok(t('Ușile se deschid liber.')),
    r.doorZone ? bad(t('Blochează cei 90 cm liberi din fața unei uși.')) : ok(t('Trecerea prin fața ușilor rămâne liberă.')),
    r.passes == null ? '' : r.passes ? ok(`${t('Trece prin ușa camerei')} (${t('lățime liberă')} ~${cm(r.narrow)} cm, ${t('piesa culcată')} ${cm(Math.min(it.w, it.d, it.h))} cm)`) : bad(`${t('Nu trece prin ușa camerei')} (${t('lățime liberă')} ~${cm(r.narrow)} cm, ${t('piesa culcată')} ${cm(Math.min(it.w, it.d, it.h))} cm). ${t('Caută una demontabilă sau cu picioare detașabile.')}`),
  ].join('');
  return `<p class="hint" style="margin-top:0">${t('Scrie mărimile din magazin (în cm) și vezi dacă piesa încape, înainte să o comanzi.')}</p>
    <div class="opts"><div class="field"><label>${t('Lățime')} (cm)</label><input type="number" id="fitW" min="20" max="600" value="${cm(it.w)}"></div>
    <div class="field"><label>${t('Adâncime')} (cm)</label><input type="number" id="fitD" min="20" max="400" value="${cm(it.d)}"></div>
    <div class="field"><label>${t('Înălțime')} (cm)</label><input type="number" id="fitH" min="10" max="300" value="${cm(it.h)}"></div></div>
    <div class="row" style="margin:6px 0"><button class="btn primary" data-act="fit">${t('Verifică cu mărimile astea')}</button></div>
    <ul style="margin:6px 0;padding-left:18px;font-size:13px;line-height:1.5">${li}</ul>
    <p class="hint">📏 ${t('Planul e o estimare. Înainte de comandă măsoară cu ruleta peretele, ușile și holul pe unde intră.')}</p>`;
}
function act(a, obj) {
  if (a === 'fit') {
    const v = (id, min, max) => { const x = parseFloat($(id).value) / 100; return isFinite(x) ? Math.max(min, Math.min(max, x)) : null; };
    const w = v('#fitW', 0.2, 6), d = v('#fitD', 0.2, 4), h = v('#fitH', 0.1, 3);
    if (w) obj.w = w; if (d) obj.d = d; if (h) obj.h = h;
    ACC.fit = true; changed(); return;
  }
  if (a === 'del') deleteSel();
  else if (a === 'dup') duplicateSel();
  else if (a === 'rot90') { obj.rot = (obj.rot + 90) % 360; changed(); }
  else if (a === 'wallreset') { obj.color = null; delete obj.finish; changed(); }
  else if (a === 'lvlAdd') addLevel();
  else if (a === 'lvlDel') deleteLevel();
  else if (a === 'layReset') { delete P.env.layers; renderProps(); commit(); }
  else if (a === 'applyT') {
    const S = STRUCTURES[P.env.structure], Pt = PARTITIONS[P.env.partition];
    const ext = P.walls.map(isExterior);
    const T = Math.round(layersT(curLayers()) * 1000) / 1000;
    P.walls.forEach((w, i) => { w.t = ext[i] ? T : Pt.t; });
    changed(); toast(t('Grosimile au fost aplicate.'));
  }
  else if (OPENING_TOOLS[a]) {
    // caută cel mai apropiat loc liber de mijlocul peretelui
    const L = wallLen(obj), d = OPENING_TOOLS[a], taken = P.openings.filter((o) => o.wall === obj.id);
    let pos = null;
    for (let k = 0; k <= L * 10 && pos == null; k++) for (const sg of [1, -1]) {
      const c = L / 2 + sg * k * 0.05;
      if (c - d.w / 2 < 0.1 || c + d.w / 2 > L - 0.1) continue;
      if (taken.every((o) => Math.abs(o.pos - c) >= (o.w + d.w) / 2 + 0.1)) { pos = c; break; }
    }
    if (pos == null) { toast(t(L < d.w + 0.2 ? 'Peretele e prea scurt.' : 'Nu mai e loc liber pe acest perete.')); return; }
    const o = { id: uid('o'), wall: obj.id, type: d.type, w: d.w, h: d.h, sill: d.sill, style: d.style, pos: r2(pos) };
    P.openings.push(o); sel = { kind: 'opening', id: o.id }; changed();
  }
}
function deleteSel() {
  if (!sel) return;
  const k = sel.kind, id = sel.id;
  if (k === 'item') P.items = P.items.filter((x) => x.id !== id);
  if (k === 'opening') P.openings = P.openings.filter((x) => x.id !== id);
  if (k === 'wall') { P.walls = P.walls.filter((x) => x.id !== id); P.openings = P.openings.filter((o) => o.wall !== id); }
  if (k === 'room') P.rooms = P.rooms.filter((x) => x.id !== id);
  if (k === 'label') P.labels = P.labels.filter((x) => x.id !== id);
  if (k === 'dim') P.dims = P.dims.filter((x) => x.id !== id);
  if (k === 'path') P.paths = P.paths.filter((x) => x.id !== id);
  if (k === 'zone') P.zones = P.zones.filter((x) => x.id !== id);
  sel = null; changed();
}
function duplicateSel() {
  if (!sel || sel.kind !== 'item') return;
  const it = P.items.find((x) => x.id === sel.id);
  const copy = { ...it, id: uid('i'), x: it.x + 0.4, y: it.y + 0.4 };
  P.items.push(copy); sel = { kind: 'item', id: copy.id }; changed();
}

function drawFloorPreviews() {
  props.querySelectorAll('canvas[data-prev]').forEach((cv) => {
    const tex = floorTexture(cv.dataset.prev), img = tex.image;
    cv.width = 120; cv.height = 40; cv.getContext('2d').drawImage(img, 0, 0, img.width, img.width / 3, 0, 0, 120, 40);
  });
  props.querySelectorAll('canvas[data-fprev]').forEach((cv) => {
    const f = WALL_FINISHES[cv.dataset.fprev], img = finishTexture(cv.dataset.fprev).image;
    cv.width = 120; cv.height = 40; const g = cv.getContext('2d');
    g.drawImage(img, 0, 0, img.width, img.width / 3, 0, 0, 120, 40);
    if (f.tint) { g.globalCompositeOperation = 'multiply'; g.fillStyle = P.env.wallColor; g.fillRect(0, 0, 120, 40); g.globalCompositeOperation = 'source-over'; }
  });
}

// ================= Catalogul din stânga =================
const cats = [...new Set(CATALOG.map((c) => c.cat))];
const CAT_ICON = { 'Bucătărie': '🍳', 'Baie': '🛁', 'Dormitor': '🛏️', 'Living': '🛋️', 'Birou': '💼', 'Decor': '🖼️', 'Lumini': '💡', 'Lumini grădină': '🏮', 'Grădină': '🌳', 'Copaci și flori': '🌸', 'Piscine': '🏊', 'Porți și garduri': '🚧', 'Scări': '🪜', 'Fațadă': '🏠', 'Construcție': '🧱', 'Exterior': '🌤️', 'Smart Home': '📹', 'Electrice': '⚡', 'Panouri solare': '☀️', 'Atelier': '🔧', 'Hol și depozitare': '🧥' };
const catIcon = (c) => CAT_ICON[c] || (CATALOG.find((x) => x.cat === c) || {}).icon || '▫️';
const CAT_LAYOUTS = { 'Bucătărie': ['k', KITCHENS, 'Bucătării complete'], 'Baie': ['b', BATHS, 'Băi complete'], 'Dormitor': ['d', BEDROOMS, 'Dormitoare complete'] };
const norm = (x) => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
let curCat = null, catQuery = '';
// camera în care se pune un aranjament complet: cea selectată, apoi cea cu numele potrivit, apoi cea din centrul vederii
function targetRoom(cat) {
  const sr = sel && sel.kind === 'room' && findSel(); if (sr) return sr;
  const key = norm(cat).slice(0, 5), byName = key && P.rooms.find((rm) => norm(rm.name).includes(key)); if (byName) return byName;
  const r = c2d.getBoundingClientRect(), [cx, cy] = r.width > 2 ? toW(r.width / 2, r.height / 2) : [sceneCenter.x, sceneCenter.z];
  return P.rooms.find((rm) => inPoly(cx, cy, rm.pts)) || P.rooms[0] || null;
}
const itemBtn = (c) => `<button class="item" data-type="${c.type}" title="${esc(t(c.name))}"><span class="em">${c.icon}</span>${esc(t(c.name))}</button>`;
function renderCatalog() {
  const box = $('#catBrowser'); if (!box) return;
  const cs0 = $('#catSearch'); if (cs0) cs0.placeholder = t('Caută: canapea, bucătărie, pat…');
  let h = '';
  if (catQuery) {
    const q = norm(catQuery), res = CATALOG.filter((c) => norm(c.name).includes(q) || norm(t(c.name)).includes(q) || norm(c.cat).includes(q) || norm(c.type).includes(q));
    h = `<div class="grp-t">${t('Rezultate')} <small>${res.length}</small></div><div class="items">${res.map(itemBtn).join('') || `<p class="hint" style="grid-column:1/-1">${t('Nimic găsit.')}</p>`}</div>`;
  } else if (!curCat) {
    h = `<div class="cat-grid">${cats.map((c) => `<button class="cat-tile" data-cat="${esc(c)}"><span class="em">${catIcon(c)}</span><b>${esc(t(c))}</b><small>${CATALOG.filter((x) => x.cat === c).length} ${t('modele')}</small></button>`).join('')}</div><p class="hint">${t('Alege o categorie: se deschid modelele ei. După ce pui un obiect în plan, în dreapta îi schimbi modelul, culorile și designul.')}</p>`;
  } else {
    const list = CATALOG.filter((c) => c.cat === curCat), groups = new Map();
    for (const c of list) { const f = familyOf(c.type), k = f ? f[0] : null; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(c); }
    h = `<div class="cat-head"><button class="back" id="catBack" aria-label="${t('Înapoi la categorii')}">←</button><h4>${catIcon(curCat)} ${esc(t(curCat))}</h4></div>`;
    const CL = CAT_LAYOUTS[curCat];
    if (CL) h += `<div class="grp-t">⭐ ${t(CL[2])} <small>${t('se pun toate odată în cameră')}</small></div><div class="lay-cards">${CL[1].map((L) => `<button class="lay-card" data-lay="${CL[0]}:${L.id}"><span class="em">${catIcon(curCat)}</span><b>${esc(t(L.name))}</b><small>${esc(L.size)}</small></button>`).join('')}</div>`;
    if (curCat === 'Grădină') h += `<div class="grp-t">✨ ${t('Descrie grădina ta')} <small>${t('gratuit, fără AI')}</small></div><div style="display:flex;gap:6px;margin-bottom:8px"><input id="gardenTxt" placeholder="${t('ex: grădină 10x7 cu prundiș alb, agave, alee de dale, bolarzi')}" style="flex:1;min-width:0"><button id="gardenGo" class="btn">${t('Generează')}</button></div><div class="grp-t">⭐ ${t('Pachete de grădină')} <small>${t('se pun toate odată')}</small></div><div class="lay-cards">${GARDENS.map((g) => `<button class="lay-card" data-garden="${g.id}"><span class="em">${g.icon}</span><b>${esc(t(g.name))}</b><small>${esc(g.size)}</small></button>`).join('')}</div>`;
    const multi = groups.size > 1;
    for (const [k, arr] of groups) h += `<div class="grp-t">${esc(t(k || (multi ? 'Alte modele' : 'Toate modelele')))} <small>${arr.length}</small></div><div class="items">${arr.map(itemBtn).join('')}</div>`;
    h += `<p class="hint">${t('Clic pe un obiect îl adaugă în mijlocul planului. Apoi îl muți cu mouse-ul.')}</p>`;
  }
  box.innerHTML = h;
  const closeLeft = () => { if (innerWidth <= 1000) $('#left').classList.remove('show'); };
  box.querySelectorAll('[data-cat]').forEach((b) => b.addEventListener('click', () => { curCat = b.dataset.cat; renderCatalog(); $('#left').scrollTop = 0; }));
  const back = box.querySelector('#catBack'); if (back) back.addEventListener('click', () => { curCat = null; renderCatalog(); });
  box.querySelectorAll('[data-lay]').forEach((b) => b.addEventListener('click', () => {
    const rm = targetRoom(curCat); if (!rm) return toast(t('Desenează mai întâi o cameră, apoi alege aranjamentul.'));
    sel = { kind: 'room', id: rm.id }; applyLayout(rm, b.dataset.lay); closeLeft();
  }));
  function putGarden(G) {
    const r = c2d.getBoundingClientRect();
    const [cx, cy] = r.width > 2 ? toW(r.width / 2, r.height / 2) : [sceneCenter.x, sceneCenter.z];
    for (const [type, pts] of (G.zones || [])) P.zones.push({ id: uid('z'), type, pts: pts.map(([x, y]) => [snapV(cx + x), snapV(cy + y)]) });
    for (const [mat, w, pts] of (G.paths || [])) P.paths.push({ id: uid('a'), pts: pts.map(([x, y]) => [snapV(cx + x), snapV(cy + y)]), w, mat });
    let last; for (const [type, dx, dy, rot, ex] of G.items) if (BY_TYPE[type]) last = addItem(type, snapV(cx + dx), snapV(cy + dy), rot, { ...ex });
    if (last) sel = { kind: 'item', id: last.id }; setTool('select'); changed(); toast(`${t('Pachet pus')}: ${G.name} (${G.size}).`); closeLeft();
  }
  box.querySelectorAll('[data-garden]').forEach((b) => b.addEventListener('click', () => putGarden(GARDENS.find((g) => g.id === b.dataset.garden))));
  { const go = box.querySelector('#gardenGo'), gt = box.querySelector('#gardenTxt');
    if (go) go.addEventListener('click', () => { const G = gardenFromText(gt.value); if (!G.found) return toast(t('Nu am înțeles. Încearcă: „grădină 10x7 cu prundiș alb, agave, alee de dale și bolarzi”.')); putGarden(G); }); }
  box.querySelectorAll('.item[data-type]').forEach((b) => b.addEventListener('click', () => {
    const r = c2d.getBoundingClientRect();
    let [x, y] = r.width > 2 ? toW(r.width / 2, r.height / 2) : [sceneCenter.x, sceneCenter.z];
    const it = addItem(b.dataset.type, snapV(x), snapV(y));
    sel = { kind: 'item', id: it.id }; setTool('select'); changed(); closeLeft();
  }));
}
{ const cs = document.getElementById('catSearch'); if (cs) cs.addEventListener('input', () => { catQuery = cs.value.trim(); renderCatalog(); }); }

// ================= Randare foto (acumulare progresivă) =================
async function renderPhoto(width, height, samples, onProgress, ao = true) {
  rendering = true; updateCeiling(true);
  const prevPR = renderer.getPixelRatio(), prevSize = renderer.getSize(new THREE.Vector2());
  const cam = camera.clone(); cam.aspect = width / height; cam.updateProjectionMatrix();
  const prevMap = sun.shadow.mapSize.x;
  sun.shadow.mapSize.set(4096, 4096); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  const oldRadius = sun.shadow.radius;
  renderer.setPixelRatio(1); renderer.setSize(width, height, false);
  const out = document.createElement('canvas'); out.width = width; out.height = height;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  const acc = new Float32Array(width * height * 4);
  const basePos = sun.position.clone();
  const { el } = sunState(); const jitterR = sceneRadius * 0.06 * (el > 0 ? 1 : 0);
  if (ao && !(await loadPP().then(() => true, () => false))) ao = false;
  const comp = ao ? makeComposer(cam, width, height) : null;
  if (comp) comp.setPixelRatio(1);
  try {
    for (let i = 0; i < samples; i++) {
      // pseudo-aleator Halton pentru eșantionare uniformă
      const hx = halton(i + 1, 2) - 0.5, hy = halton(i + 1, 3) - 0.5;
      cam.setViewOffset(width, height, hx, hy, width, height);
      const a = halton(i + 1, 5) * Math.PI * 2, rr = Math.sqrt(halton(i + 1, 7)) * jitterR;
      sun.position.copy(basePos).add(new THREE.Vector3(Math.cos(a) * rr, 0, Math.sin(a) * rr));
      if (comp) comp.render(); else renderer.render(scene, cam);
      ctx.drawImage(renderer.domElement, 0, 0);
      const d = ctx.getImageData(0, 0, width, height).data;
      for (let k = 0; k < d.length; k++) acc[k] += d[k];
      onProgress && onProgress((i + 1) / samples);
      await new Promise((r) => setTimeout(r, 0));
    }
    const img = ctx.createImageData(width, height);
    for (let k = 0; k < acc.length; k++) img.data[k] = acc[k] / samples;
    ctx.putImageData(img, 0, 0);
  } finally {
    if (comp) { comp.aoPass.dispose(); comp.dispose(); }
    sun.position.copy(basePos); sun.shadow.radius = oldRadius;
    sun.shadow.mapSize.set(prevMap, prevMap); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    renderer.setPixelRatio(prevPR); renderer.setSize(prevSize.x, prevSize.y, false);
    rendering = false;
  }
  return out;
}
function halton(i, b) { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }

// ================= Panoramă 360° =================
async function renderPanorama(W = 4096) {
  rendering = true; updateCeiling(true);
  const H = W / 2;
  const cubeRT = new THREE.WebGLCubeRenderTarget(Math.min(2048, W / 2), { type: THREE.HalfFloatType });
  const cubeCam = new THREE.CubeCamera(0.05, 400, cubeRT);
  cubeCam.position.copy(camera.position);
  if (selBox) selBox.visible = false;
  cubeCam.update(renderer, scene);
  if (selBox) selBox.visible = true;
  const dir = new THREE.Vector3(); camera.getWorldDirection(dir);
  const yaw = Math.atan2(dir.x, -dir.z);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { cube: { value: cubeRT.texture }, yaw: { value: yaw } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform samplerCube cube; uniform float yaw;
      void main(){ float lon = (vUv.x - 0.5) * 6.28318530718 + yaw; float lat = (vUv.y - 0.5) * 3.14159265359;
      vec3 d = vec3(cos(lat) * sin(lon), sin(lat), -cos(lat) * cos(lon));
      gl_FragColor = textureCube(cube, d);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
    depthTest: false, depthWrite: false,
  }));
  const qs = new THREE.Scene(); qs.add(quad);
  const qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const prevPR = renderer.getPixelRatio(), prevSize = renderer.getSize(new THREE.Vector2());
  renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  renderer.render(qs, qc);
  const out = document.createElement('canvas'); out.width = W; out.height = H;
  out.getContext('2d').drawImage(renderer.domElement, 0, 0);
  renderer.setPixelRatio(prevPR); renderer.setSize(prevSize.x, prevSize.y, false);
  cubeRT.dispose(); quad.geometry.dispose(); quad.material.dispose();
  rendering = false;
  return out;
}

let panoViewer = null;
function showPano(canvas) {
  const box = $('#panoBox'); box.hidden = false;
  if (!panoViewer) {
    const r = new THREE.WebGLRenderer({ antialias: true }); r.outputColorSpace = THREE.SRGBColorSpace;
    box.appendChild(r.domElement);
    const sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(75, 16 / 9, 0.1, 100);
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(10, 64, 32), new THREE.MeshBasicMaterial({ side: THREE.BackSide }));
    sphere.scale.x = -1; sphere.rotation.y = Math.PI / 2 * 0; sc.add(sphere);
    panoViewer = { r, sc, cam, sphere, lon: 0, lat: 0 };
    let dragP = null;
    r.domElement.addEventListener('pointerdown', (e) => { dragP = [e.clientX, e.clientY, panoViewer.lon, panoViewer.lat]; r.domElement.setPointerCapture(e.pointerId); box.style.cursor = 'grabbing'; });
    r.domElement.addEventListener('pointermove', (e) => { if (!dragP) return; panoViewer.lon = dragP[2] - (e.clientX - dragP[0]) * 0.2; panoViewer.lat = Math.max(-85, Math.min(85, dragP[3] + (e.clientY - dragP[1]) * 0.2)); });
    r.domElement.addEventListener('pointerup', () => { dragP = null; box.style.cursor = ''; });
    r.domElement.addEventListener('wheel', (e) => { e.preventDefault(); cam.fov = Math.max(30, Math.min(100, cam.fov + e.deltaY * 0.05)); cam.updateProjectionMatrix(); }, { passive: false });
    const tick = () => {
      requestAnimationFrame(tick);
      if (!$('#m360').classList.contains('open')) return;
      const w = box.clientWidth, h = box.clientHeight; if (r.domElement.width !== w || r.domElement.height !== h) { r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
      const phi = (90 - panoViewer.lat) * DEG, th = panoViewer.lon * DEG;
      cam.lookAt(Math.sin(phi) * Math.sin(th), Math.cos(phi), -Math.sin(phi) * Math.cos(th));
      r.render(sc, cam);
    };
    tick();
  }
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
  if (panoViewer.sphere.material.map) panoViewer.sphere.material.map.dispose();
  panoViewer.sphere.material.map = tex; panoViewer.sphere.material.needsUpdate = true;
  panoViewer.lon = 0; panoViewer.lat = 0;
}

// ================= Galeria locală (IndexedDB) =================
function db() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('planora', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('randari', { keyPath: 'id' });
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function galleryAdd(canvas, kind) {
  try {
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
    const th = document.createElement('canvas'); th.width = 480; th.height = Math.round(480 * canvas.height / canvas.width);
    th.getContext('2d').drawImage(canvas, 0, 0, th.width, th.height);
    const d = await db();
    await new Promise((res, rej) => { const tx = d.transaction('randari', 'readwrite'); tx.objectStore('randari').put({ id: Date.now() + '', date: new Date().toISOString(), name: P.name, kind, blob, thumb: th.toDataURL('image/jpeg', 0.8), w: canvas.width, h: canvas.height }); tx.oncomplete = res; tx.onerror = tx.onabort = () => rej(tx.error); });
    return true;
  } catch (e) { console.warn('Galeria nu e disponibilă', e); toast(t('Imaginea nu s-a putut păstra în Galerie (memoria browserului e plină sau e mod privat). Descarc-o acum.'), 7000); return false; }
}
async function galleryList() {
  try { const d = await db(); return await new Promise((res) => { const q = d.transaction('randari').objectStore('randari').getAll(); q.onsuccess = () => res(q.result.reverse()); q.onerror = () => res([]); }); }
  catch (e) { return []; }
}
async function galleryDel(id) { const d = await db(); await new Promise((res, rej) => { const tx = d.transaction('randari', 'readwrite'); tx.objectStore('randari').delete(id); tx.oncomplete = res; tx.onerror = tx.onabort = () => rej(tx.error); }); }
async function renderGallery() {
  const list = await galleryList();
  $('#galEmpty').hidden = list.length > 0;
  $('#galList').innerHTML = list.map((g) => `<figure><img src="${g.thumb}" data-open="${g.id}" alt="${esc(g.name)}"><figcaption><span>${g.kind === '360' ? '🌐 ' : ''}${esc(g.name)}<br><small>${new Date(g.date).toLocaleString(LANG)} · ${g.w}×${g.h}</small></span><span><button class="btn" data-dl="${g.id}" title="${t('Descarcă')}">⬇</button> <button class="btn danger" data-rm="${g.id}" title="${t('Șterge')}">✕</button></span></figcaption></figure>`).join('');
  const byId = Object.fromEntries(list.map((g) => [g.id, g]));
  const dl = (g) => { const a = document.createElement('a'); a.href = URL.createObjectURL(g.blob); a.download = fileName(g.kind === '360' ? 'panorama-360' : 'randare', 'png'); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  $$('#galList [data-dl]').forEach((b) => b.addEventListener('click', () => dl(byId[b.dataset.dl])));
  $$('#galList [data-open]').forEach((b) => b.addEventListener('click', () => window.open(URL.createObjectURL(byId[b.dataset.open].blob), '_blank')));
  $$('#galList [data-rm]').forEach((b) => b.addEventListener('click', async () => { try { await galleryDel(b.dataset.rm); } catch (e) { toast(t('Nu am putut șterge randarea.')); } renderGallery(); }));
}

// ---------- video tur ----------
// Un traseu automat: zbor în jurul casei, apropiere de ușa de la intrare, intrare în casă și o privire de jur împrejur (360°)
// în cea mai mare cameră. Se înregistrează direct din vederea 3D, ca fișier video.
function tourPlan() {
  const h = houseBounds(), cx = (h.x1 + h.x2) / 2, cz = (h.y1 + h.y2) / 2, R = Math.max(h.x2 - h.x1, h.y2 - h.y1, 6);
  const H = P.levels.reduce((s2, L) => s2 + levelTop(L) + SLAB, 0) || 3;
  // ușa de intrare: cea de pe fațada din față (spre +y), altfel prima
  const d = outerDoors().sort((a, b) => (b.ny - a.ny) || (a.px - b.px))[0] || null;
  let best = null, ba = 0;
  for (const r of P.levels[0].rooms) { const a = polyArea(r.pts); if (a > ba) { ba = a; best = r; } }
  const rc = best ? [best.pts.reduce((a, p) => a + p[0], 0) / best.pts.length, best.pts.reduce((a, p) => a + p[1], 0) / best.pts.length] : [cx, cz];
  const aEnd = d ? Math.atan2(d.ny, d.nx) : Math.PI / 2;
  return { cx, cz, R, H, d, rc, aEnd, r: R * 0.85 + 7 };
}
const ss = (k) => k * k * (3 - 2 * k), lerp = (a, b, k) => a + (b - a) * k;
// T între 0 și 1 → poziția și ținta camerei
function tourPose(T, pl) {
  const { cx, cz, H, d, rc, aEnd, r } = pl, V = (x, y, z) => new THREE.Vector3(x, y, z);
  const orbitPos = (k) => { const a = aEnd - 1.5 * Math.PI * (1 - k); return V(cx + Math.cos(a) * r, lerp(H + 7, EYE + 1.2, ss(k)), cz + Math.sin(a) * r); };
  const centre = V(cx, H * 0.45, cz);
  if (T < 0.45 || !d) {
    const k = d ? T / 0.45 : Math.min(1, T / 0.7);
    if (d || T < 0.7) return { pos: orbitPos(k), tgt: centre };
  }
  const out = V(d ? d.px + d.nx * 1.8 : cx, EYE, d ? d.py + d.ny * 1.8 : cz), door = V(d ? d.px - d.nx * 1.2 : cx, EYE, d ? d.py - d.ny * 1.2 : cz);
  // nu chiar în centrul camerei (acolo stă adesea mobila), ci între ușă și centru
  const room = d ? V(lerp(d.px - d.nx * 1.2, rc[0], 0.55), EYE, lerp(d.py - d.ny * 1.2, rc[1], 0.55)) : V(rc[0], EYE, rc[1]);
  if (d && T < 0.64) { // apropiere de ușă
    const k = ss((T - 0.45) / 0.19), p0 = orbitPos(1);
    return { pos: p0.clone().lerp(out, k), tgt: centre.clone().lerp(door, k) };
  }
  if (d && T < 0.74) { // prin ușă, până în mijlocul camerei
    const k = ss((T - 0.64) / 0.1), pos = k < 0.5 ? out.clone().lerp(door, k * 2) : door.clone().lerp(room, (k - 0.5) * 2);
    const ahead = room.clone().sub(door); if (ahead.lengthSq() < 0.01) ahead.set(-d.nx, 0, -d.ny); ahead.normalize();
    return { pos, tgt: pos.clone().add(k < 0.5 ? V(-d.nx, -0.05, -d.ny) : ahead.setY(-0.05)) };
  }
  // privire de jur împrejur
  const k0 = d ? 0.74 : 0.7, k = ss((T - k0) / (1 - k0));
  const dir0 = d ? Math.atan2(rc[1] - d.py, rc[0] - d.px) : 0, a = dir0 + k * Math.PI * 2;
  return { pos: room.clone(), tgt: room.clone().add(V(Math.cos(a), -0.08, Math.sin(a))) };
}
let tourRun = null;
function tourSet(T, pl) {
  const { pos, tgt } = tourPose(T, pl);
  camera.position.copy(pos); controls.target.copy(tgt); camera.lookAt(tgt); updateCeiling();
}
// ---------- „Anatomie” izometrică ----------
// Casa se rotește încet o dată (360°), văzută de sus ca într-un desen izometric (unghi 35°, obiectiv îngust),
// iar la mijlocul clipului etajele și acoperișul se ridică unul de altul, ca să se vadă ce e înăuntru, apoi se strâng la loc.
const ISO_GAP = 2.4, ISO_FOV = 22, ISO_ELEV = Math.atan(1 / Math.SQRT2); // 35,26°
const isoLift = (T) => T < 0.3 ? 0 : T < 0.45 ? ss((T - 0.3) / 0.15) : T < 0.75 ? 1 : T < 0.9 ? 1 - ss((T - 0.75) / 0.15) : 0;
function isoSet(T, pl) {
  const k = isoLift(T), n = root.children.length;
  root.children.forEach((w) => {
    if (w.userData.isoY === undefined) w.userData.isoY = w.position.y;
    const i = w.userData.level || 0; w.position.y = w.userData.isoY + i * ISO_GAP * k;
    if (i === P.levels.length - 1) w.children.forEach((c) => { if (c.userData.roof) { if (c.userData.isoY === undefined) c.userData.isoY = c.position.y; c.position.y = c.userData.isoY + ISO_GAP * 1.15 * k; } });
  });
  const lift = (n - 1) * ISO_GAP * k + ISO_GAP * 1.15 * k;
  const ext = Math.hypot(pl.R, pl.H + lift) * 0.62 + 1.5, dist = ext / Math.tan(ISO_FOV * DEG / 2);
  const a = pl.aEnd + Math.PI / 4 - T * Math.PI * 2, tgt = new THREE.Vector3(pl.cx, (pl.H + lift) * 0.45, pl.cz);
  camera.position.set(pl.cx + Math.cos(a) * Math.cos(ISO_ELEV) * dist, tgt.y + Math.sin(ISO_ELEV) * dist, pl.cz + Math.sin(a) * Math.cos(ISO_ELEV) * dist);
  controls.target.copy(tgt); camera.lookAt(tgt); updateCeiling();
}
function isoReset() {
  root.children.forEach((w) => {
    if (w.userData.isoY !== undefined) { w.position.y = w.userData.isoY; delete w.userData.isoY; }
    w.children.forEach((c) => { if (c.userData.isoY !== undefined) { c.position.y = c.userData.isoY; delete c.userData.isoY; } });
  });
}
async function recordTour(seconds, onProgress, W = 1280, H = 720, mode = 'tur') {
  const iso = mode === 'iso';
  if (!window.MediaRecorder || !renderer.domElement.captureStream) throw new Error(t('Browserul nu poate înregistra video.'));
  const pl = tourPlan(), saved = { pos: camera.position.clone(), tgt: controls.target.clone(), fov: camera.fov, walk };
  if (P.levels.length > 1 && !P.env.allLevels) { P.env.allLevels = true; syncLevelUI(); rebuild3D(); }
  if (P.cur !== 0) setLevel(0);
  walkAnim = null; camera.fov = iso ? ISO_FOV : 62;
  // clipul are mărime fixă (720p sau 1080p), indiferent cât de mare e panoul 3D pe ecran
  const pr = renderer.getPixelRatio(); renderer.setPixelRatio(1); renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix();
  const mime = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find((m2) => MediaRecorder.isTypeSupported(m2)) || '';
  const stream = renderer.domElement.captureStream(30), chunks = [];
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 10e6 } : {});
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const stopped = new Promise((r) => { rec.onstop = r; });
  rendering = true; tourRun = { stop: false };
  rec.start(250);
  const t0 = performance.now();
  try {
    await new Promise((res) => {
      const f = () => {
        const T = (performance.now() - t0) / (seconds * 1000);
        if (T >= 1 || tourRun.stop) { res(); return; }
        if (iso) isoSet(T, pl); else tourSet(T, pl);
        renderer.render(scene, camera); onProgress && onProgress(T);
        requestAnimationFrame(f);
      };
      f();
    });
  } finally {
    rec.stop(); await stopped; stream.getTracks().forEach((tr) => tr.stop());
    if (iso) isoReset();
    rendering = false; tourRun = null;
    renderer.setPixelRatio(pr); camera.position.copy(saved.pos); controls.target.copy(saved.tgt); camera.fov = saved.fov; resize3D(); controls.update(); updateCeiling(true); invalidate();
  }
  const type = (mime || 'video/webm').split(';')[0];
  return { blob: new Blob(chunks, { type }), ext: type === 'video/mp4' ? 'mp4' : 'webm' };
}
function fileName(prefix, ext) {
  const slug = (P.name || 'proiect').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${slug}-${prefix}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.${ext}`;
}

// ================= Ferestre modale și butoane =================
function openModal(id) { $(id).classList.add('open'); }
$$('.modal').forEach((m) => {
  m.addEventListener('click', (e) => { if (e.target === m || e.target.hasAttribute('data-close')) m.classList.remove('open'); });
});
$('#btnRender').addEventListener('click', () => { $('#rResult').hidden = true; $('#rBar').style.width = '0'; $('#rStatus').textContent = ''; openModal('#mRender'); });
$('#rGo').addEventListener('click', async () => {
  const W = +$('#rRes').value, H = Math.round(W / +$('#rRatio').value), S = +$('#rQual').value;
  $('#rGo').disabled = true; const t0 = performance.now();
  $('#rStatus').textContent = `${t('Se randează')} ${W}×${H}…`;
  try {
    const cv = await renderPhoto(W, H, S, (p) => { $('#rBar').style.width = (p * 100).toFixed(0) + '%'; }, $('#rAO').checked);
    const url = cv.toDataURL('image/png');
    $('#rImg').src = url; $('#rDl').href = url; $('#rDl').download = fileName('randare', 'png');
    $('#rResult').hidden = false; $('#rStatus').textContent = `${t('Gata în')} ${fmt((performance.now() - t0) / 1000)} s.`;
    galleryAdd(cv, 'foto');
  } catch (e) { console.error(e); $('#rStatus').textContent = t('Randarea nu a reușit') + ': ' + e.message; }
  $('#rGo').disabled = false;
});
$('#btn360').addEventListener('click', () => { openModal('#m360'); $('#pStatus').textContent = ''; });
$('#pGo').addEventListener('click', async () => {
  $('#pGo').disabled = true; $('#pStatus').textContent = t('Se generează…');
  await new Promise((r) => setTimeout(r, 30));
  try {
    const cv = await renderPanorama(4096);
    showPano(cv);
    const url = cv.toDataURL('image/jpeg', 0.92); $('#pDl').href = url; $('#pDl').download = fileName('panorama-360', 'jpg');
    $('#pRow').hidden = false; $('#pStatus').textContent = t('Gata. Trage în imagine ca să privești în jur.');
    galleryAdd(cv, '360');
  } catch (e) { console.error(e); $('#pStatus').textContent = t('Nu a reușit') + ': ' + e.message; }
  $('#pGo').disabled = false;
});
$('#btnGallery').addEventListener('click', () => { openModal('#mGal'); renderGallery(); });
$('#btnVideo').addEventListener('click', () => { openModal('#mVid'); $('#vStatus').textContent = ''; });
$('#vGo').addEventListener('click', async () => {
  const sec = +$('#vLen').value || 30, [vw, vh] = $('#vRes').value.split('x').map(Number);
  $('#vGo').disabled = true; $('#vRow').hidden = true; $('#mVid').classList.remove('open');
  const bar = $('#vBar'); bar.hidden = false;
  try {
    const mode = $('#vMode').value, prog = (k) => { bar.firstElementChild.style.width = (k * 100).toFixed(1) + '%'; };
    const { blob, ext } = mode === 'prezentare' ? await planuri3D.prezentare.inregistreaza({ W: vw, H: vh, secunde: sec }, prog) : await recordTour(sec, prog, vw, vh, mode);
    const url = URL.createObjectURL(blob);
    $('#vPlay').src = url; $('#vDl').href = url; $('#vDl').download = fileName(mode === 'iso' ? 'anatomie-izometrica' : mode === 'prezentare' ? 'prezentare-casa' : 'video-tur', ext);
    $('#vRow').hidden = false; $('#vStatus').textContent = `${t('Gata.')} ${(blob.size / 1048576).toFixed(1)} MB`;
  } catch (e) { console.error(e); $('#vStatus').textContent = t('Nu a reușit') + ': ' + e.message; }
  bar.hidden = true; $('#vGo').disabled = false; openModal('#mVid');
});
$('#vBar').addEventListener('click', () => { if (tourRun) tourRun.stop = true; planuri3D.prezentare.opreste(); });

$('#undo').addEventListener('click', undo); $('#redo').addEventListener('click', redo);
$('#projName').addEventListener('change', (e) => { P.name = e.target.value || t('Proiect'); commit(); });
const TPL_FN = { vila_alba: () => templateVilaNeagra(true), vila_neagra: templateVilaNeagra, curte_lux: templateCurteLux, etaj_modern: templateEtajModern, casa_tabla: templateCasaTabla, casa_o_apa: templateCasaOApa, vila_clasica: templateVilaClasica, parter_modern: templateParterModern, parter_l: templateParterL, parter_4ape: templateParter4Ape, parter_garaj: templateParterGaraj, apartament: templateApartament, casa: templateCasa, casa_etaj: templateCasaEtaj, casa_mica: templateCasaMica, casa_moderna: templateCasaModerna, vila: templateVila, bloc: templateBloc, duplex: templateDuplex, casa_familie: templateCasaFamilie, casa_scandinava: templateCasaScandinava, casa_compacta: templateCasaCompacta, casa_vacanta: templateCasaVacanta };
function renderTemplates() {
  $('#tplGrid').innerHTML = TEMPLATES.map(([k, n, d]) => `<button class="tpl" data-tpl="${k}">${k === 'gol' ? '<span class="ph">＋</span>' : `<img src="modele/${k}.webp" alt="" loading="lazy">`}<b>${t(n)}</b><small>${t(d)}</small></button>`).join('');
}
$('#btnTpl').addEventListener('click', () => { renderTemplates(); openModal('#mTpl'); });
$('#tplGrid').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tpl]'); if (!b) return;
  $('#mTpl').classList.remove('open'); storeProject(true); loadTemplate(b.dataset.tpl);
});
function loadTemplate(v) {
  P = null; (TPL_FN[v] || (() => { P = emptyProject(); }))();
  delete P.id; history = []; hIndex = -1; freshLoad = true;
  sel = null; refreshAll(); zoomFit(); setCam(v === 'apartament' || v === 'gol' || !TPL_FN[v] ? 'persp' : 'exterior'); commit();
}
// ================= Plan din poză =================
// Poza planului → JSON cu camere (dreptunghiuri în metri), uși și ferestre → pereți, camere, goluri și mobilă.
// Recunoașterea: Gemini cu cheia omului (ținută doar în acest browser) sau răspunsul lipit din Claude / Kitty.
const PF_KEY = 'planora-gemini-cheie', PF_MODEL = 'planora-gemini-model', PF_UNDER = 'planora-plan-foto';
const PF_PROMPT = `You are reading a photo of a building floor plan (it may be hand-drawn). Return ONLY one JSON object, no other text:
{"name": "short project name in Romanian",
 "imageWidthM": real-world width in meters covered by the FULL width of the image,
 "rooms": [{"name": "room name in Romanian (as written on the plan, or inferred)", "type": "living|kitchen|bedroom|bathroom|wc|hall|office|dining|storage|garage|balcony|other", "x": 0, "y": 0, "w": 0, "d": 0}],
 "doors": [{"x": 0, "y": 0, "w": 0.9, "entrance": false}],
 "windows": [{"x": 0, "y": 0, "w": 1.2}],
 "questions": ["short question for every dimension you could not read"]}
Rules:
- All numbers in meters. Origin = top-left corner of the image, x to the right, y downwards.
- Each room is an axis-aligned rectangle: x,y = its top-left corner, w = width (along x), d = depth (along y), measured between wall centre lines.
- Neighbouring rooms must share exactly the same edge coordinate (no gaps, no overlaps). Split an L-shaped room into two rectangles with the same name.
- Get the scale from the dimension labels on the plan (convert cm or mm to meters). If there are none, assume an interior door is 0.9 m wide.
- Door and window x,y = the middle of the opening, exactly on the wall line. Mark the main entrance door with "entrance": true.
- Round everything to 0.05 m.
- If a dimension you need is missing or unreadable (a wall length, a door width, which way a door opens), do NOT silently invent it: add one short question about it to "questions" (in the language given at the end) and still give your best guess in the JSON. If everything is readable, "questions" is [].
- When the user's answers to earlier questions are given below, use them and return "questions": [].`;
const PF_LANG_NAME = { ro: 'Romanian', en: 'English', ru: 'Russian', fr: 'French', de: 'German' };
const pfLangLine = () => `Language for questions: ${PF_LANG_NAME[document.documentElement.lang] || 'Romanian'}.`;
// pentru Claude / Kitty: ca în chat, întâi întreabă ce lipsește, apoi dă JSON-ul
const pfChatPrompt = () => PF_PROMPT + `\n- In this chat: if any dimension is missing or unreadable, FIRST ask me about it and wait for my answer; only then reply with the JSON.\n` + pfLangLine();
var UNDER = null; // poza de sub plan: { src, x, y, w, on, img }
function pfStatus(msg) { $('#pfStatus').textContent = msg || ''; }
function pfLoadUnder() {
  try { const u = JSON.parse(localStorage.getItem(PF_UNDER) || 'null'); if (u && u.src) pfSetUnder(u, false); } catch (e) { }
}
function pfSetUnder(u, save = true) {
  UNDER = u; if (!u) { $('#underBtn').hidden = true; try { localStorage.removeItem(PF_UNDER); } catch (e) { } draw2D(); return; }
  const img = new Image(); img.onload = () => draw2D(); img.src = u.src; UNDER.img = img;
  $('#underBtn').hidden = false; $('#underBtn').classList.toggle('on', !!u.on);
  if (save) { try { localStorage.setItem(PF_UNDER, JSON.stringify({ src: u.src, x: u.x, y: u.y, w: u.w, on: u.on })); } catch (e) { toast(t('Poza e prea mare ca să rămână după închiderea paginii.')); } }
  draw2D();
}
function drawUnderlay() {
  const u = UNDER; if (!u || !u.on || !u.img || !u.img.complete || !u.img.naturalWidth) return;
  const [sx, sy] = toS(u.x, u.y), sw = u.w * view.s, sh = sw * u.img.naturalHeight / u.img.naturalWidth;
  g2.save(); g2.globalAlpha = 0.45; g2.drawImage(u.img, sx, sy, sw, sh); g2.restore();
}
let pfPhoto = null; // { dataUrl, b64 }
function pfResize(file) {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => {
      const k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(im.src); const dataUrl = c.toDataURL('image/jpeg', 0.85); res({ dataUrl, b64: dataUrl.split(',')[1] });
    };
    im.onerror = () => rej(new Error(t('nu pot citi poza')));
    im.src = URL.createObjectURL(file);
  });
}
function pfParse(text) {
  const s = String(text || '').replace(/```(?:json)?/gi, ''), a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error(t('răspunsul nu conține JSON'));
  const d = JSON.parse(s.slice(a, b + 1));
  const num = (v) => (typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.')));
  d.rooms = (Array.isArray(d.rooms) ? d.rooms : []).map((r) => ({ name: String(r.name || ''), type: String(r.type || 'other').toLowerCase(), x: num(r.x), y: num(r.y), w: num(r.w), d: num(r.d ?? r.h) }))
    .filter((r) => [r.x, r.y, r.w, r.d].every(isFinite) && r.w >= 0.5 && r.d >= 0.5);
  if (!d.rooms.length) throw new Error(t('nu am găsit nicio cameră în răspuns'));
  const op = (l) => (Array.isArray(l) ? l : []).map((o) => ({ x: num(o.x), y: num(o.y), w: num(o.w), entrance: !!o.entrance })).filter((o) => isFinite(o.x) && isFinite(o.y));
  d.doors = op(d.doors); d.windows = op(d.windows); d.imageWidthM = num(d.imageWidthM);
  return d;
}
// aliniază marginile apropiate (sub 22 cm) ca pereții camerelor vecine să cadă unul peste altul
function pfCluster(vals) {
  const s = [...new Set(vals.map((v) => Math.round(v * 100) / 100))].sort((a, b) => a - b), groups = [];
  for (const v of s) { const g = groups[groups.length - 1]; if (g && v - g[g.length - 1] <= 0.22) g.push(v); else groups.push([v]); }
  const centers = groups.map((g) => Math.round((g.reduce((a, b) => a + b, 0) / g.length) / 0.05) * 0.05);
  return (v) => { let best = v, bd = Infinity; for (const c of centers) { const dd = Math.abs(c - v); if (dd < bd) { bd = dd; best = c; } } return { v: r2(best), d: bd }; };
}
// scoate porțiunea de perete dintre două puncte (între bucățile aceleiași camere în L)
function pfCutWall(x1, y1, x2, y2) {
  const L = dist(x1, y1, x2, y2); if (L < 0.05) return;
  const ux = (x2 - x1) / L, uy = (y2 - y1) / L, keep = [];
  for (const w of P.walls) {
    const c1 = Math.abs((w.x1 - x1) * uy - (w.y1 - y1) * ux), c2 = Math.abs((w.x2 - x1) * uy - (w.y2 - y1) * ux);
    if (c1 > 0.02 || c2 > 0.02) { keep.push(w); continue; }
    const t1 = (w.x1 - x1) * ux + (w.y1 - y1) * uy, t2 = (w.x2 - x1) * ux + (w.y2 - y1) * uy, lo = Math.min(t1, t2), hi = Math.max(t1, t2);
    if (hi <= 0.01 || lo >= L - 0.01) { keep.push(w); continue; }
    for (const [s, e] of [[lo, Math.max(lo, 0)], [Math.min(hi, L), hi]]) if (e - s >= 0.05) keep.push({ ...w, id: uid('w'), x1: r2(x1 + ux * s), y1: r2(y1 + uy * s), x2: r2(x1 + ux * e), y2: r2(y1 + uy * e) });
  }
  P.walls.length = 0; P.walls.push(...keep);
}
const PF_FLOOR = { bathroom: 'gresie', wc: 'gresie', kitchen: 'gresie', hall: 'gresie', balcony: 'gresie', storage: 'gresie', garage: 'beton' };
const PF_NAME = { living: 'Living', kitchen: 'Bucătărie', bedroom: 'Dormitor', bathroom: 'Baie', wc: 'WC', hall: 'Hol', office: 'Birou', dining: 'Sufragerie', storage: 'Debara', garage: 'Garaj', balcony: 'Balcon', other: 'Cameră' };
function pfFit(rm, list, kind) {
  const b = roomInner(rm), W = b[2] - b[0], D = b[3] - b[1];
  const fits = list.filter((L) => (W >= L.minW - 0.05 && D >= L.minD - 0.05)).sort((a, c) => c.minW * c.minD - a.minW * a.minD);
  const L = fits[0]; if (!L) return false;
  const out = []; L.build(b, out); for (const o of out) addItem(o.type, o.x, o.y, o.rot, o.extra);
  return !!kind;
}
function pfFurnish(rm, type) {
  const b = roomInner(rm), W = b[2] - b[0], D = b[3] - b[1], cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
  try {
    if (type === 'kitchen') return pfFit(rm, KITCHENS, 'k');
    if (type === 'bathroom') return pfFit(rm, BATHS, 'b');
    if (type === 'bedroom') { if (pfFit(rm, BEDROOMS, 'd')) return true; if (W >= 2.4 && D >= 2.4) { bedroom(cx, cy, 0, W >= 3); return true; } return false; }
    if (type === 'wc') { if (W >= 0.8 && D >= 1.0) { addItem('wc', b[0] + 0.4, b[1] + 0.35, 0); if (W >= 1.5) addItem('lavoar', b[0] + 1.1, b[1] + 0.26, 0, { w: 0.5, d: 0.35 }); return true; } return false; }
    if (type === 'living') { if (Math.max(W, D) >= 3.8 && Math.min(W, D) >= 3.3) { livingSet(cx, cy, W >= D ? 0 : 90); return true; } return false; }
    if (type === 'dining' && W >= 2.4 && D >= 2.4) {
      addItem('masa', cx, cy, 0, { w: 1.6 });
      for (const [dx, dy, r] of [[-0.4, -0.6, 0], [0.4, -0.6, 0], [-0.4, 0.6, 180], [0.4, 0.6, 180]]) addItem('scaun', cx + dx, cy + dy, r);
      return true;
    }
  } catch (e) { console.warn('mobilă', e); }
  return false;
}
function pfBuild(d, photo) {
  const width = parseFloat($('#pfWidth').value);
  const minX = Math.min(...d.rooms.map((r) => r.x)), minY = Math.min(...d.rooms.map((r) => r.y));
  const bw = Math.max(...d.rooms.map((r) => r.x + r.w)) - minX;
  const f = isFinite(width) && width >= 3 && bw > 0.5 ? width / bw : 1;
  const rooms = d.rooms.map((r) => ({ ...r, x: (r.x - minX) * f, y: (r.y - minY) * f, w: r.w * f, d: r.d * f }));
  const sx = pfCluster(rooms.flatMap((r) => [r.x, r.x + r.w])), sy = pfCluster(rooms.flatMap((r) => [r.y, r.y + r.d]));
  for (const r of rooms) { const x1 = sx(r.x).v, x2 = sx(r.x + r.w).v, y1 = sy(r.y).v, y2 = sy(r.y + r.d).v; Object.assign(r, { x1, y1, x2, y2 }); }
  storeProject(true);
  P = emptyProject(); P.name = String(d.name || '').slice(0, 60) || t('Casă din poză');
  const made = [];
  for (const r of rooms) {
    const type = PF_NAME[r.type] ? r.type : 'other';
    const rm = addRoom(r.x1, r.y1, r.x2, r.y2, r.name || t(PF_NAME[type]), PF_FLOOR[type] || 'stejar');
    if (rm) made.push({ rm, r, type });
  }
  // aceeași cameră împărțită în dreptunghiuri (în L): fără perete între bucăți
  for (let i = 0; i < made.length; i++) for (let j = i + 1; j < made.length; j++) {
    const A = made[i].r, B = made[j].r; if (!A.name || A.name.toLowerCase() !== String(B.name).toLowerCase()) continue;
    const ox1 = Math.max(A.x1, B.x1), ox2 = Math.min(A.x2, B.x2), oy1 = Math.max(A.y1, B.y1), oy2 = Math.min(A.y2, B.y2);
    if ((Math.abs(A.y2 - B.y1) < 0.02 || Math.abs(B.y2 - A.y1) < 0.02) && ox2 - ox1 > 0.3) { const y = Math.abs(A.y2 - B.y1) < 0.02 ? A.y2 : A.y1; pfCutWall(ox1, y, ox2, y); }
    else if ((Math.abs(A.x2 - B.x1) < 0.02 || Math.abs(B.x2 - A.x1) < 0.02) && oy2 - oy1 > 0.3) { const x = Math.abs(A.x2 - B.x1) < 0.02 ? A.x2 : A.x1; pfCutWall(x, oy1, x, oy2); }
  }
  // pereții de pe conturul casei: mai groși (30 cm)
  const onEdge = (x, y, r) => (Math.abs(x - r.x1) < 0.02 || Math.abs(x - r.x2) < 0.02) && y > r.y1 - 0.02 && y < r.y2 + 0.02 || (Math.abs(y - r.y1) < 0.02 || Math.abs(y - r.y2) < 0.02) && x > r.x1 - 0.02 && x < r.x2 + 0.02;
  for (const w of P.walls) { const mx = (w.x1 + w.x2) / 2, my = (w.y1 + w.y2) / 2; if (made.filter((m) => onEdge(mx, my, m.r)).length <= 1) w.t = 0.3; }
  // uși și ferestre: punctul se lipește de cea mai apropiată linie de perete
  const snapPt = (o) => { const x = (o.x - minX) * f, y = (o.y - minY) * f, a = sx(x), b = sy(y); return a.d <= b.d ? [a.v, y] : [x, b.v]; };
  let nd = 0, nw = 0;
  for (const o of d.doors) {
    const [x, y] = snapPt(o), w = Math.max(0.6, Math.min(2.4, (o.w || 0.9) * f));
    const ok = o.entrance ? addOpening('door', x, y, { style: 'ent_orizontal', w: Math.max(1.0, w), h: 2.3 }) : addOpening(w >= 1.3 ? 'door2' : 'door', x, y, { w });
    if (ok) nd++;
  }
  for (const o of d.windows) { const [x, y] = snapPt(o), w = Math.max(0.5, Math.min(4, (o.w || 1.2) * f)); if (addOpening('window', x, y, { w })) nw++; }
  let nf = 0;
  if ($('#pfFurn').value === '1') for (const m of made) if (pfFurnish(m.rm, m.type)) nf++;
  P.env.hour = 14;
  delete P.id; history = []; hIndex = -1; freshLoad = true; sel = null;
  refreshAll(); zoomFit(); setCam('persp'); commit();
  if (photo && isFinite(d.imageWidthM) && d.imageWidthM > 1) pfSetUnder({ src: photo.dataUrl, x: -minX * f, y: -minY * f, w: d.imageWidthM * f, on: false });
  const msg = `${t('Gata')}: ${made.length} ${t('camere')}, ${nd} ${t('uși')}, ${nw} ${t('ferestre')}${nf ? `, ${t('mobilă în')} ${nf} ${t('camere')}` : ''}. ${t('Verifică planul și corectează ce nu se potrivește.')}`;
  pfStatus(msg); toast(msg);
  $('#mPlanFoto').classList.remove('open');
  if (window.innerWidth < 900) setTimeout(() => setCam('interior'), 300);
}
$('#btnPlanFoto').addEventListener('click', () => {
  try { $('#pfKey').value = localStorage.getItem(PF_KEY) || ''; $('#pfModel').value = localStorage.getItem(PF_MODEL) || 'gemini-flash-latest'; } catch (e) { }
  pfStatus(''); $('#pfAsk').hidden = true; openModal('#mPlanFoto');
});
$('#pfPick').addEventListener('click', () => $('#pfFile').click());
$('#pfFile').addEventListener('change', async (e) => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  try { pfPhoto = await pfResize(file); $('#pfPrev').src = pfPhoto.dataUrl; $('#pfPrev').hidden = false; $('#pfName').textContent = file.name; pfStatus(''); }
  catch (err) { pfStatus(err.message); }
});
$('#pfForget').addEventListener('click', () => { try { localStorage.removeItem(PF_KEY); } catch (e) { } $('#pfKey').value = ''; pfStatus(t('Cheia a fost ștearsă din acest browser.')); });
$('#pfGo').addEventListener('click', async () => {
  if (!pfPhoto) { pfStatus(t('Alege întâi poza planului.')); return; }
  const key = $('#pfKey').value.trim(), model = ($('#pfModel').value.trim() || 'gemini-flash-latest').replace(/^models\//, '');
  if (!key) { pfStatus(t('Lipește cheia Gemini sau folosește varianta cu Claude / Kitty de mai jos.')); return; }
  if (!(lsSet(PF_KEY, key) && lsSet(PF_MODEL, model))) toast(t('Cheia nu s-a putut păstra în browser; va trebui lipită din nou data viitoare.'), 6000);
  pfQa = [];
  await pfGemini(key, model);
});
// citirea cu Gemini; answers = răspunsurile omului la întrebările de data trecută
let pfQa = [], pfLast = null;
async function pfGemini(key, model) {
  $('#pfGo').disabled = true; $('#pfAskSend').disabled = true; pfStatus(t('Gemini citește planul… (10–40 de secunde)'));
  try {
    const ac = new AbortController(), to = setTimeout(() => ac.abort(), 60000);
    const qa = pfQa.length ? '\nAnswers from the user:\n' + pfQa.map(([q, a]) => `- ${q} → ${a}`).join('\n') : '';
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ parts: [{ text: PF_PROMPT + '\n' + pfLangLine() + qa }, { inline_data: { mime_type: 'image/jpeg', data: pfPhoto.b64 } }] }], generationConfig: { temperature: 0.1, responseMimeType: 'application/json' } }), signal: ac.signal,
    }).catch((e) => { throw e.name === 'AbortError' ? new Error(t('Gemini nu a răspuns în 60 de secunde.')) : e; }).finally(() => clearTimeout(to));
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((j.error && j.error.message) || `HTTP ${r.status}`);
    const text = (((j.candidates || [])[0] || {}).content || {}).parts?.map((p) => p.text || '').join('') || '';
    pfCheck(pfParse(text));
  } catch (err) { pfStatus(t('Nu a reușit') + ': ' + err.message); }
  $('#pfGo').disabled = false; $('#pfAskSend').disabled = false;
}
// dacă pe schiță lipsesc dimensiuni, întâi întreabă omul; altfel construiește
function pfCheck(d) {
  const qs = (Array.isArray(d.questions) ? d.questions : []).map((q) => String(q).trim()).filter(Boolean).slice(0, 8);
  pfLast = d;
  if (!qs.length) { $('#pfAsk').hidden = true; pfBuild(d, pfPhoto); return; }
  $('#pfAskList').innerHTML = qs.map((q, i) => `<div class="field"><label>${esc(q)}</label><input type="text" data-pfq="${i}" placeholder="${esc(t('Răspunsul tău'))}"></div>`).join('');
  $('#pfAskList').querySelectorAll('input').forEach((el, i) => { el.dataset.q = qs[i]; });
  $('#pfAsk').hidden = false; $('#pfAskList').querySelector('input')?.focus();
  pfStatus(t('Pe schiță lipsesc câteva dimensiuni. Răspunde mai jos sau construiește cu dimensiunile ghicite.'));
}
$('#pfAskSend').addEventListener('click', async () => {
  const ans = [...$('#pfAskList').querySelectorAll('input')].map((el) => [el.dataset.q, el.value.trim()]).filter(([, a]) => a);
  if (!ans.length) { pfStatus(t('Scrie cel puțin un răspuns.')); return; }
  const key = $('#pfKey').value.trim(), model = ($('#pfModel').value.trim() || 'gemini-flash-latest').replace(/^models\//, '');
  if (!key || !pfPhoto) {
    const txt = ans.map(([q, a]) => `${q} → ${a}`).join('\n');
    try { await navigator.clipboard.writeText(txt); } catch (e) { $('#pfJson').value = txt; $('#pfJson').select(); pfStatus(t('Copiază textul din căsuță.')); return; }
    pfStatus(t('Răspunsurile sunt copiate. Trimite-le în Claude sau Kitty și lipește aici noul JSON.')); return;
  }
  pfQa = pfQa.concat(ans); await pfGemini(key, model);
});
$('#pfAskBuild').addEventListener('click', () => { if (!pfLast) return; $('#pfAsk').hidden = true; pfBuild(pfLast, pfPhoto); });
$('#pfCopy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(pfChatPrompt()); pfStatus(t('Instrucțiunea e copiată. Trimite-o în Claude sau Kitty împreună cu poza planului.')); }
  catch (e) { $('#pfJson').value = pfChatPrompt(); $('#pfJson').select(); pfStatus(t('Copiază textul din căsuță.')); }
});
$('#pfBuild').addEventListener('click', () => {
  try { pfQa = []; pfCheck(pfParse($('#pfJson').value)); } catch (err) { pfStatus(t('Nu pot construi') + ': ' + err.message); }
});
$('#pfUnder').addEventListener('click', () => {
  if (!pfPhoto) { pfStatus(t('Alege întâi poza planului.')); return; }
  const w = parseFloat($('#pfWidth').value);
  pfSetUnder({ src: pfPhoto.dataUrl, x: 0, y: 0, w: isFinite(w) && w >= 3 ? w : 12, on: true });
  $('#mPlanFoto').classList.remove('open'); setTool('wall');
  toast(t('Poza e sub plan. Desenează pereții peste ea; butonul „Poza planului” o ascunde.'));
});
$('#underBtn').addEventListener('click', () => { if (!UNDER) return; UNDER.on = !UNDER.on; pfSetUnder(UNDER); });
pfLoadUnder();

$('#btnExport').addEventListener('click', () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(P, null, 1)], { type: 'application/json' }));
  a.download = fileName('proiect', 'json'); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
});
$('#btnImport').addEventListener('click', () => $('#fileIn').click());
$('#fileIn').addEventListener('change', async (e) => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    if (!Array.isArray(d.levels) && (!Array.isArray(d.walls) || !Array.isArray(d.items))) throw new Error(t('fișierul nu e un proiect Planora'));
    storeProject(true);
    P = normalize(d); delete P.id; history = []; hIndex = -1;
    sel = null; refreshAll(); zoomFit(); commit(); storeProject(true); renderProjects(); toast(t('Proiect deschis.'));
  } catch (err) { toast(t('Nu pot deschide fișierul') + ': ' + err.message); }
  e.target.value = '';
});
function planCanvas(o = {}) {
  const prev = { ...view }, prevSel = sel, prevStyle = planStyle, prevCur = P.cur; sel = null;
  if (o.level != null) P.cur = o.level;
  const b = o.bounds || bounds(), s = o.s || 80, pad = o.pad ?? 1.2; planStyle = o.style || null;
  const W = Math.round((b.x2 - b.x1 + pad * 2) * s), H = Math.round((b.y2 - b.y1 + pad * 2) * s);
  const oldW = c2d.width, oldH = c2d.height, oldDpr = dpr;
  // desenează pe o pânză separată la scară fixă; orice s-ar întâmpla, editorul revine exact cum era
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const r = c2d.getBoundingClientRect;
  try {
    view.s = s; view.ox = (pad - b.x1) * s; view.oy = (pad - b.y1) * s;
    c2d.getBoundingClientRect = () => ({ width: W, height: H, left: 0, top: 0 });
    c2d.width = W; c2d.height = H; dpr = 1;
    draw2D();
    cv.getContext('2d').drawImage(c2d, 0, 0);
  } finally {
    c2d.getBoundingClientRect = r; Object.assign(view, prev); sel = prevSel; planStyle = prevStyle; P.cur = prevCur; dpr = oldDpr; c2d.width = oldW; c2d.height = oldH; draw2D();
  }
  return cv;
}
$('#btnPlan').addEventListener('click', () => {
  const a = document.createElement('a'); a.href = planCanvas().toDataURL('image/png'); a.download = fileName('plan-2d', 'png'); a.click();
});
$('#zoomFit').addEventListener('click', zoomFit);
$$('#viewBtns .chip[data-view]').forEach((b) => b.addEventListener('click', () => {
  $$('#viewBtns .chip[data-view]').forEach((x) => x.classList.toggle('on', x === b));
  const st = $('#stage'); st.classList.remove('split', 'only2d', 'only3d'); st.classList.add(b.dataset.view);
  setTimeout(() => { resize2D(); resize3D(); }, 0);
}));
// ---------- bare de instrumente (se deschid și se închid) și proiectul pe tot ecranul ----------
const WIDE = () => matchMedia('(min-width: 1001px)').matches;
const UI_KEY = 'planora-ui';
const uiState = (() => { try { const v = JSON.parse(localStorage.getItem(UI_KEY) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch (e) { return {}; } })();
const uiSave = () => { try { localStorage.setItem(UI_KEY, JSON.stringify(uiState)); } catch (e) { console.warn('Planora: aranjarea panourilor nu s-a putut păstra', e); } };
function setTray(id, open) {
  const tr = $(id); tr.classList.toggle('open', open);
  tr.querySelector('.tray-btn').setAttribute('aria-expanded', String(open));
  // cât alegi dintr-o bară pe un ecran strâmt, modul persoană (și pe telefon bara cealaltă) se dau la o parte
  $('#v3d').classList.toggle('picking', !roomy() && $('#camTray').classList.contains('open'));
  $('#v3d').classList.toggle('picking-tools', !roomy() && $('#toolsTray').classList.contains('open'));
  placeWalk();
}
// modul persoană stă sub bara de cameră când s-ar suprapune, dar nu iese din vederea 3D și nu coboară peste bara Instrumente
function placeWalk() {
  const wh = $('#walkHint'), ct = $('#camTray'), v = $('#v3d'); if (!wh || !ct || !v) return;
  wh.style.top = '';
  if (wh.hidden || !ct.classList.contains('open')) return;
  const a = wh.getBoundingClientRect(), b = ct.getBoundingClientRect(), vr = v.getBoundingClientRect();
  if (a.right <= b.left || b.right <= a.left || a.top >= b.bottom) return;
  let limit = vr.height - a.height - 56;
  const tb = $('#toolsTray.open #toolsTrayBody');
  if (tb) { const r = tb.getBoundingClientRect(); if (!(a.right <= r.left || r.right <= a.left)) limit = Math.min(limit, r.top - vr.top - a.height - 6); }
  wh.style.top = Math.max(40, Math.min(b.bottom - vr.top + 6, limit)) + 'px';
}
new MutationObserver(placeWalk).observe($('#walkHint'), { attributes: true, attributeFilter: ['hidden'] });
// pe calculator barele stau deschise (dacă nu le-ai închis tu), dar nu când vederea 3D e prea îngustă; pe telefon și tabletă stau închise
const roomy = () => WIDE() && $('#v3d').offsetWidth >= 480;
// ce ai deschis tu de mână pe calculator rămâne deschis; altfel barele stau deschise doar când e loc
const trayOpen = (k) => WIDE() && (uiState[k] === true || (roomy() && uiState[k] !== false));
function trayDefaults() { setTray('#toolsTray', trayOpen('tools')); setTray('#camTray', trayOpen('cam')); }
trayDefaults();
matchMedia('(min-width: 1001px)').addEventListener('change', trayDefaults);
let roomyWas = roomy();
new ResizeObserver(() => { const r = roomy(); if (r !== roomyWas) { roomyWas = r; trayDefaults(); } else placeWalk(); }).observe($('#v3d'));
$('#toolsTrayBtn').addEventListener('click', () => { const o = !$('#toolsTray').classList.contains('open');
  // vederea 3D prea scundă pentru instrumente (telefon culcat în 2D + 3D): trecem pe 3D, ca bara să încapă
  if (o && $('#v3d').offsetHeight < 240) { const b3 = $('#viewBtns [data-view="only3d"]'); if (b3 && !b3.classList.contains('on')) b3.click(); }
  setTray('#toolsTray', o); if (o && !roomy()) setTray('#camTray', false); if (WIDE()) { uiState.tools = o; uiSave(); } });
$('#camTrayBtn').addEventListener('click', () => { const o = !$('#camTray').classList.contains('open'); setTray('#camTray', o); if (o && !roomy()) setTray('#toolsTray', false); if (WIDE()) { uiState.cam = o; uiSave(); } });
// pe telefon (și când vederea 3D e strâmtă) e deschisă o singură bară; după ce alegi o cameră sau un instrument, bara se închide singură
$('#camBtns').addEventListener('click', (e) => { if (e.target.closest('[data-cam]') && !roomy()) setTray('#camTray', false); });
$('#toolsTrayBody').addEventListener('click', (e) => { if (e.target.closest('button') && !roomy()) setTray('#toolsTray', false); });
// eticheta barei de cameră arată camera aleasă
new MutationObserver(() => { const on = $('#camBtns .chip.on'); $('#camTrayLbl').textContent = on ? on.textContent : t('Unghi de vedere'); }).observe($('#camBtns'), { subtree: true, attributes: true, attributeFilter: ['class'] });
// panourile din părți: pe calculator se ascund cu ‹ ›, pe telefon se închid și când atingi proiectul
function sides() { $('.main').classList.toggle('no-left', !!uiState.noLeft); $('.main').classList.toggle('no-right', !!uiState.noRight); $('#edgeL').textContent = uiState.noLeft ? '›' : '‹'; $('#edgeR').textContent = uiState.noRight ? '‹' : '›'; }
sides();
$('#edgeL').addEventListener('click', () => { uiState.noLeft = !uiState.noLeft; uiSave(); sides(); });
$('#edgeR').addEventListener('click', () => { uiState.noRight = !uiState.noRight; uiSave(); sides(); });
$('#stage').addEventListener('pointerdown', () => { if (!WIDE()) { $('#left').classList.remove('show'); $('#right').classList.remove('show'); } });
// ⛶ proiectul pe tot ecranul: fără bara de sus și fără panouri; încă o apăsare le aduce înapoi
function setFocus(on) {
  $('.app').classList.toggle('focus', on); $('#focusBtn').classList.toggle('on', on);
  const el = document.documentElement;
  if (on && !document.fullscreenElement && el.requestFullscreen) el.requestFullscreen().catch(() => { /* fără ecran întreg al browserului: rămâne modul fără panouri */ });
  if (!on && document.fullscreenElement) document.exitFullscreen().catch((e) => console.warn(e));
  setTimeout(() => { resize2D(); resize3D(); }, 50);
}
$('#focusBtn').addEventListener('click', () => setFocus(!$('.app').classList.contains('focus')));
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !$('.app').classList.contains('focus') || $('.modal.open')) return;
  if (e.target.closest && e.target.closest('input, select, textarea') || wallChain || pathDraft || roomDraft || (measure && measure.active)) return; // Esc termină întâi desenul
  setFocus(false);
});
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && $('.app').classList.contains('focus') && !$('.modal.open')) setFocus(false); });
$('#mLeft').addEventListener('click', () => { $('#left').classList.toggle('show'); $('#right').classList.remove('show'); });
$('#mRight').addEventListener('click', () => { $('#right').classList.toggle('show'); $('#left').classList.remove('show'); });

window.addEventListener('keydown', (e) => {
  if (e.target.matches('input, select, textarea')) return;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
  else if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicateSel(); }
  else if (e.key === 'Delete' || e.key === 'Backspace') { if (sel) { e.preventDefault(); deleteSel(); } }
  else if (e.key === 'Escape') { if (pathDraft) endPath(); else if (wallChain) endWall(); else { sel = null; setTool('select'); renderProps(); highlight3D(); } }
  else if (e.key.toLowerCase() === 'r' && sel && sel.kind === 'item') { const it = findSel(); it.rot = (it.rot + 90) % 360; changed(); }
});

let toastT;
function toast(msg, ms = 2600) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms); }

new ResizeObserver(() => { resize2D(); resize3D(); }).observe($('#stage'));

// ================= Proiectele mele =================
// Fiecare proiect se păstrează separat în browser; lista ține numele, data și o miniatură.
const LIST_KEY = 'planora-proiecte-v1', PKEY = (id) => 'planora-p-' + id;
const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
function lsSet(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
// când memoria browserului e plină, omul află o dată (până la prima salvare reușită) că proiectul NU s-a salvat
let quotaWarned = false;
function lsOk(ok) {
  if (ok) { quotaWarned = false; return true; }
  if (!quotaWarned) { quotaWarned = true; toast(t('Memoria browserului e plină: proiectul NU s-a salvat. Apasă Export ca să nu-l pierzi.'), 9000); }
  return false;
}
const lsDel = (k) => { try { localStorage.removeItem(k); } catch (e) { } };
function projList() { try { return JSON.parse(lsGet(LIST_KEY) || '[]'); } catch (e) { return []; } }
let storeT = 0, freshLoad = false;
function scheduleStore() {
  // un șablon deschis și neatins nu se adaugă în listă
  if (freshLoad) { freshLoad = false; return; }
  clearTimeout(storeT); storeT = setTimeout(() => storeProject(false), 600);
}
function thumb3D() {
  const src = renderer.domElement; if (!src.width || !src.height || host3.offsetWidth < 3) return null;
  renderer.render(scene, camera);
  const c = document.createElement('canvas'); c.width = 320; c.height = 180;
  const k = Math.max(320 / src.width, 180 / src.height), w = src.width * k, h = src.height * k;
  c.getContext('2d').drawImage(src, (320 - w) / 2, (180 - h) / 2, w, h);
  return c.toDataURL('image/jpeg', 0.72);
}
function storeProject(withThumb) {
  clearTimeout(storeT);
  if (!P.levels.some((L) => L.walls.length || L.items.length) && !P.id) return;
  if (!P.id) P.id = uid('p');
  const okP = lsSet(PKEY(P.id), snapshot()), okS = lsSet(STORE_KEY, snapshot());
  lsOk(okP && okS);
  const list = projList(), old = list.find((x) => x.id === P.id);
  const entry = { id: P.id, name: P.name, updated: Date.now(), area: allRooms().reduce((a, r) => a + polyArea(r.pts), 0), thumb: (withThumb && thumb3D()) || (old && old.thumb) || null };
  const next = [entry, ...list.filter((x) => x.id !== P.id)];
  if (!lsSet(LIST_KEY, JSON.stringify(next))) { entry.thumb = null; lsSet(LIST_KEY, JSON.stringify(next.map((x) => ({ ...x, thumb: null })))); }
}
function openProject(id) {
  const raw = lsGet(PKEY(id)); if (!raw) return;
  let d; try { d = normalize(JSON.parse(raw)); } catch (e) { toast(t('Proiectul e deteriorat și nu se poate deschide.')); return; }
  storeProject(true);
  P = d; P.id = id; history = []; hIndex = -1;
  sel = null; refreshAll(); zoomFit(); setCam('persp'); commit(); lsSet(STORE_KEY, snapshot());
  $('#mProj').classList.remove('open'); toast(t('Proiect deschis.'));
}
function renderProjects() {
  const list = projList(), when = (ms) => new Date(ms).toLocaleString(LANG, { dateStyle: 'medium', timeStyle: 'short' });
  $('#pjList').innerHTML = list.map((p) => `<figure data-id="${p.id}">
    ${p.thumb ? `<img src="${p.thumb}" alt="" data-open="${p.id}">` : `<div class="ph" data-open="${p.id}">🏠</div>`}
    ${p.id === P.id ? `<span class="cur">${t('Deschis acum')}</span>` : ''}
    <figcaption><b>${esc(p.name || t('Proiect'))}</b><small>${fmt(p.area || 0)} m² · ${when(p.updated)}</small></figcaption>
    <div class="acts">${p.id !== P.id ? `<button class="btn sm" data-open="${p.id}">${t('Deschide')}</button>` : ''}<button class="btn sm" data-dup="${p.id}">${t('Dublează')}</button><button class="btn sm danger" data-del="${p.id}">${t('Șterge')}</button></div>
  </figure>`).join('');
}
$('#pjList').classList.add('pj');
$('#btnProj').addEventListener('click', () => { storeProject(true); renderProjects(); openModal('#mProj'); });
$('#pjList').addEventListener('click', (e) => {
  const b = e.target.closest('[data-open],[data-dup],[data-del]'); if (!b) return;
  if (b.dataset.open) { if (b.dataset.open !== P.id) openProject(b.dataset.open); return; }
  if (b.dataset.dup) {
    const raw = lsGet(PKEY(b.dataset.dup)); if (!raw) return;
    let d; try { d = JSON.parse(raw); } catch (e) { d = null; }
    if (!d || typeof d !== 'object') { toast(t('Proiectul e deteriorat și nu se poate deschide.')); return; }
    const id = uid('p'), src = projList().find((x) => x.id === b.dataset.dup) || {};
    d.id = id; d.name = (d.name || t('Proiect')) + ' · ' + t('Copie');
    lsSet(PKEY(id), JSON.stringify(d));
    lsSet(LIST_KEY, JSON.stringify([{ ...src, id, name: d.name, updated: Date.now() }, ...projList()]));
    renderProjects(); return;
  }
  if (b.dataset.del) {
    const it = projList().find((x) => x.id === b.dataset.del);
    if (!confirm(t('Ștergi proiectul') + ` „${it ? it.name : ''}”?`)) return;
    lsDel(PKEY(b.dataset.del)); lsSet(LIST_KEY, JSON.stringify(projList().filter((x) => x.id !== b.dataset.del)));
    if (b.dataset.del === P.id) delete P.id;
    renderProjects();
  }
});
$('#pjNew').addEventListener('click', () => { storeProject(true); loadTemplate('gol'); $('#mProj').classList.remove('open'); });
$('#pjCopy').addEventListener('click', () => {
  storeProject(true);
  P.id = uid('p'); P.name = P.name + ' · ' + t('Copie'); $('#projName').value = P.name;
  storeProject(true); renderProjects(); toast(t('Proiect salvat.'));
});

// ================= Calculator de costuri =================
// Cantitățile vin automat din proiect (toate nivelurile); prețurile sunt orientative și se pot schimba.
const PRICE_KEY = 'planora-preturi-v1';
// țara implicită urmează limba paginii (ro → Moldova, en → Marea Britanie, de, fr, ru)
const LANG_REGION = { ro: 'md', en: 'uk', de: 'de', fr: 'fr', ru: 'ru', nl: 'nl' };
const costState = (() => { const d = { region: LANG_REGION[LANG] || 'md', roof: '', mine: {}, labour: false, tools: {} }; try { const v = { ...d, ...JSON.parse(localStorage.getItem(PRICE_KEY) || '{}') }; if (!REGIONS[v.region]) v.region = d.region; v.tools = v.tools || {}; return v; } catch (e) { return d; } })();
// prețurile actualizate: preturi.json se citește la fiecare deschidere a paginii (fără cache vechi)
let priceFileP = null;
function loadPriceFile() {
  return priceFileP || (priceFileP = fetch('preturi.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).then((d) => applyPriceFile(d)).catch(() => { priceFileP = null; return false; }));
}
function saveCost() { lsOk(lsSet(PRICE_KEY, JSON.stringify(costState))); }
const money = (v, R) => { const dec = Math.abs(v) < 20 && v % 1 ? 2 : R.dec; return `${v.toLocaleString(LANG, { minimumFractionDigits: dec, maximumFractionDigits: dec })} ${R.cur}`; };
function costData() {
  const R = REGIONS[costState.region] || REGIONS.md, rk = REGIONS[costState.region] ? costState.region : 'md';
  const roofCover = ROOF_COVERS.includes(costState.roof) ? costState.roof : (['nl', 'de', 'fr', 'uk'].includes(rk) ? 'tigla_ceramica' : 'tigla_metalica');
  const mine = (costState.mine[costState.region] = costState.mine[costState.region] || {});
  const lines = costLines(quantities(), P.env, { roofCover }).map((l) => {
    const { name, unit, r } = PRICES[l.key], [lo, hi] = r[rk];
    const price = mine[l.key] != null ? mine[l.key] : +((lo + hi) / 2).toFixed(lo < 20 ? 2 : R.dec);
    return { ...l, name, unit, lo, hi, price, total: l.qty * price };
  });
  const sum = (f) => lines.reduce((a, l) => a + f(l), 0);
  const tot = { mid: sum((l) => l.total), lo: sum((l) => l.qty * l.lo), hi: sum((l) => l.qty * l.hi) };
  const lab = costState.labour ? R.labour : 0;
  // unelte: cele bifate intră în total
  const tools = Object.entries(TOOLS).map(([k, tl]) => { const [lo, hi] = tl.r[rk], price = mine['t_' + k] != null ? mine['t_' + k] : +((lo + hi) / 2).toFixed(lo < 20 ? 2 : R.dec); return { key: k, name: tl.name, lo, hi, price, on: !!costState.tools[k] }; });
  const toolSum = tools.reduce((a, x) => a + (x.on ? x.price : 0), 0);
  return { R, lines, tot, lab, roofCover, tools, toolSum };
}
function costTableHTML(editable) {
  const { R, lines, tot, lab, tools, toolSum } = costData();
  let g = '', h = `<table class="cost"><tr><th>${t('Material')}</th><th>${t('Cantitate')}</th><th>${t('Preț unitar')}</th><th>${t('Total')}</th></tr>`;
  for (const l of lines) {
    if (l.group !== g) { g = l.group; h += `<tr><th colspan="4">${t(g)}</th></tr>`; }
    const q = l.unit === 'buc' || l.unit === 'saci' || l.unit === 'L' ? Math.ceil(l.qty).toLocaleString(LANG) : fmt(l.qty, 1);
    h += `<tr><td>${t(l.name)}</td><td>${q} ${t(l.unit)}</td><td>${editable ? `<input type="number" min="0" step="any" data-price="${l.key}" value="${l.price}">` : money(l.price, R)} <small>${t('interval')} ${money(l.lo, R)}–${money(l.hi, R)}</small></td><td><b>${money(l.total, R)}</b></td></tr>`;
  }
  h += `<tr class="sum"><th colspan="3">${t('Total materiale')}</th><th>${money(tot.mid, R)}</th></tr>`;
  h += `<tr><td colspan="3">${t('Interval estimat (cel mai ieftin – cel mai scump)')}</td><td>${money(tot.lo, R)} – ${money(tot.hi, R)}</td></tr>`;
  if (lab) h += `<tr><td colspan="3">${t('Manoperă (estimare)')}</td><td>${money(tot.mid * lab, R)}</td></tr><tr class="sum"><th colspan="3">${t('Total cu manoperă')}</th><th>${money(tot.mid * (1 + lab), R)}</th></tr>`;
  if (toolSum) h += `<tr><td colspan="3">${t('Unelte bifate')}</td><td>${money(toolSum, R)}</td></tr><tr class="sum"><th colspan="3">${t('Total cu unelte')}</th><th>${money(tot.mid * (1 + lab) + toolSum, R)}</th></tr>`;
  if (R.eur) h += `<tr><td colspan="3">${t('Echivalent în euro')} (1 € ≈ ${R.eur} ${R.cur})</td><td>≈ ${Math.round((tot.mid * (1 + lab) + toolSum) / R.eur).toLocaleString(LANG)} €</td></tr>`;
  h += '</table>';
  // uneltele: tabel separat, cu bife
  const shown = editable ? tools : tools.filter((x) => x.on);
  if (shown.length) {
    h += `<h3>${t('Unelte pentru construcție')}</h3><table class="cost"><tr>${editable ? `<th style="width:64px">${t('Cumpăr')}</th>` : ''}<th>${t('Unealtă')}</th><th>${t('Preț')}</th></tr>`;
    for (const x of shown) h += `<tr>${editable ? `<td><input type="checkbox" data-tool="${x.key}" ${x.on ? 'checked' : ''} aria-label="${esc(t(x.name))}"></td>` : ''}<td>${t(x.name)}</td><td>${editable ? `<input type="number" min="0" step="any" data-price="t_${x.key}" value="${x.price}">` : money(x.price, R)} <small>${t('interval')} ${money(x.lo, R)}–${money(x.hi, R)}</small></td></tr>`;
    h += '</table>';
  }
  return h;
}
function renderCost() {
  const { R, roofCover } = costData();
  $('#cRegion').value = costState.region; $('#cRoof').value = roofCover; $('#cLabour').checked = !!costState.labour;
  $('#costBody').innerHTML = costTableHTML(true) +
    `<p class="hint">${t('Prețuri actualizate la')}: <b>${PRICE_INFO.updated}</b></p><p class="hint">${t(R.note)} ${t('Prețurile sunt orientative (noiembrie 2026) și se schimbă des. Verifică prețul la magazin înainte să cumperi; poți scrie prețul tău în tabel și se păstrează.')}</p>
     <p class="hint">${t('Cantitățile includ 10% rezervă la pardoseli și acoperiș. Fundația este o estimare (bandă 40 × 90 cm sub pereții exteriori).')}</p>
     <h3>${t('Unde găsești materialele')}</h3><div class="shops">${R.shops.map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener">${n} ↗</a>`).join('')}</div>`;
  $$('#costBody [data-tool]').forEach((cb) => cb.addEventListener('change', () => { if (cb.checked) costState.tools[cb.dataset.tool] = 1; else delete costState.tools[cb.dataset.tool]; saveCost(); renderCost(); }));
  $$('#costBody [data-price]').forEach((inp) => inp.addEventListener('change', () => {
    const v = parseFloat(inp.value); const m = costState.mine[costState.region];
    if (isFinite(v) && v >= 0) m[inp.dataset.price] = v; else delete m[inp.dataset.price];
    saveCost(); renderCost();
  }));
}
$('#cRoof').innerHTML = ROOF_COVERS.map((k) => `<option value="${k}">${t(PRICES[k].name)}</option>`).join('');
$('#cRegion').innerHTML = Object.entries(REGIONS).map(([k, r]) => `<option value="${k}">${t(r.name)} (${r.cur})</option>`).join('');
$('#cRegion').addEventListener('change', (e) => { costState.region = e.target.value; costState.roof = ''; saveCost(); renderCost(); });
$('#cRoof').addEventListener('change', (e) => { costState.roof = e.target.value; saveCost(); renderCost(); });
$('#cLabour').addEventListener('change', (e) => { costState.labour = e.target.checked; saveCost(); renderCost(); });
$('#cReset').addEventListener('click', () => { costState.mine[costState.region] = {}; saveCost(); renderCost(); });
$('#cPrint').addEventListener('click', () => { document.body.classList.add('print-cost'); window.print(); setTimeout(() => document.body.classList.remove('print-cost'), 500); });
$('#btnCost').addEventListener('click', () => { renderCost(); openModal('#mCost'); loadPriceFile().then((ok) => { if (ok) renderCost(); }); });
loadPriceFile();

// ================= Fișa pentru client =================
// O pagină de prezentare a proiectului: randare 3D, plan, camere și cantități. Se tipărește sau se salvează ca PDF.
$('#btnSheet').addEventListener('click', async () => {
  openModal('#mSheet');
  const sh = $('#sheet'); sh.innerHTML = ''; $('#shStatus').textContent = t('Pregătesc fișa…'); $('#shPrint').disabled = true;
  await new Promise((r) => setTimeout(r, 30));
  try {
    const plans = []; eachLevel((L) => { if (L.walls.length || L.rooms.length) plans.push([L.name, planCanvas().toDataURL('image/png')]); });
    // dacă nu ești în interior, imaginea folosește o vedere de ansamblu bine încadrată, apoi camera revine unde era
    const keep = { pos: camera.position.clone(), tgt: controls.target.clone(), fov: camera.fov, aspect: camera.aspect, chip: $('#camBtns .chip.on') };
    if (!cameraInside()) { camera.aspect = 16 / 9; setCam('persp'); camera.position.lerp(controls.target, 0.1); controls.update(); }
    let img;
    try { img = (await renderPhoto(1600, 900, 12, null, true)).toDataURL('image/jpeg', 0.9); }
    finally {
      camera.position.copy(keep.pos); controls.target.copy(keep.tgt); camera.fov = keep.fov; camera.aspect = keep.aspect; camera.updateProjectionMatrix(); controls.update();
      $$('#camBtns .chip').forEach((x) => x.classList.toggle('on', x === keep.chip)); invalidate();
    }
    const area = allRooms().reduce((a, r) => a + polyArea(r.pts), 0), multi = P.levels.length > 1;
    const date = new Date().toLocaleDateString(LANG, { dateStyle: 'long' });
    sh.innerHTML = `<div class="sh-head"><div><div class="brand">Planora 3D</div><h1>${esc(P.name)}</h1></div><div>${date}</div></div>
      <div class="meta"><span>${t('Client')}</span><div contenteditable="true" data-ph="1"></div><span>${t('Observații')}</span><div contenteditable="true"></div></div>
      <img src="${img}" alt="">
      <div class="two">
        <div>${plans.map(([n, src]) => `<h3>${t('Plan 2D')}${multi ? ' · ' + esc(n) : ''}</h3><img src="${src}" alt="" style="background:#fff;border:1px solid var(--line)">`).join('')}</div>
        <div><h3>${t('Camere')}</h3><table><tr><th>${t('Cameră')}</th><th>${t('Pardoseală')}</th><th>${t('Suprafață')}</th></tr>
          ${P.levels.map((L) => (multi ? `<tr><th colspan="3">${esc(L.name)}</th></tr>` : '') + L.rooms.map((r) => `<tr><td>${esc(r.name)}</td><td>${t(FLOORS[r.floor] ? FLOORS[r.floor].name : r.floor)}</td><td>${fmt(polyArea(r.pts))} m²</td></tr>`).join('')).join('')}
          <tr><th>${t('Total')}</th><th></th><th>${fmt(area)} m²</th></tr></table>
          <h3>${t('Materiale estimate')}</h3>${qtyTable('')}</div>
      </div>
      <div><h3>${t('Cost estimativ al materialelor')} · ${t((REGIONS[costState.region] || REGIONS.md).name)}</h3>${costTableHTML(false)}
      </div>
      <p class="foot">${t('Cantitățile sunt estimative, fără pierderi și fără fundație. Golurile ușilor și ferestrelor sunt scăzute.')}</p>`;
    $('#shStatus').textContent = '';
  } catch (e) { console.error(e); $('#shStatus').textContent = t('Nu a reușit') + ': ' + e.message; }
  $('#shPrint').disabled = false;
});
$('#shPrint').addEventListener('click', () => window.print());

// ================= Robotul Arhitect: casa din dimensiuni =================
// Primește planul făcut de js/arhitect.js (camere, uși, ferestre, scară, garaj) și construiește proiectul:
// pereții (cei de afară de 30 cm), golurile, mobila din fiecare cameră și o curte simplă în față.
// Spațiu liber (regula lui Igor): pe lângă uși cel puțin 50 cm și în fața lor 70 cm (90 cm drept în dreptul ușii,
// plus arcul foii); în fața dulapurilor, frigiderului, mașinii de spălat etc. 70 cm (la obiectele din baie 60 cm);
// la picioarele patului 60 cm; nimic înalt în fața ferestrelor. `problemeLiber` spune ce nu respectă regula,
// `arhLiber` repară: mută ușa sau fereastra pe același perete, mută toată mobila camerei, apoi fiecare piesă;
// piesele mici care tot nu au loc se scot.
const LIBER = { lat: 0.5, fata: 0.7, drept: 0.9 };
const FATA = [[/^(lavoar|wc|bideu|masina_spalat|uscator|canapea)/, 0.6], [/^(dulap|comoda|raft|frigider|coloana|bucatarie|bufet|biblioteca|vitrina|cuptor|corp)/, 0.7], [/^pat/, 0.6]];
const LIBER_SCOT = /^(fotoliu|comoda|raft|masuta|scaun|planta|puf|taburet|lampadar|noptiera|cos|pouf)/;
// piese care stau cu spatele lipit de perete (nu „plutesc” în mijlocul camerei)
const PERETE = /^(pat|dulap|raft|bucatarie|coloana|frigider|wc|lavoar|cada(?!_libera)|dus|masina_spalat|comoda)/;
function lbPerete(it, b) {
  if (!PERETE.test(it.type)) return true;
  // dușul și cada: ajunge să atingă un perete cu oricare latură (de obicei stau în colț)
  if (/^(dus|cada)/.test(it.type)) { const f = lbBox(INST.footprint(it)); return f[0] - b[0] <= 0.08 || b[2] - f[2] <= 0.08 || f[1] - b[1] <= 0.08 || b[3] - f[3] <= 0.08; }
  const r = (it.rot || 0) * DEG, s = Math.sin(r), c = Math.cos(r), px = it.x + it.d / 2 * s, py = it.y - it.d / 2 * c;
  const d = Math.abs(s) > 0.5 ? (s > 0 ? b[2] - px : px - b[0]) : (c > 0 ? py - b[1] : b[3] - py);
  return d <= 0.08 && d >= -0.03;
}
const lbBox = (poly) => [Math.min(...poly.map((p) => p[0])), Math.min(...poly.map((p) => p[1])), Math.max(...poly.map((p) => p[0])), Math.max(...poly.map((p) => p[1]))];
const lbHit = (a, b, m = 0.01) => a[0] < b[2] - m && b[0] < a[2] - m && a[1] < b[3] - m && b[1] < a[3] - m;
const lbSolid = (it) => !/^(covor|lustra|lampa_tavan|spot|candelabru|aplica|tablou|oglinda|hota|suspendat|calorifer|perdea|scara|masina$)/.test(it.type) && (it.elev || 0) < 1.2 && it.h > 0.05;
const lbKitchen = (it) => /^(bucatarie|coloana|frigider|insula|cuptor|corp)/.test(it.type);
// zona din fața obiectului (partea lui din față e spre +y la rot 0)
function lbFata(it) {
  const f = FATA.find(([re]) => re.test(it.type)); if (!f) return null;
  const r = (it.rot || 0) * DEG, c = Math.cos(r), s = Math.sin(r), hw = it.w / 2 - 0.05;
  return lbBox([[-hw, it.d / 2 + 0.02], [hw, it.d / 2 + 0.02], [hw, it.d / 2 + f[1]], [-hw, it.d / 2 + f[1]]].map(([lx, ly]) => [it.x + lx * c - ly * s, it.y + lx * s + ly * c]));
}
function lbCtx(L) {
  const rooms = L.rooms.filter((r) => r.pts && r.pts.length >= 3), usi = [], geam = [];
  for (const o of L.openings) {
    const w = L.walls.find((x) => x.id === o.wall); if (!w) continue;
    const l = Math.hypot(w.x2 - w.x1, w.y2 - w.y1); if (l < 0.01) continue;
    const ux = (w.x2 - w.x1) / l, uy = (w.y2 - w.y1) / l, nx = -uy, ny = ux, at = (s, n) => [w.x1 + ux * s + nx * n, w.y1 + uy * s + ny * n];
    const rect = (s1, s2, n1, n2) => lbBox([at(s1, n1), at(s2, n1), at(s2, n2), at(s1, n2)]);
    if ((o.type === 'door' || o.style === 'balcon') && !/^garaj/.test(o.style || '')) for (const sd of [1, -1]) {
      const t0 = w.t / 2 * sd;
      usi.push({ o, b: rect(o.pos - o.w / 2 - LIBER.lat, o.pos + o.w / 2 + LIBER.lat, t0, t0 + LIBER.fata * sd) });
      usi.push({ o, b: rect(o.pos - o.w / 2 - 0.05, o.pos + o.w / 2 + 0.05, t0, t0 + LIBER.drept * sd) });
    }
    else if (o.type === 'window') geam.push({ o, b: rect(o.pos - o.w / 2, o.pos + o.w / 2, -(w.t / 2 + 0.35), w.t / 2 + 0.35), sill: o.sill ?? 0.9 });
  }
  for (const z of INST.swingSectors(L)) if (!/^garaj/.test(z.o.style || '')) usi.push({ o: z.o, b: lbBox(z.poly) });
  return { rooms, usi, geam, roomAt: (x, y) => rooms.find((r) => INST.inPoly(x, y, r.pts)) || null };
}
// ce e greșit la o piesă (listă goală = e bine)
function lbDe(it, ctx, items) {
  const rm = ctx.roomAt(it.x, it.y); if (!rm || !lbSolid(it) || INST.FIXED.test(it.type)) return [];
  const f = lbBox(INST.footprint(it)), b = roomInner(rm), out = [];
  if (!lbPerete(it, b)) out.push('perete');
  if (ctx.usi.some((z) => lbHit(z.b, f, 0))) out.push('usa');
  // excepție: geamul mic și sus din baie (pervaz de la 1,4 m) poate sta deasupra dușului, ca în orice baie
  if (ctx.geam.some((z) => it.h > z.sill + 0.05 && !(z.sill >= 1.4 && /^dus/.test(it.type)) && lbHit(z.b, f))) out.push('geam');
  const fa = lbFata(it);
  if (fa && (fa[0] < b[0] - 0.02 || fa[1] < b[1] - 0.02 || fa[2] > b[2] + 0.02 || fa[3] > b[3] + 0.02)) out.push('fata');
  for (const o of items) {
    if (o === it || !lbSolid(o) || (lbKitchen(o) && lbKitchen(it)) || ctx.roomAt(o.x, o.y) !== rm) continue;
    if (fa && lbHit(fa, lbBox(INST.footprint(o)))) { out.push('fata'); break; }
    const fo = lbFata(o); if (fo && lbHit(fo, f)) { out.push('in_fata'); break; }
  }
  return out;
}
function problemeLiber(L) {
  const ctx = lbCtx(L), rep = [];
  for (const it of L.items) { const p = lbDe(it, ctx, L.items); if (p.length) rep.push({ it, rm: ctx.roomAt(it.x, it.y), why: p }); }
  return rep;
}
function arhLiber(L, mine) {
  const rep = { usi: 0, ferestre: 0, grup: 0, mutate: 0, scoase: [], raman: [] };
  let ctx = lbCtx(L);
  const bad = (list) => list.reduce((a, it) => a + lbDe(it, ctx, L.items).reduce((k, w) => k + (w === 'perete' ? 3 : 1), 0), 0);
  const rm = mine.length ? ctx.roomAt(mine[0].x, mine[0].y) : null; if (!rm) return rep;
  // 1. ușile și ferestrele camerei se mută pe același perete (fără să schimbe camerele pe care le leagă)
  const onRoom = (o) => { const w = L.walls.find((x) => x.id === o.wall); if (!w) return null; const l = Math.hypot(w.x2 - w.x1, w.y2 - w.y1), ux = (w.x2 - w.x1) / l, uy = (w.y2 - w.y1) / l;
    const sides = (p) => [-1, 1].flatMap((sd) => [-o.w / 2 + 0.05, 0, o.w / 2 - 0.05].map((k) => ctx.roomAt(w.x1 + ux * (p + k) - uy * sd * (w.t / 2 + 0.2), w.y1 + uy * (p + k) + ux * sd * (w.t / 2 + 0.2))));
    const s = sides(o.pos); return s.includes(rm) ? { w, l, sides, ref: s } : null; };
  for (const o of L.openings) {
    if (!(o.type === 'window' || o.type === 'door' && !/^garaj/.test(o.style || '') || o.style === 'balcon')) continue;
    const g = onRoom(o); if (!g) continue;
    const near = L.items.filter((it) => { const r = ctx.roomAt(it.x, it.y); return g.ref.includes(r); });
    const p0 = o.pos; let best = { n: bad(near), p: p0 }; if (!best.n) continue;
    for (let d = 0.05; d <= 3 && best.n; d += 0.05) for (const sg of [1, -1]) {
      const p = p0 + sg * d; if (p < o.w / 2 + 0.12 || p > g.l - o.w / 2 - 0.12) continue;
      if (L.openings.some((x) => x !== o && x.wall === o.wall && Math.abs(x.pos - p) < (x.w + o.w) / 2 + 0.1)) continue;
      if (g.sides(p).some((r, i) => r !== g.ref[i])) continue;
      o.pos = p; ctx = lbCtx(L); const n = bad(near) + 5 * L.items.filter((it) => /^scara/.test(it.type)).filter((it) => { const f = lbBox(INST.footprint(it)); return ctx.usi.some((z) => z.o === o && lbHit(z.b, f)); }).length; o.pos = p0;
      if (n < best.n) best = { n, p };
    }
    if (best.p !== p0) { o.pos = Math.round(best.p * 100) / 100; rep[o.type === 'window' ? 'ferestre' : 'usi']++; }
    ctx = lbCtx(L);
  }
  const b = roomInner(rm);
  const inRoom = (list) => list.every((it) => { const f = lbBox(INST.footprint(it)); return f[0] >= b[0] - 0.01 && f[1] >= b[1] - 0.01 && f[2] <= b[2] + 0.01 && f[3] <= b[3] + 0.01; });
  // 2. toată mobila camerei se mută împreună, cât mai puțin
  let n0 = bad(mine);
  if (n0) {
    const keep = mine.map((it) => [it.x, it.y]); let best = { n: n0, dx: 0, dy: 0 };
    const off = []; for (let dx = -2; dx <= 2.001; dx += 0.1) for (let dy = -2; dy <= 2.001; dy += 0.1) off.push([dx, dy]);
    off.sort((p, q) => Math.hypot(...p) - Math.hypot(...q));
    for (const [dx, dy] of off) {
      mine.forEach((it, i) => { it.x = keep[i][0] + dx; it.y = keep[i][1] + dy; });
      const n = inRoom(mine) ? bad(mine) : Infinity;
      if (n < best.n) { best = { n, dx, dy }; if (!n) break; }
    }
    mine.forEach((it, i) => { it.x = Math.round((keep[i][0] + best.dx) * 100) / 100; it.y = Math.round((keep[i][1] + best.dy) * 100) / 100; });
    if (best.dx || best.dy) rep.grup++;
  }
  // 3. fiecare piesă care încă încurcă își caută alt loc în cameră: piesele de perete doar lângă perete,
  //    celelalte oriunde; noptierele, lampa și tabloul se mută odată cu patul
  for (const it of mine) {
    if (!lbDe(it, ctx, L.items).length) continue;
    const keep = { x: it.x, y: it.y, rot: it.rot, w: it.w }, pat = /^pat/.test(it.type);
    const soti = pat ? mine.filter((o) => o !== it && /^(noptiera|lampa|tablou|covor)/.test(o.type) && Math.hypot(o.x - it.x, o.y - it.y) < 2) : [];
    const sotiK = soti.map((o) => ({ x: o.x, y: o.y, rot: o.rot }));
    const tr = (o, k) => { const da = (it.rot - keep.rot) * DEG, dx = k.x - keep.x, dy = k.y - keep.y; o.x = it.x + dx * Math.cos(da) - dy * Math.sin(da); o.y = it.y + dx * Math.sin(da) + dy * Math.cos(da); o.rot = ((k.rot || 0) + it.rot - keep.rot + 360) % 360; };
    const camera = L.items.filter((o) => o !== it && !soti.includes(o) && ctx.roomAt(o.x, o.y) === rm), pre = new Map(camera.map((o) => [o, lbDe(o, ctx, L.items).length]));
    // canapeaua, rafturile și dulapurile pot fi și mai scurte, dacă așa încap
    const lat = /^(canapea|raft|dulap$|dulap_deschis|comoda)/.test(it.type) ? [it.w, it.w - 0.4, it.w - 0.8, it.w - 1.2].filter((x) => x >= 0.8) : [it.w];
    let ok = false;
    for (const wi of lat) {
      it.w = wi; const cands = [];
      if (!PERETE.test(it.type)) for (let x = b[0]; x <= b[2]; x += 0.1) for (let y = b[1]; y <= b[3]; y += 0.1) cands.push([x, y, it.rot]);
      for (const [side, rot] of [[0, 0], [1, 180], [2, 270], [3, 90]]) {
        const along = side < 2, len = along ? b[2] - b[0] : b[3] - b[1];
        for (let s = it.w / 2 + 0.02; s <= len - it.w / 2 - 0.02; s += 0.1) cands.push([along ? b[0] + s : side === 2 ? b[0] + it.d / 2 + 0.01 : b[2] - it.d / 2 - 0.01, along ? (side === 0 ? b[1] + it.d / 2 + 0.01 : b[3] - it.d / 2 - 0.01) : b[1] + s, rot]);
      }
      cands.sort((p, q) => Math.hypot(p[0] - keep.x, p[1] - keep.y) + (p[2] !== keep.rot) * 0.3 - Math.hypot(q[0] - keep.x, q[1] - keep.y) - (q[2] !== keep.rot) * 0.3);
      const others = L.items.filter((o) => o !== it && !soti.includes(o) && lbSolid(o)).map((o) => lbBox(INST.footprint(o, -0.005)));
      for (const [x, y, rot] of cands) {
        it.x = x; it.y = y; it.rot = rot;
        const f = lbBox(INST.footprint(it));
        if (!inRoom([it]) || others.some((z) => lbHit(z, f)) || lbDe(it, ctx, L.items).length) continue;
        soti.forEach((o, i) => tr(o, sotiK[i]));
        // nici piesele din jur nu trebuie să ajungă mai rău
        if (camera.some((o) => lbDe(o, ctx, L.items).length > pre.get(o))) continue;
        ok = true; break;
      }
      if (ok) break;
    }
    if (ok) {
      it.x = Math.round(it.x * 100) / 100; it.y = Math.round(it.y * 100) / 100; rep.mutate++;
      // noptierele care nu mai au loc lângă pat se scot (cu lampa de pe ele)
      for (const o of soti) if (/^noptiera/.test(o.type) && (!inRoom([o]) || lbDe(o, ctx, L.items).length)) {
        for (const q of mine.filter((q) => q === o || q.type === 'lampa' && Math.hypot(q.x - o.x, q.y - o.y) < 0.2)) { L.items.splice(L.items.indexOf(q), 1); mine.splice(mine.indexOf(q), 1); rep.scoase.push(q.type); }
      }
    } else { Object.assign(it, keep); soti.forEach((o, i) => Object.assign(o, sotiK[i])); }
  }
  // 4. piesele mici care tot încurcă se scot
  for (const it of mine.slice()) if (LIBER_SCOT.test(it.type) && lbDe(it, ctx, L.items).length) { L.items.splice(L.items.indexOf(it), 1); mine.splice(mine.indexOf(it), 1); rep.scoase.push(it.type); }
  // ușa băii (sau a cămării) care tot lovește ceva cu foaia: pe role, în perete, ca să se poată închide
  for (const z of INST.swingSectors(L)) if (z.hits.some((h) => mine.includes(h)) && /^(wc|lavoar|dus|cada|bideu|masina_spalat|raft|dulap)/.test(z.hits.find((h) => mine.includes(h)).type) && !/^role_/.test(z.o.style || '')) { z.o.style = 'role_in_perete'; rep.role = (rep.role || 0) + 1; }
  ctx = lbCtx(L);
  rep.raman = mine.filter((it) => lbDe(it, ctx, L.items).length).map((it) => `${it.type}: ${lbDe(it, ctx, L.items).join(', ')}`);
  return rep;
}
// mobilează o cameră a robotului: încearcă aranjamentele de la cel mai mare la cel mai mic și îl păstrează
// pe primul care lasă ușile, ferestrele și fețele dulapurilor libere (sau pe cel cu cele mai puține probleme)
function arhMobila(L, rm, furnish, opt = {}) {
  // opt.trebuie: o piesă fără de care camera nu e bună (baia fără duș sau cadă) — contează ca 100 de probleme
  // opt.extra: piese puse la urmă doar dacă încap fără să încurce (dulapul din dormitor)
  const vars = furnish(), rez = [], scor = (mine, r) => r.raman.length + (opt.trebuie && !mine.some((it) => opt.trebuie.test(it.type)) ? 100 : 0);
  let gata = null;
  for (let i = 0; i < vars.length && !gata; i++) {
    const n0 = L.items.length; vars[i](); const mine = L.items.slice(n0);
    if (!mine.length) continue;
    const snap = L.openings.map((o) => [o.pos, o.style]), r = arhLiber(L, mine), n = scor(L.items.slice(n0), r);
    if (!n) { gata = r; break; }
    rez.push({ i, n, r }); L.items.splice(n0);
    snap.forEach(([p, st], k) => { L.openings[k].pos = p; L.openings[k].style = st; });
  }
  if (!gata) {
    if (!rez.length) return null;
    const best = rez.sort((a, b) => a.n - b.n)[0], n0 = L.items.length; vars[best.i]();
    gata = arhLiber(L, L.items.slice(n0));
  }
  for (const ex of opt.extra || []) {
    const n0 = L.items.length; ex(); const mine = L.items.slice(n0); if (!mine.length) continue;
    const r = arhLiber(L, mine);
    if (r.raman.length || mine.some((it) => !L.items.includes(it))) { for (const it of mine) { const k = L.items.indexOf(it); if (k >= 0) L.items.splice(k, 1); } }
    else gata.mutate += r.mutate;
  }
  return gata;
}
// pat cu tăblia la peretele din spatele lui (rot 0: peretele de sus), centrat pe perete, cu noptiere și lampă
function patLaPerete(b, rot, tp = 'pat', w = 1.6, nopt = true) {
  const d = BY_TYPE[tp].d, a = rot * DEG, s = Math.sin(a), c = Math.cos(a), cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
  // punctul de pe peretele din spate și direcția de-a lungul lui
  const bx = Math.abs(s) > 0.5 ? (s > 0 ? b[2] : b[0]) : cx, by = Math.abs(s) > 0.5 ? cy : (c > 0 ? b[1] : b[3]);
  const at = (lx, ly) => [bx + lx * c - ly * s, by + lx * s + ly * c];
  addItem(tp, ...at(0, d / 2 + 0.01), rot, { w });
  if (nopt) for (const sg of [-1, 1]) { const p = at(sg * (w / 2 + 0.28), 0.23); addItem('noptiera', ...p, rot); addItem('lampa', ...p, rot, { h: 0.5, elev: 0.5 }); }
}
let arhLiberRep = [];
function buildArhitect(plan, opt = {}) {
  storeProject(true); arhLiberRep = [];
  P = emptyProject(); const nd = plan.cerere.dorm;
  P.name = `${t('Casă')} ${Math.round(plan.arie)} m² · ${nd} ${nd === 1 ? t('dormitor') : t('dormitoare')} · ${plan.niveluri > 1 ? 'P+' + (plan.niveluri - 1) : t('parter')}`;
  const FEL = { door: 'door', door2: 'door2', slide: 'slide' };
  plan.niveluri_plan.forEach((L, li) => {
    if (li > 0) addLevel0Copy();
    P.levels[P.cur].name = li === 0 ? t('Parter') : `${t('Etaj')} ${li}`;
    const made = [];
    for (const c of L.camere) {
      const nume = c.nume.replace(/^(Dormitor|Baie) (\d+)$/, (m, a, n) => `${t(a)} ${n}`);
      const rm = addRoom(c.x1, c.y1, c.x2, c.y2, /\d$/.test(c.nume) ? nume : t(c.nume), PF_FLOOR[c.tip] || (c.tip === 'living' || c.tip === 'bedroom' || c.tip === 'office' ? 'stejar' : 'gresie'));
      if (rm) made.push({ rm, c });
    }
    // pereții de pe conturul casei: mai groși
    const pe = (x, y, c) => (Math.abs(x - c.x1) < 0.02 || Math.abs(x - c.x2) < 0.02) && y > c.y1 - 0.02 && y < c.y2 + 0.02 || (Math.abs(y - c.y1) < 0.02 || Math.abs(y - c.y2) < 0.02) && x > c.x1 - 0.02 && x < c.x2 + 0.02;
    for (const w of P.walls) { const mx = (w.x1 + w.x2) / 2, my = (w.y1 + w.y2) / 2; if (made.filter((m) => pe(mx, my, m.c)).length <= 1) w.t = 0.3; }
    for (const u of L.usi) {
      if (u.fel === 'intrare') addOpening('door', u.x, u.y, { style: 'ent_orizontal', w: 1.1, h: 2.3 });
      else if (u.fel === 'garaj') addOpening('garage', u.x, u.y, { w: u.w });
      else addOpening(FEL[u.fel] || 'door', u.x, u.y, { w: u.w });
    }
    for (const f of L.ferestre) addOpening(f.balcon ? 'balcony' : 'window', f.x, f.y, f.balcon ? {} : { w: f.w, h: f.h, sill: f.sill });
    if (L.scara) addItem('scara', L.scara.x, L.scara.y, L.scara.rot);
    // deasupra garajului (care are doar parter) se face o terasă, ca garajul să aibă acoperiș
    if (li === 1 && plan.garaj) { const g = plan.garaj; floorOnly(g.x1, g.y1, g.x2, g.y2, t('Terasă'), 'gresie').terasa = true; }
    // mobila: camerele obișnuite ca la „Plan din poză”; biroul, dressingul și cămara primesc mobila lor
    if (opt.mobila !== false) for (const m of made) {
      const b = roomInner(m.rm), w = b[2] - b[0], h = b[3] - b[1], lung = w >= h, c = m.c, Lv = P.levels[P.cur], cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
      // fiecare aranjament și în oglindă (stânga-dreapta, sus-jos), ca ușa și geamul să cadă pe partea liberă
      const lay = (list) => list.filter((q) => w >= q.minW - 0.05 && h >= q.minD - 0.05).sort((p, q) => q.minW * q.minD - p.minW * p.minD)
        .flatMap((q) => [[0, 0], [1, 0], [0, 1], [1, 1]].map(([mx, my]) => () => { const out = []; q.build(b, out); for (const o of out) {
          let x = o.x, y = o.y, r = o.rot || 0; if (mx) { x = b[0] + b[2] - x; r = (360 - r) % 360; } if (my) { y = b[1] + b[3] - y; r = (540 - r) % 360; }
          addItem(o.type, x, y, r, o.extra); } }));
      let v = [];
      if (c.tip === 'office') { if (w >= 1.8 && h >= 1.8) v = [() => { addItem('birou', cx, b[1] + 0.4, 0); addItem('raft', b[0] + 0.25, cy, 270, { w: Math.min(1.6, h - 0.6) }); }, () => { addItem('birou', cx, b[3] - 0.4, 180); addItem('raft', b[2] - 0.25, cy, 90, { w: Math.min(1.6, h - 0.6) }); }, () => addItem('birou', cx, b[1] + 0.4, 0)]; }
      else if (c.tip === 'storage') {
        const tip = /dressing/i.test(c.nume) ? 'dulap' : 'raft', L2 = Math.min(3, (lung ? w : h) - 0.3);
        if (/spălătorie/i.test(c.nume)) { if (w >= 1.2 && h >= 1.2) v = [[b[0] + 0.4, b[3] - 0.35, 180], [b[2] - 0.4, b[3] - 0.35, 180], [b[0] + 0.4, b[1] + 0.35, 0], [b[2] - 0.4, b[1] + 0.35, 0]].map(([x, y, r]) => () => addItem('masina_spalat', x, y, r)); }
        else if (L2 >= 0.8) for (const tp of tip === 'dulap' ? ['dulap', 'raft'] : ['raft']) { const e = BY_TYPE[tp].d / 2 + 0.02; v.push(...(lung ? [() => addItem(tp, cx, b[1] + e, 0, { w: L2 }), () => addItem(tp, cx, b[3] - e, 180, { w: L2 })] : [() => addItem(tp, b[0] + e, cy, 270, { w: L2 }), () => addItem(tp, b[2] - e, cy, 90, { w: L2 })])); }
      }
      else if (c.tip === 'kitchen') v = lay(KITCHENS);
      else if (c.tip === 'bathroom') v = lay(BATHS);
      else if (c.tip === 'bedroom') { v = lay(BEDROOMS); 
        // patul cu tăblia la un perete (pe rând la fiecare), cu noptiere; în camerele mici pat de 140 cm sau simplu
        for (const [tp, pw, nopt] of [['pat', 1.8, true], ['pat', 1.6, true], ['pat', 1.4, false], ['pat_simplu', 0.9, false]]) for (const r of [0, 90, 180, 270]) v.push(() => patLaPerete(b, r, tp, pw, nopt)); }
      else if (c.tip === 'living') { if (Math.max(w, h) >= 3.8 && Math.min(w, h) >= 3.3) v = (w >= h ? [0, 180, 90, 270] : [90, 270, 0, 180]).map((r) => () => livingSet(cx, cy, r)); }
      else v = [() => pfFurnish(m.rm, c.tip)];
      const mo = c.tip === 'bathroom' ? { trebuie: /^(dus|cada)/ } : c.tip === 'bedroom' ? { extra: [() => addItem('dulap', cx, cy, 0, { w: Math.min(1.8, Math.max(w, h) - 1.2) })] } : {};
      const r = arhMobila(Lv, m.rm, () => v, mo); if (r) arhLiberRep.push({ nivel: P.cur, camera: m.rm.name, ...r });
    }
    // mașina mai spre marginea de afară, ca ușa dintre garaj și casă și poarta să rămână libere
    if (made.some((m) => m.c.tip === 'garage')) { const g = made.find((m) => m.c.tip === 'garage').c; addItem('masina', g.x2 - 1.35, Math.max(g.y1 + 2.35, g.y2 - 3.3), 0); }
  });
  // curtea din față: terasă în fața livingului, alee spre intrare, gazon, copaci și gard
  P.cur = 0;
  const W = plan.W, D = plan.D, liv = plan.niveluri_plan[0].camere.find((c) => c.tip === 'living'), intr = plan.niveluri_plan[0].usi.find((u) => u.fel === 'intrare');
  // gardul din față: la 7 m de casă și cel puțin 4 m în fața garajului (garajul poate ieși în fața casei)
  const fy = Math.max(D + 7.2, plan.garaj ? plan.garaj.y2 + 4 : 0);
  if (opt.curte !== false) {
    if (liv) P.zones.push({ id: uid('z'), type: 'terasa', pts: [[liv.x1 + 0.3, D + 0.15], [liv.x2 - 0.3, D + 0.15], [liv.x2 - 0.3, D + 2.6], [liv.x1 + 0.3, D + 2.6]] });
    if (intr) P.paths.push({ id: uid('a'), pts: [[intr.x, D + 0.3], [intr.x, fy - 0.2]], w: 1.2, mat: 'dale' });
    if (plan.garaj) P.paths.push({ id: uid('a'), pts: [[plan.garaj.x1 + 1.8, plan.garaj.y2 + 0.3], [plan.garaj.x1 + 1.8, fy - 0.2]], w: 3.0, mat: 'pavele' });
    for (let x = 0.6; x < (liv ? liv.x2 : W / 2) - 0.4; x += 0.9) if (!liv || x < liv.x1 + 0.3 || x > liv.x2 - 0.3) addItem('tufis', x, D + 0.5, 0, { w: 0.8, h: 0.6 });
    addItem('copac', -3, -1.5); addItem('pom', -3, D + 4); addItem('copac', W + (plan.garaj ? 6 : 3), -1, 0, { w: 3.4, h: 6 });
    addItem('felinar', intr ? intr.x + 1 : W / 2, D + 3.5);
    fenceLine('gard', -4, fy, W + (plan.garaj ? 7 : 4), fy, [[intr ? intr.x : W / 2, 1.4], ...(plan.garaj ? [[plan.garaj.x1 + 1.8, 3.4]] : [])]);
  }
  P.env.roof = plan.acoperis || 'doua_ape'; P.env.allLevels = true; P.env.hour = 15; P.env.north = 20;
  delete P.id; history = []; hIndex = -1; freshLoad = true; sel = null;
  refreshAll(); zoomFit(); setCam('persp'); commit();
  let rau = 0; eachLevel((L) => { rau += problemeLiber(L).length; });
  toast(`${t('Gata')}: ${P.name}${rau ? ` · ${rau} ${t('obiecte fără loc liber la ușă sau la geam: casa e mică pentru atâtea camere')}` : ''}`);
  return P;
}

// ================= Planșa de prezentare =================
// Ca planșele de arhitect: casa randată din față, apoi fiecare nivel văzut de sus, mobilat, fără tavan,
// cu numele camerelor, suprafețele și cotele generale. Totul se compune într-o singură imagine.
async function plan3D(li, W = 1600, S = 10, labels = true) {
  const keep = { cur: P.cur, cut: P.env.cutaway, all: P.env.allLevels, hour: P.env.hour, lights: P.env.lights, pos: camera.position.clone(), tgt: controls.target.clone(), fov: camera.fov, aspect: camera.aspect, walk };
  try {
    P.cur = li; P.env.cutaway = true; P.env.allLevels = false; P.env.hour = 13; P.env.lights = 'off';
    rebuild3D(); applyEnv();
    const L = P.levels[li]; let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (const w of L.walls) { x1 = Math.min(x1, w.x1, w.x2); y1 = Math.min(y1, w.y1, w.y2); x2 = Math.max(x2, w.x1, w.x2); y2 = Math.max(y2, w.y1, w.y2); }
    if (!isFinite(x1)) return null;
    const m = 2.2, bw = x2 - x1 + 2 * m, bd = y2 - y1 + 2 * m, H = Math.round(Math.min(W * 1.4, Math.max(W * 0.45, W * bd / bw)));
    const el = levelElev(li), cx = (x1 + x2) / 2, cz = (y1 + y2) / 2, fov = 28, tilt = 0.16;
    const dist = Math.max(bd / 2, bw / 2 * H / W) / Math.tan(fov / 2 * DEG) * 1.04;
    setWalk(false); camera.fov = fov; camera.aspect = W / H;
    camera.position.set(cx, el + dist, cz + dist * tilt); controls.target.set(cx, el, cz); camera.lookAt(controls.target); camera.updateProjectionMatrix(); controls.update();
    const cv = await renderPhoto(W, H, Math.max(1, S), null, S > 1);
    const cam = camera.clone(); cam.aspect = W / H; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const pr = (x, y, z) => { const v = new THREE.Vector3(x, z, y).project(cam); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; };
    cv.pr = pr; cv.el = el;    // pentru video de prezentare: unde cade fiecare cameră pe imagine
    // planurile mici (două pe rând în planșă) primesc etichete mai mari, ca să rămână lizibile după micșorare
    const g = cv.getContext('2d'), fs = Math.round(W / (W < 1700 ? 42 : 60));
    // cote generale: lățimea sus, adâncimea în stânga
    g.strokeStyle = 'rgba(255,255,255,0.95)'; g.fillStyle = '#fff'; g.lineWidth = Math.max(2, W / 800); g.font = `600 ${fs}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = 'rgba(0,0,0,0.65)'; g.shadowBlur = 6;
    const dim = (a, b, off) => {
      g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke();
      for (const q of [a, b]) { g.beginPath(); g.moveTo(q[0] - off[0] * 0.5, q[1] - off[1] * 0.5); g.lineTo(q[0] + off[0] * 0.5, q[1] + off[1] * 0.5); g.stroke(); }
    };
    const o = 1.1, t1 = pr(x1, y1 - o, el), t2 = pr(x2, y1 - o, el); dim(t1, t2, [0, fs]);
    g.fillText(`${fmt(x2 - x1)} m`, (t1[0] + t2[0]) / 2, (t1[1] + t2[1]) / 2 - fs * 0.9);
    const l1 = pr(x1 - o, y1, el), l2 = pr(x1 - o, y2, el); dim(l1, l2, [fs, 0]);
    g.save(); g.translate((l1[0] + l2[0]) / 2 - fs * 0.9, (l1[1] + l2[1]) / 2); g.rotate(-Math.PI / 2); g.fillText(`${fmt(y2 - y1)} m`, 0, 0); g.restore();
    g.shadowBlur = 0;
    // etichete pentru camere: nume și suprafață pe o plăcuță albă semitransparentă
    for (const r of labels ? L.rooms : []) {
      const A = polyArea(r.pts); if (A < 1.5) continue;
      let sx = 0, sy = 0; for (const [x, y] of r.pts) { sx += x; sy += y; } const [px, py] = pr(sx / r.pts.length, sy / r.pts.length, el + 0.9);
      const name = String(r.name || '').toUpperCase(), sub = `${fmt(A)} m²`, f1 = Math.round(fs * 0.95), f2 = Math.round(fs * 0.78);
      g.font = `700 ${f1}px system-ui, sans-serif`; const w1 = g.measureText(name).width; g.font = `500 ${f2}px system-ui, sans-serif`; const w2 = g.measureText(sub).width;
      const bw2 = Math.max(w1, w2) + fs, bh = f1 + f2 + fs * 0.7;
      g.fillStyle = 'rgba(255,255,255,0.82)'; g.beginPath(); g.roundRect(px - bw2 / 2, py - bh / 2, bw2, bh, fs * 0.35); g.fill();
      g.fillStyle = '#1d1f22'; g.font = `700 ${f1}px system-ui, sans-serif`; g.fillText(name, px, py - f2 * 0.55);
      g.fillStyle = '#5b5f66'; g.font = `500 ${f2}px system-ui, sans-serif`; g.fillText(sub, px, py + f1 * 0.6);
    }
    return cv;
  } finally {
    P.cur = keep.cur; P.env.cutaway = keep.cut; P.env.allLevels = keep.all; P.env.hour = keep.hour; P.env.lights = keep.lights;
    camera.position.copy(keep.pos); controls.target.copy(keep.tgt); camera.fov = keep.fov; camera.aspect = keep.aspect; camera.updateProjectionMatrix();
    setWalk(keep.walk); controls.update(); rebuild3D(); applyEnv(); invalidate();
  }
}
// partea casei cu intrarea: ușa pivot, apoi garajul, apoi ușile duble, pe un perete exterior al parterului
function entranceSide() {
  const k = P.cur; P.cur = 0;
  try {
    const L = P.levels[0], rank = { ent_orizontal: 5, ent_labirint: 5, ent_vertical: 5, ent_jaluzele: 5, ent_hexagon: 5, ent_unghiular: 5, ent_grila: 5, ent_chevron: 5, ent_curba_vert: 5, ent_curba_oriz: 5, ent_perforata: 5, ent_vitraj: 5, pivot: 5, garaj: 4, garaj_lamele: 4, garaj_vitrat: 4, garaj_rulou: 4, garaj_batant: 4, garaj_panouri: 4, dubla: 3, sticla: 3, clasica: 3, usa_arcada: 3, simpla: 1 };
    let best = null;
    for (const o of L.openings) {
      const w = L.walls.find((x) => x.id === o.wall), sc = o.type === 'door' ? rank[o.style] || 0 : 0;
      if (!w || !sc || !isExterior(w) || (best && best.sc >= sc)) continue;
      const len = wallLen(w), ux = (w.x2 - w.x1) / len, uy = (w.y2 - w.y1) / len, px = w.x1 + ux * o.pos, py = w.y1 + uy * o.pos;
      let nx = -uy, ny = ux; if (inAnyRoom(px + nx * 0.5, py + ny * 0.5)) { nx = -nx; ny = -ny; }
      best = { sc, nx, ny };
    }
    return best;
  } finally { P.cur = k; }
}
// casa văzută din față, la înălțimea ochilor (ca prima imagine de pe o planșă), dinspre intrare
async function frontView(W = 2000, S = 12) {
  const keep = { pos: camera.position.clone(), tgt: controls.target.clone(), fov: camera.fov, aspect: camera.aspect, walk, all: P.env.allLevels, hour: P.env.hour, chip: $('#camBtns .chip.on') };
  try {
    camera.aspect = 16 / 9; setCam('exterior');
    // noaptea casa se vede prea puțin: planșa se face la apus, cu luminile aprinse
    if (P.env.hour >= 18.5 || P.env.hour < 6.5) { P.env.hour = 16.8; rebuild3D(); applyEnv(); }
    const e = entranceSide();
    if (e) {
      const h = houseBounds(), hx = (h.x1 + h.x2) / 2, hz = (h.y1 + h.y2) / 2, R = Math.max(h.x2 - h.x1, h.y2 - h.y1);
      const D = R * 0.8 + 3, FENCES = /^(gard|perete_led|perete_nise|poarta)/, BULKY = /^(masina|copac|brad|pom|mesteacan|palmier|fantana|pergola|tuia)/;
      // camera stă în fața intrării, puțin într-o parte; alege partea din care nu acoperă nimic casa (mașini, copaci)
      const place = (side) => {
        let cx = hx + e.nx * D - e.ny * D * side, cz = hz + e.ny * D + e.nx * D * side;
        // dacă între cameră și casă e un gard sau un zid, camera intră în curte, chiar în spatele lui
        let best = 1;
        for (const it of P.levels[0].items) {
          if (!FENCES.test(it.type)) continue;
          const dx = Math.cos(it.rot * DEG) * it.w / 2, dy = Math.sin(it.rot * DEG) * it.w / 2, ax = it.x - dx, ay = it.y - dy, bx = it.x + dx, by = it.y + dy;
          const rx = hx - cx, ry = hz - cz, sx = bx - ax, sy = by - ay, den = rx * sy - ry * sx; if (Math.abs(den) < 1e-6) continue;
          const tt = ((ax - cx) * sy - (ay - cz) * sx) / den, u = ((ax - cx) * ry - (ay - cz) * rx) / den;
          if (tt > 0 && tt < best && u >= 0 && u <= 1) best = tt;
        }
        if (best < 1) { const L = Math.hypot(hx - cx, hz - cz), k = Math.min(0.9, best + 1.2 / L); cx += (hx - cx) * k; cz += (hz - cz) * k; }
        // cât de mult acoperă obiectele mari vederea: cele aproape de cameră contează mai mult
        let block = 0;
        for (const it of P.levels[0].items) {
          if (!BULKY.test(it.type)) continue;
          const rx = hx - cx, ry = hz - cz, L2 = rx * rx + ry * ry, t0 = Math.max(0, Math.min(1, ((it.x - cx) * rx + (it.y - cz) * ry) / L2));
          const d = Math.hypot(cx + rx * t0 - it.x, cz + ry * t0 - it.y), r = Math.max(it.w, it.d) / 2 + 1 + (1 - t0) * 2.5;
          if (d < r && t0 < 0.75) block += (1 - t0) * 2;
        }
        return { cx, cz, block };
      };
      const cand = [0.42, -0.42, 0.15, -0.15].map(place).sort((a, b) => a.block - b.block)[0], cx = cand.cx, cz = cand.cz;
      camera.position.set(cx, 1.7, cz);
      const top = Math.max(...P.levels.map((L, i) => levelElev(i) + levelTop(L)));
      // casa trebuie să încapă toată în cadru, și când camera a trebuit să intre în spatele gardului
      const dc = Math.hypot(hx - cx, hz - cz), fit = 2 * Math.atan((R * 0.55 + 2) / (dc * 0.7) / (16 / 9)) / DEG;
      controls.target.set(hx, Math.min(3.2, top * 0.42), hz); camera.fov = Math.max(52, Math.min(80, fit)); camera.lookAt(controls.target); camera.updateProjectionMatrix(); controls.update();
    }
    return await renderPhoto(W, Math.round(W * 9 / 16), S, null, true);
  } finally {
    P.env.allLevels = keep.all; P.env.hour = keep.hour; camera.position.copy(keep.pos); controls.target.copy(keep.tgt); camera.fov = keep.fov; camera.aspect = keep.aspect; camera.updateProjectionMatrix();
    setWalk(keep.walk); controls.update(); syncLevelUI(); rebuild3D(); applyEnv(); $$('#camBtns .chip').forEach((x) => x.classList.toggle('on', x === keep.chip)); invalidate();
  }
}
// compune planșa: titlu, casa, planurile 3D ale nivelurilor și lista camerelor
async function presentationBoard(onStep, opts = {}) {
  const W = opts.width || 2000, S = opts.samples || 12, pad = Math.round(W * 0.03);
  onStep && onStep(t('Randez casa din față…'));
  const ext = opts.ext || await frontView(W, S);
  const plans = [];
  for (let i = 0; i < P.levels.length; i++) { if (!P.levels[i].walls.length) continue; onStep && onStep(`${t('Randez planul 3D')}: ${P.levels[i].name}…`); const c = await plan3D(i, P.levels.length > 1 ? 1500 : 1900, Math.max(6, S - 2)); if (c) plans.push([P.levels[i], c]); }
  const multi = plans.length > 1, colW = multi ? (W - pad * 3) / 2 : W - pad * 2;
  const rows = []; for (let i = 0; i < plans.length; i += multi ? 2 : 1) rows.push(plans.slice(i, i + (multi ? 2 : 1)));
  const rowH = rows.map((r) => Math.max(...r.map(([, c]) => c.height * colW / c.width)));
  const rooms = P.levels.flatMap((L) => L.rooms.map((r) => [L, r])).filter(([, r]) => polyArea(r.pts) >= 1.5);
  const cols = multi ? 2 : 3, lineH = Math.round(W / 48), listH = Math.ceil(rooms.length / cols) * lineH + lineH * 2.2;
  const headH = Math.round(W * 0.085), extH = Math.round(ext.height * W / ext.width), titleH = Math.round(W / 26);
  const Htot = headH + extH + rowH.reduce((a, h) => a + h + titleH, 0) + pad * (rows.length + 1) + listH + pad;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = Math.round(Htot); const g = cv.getContext('2d');
  g.fillStyle = '#16181b'; g.fillRect(0, 0, W, cv.height);
  const area = allRooms().reduce((a, r) => a + polyArea(r.pts), 0), F = (k) => Math.round(W * k);
  g.fillStyle = '#c9a46a'; g.font = `600 ${F(0.013)}px system-ui, sans-serif`; g.textBaseline = 'alphabetic'; g.fillText('PLANORA 3D', pad, F(0.032));
  g.fillStyle = '#fff'; g.font = `700 ${F(0.03)}px system-ui, sans-serif`; g.fillText(P.name, pad, F(0.066));
  const facts = [`${fmt(area)} m²`, `${allRooms().length} ${t('camere')}`, `${P.levels.length} ${P.levels.length === 1 ? t('nivel') : t('niveluri')}`];
  g.textAlign = 'right'; g.fillStyle = '#d8d4cc'; g.font = `500 ${F(0.016)}px system-ui, sans-serif`; g.fillText(facts.join('   ·   '), W - pad, F(0.066)); g.textAlign = 'left';
  g.drawImage(ext, 0, headH, W, extH);
  let y = headH + extH + pad;
  rows.forEach((r, k) => {
    r.forEach(([L, c], j) => {
      const x = pad + j * (colW + pad);
      g.fillStyle = '#c9a46a'; g.font = `700 ${F(0.015)}px system-ui, sans-serif`; g.fillText(`${t('Plan')} · ${L.name}`.toUpperCase(), x, y + titleH * 0.62);
      const h = c.height * colW / c.width; g.drawImage(c, x, y + titleH, colW, h);
    });
    y += titleH + rowH[k] + pad;
  });
  g.fillStyle = '#c9a46a'; g.font = `700 ${F(0.015)}px system-ui, sans-serif`; g.fillText(t('Camere').toUpperCase(), pad, y + lineH * 0.8);
  const cw = (W - pad * 2) / cols; g.font = `500 ${F(0.0135)}px system-ui, sans-serif`;
  rooms.forEach(([L, r], i) => {
    const x = pad + (i % cols) * cw, yy = y + lineH * 2 + Math.floor(i / cols) * lineH;
    g.fillStyle = '#e9e6e0'; g.fillText(`${i + 1}. ${r.name}${multi ? ` (${L.name})` : ''}`, x, yy);
    g.fillStyle = '#9da2a8'; g.textAlign = 'right'; g.fillText(`${fmt(polyArea(r.pts))} m²`, x + cw - pad, yy); g.textAlign = 'left';
  });
  return cv;
}
$('#shBoard').addEventListener('click', async () => {
  const b = $('#shBoard'); b.disabled = true;
  try {
    const cv = await presentationBoard((m) => { $('#shStatus').textContent = m; });
    const url = cv.toDataURL('image/jpeg', 0.92), a = document.createElement('a'); a.href = url; a.download = fileName('plansa', 'jpg'); a.click();
    galleryAdd(cv, 'foto'); $('#shStatus').textContent = t('Planșa e gata și s-a descărcat.');
  } catch (e) { console.error(e); $('#shStatus').textContent = t('Nu a reușit') + ': ' + e.message; }
  b.disabled = false;
});

// ================= Pornire =================
window.I18N.apply(document); window.I18N.mountSelector($('#langSel'));
renderCatalog(); setTool('select');
let saved = null;
try { saved = localStorage.getItem(STORE_KEY); } catch (e) { }
// proiectul salvat înainte de lista de proiecte intră automat în listă
if (saved && !projList().length) { try { const d = JSON.parse(saved); if (!d.id) { d.id = uid('p'); saved = JSON.stringify(d); } lsSet(PKEY(d.id), saved); lsSet(LIST_KEY, JSON.stringify([{ id: d.id, name: d.name, updated: Date.now(), area: 0, thumb: null }])); } catch (e) { } }
const qp = new URLSearchParams(location.search).get('sablon');
if (qp) loadTemplate(qp);
else if (saved) { try { P = normalize(JSON.parse(saved)); refreshAll(); setTimeout(() => { zoomFit(); setCam('persp'); }, 0); commit(); } catch (e) { console.error(e); const kept = lsSet('planora-backup-stricat', saved); loadTemplate('apartament'); toast(kept ? t('Proiectul salvat nu s-a putut citi; o copie e păstrată în browser. Am deschis un șablon.') : t('Proiectul salvat nu s-a putut citi și nici copia nu a încăput în memorie. Am deschis un șablon.'), 9000); } }
else loadTemplate('apartament');
setTimeout(() => { resize2D(); resize3D(); zoomFit(); }, 0);
loop();

// ================= Panoul „Casa mea inteligentă” =================
// cadre mici cu casa privită de jur împrejur, pentru globul din panou (randare rapidă, fără umbre fine)
async function orbitFrames(n = 36, w = 560, h = 420) {
  rendering = true;
  const prevPR = renderer.getPixelRatio(), prevSize = renderer.getSize(new THREE.Vector2()), keepAll = P.env.allLevels, keepCut = P.env.cutaway, frames = [];
  // globul arată casa curată, din afară: fără instalații, fără cutia obiectului selectat și fără pereți tăiați
  const hidden = [...instGroups, selBox].filter((o) => o && o.visible);
  try {
    let rb = false;
    if (!P.env.allLevels && P.levels.length > 1) { P.env.allLevels = true; rb = true; }
    if (P.env.cutaway) { P.env.cutaway = false; rb = true; }
    if (rb) rebuild3D();
    hidden.forEach((o) => { o.visible = false; });
    updateCeiling(true);
    const hb = houseBounds(), hx = (hb.x1 + hb.x2) / 2, hz = (hb.y1 + hb.y2) / 2, R = Math.max(hb.x2 - hb.x1, hb.y2 - hb.y1, 4);
    const top = Math.max(2.7, ...P.levels.map((L, i) => levelElev(i) + levelTop(L)));
    const cam = new THREE.PerspectiveCamera(38, w / h, 0.1, 4000);
    renderer.setPixelRatio(1); renderer.setSize(w, h, false);
    for (let i = 0; i < n; i++) {
      const a = Math.PI * 0.75 + (i / n) * Math.PI * 2, D = R * 1.6 + top * 0.9 + 6;
      cam.position.set(hx + Math.cos(a) * D, top * 0.6 + R * 0.45 + 2, hz + Math.sin(a) * D); cam.lookAt(hx, top * 0.38, hz);
      renderer.render(scene, cam);
      const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(renderer.domElement, 0, 0); frames.push(c);
      if (i % 4 === 3) await new Promise((r) => setTimeout(r, 0));
    }
  } finally {
    renderer.setPixelRatio(prevPR); renderer.setSize(prevSize.x, prevSize.y, false);
    hidden.forEach((o) => { o.visible = true; });
    if (P.env.allLevels !== keepAll || P.env.cutaway !== keepCut) { P.env.allLevels = keepAll; P.env.cutaway = keepCut; syncLevelUI(); rebuild3D(); }
    rendering = false; invalidate();
  }
  return frames;
}
const planuri3D = initPlanuri3D({
  THREE, camera, controls, renderer, scene, t, fmt, project: () => P, getWalk: () => walk, setWalk, syncLevelUI, rebuild3D, applyEnv, resize3D, updateCeiling, invalidate,
  setRendering: (b) => { rendering = b; }, renderPhoto, renderSize: () => renderer.getSize(new THREE.Vector2()), plan3D, houseBounds, levelElev, levelTop, polyArea, inPoly, entranceSide,
  itemInfo: (type) => BY_TYPE[type], faraSelectie: () => { sel = null; highlight3D(); }, buildArhitect, galleryAdd, fileName, toast,
});
const planVanzare = initPlanVanzare({
  t, fmt, esc, polyArea, inPoly, project: () => P, planCanvas, stairHoles, fileName, toast, openModal, galleryAdd, planuri3D,
  grosimePerete: (rm) => { const ws = roomWalls(rm); return ws.length ? ws.reduce((a, w) => a + w.t, 0) / ws.length : 0.15; },
});
const casaSmart = initCasaSmart({
  project: () => P, polyArea, orbitFrames, openModal, toast, instalatii: () => INST.planHouse(P.levels, instOpts()), region: () => costState.region,
  setScene(hour, lights) { if (hour != null) P.env.hour = hour; P.env.lights = lights; rebuild3D(); applyEnv(); renderProps(); commit(); },
});

// Interfață pentru automatizare și teste (capturi pentru galerie)
window.planora = {
  get project() { return P; }, costData, scene, loadTemplate, setCam, renderPhoto, renderPanorama, recordTour, tourPlan, tourSet, isoSet, isoReset, setLevel, addLevel, setWalk, get walk() { return walk; },
  setEnv(o) { Object.assign(P.env, o); rebuild3D(); applyEnv(); renderProps(); },
  instalatii: () => INST.planHouse(P.levels, instOpts()), verificaUsi: () => INST.checkDoors(P.levels[P.cur]), reparaUsi: () => { const m = INST.fixDoors(P.levels[P.cur]); changed(); return m; }, sectoareUsi: () => INST.swingSectors(P.levels[P.cur]), incape: (id) => { const it = P.levels[P.cur].items.find((x) => x.id === id); return it ? INST.fitCheck(P.levels[P.cur], it) : null; }, setInst, separaBucataria, comanda: (text) => runVoice(text), aplica: (acts) => applyVoice(acts), select(kind, id) { sel = { kind, id }; renderProps(); draw2D(); highlight3D(); },
  camera, controls, presentationBoard, plan3D, frontView, casaSmart, arhitect: planuri3D.genereaza, planCasa: planuri3D.planCasa, planse3D: planuri3D.planse3D, izometric: planuri3D.izometric, prezentare: planuri3D.prezentare, liber: () => arhLiberRep, problemeLiber: () => { const out = []; eachLevel((L, i) => out.push(...problemeLiber(L).map((p) => ({ nivel: i, camera: p.rm && p.rm.name, obiect: p.it.type, de: p.why })))); return out; }, orbitFrames, select(kind, id) { sel = { kind, id }; renderProps(); draw2D(); highlight3D(); },
  planVanzare,
};
