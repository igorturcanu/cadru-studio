#!/usr/bin/env python3
"""
descoperiri.py - robotul „Descoperiri GitHub”: o dată pe săptămână se uită pe GitHub în locul lui Igor
și scrie o dare de seamă în română (issue „🔭 Descoperiri GitHub …”).

Ce citește (doar date publice, cu tokenul gratuit al robotului GitHub Actions):
  1. oamenii pe care îi urmărește Igor: ce depozite au publicat sau actualizat și ce au marcat cu stea
     în ultimele `zile` zile (ca fluxul din Home / Explore din aplicația GitHub);
  2. versiunile noi (Releases) ale depozitelor cărora Igor le-a pus stea;
  3. „nou și popular” pe GitHub (Explore nu are API: căutăm depozitele noi cu multe stele)
     și temele din descoperiri.json (video, voce, muzică, three.js, agenți AI…).
Apoi Gemini (gratuit, dacă există GEMINI_API_KEY) compară totul cu proiectele lui Igor din descoperiri.json
și spune ce se poate folosi, cum, idei de proiecte noi și sugestii. Fără cheie: potrivire după cuvinte cheie.

  python3 tools/descoperiri.py --raport raport.md            # date reale (GITHUB_TOKEN în mediu)
  python3 tools/descoperiri.py --test --raport /tmp/r.md     # date de probă, fără internet
"""
import argparse
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
SETARI = REPO / "descoperiri.json"
API = "https://api.github.com"
APELURI = {"n": 0}
PAUZA_CAUTARE = 2.2


def log(*a):
    print(*a, file=sys.stderr, flush=True)


# ----------------------------------------------------------------------------
# GitHub
# ----------------------------------------------------------------------------
def gh(cale, accept="application/vnd.github+json", incercari=3):
    """Un GET la API-ul GitHub. Întoarce JSON sau None (404); ridică eroare la altceva."""
    url = cale if cale.startswith("http") else API + cale
    antet = {"Accept": accept, "User-Agent": "cadru-studio-descoperiri", "X-GitHub-Api-Version": "2022-11-28"}
    tok = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")
    if tok:
        antet["Authorization"] = f"Bearer {tok}"
    for i in range(incercari):
        APELURI["n"] += 1
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=antet), timeout=30) as r:
                return json.loads(r.read().decode())
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            ramase = e.headers.get("X-RateLimit-Remaining")
            if e.code in (403, 429) and i < incercari - 1:
                asteapta = 60 if ramase == "0" or e.code == 429 else 10
                log(f"   limită GitHub ({e.code}) la {cale[:80]}; aștept {asteapta}s")
                time.sleep(asteapta)
                continue
            if e.code >= 500 and i < incercari - 1:
                time.sleep(5)
                continue
            raise RuntimeError(f"GitHub {e.code} la {cale[:120]}: {e.read()[:200]!r}") from e
        except (urllib.error.URLError, TimeoutError) as e:
            if i < incercari - 1:
                time.sleep(5)
                continue
            raise RuntimeError(f"GitHub nu răspunde la {cale[:120]}: {e}") from e
    return None


def data(s):
    return datetime.fromisoformat(s.replace("Z", "+00:00")) if s else None


def depozit(r, motiv, cine=""):
    """Păstrăm doar ce trebuie pentru raport și pentru Gemini."""
    lic = (r.get("license") or {}).get("spdx_id") or ""
    return {
        "nume": r["full_name"], "url": r["html_url"], "descriere": (r.get("description") or "")[:300],
        "stele": r.get("stargazers_count", 0), "limbaj": r.get("language") or "", "teme": (r.get("topics") or [])[:8],
        "licenta": "" if lic == "NOASSERTION" else lic, "actualizat": (r.get("pushed_at") or "")[:10],
        "creat": (r.get("created_at") or "")[:10], "fork": bool(r.get("fork")), "arhivat": bool(r.get("archived")),
        "motive": [motiv], "cine": [cine] if cine else [],
    }


