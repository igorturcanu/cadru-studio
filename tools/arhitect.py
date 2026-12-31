#!/usr/bin/env python3
"""Robotul Arhitect: din dimensiuni, planul casei gata făcut, cu interior și exterior, plus video pentru clienți.

Îi dai mărimea casei (m² sau lungime × lățime), câte dormitoare, băi și niveluri. Robotul:
1. face planul (randare-3d/js/arhitect.js): zona de zi, zona de noapte, holul cu scara, uși, ferestre, garaj;
2. îl construiește în Planora 3D cu mobilă și curte, apoi face PLANȘA 3D: exterior din față și din spate,
   fiecare nivel izometric fără acoperiș (mobilat, cu numele și m² camerelor), planul de sus cu cote și etajele
   desfăcute — ca planurile 3D/„5D” de pe Pinterest;
3. cu --video: clipul de prezentare (zbor în jurul casei → planul → zoom pe fiecare cameră cu nume și m² →
   camera intră înăuntru → apropiere de dulap, oglindă, pat, canapea…), cu muzica robotului muzician (gratuit);
4. cu --prompturi / --ai: prompturi pentru generatoare de imagini AI (codurile /floorplan3d /cutaway
   /explodedfloors /dollhouse) și, cu --ai, poze generate gratuit (Pollinations), notate de Ochiul.

  python3 tools/arhitect.py "casă 140 mp, 3 dormitoare, 2 băi, cu etaj și garaj"
  python3 tools/arhitect.py "10x12, 3 dormitoare, acoperiș plat" --video --secunde 60
  python3 tools/arhitect.py "casă 90 mp, 2 dormitoare" --video --vertical         # 9:16 pentru Shorts/Reels
  python3 tools/arhitect.py "casă 200 mp P+1" --prompturi --ai 2
  python3 tools/arhitect.py --ghid          # când e nevoie de plan 3D într-un proiect de casă
  python3 tools/arhitect.py --test          # fără browser și fără internet

Nevoie: node + `npm i --no-save playwright && npx playwright install chromium` + ffmpeg.
Planurile sunt orientative (pentru prezentare și discuția cu clientul), nu proiect de autorizație.
"""
import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO / "tools"))

GHID = """CÂND AI NEVOIE DE PLAN 3D ÎNTR-UN PROIECT DE CASĂ
1. La prima discuție cu clientul: din m², camere și niveluri faci în câteva minute planul și planșa 3D,
   ca omul să vadă cum se împart camerele înainte să plătească un arhitect.
2. Când vinzi sau închiriezi: planul 3D mobilat arată mărimea camerelor mai bine decât pozele goale
   (anunțuri, site, Instagram). Clipul de prezentare (plan → cameră → detalii) e formatul care merge pe Pinterest/Reels.
3. La alegerea mobilei: izometricul fiecărui nivel arată dacă încap patul, dulapul, masa; în Planora muți obiectele.
4. La renovare sau mansardare: planul de acum lângă cel nou, ca să se vadă ce pereți se mută.
5. Pentru oferte (constructori, firme de mobilă, bucătării): planșa 3D + lista camerelor cu m² în aceeași imagine.
CE NU E: un plan 3D de prezentare nu înlocuiește proiectul de arhitectură și rezistență pentru autorizație
(în România: PAC/DTAC, semnat de arhitect și inginer; în Moldova: proiectul de execuție verificat).

CUM SE FACE UN PLAN BUN (regulile robotului)
- Zona de zi (living, bucătărie) spre grădină și soare; zona de noapte (dormitoare, băi) separată sau la etaj.
- Un hol scurt din care se intră în fiecare cameră; scara în hol, aceeași poziție pe toate nivelurile.
- Fiecare cameră de locuit are un perete spre afară, deci fereastră; băile mici au fereastră mică, sus.
- Dimensiuni minime folosite: dormitor ≥ 2,8 m, baie ≥ 1,8 m, bucătărie ≥ 2,4 m, living ≥ 3,4 m adâncime.
- Pereții de afară 30 cm, cei dinăuntru mai subțiri; garajul lipit de casă, cu poarta spre stradă.
- Planșa 3D: exterior față + spate, izometric (35°, fără acoperiș, pereți tăiați) pe fiecare nivel, plan de sus
  cu cote generale, etajele desfăcute, lista camerelor cu m²."""


