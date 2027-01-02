#!/usr/bin/env python3
"""
fotograf.py - Agenții Fotograf și Clipuri: caută poze și clipuri video de calitate (1080p, 4K, 8K) în surse
care dau voie la folosire comercială, le verifică, sar peste ce s-a mai folosit și le pun în galeria canalului.

Surse (fiecare cu cheia ei gratuită, păstrată ca secret, niciodată în cod):
  pexels     poze + clipuri video (multe 4K)       PEXELS_API_KEY
  unsplash   poze (originale de 4000-6000 px)      UNSPLASH_ACCESS_KEY
  pixabay    poze + clipuri video                  PIXABAY_API_KEY
  wikimedia  poze reale de locuri (CC0/CC BY/BY-SA)  fără cheie
  openverse  poze CC cu licență comercială         fără cheie
  nasa       spațiu și Pământ (domeniu public)     fără cheie

YouTube, Google Images sau Pinterest NU sunt surse: pozele și clipurile de acolo sunt ale autorilor.

  python3 tools/fotograf.py --cauta "turquoise lagoon" --cauta "jungle waterfall" --tip ambele --calitate 4k --n 30
  python3 tools/fotograf.py --tema "lagună tropicală" --galerie            # adaugă rezultatele în galerie.json
  python3 tools/fotograf.py --cauta "lake" --descarca iesire/poze           # descarcă și controlează (dubluri, rezoluție)
  python3 tools/fotograf.py --test                                         # fără internet, cu răspunsuri false

Ca modul (din fabrica.py):  candidati = cauta(cautari, tip="ambele", calitate="4k", n=40)
"""
import argparse
import json
import os
import re
import subprocess
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
GALERIE = REPO / "galerie.json"                     # galeria canalului: doar date și linkuri, fișierele rămân la sursă
FOLOSITE = REPO / "fabrica" / "media-folosite.json"  # ce s-a pus deja într-un video (nu se mai repetă)
CALITATE_PX = {"1080p": 1920, "4k": 3840, "8k": 7680}   # latura lungă minimă
UA = {"User-Agent": "CadruStudio-Fotograf/1.0"}
INTERZIS = re.compile(r"\b(christmas|xmas|santa|halloween|easter|logo|watermark|text|people|person|man|woman|girl|boy|"
                      r"selfie|portrait of|crowd|wedding)\b", re.I)
TEST = {"activ": False}


def log(*a):
    print(*a, file=sys.stderr, flush=True)


def http_json(url, headers=None):
    if TEST["activ"]:
        return raspuns_fals(url)
    req = urllib.request.Request(url, headers={**UA, **(headers or {})})
    with urllib.request.urlopen(req, timeout=40) as r:
        return json.loads(r.read().decode("utf-8"))


def element(sursa, id_, tip, w, h, descarca, pagina, autor, licenta, mic=None, durata=None, cautare="", text=""):
    return {"id": f"{sursa}:{id_}", "sursa": sursa, "tip": tip, "latime": int(w or 0), "inaltime": int(h or 0),
            "descarca": descarca, "pagina": pagina, "mic": mic or descarca, "autor": autor or "necunoscut",
            "licenta": licenta, "durata": durata, "cautare": cautare, "text": (text or "")[:200],
            "credit": f"{autor or 'necunoscut'} / {sursa.capitalize()} ({licenta}) – {pagina}"}


# ----------------------------------------------------------------------------
# Sursele
# ----------------------------------------------------------------------------
def pexels_poze(q, orient, per=30):
    key = os.environ.get("PEXELS_API_KEY")
    if not key and not TEST["activ"]:
        return []
    d = http_json("https://api.pexels.com/v1/search?" + urllib.parse.urlencode(
        {"query": q, "orientation": orient, "size": "large", "per_page": per}), {"Authorization": key or ""})
    return [element("pexels", p["id"], "poza", p["width"], p["height"], p["src"]["original"], p["url"],
                    p.get("photographer"), "Pexels License", p["src"].get("medium"), cautare=q, text=p.get("alt"))
            for p in d.get("photos", [])]