def colecteaza(user, s, acum, avert):
    """Adună tot ce s-a întâmplat în ultimele s['zile'] zile. Întoarce (date, avertismente)."""
    prag = acum - timedelta(days=s["zile"])
    zi = prag.date().isoformat()
    cand = {}

    def adauga(r, motiv, cine=""):
        d = depozit(r, motiv, cine)
        if d["nume"].lower().startswith(user.lower() + "/"):
            return                          # depozitele lui Igor nu sunt „descoperiri”
        if d["nume"] in cand:
            v = cand[d["nume"]]
            if motiv not in v["motive"]:
                v["motive"].append(motiv)
            if cine and cine not in v["cine"]:
                v["cine"].append(cine)
        else:
            cand[d["nume"]] = d

    # 0. proiectele lui Igor (pentru comparație)
    ale_lui = []
    try:
        for r in gh(f"/users/{user}/repos?per_page=100&sort=pushed") or []:
            if not r.get("fork"):
                ale_lui.append({"nume": r["name"], "descriere": (r.get("description") or "")[:200]})
    except RuntimeError as e:
        avert.append(f"Nu am putut citi depozitele tale: {e}")

    # 1. oamenii urmăriți
    urmariti, activitate = [], []
    try:
        urmariti = [u["login"] for u in (gh(f"/users/{user}/following?per_page=100") or [])][: s["max_urmariti"]]
    except RuntimeError as e:
        avert.append(f"Nu am putut citi lista celor pe care îi urmărești: {e}")
    for login in urmariti:
        a = {"login": login, "publicate": [], "stele": []}
        try:
            for r in gh(f"/users/{login}/repos?per_page=15&sort=pushed") or []:
                if r.get("fork") or not r.get("pushed_at") or data(r["pushed_at"]) < prag:
                    continue
                nou = data(r["created_at"]) >= prag
                adauga(r, "publicat de cineva urmărit" if nou else "actualizat de cineva urmărit", login)
                a["publicate"].append((r["full_name"], "nou" if nou else "actualizat"))
            for st in gh(f"/users/{login}/starred?per_page=30&sort=created",
                         accept="application/vnd.github.star+json") or []:
                if not st.get("starred_at") or data(st["starred_at"]) < prag:
                    break                   # sunt în ordinea stelelor, de la cea mai nouă
                adauga(st["repo"], "stea de la cineva urmărit", login)
                a["stele"].append(st["repo"]["full_name"])
        except RuntimeError as e:
            avert.append(f"{login}: {e}")
        if a["publicate"] or a["stele"]:
            activitate.append(a)

    # 2. versiuni noi ale depozitelor cu stea de la Igor
    versiuni = []
    try:
        stele = gh(f"/users/{user}/starred?per_page={min(100, s['max_stele_proprii'])}&sort=updated") or []
    except RuntimeError as e:
        stele = []
        avert.append(f"Nu am putut citi stelele tale: {e}")
    for r in stele[: s["max_stele_proprii"]]:
        if not r.get("pushed_at") or data(r["pushed_at"]) < prag:
            continue                        # fără cod nou, sigur fără versiune nouă
        try:
            rel = gh(f"/repos/{r['full_name']}/releases/latest")
        except RuntimeError as e:
            avert.append(f"versiuni {r['full_name']}: {e}")
            continue
        if rel and rel.get("published_at") and data(rel["published_at"]) >= prag:
            versiuni.append({"repo": r["full_name"], "versiune": rel.get("tag_name") or rel.get("name") or "",
                             "url": rel.get("html_url", r["html_url"]), "data": rel["published_at"][:10],
                             "note": re.sub(r"\s+", " ", rel.get("body") or "")[:400]})
            adauga(r, "versiune nouă la o stea de-a ta")

    # 3. nou și popular + temele
    cautari = [{"tema": "Nou și popular pe GitHub", "q": f"created:>={zi} stars:>=50"}]
    luna = (acum - timedelta(days=30)).date().isoformat()
    cautari += [{"tema": c["tema"], "q": f"{c['q']} created:>={luna} stars:>=15"} for c in s["cautari"]]
    popular = {}
    for c in cautari:
        q = urllib.parse.quote(c["q"])
        try:
            rez = gh(f"/search/repositories?q={q}&sort=stars&order=desc&per_page=8") or {}
        except RuntimeError as e:
            avert.append(f"căutarea „{c['tema']}”: {e}")
            continue
        nume = []
        for r in rez.get("items", []):
            if r.get("archived"):
                continue
            adauga(r, c["tema"])
            nume.append(r["full_name"])
        popular[c["tema"]] = nume
        if PAUZA_CAUTARE:
            time.sleep(PAUZA_CAUTARE)       # căutarea are limita de 30 de cereri pe minut

    return {"user": user, "de_la": zi, "pana_la": acum.date().isoformat(), "urmariti": urmariti,
            "activitate": activitate, "versiuni": versiuni, "popular": popular,
            "candidati": cand, "ale_lui": ale_lui}


