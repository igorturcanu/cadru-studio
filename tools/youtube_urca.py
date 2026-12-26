#!/usr/bin/env python3
"""Urcă pe YouTube clipul aprobat (butonul „✅ Aprob” din Cadru Studio → issue „Aprob: TAG” → aprobare.yml).

Ia din videos.json clipul cu acel TAG: fișierul (Release GitHub sau link direct), miniatura și texte.txt
(titlu, descriere, etichete). Îl urcă prin YouTube Data API (gratuit) cu „conținut sintetic” = Da,
pune miniatura și scrie linkul YouTube înapoi în videos.json.

Cheile (secrete GitHub, niciodată în cod): YT_CLIENT_ID, YT_CLIENT_SECRET, YT_REFRESH_TOKEN.
Vizibilitatea: variabila YT_VIZIBILITATE (implicit „private”). Atenție, regula YouTube: un proiect Google Cloud
neverificat (audit) poate urca DOAR private; după auditul gratuit al proiectului se pune YT_VIZIBILITATE=public.
Pașii pentru chei sunt în README.md („Urcare directă pe YouTube”).

  python3 tools/youtube_urca.py fabrica-2026-12-21 --out youtube.md
  python3 tools/youtube_urca.py --verifica            # testele (fără internet)
"""
import argparse
import json
import os
import re
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
BUCATA = 32 * 1024 * 1024                     # urcarea pe bucăți: o rețea căzută reia doar bucata
CATEGORIE_MUZICA = "10"


def citeste_texte(text):
    sect, cheie = {}, None
    for linie in text.splitlines():
        m = re.fullmatch(r"([A-ZĂÂÎȘȚ ]{4,40}):", linie.strip())
        if m:
            cheie = m.group(1)
            sect[cheie] = []
        elif cheie:
            sect[cheie].append(linie)
    return {k: "\n".join(v).strip() for k, v in sect.items()}


def metadate(texte, vizibilitate="private"):
    t = citeste_texte(texte)
    titlu = re.sub(r"[<>]", "", t.get("TITLU", "").splitlines()[0] if t.get("TITLU") else "")[:100]
    if not titlu:
        raise ValueError("texte.txt nu are TITLU")
    descriere = re.sub(r"[<>]", "", t.get("DESCRIERE", ""))[:4900]
    etichete, total = [], 0
    for e in (x.strip() for x in t.get("ETICHETE", "").split(",")):
        if e and total + len(e) + 2 <= 480:
            etichete.append(e)
            total += len(e) + 2
    return {"snippet": {"title": titlu, "description": descriere, "tags": etichete, "categoryId": CATEGORIE_MUZICA,
                        "defaultLanguage": "en"},
            "status": {"privacyStatus": vizibilitate if vizibilitate in ("private", "unlisted", "public") else "private",
                       "selfDeclaredMadeForKids": False, "containsSyntheticMedia": True}}


def cere(url, date=None, metoda="GET", antete=None, timp=120):
    req = urllib.request.Request(url, data=date, method=metoda, headers=antete or {})
    return urllib.request.urlopen(req, timeout=timp)


def token():
    lipsa = [k for k in ("YT_CLIENT_ID", "YT_CLIENT_SECRET", "YT_REFRESH_TOKEN") if not os.environ.get(k)]
    if lipsa:
        raise RuntimeError("lipsesc secretele " + ", ".join(lipsa) + " (pașii: README.md, „Urcare directă pe YouTube”)")
    corp = urllib.parse.urlencode({"client_id": os.environ["YT_CLIENT_ID"], "client_secret": os.environ["YT_CLIENT_SECRET"],
                                   "refresh_token": os.environ["YT_REFRESH_TOKEN"], "grant_type": "refresh_token"}).encode()
    try:
        return json.load(cere("https://oauth2.googleapis.com/token", corp, "POST",
                              {"Content-Type": "application/x-www-form-urlencoded"}))["access_token"]
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"Google nu a dat acces ({e.code}): cheia YT_REFRESH_TOKEN a expirat? "
                           "(în modul „Testing” expiră după 7 zile: pune aplicația „In production”)") from None


def descarca(url, dest):
    if "gofile.io/d/" in url:
        raise RuntimeError("clipul e pe gofile.io (pagină, nu fișier): urcă-l din YouTube Studio")
    with cere(url, antete={"User-Agent": "cadru-youtube"}, timp=600) as r, open(dest, "wb") as f:
        while True:
            b = r.read(1 << 20)
            if not b:
                break
            f.write(b)
    return dest


def urca(fisier, meta, acces):
    marime = os.path.getsize(fisier)
    r = cere("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
             json.dumps(meta).encode(), "POST",
             {"Authorization": f"Bearer {acces}", "Content-Type": "application/json; charset=UTF-8",
              "X-Upload-Content-Type": "video/mp4", "X-Upload-Content-Length": str(marime)})
    loc = r.headers["Location"]
    trimis = 0
    with open(fisier, "rb") as f:
        while trimis < marime:
            f.seek(trimis)
            bucata = f.read(BUCATA)
            capat = trimis + len(bucata) - 1
            for incercare in range(5):
                try:
                    rr = cere(loc, bucata, "PUT", {"Authorization": f"Bearer {acces}", "Content-Length": str(len(bucata)),
                                                   "Content-Range": f"bytes {trimis}-{capat}/{marime}"}, timp=600)
                    return json.load(rr)["id"]                # ultima bucată: YouTube dă id-ul clipului
                except urllib.error.HTTPError as e:
                    if e.code == 308:                         # bucată primită, mai urmează
                        rng = e.headers.get("Range", "")
                        trimis = int(rng.split("-")[-1]) + 1 if rng else trimis + len(bucata)
                        break
                    if e.code in (500, 502, 503, 504) and incercare < 4:
                        time.sleep(5 * (incercare + 1))
                        continue
                    raise RuntimeError(f"YouTube a refuzat urcarea ({e.code}): {e.read()[:300]!r}") from None
            else:
                raise RuntimeError("urcarea s-a oprit după 5 încercări")
    raise RuntimeError("YouTube nu a întors id-ul clipului")