def pexels_clipuri(q, orient, per=30):
    key = os.environ.get("PEXELS_API_KEY")
    if not key and not TEST["activ"]:
        return []
    d = http_json("https://api.pexels.com/videos/search?" + urllib.parse.urlencode(
        {"query": q, "orientation": orient, "size": "large", "per_page": per}), {"Authorization": key or ""})
    rez = []
    for v in d.get("videos", []):
        fis = [f for f in v.get("video_files", []) if f.get("file_type") == "video/mp4" and f.get("width")]
        if not fis:
            continue
        f = max(fis, key=lambda f: f["width"] * f["height"])          # cel mai mare fișier (4K când există)
        rez.append(element("pexels", f"v{v['id']}", "clip", f["width"], f["height"], f["link"], v["url"],
                           (v.get("user") or {}).get("name"), "Pexels License", v.get("image"),
                           durata=v.get("duration"), cautare=q))
    return rez


def unsplash_poze(q, orient, per=30):
    key = os.environ.get("UNSPLASH_ACCESS_KEY")
    if not key and not TEST["activ"]:
        return []
    d = http_json("https://api.unsplash.com/search/photos?" + urllib.parse.urlencode(
        {"query": q, "orientation": "portrait" if orient == "portrait" else "landscape", "per_page": per,
         "content_filter": "high"}), {"Authorization": f"Client-ID {key}", "Accept-Version": "v1"})
    return [dict(element("unsplash", p["id"], "poza", p["width"], p["height"], p["urls"]["raw"],
                         f"https://unsplash.com/photos/{p['id']}", (p.get("user") or {}).get("name"), "Unsplash License",
                         p["urls"].get("small"), cautare=q, text=p.get("alt_description") or p.get("description")),
                 anunta=(p.get("links") or {}).get("download_location"))
            for p in d.get("results", [])]


def pixabay(q, orient, tip, per=40):
    key = os.environ.get("PIXABAY_API_KEY")
    if not key and not TEST["activ"]:
        return []
    if tip == "poza":
        d = http_json("https://pixabay.com/api/?" + urllib.parse.urlencode(
            {"key": key or "", "q": q, "image_type": "photo", "orientation": "vertical" if orient == "portrait" else "horizontal",
             "safesearch": "true", "per_page": per}))
        # fără acces extins, API-ul dă cel mult 1280 px (largeImageURL); imageURL vine doar cu acces extins
        return [element("pixabay", h["id"], "poza", h.get("imageWidth"), h.get("imageHeight"),
                        h.get("imageURL") or h.get("fullHDURL") or h["largeImageURL"], h["pageURL"], h.get("user"),
                        "Pixabay Content License", h.get("webformatURL"), cautare=q, text=h.get("tags"))
                | {"descarca_px": 0 if (h.get("imageURL") or h.get("fullHDURL")) else 1280}
                for h in d.get("hits", [])]
    d = http_json("https://pixabay.com/api/videos/?" + urllib.parse.urlencode(
        {"key": key or "", "q": q, "safesearch": "true", "per_page": per}))
    rez = []
    for h in d.get("hits", []):
        vs = [v for v in (h.get("videos") or {}).values() if v.get("url") and v.get("width")]
        if vs:
            v = max(vs, key=lambda v: v["width"])
            rez.append(element("pixabay", f"v{h['id']}", "clip", v["width"], v["height"], v["url"], h["pageURL"],
                               h.get("user"), "Pixabay Content License", v.get("thumbnail"), durata=h.get("duration"),
                               cautare=q, text=h.get("tags")))
    return rez


LICENTE_BUNE = re.compile(r"^(cc0|public domain|pdm|cc by(-sa)? ?\d|cc-by(-sa)?-\d)", re.I)


def wikimedia(q, orient, per=30):
    d = http_json("https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode(
        {"action": "query", "format": "json", "generator": "search", "gsrnamespace": 6, "gsrlimit": per,
         "gsrsearch": f"{q} filetype:bitmap", "prop": "imageinfo", "iiprop": "url|size|extmetadata", "iiurlwidth": 640}))
    rez = []
    for p in (d.get("query") or {}).get("pages", {}).values():
        ii = (p.get("imageinfo") or [{}])[0]
        meta = ii.get("extmetadata") or {}
        lic = (meta.get("LicenseShortName") or {}).get("value", "")
        if not LICENTE_BUNE.search(lic.strip()):
            continue
        autor = re.sub(r"<[^>]+>", "", (meta.get("Artist") or {}).get("value", "")).strip()[:80]
        rez.append(element("wikimedia", p.get("pageid"), "poza", ii.get("width"), ii.get("height"), ii.get("url"),
                           ii.get("descriptionurl"), autor, lic, ii.get("thumburl"), cautare=q, text=p.get("title")))
    return rez


