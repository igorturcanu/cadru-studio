#!/usr/bin/env python3
"""Robotul 4K: un singur robot care face GRATUIT și poze 4K, și clipuri 4K.

Ce face, în ordine:
  1. Poze: le generează pe tema dată (tools/regizor_poze.py: FLUX gratuit, cu rezervă poze reale Pexels/Unsplash/Pixabay).
  2. Mărire: fiecare poză ajunge la 3840x2160 (vertical 2160x3840) cu Real-ESRGAN pe procesor (tools/mareste_4k.py poza).
  3. Video: din primele poze face clipuri 4K cu cameră care se apropie încet (efecte de tablou viu din tools/efecte_vii.py
     opționale, implicit doar apropiere lentă curată), recodate după regula canalului (maxrate >= 8M).
  4. Clipul tău (opțional): un clip 1080p (fișier sau link direct https) mărit la 4K (ffmpeg sau AI).
  5. Verificare: fiecare poză (mărime exactă) și fiecare clip (ffprobe: 4K, maxrate >= 8M, yuv420p); raport.json.

Tot ce iese e în --dir: poze_4k/, clipuri_4k/, raport.json. Nimic cu plată, nicio cheie în cod
(cheile generatoarelor gratuite vin din variabilele de mediu, ca la robotul foto).

Exemple:
    python3 tools/robot_4k.py --tema "lac de munte la răsărit" --poze 6 --clipuri 2 --dir iesire_4k
    python3 tools/robot_4k.py --clip clip_1080p.mp4 --metoda ai --secunde-clip 8 --dir iesire_4k
    python3 tools/robot_4k.py --poze-gata pozele_mele/ --clipuri 3 --dir iesire_4k      # pozele tale, fără generare
    python3 tools/robot_4k.py --test
"""
import argparse, ipaddress, json, os, shutil, socket, subprocess, sys, time, urllib.parse, urllib.request
from pathlib import Path

AICI = Path(__file__).resolve().parent
sys.path.insert(0, str(AICI))
import mareste_4k as m4k  # noqa: E402

POZE_EXT = (".jpg", ".jpeg", ".png", ".webp")
CHEI = ("CF_", "HF_TOKEN", "POLLINATIONS", "PEXELS", "UNSPLASH", "PIXABAY", "GEMINI", "GEMENI")


def env_fara_chei():
    """Mediul pentru ffmpeg și mărire: fără cheile generatoarelor (doar robotul foto le primește)."""
    return {k: v for k, v in os.environ.items() if not k.startswith(CHEI)}


INTERZISE = ("youtube.", "youtu.be", "tiktok.", "instagram.", "facebook.")


def log(*a):
    print(*a, file=sys.stderr, flush=True)


# ----------------------------------------------------------------------------- descărcare sigură
def _sigur(url):
    p = urllib.parse.urlparse(url)
    if p.scheme != "https" or not p.hostname or p.username or p.password:
        raise ValueError("linkul (sau o redirecționare) trebuie să fie https://… direct către fișier, fără nume/parolă")
    if any(d in p.hostname for d in INTERZISE):
        raise ValueError("nu descarc de pe YouTube/TikTok/Instagram/Facebook (drepturi de autor); dă un link direct către clipul tău")
    for info in socket.getaddrinfo(p.hostname, 443):
        _ip_public(info[4][0])


def _ip_public(adresa):
    ip = ipaddress.ip_address(adresa.split("%")[0])
    if not ip.is_global or ip.is_multicast:
        raise ValueError("linkul duce la o adresă internă; nu-l descarc")


def _ip_conectat(r):
    """După conectare, verific și adresa la care s-a legat de fapt (numele poate răspunde altfel a doua oară)."""
    if urllib.request.getproxies().get("https"):   # printr-un proxy, conexiunea e la proxy, nu la site
        return
    try:
        sock = r.fp.raw._sock
    except AttributeError:
        return
    _ip_public(sock.getpeername()[0])


