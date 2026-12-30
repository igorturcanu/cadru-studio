#!/usr/bin/env python3
"""
verifica_linkuri.py - robotul care verifică dacă linkurile clipurilor se deschid.

Citește videos.json și shorts.json (plus linkuri date pe linia de comandă) și încearcă fiecare link:
- GitHub Releases / site: cere primul KB din fișier (trebuie să vină 200/206);
- gofile.io: întreabă API-ul gofile dacă dosarul există și dacă se poate descărca fără cont plătit
  (gofile mută fișierele nedescărcate o vreme în „cold storage” și atunci cere abonament).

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
_gofile = {}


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


def gofile_acces():
    """Un cont de vizitator gofile (gratuit, fără date) + codul „wt” cerut de site, ca un browser."""
    if not _gofile:
        st, b = cere("https://api.gofile.io/accounts", "POST", b"", primii=0)
        try:
            _gofile["token"] = json.loads(b)["data"]["token"]
        except Exception:
            _gofile["token"] = ""
        wt = "4fd6sg89d7s6"
        for js in ("https://gofile.io/dist/js/config.js", "https://gofile.io/dist/js/global.js"):
            st, b = cere(js, primii=0)
            m = re.search(rb'wt["\']?\s*[:=]\s*["\']([0-9a-zA-Z]{8,})', b or b"")
            if m:
                wt = m.group(1).decode()
                break
        _gofile["wt"] = wt
    return _gofile


def verifica_gofile(url):
    cod = url.rstrip("/").split("/")[-1]
    g = gofile_acces()
    for pauza in (3, 10, 25):          # gofile limitează întrebările rapide („rateLimit”): așteptăm și mai încercăm
        time.sleep(pauza)
        st, b = cere(f"https://api.gofile.io/contents/{cod}?wt={g['wt']}&cache=true", primii=0,
                     antet={"Authorization": f"Bearer {g['token']}", "X-Website-Token": g["wt"]})
        try:
            d = json.loads(b)
        except Exception:
            return False, f"gofile nu răspunde ({st})"
        if "rateLimit" not in d.get("status", ""):
            break
    s = d.get("status", "")
    if s == "ok":
        fis = [c for c in (d.get("data", {}).get("children") or {}).values() if c.get("type") == "file"]
        if not fis:
            return False, "dosarul gofile e gol (fișierul a fost șters)"
        f = fis[0]
        mb = int(f.get("size", 0)) / 1e9
        if f.get("link"):
            st2, _ = cere(f["link"], antet={"Cookie": f"accountToken={g['token']}"})
            if st2 not in (200, 206):
                return False, f"pagina gofile există, dar fișierul nu se descarcă ({st2})"
        return True, f"gofile: {f.get('name', '?')} ({mb:.1f} GB)"
    if "rateLimit" in s:
        return None, "gofile nu lasă acum verificarea (prea multe întrebări); mai încerc mâine"
    if "notPremium" in s:
        return False, "gofile cere abonament plătit (fișierul a fost mutat în „cold storage”)"
    if "notFound" in s or "notExist" in s:
        return False, "gofile: fișierul nu mai există (șters)"
    return False, f"gofile: {s or st}"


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
                u = v.get(k)
                if u and "gofile.io" in u and v.get("expirat"):
                    continue                    # știm deja: gofile l-a mutat în „cold storage” și nu există copie
                if k == "download" and u and "gofile.io" in u and v.get("rezerva"):
                    u = (u, v["rezerva"])       # gofile expiră după câteva zile; copia din GitHub Releases rămâne
                yield v.get("title", v.get("id")), zi, k, u
            for k in ("texte", "raport"):
                if f.get(k) and fis == "videos.json":
                    yield v.get("title", v.get("id")), zi, k, f[k]


def verifica_cu_rezerva(u):
    """u e un link, sau (gofile, rezervă): dacă gofile nu mai merge, contează copia din GitHub Releases."""
    if not isinstance(u, tuple):
        return verifica(u)
    ok, det = verifica(u[0])
    if ok is not False:
        return ok, det
    ok2, det2 = verifica(u[1])
    if ok2:
        return True, f"{det}; copia de rezervă merge: {u[1]}"
    return False, f"{det}; nici copia de rezervă: {det2}"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--zile", type=int, default=14, help="câte zile în urmă (după data clipului)")
    ap.add_argument("--raport", default="")
    ap.add_argument("url", nargs="*")
    a = ap.parse_args()
    rezultate = [(t, z, k, u[0] if isinstance(u, tuple) else u) + verifica_cu_rezerva(u)
                 for t, z, k, u in linkuri(a.zile) if u]
    expirate = [v.get("title", "?")[:60] for fis in ("videos.json",) if (REPO / fis).exists()
                for v in json.loads((REPO / fis).read_text()) if v.get("expirat")
                and (v.get("zi") or v.get("date") or "") >= (date.today() - timedelta(days=a.zile)).isoformat()]
    rezultate += [("Link dat de mână", "", "link", u) + verifica(u) for u in a.url]
    rele = [r for r in rezultate if r[4] is False]
    rand = [f"| {'✅' if ok else '⚠️' if ok is None else '❌'} | {z} | {t[:60]} | {k} | {u} | {det} |" for t, z, k, u, ok, det in rezultate]
    text = (f"## Verificarea linkurilor ({sum(1 for r in rezultate if r[4])} merg, {len(rele)} nu merg, "
            f"{sum(1 for r in rezultate if r[4] is None)} neverificate)\n\n"
            "| | Zi | Clip | Ce | Link | Rezultat |\n|---|---|---|---|---|---|\n" + "\n".join(rand) + "\n")
    if expirate:
        text += ("\nℹ️ Expirate pe gofile, fără copie de rezervă (nu mai dau alarmă pentru ele): "
                 + "; ".join(expirate) + "\n")
    print(text)
    if a.raport:
        Path(a.raport).write_text(text)
    sys.exit(1 if rele else 0)


if __name__ == "__main__":
    main()
