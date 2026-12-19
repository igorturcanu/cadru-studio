// Depou Video — serverul tău de linkuri (Cloudflare Worker + R2).
// Un singur fișier: îl lipești în Cloudflare → Workers → „Edit code” → Deploy.
// Are nevoie de:
//   • legătura R2 cu numele DEPOZIT (bucket-ul tău, ex. „depou-video”);
//   • secretul PAROLA (parola ta de administrare; nu stă în cod).
// Ce face: aplicația Depou de pe tabletă urcă aici o copie a filmării și primește un link
// /s/<id> care nu expiră singur. Linkul poate avea parolă, dată de expirare sau poate fi oprit.
//
// În R2:  f/<id>       conținutul fișierului
//         m/<id>.json  descrierea (fișier sau dosar): nume, dosar, acces, listă de fișiere

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, HEAD, POST, PUT, DELETE, OPTIONS",
  "access-control-allow-headers": "content-type, x-parola, x-parola-link",
  "access-control-max-age": "86400",
};
const JSON_H = { "content-type": "application/json; charset=utf-8", ...CORS };
const json = (date, status = 200) => new Response(JSON.stringify(date), { status, headers: JSON_H });
const eroare = (mesaj, status = 400) => json({ eroare: mesaj }, status);
const ID_BUN = /^[A-Za-z0-9]{8,24}$/;

function idNou() {
  const alfabet = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const b = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(b, (x) => alfabet[x % alfabet.length]).join("");
}
const numeCurat = (n) => String(n || "fisier").replace(/[\\/\u0000-\u001f]/g, "_").slice(0, 180) || "fisier";
const hex = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, "0")).join("");
const sha = async (t) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)));

// Comparație în timp constant (nu se poate ghici parola după timp).
async function egal(a, b) {
  const [x, y] = await Promise.all([sha("c:" + a), sha("c:" + b)]);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0;
}
async function hmac(cheie, text) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(cheie), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(text))).slice(0, 32);
}
const esteAdmin = async (req, env) => !!env.PAROLA && egal(req.headers.get("x-parola") || "", env.PAROLA);

async function citesteMeta(env, id) {
  if (!ID_BUN.test(id || "")) return null;
  const o = await env.DEPOZIT.get(`m/${id}.json`);
  return o ? o.json() : null;
}
const scrieMeta = (env, m) => env.DEPOZIT.put(`m/${m.id}.json`, JSON.stringify(m), { httpMetadata: { contentType: "application/json" } });

// Cine păzește un fișier: el însuși și dosarul lui. Întoarce motivul blocării sau cine cere parolă.
async function verificaAcces(env, m) {
  const lant = [m];
  if (m.dosar) { const d = await citesteMeta(env, m.dosar); if (d) lant.push(d); }
  for (const x of lant) {
    if (x.public === false) return { blocat: "Linkul a fost oprit de proprietar." };
    if (x.expira && Date.now() > x.expira) return { blocat: "Linkul a expirat." };
  }
  return { cuParola: lant.filter((x) => x.parolaHash) };
}
async function parolaBuna(x, parola) { return !!parola && egal(await sha(x.sare + ":" + parola), x.parolaHash); }
const cheieAcces = (env, x) => hmac(env.PAROLA, "acces:" + x.id + ":" + x.parolaHash);

// Verifică parola linkului (antet x-parola-link) sau cheia ?k= din linkul de descărcare.
async function treceDeParola(env, req, url, pazitori) {
  for (const x of pazitori) {
    const k = url.searchParams.get("k") || "";
    const okCheie = k && (await egal(k, await cheieAcces(env, x)));
    if (!okCheie && !(await parolaBuna(x, req.headers.get("x-parola-link") || ""))) return false;
  }
  return true;
}

const despreFisier = (m) => ({ id: m.id, nume: m.nume, marime: m.marime, tip: m.tipMedia || "", creat: m.creat, descarcari: m.descarcari || 0 });

