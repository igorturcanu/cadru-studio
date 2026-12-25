// Depou Video (varianta pentru tabletă), cu butoane și pași ca la Gofile:
// Acasă (zonă mare de urcare) și Fișierele mele (dosare, selectare, descărcare, partajare cu link și QR).
// Filmările se păstrează în memoria privată a browserului (Origin Private File System), pe dispozitiv.
// Lista lor stă în "biblioteca.json", dosarele în "dosare.json".
// Pe internet pleacă o filmare doar când ceri un link: atunci urcă o copie pe Gofile.

const $ = (s) => document.querySelector(s);
const GB = 1024 ** 3;
let limitaGB = Number(localStorage.getItem("depou_limita_gb")) || 25;
let biblioteca = []; // { id, nume, tip, marime, filmat, adaugat, dosar, nota, etichete, durata, stea, descarcari, gofile? }
let dosareInfo = {}; // nume -> { creat, nota, gofile? { link, id } }
let radacina, dirFisiere, dirMini;
const urlMini = new Map();
let dosarCurent = null; // null = rădăcina „Fișierele mele”
const selectate = new Set(); // "f:<id>" sau "d:<nume dosar>"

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
const fisiereDin = (d) => biblioteca.filter((f) => (f.dosar || "") === d);
const toateDosarele = () => [...new Set([...Object.keys(dosareInfo), ...biblioteca.map((f) => f.dosar).filter(Boolean)])].sort((a, b) => a.localeCompare(b, "ro"));
const scurt = (link) => String(link || "").replace(/^https:\/\//, "");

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

// ---------- stocare ----------
let lantSalvare = Promise.resolve();
async function scrieJson(nume, date) {
  const fh = await radacina.getFileHandle(nume, { create: true });
  const w = await fh.createWritable();
  await w.write(JSON.stringify(date));
  await w.close();
}
function salveaza() {
  lantSalvare = lantSalvare
    .then(() => scrieJson("biblioteca.json", biblioteca))
    .then(() => scrieJson("dosare.json", dosareInfo))
    .catch((e) => toast("Nu am putut salva lista: " + e.message));
  return lantSalvare;
}
async function citesteJson(nume, implicit) {
  try { return JSON.parse(await (await (await radacina.getFileHandle(nume)).getFile()).text()); }
  catch { return implicit; }
}
async function citesteBiblioteca() {
  biblioteca = await citesteJson("biblioteca.json", []);
  for (const f of biblioteca) if (f.gofile && !f.gofile.dosarId && f.gofile.dosar) f.gofile.dosarId = f.gofile.dosar; // din versiunea veche
  dosareInfo = await citesteJson("dosare.json", {});
  // Curățenie: scoate din listă ce nu mai are fișier (ex. copiere întreruptă).
  const existente = new Set();
  for await (const nume of dirFisiere.keys()) existente.add(nume);
  const inainte = biblioteca.length;
  biblioteca = biblioteca.filter((f) => existente.has(f.id));
  for (const nume of existente) if (!biblioteca.some((f) => f.id === nume)) await dirFisiere.removeEntry(nume).catch(() => {});
  for (const d of biblioteca.map((f) => f.dosar).filter(Boolean)) if (!dosareInfo[d]) dosareInfo[d] = { creat: Date.now(), nota: "" };
  if (biblioteca.length !== inainte) await salveaza();
}
async function fisierDin(f) {
  return (await dirFisiere.getFileHandle(f.id)).getFile();
}

// ---------- contor de spațiu și cont ----------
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
function actualizeazaCont() {
  const cont = localStorage.getItem(CHEIE_GOFILE) ? "contul tău" : localStorage.getItem(CHEIE_GOFILE_VIZITATOR) ? "vizitator" : "neconectat";
  $("#cont-gofile").textContent = furnizor() === "server" ? "Linkuri: serverul tău" : "Gofile: " + cont;
  const peGofile = biblioteca.filter((f) => f.gofile).length;
  $("#card-gofile-text").textContent = peGofile ? `${peGofile} fișiere au link` : furnizor() === "server" ? "prin serverul tău, fără expirare" : "prin Gofile, fără cont";
  document.querySelectorAll(".nume-nor").forEach((x) => (x.textContent = numeNor()));
}

// ---------- navigare ----------
function mergiLa() {
  const h = decodeURIComponent(location.hash.replace(/^#\/?/, ""));
  const fisiere = h === "fisiere" || h.startsWith("fisiere/");
  dosarCurent = h.startsWith("fisiere/") ? h.slice(8) : null;
  $("#pag-acasa").hidden = fisiere;
  $("#pag-fisiere").hidden = !fisiere;
  document.querySelectorAll(".navigare a[data-pag]").forEach((a) => a.classList.toggle("activ", a.dataset.pag === (fisiere ? "fisiere" : "acasa")));
  $("#titlu-pagina").textContent = fisiere ? (dosarCurent || "Fișierele mele") : "Acasă";
  selectate.clear();
  inchideMeniuLateral();
  deseneaza();
}
const linkDosar = (d) => "#/fisiere/" + encodeURIComponent(d);
window.addEventListener("hashchange", mergiLa);
$("#buton-meniu").onclick = () => document.body.classList.toggle("meniu-deschis");
$("#umbra-meniu").onclick = () => inchideMeniuLateral();
function inchideMeniuLateral() { document.body.classList.remove("meniu-deschis"); }

// ---------- listă ----------
function treceFiltrul(f) {
  const fl = $("#filtru").value;
  if (fl === "video" && !eVideo(f)) return false;
  if (fl === "imagine" && !eImagine(f)) return false;
  if (fl === "gofile" && !f.gofile) return false;
  if (fl === "local" && f.gofile) return false;
  if (fl === "stea" && !f.stea) return false;
  return true;
}
function ordoneaza(lista) {
  const ord = $("#ordine").value;
  return lista.sort((a, b) =>
    ord === "mare" ? b.marime - a.marime :
    ord === "vechi" ? a.filmat - b.filmat :
    ord === "nume" ? a.nume.localeCompare(b.nume, "ro") : b.filmat - a.filmat);
}

function deseneaza() {
  const dosare = toateDosarele();
  $("#dosare").innerHTML = dosare.map((x) => `<option value="${esc(x)}">`).join("");
  actualizeazaContor();
  actualizeazaCont();
  if ($("#pag-fisiere").hidden) return;

  if (dosarCurent && !dosare.includes(dosarCurent)) { location.hash = "#/fisiere"; return; }
  const q = $("#cauta").value.trim().toLowerCase();
  const filtru = $("#filtru").value;
  let randuriDosare = [], fis;
  if (q) {
    fis = biblioteca.filter((f) => (!dosarCurent || f.dosar === dosarCurent) &&
      `${f.nume} ${f.dosar} ${f.nota} ${f.etichete || ""}`.toLowerCase().includes(q));
  } else if (dosarCurent) {
    fis = fisiereDin(dosarCurent);
  } else {
    randuriDosare = filtru ? [] : dosare;
    fis = fisiereDin("");
  }
  fis = ordoneaza(fis.filter(treceFiltrul));

  // antetul dosarului
  const inDosar = !!dosarCurent;
  $("#inapoi").hidden = !inDosar;
  $("#dosar-partajeaza").hidden = !inDosar;
  $("#dosar-meniu").hidden = !inDosar;
  $("#dosar-nume").textContent = dosarCurent || "Fișierele mele";
  if (inDosar) {
    const din = fisiereDin(dosarCurent), info = dosareInfo[dosarCurent] || {};
    $("#dosar-meta").textContent = `${info.creat ? "📅 " + dataText(info.creat) + " · " : ""}${din.length} ${din.length === 1 ? "fișier" : "fișiere"} · ${marimeText(din.reduce((a, f) => a + f.marime, 0))}${info.nota ? " · " + info.nota : ""}`;
    $("#dosar-insigne").innerHTML = info.gofile
      ? `<span class="insigna verde">☁ ${numeNor(info.gofile.furnizor)}</span>` + insigneAcces(info.gofile.acces)
      : `<span class="insigna">📱 doar pe tabletă</span>`;
  } else {
    $("#dosar-meta").textContent = `${dosare.length} ${dosare.length === 1 ? "dosar" : "dosare"} · ${biblioteca.length} ${biblioteca.length === 1 ? "fișier" : "fișiere"} · ${marimeText(totalFolosit())}`;
    $("#dosar-insigne").innerHTML = "";
  }

  const html = [];
  for (const d of randuriDosare) {
    const din = fisiereDin(d), info = dosareInfo[d] || {};
    html.push(`
      <div class="rand dosar${selectate.has("d:" + d) ? " ales" : ""}" data-cheie="d:${esc(d)}">
        <input type="checkbox" class="bifa-rand" ${selectate.has("d:" + d) ? "checked" : ""} aria-label="Selectează">
        <span class="mini" data-act="deschide"><span class="fara-mini">📁</span></span>
        <div class="rand-text" data-act="deschide">
          <span class="rand-nume">${esc(d)}</span>
          <small class="gri">📅 ${info.creat ? dataText(info.creat) : "—"} · ${din.length} ${din.length === 1 ? "fișier" : "fișiere"} · ${marimeText(din.reduce((a, f) => a + f.marime, 0))}</small>
          ${info.gofile ? `<span class="insigne"><span class="insigna verde">☁ ${numeNor(info.gofile.furnizor)}</span>${insigneAcces(info.gofile.acces)}</span>` : ""}
        </div>
        <button class="btn sec mic" data-act="deschide">Deschide</button>
        <button class="btn-icon" data-act="meniu" title="Mai mult">⋮</button>
      </div>`);
  }
  for (const f of fis) {
    const cheie = "f:" + f.id;
    html.push(`
      <div class="rand${selectate.has(cheie) ? " ales" : ""}" data-cheie="${cheie}">
        <input type="checkbox" class="bifa-rand" ${selectate.has(cheie) ? "checked" : ""} aria-label="Selectează">
        <span class="mini" data-act="vezi">
          <img alt="" data-mini="${f.id}" hidden><span class="fara-mini">${eVideo(f) ? "🎬" : eImagine(f) ? "🖼" : "📄"}</span>
          ${f.durata ? `<span class="durata">${timpText(f.durata)}</span>` : ""}
        </span>
        <div class="rand-text" data-act="vezi">
          <span class="rand-nume">${f.stea ? "★ " : ""}${esc(f.nume)}</span>
          <small class="gri">📅 ${dataText(f.filmat)} · ${marimeText(f.marime)} · ⬇ ${f.descarcari || 0}${q && f.dosar ? " · 📁 " + esc(f.dosar) : ""}</small>
          ${f.nota ? `<small class="gri">${esc(f.nota)}</small>` : ""}
          ${f.gofile ? `<small class="link-gofile">☁ ${esc(scurt(f.gofile.link))} ${insigneAcces(tintaAcces(f)?.obiect.acces)}</small>` : ""}
        </div>
        <button class="btn sec mic" data-act="descarca">⬇ Descarcă</button>
        <button class="btn-icon" data-act="meniu" title="Mai mult">⋮</button>
      </div>`);
  }
  $("#lista").innerHTML = html.join("");
  const gol = $("#gol");
  gol.hidden = html.length > 0;
  gol.textContent = q || filtru ? "Nimic nu se potrivește cu căutarea sau filtrul." :
    inDosar ? "Dosarul e gol. Apasă „⇪ Urcă” sau trage fișierele aici." : "Încă nu ai nimic aici. Apasă „⇪ Urcă” sau mergi la Acasă.";
  document.querySelectorAll("#lista img[data-mini]").forEach(async (img) => {
    const u = await miniatura(img.dataset.mini);
    if (!u) return;
    img.src = u;
    img.hidden = false;
    img.nextElementSibling.hidden = true;
  });
  arataSelectia();
}

function arataSelectia() {
  for (const k of [...selectate]) {
    const [t, v] = [k.slice(0, 1), k.slice(2)];
    if (t === "f" ? !biblioteca.some((f) => f.id === v) : !toateDosarele().includes(v)) selectate.delete(k);
  }
  const n = selectate.size;
  $("#bara-selectie").hidden = !n;
  $("#nr-selectate").textContent = `${n} ${n === 1 ? "selectat" : "selectate"}`;
  const toate = document.querySelectorAll("#lista .rand").length;
  $("#selecteaza-tot").textContent = n && n === toate ? "☑" : "☐";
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

// ---------- rânduri de progres ----------
function randProgres(titlu, detalii) {
  const rand = document.createElement("div");
  rand.className = "rand-coada";
  rand.innerHTML = `<div class="sus"><span class="nume">${esc(titlu)}</span><span class="stare gri">${esc(detalii)}</span></div><div class="progres"><div></div></div>`;
  ($("#pag-fisiere").hidden ? $("#coada") : $("#coada-fisiere")).prepend(rand);
  const stare = rand.querySelector(".stare"), bara = rand.querySelector(".progres > div");
  return {
    rand,
    progres(pct, text) { bara.style.width = pct.toFixed(1) + "%"; stare.textContent = text; },
    gata(html) { rand.classList.add("gata"); bara.style.width = "100%"; stare.innerHTML = html; setTimeout(() => rand.remove(), 20000); },
    esuat(text) { rand.classList.add("esuat"); stare.textContent = text; },
  };
}

// ---------- ștergere locală ----------
async function stergeLocal(id) {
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

// ---------- copiere în depozit (urcare pe tabletă) ----------
let copieriActive = 0;
window.addEventListener("beforeunload", (e) => { if (copieriActive || urcari.size) { e.preventDefault(); e.returnValue = ""; } });

async function adaugaFisiere(lista, dosar, nota) {
  lista = [...lista];
  if (!lista.length) return;
  const nou = lista.reduce((a, f) => a + f.size, 0);
  const deEliberat = totalFolosit() + nou - limitaGB * GB;
  if (deEliberat > 0) {
    const { alese, eliberat } = celeMaiVechi(deEliberat);
    const r = await intreabaLimita(alese, eliberat, deEliberat, nou);
    if (r === "anuleaza") return;
    if (r === "sterge") {
      for (const f of alese) await stergeLocal(f.id);
      await salveaza();
      toast(`Am șters ${alese.length} filmări vechi (${marimeText(eliberat)})`);
      deseneaza();
    }
  }
  if (navigator.storage.persist) navigator.storage.persist().then(arataSetariInfo).catch(() => {});
  if (dosar && !dosareInfo[dosar]) dosareInfo[dosar] = { creat: Date.now(), nota: "" };
  const intrate = [];
  for (const fisier of lista) {
    const i = await copiaza(fisier, dosar, nota);
    if (i) intrate.push(i);
  }
  if (intrate.length && $("#si-gofile").checked) await urcaPeGofile(intrate);
}

async function copiaza(fisier, dosar, nota) {
  const p = randProgres(fisier.name, `se pregătește · ${marimeText(fisier.size)}`);
  const intrare = {
    id: idNou(), nume: fisier.name, tip: fisier.type || "", marime: fisier.size,
    filmat: fisier.lastModified || Date.now(), adaugat: Date.now(), dosar: dosar || "", nota: nota || "",
    etichete: "", durata: 0, stea: false, descarcari: 0,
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
        p.progres(pct, `${pct.toFixed(0)}% · ${marimeText(scris)} din ${marimeText(fisier.size)} · mai durează ${timpText((fisier.size - scris) / viteza) || "puțin"}`);
      }
      await w.close();
    } catch (err) {
      await w.abort().catch(() => {});
      await dirFisiere.removeEntry(intrare.id).catch(() => {});
      throw err;
    }
    p.progres(100, "Fac imaginea mică…");
    await facMiniatura(intrare, await fisierDin(intrare));
    biblioteca.push(intrare);
    await salveaza();
    p.gata(`Gata, e în depozit${intrare.dosar ? " · 📁 " + esc(intrare.dosar) : ""}`);
    deseneaza();
    return intrare;
  } catch (err) {
    p.esuat("Nu s-a copiat: " + (err.name === "QuotaExceededError" ? "nu mai e loc pe tabletă" : err.message));
    return null;
  } finally {
    copieriActive--;
    wakeLock?.release().catch(() => {});
  }
}

// ---------- Gofile: copie în cloud + link de partajat ----------
// Documentație: https://gofile.io/api (POST https://upload.gofile.io/uploadfile, câmpurile "file" și "folderId").
// Tokenul contului Gofile (opțional) îl pune Igor în Setări și stă doar în acest browser (localStorage).
// Fără token, Gofile face un cont de vizitator; tokenul lui îl păstrăm ca dosarele să poată primi fișiere noi.
const CHEIE_GOFILE = "depou_gofile_token";
const CHEIE_GOFILE_VIZITATOR = "depou_gofile_vizitator";
const ADRESA_GOFILE = "https://upload.gofile.io/uploadfile";
const API_GOFILE = "https://api.gofile.io";
const urcari = new Set();
const tokenGofile = () => localStorage.getItem(CHEIE_GOFILE) || localStorage.getItem(CHEIE_GOFILE_VIZITATOR) || "";

function trimiteLaGofile(fisier, nume, folderId, laProgres) {
  const token = tokenGofile();
  const date = new FormData();
  if (folderId && token) date.append("folderId", folderId);
  date.append("file", fisier, nume);
  return new Promise((ok, nu) => {
    const x = new XMLHttpRequest();
    x.open("POST", ADRESA_GOFILE);
    if (token) x.setRequestHeader("Authorization", "Bearer " + token);
    x.upload.onprogress = (e) => { if (e.lengthComputable) laProgres(e.loaded, e.total); };
    x.onerror = () => nu(new Error("nu merge internetul sau Gofile nu răspunde"));
    x.onload = () => {
      let r = null;
      try { r = JSON.parse(x.responseText); } catch {}
      if (r?.status === "ok" && r.data?.downloadPage) return ok(r.data);
      const e = new Error(x.status === 401 || x.status === 403 ? "tokenul Gofile din Setări nu e bun" : `Gofile a răspuns ${r?.status || "cu eroarea " + x.status}`);
      e.status = x.status;
      nu(e);
    };
    x.send(date);
  });
}

// ---------- Serverul tău (Cloudflare Worker + R2, codul e în server/worker.js) ----------
// Adresa și parola serverului le pune Igor în Setări; stau doar în acest browser (localStorage).
const CHEIE_FURNIZOR = "depou_furnizor";
const CHEIE_SERVER_URL = "depou_server_url";
const CHEIE_SERVER_PAROLA = "depou_server_parola";
const MARIME_PARTE = 50 * 1024 * 1024; // Cloudflare primește cel mult 100 MB într-o cerere
const serverUrl = () => (localStorage.getItem(CHEIE_SERVER_URL) || "").trim().replace(/\/+$/, "");
const furnizor = () => (localStorage.getItem(CHEIE_FURNIZOR) === "server" && serverUrl() ? "server" : "gofile");
const numeNor = (fz = furnizor()) => (fz === "server" ? "serverul tău" : "Gofile");

async function cerereServer(metoda, cale, corp, adresa = serverUrl(), parola = localStorage.getItem(CHEIE_SERVER_PAROLA) || "") {
  let r;
  try {
    r = await fetch(adresa + cale, {
      method: metoda,
      headers: { "x-parola": parola, "content-type": "application/json" },
      body: corp ? JSON.stringify(corp) : undefined,
    });
  } catch { throw new Error("serverul nu răspunde (verifică adresa și internetul)"); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.eroare || "serverul a răspuns cu eroarea " + r.status);
  return j;
}
function trimiteParte(url, bucata, laProgres) {
  return new Promise((ok, nu) => {
    const x = new XMLHttpRequest();
    x.open("PUT", url);
    x.setRequestHeader("x-parola", localStorage.getItem(CHEIE_SERVER_PAROLA) || "");
    x.upload.onprogress = (e) => laProgres(e.loaded);
    x.onerror = () => nu(new Error("s-a întrerupt internetul"));
    x.onload = () => {
      let j = {};
      try { j = JSON.parse(x.responseText); } catch {}
      if (x.status === 200 && j.etag) ok(j); else nu(new Error(j.eroare || "serverul a răspuns cu eroarea " + x.status));
    };
    x.send(bucata);
  });
}
// Urcă un fișier pe bucăți de 50 MB; o bucată căzută se mai încearcă de două ori.
async function trimiteLaServer(fisier, f, dosarId, laProgres) {
  const st = await cerereServer("POST", "/api/urca/start", { tip: f.tip || fisier.type });
  const parti = [];
  try {
    for (let nr = 1, pozitie = 0; pozitie < fisier.size || nr === 1; nr++, pozitie += MARIME_PARTE) {
      const bucata = fisier.slice(pozitie, pozitie + MARIME_PARTE);
      const url = `${serverUrl()}/api/urca/parte?id=${st.id}&uploadId=${encodeURIComponent(st.uploadId)}&nr=${nr}`;
      for (let incercare = 1; ; incercare++) {
        try { parti.push(await trimiteParte(url, bucata, (b) => laProgres(pozitie + b, fisier.size))); break; }
        catch (e) { if (incercare >= 3) throw e; await new Promise((r) => setTimeout(r, 3000 * incercare)); }
      }
      if (pozitie + MARIME_PARTE >= fisier.size) break;
    }
    laProgres(fisier.size, fisier.size);
    return await cerereServer("POST", "/api/urca/gata", { id: st.id, uploadId: st.uploadId, parti, nume: f.nume, tipMedia: f.tip || fisier.type, dosar: dosarId || "" });
  } catch (e) {
    cerereServer("POST", "/api/urca/anuleaza", { id: st.id, uploadId: st.uploadId }).catch(() => {});
    throw e;
  }
}

// Urcă pe Gofile fișierele date. Cele din același dosar ajung în același dosar Gofile (un singur link).
async function urcaPeGofile(lista, laProgres) {
  lista = lista.filter((f) => !urcari.has(f.id));
  let reusite = 0;
  for (const f of lista) {
    urcari.add(f.id);
    const p = randProgres("☁ " + f.nume, `așteaptă urcarea pe ${numeNor()} · ${marimeText(f.marime)}`);
    let wakeLock = null;
    try { wakeLock = await navigator.wakeLock?.request("screen"); } catch {}
    try {
      const fz = furnizor();
      const info = f.dosar ? (dosareInfo[f.dosar] ||= { creat: Date.now(), nota: "" }) : null;
      // Un dosar făcut pe celălalt loc (Gofile/server) primește un link nou pe locul ales acum.
      if (info?.gofile && (info.gofile.furnizor || "gofile") !== fz) delete info.gofile;
      const start = Date.now();
      let terminat = false;
      const cuProgres = (trimis, total) => {
        if (terminat) return;
        const pct = (trimis / total) * 100;
        const viteza = trimis / ((Date.now() - start) / 1000 || 1);
        const text = trimis >= total ? "Se verifică fișierul…"
          : `Urcă pe ${numeNor(fz)}: ${pct.toFixed(0)}% · ${marimeText(trimis)} din ${marimeText(total)} · mai durează ${timpText((total - trimis) / viteza) || "puțin"}`;
        p.progres(pct, text);
        laProgres?.(f, pct, text);
      };
      const fisier = await fisierDin(f);
      if (fz === "server") {
        if (info && !info.gofile) {
          const dn = await cerereServer("POST", "/api/dosar", { nume: f.dosar });
          info.gofile = { link: dn.link, id: dn.id, furnizor: "server" };
        }
        const r = await trimiteLaServer(fisier, f, info?.gofile?.id, cuProgres);
        terminat = true;
        f.gofile = { link: r.link, id: r.id, dosarId: r.dosar || r.id, urcat: Date.now(), furnizor: "server" };
        await salveaza();
        p.gata(`Gata, are link: <a href="${esc(r.link)}" target="_blank" rel="noopener">${esc(scurt(r.link))}</a>`);
        reusite++;
        deseneaza();
        continue;
      }
      let d;
      try {
        d = await trimiteLaGofile(fisier, f.nume, info?.gofile?.id, cuProgres);
      } catch (err) {
        // Dosarul de pe Gofile poate fi șters sau al altui cont: îl facem din nou.
        if (!info?.gofile || !err.status || err.status >= 500) throw err;
        delete info.gofile;
        d = await trimiteLaGofile(fisier, f.nume, null, cuProgres);
      }
      terminat = true;
      if (d.guestToken && !localStorage.getItem(CHEIE_GOFILE)) localStorage.setItem(CHEIE_GOFILE_VIZITATOR, d.guestToken);
      const linkFisier = d.code ? `https://gofile.io/d/${d.code}` : d.downloadPage;
      f.gofile = { link: linkFisier, id: d.id, dosarId: d.parentFolder, urcat: Date.now() };
      if (info && !info.gofile) info.gofile = { link: d.downloadPage, id: d.parentFolder };
      await salveaza();
      p.gata(`Gata, are link: <a href="${esc(linkFisier)}" target="_blank" rel="noopener">${esc(scurt(linkFisier))}</a>`);
      reusite++;
      deseneaza();
    } catch (err) {
      p.esuat(`Nu s-a urcat pe ${numeNor()}: ` + err.message + ". Fișierul e în continuare pe tabletă; poți încerca din nou.");
      laProgres?.(f, 0, "Nu s-a urcat: " + err.message);
    } finally {
      urcari.delete(f.id);
      wakeLock?.release().catch(() => {});
    }
  }
  if (reusite && lista.length === 1 && !$("#dlg-partajeaza").open) copiazaText(lista[0].gofile.link, "Gata. Linkul e copiat.");
  return reusite;
}

// Cerere la API-ul Gofile. Încearcă tokenul din Setări, apoi pe cel de vizitator
// (ce s-a urcat fără cont rămâne al contului de vizitator).
async function cerereGofile(metoda, cale, corp) {
  const tokenuri = [...new Set([localStorage.getItem(CHEIE_GOFILE), localStorage.getItem(CHEIE_GOFILE_VIZITATOR)].filter(Boolean))];
  let ultim = "fără token";
  for (const token of tokenuri) {
    try {
      const r = await fetch(API_GOFILE + cale, {
        method: metoda,
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify(corp),
      });
      const j = await r.json();
      if (j.status === "ok") return j;
      ultim = j.status;
    } catch (e) { ultim = e.message; }
  }
  throw new Error(ultim);
}
// Șterge copiile online. `tinte` = [{ id, furnizor }]; fiecare merge la locul ei (Gofile sau serverul tău).
async function stergeOnline(tinte) {
  if (!tinte.length) return false;
  const pe = (fz) => tinte.filter((t) => (t.furnizor || "gofile") === fz).map((t) => t.id);
  try {
    if (pe("gofile").length) await cerereGofile("DELETE", "/contents", { contentsId: pe("gofile").join(",") });
    if (pe("server").length) await cerereServer("DELETE", "/api/sterge", { iduri: pe("server") });
    return true;
  } catch { return false; }
}
const schimbaPeGofile = (id, atribut, valoare) => cerereGofile("PUT", `/contents/${id}/update`, { attribute: atribut, attributeValue: valoare });

// ---------- Acces, parolă, expirare ----------
// Pe Gofile setările țin de dosar: un fișier partajat singur are dosarul lui; cele dintr-un dosar al Depoului îl împart.
function tintaAcces(f, d) {
  if (d) return dosareInfo[d]?.gofile ? { obiect: dosareInfo[d].gofile, id: dosareInfo[d].gofile.id, titlu: d, dosar: d } : null;
  if (!f?.gofile) return null;
  if (f.dosar && dosareInfo[f.dosar]?.gofile?.id === f.gofile.dosarId) return tintaAcces(null, f.dosar);
  return f.gofile.dosarId ? { obiect: f.gofile, id: f.gofile.dosarId, titlu: f.nume } : null;
}
const insigneAcces = (a) => !a ? "" :
  (a.public === false ? `<span class="insigna rosie">🚫 privat</span>` : "") +
  (a.parola ? `<span class="insigna">🔒 cu parolă</span>` : "") +
  (a.expira ? `<span class="insigna${a.expira < Date.now() ? " rosie" : ""}">⏳ ${a.expira < Date.now() ? "a expirat" : "expiră"} ${dataText(a.expira)}</span>` : "");

function deschideAcces(t) {
  if (!t) return toast("Întâi fă un link (Partajează), apoi poți pune parolă sau expirare.");
  const a = t.obiect.acces || {};
  $("#acces-titlu").textContent = "Acces și protecție — " + t.titlu;
  $("#acces-despre").textContent = t.dosar
    ? `Se aplică întregului dosar (${scurt(t.obiect.link)}) și tuturor linkurilor din el.`
    : `Se aplică linkului ${scurt(t.obiect.link)}.`;
  $("#acces-public").checked = a.public !== false;
  $("#acces-parola").value = "";
  $("#acces-parola").placeholder = a.parola ? "parolă nouă (lasă gol ca s-o păstrezi)" : "fără parolă (minim 4 caractere)";
  $("#acces-scoate-rand").hidden = !a.parola;
  $("#acces-scoate").checked = false;
  const loc = (ts) => { const d = new Date(ts); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
  $("#acces-expira").value = a.expira ? loc(a.expira) : "";
  $("#acces-eroare").textContent = "";
  $("#acces-salveaza").disabled = false;
  $("#acces-salveaza").onclick = async () => {
    const parola = $("#acces-parola").value;
    if (parola && parola.length < 4) return ($("#acces-eroare").textContent = "Parola trebuie să aibă cel puțin 4 caractere.");
    const expira = $("#acces-expira").value ? new Date($("#acces-expira").value).getTime() : 0;
    if (expira && expira < Date.now()) return ($("#acces-eroare").textContent = "Alege o dată din viitor.");
    const nou = { ...a, public: $("#acces-public").checked };
    $("#acces-salveaza").disabled = true;
    try {
      const sch = {};
      if (nou.public !== (a.public !== false)) sch.public = nou.public;
      if (parola) { sch.parola = parola; nou.parola = true; }
      else if ($("#acces-scoate").checked) { sch.parola = ""; nou.parola = false; }
      if ((expira || 0) !== (a.expira || 0)) { sch.expira = expira || 0; nou.expira = expira || 0; }
      if (t.obiect.furnizor === "server") {
        if (Object.keys(sch).length) await cerereServer("PUT", "/api/acces/" + t.id, sch);
      } else {
        if ("public" in sch) await schimbaPeGofile(t.id, "public", sch.public ? "true" : "false");
        if ("parola" in sch) await schimbaPeGofile(t.id, "password", sch.parola);
        if ("expira" in sch) await schimbaPeGofile(t.id, "expiry", sch.expira ? String(Math.floor(sch.expira / 1000)) : "");
      }
      t.obiect.acces = nou;
      await salveaza();
      $("#dlg-acces").close();
      deseneaza();
      if ($("#dlg-partajeaza").open) arataPartajare();
      toast(parola ? "Salvat. Spune-i parola celui care primește linkul." : "Salvat");
    } catch (e) {
      $("#acces-eroare").textContent = `${numeNor(t.obiect.furnizor)} nu a acceptat schimbarea (` + e.message + "). Încearcă din nou.";
      $("#acces-salveaza").disabled = false;
    }
  };
  $("#dlg-acces").showModal();
}

// ---------- Partajează (link + QR) ----------
let partajareCurenta = null; // { titlu, fisiere, dosar }
function deschidePartajare(tinta) {
  partajareCurenta = tinta;
  $("#dlg-partajeaza").showModal();
  arataPartajare();
}
function arataPartajare() {
  const t = partajareCurenta;
  const lipsa = t.fisiere.filter((f) => !f.gofile);
  const link = t.dosar ? dosareInfo[t.dosar]?.gofile?.link : t.fisiere.length === 1 ? t.fisiere[0].gofile?.link : null;
  $("#part-titlu").textContent = "Partajează — " + t.titlu;
  $("#part-cu-link").hidden = !link;
  $("#part-fara-link").hidden = !!link && !lipsa.length;
  if (link) {
    $("#part-link").value = link;
    $("#part-deschide").href = link;
    deseneazaQR(link);
    $("#part-sfat").textContent = t.dosar
      ? (lipsa.length ? `${lipsa.length} din ${t.fisiere.length} fișiere nu sunt încă în link. Le poți urca mai jos.` : "Linkul arată tot dosarul. Fișierele noi puse în dosar le urci tot de aici.")
      : "Linkul duce la pagina fișierului, cu buton de descărcare.";
    $("#part-sfat").hidden = false;
    const ta = tintaAcces(t.fisiere[0], t.dosar);
    $("#part-insigne").innerHTML = insigneAcces(ta?.obiect.acces);
    $("#part-acces").hidden = !ta;
    $("#part-acces").onclick = () => deschideAcces(tintaAcces(partajareCurenta.fisiere[0], partajareCurenta.dosar));
  }
  if (lipsa.length) {
    const marime = lipsa.reduce((a, f) => a + f.marime, 0);
    $("#part-fara-detalii").textContent = `${lipsa.length === 1 ? "1 fișier" : lipsa.length + " fișiere"} · ${marimeText(marime)} de urcat. Originalele rămân pe tabletă.`;
    $("#part-urca").textContent = link ? `☁ Urcă și restul (${lipsa.length})` : `☁ Urcă pe ${numeNor()} și fă link`;
    $("#part-urca").disabled = lipsa.every((f) => urcari.has(f.id));
    $("#part-fara-link").querySelector("p").hidden = !!link;
    $("#part-trimite-fisier").hidden = t.fisiere.length !== 1 || !!link;
  }
}
function deseneazaQR(text) {
  try {
    const q = qrcode(0, "M");
    q.addData(text);
    q.make();
    $("#part-qr").innerHTML = q.createSvgTag({ cellSize: 5, margin: 3, scalable: true });
  } catch { $("#part-qr").innerHTML = ""; }
}
$("#part-copiaza").onclick = () => copiazaText($("#part-link").value, "Linkul e copiat");
$("#part-trimite-link").onclick = async () => {
  const url = $("#part-link").value;
  if (navigator.share) {
    try { await navigator.share({ title: partajareCurenta.titlu, url }); } catch {}
  } else copiazaText(url, "Linkul e copiat");
};
$("#part-trimite-fisier").onclick = () => trimiteFisier(partajareCurenta.fisiere[0]);
$("#part-urca").onclick = async () => {
  const t = partajareCurenta;
  const lipsa = t.fisiere.filter((f) => !f.gofile);
  $("#part-urca").disabled = true;
  const total = lipsa.length;
  let nr = 0;
  await urcaPeGofile(lipsa, (f, pct, text) => {
    if (partajareCurenta !== t) return;
    if (pct === 0) nr++;
    $("#part-fara-detalii").textContent = (total > 1 ? `Fișierul ${Math.min(nr + 1, total)} din ${total} · ` : "") + text;
  });
  if (partajareCurenta === t && $("#dlg-partajeaza").open) arataPartajare();
};

// ---------- vizionare, trimitere, descărcare ----------
let urlVezi = null;
async function vezi(f) {
  urlVezi = URL.createObjectURL(await fisierDin(f));
  const m = $("#vezi-media");
  m.hidden = false;
  if (eVideo(f)) m.innerHTML = `<video controls playsinline autoplay src="${urlVezi}"></video>`;
  else if (eImagine(f)) m.innerHTML = `<img src="${urlVezi}" alt="">`;
  else m.hidden = true;
  $("#vezi-titlu").textContent = f.nume;
  $("#vezi-detalii").textContent = `${marimeText(f.marime)}${f.durata ? " · " + timpText(f.durata) : ""} · filmat ${dataText(f.filmat)}${f.dosar ? " · 📁 " + f.dosar : ""}${f.nota ? " · " + f.nota : ""}`;
  $("#vezi-partajeaza").onclick = () => { $("#dlg-vezi").close(); deschidePartajare({ titlu: f.nume, fisiere: [f] }); };
  $("#vezi-descarca").onclick = () => descarca([f]);
  $("#dlg-vezi").showModal();
}
$("#dlg-vezi").addEventListener("close", () => {
  $("#vezi-media").innerHTML = "";
  if (urlVezi) { URL.revokeObjectURL(urlVezi); urlVezi = null; }
});

async function trimiteFisier(f) {
  const fisier = new File([await fisierDin(f)], f.nume, { type: f.tip || "video/mp4" });
  if (navigator.canShare && navigator.canShare({ files: [fisier] })) {
    try { await navigator.share({ files: [fisier], title: f.nume, text: f.nota || f.nume }); }
    catch (e) { if (e.name !== "AbortError") toast("Nu s-a putut trimite: " + e.message); }
  } else {
    toast("Browserul nu poate trimite direct; îl salvez în Descărcări.");
    descarca([f]);
  }
}
async function descarca(lista) {
  for (const f of lista) {
    const u = URL.createObjectURL(await fisierDin(f));
    const a = document.createElement("a");
    a.href = u; a.download = f.nume;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 60000);
    f.descarcari = (f.descarcari || 0) + 1;
    if (lista.length > 1) await new Promise((r) => setTimeout(r, 600));
  }
  await salveaza();
  deseneaza();
  toast(lista.length === 1 ? "Se salvează în Descărcări" : `Se salvează ${lista.length} fișiere în Descărcări`);
}

// ---------- dialoguri mici ----------
function intreabaText(titlu, campuri) {
  $("#text-titlu").textContent = titlu;
  $("#text-campuri").innerHTML = campuri.map((c, i) =>
    `<label>${esc(c.eticheta)} <input data-i="${i}" value="${esc(c.valoare || "")}" placeholder="${esc(c.placeholder || "")}"${c.lista ? ' list="dosare"' : ""}></label>`).join("");
  const dlg = $("#dlg-text");
  return new Promise((ok) => {
    const gata = (v) => { dlg.close(); ok(v); };
    $("#text-renunta").onclick = () => gata(null);
    $("#text-ok").onclick = () => gata([...dlg.querySelectorAll("input")].map((x) => x.value.trim()));
    dlg.oncancel = (e) => { e.preventDefault(); gata(null); };
    dlg.querySelectorAll("input").forEach((x) => x.onkeydown = (e) => { if (e.key === "Enter") $("#text-ok").click(); });
    dlg.showModal();
    dlg.querySelector("input")?.select();
  });
}

function intreabaMuta(implicit) {
  const dosare = toateDosarele();
  $("#muta-lista").innerHTML = [["", "Fișierele mele (fără dosar)"], ...dosare.map((d) => [d, "📁 " + d])]
    .map(([v, t]) => `<label class="bifa"><input type="radio" name="muta" value="${esc(v)}" ${v === implicit ? "checked" : ""}> ${esc(t)}</label>`).join("");
  $("#muta-nou").value = "";
  const dlg = $("#dlg-muta");
  return new Promise((ok) => {
    const gata = (v) => { dlg.close(); ok(v); };
    $("#muta-renunta").onclick = () => gata(null);
    $("#muta-ok").onclick = () => gata($("#muta-nou").value.trim() || dlg.querySelector("input[name=muta]:checked")?.value || "");
    dlg.oncancel = (e) => { e.preventDefault(); gata(null); };
    dlg.showModal();
  });
}

async function mutaFisiere(lista) {
  if (!lista.length) return;
  const tinta = await intreabaMuta(lista[0].dosar || "");
  if (tinta === null) return;
  if (tinta && !dosareInfo[tinta]) dosareInfo[tinta] = { creat: Date.now(), nota: "" };
  for (const f of lista) f.dosar = tinta;
  await salveaza();
  selectate.clear();
  deseneaza();
  toast(`Mutat ${lista.length === 1 ? "1 fișier" : lista.length + " fișiere"} în ${tinta ? "„" + tinta + "”" : "Fișierele mele"}. Linkurile rămân cum erau.`);
}

function intreabaSterge(fisiere, dosare) {
  const nrF = fisiere.length, marime = fisiere.reduce((a, f) => a + f.marime, 0);
  $("#sterge-text").textContent =
    (dosare.length ? `${dosare.length === 1 ? "Dosarul „" + dosare[0] + "”" : dosare.length + " dosare"} cu tot ce e în ${dosare.length === 1 ? "el" : "ele"}. ` : "") +
    (nrF === 1 && !dosare.length ? `„${fisiere[0].nume}” (${marimeText(marime)}) se șterge definitiv de pe tabletă.` :
      `${nrF} ${nrF === 1 ? "fișier" : "fișiere"} (${marimeText(marime)}) se șterg definitiv de pe tabletă.`) +
    (fisiere.some((f) => f.stea) ? " Atenție: printre ele sunt fișiere marcate cu ★." : "");
  const peGofile = fisiere.some((f) => f.gofile) || dosare.some((d) => dosareInfo[d]?.gofile);
  $("#sterge-gofile-rand").hidden = !peGofile;
  $("#sterge-gofile").checked = false;
  const dlg = $("#dlg-sterge");
  return new Promise((ok) => {
    const gata = (v) => { dlg.close(); ok(v); };
    $("#sterge-renunta").onclick = () => gata(null);
    $("#sterge-ok").onclick = () => gata({ siGofile: peGofile && $("#sterge-gofile").checked });
    dlg.oncancel = (e) => { e.preventDefault(); gata(null); };
    dlg.showModal();
  });
}

async function sterge(fisiere, dosare = []) {
  for (const d of dosare) for (const f of fisiereDin(d)) if (!fisiere.includes(f)) fisiere.push(f);
  const r = await intreabaSterge(fisiere, dosare);
  if (!r) return;
  if (r.siGofile) {
    const dosareOnline = dosare.map((d) => dosareInfo[d]?.gofile).filter(Boolean);
    const ids = dosareOnline.map((g) => g.id);
    const tinte = [...dosareOnline, ...fisiere.filter((f) => f.gofile && !ids.includes(f.gofile.dosarId)).map((f) => f.gofile)];
    toast((await stergeOnline(tinte)) ? "Șters și copia online" : "Copia online nu s-a putut șterge (poate era deja ștearsă)");
  }
  for (const f of fisiere) await stergeLocal(f.id);
  for (const d of dosare) delete dosareInfo[d];
  await salveaza();
  selectate.clear();
  if (dosarCurent && dosare.includes(dosarCurent)) location.hash = "#/fisiere";
  deseneaza();
  if (!r.siGofile) toast("Șters");
}

function arataProprietati(randuri) {
  $("#prop-lista").innerHTML = randuri.filter(([, v]) => v !== "" && v != null)
    .map(([k, v, link]) => `<dt>${esc(k)}</dt><dd>${link ? `<a href="${esc(v)}" target="_blank" rel="noopener">${esc(v)}</a>` : esc(v)}</dd>`).join("");
  $("#dlg-proprietati").showModal();
}
const proprietatiFisier = (f) => arataProprietati([
  ["Nume", f.nume], ["Tip", f.tip || "necunoscut"], ["Mărime", marimeText(f.marime)], ["Durată", timpText(f.durata)],
  ["Filmat", dataText(f.filmat)], ["Adăugat", dataText(f.adaugat)], ["Dosar", f.dosar || "Fișierele mele"],
  ["Descriere", f.nota], ["Etichete", f.etichete], ["Descărcări", String(f.descarcari || 0)], ["Protejat ★", f.stea ? "da" : "nu"],
  ["Link", f.gofile?.link, true], ["Urcat pe", f.gofile ? `${numeNor(f.gofile.furnizor)}, ${dataText(f.gofile.urcat)}` : ""],
]);
const proprietatiDosar = (d) => {
  const din = fisiereDin(d), info = dosareInfo[d] || {};
  arataProprietati([
    ["Nume", d], ["Creat", info.creat ? dataText(info.creat) : ""], ["Fișiere", String(din.length)],
    ["Mărime", marimeText(din.reduce((a, f) => a + f.marime, 0))], ["Descriere", info.nota],
    ["Cu link", `${din.filter((f) => f.gofile).length} din ${din.length}`], ["Link", info.gofile?.link, true],
  ]);
};

async function redenumesteDosar(d) {
  const r = await intreabaText("Redenumește dosarul", [{ eticheta: "Nume nou", valoare: d }]);
  const nou = r?.[0];
  if (!nou || nou === d) return;
  if (toateDosarele().includes(nou)) return toast("Există deja un dosar cu numele acesta");
  dosareInfo[nou] = dosareInfo[d] || { creat: Date.now(), nota: "" };
  delete dosareInfo[d];
  for (const f of fisiereDin(d)) f.dosar = nou;
  await salveaza();
  if (dosarCurent === d) location.hash = linkDosar(nou); else deseneaza();
}
async function descriereDosar(d) {
  const info = dosareInfo[d] ||= { creat: Date.now(), nota: "" };
  const r = await intreabaText("Descrierea dosarului", [{ eticheta: "Descriere", valoare: info.nota, placeholder: "ce e în dosar" }]);
  if (!r) return;
  info.nota = r[0];
  await salveaza();
  deseneaza();
}
async function dosarNou() {
  const r = await intreabaText("Dosar nou", [{ eticheta: "Numele dosarului", placeholder: "ex. Linia 2, Decembrie" }]);
  const nume = r?.[0];
  if (!nume) return;
  if (!toateDosarele().includes(nume)) dosareInfo[nume] = { creat: Date.now(), nota: "" };
  await salveaza();
  location.hash = linkDosar(nume);
}

// ---------- meniul ⋮ ----------
function arataMeniu(buton, elemente) {
  const m = $("#meniu");
  m.innerHTML = elemente.map((e, i) => e === "-" ? `<hr>` :
    `<button data-i="${i}" class="${e.pericol ? "pericol" : ""}"><span class="ic">${e.ic}</span>${esc(e.t)}</button>`).join("");
  m.hidden = false;
  const r = buton.getBoundingClientRect();
  const h = m.offsetHeight, w = m.offsetWidth;
  m.style.top = Math.max(8, r.bottom + h + 8 > innerHeight ? r.top - h - 4 : r.bottom + 4) + "px";
  m.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + "px";
  m.onclick = (e) => {
    const b = e.target.closest("button[data-i]");
    if (!b) return;
    m.hidden = true;
    elemente[b.dataset.i].fn();
  };
}
document.addEventListener("click", (e) => {
  if (!e.target.closest("#meniu") && !e.target.closest("[data-act=meniu], #dosar-meniu")) $("#meniu").hidden = true;
});
window.addEventListener("scroll", () => { $("#meniu").hidden = true; }, { passive: true });

// ---------- pachet YouTube (titlu, descriere, etichete, link; se copiază pe bucăți) ----------
function lipsestePachet(p) {
  const l = [];
  if (!p || !p.titlu) l.push("titlu");
  if (!p || !p.descriere) l.push("descriere");
  if (!p || !p.etichete) l.push("etichete");
  return l;
}
function actualizeazaLipsa() {
  const l = lipsestePachet({ titlu: $("#pachet-titlu").value.trim(), descriere: $("#pachet-descriere").value.trim(), etichete: $("#pachet-etichete").value.trim() });
  $("#pachet-lipseste").textContent = l.length ? "Lipsește: " + l.join(", ") + "." : "Totul e completat.";
}
function actualizeazaDescarca() {
  const a = $("#pachet-descarca"), l = $("#pachet-link").value.trim();
  const ok = /^https?:\/\//.test(l);
  a.href = ok ? l : "#";
  a.style.opacity = ok ? "1" : ".4";
  a.style.pointerEvents = ok ? "auto" : "none";
}
function deschidePachet(f) {
  const p = f.pachet || {};
  $("#pachet-nume").textContent = f.nume;
  $("#pachet-titlu").value = p.titlu || "";
  $("#pachet-descriere").value = p.descriere || "";
  $("#pachet-etichete").value = p.etichete || "";
  $("#pachet-link").value = p.link || (f.gofile ? f.gofile.link : "");
  actualizeazaDescarca();
  actualizeazaLipsa();
  const dlg = $("#dlg-pachet");
  dlg.dataset.id = f.id;
  dlg.showModal();
}
$("#pachet-link").addEventListener("input", actualizeazaDescarca);
["#pachet-titlu", "#pachet-descriere", "#pachet-etichete"].forEach((s) => $(s).addEventListener("input", actualizeazaLipsa));
$("#dlg-pachet").addEventListener("click", (e) => {
  const b = e.target.closest("[data-copiaza]");
  if (!b) return;
  const txt = $("#" + b.dataset.copiaza).value.trim();
  if (!txt) return toast("Câmpul e gol.");
  copiazaText(txt, "Copiat.");
});
$("#dlg-pachet").addEventListener("close", async () => {
  const f = biblioteca.find((x) => x.id === $("#dlg-pachet").dataset.id);
  if (!f) return;
  const nou = { titlu: $("#pachet-titlu").value.trim(), descriere: $("#pachet-descriere").value.trim(), etichete: $("#pachet-etichete").value.trim(), link: $("#pachet-link").value.trim() };
  if (JSON.stringify(nou) !== JSON.stringify(f.pachet || {})) { f.pachet = nou; await salveaza(); deseneaza(); }
});

function meniuFisier(f) {
  return [
    { ic: "▶", t: "Vezi", fn: () => vezi(f) },
    { ic: "⤴", t: "Partajează", fn: () => deschidePartajare({ titlu: f.nume, fisiere: [f] }) },
    ...(f.gofile ? [
      { ic: "⧉", t: "Copiază linkul", fn: () => copiazaText(f.gofile.link, "Linkul e copiat") },
      { ic: "🔒", t: "Acces, parolă și expirare", fn: () => deschideAcces(tintaAcces(f)) },
    ] : []),
    { ic: "✉", t: "Trimite fișierul…", fn: () => trimiteFisier(f) },
    { ic: "📝", t: f.pachet ? (lipsestePachet(f.pachet).length ? "Pachet YouTube (incomplet)" : "Pachet YouTube ✓") : "Pachet YouTube", fn: () => deschidePachet(f) },
    { ic: "≡", t: "Descriere și etichete", fn: async () => {
      const r = await intreabaText("Descriere și etichete", [
        { eticheta: "Descriere", valoare: f.nota, placeholder: "ce se vede în filmare" },
        { eticheta: "Etichete (cu virgulă)", valoare: f.etichete, placeholder: "ex. linia 2, sudură" }]);
      if (r) { [f.nota, f.etichete] = r; await salveaza(); deseneaza(); }
    } },
    "-",
    { ic: "⬇", t: "Descarcă", fn: () => descarca([f]) },
    "-",
    { ic: "✎", t: "Redenumește", fn: async () => {
      const r = await intreabaText("Redenumește", [{ eticheta: "Nume nou", valoare: f.nume }]);
      if (r?.[0]) { f.nume = r[0]; await salveaza(); deseneaza(); }
    } },
    { ic: "↦", t: "Mută", fn: () => mutaFisiere([f]) },
    { ic: f.stea ? "☆" : "★", t: f.stea ? "Scoate protecția ★" : "Protejează ★ (nu se șterge automat)", fn: async () => {
      f.stea = !f.stea; await salveaza(); deseneaza(); toast(f.stea ? "Marcat ★: nu se va șterge automat" : "Scos ★");
    } },
    { ic: "🗑", t: "Șterge", pericol: true, fn: () => sterge([f]) },
    "-",
    { ic: "ⓘ", t: "Proprietăți", fn: () => proprietatiFisier(f) },
  ];
}
function meniuDosar(d) {
  const din = () => fisiereDin(d);
  return [
    { ic: "⤴", t: "Partajează", fn: () => deschidePartajare({ titlu: d, fisiere: din(), dosar: d }) },
    ...(dosareInfo[d]?.gofile ? [
      { ic: "⧉", t: "Copiază linkul", fn: () => copiazaText(dosareInfo[d].gofile.link, "Linkul e copiat") },
      { ic: "🔒", t: "Acces, parolă și expirare", fn: () => deschideAcces(tintaAcces(null, d)) },
    ] : []),
    { ic: "≡", t: "Descriere", fn: () => descriereDosar(d) },
    "-",
    { ic: "⬇", t: "Descarcă tot", fn: () => din().length ? descarca(din()) : toast("Dosarul e gol") },
    "-",
    { ic: "✎", t: "Redenumește", fn: () => redenumesteDosar(d) },
    { ic: "🗑", t: "Șterge", pericol: true, fn: () => sterge([], [d]) },
    "-",
    { ic: "ⓘ", t: "Proprietăți", fn: () => proprietatiDosar(d) },
  ];
}

// ---------- evenimente din listă ----------
$("#lista").addEventListener("click", (e) => {
  const rand = e.target.closest(".rand");
  if (!rand) return;
  const cheie = rand.dataset.cheie;
  if (e.target.classList.contains("bifa-rand")) {
    if (e.target.checked) selectate.add(cheie); else selectate.delete(cheie);
    rand.classList.toggle("ales", e.target.checked);
    return arataSelectia();
  }
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const act = b.dataset.act;
  if (cheie.startsWith("d:")) {
    const d = cheie.slice(2);
    if (act === "deschide") location.hash = linkDosar(d);
    if (act === "meniu") arataMeniu(b, meniuDosar(d));
    return;
  }
  const f = biblioteca.find((x) => x.id === cheie.slice(2));
  if (!f) return;
  if (act === "vezi") vezi(f);
  if (act === "descarca") descarca([f]);
  if (act === "meniu") arataMeniu(b, meniuFisier(f));
});

function elementeSelectate() {
  const fisiere = [], dosare = [];
  for (const k of selectate) {
    if (k.startsWith("d:")) dosare.push(k.slice(2));
    else { const f = biblioteca.find((x) => x.id === k.slice(2)); if (f) fisiere.push(f); }
  }
  return { fisiere, dosare };
}
$("#bara-selectie").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-grup]");
  if (!b) return;
  const { fisiere, dosare } = elementeSelectate();
  const toate = [...fisiere, ...dosare.flatMap(fisiereDin).filter((f) => !fisiere.includes(f))];
  const g = b.dataset.grup;
  if (g === "anuleaza") { selectate.clear(); deseneaza(); }
  if (g === "descarca") toate.length ? descarca(toate) : toast("Nu e niciun fișier în selecție");
  if (g === "muta") dosare.length ? toast("Dosarele nu se mută; alege doar fișiere") : mutaFisiere(fisiere);
  if (g === "sterge") sterge(fisiere, dosare);
  if (g === "gofile") {
    if (dosare.length === 1 && !fisiere.length) return deschidePartajare({ titlu: dosare[0], fisiere: fisiereDin(dosare[0]), dosar: dosare[0] });
    const lipsa = toate.filter((f) => !f.gofile);
    if (lipsa.length) await urcaPeGofile(lipsa);
    const linkuri = toate.filter((f) => f.gofile).map((f) => `${f.nume}: ${f.gofile.link}`);
    if (linkuri.length) copiazaText(linkuri.join("\n"), `Am copiat ${linkuri.length === 1 ? "linkul" : linkuri.length + " linkuri"}`);
  }
});