def openverse(q, orient, per=30):
    d = http_json("https://api.openverse.org/v1/images/?" + urllib.parse.urlencode(
        {"q": q, "license_type": "commercial", "size": "large", "page_size": per, "mature": "false",
         "aspect_ratio": "tall" if orient == "portrait" else "wide"}))
    return [element("openverse", r["id"], "poza", r.get("width"), r.get("height"), r["url"], r.get("foreign_landing_url"),
                    r.get("creator"), f"CC {str(r.get('license', '')).upper()} {r.get('license_version') or ''}".strip(),
                    r.get("thumbnail"), cautare=q, text=r.get("title"))
            for r in d.get("results", []) if not str(r.get("license", "")).startswith(("by-nc", "nc"))]


def nasa(q, orient, per=30):
    d = http_json("https://images-api.nasa.gov/search?" + urllib.parse.urlencode({"q": q, "media_type": "image"}))
    rez = []
    for it in (d.get("collection") or {}).get("items", [])[:per]:
        dat = (it.get("data") or [{}])[0]
        mic = ((it.get("links") or [{}])[0]).get("href", "")
        nid = dat.get("nasa_id")
        if not nid:
            continue
        mare = mic.replace("~thumb.jpg", "~orig.jpg") if "~thumb" in mic else mic
        rez.append(element("nasa", nid, "poza", 0, 0, mare, f"https://images.nasa.gov/details/{nid}",
                           dat.get("center") or "NASA", "domeniu public (NASA)", mic, cautare=q, text=dat.get("title")))
    return rez


SURSE_POZE = {"pexels": pexels_poze, "unsplash": unsplash_poze, "pixabay": lambda q, o: pixabay(q, o, "poza"),
              "wikimedia": wikimedia, "openverse": openverse, "nasa": nasa}
SURSE_CLIPURI = {"pexels": pexels_clipuri, "pixabay": lambda q, o: pixabay(q, o, "clip")}


# ----------------------------------------------------------------------------
# Căutarea și filtrele
# ----------------------------------------------------------------------------
def folosite():
    try:
        return {x["id"] for x in json.loads(FOLOSITE.read_text())}
    except Exception:
        return set()


def cauta(cautari, tip="ambele", calitate="4k", orientare="landscape", n=40, surse=None, sari_folosite=True,
          durata_min=8, mareste_clipuri=False):
    """Caută în toate sursele active; întoarce cel mult n rezultate bune, cele mai mari primele, amestecate pe surse.
    Cu mareste_clipuri (doar la 4K), primește și clipuri 1080p, pe care aduna() le mărește gratuit (tools/mareste_4k.py)."""
    min_px = CALITATE_PX[calitate]
    deja = folosite() if sari_folosite else set()
    vazute, bune, motive = set(), [], {}
    tipuri = {"poze": [SURSE_POZE], "clipuri": [SURSE_CLIPURI], "ambele": [SURSE_CLIPURI, SURSE_POZE]}[tip]
    for grup in tipuri:
        for nume, f in grup.items():
            if surse and nume not in surse:
                continue
            for q in cautari:
                try:
                    rez = f(q, orientare)
                except Exception as e:
                    log(f"   {nume} „{q}”: {e}")
                    continue
                for r in rez:
                    if r["id"] in vazute:
                        continue
                    vazute.add(r["id"])
                    lung = max(r["latime"], r["inaltime"])
                    if r["id"] in deja:
                        motive["folosit în alt video"] = motive.get("folosit în alt video", 0) + 1
                    elif lung and lung < min_px and not (mareste_clipuri and calitate == "4k" and r["tip"] == "clip"
                                                          and lung >= CALITATE_PX["1080p"]):
                        motive[f"sub {calitate}"] = motive.get(f"sub {calitate}", 0) + 1
                    elif r.get("descarca_px") and r["descarca_px"] < min_px:
                        motive["API dă doar 1280 px"] = motive.get("API dă doar 1280 px", 0) + 1
                    elif INTERZIS.search(r["text"] or ""):
                        motive["oameni, text sau sărbători"] = motive.get("oameni, text sau sărbători", 0) + 1
                    elif r["tip"] == "clip" and (r.get("durata") or 0) < durata_min:
                        motive["clip prea scurt"] = motive.get("clip prea scurt", 0) + 1
                    elif orientare == "landscape" and r["latime"] and r["latime"] < r["inaltime"]:
                        motive["orientare greșită"] = motive.get("orientare greșită", 0) + 1
                    else:
                        r["rezolutie"] = eticheta(lung)
                        if lung and lung < min_px:
                            r["mareste"] = True                  # 1080p primit doar ca să fie mărit la 4K
                        bune.append(r)
    # amestecat: câte unul din fiecare sursă și tip, pe rând, cele mai mari primele
    pe = {}
    for r in sorted(bune, key=lambda r: -max(r["latime"], r["inaltime"])):
        pe.setdefault((r["sursa"], r["tip"]), []).append(r)
    rez = []
    while len(rez) < n and any(pe.values()):
        for k in list(pe):
            if pe[k]:
                rez.append(pe[k].pop(0))
    if motive:
        log("   respinse: " + ", ".join(f"{v} {k}" for k, v in motive.items()))
    return rez[:n]


