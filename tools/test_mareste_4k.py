#!/usr/bin/env python3
"""Teste pentru tools/mareste_4k.py (mărirea gratuită la 4K) și legătura cu Fotograful.

    python3 tools/test_mareste_4k.py           # ffmpeg + verificare + Fotograf; AI doar dacă e instalat onnxruntime
"""
import importlib.util, json, subprocess, sys, tempfile
from pathlib import Path

AICI = Path(__file__).resolve().parent
sys.path.insert(0, str(AICI))
import mareste_4k as m  # noqa: E402
import fotograf  # noqa: E402

UNEALTA = [sys.executable, str(AICI / "mareste_4k.py")]
reusite = 0


def ok(cond, txt):
    global reusite
    if not cond:
        print("PICĂ:", txt)
        sys.exit(1)
    reusite += 1
    print("ok  ", txt)


def clip(cale, w, h, sec=1.0, cu_sunet=True, fps=25):
    intr = ["-f", "lavfi", "-i", f"testsrc2=size={w}x{h}:rate={fps}:duration={sec}"]
    if cu_sunet:
        intr += ["-f", "lavfi", "-i", f"sine=frequency=440:duration={sec}"]
    subprocess.run(["ffmpeg", "-y", "-v", "error", *intr, "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
                    *(["-c:a", "aac"] if cu_sunet else []), "-shortest", str(cale)], check=True)