$("#selecteaza-tot").onclick = () => {
  const randuri = [...document.querySelectorAll("#lista .rand")];
  const toate = randuri.length && randuri.every((r) => selectate.has(r.dataset.cheie));
  randuri.forEach((r) => toate ? selectate.delete(r.dataset.cheie) : selectate.add(r.dataset.cheie));
  deseneaza();
};
$("#inapoi").onclick = () => { location.hash = "#/fisiere"; };
$("#dosar-partajeaza").onclick = () => deschidePartajare({ titlu: dosarCurent, fisiere: fisiereDin(dosarCurent), dosar: dosarCurent });
$("#dosar-meniu").onclick = (e) => arataMeniu(e.currentTarget, meniuDosar(dosarCurent));
$("#unelte-dosar-nou").onclick = dosarNou;
$("#unelte-urca").onclick = () => $("#alege-aici").click();
$("#alege-aici").addEventListener("change", (e) => { const l = [...e.target.files]; e.target.value = ""; adaugaFisiere(l, dosarCurent || "", ""); });
$("#buton-cauta").onclick = () => { const c = $("#cauta"); c.hidden = !c.hidden; if (!c.hidden) c.focus(); else { c.value = ""; deseneaza(); } };
$("#cauta").addEventListener("input", deseneaza);
$("#filtru").addEventListener("change", deseneaza);
$("#ordine").addEventListener("change", deseneaza);
$("#reimprospateaza").onclick = async () => { await citesteBiblioteca(); deseneaza(); toast("Lista e la zi"); };