# ----------------------------------------------------------------------------
# Potrivire cu proiectele lui Igor
# ----------------------------------------------------------------------------
def text_depozit(d):
    return " ".join([d["nume"], d["descriere"], " ".join(d["teme"])]).lower()


def avertismente_depozit(d, s):
    t = text_depozit(d)
    note = [a["nota"] for a in s["atentie"] if any(c in t for c in a["cuvinte"])]
    if not d["licenta"]:
        note.append("fără licență declarată: doar idei, nu cod copiat")
    return note


def potrivire_simpla(date, s):
    """Fără Gemini: fiecare depozit merge la proiectul cu cele mai multe cuvinte cheie comune."""
    rez = []
    for d in date["candidati"].values():
        t = text_depozit(d)
        scor, proiect = 0, None
        for p in s["proiecte"]:
            n = sum(1 for c in p["cuvinte"] if re.search(r"(?<![a-z])" + re.escape(c.lower()), t))
            if n > scor:
                scor, proiect = n, p["nume"]
        if proiect:
            scor += min(len(d["motive"]), 3) + (1 if d["cine"] else 0)
            rez.append({"repo": d["nume"], "proiect": proiect, "scor": scor,
                        "ce_este": d["descriere"] or "(fără descriere)",
                        "cum_folosim": f"de citit README-ul și de văzut dacă ajută la {proiect}",
                        "efort": "?"})
    rez.sort(key=lambda x: (-x["scor"], -date["candidati"][x["repo"]]["stele"]))
    return {"rezumat": "", "potriviri": rez[:15], "idei_noi": [], "sugestii": []}


