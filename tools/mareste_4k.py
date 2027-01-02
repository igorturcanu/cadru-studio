#!/usr/bin/env python3
"""Mărește gratuit clipuri 1080p (sau mai mici) la 4K, pentru videourile lungi de relaxare și Shorts.

Două metode, amândouă gratuite, fără cont și fără cheie:
  ffmpeg  (implicit) rapidă: lanczos + claritate adaptivă (cas) + deband pentru cer și apă + granulație fină.
          Merge pe orice calculator, aproape în timp real. Nu inventează detalii, doar le păstrează curate.
  ai      Real-ESRGAN General x4v3 (licență BSD-3, rulează local cu onnxruntime, pe procesor).
          Refă texturi (frunze, piatră, valuri). Pe procesor e lentă: potrivită pentru clipuri scurte
          care apoi se pun în buclă (fabrica, ai_video_4k.py loop), nu pentru 3 ore întregi.

Regula canalului: 4K înseamnă 3840x2160 (vertical 2160x3840) cu maxrate >= 8M. Unealta refuză mai puțin.

Exemple:
    python3 tools/mareste_4k.py mareste clip_1080p.mp4 -o clip_4k.mp4
    python3 tools/mareste_4k.py mareste clip.mp4 --metoda ai -o clip_4k_ai.mp4            # AI pe rezoluția clipului (cel mai clar, lent)
    python3 tools/mareste_4k.py mareste clip.mp4 --metoda ai --ai-viteza rapid -o r.mp4   # AI din 960x540 (de ~3x mai rapid, mai puțin clar)
    python3 tools/mareste_4k.py verifica clip_4k.mp4                                        # rezoluție, maxrate, claritate (ffprobe)
    python3 tools/mareste_4k.py compara clip.mp4 clip_4k.mp4 clip_4k_ai.mp4 -o foaie.png     # aceeași bucată, una lângă alta
    python3 tools/mareste_4k.py poza poza.jpg -o poza_4k.jpg                                 # o poză la 3840x2160 (AI dacă e instalat)

Pentru --metoda ai: pip install onnxruntime onnx numpy (modelul, ~4,5 MB, se descarcă o dată și se verifică prin sha256).
"""
import argparse, hashlib, json, os, re, shutil, subprocess, sys, tempfile, time, urllib.request, zipfile
from pathlib import Path

MODEL_URL = ("https://qaihub-public-assets.s3.us-west-2.amazonaws.com/qai-hub-models/models/"
             "real_esrgan_general_x4v3/releases/v0.70.0/real_esrgan_general_x4v3-onnx-float.zip")
MODEL_SHA256 = "b9201fd659b77335fcd746bde63d30a989c86a6f479744127a7678df806682c5"
MODEL_ONNX = "real_esrgan_general_x4v3-onnx-float/real_esrgan_general_x4v3_onnx/real_esrgan_general_x4v3.onnx"
CACHE = Path(os.environ.get("CADRU_CACHE", Path.home() / ".cache" / "cadru-studio")) / "real-esrgan"
MAXRATE_MIN = 8_000_000          # regula lui Igor pentru 4K
LATURA_4K = 3840
FORMATE_VIDEO = ("mov", "mp4", "m4a", "3gp", "matroska", "webm", "avi")   # nume de format ffprobe primite (fără liste HLS/concat)


def log(*a):
    print(*a, file=sys.stderr, flush=True)


def die(msg):
    log("Eroare: " + msg)
    sys.exit(1)


def rata(txt):
    """'20M' -> 20000000, '8000k' -> 8000000."""
    m = re.fullmatch(r"\s*(\d+(?:\.\d+)?)\s*([kKmM]?)\s*", str(txt))
    if not m:
        die(f"rată necunoscută: {txt} (ex. 8M, 20M, 12000k)")
    return int(float(m.group(1)) * {"": 1, "k": 1e3, "m": 1e6}[m.group(2).lower()])


