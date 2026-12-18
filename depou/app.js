// Depou Video (varianta pentru tabletă).
// Filmările se păstrează în memoria privată a browserului (Origin Private File System),
// pe dispozitiv. Lista lor stă în fișierul "biblioteca.json".
// Pe internet pleacă o filmare doar când apeși „Urcă și pe Gofile” (copie în cloud + link).

const $ = (s) => document.querySelector(s);
const GB = 1024 ** 3;
let limitaGB = Number(localStorage.getItem("depou_limita_gb")) || 25;
let biblioteca = []; // { id, nume, tip, marime, filmat, adaugat, dosar, nota, durata, stea, gofile? }
let radacina, dirFisiere, dirMini;
const urlMini = new Map();

// ---------- utilitare ----------
function marimeText(b) {
  if (b < 1024) return b + " B";
  const u = ["KB", "MB", "GB", "TB"];
  let i = -1;
  do { b /= 1024; i++; } while (b >= 1024 && i < u.length - 1);
  return b.toFixed(b < 10 ? 1 : 0) + " " + u[i];
}
function dataText(d) {
  return new Date(d).toLocaleString("ro-RO", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
function timpText(sec) {
  if (!isFinite(sec) || sec <= 0) return "";
  sec = Math.round(sec);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function toast(t) {
  const el = $("#toast");
  el.textContent = t;
  el.classList.add("arata");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove("arata"), 2800);
}
function idNou() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
const eVideo = (f) => /^video\//.test(f.tip) || /\.(mp4|mov|m4v|webm|mkv|3gp)$/i.test(f.nume);
const eImagine = (f) => /^image\//.test(f.tip);
const totalFolosit = () => biblioteca.reduce((a, f) => a + f.marime, 0);

// ---------- stocare ----------
let lantSalvare = Promise.resolve();
function salveazaBiblioteca() {
  lantSalvare = lantSalvare.then(async () => {
    const fh = await radacina.getFileHandle("biblioteca.json", { create: true });
    const w = await fh.createWritable();
    await w.write(JSON.stringify(biblioteca));
    await w.close();
  }).catch((e) => toast("Nu am putut salva lista: " + e.message));
  return lantSalvare;
}
async function citesteBiblioteca() {
  try {
    const fh = await radacina.getFileHandle("biblioteca.json");
    biblioteca = JSON.parse(await (await fh.getFile()).text());
  } catch { biblioteca = []; }
  // Curățenie: scoate din listă ce nu mai are fișier (ex. copiere întreruptă).
  const existente = new Set();
  for await (const nume of dirFisiere.keys()) existente.add(nume);
  const inainte = biblioteca.length;
  biblioteca = biblioteca.filter((f) => existente.has(f.id));
  for (const nume of existente) if (!biblioteca.some((f) => f.id === nume)) await dirFisiere.removeEntry(nume).catch(() => {});
  if (biblioteca.length !== inainte) await salveazaBiblioteca();
}
async function fisierDin(f) {
  return (await dirFisiere.getFileHandle(f.id)).getFile();
}

// ---------- contor de spațiu ----------
async function actualizeazaContor() {
  const folosit = totalFolosit();
  const pct = Math.min(100, (folosit / (limitaGB * GB)) * 100);
  let liber = "";
  try {
    const e = await navigator.storage.estimate();
    liber = ` · pe tabletă mai încap ~${marimeText(Math.max(0, e.quota - e.usage))}`;
  } catch {}
  $("#contor-text").textContent = `${biblioteca.length} fișiere · ${marimeText(folosit)} din ${limitaGB} GB${liber}`;
  $("#contor-bara").style.width = pct + "%";
  $("#contor").classList.toggle("plin", pct >= 90);
}

// ---------- listă ----------
function deseneaza() {
  const q = $("#cauta").value.trim().toLowerCase();
  const d = $("#filtru-dosar").value;
  const ord = $("#ordine").value;
  const dosare = [...new Set(biblioteca.map((f) => f.dosar).filter(Boolean))].sort();
  $("#dosare").innerHTML = dosare.map((x) => `<option value="${esc(x)}">`).join("");
  const sel = $("#filtru-dosar"), ales = sel.value;
  sel.innerHTML = `<option value="">Toate dosarele</option>` + dosare.map((x) => `<option>${esc(x)}</option>`).join("");
  sel.value = dosare.includes(ales) ? ales : "";

  const vizibile = biblioteca
    .filter((f) => (!d || f.dosar === d) && (!q || `${f.nume} ${f.dosar} ${f.nota}`.toLowerCase().includes(q)))
    .sort((a, b) => ord === "mare" ? b.marime - a.marime : ord === "vechi" ? a.filmat - b.filmat : b.filmat - a.filmat);
  $("#gol").hidden = biblioteca.length > 0;
  $("#lista").innerHTML = vizibile.map((f) => `
    <article class="fis" data-id="${f.id}">
      <div class="previzualizare" data-act="vezi">
        <img alt="" data-mini="${f.id}" hidden><span class="fara-mini">${eVideo(f) ? "🎬" : eImagine(f) ? "🖼" : "📄"}</span>
        ${f.durata ? `<span class="durata">${timpText(f.durata)}</span>` : ""}
        <button class="stea ${f.stea ? "da" : ""}" data-act="stea" title="${f.stea ? "Protejat: nu se șterge automat" : "Marchează ca important"}">${f.stea ? "★" : "☆"}</button>
      </div>
      <div class="corp">
        <div class="titlu">${esc(f.nume)}</div>
        <div class="meta">${f.dosar ? `<span class="eticheta">${esc(f.dosar)}</span>` : ""}${marimeText(f.marime)} · filmat ${dataText(f.filmat)}</div>
        ${f.nota ? `<div class="meta">${esc(f.nota)}</div>` : ""}
        ${f.pachet ? `<div class="meta">📝 ${lipseste(f.pachet).length ? "lipsește " + lipseste(f.pachet).join(", ") : "pachet complet"}</div>` : ""}
        ${f.gofile ? `<div class="meta link-gofile">☁ <a href="${esc(f.gofile.link)}" target="_blank" rel="noopener">${esc(f.gofile.link.replace(/^https:\/\//, ""))}</a></div>` : ""}
        <div class="actiuni">
          <button class="btn mic" data-act="vezi">Vezi</button>
          <button class="btn mic sec" data-act="trimite">Trimite</button>
          <button class="btn mic sec" data-act="pachet">Pachet</button>
          ${f.gofile
            ? `<button class="btn mic sec" data-act="copiaza-link" title="Copiază linkul Gofile">🔗 Copiază link</button>`
            : `<button class="btn mic sec" data-act="gofile" title="Urcă o copie pe Gofile și primește un link">☁ Urcă pe Gofile</button>`}
          <button class="btn mic pericol" data-act="sterge">Șterge</button>
        </div>
      </div>
    </article>`).join("");
  document.querySelectorAll("img[data-mini]").forEach(async (img) => {
    const u = await miniatura(img.dataset.mini);
    if (!u) return;
    img.src = u;
    img.hidden = false;
    img.nextElementSibling.hidden = true;
  });
  actualizeazaContor();
}

async function miniatura(id) {
  if (urlMini.has(id)) return urlMini.get(id);
  try {
    const f = await (await dirMini.getFileHandle(id + ".jpg")).getFile();
    const u = URL.createObjectURL(f);
    urlMini.set(id, u);
    return u;
  } catch { return null; }
}

// Face o imagine mică din filmare (la ~1 secundă) și află durata.
async function facMiniatura(intrare, fisier) {
  const url = URL.createObjectURL(fisier);
  try {
    let sursa, latime, inaltime;
    if (eImagine(intrare)) {
      sursa = await createImageBitmap(fisier);
      latime = sursa.width; inaltime = sursa.height;
    } else if (eVideo(intrare)) {
      const v = document.createElement("video");
      v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = url;
      await new Promise((ok, nu) => { v.onloadedmetadata = ok; v.onerror = nu; setTimeout(nu, 15000); });
      intrare.durata = isFinite(v.duration) ? v.duration : 0;
      v.currentTime = Math.min(1, (v.duration || 2) / 3);
      await new Promise((ok, nu) => { v.onseeked = ok; v.onerror = nu; setTimeout(nu, 15000); });
      sursa = v; latime = v.videoWidth; inaltime = v.videoHeight;
    } else return;
    const w = 480, h = Math.round((w * inaltime) / latime) || 270;
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    c.getContext("2d").drawImage(sursa, 0, 0, w, h);
    const blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.75));
    if (!blob) return;
    const fh = await dirMini.getFileHandle(intrare.id + ".jpg", { create: true });
    const wr = await fh.createWritable();
    await wr.write(blob);
    await wr.close();
  } catch {
    // Unele formate nu pot fi citite de browser; filmarea rămâne, doar fără imagine mică.
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ---------- ștergere ----------
async function sterge(id) {
  const f = biblioteca.find((x) => x.id === id);
  if (!f) return;
  await dirFisiere.removeEntry(id).catch(() => {});
  await dirMini.removeEntry(id + ".jpg").catch(() => {});
  if (urlMini.has(id)) { URL.revokeObjectURL(urlMini.get(id)); urlMini.delete(id); }
  biblioteca = biblioteca.filter((x) => x.id !== id);
}

// Alege cele mai vechi filmări (fără ★) până se eliberează `deEliberat` octeți.
function celeMaiVechi(deEliberat) {
  const alese = [];
  let eliberat = 0;
  for (const f of [...biblioteca].filter((x) => !x.stea).sort((a, b) => a.filmat - b.filmat)) {
    if (eliberat >= deEliberat) break;
    alese.push(f);
    eliberat += f.marime;
  }
  return { alese, eliberat };
}

function intreabaLimita(alese, eliberat, deEliberat, nou) {
  $("#limita-text").textContent =
    `Copiezi ${marimeText(nou)}, iar depozitul ar ajunge la ${marimeText(totalFolosit() + nou)}, peste limita de ${limitaGB} GB. ` +
    (alese.length
      ? `Pot șterge ${alese.length === 1 ? "cea mai veche filmare" : `cele mai vechi ${alese.length} filmări`} (${marimeText(eliberat)}). Cele cu ★ nu se ating.`
      : "Nu am ce șterge: toate filmările sunt marcate cu ★.") +
    (alese.length && eliberat < deEliberat ? " Nici așa nu ajunge sub limită, pentru că restul sunt marcate cu ★." : "");
  $("#limita-lista").innerHTML = alese.map((f) => `<li>${esc(f.nume)} · ${marimeText(f.marime)} · ${dataText(f.filmat)}</li>`).join("");
  $("#limita-sterge").hidden = !alese.length;
  const dlg = $("#dlg-limita");
  return new Promise((ok) => {
    const raspunde = (v) => () => { dlg.close(); ok(v); };
    $("#limita-anuleaza").onclick = raspunde("anuleaza");
    $("#limita-pastreaza").onclick = raspunde("pastreaza");
    $("#limita-sterge").onclick = raspunde("sterge");
    dlg.oncancel = (e) => { e.preventDefault(); raspunde("anuleaza")(); };
    dlg.showModal();
  });
}

// ---------- copiere în depozit ----------
let copieriActive = 0;
window.addEventListener("beforeunload", (e) => { if (copieriActive || urcari.size) { e.preventDefault(); e.returnValue = ""; } });

async function adaugaFisiere(lista) {
  lista = [...lista];
  if (!lista.length) return;
  const nou = lista.reduce((a, f) => a + f.size, 0);
  const deEliberat = totalFolosit() + nou - limitaGB * GB;
  if (deEliberat > 0) {
    const { alese, eliberat } = celeMaiVechi(deEliberat);
    const r = await intreabaLimita(alese, eliberat, deEliberat, nou);
    if (r === "anuleaza") return;
    if (r === "sterge") {
      for (const f of alese) await sterge(f.id);
      await salveazaBiblioteca();
      toast(`Am șters ${alese.length} filmări vechi (${marimeText(eliberat)})`);
      deseneaza();
    }
  }
  if (navigator.storage.persist) navigator.storage.persist().then(arataSetariInfo).catch(() => {});
  const dosar = $("#dosar").value.trim();
  const nota = $("#nota").value.trim();
  for (const fisier of lista) await copiaza(fisier, dosar, nota);
}

async function copiaza(fisier, dosar, nota) {
  const rand = document.createElement("div");
  rand.className = "rand-coada";
  rand.innerHTML = `<div class="sus"><span class="nume">${esc(fisier.name)}</span><span class="stare gri">se pregătește · ${marimeText(fisier.size)}</span></div><div class="progres"><div></div></div>`;
  $("#coada").prepend(rand);
  const stare = rand.querySelector(".stare");
  const bara = rand.querySelector(".progres > div");
  const intrare = {
    id: idNou(), nume: fisier.name, tip: fisier.type || "", marime: fisier.size,
    filmat: fisier.lastModified || Date.now(), adaugat: Date.now(), dosar, nota, durata: 0, stea: false,
  };
  copieriActive++;
  let wakeLock = null;
  try { wakeLock = await navigator.wakeLock?.request("screen"); } catch {}
  try {
    const e = await navigator.storage.estimate();
    if (e.quota - e.usage < fisier.size) throw new Error(`nu mai e loc pe tabletă (trebuie ${marimeText(fisier.size)}, sunt liberi ~${marimeText(e.quota - e.usage)})`);
    const fh = await dirFisiere.getFileHandle(intrare.id, { create: true });
    const w = await fh.createWritable();
    const cititor = fisier.stream().getReader();
    let scris = 0;
    const start = Date.now();
    try {
      for (;;) {
        const { done, value } = await cititor.read();
        if (done) break;
        await w.write(value);
        scris += value.byteLength;
        const pct = fisier.size ? (scris / fisier.size) * 100 : 100;
        const viteza = scris / ((Date.now() - start) / 1000 || 1);
        bara.style.width = pct.toFixed(1) + "%";
        stare.textContent = `${pct.toFixed(0)}% · ${marimeText(scris)} din ${marimeText(fisier.size)} · mai durează ${timpText((fisier.size - scris) / viteza) || "puțin"}`;
      }
      await w.close();
    } catch (err) {
      await w.abort().catch(() => {});
      await dirFisiere.removeEntry(intrare.id).catch(() => {});
      throw err;
    }
    stare.textContent = "Fac imaginea mică…";
    await facMiniatura(intrare, await fisierDin(intrare));
    biblioteca.push(intrare);
    await salveazaBiblioteca();
    rand.classList.add("gata");
    bara.style.width = "100%";
    stare.textContent = "Gata, e în depozit";
    deseneaza();
  } catch (err) {
    rand.classList.add("esuat");
    stare.textContent = "Nu s-a copiat: " + (err.name === "QuotaExceededError" ? "nu mai e loc pe tabletă" : err.message);
  } finally {
    copieriActive--;
    wakeLock?.release().catch(() => {});
  }
}

// ---------- vizionare, trimitere, salvare ----------
let urlVezi = null;
async function vezi(id) {
  const f = biblioteca.find((x) => x.id === id);
  const fisier = await fisierDin(f);
  urlVezi = URL.createObjectURL(fisier);
  const m = $("#vezi-media");
  m.hidden = false;
  if (eVideo(f)) m.innerHTML = `<video controls playsinline autoplay src="${urlVezi}"></video>`;
  else if (eImagine(f)) m.innerHTML = `<img src="${urlVezi}" alt="">`;
  else m.hidden = true;
  $("#vezi-nume").value = f.nume;
  $("#vezi-dosar").value = f.dosar;
  $("#vezi-nota").value = f.nota;
  $("#vezi-detalii").textContent = `${marimeText(f.marime)}${f.durata ? " · " + timpText(f.durata) : ""} · filmat ${dataText(f.filmat)} · adăugat ${dataText(f.adaugat)}`;
  arataGofileInVezi(f);
  $("#vezi-trimite").onclick = () => trimite(id);
  $("#vezi-pachet").onclick = () => { $("#dlg-vezi").close(); deschidePachet(id); };
  $("#vezi-salveaza").onclick = () => salveazaInDescarcari(id);
  const dlg = $("#dlg-vezi");
  dlg.dataset.id = id;
  dlg.showModal();
}
$("#vezi-inchide").onclick = () => $("#dlg-vezi").close();
$("#dlg-vezi").addEventListener("close", async () => {
  const dlg = $("#dlg-vezi");
  const f = biblioteca.find((x) => x.id === dlg.dataset.id);
  $("#vezi-media").innerHTML = "";
  if (urlVezi) { URL.revokeObjectURL(urlVezi); urlVezi = null; }
  if (!f) return;
  const nou = { nume: $("#vezi-nume").value.trim() || f.nume, dosar: $("#vezi-dosar").value.trim(), nota: $("#vezi-nota").value.trim() };
  if (nou.nume !== f.nume || nou.dosar !== f.dosar || nou.nota !== f.nota) {
    Object.assign(f, nou);
    await salveazaBiblioteca();
    deseneaza();
  }
});

// ---------- pachet YouTube (titlu, descriere, etichete, link; se copiază pe bucăți) ----------
function lipseste(p) {
  const l = [];
  if (!p || !p.titlu) l.push("titlu");
  if (!p || !p.descriere) l.push("descriere");
  if (!p || !p.etichete) l.push("etichete");
  return l;
}
function actualizeazaLipsa() {
  const l = lipseste({ titlu: $("#pachet-titlu").value.trim(), descriere: $("#pachet-descriere").value.trim(), etichete: $("#pachet-etichete").value.trim() });
  $("#pachet-lipseste").textContent = l.length ? "Lipsește: " + l.join(", ") + "." : "Totul e completat.";
}
function deschidePachet(id) {
  const f = biblioteca.find((x) => x.id === id);
  const p = f.pachet || {};
  $("#pachet-nume").textContent = f.nume;
  $("#pachet-titlu").value = p.titlu || "";
  $("#pachet-descriere").value = p.descriere || "";
  $("#pachet-etichete").value = p.etichete || "";
  $("#pachet-link").value = p.link || (f.gofile ? f.gofile.link : "");
  actualizeazaDescarca();
  actualizeazaLipsa();
  const dlg = $("#dlg-pachet");
  dlg.dataset.id = id;
  dlg.showModal();
}
function actualizeazaDescarca() {
  const a = $("#pachet-descarca"), l = $("#pachet-link").value.trim();
  a.href = /^https?:\/\//.test(l) ? l : "#";
  a.style.opacity = a.href.endsWith("#") ? ".4" : "1";
  a.style.pointerEvents = a.href.endsWith("#") ? "none" : "auto";
}
$("#pachet-link").addEventListener("input", actualizeazaDescarca);
["#pachet-titlu", "#pachet-descriere", "#pachet-etichete"].forEach((s) => $(s).addEventListener("input", actualizeazaLipsa));
async function copiazaCamp(sel) {
  const el = $(sel);
  const txt = el.value.trim();
  if (!txt) return toast("Câmpul e gol.");
  try { await navigator.clipboard.writeText(txt); toast("Copiat."); }
  catch { el.select(); document.execCommand("copy"); toast("Copiat."); }
}
$("#dlg-pachet").addEventListener("click", (e) => {
  const b = e.target.closest("[data-copiaza]");
  if (b) copiazaCamp("#" + b.dataset.copiaza);
});
$("#pachet-inchide").onclick = () => $("#dlg-pachet").close();
$("#dlg-pachet").addEventListener("close", async () => {
  const dlg = $("#dlg-pachet");
  const f = biblioteca.find((x) => x.id === dlg.dataset.id);
  if (!f) return;
  const nou = { titlu: $("#pachet-titlu").value.trim(), descriere: $("#pachet-descriere").value.trim(), etichete: $("#pachet-etichete").value.trim(), link: $("#pachet-link").value.trim() };
  if (JSON.stringify(nou) !== JSON.stringify(f.pachet || {})) {
    f.pachet = nou;
    await salveazaBiblioteca();
    deseneaza();
  }
});

async function trimite(id) {
  const f = biblioteca.find((x) => x.id === id);
  const fisier = new File([await fisierDin(f)], f.nume, { type: f.tip || "video/mp4" });
  if (navigator.canShare && navigator.canShare({ files: [fisier] })) {
    try { await navigator.share({ files: [fisier], title: f.nume, text: f.nota || f.nume }); }
    catch (e) { if (e.name !== "AbortError") toast("Nu s-a putut trimite: " + e.message); }
  } else {
    toast("Browserul nu poate trimite direct; îl salvez în Descărcări.");
    salveazaInDescarcari(id);
  }
}
async function salveazaInDescarcari(id) {
  const f = biblioteca.find((x) => x.id === id);
  const u = URL.createObjectURL(await fisierDin(f));
  const a = document.createElement("a");
  a.href = u; a.download = f.nume;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 60000);
}


// ---------- Gofile: copie în cloud + link de partajat ----------
// Filmarea rămâne și pe tabletă; pe Gofile urcă doar o copie.
// Documentație: https://gofile.io/api (POST https://upload.gofile.io/uploadfile, câmpul "file").
// Tokenul contului Gofile (opțional) îl pune Igor în Setări și stă doar în acest browser (localStorage).
// Fără token, Gofile face un cont de vizitator; tokenul lui îl păstrăm ca urcările să stea împreună.
const CHEIE_GOFILE = "depou_gofile_token";
const CHEIE_GOFILE_VIZITATOR = "depou_gofile_vizitator";
const ADRESA_GOFILE = "https://upload.gofile.io/uploadfile";
const urcari = new Set();

async function copiazaText(text, mesaj) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const t = document.createElement("textarea");
    t.value = text; t.style.position = "fixed"; t.style.opacity = "0";
    document.body.appendChild(t); t.select();
    try { document.execCommand("copy"); } catch {}
    t.remove();
  }
  toast(mesaj || "Copiat");
}

function trimiteLaGofile(fisier, nume, laProgres) {
  const token = localStorage.getItem(CHEIE_GOFILE) || localStorage.getItem(CHEIE_GOFILE_VIZITATOR) || "";
  const date = new FormData();
  date.append("file", fisier, nume);
  return new Promise((ok, nu) => {
    const x = new XMLHttpRequest();
    x.open("POST", ADRESA_GOFILE);
    if (token) x.setRequestHeader("Authorization", "Bearer " + token);
    x.upload.onprogress = (e) => { if (e.lengthComputable) laProgres(e.loaded, e.total); };
    x.onerror = () => nu(new Error("nu merge internetul sau Gofile nu răspunde"));
    x.ontimeout = () => nu(new Error("a durat prea mult"));
    x.onload = () => {
      let r = null;
      try { r = JSON.parse(x.responseText); } catch {}
      if (x.status === 401 || x.status === 403) return nu(new Error("tokenul Gofile din Setări nu e bun"));
      if (x.status !== 200 || r?.status !== "ok" || !r.data?.downloadPage) {
        return nu(new Error(`Gofile a răspuns ${r?.status || "cu eroarea " + x.status}`));
      }
      ok(r.data);
    };
    x.send(date);
  });
}

async function urcaGofile(id) {
  const f = biblioteca.find((x) => x.id === id);
  if (!f || urcari.has(id)) return;
  if (f.gofile && !confirm(`„${f.nume}” e deja pe Gofile. O urci din nou (link nou)?`)) return;
  urcari.add(id);
  const rand = document.createElement("div");
  rand.className = "rand-coada";
  rand.innerHTML = `<div class="sus"><span class="nume">☁ ${esc(f.nume)}</span><span class="stare gri">se pregătește urcarea pe Gofile · ${marimeText(f.marime)}</span></div><div class="progres"><div></div></div>`;
  $("#coada").prepend(rand);
  rand.scrollIntoView({ behavior: "smooth", block: "nearest" });
  const stare = rand.querySelector(".stare");
  const bara = rand.querySelector(".progres > div");
  let wakeLock = null;
  try { wakeLock = await navigator.wakeLock?.request("screen"); } catch {}
  try {
    const start = Date.now();
    let terminat = false;
    const d = await trimiteLaGofile(await fisierDin(f), f.nume, (trimis, total) => {
      if (terminat) return;
      const pct = (trimis / total) * 100;
      const viteza = trimis / ((Date.now() - start) / 1000 || 1);
      bara.style.width = pct.toFixed(1) + "%";
      stare.textContent = trimis >= total
        ? "Gofile verifică fișierul…"
        : `Urcă pe Gofile: ${pct.toFixed(0)}% · ${marimeText(trimis)} din ${marimeText(total)} · mai durează ${timpText((total - trimis) / viteza) || "puțin"}`;
    });
    terminat = true;
    if (d.guestToken && !localStorage.getItem(CHEIE_GOFILE)) localStorage.setItem(CHEIE_GOFILE_VIZITATOR, d.guestToken);
    f.gofile = { link: d.downloadPage, id: d.id, dosar: d.parentFolder, urcat: Date.now() };
    await salveazaBiblioteca();
    rand.classList.add("gata");
    bara.style.width = "100%";
    stare.innerHTML = `Gata, e pe Gofile: <a href="${esc(d.downloadPage)}" target="_blank" rel="noopener">${esc(d.downloadPage)}</a>`;
    deseneaza();
    if ($("#dlg-vezi").open && $("#dlg-vezi").dataset.id === id) arataGofileInVezi(f);
    copiazaText(d.downloadPage, "Gata pe Gofile. Linkul e copiat.");
  } catch (err) {
    rand.classList.add("esuat");
    stare.textContent = "Nu s-a urcat pe Gofile: " + err.message + ". Filmarea e în continuare pe tabletă; poți încerca din nou.";
  } finally {
    urcari.delete(id);
    wakeLock?.release().catch(() => {});
  }
}

function arataGofileInVezi(f) {
  const z = $("#vezi-gofile");
  if (f.gofile) {
    z.innerHTML = `☁ Pe Gofile: <a href="${esc(f.gofile.link)}" target="_blank" rel="noopener">${esc(f.gofile.link)}</a> <button class="btn mic sec" id="vezi-copiaza-link">🔗 Copiază link</button>`;
    $("#vezi-copiaza-link").onclick = () => copiazaText(f.gofile.link, "Linkul Gofile e copiat");
  } else {
    z.innerHTML = `<button class="btn mic sec" id="vezi-urca-gofile">☁ Urcă și pe Gofile</button> <span class="gri">copie în cloud + link de trimis; rămâne și pe tabletă</span>`;
    $("#vezi-urca-gofile").onclick = () => { $("#dlg-vezi").close(); urcaGofile(f.id); }; // progresul se vede în listă
  }
}

// ---------- evenimente ----------
$("#lista").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  e.stopPropagation();
  const id = b.closest(".fis").dataset.id;
  const f = biblioteca.find((x) => x.id === id);
  const act = b.dataset.act;
  if (act === "vezi") vezi(id);
  if (act === "trimite") trimite(id);
  if (act === "pachet") deschidePachet(id);
  if (act === "gofile") urcaGofile(id);
  if (act === "copiaza-link") copiazaText(f.gofile.link, "Linkul Gofile e copiat");
  if (act === "stea") { f.stea = !f.stea; await salveazaBiblioteca(); deseneaza(); toast(f.stea ? "Marcat ★: nu se va șterge automat" : "Scos ★"); }
  if (act === "sterge") {
    if (!confirm(`Ștergi definitiv „${f.nume}” (${marimeText(f.marime)}) din depozit?`)) return;
    await sterge(id); await salveazaBiblioteca(); deseneaza(); toast("Șters");
  }
});
$("#cauta").addEventListener("input", deseneaza);
$("#filtru-dosar").addEventListener("change", deseneaza);
$("#ordine").addEventListener("change", deseneaza);
const zona = $("#zona");
["dragenter", "dragover"].forEach((t) => zona.addEventListener(t, (e) => { e.preventDefault(); zona.classList.add("peste"); }));
["dragleave", "drop"].forEach((t) => zona.addEventListener(t, () => zona.classList.remove("peste")));
zona.addEventListener("drop", (e) => { e.preventDefault(); adaugaFisiere(e.dataTransfer.files); });
$("#alege").addEventListener("change", (e) => { const l = [...e.target.files]; e.target.value = ""; adaugaFisiere(l); });

async function arataSetariInfo() {
  let t = "";
  try {
    const e = await navigator.storage.estimate();
    t += `Browserul îți dă pe tabletă până la ~${marimeText(e.quota)} pentru aplicație. `;
  } catch {}
  try {
    const p = await navigator.storage.persisted();
    t += p ? "Filmările sunt protejate: tableta nu le șterge singură când rămâne fără loc."
           : "Protecția împotriva ștergerii automate se cere la prima copiere (pune aplicația pe ecranul principal ca s-o primești).";
  } catch {}
  $("#setari-info").textContent = t;
}
$("#deschide-setari").onclick = () => {
  $("#setare-limita").value = limitaGB;
  $("#setare-gofile").value = localStorage.getItem(CHEIE_GOFILE) || "";
  arataSetariInfo();
  $("#dlg-setari").showModal();
};
$("#setari-inchide").onclick = () => {
  const v = Math.round(Number($("#setare-limita").value));
  if (v >= 1) { limitaGB = v; localStorage.setItem("depou_limita_gb", String(v)); }
  const tok = $("#setare-gofile").value.trim();
  if (tok) localStorage.setItem(CHEIE_GOFILE, tok); else localStorage.removeItem(CHEIE_GOFILE);
  $("#dlg-setari").close();
  actualizeazaContor();
};

// ---------- pornire ----------
(async () => {
  if (!navigator.storage?.getDirectory || !window.FileSystemFileHandle?.prototype.createWritable) {
    $("#nesuportat").hidden = false;
    $("#zona").hidden = true;
    return;
  }
  radacina = await navigator.storage.getDirectory();
  dirFisiere = await radacina.getDirectoryHandle("fisiere", { create: true });
  dirMini = await radacina.getDirectoryHandle("miniaturi", { create: true });
  await citesteBiblioteca();
  deseneaza();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