def potrivire_gemini(date, s):
    if not os.environ.get("GEMINI_API_KEY"):
        return None, "fără GEMINI_API_KEY: potrivire după cuvinte cheie"
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    try:
        import fabrica
        lista = sorted(date["candidati"].values(), key=lambda d: (-len(d["motive"]) - len(d["cine"]), -d["stele"]))[:80]
        scurt = [{k: d[k] for k in ("nume", "descriere", "stele", "limbaj", "teme", "licenta", "creat", "motive", "cine")}
                 for d in lista]
        proiecte = [{"nume": p["nume"], "despre": p["despre"]} for p in s["proiecte"]]
        prompt = f"""Ești cercetătorul lui Igor. Igor e creator de conținut (canalul YouTube „Sounds and Dreamscapes”, muzică
relaxantă) și își construiește singur aplicații web gratuite. Răspunzi DOAR în română, simplu, pentru un om care nu e programator.

Proiectele lui Igor:
{json.dumps(proiecte, ensure_ascii=False)}
Depozitele lui de pe GitHub: {json.dumps(date["ale_lui"][:40], ensure_ascii=False)}

Depozitele găsite săptămâna aceasta (de la oamenii pe care îi urmărește, versiuni noi, nou și popular):
{json.dumps(scurt, ensure_ascii=False)}

Reguli: doar variante gratuite (nimic cu plată); nu descărcăm clipuri de pe YouTube/TikTok (drepturi de autor);
fără material de sărbători. Alege DOAR depozite din lista de mai sus (scrie „repo” exact ca în câmpul „nume”).
Întoarce JSON:
{{"rezumat": "2-3 propoziții: ce e mai important săptămâna asta",
 "potriviri": [{{"repo": "...", "proiect": "unul din proiectele lui Igor", "ce_este": "o propoziție",
   "cum_folosim": "concret, ce funcție nouă sau ce îmbunătățire aduce și cum", "efort": "mic|mediu|mare"}}],
 "idei_noi": [{{"titlu": "...", "de_ce": "ce ar face și de ce i-ar folosi lui Igor", "din_repo": ["..."]}}],
 "sugestii": ["2-5 sugestii de îmbunătățire pentru proiectele lui, inspirate de ce s-a găsit"]}}
Cel mult 12 potriviri (cele mai utile primele) și 3-5 idei noi. Dacă un depozit nu ajută, nu-l pune."""
        r = fabrica.cere_json(fabrica.gemini(), prompt, incercari=2)
    except Exception as e:      # orice problemă cu Gemini: raportul tot iese, cu potrivirea simplă
        return None, f"Gemini nu a mers ({str(e)[:200]}): potrivire după cuvinte cheie"
    if not isinstance(r, dict):
        return None, "Gemini a dat un răspuns fără formă: potrivire după cuvinte cheie"
    bune = [p for p in r.get("potriviri") or [] if isinstance(p, dict) and p.get("repo") in date["candidati"]]
    scoase = len(r.get("potriviri") or []) - len(bune)
    r["potriviri"] = bune[:12]
    for i in r.get("idei_noi") or []:
        if isinstance(i, dict):
            i["din_repo"] = [x for x in i.get("din_repo") or [] if x in date["candidati"]]
    r["idei_noi"] = [i for i in r.get("idei_noi") or [] if isinstance(i, dict) and i.get("titlu")]
    r["sugestii"] = [x for x in r.get("sugestii") or [] if isinstance(x, str)]
    motiv = "Gemini" + (f" ({scoase} depozite inventate, scoase)" if scoase else "")
    return r, motiv


# ----------------------------------------------------------------------------
# Raportul
# ----------------------------------------------------------------------------
def leg(nume, date):
    d = date["candidati"].get(nume)
    return f"[{nume}]({d['url'] if d else 'https://github.com/' + nume})"


def info(d):
    bucati = [f"⭐ {d['stele']:,}".replace(",", ".")]
    if d["limbaj"]:
        bucati.append(d["limbaj"])
    bucati.append(f"licență {d['licenta']}" if d["licenta"] else "fără licență")
    return " · ".join(bucati)