# ----------------------------------------------------------------------------
# ffprobe
# ----------------------------------------------------------------------------
def sonda(f):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(f)],
                       capture_output=True, text=True)
    if r.returncode != 0:
        die(f"ffprobe nu poate citi {f}: {r.stderr.strip()[:300]}")
    d = json.loads(r.stdout)
    fmt = d.get("format", {})
    v = next((s for s in d.get("streams", []) if s.get("codec_type") == "video"), None)
    if not v:
        die(f"{f} nu are imagine video")
    a = next((s for s in d.get("streams", []) if s.get("codec_type") == "audio"), None)
    fr = v.get("avg_frame_rate") or ""
    if not fr or fr.startswith("0/"):                  # unele fluxuri dau „0/0”
        fr = v.get("r_frame_rate") or "30/1"
    num, _, den = fr.partition("/")
    fps = float(num) / float(den or 1) if float(den or 1) else 30.0
    return {"latime": int(v["width"]), "inaltime": int(v["height"]), "codec": v.get("codec_name"),
            "pix_fmt": v.get("pix_fmt"), "fps": round(fps, 3), "fps_txt": fr, "format": fmt.get("format_name", ""),
            "durata": float(fmt.get("duration") or v.get("duration") or 0),
            "bitrate": int(fmt.get("bit_rate") or v.get("bit_rate") or 0),
            "marime": int(fmt.get("size") or 0), "audio": a.get("codec_name") if a else None}


def tinta(lat, ina):
    """Latura lungă devine 3840 (16:9 -> 3840x2160, 9:16 -> 2160x3840), cu laturi pare."""
    if lat >= ina:
        return LATURA_4K, int(round(LATURA_4K * ina / lat / 2)) * 2
    return int(round(LATURA_4K * lat / ina / 2)) * 2, LATURA_4K


def maxrate_din_fisier(f):
    """x264/x265 își scriu setările în fișier (vbv_maxrate=... în kbps). Întoarce bps sau None."""
    with open(f, "rb") as fh:
        cap = fh.read(8 << 20)
    m = re.search(rb"vbv[-_]maxrate=(\d+)", cap)
    return int(m.group(1)) * 1000 if m else None


# ----------------------------------------------------------------------------
# Filtrele ffmpeg (partea comună a ambelor metode)
# ----------------------------------------------------------------------------
def finisaj(claritate, granulatie):
    """Claritate adaptivă (cas: ascute doar unde e nevoie, fără aure) + granulație fină care ascunde benzile pe cer."""
    f = []
    if claritate > 0:
        f.append(f"cas=strength={min(claritate, 1.0):.2f}")
    if granulatie > 0:
        f.append(f"noise=c0s={granulatie:g}:c0f=t+u")   # doar pe luminanță, se schimbă la fiecare cadru (ca filmul)
    return f


def codare(maxrate, crf, codec):
    if maxrate < MAXRATE_MIN:
        die(f"maxrate {maxrate / 1e6:g}M e sub regula de 4K (minim 8M)")
    buf = str(maxrate * 2)
    if codec == "h265":
        return ["-c:v", "libx265", "-preset", "medium", "-crf", str(crf), "-tag:v", "hvc1",
                "-x265-params", f"vbv-maxrate={maxrate // 1000}:vbv-bufsize={maxrate * 2 // 1000}:log-level=error"]
    return ["-c:v", "libx264", "-preset", "slow", "-crf", str(crf), "-maxrate", str(maxrate), "-bufsize", buf,
            "-profile:v", "high"]          # nivelul îl alege x264 (5.1 la 30 fps, 5.2 la 50/60 fps)


def audio_args(info, idx):
    if not info["audio"]:
        return ["-an"]
    if info["audio"] == "aac":
        return ["-map", f"{idx}:a:0?", "-c:a", "copy"]
    return ["-map", f"{idx}:a:0?", "-c:a", "aac", "-b:a", "256k"]