def pune_miniatura(vid, jpg, acces):
    try:
        cere(f"https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId={vid}", Path(jpg).read_bytes(),
             "POST", {"Authorization": f"Bearer {acces}", "Content-Type": "image/jpeg"})
        return True
    except urllib.error.HTTPError as e:                       # canal neverificat: miniaturile cer verificare cu telefonul
        print("miniatura nu s-a pus:", e.code, e.read()[:200], file=sys.stderr)
        return False


def gaseste(tag, vf):
    for v in json.loads(vf.read_text(encoding="utf-8")):
        if (v.get("fabrica") or {}).get("tag") == tag or v.get("id") == tag:
            return v
    return None


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("tag", nargs="?")
    ap.add_argument("--out", default="youtube.md")
    ap.add_argument("--verifica", action="store_true")
    a = ap.parse_args()
    if a.verifica:
        return verifica()
    vf = REPO / "videos.json"
    v = gaseste(a.tag or "", vf)
    out = Path(a.out)
    try:
        if not v:
            raise RuntimeError(f"nu găsesc clipul „{a.tag}” în videos.json")
        if v.get("youtube"):
            out.write_text(f"Clipul e deja pe YouTube: {v['youtube']}\n")
            return
        f = v.get("fabrica") or {}
        if not f.get("texte"):
            raise RuntimeError("clipul nu are texte.txt (titlu, descriere, etichete)")
        acces = token()
        texte = cere(f["texte"], antete={"User-Agent": "cadru-youtube"}).read().decode("utf-8")
        meta = metadate(texte, os.environ.get("YT_VIZIBILITATE", "private"))
        with tempfile.TemporaryDirectory() as d:
            clip = descarca(v["download"], Path(d) / "clip.mp4")
            vid = urca(clip, meta, acces)
            mini = False
            if f.get("miniatura") or (v.get("thumb") or "").startswith("http"):
                mini = pune_miniatura(vid, descarca(f.get("miniatura") or v["thumb"], Path(d) / "m.jpg"), acces)
        link = f"https://youtu.be/{vid}"
        vids = json.loads(vf.read_text(encoding="utf-8"))
        for x in vids:
            if x is not None and ((x.get("fabrica") or {}).get("tag") == a.tag or x.get("id") == a.tag):
                x["youtube"], x["stare"] = link, "publicat"
        vf.write_text(json.dumps(vids, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        priv = meta["status"]["privacyStatus"]
        out.write_text("\n".join([
            f"📺 **Urcat pe YouTube:** {link}", "",
            f"- Titlu: {meta['snippet']['title']}",
            f"- Vizibilitate: **{priv}**" + (" (proiectul Google nu are încă audit: în YouTube Studio apeși "
                                              "Vizibilitate → Public; după audit urcă direct public)" if priv == "private" else ""),
            "- Conținut sintetic: Da (bifat automat).",
            "- Miniatura: " + ("pusă ✅" if mini else "nu s-a putut pune (canalul trebuie verificat cu telefonul în YouTube Studio); pune-o tu"),
        ]) + "\n", encoding="utf-8")
        print("urcat:", link)
    except (RuntimeError, ValueError, urllib.error.URLError, OSError) as e:
        out.write_text(f"⚠️ Nu am putut urca pe YouTube: {e}\n\nClipul rămâne aprobat; îl poți urca din YouTube Studio "
                       "cu textele din texte.txt.\n", encoding="utf-8")
        print("eroare:", e, file=sys.stderr)
        sys.exit(1)


def verifica():
    texte = ("TITLU:\nLagoon <b>Dreams</b> • Relaxing Piano #shorts\n\nDESCRIERE:\nCalm.\n\nRO: Liniște.\n\n"
             "ETICHETE:\n" + ", ".join(f"eticheta lunga numarul {i}" for i in range(40)) + "\n\nCOMENTARIU FIXAT:\nHi\n")
    m = metadate(texte, "public")
    assert m["snippet"]["title"] == "Lagoon bDreams/b • Relaxing Piano #shorts", m["snippet"]["title"]
    assert "RO: Liniște." in m["snippet"]["description"] and "COMENTARIU" not in m["snippet"]["description"]
    assert sum(len(e) + 2 for e in m["snippet"]["tags"]) <= 480 and m["snippet"]["tags"]
    assert m["status"] == {"privacyStatus": "public", "selfDeclaredMadeForKids": False, "containsSyntheticMedia": True}
    assert metadate(texte, "orice")["status"]["privacyStatus"] == "private"
    try:
        metadate("DESCRIERE:\nx\n")
        raise AssertionError("fără titlu trebuia să cadă")
    except ValueError:
        pass
    vechi = {k: os.environ.pop(k, None) for k in ("YT_CLIENT_ID", "YT_CLIENT_SECRET", "YT_REFRESH_TOKEN")}
    try:
        token()
        raise AssertionError("fără chei trebuia să spună ce lipsește")
    except RuntimeError as e:
        assert "YT_REFRESH_TOKEN" in str(e)
    finally:
        os.environ.update({k: v for k, v in vechi.items() if v})
    try:
        descarca("https://gofile.io/d/abc", "/tmp/x")
        raise AssertionError("gofile trebuia refuzat")
    except RuntimeError:
        pass
    print("youtube_urca: toate verificările au trecut.")


if __name__ == "__main__":
    main()