class _Redir(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        _sigur(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def descarca(url, dest, limita=1 << 30):
    _sigur(url)
    op = urllib.request.build_opener(_Redir)
    req = urllib.request.Request(url, headers={"User-Agent": "cadru-studio-robot-4k"})
    n = 0
    tmp = Path(str(dest) + ".lucru")
    try:
        with op.open(req, timeout=120) as r, open(tmp, "wb") as f:
            _ip_conectat(r)
            while b := r.read(1 << 20):
                n += len(b)
                if n > limita:
                    raise ValueError(f"fișierul are peste {limita >> 20} MB")
                f.write(b)
        tmp.replace(dest)
    finally:
        tmp.unlink(missing_ok=True)
    log(f"Descărcat {n / 1048576:.1f} MB")
    return Path(dest)


# ----------------------------------------------------------------------------- pașii
def genereaza_poze(tema, n, vertical, d, stil=None):
    """Pozele de bază (1080p) prin robotul foto. Întoarce listă de (cale, credit)."""
    d.mkdir(parents=True, exist_ok=True)
    cmd = [sys.executable, str(AICI / "regizor_poze.py"), f"--tema={tema}", "--n", str(n), "--genereaza",
           "--calitate", "1080p", "--dir", str(d)]
    if vertical:
        cmd.append("--vertical")
    if stil:
        cmd += ["--stil", stil]
    log("1/4 Generez pozele:", tema)
    r = subprocess.run(cmd, timeout=2700)
    f = d / "cadre.json"
    if not f.exists():
        raise RuntimeError(f"robotul foto n-a dat nicio poză (cod {r.returncode})")
    poze = json.loads(f.read_text()).get("poze", [])
    return [(Path(p["fisier"]), p.get("credit") or p.get("generator") or "") for p in poze if Path(p["fisier"]).exists()]


def poze_din_dosar(d):
    if not Path(d).is_dir():
        raise ValueError(f"dosarul {d} nu există")
    return [(p, "poza ta") for p in sorted(Path(d).iterdir()) if p.suffix.lower() in POZE_EXT]


def mareste_poze(poze, d, vertical, metoda="ai", probleme=None):
    d.mkdir(parents=True, exist_ok=True)
    iesite = []
    sess = None
    if metoda == "ai":
        try:
            sess = m4k.model_ai()                      # o singură încărcare pentru toate pozele
        except (ImportError, OSError, SystemExit) as e:
            log(f"   ! modelul AI nu se poate încărca ({e}); pozele se măresc cu lanczos")
            metoda = "lanczos"
            if probleme is not None:
                probleme.append(f"AI indisponibil, poze mărite cu lanczos: {e}")
    for i, (p, credit) in enumerate(poze, 1):
        log(f"2/4 Măresc poza {i}/{len(poze)} la 4K ({metoda}): {p.name}")
        out = d / f"poza_{i:02d}_4k.jpg"
        try:
            r = m4k.mareste_poza(p, out, metoda, vertical=vertical, sess=sess)
        except Exception as e:                      # o poză stricată nu oprește restul, dar apare în raport
            log(f"   ! {p.name}: {e}")
            if probleme is not None:
                probleme.append(f"{p.name}: {e}")
            continue
        r["sursa"], r["credit"] = str(p), credit
        iesite.append(r)
    return iesite


def zoom_simplu(poza, out, secunde, zoom=0.06):
    """Apropiere lentă, cu pornire și oprire lină. Filtrul perspective interpolează sub-pixel,
    deci imaginea nu tremură ca la zoompan (aceeași metodă ca make_video.py)."""
    cadre = int(secunde * 30)
    z = f"(1+{zoom}*(0.5-0.5*cos(PI*on/{cadre})))"
    mx, my = f"W/2*(1-1/{z})", f"H/2*(1-1/{z})"
    vf = (f"format=yuv444p,perspective=x0='{mx}':y0='{my}':x1='W-{mx}':y1='{my}':x2='{mx}':y2='H-{my}':"
          f"x3='W-{mx}':y3='H-{my}':interpolation=cubic:eval=frame,format=yuv420p")
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-loop", "1", "-framerate", "30", "-i", str(poza), "-vf", vf,
                    "-frames:v", str(cadre), "-c:v", "libx264", "-preset", "veryfast", "-crf", "14", str(out)], check=True, env=env_fara_chei())