async function api(req, env, url) {
  const cale = url.pathname.slice(5);
  const met = req.method;

  // ---- public: ce vede cine primește linkul ----
  if (met === "GET" && cale.startsWith("public/")) {
    const m = await citesteMeta(env, cale.slice(7));
    if (!m) return eroare("Linkul nu există sau a fost șters.", 404);
    const a = await verificaAcces(env, m);
    if (a.blocat) return eroare(a.blocat, 410);
    if (a.cuParola.length && !(await treceDeParola(env, req, url, a.cuParola))) {
      return json({ parola: true, nume: m.tip === "dosar" ? m.nume : "" }, req.headers.get("x-parola-link") ? 403 : 401);
    }
    const k = a.cuParola.length ? await cheieAcces(env, a.cuParola[a.cuParola.length - 1]) : "";
    if (m.tip === "dosar") {
      const fisiere = [];
      for (const id of m.fisiere || []) { const f = await citesteMeta(env, id); if (f) fisiere.push(despreFisier(f)); }
      return json({ tip: "dosar", nume: m.nume, creat: m.creat, expira: m.expira || 0, fisiere, k });
    }
    return json({ ...despreFisier(m), tip: "fisier", tipMedia: m.tipMedia || "", expira: m.expira || 0, k });
  }

  // ---- de aici în jos: doar cu parola ta de administrare ----
  if (met === "OPTIONS") return new Response(null, { headers: CORS });
  if (!(await esteAdmin(req, env))) return eroare(env.PAROLA ? "Parola serverului nu e bună." : "Serverului îi lipsește secretul PAROLA.", 401);
  const corp = met === "POST" || (met === "PUT" && !cale.startsWith("urca/parte")) || met === "DELETE" ? await req.json().catch(() => ({})) : null;
  const link = (id) => `${url.origin}/s/${id}`;

  if (met === "POST" && cale === "verifica") {
    if (!env.DEPOZIT) return eroare("Lipsește legătura R2 cu numele DEPOZIT.", 500);
    return json({ ok: true });
  }

  if (met === "POST" && cale === "dosar") {
    const m = { id: idNou(), tip: "dosar", nume: numeCurat(corp.nume), creat: Date.now(), fisiere: [] };
    await scrieMeta(env, m);
    return json({ id: m.id, link: link(m.id) });
  }

  if (met === "POST" && cale === "urca/start") {
    const id = idNou();
    const up = await env.DEPOZIT.createMultipartUpload(`f/${id}`, {
      httpMetadata: { contentType: String(corp.tip || "application/octet-stream") },
    });
    return json({ id, uploadId: up.uploadId });
  }
  if (met === "PUT" && cale === "urca/parte") {
    const id = url.searchParams.get("id"), uploadId = url.searchParams.get("uploadId"), nr = Number(url.searchParams.get("nr"));
    if (!ID_BUN.test(id || "") || !uploadId || !(nr >= 1 && nr <= 10000) || !req.body) return eroare("Cerere incompletă.");
    const parte = await env.DEPOZIT.resumeMultipartUpload(`f/${id}`, uploadId).uploadPart(nr, req.body);
    return json(parte);
  }
  if (met === "POST" && cale === "urca/gata") {
    if (!ID_BUN.test(corp.id || "")) return eroare("Cerere incompletă.");
    const obj = await env.DEPOZIT.resumeMultipartUpload(`f/${corp.id}`, corp.uploadId).complete(corp.parti || []);
    const m = { id: corp.id, tip: "fisier", nume: numeCurat(corp.nume), marime: obj.size, tipMedia: String(corp.tipMedia || ""), creat: Date.now(), dosar: "" };
    const d = corp.dosar ? await citesteMeta(env, corp.dosar) : null;
    if (d && d.tip === "dosar") { m.dosar = d.id; d.fisiere = [...new Set([...(d.fisiere || []), m.id])]; await scrieMeta(env, d); }
    await scrieMeta(env, m);
    return json({ id: m.id, link: link(m.id), dosar: m.dosar, linkDosar: m.dosar ? link(m.dosar) : "" });
  }
  if (met === "POST" && cale === "urca/anuleaza") {
    try { await env.DEPOZIT.resumeMultipartUpload(`f/${corp.id}`, corp.uploadId).abort(); } catch {}
    return json({ ok: true });
  }

  if (met === "PUT" && cale.startsWith("acces/")) {
    const m = await citesteMeta(env, cale.slice(6));
    if (!m) return eroare("Nu există.", 404);
    if ("public" in corp) m.public = !!corp.public;
    if ("expira" in corp) m.expira = Number(corp.expira) || 0;
    if ("parola" in corp) {
      if (!corp.parola) { delete m.parolaHash; delete m.sare; }
      else if (String(corp.parola).length < 4) return eroare("Parola linkului trebuie să aibă cel puțin 4 caractere.");
      else { m.sare = idNou(); m.parolaHash = await sha(m.sare + ":" + corp.parola); }
    }
    await scrieMeta(env, m);
    return json({ ok: true });
  }

  if (met === "DELETE" && cale === "sterge") {
    let sterse = 0;
    for (const id of (corp.iduri || []).slice(0, 500)) {
      const m = await citesteMeta(env, id);
      if (!m) continue;
      const deSters = m.tip === "dosar" ? [...(m.fisiere || []), m.id] : [m.id];
      for (const x of deSters) { await env.DEPOZIT.delete([`f/${x}`, `m/${x}.json`]); sterse++; }
      if (m.tip === "fisier" && m.dosar) {
        const d = await citesteMeta(env, m.dosar);
        if (d) { d.fisiere = (d.fisiere || []).filter((x) => x !== m.id); await scrieMeta(env, d); }
      }
    }
    return json({ ok: true, sterse });
  }

  if (met === "GET" && cale === "spatiu") {
    let marime = 0, nr = 0, cursor;
    do {
      const l = await env.DEPOZIT.list({ prefix: "f/", cursor, limit: 1000 });
      for (const o of l.objects) { marime += o.size; nr++; }
      cursor = l.truncated ? l.cursor : undefined;
    } while (cursor);
    return json({ marime, nr });
  }

  return eroare("Necunoscut.", 404);
}

