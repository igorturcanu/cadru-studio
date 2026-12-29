// Panoul „Casa mea inteligentă”: casa din proiect care se rotește într-un glob luminos,
// ceasul, vremea locului, camerele, clima, consumul estimat, siguranța și scenele de lumină.
// Senzorii nu sunt conectați: temperaturile și umiditatea sunt date de exemplu, iar consumul e o estimare.
import * as INST from './instalatii.js';

const { t } = window.I18N;
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEY = 'planora-casa-smart';

// orașul pentru vreme, după țara aleasă la costuri
const CITY = {
  md: ['Chișinău', 47.01, 28.86], ro: ['București', 44.43, 26.10], nl: ['Amsterdam', 52.37, 4.90], de: ['Berlin', 52.52, 13.40],
  fr: ['Paris', 48.86, 2.35], uk: ['Londra', 51.51, -0.13], ru: ['Moscova', 55.75, 37.62],
};
// orașul după fusul orar al telefonului (fără nicio permisiune); butonul 📍 folosește locația exactă
const TZ = {
  'Europe/Amsterdam': ['Amsterdam', 52.37, 4.90], 'Europe/Chisinau': ['Chișinău', 47.01, 28.86], 'Europe/Bucharest': ['București', 44.43, 26.10],
  'Europe/Berlin': ['Berlin', 52.52, 13.40], 'Europe/Paris': ['Paris', 48.86, 2.35], 'Europe/London': ['Londra', 51.51, -0.13], 'Europe/Moscow': ['Moscova', 55.75, 37.62],
  'Europe/Brussels': ['Bruxelles', 50.85, 4.35], 'Europe/Rome': ['Roma', 41.90, 12.50], 'Europe/Madrid': ['Madrid', 40.42, -3.70], 'Europe/Vienna': ['Viena', 48.21, 16.37],
  'Europe/Kyiv': ['Kiev', 50.45, 30.52], 'Europe/Kiev': ['Kiev', 50.45, 30.52], 'Europe/Warsaw': ['Varșovia', 52.23, 21.01], 'Europe/Dublin': ['Dublin', 53.35, -6.26], 'Europe/Lisbon': ['Lisabona', 38.72, -9.14],
};
const LOC_KEY = 'planora-casa-loc';
const ICON = { living: '🛋', dormitor: '🛏', bucatarie: '🍳', baie: '🛁', wc: '🚽', hol: '🚪', birou: '💻', garaj: '🚗', balcon: '🌿', debara: '📦', altul: '▫' };
// cât consumă o casă pe oră (din consumul zilei): dimineața și seara mai mult
const PROFILE = [0.022, 0.018, 0.016, 0.016, 0.017, 0.022, 0.038, 0.055, 0.05, 0.038, 0.034, 0.036, 0.042, 0.04, 0.035, 0.034, 0.038, 0.05, 0.064, 0.072, 0.07, 0.062, 0.048, 0.033];
const SCENES = [
  ['acasa', '🏠', 'Acasă'], ['dimineata', '☀', 'Dimineață'], ['noapte', '🌙', 'Noapte'], ['plec', '🚀', 'Plec de acasă'], ['film', '🎬', 'Film'],
];
const MODES = [['rece', '❄', 'Răcire'], ['auto', 'A', 'Automat'], ['vent', '✿', 'Ventilație'], ['cald', '♨', 'Încălzire']];
const WEATHER = (c) => (c === 0 ? ['☀', 'Senin'] : c <= 2 ? ['🌤', 'Parțial noros'] : c === 3 ? ['☁', 'Noros'] : c <= 48 ? ['🌫', 'Ceață'] : c <= 67 ? ['🌧', 'Ploaie'] : c <= 77 ? ['❄', 'Ninsoare'] : c <= 82 ? ['🌦', 'Averse'] : ['⛈', 'Furtună']);