def clip_din_poza(poza, out, secunde, efect="", camera="apropiere"):
    """Tablou viu 4K din poză, recodat cu regula canalului. Întoarce raportul de verificare."""
    brut = out.with_name(out.stem + ".brut.mp4")
    metoda = "apropiere lentă"
    if efect:                                    # efectele desenate sunt opționale: pe pietre păsările par lipite
        try:
            import efecte_vii
            efecte_vii.aplica(efect, poza, brut, secunde=secunde, camera=camera)
            metoda = f"tablou viu ({efect})"
        except Exception as e:
            log(f"   ! tabloul viu a căzut ({e}); fac apropiere lentă simplă")
    if metoda == "apropiere lentă":
        zoom_simplu(poza, brut, secunde)
    try:
        # deja 4K: doar recodare cu maxrate (fără deband/claritate; granulație mică pentru cer)
        subprocess.run([sys.executable, str(AICI / "mareste_4k.py"), "mareste", str(brut), "-o", str(out),
                        "--claritate", "0", "--granulatie", "1", "--fara-deband"], check=True, capture_output=True, text=True,
                       env=env_fara_chei())
    except subprocess.CalledProcessError as e:
        raise RuntimeError((e.stderr or "")[-400:] or "recodarea a eșuat")
    finally:
        brut.unlink(missing_ok=True)
    r = m4k.verifica(out)
    r["metoda"], r["poza"] = metoda, str(poza)
    return r


def mareste_clip(src, out, metoda, secunde):
    cmd = [sys.executable, str(AICI / "mareste_4k.py"), "mareste", str(src), "-o", str(out), "--metoda", metoda]
    if secunde:
        cmd += ["--secunde", str(secunde)]
    r = subprocess.run(cmd, capture_output=True, text=True, env=env_fara_chei())
    sys.stderr.write(r.stderr[-2000:])
    if r.returncode:
        raise RuntimeError("mărirea clipului a eșuat: " + (r.stderr.strip().splitlines() or ["?"])[-1])
    return json.loads(r.stdout)


# ----------------------------------------------------------------------------- tot robotul
def ruleaza(a):
    d = Path(a.dir)
    d.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    rap = {"tema": a.tema, "poze": [], "clipuri": [], "clip_marit": None, "probleme": []}
    poze = []
    if a.poze_gata:
        try:
            poze = poze_din_dosar(a.poze_gata)
        except ValueError as e:
            rap["probleme"].append(str(e))
    elif a.tema and a.poze > 0:
        try:
            poze = genereaza_poze(a.tema, a.poze, a.vertical, d / "baza", a.stil)
        except Exception as e:
            rap["probleme"].append(f"poze: {e}")
    if poze:
        rap["poze"] = mareste_poze(poze, d / "poze_4k", a.vertical or None, a.metoda_poze, rap["probleme"])
        for p in rap["poze"]:
            v = m4k.verifica_poza(p["fisier"])
            p["ok"] = v["ok"]
            if not v["ok"]:
                rap["probleme"] += v["probleme"]
    for i, p in enumerate(rap["poze"][:a.clipuri], 1):
        log(f"3/4 Fac clipul 4K {i}/{min(a.clipuri, len(rap['poze']))} din {Path(p['fisier']).name} ({a.secunde:g} s)")
        out = d / "clipuri_4k" / f"clip_{i:02d}_4k.mp4"
        out.parent.mkdir(parents=True, exist_ok=True)
        try:
            r = clip_din_poza(Path(p["fisier"]), out, a.secunde, a.efect, a.camera)
            rap["clipuri"].append(r)
            if not r["ok"]:
                rap["probleme"] += [f"{out.name}: {x}" for x in r["probleme"]]
        except Exception as e:
            rap["probleme"].append(f"{out.name}: {e}")
    if a.clip:
        log("4/4 Măresc clipul tău la 4K")
        descarcat = d / "intrare.bin"
        try:
            src = Path(a.clip)
            if a.clip.startswith("https://"):
                src = descarca(a.clip, descarcat)
            out = d / "clipuri_4k" / "clipul_tau_4k.mp4"
            out.parent.mkdir(parents=True, exist_ok=True)
            rap["clip_marit"] = mareste_clip(src, out, a.metoda, a.secunde_clip)
        except Exception as e:
            rap["probleme"].append(f"clipul tău: {e}")
        finally:
            descarcat.unlink(missing_ok=True)
    rap["secunde_lucru"] = round(time.time() - t0)
    facut = len(rap["poze"]) + len(rap["clipuri"]) + (1 if rap["clip_marit"] else 0)
    bune = (sum(p.get("ok", False) for p in rap["poze"]) + sum(c["ok"] for c in rap["clipuri"])
            + (1 if rap["clip_marit"] and rap["clip_marit"]["ok"] else 0))
    rap["ok"] = facut > 0 and bune == facut
    (d / "raport.json").write_text(json.dumps(rap, ensure_ascii=False, indent=1))
    return rap


