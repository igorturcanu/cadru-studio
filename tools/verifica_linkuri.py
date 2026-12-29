#!/usr/bin/env python3
"""
verifica_linkuri.py - robotul care verifică dacă linkurile clipurilor se deschid.

Citește videos.json și shorts.json (plus linkuri date pe linia de comandă) și încearcă fiecare link:
- GitHub Releases / site: cere primul KB din fișier (trebuie să vină 200/206);
- gofile.io: deschide pagina într-un Chromium adevărat și apasă Download (ca pe telefon).

  python3 tools/verifica_linkuri.py --zile 14 --raport raport-linkuri.md [URL ...]

Iese cu codul 1 dacă vreun link nu merge, ca GitHub să-l anunțe pe Igor.
"""
import argparse
import json
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import date, timedelta
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
UA = {"User-Agent": "Mozilla/5.0 (cadru-studio verifica-linkuri)"}
SITE = "https://igorturcanu.github.io/cadru-studio/"


def cere(url, metoda="GET", date_=None, antet=None, primii=1024, timp=40):
    h = dict(UA, **(antet or {}))
    if primii and metoda == "GET":
        h["Range"] = f"bytes=0-{primii - 1}"
    req = urllib.request.Request(url, data=date_, headers=h, method=metoda)
    try:
        with urllib.request.urlopen(req, timeout=timp) as r:
            return r.status, r.read(primii or 2_000_000)
    except urllib.error.HTTPError as e:
        return e.code, e.read(2000)
    except Exception as e:
        return 0, str(e).encode()


_browser = {}


def verifica_gofile(url):
    """gofile se verifică într-un Chromium adevărat (ca pe telefonul lui Igor): deschidem pagina și apăsăm Download.
    API-ul gofile răspunde greșit („notPremium”) la vizitatori, de aceea nu ne bazăm pe el."""
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        return None, "neverificat (lipsește playwright: pip install playwright && python -m playwright install chromium)"
    if "pg" not in _browser:
        _browser["p"] = sync_playwright().start()
        b = _browser["p"].chromium.launch()
        _browser["pg"] = b.new_context(accept_downloads=True, user_agent=(
            "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36")).new_page()
    pg = _browser["pg"]
    try:
        pg.goto(url, wait_until="networkidle", timeout=60000)
        pg.wait_for_timeout(4000)
        txt = pg.inner_text("body")
    except Exception as e:
        return False, f"pagina gofile nu se deschide ({str(e)[:80]})"
    nume = next((l.strip() for l in txt.splitlines() if l.strip().lower().endswith((".mp4", ".mov", ".zip"))), "")
    if not nume:
        low = txt.lower()
        if "premium" in low and "download" not in low:
            return False, "gofile cere abonament plătit"
        return False, "pe pagina gofile nu mai e niciun fișier (șters)"
    try:
        with pg.expect_download(timeout=30000) as d:
            pg.get_by_text("Download", exact=True).first.click()
        d.value.cancel()
        return True, f"gofile: {nume}, descărcarea pornește"
    except Exception:
        return False, f"gofile: {nume} apare, dar descărcarea nu pornește"


def verifica(url):
    if not url:
        return True, ""
    if url.startswith("media/") or not url.startswith("http"):
        url = SITE + url
    if "gofile.io/d/" in url:
        return verifica_gofile(url)
    if "youtu" in url:
        return True, "YouTube (nu verific)"
    st, b = cere(url)
    if st in (200, 206):
        return True, f"se deschide ({st})"
    return False, f"nu se deschide (cod {st or b[:80].decode(errors='ignore')})"


def linkuri(zile):
    prag = (date.today() - timedelta(days=zile)).isoformat()
    for fis, chei in (("videos.json", ("preview", "download", "short", "thumb")),
                      ("shorts.json", ("download", "thumb", "texte"))):
        p = REPO / fis
        if not p.exists():
            continue
        for v in json.loads(p.read_text()):
            zi = v.get("zi") or v.get("date") or ""
            if zi < prag:
                continue
            f = v.get("fabrica") or {}
            for k in chei:
                yield v.get("title", v.get("id")), zi, k, v.get(k)
            for k in ("texte", "raport"):
                if f.get(k) and fis == "videos.json":
                    yield v.get("title", v.get("id")), zi, k, f[k]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--zile", type=int, default=14, help="câte zile în urmă (după data clipului)")
    ap.add_argument("--raport", default="")
    ap.add_argument("url", nargs="*")
    a = ap.parse_args()
    rezultate = [(t, z, k, u) + verifica(u) for t, z, k, u in linkuri(a.zile) if u]
    rezultate += [("Link dat de mână", "", "link", u) + verifica(u) for u in a.url]
    rele = [r for r in rezultate if r[4] is False]
    rand = [f"| {'✅' if ok else '⚠️' if ok is None else '❌'} | {z} | {t[:60]} | {k} | {u} | {det} |" for t, z, k, u, ok, det in rezultate]
    text = (f"## Verificarea linkurilor ({sum(1 for r in rezultate if r[4])} merg, {len(rele)} nu merg, "
            f"{sum(1 for r in rezultate if r[4] is None)} neverificate)\n\n"
            "| | Zi | Clip | Ce | Link | Rezultat |\n|---|---|---|---|---|---|\n" + "\n".join(rand) + "\n")
    print(text)
    if a.raport:
        Path(a.raport).write_text(text)
    sys.exit(1 if rele else 0)


if __name__ == "__main__":
    main()