async function servesteFisier(req, env, url, id, descarca) {
  const m = await citesteMeta(env, id);
  if (!m || m.tip !== "fisier") return new Response("Fișierul nu există sau a fost șters.", { status: 404 });
  const a = await verificaAcces(env, m);
  if (a.blocat) return new Response(a.blocat, { status: 410 });
  if (a.cuParola.length && !(await treceDeParola(env, req, url, a.cuParola.slice(-1)))) return new Response("Linkul cere parolă.", { status: 401 });
  const obj = await env.DEPOZIT.get(`f/${id}`, { range: req.headers, onlyIf: req.headers });
  if (!obj) return new Response("Nu am găsit fișierul.", { status: 404 });
  const h = new Headers(CORS);
  obj.writeHttpMetadata(h);
  h.set("etag", obj.httpEtag);
  h.set("accept-ranges", "bytes");
  h.set("cache-control", "private, max-age=600");
  h.set("content-disposition", `${descarca ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(m.nume)}`);
  if (!("body" in obj)) return new Response(null, { status: 304, headers: h });
  let status = 200;
  if (obj.range && req.headers.has("range")) {
    const start = obj.range.offset ?? obj.size - obj.range.suffix;
    const len = obj.range.length ?? obj.size - start;
    h.set("content-range", `bytes ${start}-${start + len - 1}/${obj.size}`);
    h.set("content-length", String(len));
    status = 206;
  } else h.set("content-length", String(obj.size));
  if (descarca && req.method === "GET" && !req.headers.has("range")) {
    m.descarcari = (m.descarcari || 0) + 1;
    await scrieMeta(env, m);
  }
  return new Response(req.method === "HEAD" ? null : obj.body, { status, headers: h });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    try {
      if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
      if (url.pathname.startsWith("/api/")) return await api(req, env, url);
      const f = url.pathname.match(/^\/(f|d)\/([A-Za-z0-9]{8,24})(?:\/.*)?$/);
      if (f && (req.method === "GET" || req.method === "HEAD")) return await servesteFisier(req, env, url, f[2], f[1] === "d");
      if (/^\/s\/[A-Za-z0-9]{8,24}\/?$/.test(url.pathname)) return new Response(PAGINA, { headers: { "content-type": "text/html; charset=utf-8" } });
      if (url.pathname === "/") return new Response(ACASA, { headers: { "content-type": "text/html; charset=utf-8" } });
      return new Response("Nu există.", { status: 404 });
    } catch (e) {
      return eroare("Eroare pe server: " + (e && e.message ? e.message : e), 500);
    }
  },
};

const STIL = `
:root{--fond:#14161b;--card:#1e2128;--card2:#252932;--linie:#2e323c;--text:#eceef2;--gri:#9aa1ad;--acc:#f2a33a;--acc2:#ffbe63;--rosu:#ff6b6b}
*{box-sizing:border-box}html{background:#14161b}body{margin:0;background:var(--fond);color:var(--text);font:16px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:900px;margin:0 auto;padding:1.4rem}.sigla{display:flex;align-items:center;gap:.55rem;font-weight:750;font-size:1.15rem;margin-bottom:1.2rem}
.patrat{background:var(--acc);color:#1a1d23;border-radius:8px;width:32px;height:32px;display:grid;place-items:center;font-size:.9rem}
.card{background:var(--card);border:1px solid var(--linie);border-radius:14px;padding:1.1rem;margin-bottom:.8rem}
.gri{color:var(--gri)}.rand{display:flex;align-items:center;gap:.8rem;flex-wrap:wrap}.rand .t{flex:1;min-width:0}.t b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.btn{background:var(--acc);color:#1a1d23;border:0;border-radius:10px;padding:.6rem 1rem;font:inherit;font-weight:650;cursor:pointer;text-decoration:none;display:inline-flex;gap:.4rem;align-items:center}
.btn.sec{background:var(--card2);color:var(--text);border:1px solid var(--linie)}
input{background:#15171c;color:var(--text);border:1px solid var(--linie);border-radius:10px;padding:.65rem .8rem;font:inherit;width:100%}
video,img{width:100%;max-height:70vh;background:#000;border-radius:10px;display:block;margin-bottom:.8rem}
.mesaj{text-align:center;padding:2.5rem 1rem}.rosu{color:var(--rosu)}`;