// trage și lasă: pe Acasă și peste lista de fișiere
function zonaDeLasat(el, dosar) {
  ["dragenter", "dragover"].forEach((t) => el.addEventListener(t, (e) => { e.preventDefault(); el.classList.add("peste"); }));
  ["dragleave", "drop"].forEach((t) => el.addEventListener(t, () => el.classList.remove("peste")));
  el.addEventListener("drop", (e) => { e.preventDefault(); const [d, n] = dosar(); adaugaFisiere(e.dataTransfer.files, d, n); });
}
zonaDeLasat($("#zona"), () => [$("#dosar").value.trim(), $("#nota").value.trim()]);
zonaDeLasat($("#pag-fisiere"), () => [dosarCurent || "", ""]);
$("#buton-alege").onclick = () => $("#alege").click();
$("#alege").addEventListener("change", (e) => { const l = [...e.target.files]; e.target.value = ""; adaugaFisiere(l, $("#dosar").value.trim(), $("#nota").value.trim()); });
$("#si-gofile").checked = localStorage.getItem("depou_si_gofile") === "1";
$("#si-gofile").onchange = (e) => localStorage.setItem("depou_si_gofile", e.target.checked ? "1" : "0");
$("#card-gofile").onclick = () => $("#nav-ajutor").click();