def rezumat_md(rap):
    r = ["## Robotul 4K", ""]
    if rap.get("tema"):
        r.append(f"- Tema: **{rap['tema']}**")
    r.append(f"- Poze 4K: **{sum(p.get('ok', False) for p in rap['poze'])}/{len(rap['poze'])}** "
             f"({', '.join(sorted({p['metoda'] for p in rap['poze']})) or '-'})")
    for c in rap["clipuri"]:
        r.append(f"- {Path(c['fisier']).name}: {c['latime']}x{c['inaltime']}, {c['durata']:.1f} s, maxrate {c['maxrate'] / 1e6:g}M, "
                 f"{c['metoda']} " + ("✅" if c["ok"] else "❌ " + "; ".join(c["probleme"])))
    c = rap.get("clip_marit")
    if c:
        r.append(f"- Clipul tău mărit: {c['latime']}x{c['inaltime']}, {c['durata']:.1f} s, maxrate {c['maxrate'] / 1e6:g}M "
                 + ("✅" if c["ok"] else "❌"))
    for p in rap["probleme"]:
        r.append(f"- ⚠️ {p}")
    r += ["", f"Timp: {rap['secunde_lucru'] // 60} min. Totul e mai jos, la **Artifacts** (7 zile)."]
    return "\n".join(r) + "\n"