def mareste_ffmpeg(src, out, info, a):
    W, H = tinta(info["latime"], info["inaltime"])
    vf = []
    if not a.fara_deband:
        vf.append("deband=1thr=0.015:2thr=0.015:3thr=0.015:range=16:blur=1")
    vf.append(f"scale={W}:{H}:flags=lanczos+accurate_rnd+full_chroma_int")
    vf += finisaj(a.claritate, a.granulatie)
    vf.append("format=yuv420p")
    timp = (["-ss", str(a.start)] if a.start else []) + (["-t", str(a.secunde)] if a.secunde else [])
    cmd = ["ffmpeg", "-y", "-v", "error", "-stats" if sys.stderr.isatty() else "-nostats", *timp, "-i", str(src), "-map", "0:v:0", "-vf", ",".join(vf),
           *codare(a.maxrate, a.crf, a.codec), *audio_args(info, 0), "-movflags", "+faststart", str(out)]
    subprocess.run(cmd, check=True)


# ----------------------------------------------------------------------------
# Real-ESRGAN (onnxruntime, procesor)
# ----------------------------------------------------------------------------
def model_ai():
    """Descarcă o dată modelul Real-ESRGAN General x4v3 (ONNX, publicat de Qualcomm AI Hub, BSD-3), îl verifică prin sha256
    și îl face să primească orice mărime de cadru."""
    try:
        import onnx, onnxruntime  # noqa: F401
        import numpy  # noqa: F401
    except ImportError:
        die("pentru --metoda ai rulează întâi: pip install onnxruntime onnx numpy")
    onnx_path = CACHE / MODEL_ONNX
    if not onnx_path.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        z = CACHE / "model.zip"
        log("Descarc modelul Real-ESRGAN (4,5 MB, o singură dată)…")
        with urllib.request.urlopen(MODEL_URL, timeout=120) as r, open(z, "wb") as fh:
            n = 0
            while b := r.read(1 << 20):
                n += len(b)
                if n > 50 << 20:
                    die("modelul descărcat e prea mare; nu-l folosesc")
                fh.write(b)
        h = hashlib.sha256(z.read_bytes()).hexdigest()
        if h != MODEL_SHA256:
            z.unlink()
            die(f"modelul descărcat nu se potrivește (sha256 {h[:12]}…); nu-l folosesc")
        lucru = Path(tempfile.mkdtemp(dir=CACHE))   # se extrage întâi aici; dosarul final apare doar când e complet
        with zipfile.ZipFile(z) as zf:
            for n in zf.namelist():             # doar fișierele modelului, fără căi ciudate
                if n.startswith("real_esrgan_general_x4v3-onnx-float/") and ".." not in n and not n.startswith("/"):
                    zf.extract(n, lucru)
        z.unlink()
        final = CACHE / "real_esrgan_general_x4v3-onnx-float"
        shutil.rmtree(final, ignore_errors=True)
        (lucru / "real_esrgan_general_x4v3-onnx-float").rename(final)
        shutil.rmtree(lucru, ignore_errors=True)
    import onnx, onnxruntime as ort
    m = onnx.load(str(onnx_path))
    for t, (hh, ww) in ((m.graph.input[0], ("h", "w")), (m.graph.output[0], ("h4", "w4"))):
        d = t.type.tensor_type.shape.dim
        d[0].dim_param, d[2].dim_param, d[3].dim_param = "n", hh, ww
    opt = ort.SessionOptions()
    opt.log_severity_level = 3
    opt.intra_op_num_threads = os.cpu_count() or 4
    return ort.InferenceSession(m.SerializeToString(), opt, providers=["CPUExecutionProvider"])


def ruleaza_ai(sess, cadru, felie=540, margine=12):
    """cadru: uint8 HxWx3 -> uint8 (4H)x(4W)x3. Pe felii orizontale cu margine, ca să nu crească memoria la 1080p."""
    import numpy as np
    H, W, _ = cadru.shape
    x = cadru.astype(np.float32).transpose(2, 0, 1)[None] / 255.0
    out = np.empty((H * 4, W * 4, 3), dtype=np.uint8)
    for y0 in range(0, H, felie):
        y1 = min(H, y0 + felie)
        a0, a1 = max(0, y0 - margine), min(H, y1 + margine)
        y = sess.run(None, {"image": x[:, :, a0:a1]})[0][0]
        y = y[:, (y0 - a0) * 4:(y0 - a0) * 4 + (y1 - y0) * 4]
        out[y0 * 4:y1 * 4] = (np.clip(y, 0, 1).transpose(1, 2, 0) * 255 + 0.5).astype(np.uint8)
    return out