def prompturi(plan):
    """Prompturi în engleză pentru generatoare gratuite de imagini, din planul casei."""
    import coduri_prompt as cp
    n = plan["plan"]["cerere"]
    baza = (f"modern {'two-storey' if n['niveluri'] == 2 else 'three-storey' if n['niveluri'] == 3 else 'single-storey'} family house, "
            f"{round(plan['arie'])} square meters, {n['dorm']} bedrooms, {n['bai']} bathrooms"
            + (", attached garage" if n["garaj"] else "") + ", white walls, wooden floors, green lawn")
    out = {}
    for nivel in plan["plan"]["niveluri_plan"]:
        camere = ", ".join(c["nume"] for c in nivel["camere"])
        out[f"izometric {nivel['nume']}"] = cp.construieste(f"{baza}, {nivel['nume']} level with rooms: {camere} /floorplan3d /cutaway /isometric")[0]
    if n["niveluri"] > 1:
        out["etaje desfăcute"] = cp.construieste(f"{baza} /explodedfloors /isometric")[0]
    out["exterior față"] = cp.construieste(f"{baza}, front facade with entrance, garden path /goldenhour /eyelevel")[0]
    out["casă de păpuși"] = cp.construieste(f"{baza} /dollhouse")[0]
    return out


def muzica(dest, secunde, seed):
    """Muzică gratuită de fundal, de la robotul muzician (stil calm)."""
    import compune_muzica
    compune_muzica.compune(str(dest), seed, secunde=max(20, int(secunde) + 3), stil="calm")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cerere", nargs="?", default="")
    ap.add_argument("--iesire", default="arhitect-iesire")
    ap.add_argument("--video", action="store_true")
    ap.add_argument("--secunde", type=int, default=0, help="durata clipului (0 = cât cere casa, ~1 min)")
    ap.add_argument("--vertical", action="store_true", help="9:16 (1080x1920) pentru Shorts/Reels")
    ap.add_argument("--fara-muzica", action="store_true")
    ap.add_argument("--mostre", type=int, default=6, help="calitatea planșei (1 = rapid, 12 = fin)")
    ap.add_argument("--prompturi", action="store_true")
    ap.add_argument("--ai", type=int, default=0, help="câte poze AI să genereze din prompturi (gratuit)")
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--ghid", action="store_true")
    ap.add_argument("--test", action="store_true")
    a = ap.parse_args()
    if a.ghid:
        print(GHID)
        return 0
    if a.test:
        return test()
    if not a.cerere:
        ap.error("scrie cererea, ex.: \"casă 120 mp, 3 dormitoare, 2 băi\"")
    if a.video and not shutil.which("ffmpeg"):
        print("✗ pentru --video trebuie ffmpeg (gratuit): sudo apt install ffmpeg")
        return 1
    out = Path(a.iesire).resolve()
    out.mkdir(parents=True, exist_ok=True)
    w, h = (1080, 1920) if a.vertical else (1280, 720)
    cmd = ["node", str(REPO / "randare-3d/tools/arhitect.mjs"), "--cerere", a.cerere, "--iesire", str(out),
           "--mostre", str(a.mostre), "--latime", str(w), "--inaltime", str(h)]
    if a.video:
        cmd += ["--video", "--fps", "24"] + (["--secunde", str(a.secunde)] if a.secunde else [])
    r = subprocess.run(cmd, cwd=REPO)
    if r.returncode:
        print("✗ Planora nu a reușit (vezi mesajul de mai sus).")
        return r.returncode
    plan = json.loads((out / "plan.json").read_text())
    clip = out / "prezentare.mp4"
    if a.video and clip.exists() and not a.fara_muzica and shutil.which("ffmpeg"):
        try:
            dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(clip)],
                                       capture_output=True, text=True, check=True).stdout.strip())
            wav = out / "muzica.wav"
            muzica(wav, dur, a.seed)
            final = out / "prezentare-cu-muzica.mp4"
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(clip), "-i", str(wav), "-map", "0:v", "-map", "1:a",
                            "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-af", f"afade=t=out:st={max(0, dur - 2.5):.2f}:d=2.5",
                            "-shortest", str(final)], check=True)
            print(f"✓ {final.name} (muzică: robotul muzician, stil calm)")
        except Exception as e:      # clipul fără muzică rămâne bun; spunem clar de ce nu are sunet
            print(f"⚠ muzica nu s-a putut pune ({e}); clipul fără sunet e în {clip}")
    if a.prompturi or a.ai:
        pr = prompturi(plan)
        (out / "prompturi.txt").write_text("\n\n".join(f"[{k}]\n{v}" for k, v in pr.items()))
        print(f"✓ prompturi.txt ({len(pr)} prompturi pentru generatoare de imagini)")
        if a.ai:
            genereaza_ai(pr, out, a.ai, a.seed)
    print(f"\nGata în {out}")
    return 0