def main():
    d = Path(tempfile.mkdtemp())

    # 1. Calcule simple
    ok(m.tinta(1920, 1080) == (3840, 2160), "16:9 -> 3840x2160")
    ok(m.tinta(1080, 1920) == (2160, 3840), "9:16 -> 2160x3840")
    ok(m.tinta(1280, 720) == (3840, 2160), "720p -> 3840x2160")
    ok(m.rata("20M") == 20_000_000 and m.rata("8000k") == 8_000_000, "rata 20M / 8000k")

    # 2. Mărire cu ffmpeg: orizontal cu sunet, vertical fără sunet
    src = d / "mic.mp4"
    clip(src, 640, 360, 1.0)
    out = d / "mic_4k.mp4"
    r = subprocess.run([*UNEALTA, "mareste", str(src), "-o", str(out)], capture_output=True, text=True)
    ok(r.returncode == 0, "mareste (ffmpeg) merge" + ("" if r.returncode == 0 else ": " + r.stderr[-300:]))
    rap = json.loads(r.stdout)
    ok(rap["ok"] and (rap["latime"], rap["inaltime"]) == (3840, 2160), "ieșirea e 3840x2160 și trece verificarea")
    ok(rap["maxrate"] == 20_000_000, "maxrate 20M scris în fișier (citit înapoi)")
    ok(rap["audio"] == "aac" and abs(rap["durata"] - 1.0) < 0.15, "sunetul rămâne, durata la fel")
    ok(not (d / "mic_4k.lucru.mp4").exists(), "fișierul de lucru e redenumit la final")

    vsrc = d / "vertical.mp4"
    clip(vsrc, 360, 640, 0.6, cu_sunet=False)
    vout = d / "vertical_4k.mp4"
    r = subprocess.run([*UNEALTA, "mareste", str(vsrc), "-o", str(vout), "--codec", "h265", "--maxrate", "10M"],
                       capture_output=True, text=True)
    ok(r.returncode == 0, "vertical fără sunet, H.265" + ("" if r.returncode == 0 else ": " + r.stderr[-300:]))
    rap = json.loads(r.stdout)
    ok((rap["latime"], rap["inaltime"]) == (2160, 3840) and rap["audio"] is None, "vertical -> 2160x3840, fără sunet inventat")
    ok(rap["maxrate"] == 10_000_000, "maxrate citit și din H.265")

    # 3. Regula de 4K: sub 8M refuză; un fișier 1080p nu trece verificarea
    r = subprocess.run([*UNEALTA, "mareste", str(src), "-o", str(d / "x.mp4"), "--maxrate", "5M"], capture_output=True, text=True)
    ok(r.returncode != 0 and "8M" in r.stderr, "refuză maxrate sub 8M")
    r = subprocess.run([*UNEALTA, "verifica", str(src)], capture_output=True, text=True)
    ok(r.returncode == 2 and "nu e 4K" in r.stdout, "verifica spune că 640x360 nu e 4K")

    # 3b. Intrări ciudate: listă de redare (nu video obișnuit) și fișier stricat, fără resturi pe disc
    lista = d / "lista.txt"
    lista.write_text("ffconcat version 1.0\nfile 'mic.mp4'\n")
    r = subprocess.run([*UNEALTA, "mareste", str(lista), "-o", str(d / "l.mp4")], capture_output=True, text=True)
    ok(r.returncode != 0, "refuză o listă de redare în loc de clip")
    stricat = d / "stricat.mp4"
    stricat.write_bytes(src.read_bytes()[:20000])
    r = subprocess.run([*UNEALTA, "mareste", str(stricat), "-o", str(d / "s.mp4")], capture_output=True, text=True)
    ok(not (d / "s.lucru.mp4").exists() and not (d / "s.mp4").exists(), "la eșec nu rămân fișiere pe jumătate")

    # 3c. Nivelul H.264 se potrivește cu 60 fps (5.2, nu 5.1)
    f60 = d / "f60.mp4"
    clip(f60, 320, 180, 0.3, cu_sunet=False, fps=60)
    r = subprocess.run([*UNEALTA, "mareste", str(f60), "-o", str(d / "f60_4k.mp4"), "--fara-verificare"], capture_output=True, text=True)
    nivel = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=level", "-of", "csv=p=0", str(d / "f60_4k.mp4")],
                           capture_output=True, text=True).stdout.strip()
    ok(r.returncode == 0 and nivel == "52", f"4K la 60 fps are nivelul 5.2 (are {nivel})")

    # 4. Claritate: mărirea noastră e cel puțin la fel de clară ca o mărire simplă
    simplu = d / "simplu.mp4"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(src), "-vf", "scale=3840:2160:flags=bilinear", "-c:v", "libx264",
                    "-preset", "ultrafast", "-crf", "16", str(simplu)], check=True)
    c_noi, c_simplu = m.claritate_cadru(m.cadru_gri(out, 0.5)), m.claritate_cadru(m.cadru_gri(simplu, 0.5))
    ok(c_noi > c_simplu, f"mai clar decât bilinear ({c_noi:.0f} > {c_simplu:.0f})")

    # 5. Foaia de comparație
    foaie = d / "foaie.png"
    r = subprocess.run([*UNEALTA, "compara", str(src), str(out), "-o", str(foaie), "--la", "0.5"], capture_output=True, text=True)
    ok(r.returncode == 0 and foaie.exists() and foaie.stat().st_size > 1000, "compara face foaia PNG")

    # 6. Fotograful primește clipuri 1080p doar când i se cere, și le marchează pentru mărire
    vechi = dict(fotograf.SURSE_CLIPURI)
    el = fotograf.element("pexels", "v77", "clip", 1920, 1080, "https://videos.pexels.com/x.mp4", "https://www.pexels.com/video/77/",
                          "Autor", "Pexels License")
    el["durata"] = 20
    try:
        fotograf.SURSE_CLIPURI.clear()
        fotograf.SURSE_CLIPURI["pexels"] = lambda q, o: [dict(el)]
        fara = fotograf.cauta(["lake"], tip="clipuri", sari_folosite=False, surse=["pexels"])
        cu = fotograf.cauta(["lake"], tip="clipuri", sari_folosite=False, surse=["pexels"], mareste_clipuri=True)
        la1080 = fotograf.cauta(["lake"], tip="clipuri", calitate="1080p", sari_folosite=False, surse=["pexels"], mareste_clipuri=True)
    finally:
        fotograf.SURSE_CLIPURI.clear()
        fotograf.SURSE_CLIPURI.update(vechi)
    ok(fara == [], "fără --mareste-clipuri, clipul 1080p e refuzat la 4K (ca înainte)")
    ok(len(cu) == 1 and cu[0].get("mareste") is True, "cu --mareste-clipuri, clipul 1080p e primit și marcat pentru mărire")
    ok(len(la1080) == 1 and not la1080[0].get("mareste"), "la calitate 1080p nu se mărește nimic")
    r0 = fotograf.dupa_marire(dict(el, fisier="x.mp4"), "x_4k.mp4")
    ok((r0["latime"], r0["inaltime"], r0["mareste"]) == (3840, 2160, False), "după mărire, dimensiunile din galerie sunt 3840x2160")
    import fabrica
    alese = fabrica.mareste_alese([{"fisier": Path("a.jpg"), "tip": "poza"}])
    ok(len(alese) == 1 and alese[0]["fisier"] == Path("a.jpg"), "fabrica nu atinge pozele și clipurile fără marcaj")

    # 7. AI (Real-ESRGAN) doar dacă e instalat onnxruntime: un cadru mic, forma și culorile
    if importlib.util.find_spec("onnxruntime") and importlib.util.find_spec("onnx"):
        import numpy as np
        sess = m.model_ai()
        cadru = np.full((40, 64, 3), (200, 120, 40), np.uint8)
        y = m.ruleaza_ai(sess, cadru, felie=16)
        ok(y.shape == (160, 256, 3), "AI: 64x40 -> 256x160 (x4), pe felii")
        ok(np.abs(y.reshape(-1, 3).mean(0) - (200, 120, 40)).max() < 12, "AI: culorile rămân aceleași")
        aout = d / "ai_4k.mp4"
        r = subprocess.run([*UNEALTA, "mareste", str(src), "--metoda", "ai", "--secunde", "0.2", "-o", str(aout)],
                           capture_output=True, text=True)
        ok(r.returncode == 0 and json.loads(r.stdout)["ok"], "AI: clip de 0,2 s iese 4K și trece verificarea"
           + ("" if r.returncode == 0 else ": " + r.stderr[-300:]))
        from PIL import Image
        Image.fromarray(np.full((36, 64, 3), (30, 140, 90), np.uint8)).save(d / "mica.png")
        rp = m.mareste_poza(d / "mica.png", d / "mica_4k.jpg", "ai", sess=sess)
        with Image.open(d / "mica_4k.jpg") as im4:
            ok(rp["metoda"] == "ai" and im4.size == (3840, 2160), "AI: o poză de 64x36 iese 3840x2160 cu Real-ESRGAN")
    else:
        print("sar peste AI (pip install onnxruntime onnx numpy)")

    print(f"\nToate cele {reusite} verificări au trecut.")


if __name__ == "__main__":
    main()