def scrie_raport(date, analiza, motiv, s, avert):
    L = [f"# 🔭 Descoperiri GitHub · {date['de_la']} → {date['pana_la']}", ""]
    L.append(f"_Robotul s-a uitat la {len(date['urmariti'])} oameni pe care îi urmărești, la versiunile noi ale "
             f"stelelor tale și la ce e nou pe GitHub. Analiza: {motiv}._")
    L.append("")
    if analiza.get("rezumat"):
        L += ["## Pe scurt", "", analiza["rezumat"], ""]

    L += ["## 1. Ce se poate folosi în proiectele tale", ""]
    if analiza["potriviri"]:
        for i, p in enumerate(analiza["potriviri"], 1):
            d = date["candidati"][p["repo"]]
            L.append(f"**{i}. {leg(p['repo'], date)}** → **{p.get('proiect', '?')}** "
                     f"(efort {p.get('efort', '?')}; {info(d)})")
            L.append(f"- Ce este: {p.get('ce_este') or d['descriere']}")
            L.append(f"- Cum îl folosim: {p.get('cum_folosim', '')}")
            L.append(f"- De unde: {', '.join(d['motive'][:3])}" + (f" ({', '.join(d['cine'][:4])})" if d["cine"] else ""))
            for n in avertismente_depozit(d, s):
                L.append(f"- ⚠️ {n}")
            L.append("")
    else:
        L += ["Săptămâna aceasta nu am găsit nimic care să se potrivească clar cu proiectele tale.", ""]

    L += ["## 2. Idei de proiecte noi", ""]
    if analiza["idei_noi"]:
        for i in analiza["idei_noi"]:
            surse = ", ".join(leg(x, date) for x in i.get("din_repo", []))
            L.append(f"- **{i['titlu']}**: {i.get('de_ce', '')}" + (f" (din {surse})" if surse else ""))
        L.append("")
    else:
        L += ["_(Ideile noi le scrie Gemini; fără cheie, robotul dă doar potrivirile de mai sus.)_", ""]

    L += ["## 3. Ce au făcut oamenii pe care îi urmărești", ""]
    if not date["urmariti"]:
        L += ["Încă nu urmărești pe nimeni pe GitHub, așa că partea aceasta e goală. Apasă **Follow** pe profilul "
              "autorilor care îți plac (de exemplu cei de mai sus) și robotul îi va urmări săptămânal.", ""]
    elif not date["activitate"]:
        L += ["Nimeni dintre cei urmăriți n-a publicat sau n-a marcat cu stea ceva public săptămâna aceasta.", ""]
    for a in date["activitate"]:
        L.append(f"**[{a['login']}](https://github.com/{a['login']})**")
        for nume, fel in a["publicate"][:6]:
            L.append(f"- {'a publicat' if fel == 'nou' else 'a lucrat la'} {leg(nume, date)}: "
                     f"{date['candidati'].get(nume, {}).get('descriere', '')[:140]}")
        for nume in a["stele"][:8]:
            d = date["candidati"].get(nume)
            L.append(f"- ⭐ a pus stea la {leg(nume, date)}" + (f": {d['descriere'][:140]}" if d else ""))
        L.append("")

    L += ["## 4. Versiuni noi la depozitele cu stea de la tine", ""]
    if date["versiuni"]:
        for v in date["versiuni"]:
            L.append(f"- [{v['repo']} {v['versiune']}]({v['url']}) ({v['data']}): {v['note'][:200]}")
        L.append("")
    else:
        L += ["Nicio versiune nouă săptămâna aceasta.", ""]

    L += ["## 5. Nou și popular pe GitHub (în locul paginii Explore)", ""]
    for tema, nume in date["popular"].items():
        if nume:
            L.append(f"**{tema}:** " + ", ".join(f"{leg(n, date)} (⭐ {date['candidati'][n]['stele']})" for n in nume[:6]))
            L.append("")

    if analiza["sugestii"]:
        L += ["## 6. Sugestii de îmbunătățire", ""] + [f"- {x}" for x in analiza["sugestii"]] + [""]

    L += ["---", "_Reguli: doar unelte gratuite; înainte să instalăm ceva, Claude îl verifică cu agentul de "
          "securitate (repo-pruefer); temele și proiectele se schimbă în `descoperiri.json`. "
          "Ca să pornești robotul acum: un issue nou cu titlul „Descoperiri GitHub”._"]
    if avert:
        L += ["", "<details><summary>Ce n-a mers la citire</summary>", ""] + [f"- {a}" for a in avert[:20]] + ["", "</details>"]
    text = "\n".join(L) + "\n"
    if len(text) > 60000:               # un issue GitHub primește cel mult 65.536 de caractere
        text = text[:60000].rsplit("\n", 1)[0] + "\n\n_(Raportul era prea lung; restul e în fișierul rulării, „descoperiri”.)_\n"
    return text