def genereaza_ai(pr, out, n, seed):
    """Poze AI gratuite din prompturi (Pollinations sau cheile gratuite din regizor_poze), notate de Ochiul."""
    import io
    import regizor_poze as rp
    from PIL import Image
    gen = rp.generatoare()
    if not gen:
        print("⚠ niciun generator gratuit disponibil")
        return
    for i, (nume, p) in enumerate(list(pr.items())[:n]):
        for gnume, f in gen:
            try:
                date = f(p, 1344, 768, seed + i)
                im = Image.open(io.BytesIO(date)).convert("RGB")
                im, an, facut, nota = rp.ochiul(im)
                dest = out / f"ai-{i + 1}-{nume.replace(' ', '-')}.jpg"
                im.save(dest, quality=92)
                print(f"✓ {dest.name} ({gnume}, nota Ochiului {nota})")
                break
            except Exception as e:
                print(f"  {gnume}: {e}")


def test():
    import coduri_prompt as cp
    for c in ("/floorplan3d", "/cutaway", "/explodedfloors", "/dollhouse"):
        assert c in cp.CODURI, c
    plan = {"arie": 150, "plan": {"cerere": {"niveluri": 2, "dorm": 3, "bai": 2, "garaj": True},
                                  "niveluri_plan": [{"nume": "Parter", "camere": [{"nume": "Living"}, {"nume": "Bucătărie"}]},
                                                    {"nume": "Etaj 1", "camere": [{"nume": "Dormitor matrimonial"}]}]}}
    pr = prompturi(plan)
    assert "izometric Parter" in pr and "etaje desfăcute" in pr and "roof removed" in pr["izometric Parter"], pr
    assert "Living" in pr["izometric Parter"] and "attached garage" in pr["exterior față"]
    assert "PAC/DTAC" in GHID
    if shutil.which("node"):
        js = ("import('" + (REPO / "randare-3d/js/arhitect.js").as_uri() + "').then(m => { const p = m.planCasa('casă 150 mp, 3 dormitoare, cu etaj și garaj');"
              " const s = ['120 mp, 4 dormitoare, 2 băi', '100 mp, 3 dormitoare, 3 băi', 'casă fără garaj'].map(c => m.planCasa(c));"
              " console.log(JSON.stringify({n: p.niveluri, g: !!p.garaj, v: m.verificaPlan(p), s: s[0].stramte.length + s[1].stramte.length, fg: !!s[2].garaj})); })")
        r = subprocess.run(["node", "--input-type=module", "-e", js], capture_output=True, text=True, check=True)
        d = json.loads(r.stdout)
        assert d == {"n": 2, "g": True, "v": [], "s": 0, "fg": False}, d
    print("TEST OK: coduri, prompturi, ghid" + (", planul din arhitect.js" if shutil.which("node") else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