def eticheta(px):
    return "8K" if px >= 7680 else "4K" if px >= 3840 else "1080p" if px >= 1920 else ("necunoscut" if not px else "mic")


# ----------------------------------------------------------------------------
# Descărcarea și controlul (dubluri prin amprentă, rezoluția reală)
# ----------------------------------------------------------------------------
def amprenta(f):
    """dHash de 64 de biți: aceeași poză venită din altă sursă sau ușor decupată are amprentă apropiată."""
    from PIL import Image
    im = Image.open(f).convert("L").resize((9, 8), Image.LANCZOS)
    px = list(im.getdata())
    return sum(1 << i for i in range(64) if px[(i // 8) * 9 + i % 8] > px[(i // 8) * 9 + i % 8 + 1])


def distanta(a, b):
    return bin(a ^ b).count("1")


def descarca(r, dest, calitate="4k", orientare="landscape"):
    dest.mkdir(parents=True, exist_ok=True)
    ext = ".mp4" if r["tip"] == "clip" else ".jpg"
    f = dest / (re.sub(r"[^a-z0-9]+", "_", r["id"].lower()) + ext)
    url = r["descarca"]
    if r["sursa"] == "unsplash":                       # Unsplash: mărimea exactă, decupată pe zona cu detalii
        w = CALITATE_PX[calitate]
        h = w * 9 // 16
        if orientare == "portrait":
            w, h = h, w
        url += ("&" if "?" in url else "?") + f"w={w}&h={h}&fit=crop&crop=entropy&q=88&fm=jpg"
    if not f.exists():
        req = urllib.request.Request(url, headers=UA)
        with urllib.request.urlopen(req, timeout=180) as s, open(f.with_suffix(".tmp"), "wb") as o:
            while True:
                b = s.read(1 << 20)
                if not b:
                    break
                o.write(b)
        f.with_suffix(".tmp").rename(f)
        if r.get("anunta"):                             # regula Unsplash: anunțăm descărcarea
            try:
                http_json(r["anunta"], {"Authorization": f"Client-ID {os.environ.get('UNSPLASH_ACCESS_KEY', '')}"})
            except Exception:
                pass
    return f


def mareste_clip(f, secunde=60):
    """Clip 1080p -> 4K cu tools/mareste_4k.py (ffmpeg, gratuit), doar primele `secunde` (montajul folosește ~40 s
    dintr-un clip, în buclă). Întoarce fișierul 4K sau None dacă n-a mers."""
    f = Path(f)
    out = f.with_name(f.stem + "_4k.mp4")
    if TEST["activ"]:
        return out
    cmd = [sys.executable, str(Path(__file__).with_name("mareste_4k.py")), "mareste", str(f), "-o", str(out)]
    if secunde:
        cmd += ["--secunde", str(secunde)]
    try:
        subprocess.run(cmd, check=True, timeout=3600, stdout=subprocess.DEVNULL)
    except (subprocess.SubprocessError, OSError) as e:
        log(f"   {f.name}: mărirea la 4K n-a mers ({e})")
        return None
    f.unlink(missing_ok=True)
    return out


def dupa_marire(r, f4):
    """Actualizează un rezultat după mărire: fișierul, rezoluția și dimensiunile (pentru galerie)."""
    w, h = (r["latime"], r["inaltime"])
    r["latime"], r["inaltime"] = (3840, round(3840 * h / w / 2) * 2) if w >= h else (round(3840 * w / h / 2) * 2, 3840)
    r["fisier"], r["rezolutie"], r["mareste"] = str(f4), "4K (mărit din 1080p)", False
    return r


def aduna(cautari, dest, n, tip="ambele", calitate="4k", orientare="landscape", surse=None, prag_dublura=6,
          mareste_clipuri=False, mareste_acum=True):
    """Caută, descarcă și păstrează n fișiere fără dubluri (amprentă) și la rezoluția cerută.
    Cu mareste_acum=False, clipurile 1080p rămân marcate (r["mareste"]) și le mărește cine le alege (fabrica)."""
    candidati = cauta(cautari, tip, calitate, orientare, n * 2 + 10, surse, mareste_clipuri=mareste_clipuri)
    pastrate, amprente = [], []
    for r in candidati:
        if len(pastrate) >= n:
            break
        try:
            f = descarca(r, dest, calitate, orientare)
        except Exception as e:
            log(f"   descărcare {r['id']}: {e}")
            continue
        if r["tip"] == "poza":
            try:
                from PIL import Image
                with Image.open(f) as im:
                    w, h = im.size
                if max(w, h) < CALITATE_PX[calitate] * 0.95 and r["sursa"] != "unsplash":
                    log(f"   {r['id']}: are doar {w}x{h}, sub {calitate}")
                    f.unlink()
                    continue
                a = amprenta(f)
                if any(distanta(a, b) <= prag_dublura for b in amprente):
                    log(f"   {r['id']}: aceeași poză ca una deja aleasă")
                    f.unlink()
                    continue
                amprente.append(a)
                r["amprenta"] = f"{a:016x}"
            except Exception as e:
                log(f"   {r['id']}: nu se deschide ({e})")
                continue
        r["fisier"] = str(f)
        if r.get("mareste") and mareste_acum:
            f4 = mareste_clip(f)
            if not f4:
                continue
            dupa_marire(r, f4)
        pastrate.append(r)
    return pastrate


def marcheaza_folosite(elemente, video):
    """După un video: ce s-a pus în el nu se mai folosește în altele."""
    FOLOSITE.parent.mkdir(exist_ok=True)
    lista = json.loads(FOLOSITE.read_text()) if FOLOSITE.exists() else []
    ids = {x["id"] for x in lista}
    acum = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    for e in elemente:
        if e.get("id") and e["id"] not in ids:
            lista.append({"id": e["id"], "video": video, "data": acum, "amprenta": e.get("amprenta")})
    FOLOSITE.write_text(json.dumps(lista, ensure_ascii=False, indent=0) + "\n")


def in_galerie(elemente, tema):
    gal = json.loads(GALERIE.read_text()) if GALERIE.exists() else []
    ids = {x["id"] for x in gal}
    acum = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    noi = 0
    for e in elemente:
        if e["id"] in ids:
            continue
        gal.insert(0, {k: e.get(k) for k in ("id", "sursa", "tip", "latime", "inaltime", "rezolutie", "descarca",
                                              "pagina", "mic", "autor", "licenta", "durata", "credit", "text")}
                   | {"tema": tema, "adaugat": acum})
        noi += 1
    GALERIE.write_text(json.dumps(gal, ensure_ascii=False, indent=1) + "\n")
    return noi


# ----------------------------------------------------------------------------
# Test fără internet
# ----------------------------------------------------------------------------
def raspuns_fals(url):
    h = urllib.parse.urlparse(url).netloc
    if "pexels" in url and "/videos/" in url:
        return {"videos": [{"id": 900 + i, "url": f"https://www.pexels.com/video/{900 + i}/", "duration": 12 + i,
                            "image": "https://images.pexels.com/x.jpg", "user": {"name": f"Autor {i}"},
                            "video_files": [{"file_type": "video/mp4", "width": 1920, "height": 1080, "link": f"https://v/{i}_hd.mp4"},
                                            {"file_type": "video/mp4", "width": 3840, "height": 2160, "link": f"https://v/{i}_4k.mp4"}]}
                           for i in range(4)] + [{"id": 999, "url": "u", "duration": 3, "video_files": [
                               {"file_type": "video/mp4", "width": 3840, "height": 2160, "link": "https://v/scurt.mp4"}]}]}
    if "pexels" in h:
        return {"photos": [{"id": 100 + i, "width": 6000 if i % 2 else 1600, "height": 4000 if i % 2 else 1000,
                            "url": f"https://www.pexels.com/photo/{100 + i}/", "photographer": f"Fotograf {i}",
                            "alt": "lagoon with palm trees" if i != 3 else "woman on beach",
                            "src": {"original": f"https://images.pexels.com/{100 + i}.jpeg", "medium": "m"}} for i in range(6)]}
    if "unsplash" in h:
        return {"results": [{"id": f"u{i}", "width": 5000, "height": 3333, "urls": {"raw": f"https://images.unsplash.com/u{i}?ixid=1", "small": "s"},
                             "user": {"name": f"U {i}"}, "alt_description": "turquoise water", "links": {"download_location": "x"}} for i in range(3)]}
    if "pixabay" in h and "videos" in url:
        return {"hits": [{"id": 5, "pageURL": "https://pixabay.com/videos/5/", "user": "pb", "duration": 20, "tags": "water",
                          "videos": {"large": {"url": "https://cdn.pixabay.com/5.mp4", "width": 3840, "height": 2160, "thumbnail": "t"}}}]}
    if "pixabay" in h:
        return {"hits": [{"id": 7, "imageWidth": 5000, "imageHeight": 3000, "largeImageURL": "https://cdn.pixabay.com/7_1280.jpg",
                          "pageURL": "https://pixabay.com/photos/7/", "user": "pb", "tags": "lagoon"}]}
    if "wikimedia" in h:
        return {"query": {"pages": {"1": {"pageid": 1, "title": "File:Lagoon.jpg", "imageinfo": [{"url": "https://upload.wikimedia.org/1.jpg",
                "width": 4500, "height": 3000, "descriptionurl": "https://commons.wikimedia.org/wiki/File:Lagoon.jpg",
                "extmetadata": {"LicenseShortName": {"value": "CC BY-SA 4.0"}, "Artist": {"value": "<a>Ion</a>"}}}]},
                "2": {"pageid": 2, "title": "File:X.jpg", "imageinfo": [{"url": "u", "width": 5000, "height": 3000,
                      "extmetadata": {"LicenseShortName": {"value": "All rights reserved"}}}]}}}}
    if "openverse" in h:
        return {"results": [{"id": "ov1", "url": "https://live.staticflickr.com/1.jpg", "width": 4000, "height": 2600,
                             "creator": "flickr user", "license": "by", "license_version": "2.0", "foreign_landing_url": "https://flickr.com/1",
                             "title": "beach"}, {"id": "ov2", "url": "u", "width": 4000, "height": 2600, "license": "by-nc", "title": "nc"}]}
    if "nasa" in h:
        return {"collection": {"items": [{"data": [{"nasa_id": "PIA1", "title": "Earth", "center": "JPL"}],
                                          "links": [{"href": "https://images-assets.nasa.gov/image/PIA1/PIA1~thumb.jpg"}]}]}}
    return {}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--cauta", action="append", default=[], help="căutare în engleză (se poate repeta)")
    ap.add_argument("--tema", default="", help="tema (pentru galerie); fără --cauta, se caută chiar tema")
    ap.add_argument("--tip", choices=["poze", "clipuri", "ambele"], default="ambele")
    ap.add_argument("--calitate", choices=list(CALITATE_PX), default="4k")
    ap.add_argument("--orientare", choices=["landscape", "portrait"], default="landscape")
    ap.add_argument("--surse", default="", help="ex. pexels,unsplash (gol = toate cele cu cheie)")
    ap.add_argument("--n", type=int, default=30)
    ap.add_argument("--descarca", default="", help="dosarul în care descarcă și controlează")
    ap.add_argument("--galerie", action="store_true", help="adaugă rezultatele în galerie.json")
    ap.add_argument("--toate", action="store_true", help="arată și ce s-a mai folosit")
    ap.add_argument("--mareste-clipuri", action="store_true",
                    help="la 4K primește și clipuri 1080p și le mărește gratuit (tools/mareste_4k.py)")
    ap.add_argument("--test", action="store_true")
    a = ap.parse_args()
    TEST["activ"] = a.test
    cautari = a.cauta or [a.tema or "tropical lagoon turquoise water"]
    surse = [s.strip() for s in a.surse.split(",") if s.strip()] or None
    if a.descarca:
        rez = aduna(cautari, Path(a.descarca), a.n, a.tip, a.calitate, a.orientare, surse, mareste_clipuri=a.mareste_clipuri)
    else:
        rez = cauta(cautari, a.tip, a.calitate, a.orientare, a.n, surse, sari_folosite=not a.toate,
                    mareste_clipuri=a.mareste_clipuri)
    if a.galerie:
        log(f"Galerie: {in_galerie(rez, a.tema or cautari[0])} noi în {GALERIE.name}")
    for r in rez:
        log(f"{r['rezolutie']:>6} {r['tip']:<4} {r['sursa']:<9} {r['latime']}x{r['inaltime']}  {r['credit'][:90]}")
    print(json.dumps(rez, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