# ----------------------------------------------------------------------------- test
def test():
    import tempfile
    from PIL import Image, ImageDraw
    os.environ["EFECTE_AI"] = "0"                  # testele nu întreabă Gemini ce vede în poză
    ok = 0
    with tempfile.TemporaryDirectory() as t:
        t = Path(t)
        (t / "mele").mkdir()
        im = Image.new("RGB", (640, 360), (40, 90, 150))
        dr = ImageDraw.Draw(im)
        for x in range(0, 640, 16):
            dr.line([(x, 0), (x + 120, 360)], fill=(230, 200, 90), width=3)
        im.save(t / "mele" / "a.jpg")
        im.transpose(Image.Transpose.ROTATE_90).save(t / "mele" / "b.png")
        (t / "mele" / "nu.txt").write_text("x")
        assert len(poze_din_dosar(t / "mele")) == 2
        ok += 1
        ns = argparse.Namespace(dir=str(t / "out"), tema=None, poze=0, poze_gata=str(t / "mele"), vertical=False, stil=None,
                                metoda_poze="lanczos", clipuri=1, secunde=1.0, efect="", camera="apropiere",
                                clip=None, metoda="ffmpeg", secunde_clip=None)
        rap = ruleaza(ns)
        dims = sorted((p["latime"], p["inaltime"]) for p in rap["poze"])
        assert dims == [(2160, 3840), (3840, 2160)], dims                  # forma pozei decide orientarea
        ok += 1
        assert all(p["ok"] for p in rap["poze"]) and len(rap["clipuri"]) == 1, rap
        c = rap["clipuri"][0]
        assert c["ok"] and c["maxrate"] >= 8_000_000 and abs(c["durata"] - 1.0) < 0.2, c
        ok += 1
        assert rap["ok"] and (t / "out" / "raport.json").exists()
        assert "Robotul 4K" in rezumat_md(rap)
        ok += 1
        assert not list((t / "out").rglob("*.lucru*")) and not list((t / "out").rglob("*.brut.mp4"))
        ok += 1
        # clipul tău: un clip 640x360 mărit la 4K
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=25", "-t", "1",
                        "-pix_fmt", "yuv420p", str(t / "c.mp4")], check=True)
        ns2 = argparse.Namespace(**{**vars(ns), "poze_gata": None, "clipuri": 0, "clip": str(t / "c.mp4"), "dir": str(t / "o2")})
        r2 = ruleaza(ns2)
        assert r2["clip_marit"]["ok"] and r2["clip_marit"]["latime"] == 3840, r2
        ok += 1
        for rau in ("http://x.ro/a.mp4", "https://www.youtube.com/watch?v=1", "https://u:p@x.ro/a.mp4", "https://127.0.0.1/a.mp4"):
            try:
                _sigur(rau)
                raise AssertionError(f"trebuia refuzat: {rau}")
            except ValueError:
                pass
        ok += 1
        # adrese care nu sunt publice (și CGNAT 100.64/10) sunt refuzate
        for rau in ("100.64.1.1", "169.254.169.254", "10.0.0.1", "::1", "fd00::1"):
            try:
                _ip_public(rau)
                raise AssertionError(f"trebuia refuzat: {rau}")
            except ValueError:
                pass
        _ip_public("8.8.8.8")
        ok += 1
        # o poză stricată apare în raport, nu doar în jurnal; un dosar lipsă dă mesaj, nu traceback
        (t / "rele").mkdir()
        (t / "rele" / "x.jpg").write_bytes(b"nu e poza")
        r4 = ruleaza(argparse.Namespace(**{**vars(ns), "poze_gata": str(t / "rele"), "clipuri": 0, "dir": str(t / "o4")}))
        assert not r4["ok"] and any("x.jpg" in p for p in r4["probleme"]), r4
        r5 = ruleaza(argparse.Namespace(**{**vars(ns), "poze_gata": str(t / "lipsa"), "clipuri": 0, "dir": str(t / "o5")}))
        assert not r5["ok"] and any("nu există" in p for p in r5["probleme"]), r5
        ok += 1
        # fără model AI (descărcare picată): trece pe lanczos și o spune
        vechi = m4k.model_ai
        def fara_retea():
            raise OSError("fără rețea")
        m4k.model_ai = fara_retea
        try:
            r6 = ruleaza(argparse.Namespace(**{**vars(ns), "metoda_poze": "ai", "clipuri": 0, "dir": str(t / "o6")}))
        finally:
            m4k.model_ai = vechi
        assert len(r6["poze"]) == 2 and all(p["metoda"] == "lanczos" for p in r6["poze"]), r6
        assert any("lanczos" in p for p in r6["probleme"]), r6
        ok += 1
        os.environ["CF_API_TOKEN"] = "x"
        assert "CF_API_TOKEN" not in env_fara_chei()
        del os.environ["CF_API_TOKEN"]
        ok += 1
        # fără nimic de făcut: raportul spune că nu e ok
        r3 = ruleaza(argparse.Namespace(**{**vars(ns), "poze_gata": None, "clipuri": 0, "dir": str(t / "o3")}))
        assert not r3["ok"]
        ok += 1
    print(f"robot_4k: {ok} verificări trecute")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--tema", help="ce poze să genereze (ex. lac de munte la răsărit)")
    ap.add_argument("--poze", type=int, default=6, help="câte poze să genereze (1-16)")
    ap.add_argument("--poze-gata", help="un dosar cu pozele tale (în loc de generare)")
    ap.add_argument("--vertical", action="store_true", help="9:16 pentru Shorts")
    ap.add_argument("--stil", help="cod de stil pentru robotul foto (ex. /papercraft)")
    ap.add_argument("--metoda-poze", choices=["ai", "lanczos"], default="ai")
    ap.add_argument("--clipuri", type=int, default=2, help="câte clipuri 4K din poze (0 = doar poze)")
    ap.add_argument("--secunde", type=float, default=15, help="lungimea fiecărui clip din poză")
    ap.add_argument("--efect", default="", help="opțional: efect de tablou viu din efecte_vii.py (auto, cascada, petale…); "
                    "gol = doar apropiere lentă, curată")
    ap.add_argument("--camera", default="apropiere", choices=["fix", "apropiere", "spirala", "orbita"])
    ap.add_argument("--clip", help="un clip al tău de mărit: fișier sau link direct https")
    ap.add_argument("--metoda", choices=["ffmpeg", "ai"], default="ffmpeg", help="metoda pentru --clip")
    ap.add_argument("--secunde-clip", type=float, help="doar primele N secunde din --clip")
    ap.add_argument("--dir", default="iesire_4k")
    ap.add_argument("--rezumat", help="scrie și un rezumat Markdown aici (pentru GitHub)")
    ap.add_argument("--test", action="store_true")
    a = ap.parse_args()
    if a.test:
        return test()
    if not (a.tema or a.poze_gata or a.clip):
        ap.error("dă --tema, --poze-gata sau --clip")
    a.poze = max(0, min(16, a.poze))
    a.clipuri = max(0, min(16, a.clipuri))
    a.secunde = max(1.0, min(60.0, a.secunde))
    for u in ("ffmpeg", "ffprobe"):
        if not shutil.which(u):
            sys.exit(f"lipsește {u}")
    rap = ruleaza(a)
    if a.rezumat:
        with open(a.rezumat, "a") as f:
            f.write(rezumat_md(rap))
    print(json.dumps({k: rap[k] for k in ("ok", "probleme", "secunde_lucru")} |
                     {"poze": len(rap["poze"]), "clipuri": len(rap["clipuri"]), "clip_marit": bool(rap["clip_marit"])},
                     ensure_ascii=False))
    sys.exit(0 if rap["ok"] else 1)


if __name__ == "__main__":
    main()