function loadState() {
  const d = { target: 22.5, mode: 'auto', armed: false, scene: 'acasa', off: [] };
  let S = d;
  try { S = { ...d, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch (e) { console.warn('Panou casă: setări stricate, folosesc implicitele', e); }
  if (!Array.isArray(S.off)) S.off = [];
  if (!Number.isFinite(S.target)) S.target = d.target;
  S.armed = !!S.armed;
  return S;
}

export function initCasaSmart(api) {
  // api: { project(), polyArea, orbitFrames(n,w,h), setScene(hour, lights), region(), openModal, toast }
  let S = loadState(), frames = [], fi = 0, timer = null, clock = null, busy = false, again = false, captures = 0, frameCount = 36; // cadre în rotirea globului (testele de pe GitHub folosesc mai puține)
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { api.toast(t('Setările panoului nu s-au putut păstra în browser.')); } };
  const body = $('#casaBody'), modal = $('#mCasa');

  function rooms() {
    const P = api.project(), out = [];
    P.levels.forEach((L, li) => (L.rooms || []).forEach((rm, ri) => {
      const k = INST.roomKind(rm, L.items), area = api.polyArea(rm.pts);
      if (area < 1.5) return;
      out.push({ id: rm.id || `${li}-${ri}`, name: rm.name || t('Cameră'), k, area, level: P.levels.length > 1 ? L.name : '' });
    }));
    return out;
  }
  // temperaturi de exemplu: aproape de țintă, puțin diferite pe cameră
  const tempOf = (r, i) => +(S.target + ((i * 37) % 9 - 4) * 0.15 + (r.k === 'baie' ? 0.6 : r.k === 'hol' ? -0.8 : 0)).toFixed(1);
  const humOf = (r) => (r.k === 'baie' ? 62 : r.k === 'bucatarie' ? 52 : r.k === 'dormitor' ? 47 : 44);

  function energy(rs) {
    const P = api.project(), area = rs.reduce((s, r) => s + r.area, 0);
    // casă obișnuită fără încălzire electrică: ~2,5 kWh pe zi + 0,06 kWh pe m²
    let day = 2.5 + area * 0.06, solar = 0;
    try {
      const inst = api.instalatii(), n = inst.total.n || {};
      if (n.plita) day += 1.2 * Math.min(2, n.plita);
      if (inst.total.solar) solar = inst.total.solar.kwh / 365;
    } catch (e) { console.warn('Panou casă: instalațiile nu s-au calculat', e); }
    if (S.scene === 'plec') day *= 0.35;
    const h = new Date().getHours(), now = day * PROFILE[h];
    return { day, week: day * 7, month: day * 30, now, solar, area, bars: PROFILE.map((p) => p * day) };
  }
  function safety() {
    const P = api.project(); let doors = 0, wins = 0, blocked = 0;
    P.levels.forEach((L) => {
      for (const o of L.openings || []) { if (o.type === 'window') wins++; else doors++; }
      try { blocked += INST.checkDoors(L).filter((z) => z.hits.some((h) => !INST.FIXED.test(h.it.type))).length; } catch (e) { console.warn('Panou casă: verificarea ușilor', e); }
    });
    return { doors, wins, blocked };
  }

  function gauge(temp) {
    const a0 = 135, span = 270, f = Math.max(0, Math.min(1, (temp - 16) / 12)), R = 52, c = 60;
    const pt = (deg) => [c + R * Math.cos(deg * Math.PI / 180), c + R * Math.sin(deg * Math.PI / 180)];
    const arc = (from, to) => { const [x1, y1] = pt(from), [x2, y2] = pt(to); return `M${x1.toFixed(1)} ${y1.toFixed(1)} A${R} ${R} 0 ${to - from > 180 ? 1 : 0} 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`; };
    return `<svg viewBox="0 0 120 120" class="cs-gauge" aria-hidden="true"><path d="${arc(a0, a0 + span)}" class="g0"/><path d="${arc(a0, a0 + Math.max(1, span * f))}" class="g1"/></svg>`;
  }

  function render() {
    const rs = rooms(), E = energy(rs), Z = safety(), P = api.project();
    const avg = rs.length ? rs.reduce((s, r, i) => s + tempOf(r, i), 0) / rs.length : S.target;
    const hum = rs.length ? Math.round(rs.reduce((s, r) => s + humOf(r), 0) / rs.length) : 45;
    const max = Math.max(...E.bars), hNow = new Date().getHours();
    const allOk = Z.blocked === 0;
    body.innerHTML = `
      <div class="cs-top">
        <div><div class="cs-title">${esc(P.name)}</div><div class="cs-sub">${rs.length} ${t('camere')} · ${E.area.toFixed(0)} m² · ${S.armed ? '🔒 ' + t('sub pază') : '🟢 ' + t('online')}</div></div>
        <div class="cs-clock"><div class="cs-date" id="csDate"></div><div class="cs-time" id="csTime"></div></div>
        <div class="cs-card cs-weather" id="csWeather"><span class="hint">${t('Se încarcă vremea…')}</span></div>
      </div>
      <div class="cs-stage">
        <div class="cs-globe"><canvas id="csGlobe" width="560" height="420" aria-label="${t('Casa din proiect, rotită încet')}"></canvas><div class="cs-ring r1"></div><div class="cs-ring r2"></div></div>
        <div class="cs-pedestal"><span>360°</span></div>
        <div class="cs-loading" id="csLoad">${t('Pregătesc casa în 3D…')}</div>
      </div>
      <div class="cs-scenes">${SCENES.map(([k, ic, n]) => `<button class="cs-scene ${S.scene === k ? 'on' : ''}" data-scene="${k}"><b>${ic}</b>${t(n)}</button>`).join('')}</div>
      <div class="cs-rooms">${rs.length ? rs.map((r, i) => { const off = S.off.includes(r.id) || S.scene === 'plec'; return `<button class="cs-room ${off ? '' : 'lit'}" data-room="${esc(r.id)}" title="${t('Apasă ca să aprinzi sau să stingi lumina (exemplu)')}"><span class="ic">${ICON[r.k] || '▫'}</span><span class="n">${esc(r.name)}</span><span class="m">${r.area.toFixed(1)} m²${r.level ? ' · ' + esc(r.level) : ''}</span><span class="v">🌡 ${tempOf(r, i).toFixed(1)}° · 💧 ${humOf(r)}%</span><span class="v">💡 ${off ? t('stins') : t('aprins')}</span></button>`; }).join('') : `<p class="hint">${t('Desenează camere în plan ca să apară aici.')}</p>`}</div>
      <div class="cs-grid">
        <div class="cs-card"><h4>❄ ${t('Clima casei')}</h4>
          <div class="cs-clima"><div class="cs-g">${gauge(avg)}<div class="cs-gv"><b>${avg.toFixed(1)}°</b><span>${t('Țintă')} ${S.target.toFixed(1)}°</span></div></div>
          <div class="cs-cl"><div>🌡 ${avg.toFixed(1)}°</div><div>💧 ${hum}%</div><div>🍃 ${520 + rs.length * 25} ppm CO₂</div>
          <div class="cs-pm"><button data-t="-1" aria-label="${t('Mai rece')}">−</button><button data-t="1" aria-label="${t('Mai cald')}">+</button></div></div></div>
          <div class="cs-modes">${MODES.map(([k, ic, n]) => `<button class="${S.mode === k ? 'on' : ''}" data-mode="${k}" title="${t(n)}">${ic}</button>`).join('')}</div>
        </div>
        <div class="cs-card"><h4>⚡ ${t('Energie')}</h4>
          <div class="cs-now"><b>${E.now.toFixed(2)}</b> ${t('kWh acum (ora aceasta)')}</div>
          <div class="cs-bars">${E.bars.map((b, i) => `<i style="height:${Math.round(8 + b / max * 92)}%" class="${i === hNow ? 'on' : ''}"></i>`).join('')}</div>
          <div class="cs-sum"><div><span>${t('Zi')}</span><b>${E.day.toFixed(1)} kWh</b></div><div><span>${t('Săptămână')}</span><b>${E.week.toFixed(0)} kWh</b></div><div><span>${t('Lună')}</span><b>${E.month.toFixed(0)} kWh</b></div></div>
          ${E.solar ? `<div class="hint">☀ ${t('Panourile solare din proiect')}: ~${(E.solar * 30).toFixed(0)} kWh ${t('pe lună')}</div>` : ''}
        </div>
        <div class="cs-card"><h4>🛡 ${t('Siguranță')}</h4>
          <div class="cs-safe"><ul>
            <li class="${S.armed ? 'ok' : 'warn'}">${S.armed ? t('Casa e sub pază') : t('Alarma e oprită')}</li>
            <li class="${allOk ? 'ok' : 'warn'}">${allOk ? t('Ușile se deschid liber') : `${Z.blocked} ${t('uși blocate de mobilă')}`}</li>
            <li class="ok">${Z.doors} ${t('uși')} · ${Z.wins} ${t('ferestre')} · ${Z.doors + Z.wins} ${t('senzori propuși')}</li>
          </ul><button class="cs-lock ${S.armed ? 'on' : ''}" id="csArm" aria-label="${t('Pornește sau oprește alarma')}">${S.armed ? '🔒' : '🔓'}</button></div>
        </div>
      </div>
      <p class="cs-note">${t('Date de exemplu: senzorii nu sunt conectați, iar consumul e o estimare pentru o casă fără încălzire electrică. Scenele schimbă ora și luminile din scena 3D.')}</p>`;
    tick(); paint(); showWeather();
    body.querySelectorAll('[data-scene]').forEach((b) => b.addEventListener('click', () => scene(b.dataset.scene)));
    body.querySelectorAll('[data-room]').forEach((b) => b.addEventListener('click', () => { const id = b.dataset.room; S.off = S.off.includes(id) ? S.off.filter((x) => x !== id) : [...S.off, id]; save(); render(); }));
    body.querySelectorAll('[data-t]').forEach((b) => b.addEventListener('click', () => { S.target = Math.max(16, Math.min(28, S.target + 0.5 * +b.dataset.t)); save(); render(); }));
    body.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { S.mode = b.dataset.mode; save(); render(); }));
    $('#csArm').addEventListener('click', () => { S.armed = !S.armed; save(); render(); });
    $('#csLoad').hidden = frames.length > 0;
  }

  function tick() {
    const d = new Date(), dt = $('#csDate'), tm = $('#csTime'); if (!dt) return;
    dt.textContent = d.toLocaleDateString(document.documentElement.lang || 'ro', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
    tm.textContent = d.toLocaleTimeString(document.documentElement.lang || 'ro', { hour: '2-digit', minute: '2-digit' });
  }
  function paint() {
    const cv = $('#csGlobe'); if (!cv || !frames.length) return;
    const f = frames[fi % frames.length], g = cv.getContext('2d');
    g.clearRect(0, 0, cv.width, cv.height); g.drawImage(f, 0, 0, cv.width, cv.height);
  }
  // vremea se cere o dată la deschidere (și cel mult o dată la 15 minute); eșecul se ține minte 2 minute
  let wx = null, wxErr = 0, wxBusy = false;
  const cityNow = () => {
    try { const g = JSON.parse(localStorage.getItem(LOC_KEY) || 'null'); if (g && Number.isFinite(g.lat) && Number.isFinite(g.lon) && Math.abs(g.lat) <= 90 && Math.abs(g.lon) <= 180) return [t('Locația ta'), g.lat, g.lon]; } catch (e) { console.warn('Panou casă: locația salvată', e); }
    let tz = ''; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { /* browser fără fus orar */ }
    return TZ[tz] || CITY[api.region()] || CITY.md;
  };
  const hasGps = () => { try { return !!localStorage.getItem(LOC_KEY); } catch (e) { return false; } }; // ↺ apare și pentru o valoare stricată, ca s-o poți șterge
  function useGps() {
    if (!navigator.geolocation) return api.toast(t('Telefonul nu dă locația în această pagină.'));
    api.toast(t('Caut locația telefonului…'));
    navigator.geolocation.getCurrentPosition((pos) => {
      // păstrăm doar 2 zecimale (~1 km): destul pentru vreme
      const g = { lat: Math.round(pos.coords.latitude * 100) / 100, lon: Math.round(pos.coords.longitude * 100) / 100 };
      try { localStorage.setItem(LOC_KEY, JSON.stringify(g)); } catch (e) { console.warn(e); }
      wx = null; wxErr = 0; weather();
    }, (err) => { console.warn('Panou casă: locația', err); api.toast(t('Locația nu e permisă; arăt vremea după fusul orar.')); }, { timeout: 15000, maximumAge: 3600000 });
  }
  function showWeather() {
    const box = $('#csWeather'); if (!box) return;
    const [city] = cityNow();
    if (wx && wx.city === city) box.innerHTML = `<div class="cs-w1"><span class="cs-wi">${WEATHER(wx.code)[0]}</span><div><b>${esc(t(city))}</b><span>${t(WEATHER(wx.code)[1])}</span></div><span class="cs-wt">${Math.round(wx.temp)}°</span></div><div class="cs-w2"><button class="cs-gps" id="csGps" title="${t('Vremea după locația telefonului')}" aria-label="${t('Vremea după locația telefonului')}">📍</button>${hasGps() ? `<button class="cs-gps" id="csTz" title="${t('Vremea după fusul orar')}" aria-label="${t('Vremea după fusul orar')}">↺</button>` : ''} ↑ ${Math.round(wx.max)}° · ↓ ${Math.round(wx.min)}°</div>`;
    else if (wxErr && !wxBusy) box.innerHTML = `<b>${esc(t(city))}</b> <span class="hint">${t('Vremea nu s-a putut încărca (fără internet?).')}</span> <button class="cs-gps" id="csGps" title="${t('Vremea după locația telefonului')}" aria-label="${t('Vremea după locația telefonului')}">📍</button>${hasGps() ? `<button class="cs-gps" id="csTz" title="${t('Vremea după fusul orar')}" aria-label="${t('Vremea după fusul orar')}">↺</button>` : ''}`;
  }
  // butonul 📍 din cardul vremii (cardul se rescrie, așa că ascultăm pe tot panoul)
  body.addEventListener('click', (e) => {
    if (e.target.closest('#csGps')) useGps();
    else if (e.target.closest('#csTz')) { try { localStorage.removeItem(LOC_KEY); } catch (err) { console.warn(err); } wx = null; wxErr = 0; weather(); }
  });
  async function weather() {
    const [city, lat, lon] = cityNow();
    if (wxBusy || (wx && wx.city === city && wx.lat === lat && wx.lon === lon && Date.now() - wx.at < 15 * 60000) || Date.now() - wxErr < 120000) return showWeather();
    wxBusy = true;
    const ac = new AbortController(), to = setTimeout(() => ac.abort(), 8000);
    try {
      const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`, { signal: ac.signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      if (!j.current || !j.daily) throw new Error('răspuns fără date');
      wx = { city, lat, lon, at: Date.now(), temp: j.current.temperature_2m, code: j.current.weather_code, max: j.daily.temperature_2m_max[0], min: j.daily.temperature_2m_min[0] }; wxErr = 0;
    } catch (e) {
      console.warn('Panou casă: vremea', e); wxErr = Date.now();
    } finally {
      clearTimeout(to); wxBusy = false;
      const now = cityNow();
      if (now[1] !== lat || now[2] !== lon) weather(); else showWeather();
    }
  }

  const freeFrames = (list) => list.forEach((c) => { c.width = 0; c.height = 0; });
  async function capture() {
    if (busy) { again = true; return; }
    busy = true;
    const ld = $('#csLoad'); if (ld) ld.hidden = false;
    try { const fresh = await api.orbitFrames(frameCount, 560, 420); freeFrames(frames); frames = fresh; fi = 0; captures++; }
    catch (e) { console.error(e); api.toast(t('Casa 3D nu s-a putut pregăti pentru panou.')); }
    finally {
      busy = false; const l = $('#csLoad'); if (l) l.hidden = frames.length > 0; paint();
      if (again && modal.classList.contains('open')) { again = false; capture(); } else again = false;
    }
  }
  function close() {
    clearInterval(timer); clearInterval(clock);
    if (document.fullscreenElement) document.exitFullscreen().catch((e) => console.warn(e));
    if (!busy) { freeFrames(frames); frames = []; }
  }
  function scene(k) {
    S.scene = k;
    if (k === 'acasa') S.off = [];
    save();
    const H = { acasa: [17.5, 'auto'], dimineata: [8, 'auto'], noapte: [22, 'on'], plec: [null, 'off'], film: [20.5, 'off'] }[k];
    if (k === 'plec') S.armed = true;
    api.setScene(H[0], H[1]);
    render(); capture();
  }

  function open() {
    api.openModal('#mCasa'); render(); weather(); capture(); // vremea întâi: globul se randează greu pe telefoane slabe
    clearInterval(timer); clearInterval(clock);
    timer = setInterval(() => { if (!modal.classList.contains('open')) { close(); return; } if (frames.length) { fi++; paint(); } }, 110);
    clock = setInterval(tick, 15000);
  }
  $('#casaBtn').addEventListener('click', open);
  $('#csFull').addEventListener('click', () => {
    const el = modal.querySelector('.dialog');
    if (document.fullscreenElement) document.exitFullscreen().catch((e) => console.warn(e));
    else if (el.requestFullscreen) el.requestFullscreen().catch(() => api.toast(t('Ecranul întreg nu e permis aici.')));
    else api.toast(t('Ecranul întreg nu e permis aici.'));
  });
  return { open, render, get frames() { return frames.length; }, get captures() { return captures; }, get frameCount() { return frameCount; }, set frameCount(n) { frameCount = Math.max(4, Math.min(72, Math.round(n) || 36)); }, get busy() { return busy || again; }, get state() { return S; } };
}