def mareste_ai(src, out, info, a):
    sess = model_ai()
    W, H = tinta(info["latime"], info["inaltime"])
    if a.ai_viteza == "rapid":               # modelul pornește de la 1/4 din 4K (960x540) și iese direct la 4K
        wi, hi = W // 4, H // 4
    else:                                    # fin: pornește de la rezoluția clipului (max 1080p), apoi coboară la 4K
        sc = min(1.0, 1080 / min(info["latime"], info["inaltime"]))
        wi, hi = int(info["latime"] * sc) // 2 * 2, int(info["inaltime"] * sc) // 2 * 2
    timp = (["-ss", str(a.start)] if a.start else []) + (["-t", str(a.secunde)] if a.secunde else [])
    dec = subprocess.Popen(["ffmpeg", "-v", "error", *timp, "-i", str(src), "-map", "0:v:0",
                            "-vf", f"scale={wi}:{hi}:flags=lanczos", "-fps_mode", "passthrough",
                            "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
    # Intrarea 0 = cadrele AI (4x), intrarea 1 = clipul original (pentru amestec și pentru sunet).
    am = max(0.0, min(1.0, a.amestec))
    fl = (f"[0:v]scale={W}:{H}:flags=lanczos,format=gbrp[ai];"
          f"[1:v]scale={W}:{H}:flags=lanczos+accurate_rnd+full_chroma_int,format=gbrp[lz];"
          f"[ai][lz]blend=all_expr='A*{am:.3f}+B*{1 - am:.3f}'")
    fin = finisaj(a.claritate * 0.5, a.granulatie)   # AI-ul ascute deja; doar puțină claritate în plus
    fl += ("," + ",".join(fin) if fin else "") + ",format=yuv420p[v]"
    enc = subprocess.Popen(["ffmpeg", "-y", "-v", "error",
                            "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{wi * 4}x{hi * 4}", "-r", info["fps_txt"], "-i", "-",
                            *timp, "-i", str(src), "-filter_complex", fl, "-map", "[v]",
                            *codare(a.maxrate, a.crf, a.codec), *audio_args(info, 1), "-shortest",
                            "-movflags", "+faststart", str(out)], stdin=subprocess.PIPE)
    total = int((a.secunde or max(0.0, info["durata"] - (a.start or 0))) * info["fps"]) or None
    n, t0, marime = 0, time.time(), wi * hi * 3
    import numpy as np
    try:
        while True:
            buf = dec.stdout.read(marime)
            if len(buf) < marime:
                break
            cadru = np.frombuffer(buf, np.uint8).reshape(hi, wi, 3)
            enc.stdin.write(ruleaza_ai(sess, cadru).tobytes())
            n += 1
            sec = (time.time() - t0) / n
            rest = f", mai sunt ~{(total - n) * sec / 60:.0f} min" if total else ""
            print(f"\r  AI: cadrul {n}{'/' + str(total) if total else ''} · {sec:.1f} s/cadru{rest}   ",
                  end="", file=sys.stderr, flush=True)
    finally:
        enc.stdin.close()
        dec.stdout.close()
        rc_e, rc_d = enc.wait(), dec.wait()
        log("")
    if rc_e or rc_d or n == 0:
        die(f"mărirea AI a eșuat (decodare {rc_d}, codare {rc_e}, {n} cadre)")


def mareste_poza(src, out, metoda="ai", amestec=0.85, vertical=None, sess=None):
    """O poză la 4K (3840x2160 sau 2160x3840), tăiată la 16:9 / 9:16 din centru.
    metoda ai = Real-ESRGAN (dacă onnxruntime sau modelul lipsesc, trece singură pe lanczos și spune asta).
    sess: o sesiune model_ai() deja încărcată, ca să nu se reîncarce la fiecare poză."""
    from PIL import Image, ImageFilter, ImageOps
    import numpy as np
    im = Image.open(src).convert("RGB")
    if vertical is None:
        vertical = im.height > im.width
    W, H = (2160, 3840) if vertical else (3840, 2160)
    folosit = "lanczos"
    if metoda == "ai":
        try:
            import onnxruntime  # noqa: F401
            sess = sess or model_ai()
            # modelul lucrează pe cel mult ~1080p la latura scurtă (x4 = peste 4K), apoi coboară exact la 4K
            sc = min(1.0, 1080 / min(im.size))
            mic = im.resize((max(2, int(im.width * sc)), max(2, int(im.height * sc))), Image.LANCZOS) if sc < 1 else im
            ai = Image.fromarray(ruleaza_ai(sess, np.asarray(mic)))
            ai = ImageOps.fit(ai, (W, H), Image.LANCZOS)
            lz = ImageOps.fit(im, (W, H), Image.LANCZOS)
            am = max(0.0, min(1.0, amestec))
            rez = Image.blend(lz, ai, am)
            folosit = "ai"
        except (ImportError, OSError, SystemExit) as e:   # fără pachet, fără rețea la model sau model greșit
            log(f"AI indisponibil ({e or 'onnxruntime lipsește'}): măresc poza cu lanczos")
    if folosit == "lanczos":
        rez = ImageOps.fit(im, (W, H), Image.LANCZOS).filter(ImageFilter.UnsharpMask(radius=1.2, percent=60, threshold=2))
    out = Path(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_name(out.stem + ".lucru" + out.suffix)
    try:
        rez.save(tmp, quality=95, subsampling=0) if out.suffix.lower() in (".jpg", ".jpeg") else rez.save(tmp)
        tmp.replace(out)
    finally:
        tmp.unlink(missing_ok=True)
    return {"fisier": str(out), "latime": W, "inaltime": H, "metoda": folosit}


def verifica_poza(f):
    from PIL import Image
    with Image.open(f) as im:
        w, h = im.size
    ok = (w, h) in ((3840, 2160), (2160, 3840))
    return {"fisier": str(f), "latime": w, "inaltime": h, "ok": ok,
            "probleme": [] if ok else [f"{w}x{h} nu e 4K (3840x2160 sau 2160x3840)"]}


# ----------------------------------------------------------------------------
# Verificare și comparare
# ----------------------------------------------------------------------------
def cadru_gri(f, sec, w=None, h=None):
    import numpy as np
    info = sonda(f)
    w, h = w or info["latime"], h or info["inaltime"]
    r = subprocess.run(["ffmpeg", "-v", "error", "-ss", str(sec), "-i", str(f), "-frames:v", "1",
                        "-vf", f"scale={w}:{h}:flags=lanczos,format=gray", "-f", "rawvideo", "-"], capture_output=True)
    if len(r.stdout) < w * h:
        die(f"nu pot citi un cadru din {f} la {sec} s")
    return np.frombuffer(r.stdout[:w * h], np.uint8).reshape(h, w).astype(np.float32)


def claritate_cadru(g):
    """Cât de clare sunt detaliile: varianța laplacianului (mai mare = mai clar; zgomotul o crește și el)."""
    lap = g[1:-1, 1:-1] * -4 + g[:-2, 1:-1] + g[2:, 1:-1] + g[1:-1, :-2] + g[1:-1, 2:]
    return float(lap.var())


def verifica(f, sec=None):
    info = sonda(f)
    mr = maxrate_din_fisier(f)
    W, H = info["latime"], info["inaltime"]
    e4k = max(W, H) >= 3840 and min(W, H) >= 2160 * (min(W, H) / max(W, H)) / (9 / 16) * 0.999
    sec = info["durata"] / 2 if sec is None else sec
    rap = {"fisier": str(f), **{k: info[k] for k in ("latime", "inaltime", "codec", "pix_fmt", "fps", "durata", "bitrate", "marime", "audio")},
           "maxrate": mr, "claritate": round(claritate_cadru(cadru_gri(f, sec)), 1)}
    probleme = []
    if not e4k:
        probleme.append(f"nu e 4K ({W}x{H}); trebuie 3840x2160 sau 2160x3840")
    if mr is None:
        probleme.append("maxrate nu se vede în fișier (altă unealtă a codat); verifică setările la codare")
    elif mr < MAXRATE_MIN:
        probleme.append(f"maxrate {mr / 1e6:g}M e sub 8M")
    if info["pix_fmt"] not in ("yuv420p", "yuvj420p"):
        probleme.append(f"pix_fmt {info['pix_fmt']} (YouTube și tableta preferă yuv420p)")
    rap["probleme"], rap["ok"] = probleme, not probleme
    return rap


def compara(fisiere, out, sec, zona):
    """Aceeași bucată (implicit 640x360 din centru, în pixeli 4K) din fiecare fișier, una lângă alta, cu claritatea scrisă."""
    import numpy as np
    from PIL import Image, ImageDraw
    W, H = 3840, 2160
    info0 = sonda(fisiere[0])
    if info0["latime"] < info0["inaltime"]:
        W, H = 2160, 3840
    zw, zh = zona
    x0, y0 = (W - zw) // 2, (H - zh) // 2
    bucati, rez = [], []
    for f in fisiere:
        g = cadru_gri(f, sec, W, H)        # originalul mic e mărit simplu (lanczos), ca să se vadă diferența
        r = subprocess.run(["ffmpeg", "-v", "error", "-ss", str(sec), "-i", str(f), "-frames:v", "1",
                            "-vf", f"scale={W}:{H}:flags=lanczos,crop={zw}:{zh}:{x0}:{y0}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                           capture_output=True)
        im = Image.frombytes("RGB", (zw, zh), r.stdout[:zw * zh * 3])
        cl = claritate_cadru(g[y0:y0 + zh, x0:x0 + zw])
        d = ImageDraw.Draw(im)
        d.rectangle([0, 0, zw, 26], fill=(0, 0, 0))
        d.text((8, 6), f"{Path(f).name}  ·  claritate {cl:.0f}", fill=(255, 255, 255))
        bucati.append(im)
        rez.append({"fisier": str(f), "claritate": round(cl, 1)})
    foaie = Image.new("RGB", (zw * len(bucati), zh), (0, 0, 0))
    for i, im in enumerate(bucati):
        foaie.paste(im, (i * zw, 0))
    foaie.save(out)
    return rez


def main():
    ap = argparse.ArgumentParser(description="Mărire gratuită la 4K (ffmpeg sau Real-ESRGAN local)")
    sub = ap.add_subparsers(dest="cmd", required=True)
    m = sub.add_parser("mareste", help="mărește un clip la 4K")
    m.add_argument("src")
    m.add_argument("-o", "--out", required=True)
    m.add_argument("--metoda", choices=["ffmpeg", "ai"], default="ffmpeg")
    m.add_argument("--ai-viteza", choices=["fin", "rapid"], default="fin",
                   help="fin = AI pornește de la rezoluția clipului (~23 s/cadru pe 4 nuclee, cel mai clar); "
                        "rapid = de la 960x540 (~7 s/cadru, dar la proba pe valuri n-a fost mai clar decât ffmpeg)")
    m.add_argument("--amestec", type=float, default=0.7, help="cât AI în imagine (0-1); restul e clipul original mărit, ca să nu pară pictat")
    m.add_argument("--claritate", type=float, default=0.45, help="claritate adaptivă cas 0-1 (0 = oprită)")
    m.add_argument("--granulatie", type=float, default=2.0, help="granulație fină 0-8, ascunde benzile pe cer (0 = oprită)")
    m.add_argument("--fara-deband", action="store_true", help="oprește netezirea benzilor (doar metoda ffmpeg)")
    m.add_argument("--maxrate", type=rata, default=rata("20M"), help="minim 8M (regula de 4K)")
    m.add_argument("--crf", type=int, default=17)
    m.add_argument("--codec", choices=["h264", "h265"], default="h264")
    m.add_argument("--start", type=float, default=0)
    m.add_argument("--secunde", type=float, help="doar primele N secunde (pentru probă)")
    m.add_argument("--fara-verificare", action="store_true")
    v = sub.add_parser("verifica", help="verifică un fișier: 4K, maxrate >= 8M, claritate (ffprobe)")
    v.add_argument("fisier")
    v.add_argument("--json", action="store_true")
    c = sub.add_parser("compara", help="foaie cu aceeași bucată din mai multe clipuri")
    c.add_argument("fisiere", nargs="+")
    c.add_argument("-o", "--out", default="compara_4k.png")
    c.add_argument("--la", type=float, default=2.0, help="secunda din clip")
    c.add_argument("--zona", default="640x360")
    p = sub.add_parser("poza", help="mărește o poză la 4K (3840x2160 / 2160x3840)")
    p.add_argument("src")
    p.add_argument("-o", "--out", required=True)
    p.add_argument("--metoda", choices=["ai", "lanczos"], default="ai")
    p.add_argument("--amestec", type=float, default=0.85)
    p.add_argument("--vertical", action="store_true", help="9:16 (altfel după forma pozei)")
    a = ap.parse_args()

    if a.cmd == "poza":
        if not Path(a.src).exists():
            die(f"nu există {a.src}")
        print(json.dumps(mareste_poza(a.src, a.out, a.metoda, a.amestec, True if a.vertical else None), ensure_ascii=False))
        return

    for unealta in ("ffmpeg", "ffprobe"):
        if not shutil.which(unealta):
            die(f"lipsește {unealta}")

    if a.cmd == "mareste":
        src, out = Path(a.src), Path(a.out)
        if not src.exists():
            die(f"nu există {src}")
        info = sonda(src)
        if not any(x in info["format"].split(",") for x in FORMATE_VIDEO):
            die(f"{src.name} nu e un fișier video obișnuit (format „{info['format']}”); primesc mp4, mov, mkv, webm, avi")
        W, H = tinta(info["latime"], info["inaltime"])
        log(f"{src.name}: {info['latime']}x{info['inaltime']} {info['fps']:g} fps, {info['durata']:.1f} s -> {W}x{H}, "
            f"metoda {a.metoda}{' (' + a.ai_viteza + ')' if a.metoda == 'ai' else ''}, maxrate {a.maxrate / 1e6:g}M")
        if max(info["latime"], info["inaltime"]) >= 3840:
            log("Clipul e deja 4K: îl recodez doar cu regulile canalului.")
        out.parent.mkdir(parents=True, exist_ok=True)
        tmp = out.with_name(out.stem + ".lucru" + out.suffix)
        t0 = time.time()
        try:
            (mareste_ai if a.metoda == "ai" else mareste_ffmpeg)(src, tmp, info, a)
        except (subprocess.CalledProcessError, OSError) as e:
            tmp.unlink(missing_ok=True)
            die(f"ffmpeg a eșuat ({e})")
        except SystemExit:
            tmp.unlink(missing_ok=True)
            raise
        if not a.fara_verificare:
            r = verifica(tmp)
            r["fisier"] = str(out)
            print(json.dumps(r, ensure_ascii=False, indent=1))
            if not r["ok"]:
                tmp.unlink(missing_ok=True)
                die("fișierul nu trece verificarea: " + "; ".join(r["probleme"]))
        tmp.replace(out)
        log(f"Gata în {time.time() - t0:.0f} s: {out}")
    elif a.cmd == "verifica":
        r = verifica(a.fisier)
        if a.json:
            print(json.dumps(r, ensure_ascii=False, indent=1))
        else:
            print(f"{r['fisier']}: {r['latime']}x{r['inaltime']} {r['codec']} {r['fps']:g} fps, {r['durata']:.1f} s, "
                  f"{r['bitrate'] / 1e6:.1f} Mbps medie, maxrate {r['maxrate'] / 1e6 if r['maxrate'] else '?'}M, claritate {r['claritate']}")
            print("OK: e 4K după regula canalului" if r["ok"] else "Probleme: " + "; ".join(r["probleme"]))
        sys.exit(0 if r["ok"] else 2)
    elif a.cmd == "compara":
        zw, _, zh = a.zona.partition("x")
        for r in compara(a.fisiere, a.out, a.la, (int(zw), int(zh))):
            print(f"{r['claritate']:>9.1f}  {r['fisier']}")
        print("Foaia:", a.out)


if __name__ == "__main__":
    main()