// dialoguri: butoanele ✕ / Gata
document.querySelectorAll("dialog [data-inchide]").forEach((b) => b.onclick = () => b.closest("dialog").close());

// ---------- setări și ajutor ----------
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
$("#nav-setari").onclick = (e) => {
  e.preventDefault();
  inchideMeniuLateral();
  $("#setare-limita").value = limitaGB;
  $("#setare-gofile").value = localStorage.getItem(CHEIE_GOFILE) || "";
  $("#setare-server-url").value = localStorage.getItem(CHEIE_SERVER_URL) || "";
  $("#setare-server-parola").value = localStorage.getItem(CHEIE_SERVER_PAROLA) || "";
  document.querySelector(`input[name=furnizor][value=${furnizor()}]`).checked = true;
  $("#server-stare").textContent = "";
  arataAlegereNor();
  arataSetariInfo();
  $("#dlg-setari").showModal();
};
$("#nav-ajutor").onclick = (e) => { e.preventDefault(); inchideMeniuLateral(); $("#dlg-ajutor").showModal(); };
$("#setari-salveaza").onclick = () => {
  const v = Math.round(Number($("#setare-limita").value));
  if (v >= 1) { limitaGB = v; localStorage.setItem("depou_limita_gb", String(v)); }
  const tok = $("#setare-gofile").value.trim();
  if (tok) localStorage.setItem(CHEIE_GOFILE, tok); else localStorage.removeItem(CHEIE_GOFILE);
  const fz = document.querySelector("input[name=furnizor]:checked")?.value || "gofile";
  const adresa = $("#setare-server-url").value.trim().replace(/\/+$/, "");
  if (fz === "server" && !/^(https:\/\/.+|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/.test(adresa)) { $("#server-stare").textContent = "Scrie adresa serverului (începe cu https://)."; return; }
  localStorage.setItem(CHEIE_FURNIZOR, fz);
  if (adresa) localStorage.setItem(CHEIE_SERVER_URL, adresa); else localStorage.removeItem(CHEIE_SERVER_URL);
  const par = $("#setare-server-parola").value;
  if (par) localStorage.setItem(CHEIE_SERVER_PAROLA, par); else localStorage.removeItem(CHEIE_SERVER_PAROLA);
  $("#dlg-setari").close();
  deseneaza();
};

function arataAlegereNor() {
  const fz = document.querySelector("input[name=furnizor]:checked")?.value;
  $("#setari-gofile").hidden = fz !== "gofile";
  $("#setari-server").hidden = fz !== "server";
}
document.querySelectorAll("input[name=furnizor]").forEach((r) => (r.onchange = arataAlegereNor));
$("#server-verifica").onclick = async () => {
  const adresa = $("#setare-server-url").value.trim().replace(/\/+$/, "");
  const st = $("#server-stare");
  st.className = "gri";
  st.textContent = "Verific…";
  try {
    await cerereServer("POST", "/api/verifica", {}, adresa, $("#setare-server-parola").value);
    const sp = await cerereServer("GET", "/api/spatiu", null, adresa, $("#setare-server-parola").value);
    st.className = "verde";
    st.textContent = `Merge ✔ Pe server sunt ${sp.nr} fișiere (${marimeText(sp.marime)}).`;
  } catch (e) { st.className = "rosu"; st.textContent = "Nu merge: " + e.message; }
};
$("#server-copiaza-cod").onclick = async () => {
  try { copiazaText(await (await fetch("server/worker.js", { cache: "no-store" })).text(), "Codul serverului e copiat. Lipește-l în Cloudflare."); }
  catch { toast("Nu am putut citi codul; deschide linkul de lângă buton."); }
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
  mergiLa();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