const PAGINA = `<!DOCTYPE html><html lang="ro"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Depou Video</title><style>${STIL}</style></head><body><main>
<div class="sigla"><span class="patrat">▶</span> Depou Video</div><div id="c"><p class="gri">Se încarcă…</p></div></main>
<script>
const id = location.pathname.split("/")[2];
const c = document.getElementById("c");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (x) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[x]));
const mar = (b) => { if (b < 1024) return b + " B"; const u = ["KB","MB","GB","TB"]; let i = -1; do { b /= 1024; i++; } while (b >= 1024 && i < 3); return b.toFixed(b < 10 ? 1 : 0) + " " + u[i]; };
const data = (t) => new Date(t).toLocaleString("ro-RO", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const eVideo = (f) => /^video\\//.test(f.tipMedia || f.tip) || /\\.(mp4|mov|m4v|webm)$/i.test(f.nume);
const eImg = (f) => /^image\\//.test(f.tipMedia || f.tip);
async function incarca(parola) {
  const r = await fetch("/api/public/" + id, { headers: parola ? { "x-parola-link": parola } : {} });
  const j = await r.json().catch(() => ({}));
  if (j.parola) return cereParola(r.status === 403);
  if (!r.ok) { c.innerHTML = '<div class="card mesaj"><h2>' + esc(j.eroare || "Linkul nu merge.") + '</h2></div>'; return; }
  const q = j.k ? "?k=" + j.k : "";
  const fis = j.tip === "dosar" ? j.fisiere : [j];
  let h = j.tip === "dosar"
    ? '<div class="card"><h2 style="margin:0">📁 ' + esc(j.nume) + '</h2><span class="gri">' + fis.length + ' fișiere · ' + mar(fis.reduce((a, f) => a + f.marime, 0)) + (j.expira ? ' · expiră ' + data(j.expira) : '') + '</span></div>'
    : "";
  if (j.tip === "fisier" && eVideo(j)) h += '<video controls playsinline src="/f/' + j.id + q + '"></video>';
  if (j.tip === "fisier" && eImg(j)) h += '<img alt="" src="/f/' + j.id + q + '">';
  for (const f of fis) h += '<div class="card rand"><span style="font-size:1.4rem">' + (eVideo(f) ? "🎬" : eImg(f) ? "🖼" : "📄") + '</span><div class="t"><b>' + esc(f.nume) + '</b><span class="gri">' + data(f.creat) + ' · ' + mar(f.marime) + '</span></div>' +
    (j.tip === "dosar" && (eVideo(f) || eImg(f)) ? '<a class="btn sec" href="/f/' + f.id + q + '" target="_blank">▶ Vezi</a>' : '') +
    '<a class="btn" href="/d/' + f.id + q + '">⬇ Descarcă</a></div>';
  if (j.tip === "fisier" && j.expira) h += '<p class="gri">Linkul expiră ' + data(j.expira) + '.</p>';
  c.innerHTML = h;
}
function cereParola(gresita) {
  c.innerHTML = '<div class="card mesaj"><h2>🔒 Linkul cere parolă</h2><p class="gri">Scrie parola primită de la cel care ți-a trimis linkul.</p>' +
    '<form id="fp" style="max-width:340px;margin:0 auto;display:grid;gap:.6rem"><input type="password" id="p" autofocus placeholder="parola"><button class="btn">Deschide</button>' +
    (gresita ? '<span class="rosu">Parola nu e bună.</span>' : '') + '</form></div>';
  document.getElementById("fp").onsubmit = (e) => { e.preventDefault(); incarca(document.getElementById("p").value); };
}
incarca("");
</script></body></html>`;

const ACASA = `<!DOCTYPE html><html lang="ro"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Depou Video</title><style>${STIL}</style></head><body><main>
<div class="sigla"><span class="patrat">▶</span> Depou Video</div>
<div class="card mesaj"><h2>Serverul merge ✔</h2><p class="gri">Copiază adresa acestei pagini în Depou Video → Setări → „Serverul meu”.</p></div>
</main></body></html>`;