# ----------------------------------------------------------------------------
# Date de probă (pentru --test, fără internet)
# ----------------------------------------------------------------------------
def date_proba(acum):
    def r(nume, desc, stele, teme=(), lic="MIT", zile_creat=3, zile_push=1, limbaj="Python"):
        return {"full_name": nume, "html_url": f"https://github.com/{nume}", "description": desc,
                "stargazers_count": stele, "language": limbaj, "topics": list(teme),
                "license": {"spdx_id": lic} if lic else None, "fork": False, "archived": False,
                "created_at": (acum - timedelta(days=zile_creat)).isoformat(),
                "pushed_at": (acum - timedelta(days=zile_push)).isoformat()}
    iso = lambda z: (acum - timedelta(days=z)).isoformat()  # noqa: E731
    luna = r("miqdadbadjuber/luna", "Local-first video downloader and AI clipper for YouTube, Reels, and TikTok.", 477,
             ["video", "ai", "clipper"], zile_creat=40)
    tts = r("ana/ro-tts", "Romanian text-to-speech that runs in the browser", 320, ["tts", "text-to-speech"])
    plan = r("bob/house3d", "Floor plan editor with three.js and WebGL", 900, ["threejs", "floor-plan"], limbaj="JavaScript")
    vechi = r("bob/vechi", "Old thing", 5, zile_creat=400, zile_push=60)
    return {
        "/users/igorturcanu/repos": [{"name": "cadru-studio", "description": "Studio video", "fork": False}],
        "/users/igorturcanu/following": [{"login": "miqdadbadjuber"}, {"login": "bob"}],
        "/users/miqdadbadjuber/repos": [],
        "/users/miqdadbadjuber/starred": [{"starred_at": iso(8 - 7.5), "repo": luna},
                                          {"starred_at": iso(30), "repo": vechi}],
        "/users/bob/repos": [plan, vechi],
        "/users/bob/starred": [],
        "/users/igorturcanu/starred": [r("mrdoob/three.js", "JavaScript 3D library", 110000, ["3d"], zile_creat=4000,
                                         limbaj="JavaScript")],
        "/repos/mrdoob/three.js/releases/latest": {"tag_name": "r190", "html_url": "https://github.com/mrdoob/three.js/releases/r190",
                                                   "published_at": iso(2), "body": "WebGPU improvements"},
        "/search/repositories": {"items": [tts, r("x/no-licence", "Ambient sleep music generator", 60, ["music"], lic=None)]},
    }


def gh_proba(fals):
    def f(cale, accept=None, incercari=1):
        APELURI["n"] += 1
        return fals.get(urllib.parse.urlparse(cale).path)
    return f


def main(argv=None):
    ap = argparse.ArgumentParser(description="Robotul Descoperiri GitHub")
    ap.add_argument("--user", default=os.environ.get("GITHUB_REPOSITORY_OWNER") or "igorturcanu")
    ap.add_argument("--zile", type=int, default=None, help="câte zile în urmă (implicit din descoperiri.json)")
    ap.add_argument("--raport", default="raport-descoperiri.md")
    ap.add_argument("--date", default="", help="salvează și datele brute (JSON), pentru verificare")
    ap.add_argument("--fara-ai", action="store_true", help="fără Gemini, potrivire după cuvinte cheie")
    ap.add_argument("--test", action="store_true", help="date de probă, fără internet și fără Gemini")
    a = ap.parse_args(argv)

    s = json.loads(SETARI.read_text(encoding="utf-8"))
    if a.zile:
        s["zile"] = a.zile
    acum = datetime.now(timezone.utc)
    if a.test:
        global gh, PAUZA_CAUTARE
        gh, PAUZA_CAUTARE = gh_proba(date_proba(acum)), 0
    avert = []
    date = colecteaza(a.user, s, acum, avert)
    log(f"   {len(date['candidati'])} depozite găsite, {APELURI['n']} cereri la GitHub, {len(avert)} avertismente")
    analiza, motiv = (None, "potrivire după cuvinte cheie (fără AI)") if (a.fara_ai or a.test) else potrivire_gemini(date, s)
    if analiza is None:
        if "Gemini" in motiv:
            avert.append(motiv)
        analiza = potrivire_simpla(date, s)
    Path(a.raport).write_text(scrie_raport(date, analiza, motiv, s, avert), encoding="utf-8")
    if a.date:
        Path(a.date).write_text(json.dumps({"date": date, "analiza": analiza}, ensure_ascii=False, indent=1), encoding="utf-8")
    log(f"   raportul: {a.raport}")
    if not date["candidati"] and avert:
        return 1                    # n-a putut citi nimic: roșu, ca să se vadă
    return 0


if __name__ == "__main__":
    sys.exit(main())
