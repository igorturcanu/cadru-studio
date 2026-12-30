#!/usr/bin/env python3
"""
make_video.py - video relaxant lung (implicit 3 ore): imagini + muzică generate cu Gemini,
montate cu ffmpeg.

Pași (se pot rula separat sau toți odată):
  python3 make_video.py images     # generează imaginile de natură
  python3 make_video.py music      # generează piesele de pian (sau folosește --music-dir)
  python3 make_video.py build      # montează videoclipul final
  python3 make_video.py all        # toți pașii

Cerințe (Linux):
  sudo apt install ffmpeg
  pip install google-genai
  export GEMINI_API_KEY="cheia_ta"

Ideea de montaj: se randează UN SINGUR ciclu (ex. 16 min) de imagini cu zoom lent și
dizolvare, iar ciclul se repetă fără cusătură până la 3 ore. La fel și muzica.
Așa randarea durează minute, nu ore.
"""
import argparse
import asyncio
import base64
import os
import random
import shutil
import subprocess
import sys
import wave
from pathlib import Path

# ----------------------------------------------------------------------------
# SETĂRI - modifică aici
# ----------------------------------------------------------------------------
IMAGE_MODEL = "gemini-2.5-flash-image"          # verifică numele în documentația Gemini
MUSIC_MODEL = "models/lyria-realtime-exp"       # experimental - verifică în documentație

STYLE = (
    "photorealistic, ultra detailed, vivid natural colors, soft golden daylight, "
    "serene and peaceful atmosphere, bright and colorful, no people, no text, "
    "no watermark, 16:9 landscape"
)

SCENES = [
    "a misty rainforest with a gentle waterfall and ferns, small colorful birds on branches",
    "a calm turquoise lake surrounded by green mountains at sunrise, reflections on the water",
    "a sunlit meadow full of wildflowers with butterflies and a soft blue sky",
    "a quiet forest path with sunbeams through tall green trees, morning dew",
    "a rainbow over a lush valley with a small river",
    "a tropical beach with soft waves, palm trees and warm sunset colors",
    "a field of lavender at golden hour with distant hills",
    "a mossy stream flowing over smooth stones in a bright green forest",
    "cherry blossoms along a still pond with petals floating on the water",
    "a peaceful mountain lake with colorful autumn trees reflected in it",
    "a hidden waterfall with a pool of crystal clear water and tropical plants",
    "a flowering garden with a stone bridge and a small waterfall",
    "a snowy-peak mountain valley with green pastures and wildflowers in summer",
    "a calm river at dawn with pink and orange clouds",
    "a bamboo forest with soft light and a quiet path",
    "an ocean cliff with gentle waves and a colorful sky at sunset",
    "a field of sunflowers under a clear blue sky",
    "a magical forest clearing with glowing sunlight and bright flowers",
    "a stream with koi fish in a peaceful Japanese garden, vivid colors",
    "a green hillside with a small lake and fluffy white clouds",
    "a jungle river with exotic flowers and hummingbirds",
    "a quiet bay with turquoise water and white sand",
    "an alpine meadow with a wooden cabin far away and blooming flowers",
    "a rainforest canopy with rays of light and colorful parrots",
]

MUSIC_PROMPT = (
    "slow soft relaxing solo piano, calm misty morning, gentle and airy, spacious reverb, "
    "warm soft pad underneath, peaceful and hopeful, no drums, no vocals"
)
MUSIC_BPM = 60
# Muzică lină, fără note ascuțite (cerut de Igor: „sună rar, melodia nu se potrivește”). Valori 0–1 pentru Lyria:
# densitate mai mică = mai puține note deodată; luminozitate mai mică = mai puține înalte; fără tobe.
MUSIC_STYLE = ""            # a doua frază, cu pondere mai mică decât tema (o pune fabrica)
MUSIC_DENSITY = 0.5
MUSIC_BRIGHTNESS = 0.4
MUSIC_TEMPERATURE = 0.9

WORK = Path("work")
IMG_DIR = WORK / "images"
MUSIC_DIR = WORK / "music"


# ----------------------------------------------------------------------------
# Utilitare
# ----------------------------------------------------------------------------
def run(cmd):
    print("+", " ".join(str(c) for c in cmd)[:300])
    subprocess.run([str(c) for c in cmd], check=True)


def probe_duration(path):
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "default=nw=1:nk=1", str(path)],
        check=True, capture_output=True, text=True,
    ).stdout.strip()
    return float(out)


def need_ffmpeg():
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        sys.exit("Lipsește ffmpeg. Instalează: sudo apt install ffmpeg")


def get_client(api_version=None):
    try:
        from google import genai
    except ImportError:
        sys.exit("Lipsește biblioteca: pip install google-genai")
    key = os.environ.get("GEMINI_API_KEY")
    if not key:
        sys.exit('Setează cheia: export GEMINI_API_KEY="cheia_ta"')
    if api_version:
        return genai.Client(api_key=key, http_options={"api_version": api_version})
    return genai.Client(api_key=key)


# ----------------------------------------------------------------------------
# 1. Imagini
# ----------------------------------------------------------------------------
def make_images(args):
    from google.genai import types
    client = get_client()
    IMG_DIR.mkdir(parents=True, exist_ok=True)
    scenes = SCENES[:]
    random.shuffle(scenes)
    done = 0
    for i in range(args.images):
        out = IMG_DIR / f"img_{i:02d}.png"
        if out.exists():
            done += 1
            continue
        prompt = f"{scenes[i % len(scenes)]}. {STYLE}"
        print(f"[imagine {i + 1}/{args.images}] {prompt[:90]}...")
        try:
            try:
                cfg = types.GenerateContentConfig(
                    response_modalities=["TEXT", "IMAGE"],
                    image_config=types.ImageConfig(aspect_ratio="16:9"),
                )
            except Exception:  # versiune mai veche a bibliotecii
                cfg = types.GenerateContentConfig(response_modalities=["TEXT", "IMAGE"])
            resp = client.models.generate_content(model=IMAGE_MODEL, contents=prompt, config=cfg)
            data = None
            for part in resp.candidates[0].content.parts:
                if getattr(part, "inline_data", None) and part.inline_data.data:
                    data = part.inline_data.data
                    break
            if data is None:
                print("   fără imagine în răspuns, sar peste")
                continue
            if isinstance(data, str):
                data = base64.b64decode(data)
            out.write_bytes(data)
            done += 1
        except Exception as e:  # limită de cereri, filtre etc.
            print(f"   eroare: {e}")
    print(f"Imagini gata: {done}/{args.images} în {IMG_DIR}/")
    if done < args.images:
        print("Rulează din nou comanda: continuă de unde a rămas.")


# ----------------------------------------------------------------------------
# 2. Muzică (Lyria RealTime - experimental). Alternativă: --music-dir cu piesele tale.
# ----------------------------------------------------------------------------
async def _lyria_track(client, out_path, seconds):
    from google.genai import types
    sample_rate, channels, width = 48000, 2, 2
    target = seconds * sample_rate * channels * width
    got = 0
    with wave.open(str(out_path), "wb") as wf:
        wf.setnchannels(channels)
        wf.setsampwidth(width)
        wf.setframerate(sample_rate)
        async with client.aio.live.music.connect(model=MUSIC_MODEL) as session:
            prompts = [types.WeightedPrompt(text=MUSIC_PROMPT, weight=1.0)]
            if MUSIC_STYLE:
                prompts.append(types.WeightedPrompt(text=MUSIC_STYLE, weight=0.5))
            await session.set_weighted_prompts(prompts=prompts)
            await session.set_music_generation_config(
                config=types.LiveMusicGenerationConfig(
                    bpm=MUSIC_BPM, temperature=MUSIC_TEMPERATURE, density=MUSIC_DENSITY,
                    brightness=MUSIC_BRIGHTNESS, mute_drums=True)
            )
            await session.play()
            async for msg in session.receive():
                sc = getattr(msg, "server_content", None)
                if not sc or not sc.audio_chunks:
                    continue
                chunk = sc.audio_chunks[0].data
                wf.writeframes(chunk)
                got += len(chunk)
                if got >= target:
                    break
            await session.stop()


def make_music(args):
    MUSIC_DIR.mkdir(parents=True, exist_ok=True)
    if args.music_dir:
        src = Path(args.music_dir)
        files = [p for p in sorted(src.iterdir())
                 if p.suffix.lower() in (".mp3", ".wav", ".m4a", ".flac", ".ogg")]
        if not files:
            sys.exit(f"Nu am găsit piese audio în {src}")
        for p in files:
            dst = MUSIC_DIR / p.name
            if not dst.exists():
                shutil.copy(p, dst)
        print(f"Am copiat {len(files)} piese din {src} în {MUSIC_DIR}/")
        return
    client = get_client(api_version="v1alpha")
    for i in range(args.tracks):
        out = MUSIC_DIR / f"track_{i:02d}.wav"
        if out.exists():
            continue
        print(f"[piesa {i + 1}/{args.tracks}] ~{args.track_seconds}s ...")
        try:
            asyncio.run(_lyria_track(client, out, args.track_seconds))
        except Exception as e:
            out.unlink(missing_ok=True)
            print(f"   eroare: {e}")
            print("   Dacă Lyria nu merge, generează piese în Gemini și folosește --music-dir.")
    print(f"Piese în {MUSIC_DIR}/")


# ----------------------------------------------------------------------------
# 3. Montaj
# ----------------------------------------------------------------------------
def build_audio_cycle(xfade):
    """Pune piesele cap la cap cu dizolvare și face un ciclu care se repetă fără cusătură."""
    tracks = [p for p in sorted(MUSIC_DIR.iterdir())
              if p.suffix.lower() in (".mp3", ".wav", ".m4a", ".flac", ".ogg")]
    if not tracks:
        sys.exit("Nu există muzică. Rulează pasul 'music' sau folosește --music-dir.")
    durs = [probe_duration(t) for t in tracks]
    if min(durs) <= xfade * 2:
        sys.exit("O piesă e prea scurtă pentru dizolvarea setată.")
    seq = tracks + [tracks[0]]          # prima piesă din nou la final -> buclă fără cusătură
    inputs = []
    for t in seq:
        inputs += ["-i", t]
    parts = []
    prev = "[0:a]"
    for k in range(1, len(seq)):
        lab = f"[a{k}]"
        parts.append(f"{prev}[{k}:a]acrossfade=d={xfade}:c1=tri:c2=tri{lab}")
        prev = lab
    cycle_len = sum(durs) - len(tracks) * xfade
    parts.append(f"{prev}atrim=start={xfade}:duration={cycle_len},asetpts=PTS-STARTPTS[aout]")
    out = WORK / "audio_cycle.wav"
    run(["ffmpeg", "-y", *inputs, "-filter_complex", ";".join(parts),
         "-map", "[aout]", "-ar", "48000", "-ac", "2", out])
    print(f"Ciclu audio: {cycle_len / 60:.1f} min")
    return out


def build_video_cycle(args):
    src = Path(args.images_dir) if args.images_dir else IMG_DIR
    # poze și clipuri video reale (de ex. de la agentul Fotograf), în ordinea numelor
    imgs = sorted([f for f in src.iterdir() if f.suffix.lower() in (".png", ".jpg", ".jpeg", ".mp4", ".mov", ".webm")],
                  key=lambda f: f.name)
    if len(imgs) < 2:
        sys.exit("Ai nevoie de cel puțin 2 imagini în work/images/")
    w, h = [int(x) for x in args.size.lower().split("x")]
    fps, s, t = args.fps, args.seconds_per_image, args.fade
    n = len(imgs)
    frames = s * fps
    seq = imgs + [imgs[0]]              # prima imagine din nou -> buclă fără cusătură
    # 1) fiecare imagine devine un clip separat, cu zoom lin la nivel de sub-pixel
    #    (filtrul perspective interpolează, deci imaginea nu "tremură" ca la zoompan)
    clip_dir = WORK / "clips"
    clip_dir.mkdir(parents=True, exist_ok=True)
    def persp_for(i):
        """Zoom lin (cu accelerare/încetinire), pe rând spre interior și spre exterior."""
        if not args.zoom:
            return ""
        ease = f"(0.5-0.5*cos(PI*on/{frames}))"
        if args.effects and (i % n) % 2 == 1:            # depărtare
            z = f"(1+{args.zoom}*(1-{ease}))"
        else:                                            # apropiere
            z = f"(1+{args.zoom}*{ease})" if args.effects else f"(1+{args.zoom}*on/{frames})"
        mx, my = f"W/2*(1-1/{z})", f"H/2*(1-1/{z})"
        return (f",perspective=x0='{mx}':y0='{my}':x1='W-{mx}':y1='{my}':"
                f"x2='{mx}':y2='H-{my}':x3='W-{mx}':y3='H-{my}':interpolation=cubic:eval=frame")

    clips = []
    for i, p in enumerate(seq):
        c = clip_dir / f"clip_{i:02d}_{p.parent.name}_{p.stem}_{w}x{h}_{s}s_z{args.zoom}{'_fx' if args.effects else ''}{'_v' if args.vivid else ''}.mp4"
        if not c.exists() and p.suffix.lower() in (".mp4", ".mov", ".webm"):
            # clip video: ocupă locul unei poze; dacă e mai scurt, îl încetinim lin (cel mult de 2 ori), apoi îl reluăm
            print(f"[clip {i + 1}/{len(seq)}] {p.name} (video)")
            lung = probe_duration(p) or s
            lent = min(2.0, max(1.0, s / max(lung, 0.1)))
            run(["ffmpeg", "-y", "-v", "error", "-stream_loop", "-1", "-i", p, "-t", s, "-an",
                 "-vf", f"setpts={lent:.3f}*PTS,fps={fps},scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},"
                        f"setsar=1,format=yuv420p" + LOOK[0],
                 "-c:v", "libx264", "-preset", "veryfast" if PRESET[0] != "medium" else "medium",
                 "-crf", "14" if PRESET[0] != "medium" else "16", "-pix_fmt", "yuv420p", c])
        if not c.exists():
            print(f"[clip {i + 1}/{len(seq)}] {p.name}")
            run(["ffmpeg", "-y", "-v", "error", "-loop", "1", "-framerate", fps, "-t", s, "-i", p,
                 "-vf", f"scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},"
                        f"setsar=1,format=yuv420p" + persp_for(i) + LOOK[0],
                 "-c:v", "libx264", "-preset", "veryfast" if PRESET[0] != "medium" else "medium",
                 "-crf", "14" if PRESET[0] != "medium" else "16", "-pix_fmt", "yuv420p", c])
        clips.append(c)
    out = WORK / "video_cycle.mp4"
    if os.environ.get("REUSE_CYCLE") and out.exists():
        print("Refolosesc ciclul video existent")
        return out
    if True:
        # bucată cu bucată (cel mult 2 intrări 4K deodată), ca să nu rămână fără memorie
        pdir = WORK / "pieces"
        shutil.rmtree(pdir, ignore_errors=True)
        pdir.mkdir(parents=True)
        pieces = []
        venc = ["-r", fps, *enc()]
        # logo-ul canalului în colțul stânga-jos, pus direct în fiecare bucată (o singură encodare)
        logo_in = ["-i", args.logo] if args.logo else []
        def cu_logo(intrare, idx):
            return (f"{intrare};[{idx}:v]scale=-1:{h // 9}[lg];[pre][lg]overlay=x=30:y=H-h-30"
                    if args.logo else intrare.replace("[pre]", ""))
        for k in range(n):
            solo = pdir / f"p{k:02d}a.mp4"
            run(["ffmpeg", "-y", "-v", "error", "-ss", t, "-t", s - 2 * t, "-i", clips[k], *logo_in,
                 "-filter_complex", cu_logo("[0:v]null[pre]", 1), *venc, solo])
            tr = pdir / f"p{k:02d}b.mp4"
            trans = TRANSITIONS[(k + 1) % n] if args.effects else "fade"
            run(["ffmpeg", "-y", "-v", "error", "-ss", s - t, "-t", t, "-i", clips[k], "-t", t, "-i", clips[k + 1], *logo_in,
                 "-filter_complex", cu_logo(f"[0:v]setpts=PTS-STARTPTS[a];[1:v]setpts=PTS-STARTPTS[b];"
                 f"[a][b]xfade=transition={trans}:duration={t}:offset=0[pre]", 2), *venc, tr])
            pieces += [solo, tr]
        lst = pdir / "list.txt"
        lst.write_text("".join(f"file '{p.resolve()}'\n" for p in pieces))
        run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", out])
        period = n * (s - t)
        print(f"Ciclu video: {period / 60:.1f} min")
        return out
    inputs = []
    for c in clips:
        inputs += ["-i", c]
    logo_idx = None
    if args.logo:
        inputs += ["-i", args.logo]
        logo_idx = len(seq)

    parts = [f"[{i}:v]setpts=PTS-STARTPTS[v{i}]" for i in range(len(seq))]
    prev = "[v0]"
    for k in range(1, len(seq)):
        lab = f"[x{k}]"
        parts.append(
            f"{prev}[v{k}]xfade=transition={TRANSITIONS[k % n] if args.effects else 'fade'}:"
            f"duration={t}:offset={k * (s - t)}{lab}"
        )
        prev = lab
    period = n * (s - t)
    parts.append(f"{prev}trim=start={t}:duration={period},setpts=PTS-STARTPTS[vc]")
    last = "[vc]"
    if logo_idx is not None:
        parts.append(f"[{logo_idx}:v]scale=-1:{h // 9}[lg]")
        parts.append(f"{last}[lg]overlay=x=30:y=H-h-30[vout]")
        last = "[vout]"
    out = WORK / "video_cycle.mp4"
    run(["ffmpeg", "-y", *inputs, "-filter_complex", ";".join(parts), "-map", last,
         "-r", fps, "-c:v", "libx264", "-preset", "medium", "-crf", CRF[0],
         "-maxrate", MAXRATE[0], "-bufsize", MAXRATE[1], "-pix_fmt", "yuv420p", out])
    print(f"Ciclu video: {period / 60:.1f} min")
    return out


AMBIENT_SYNTH = {
    # vânt ușor: zgomot maro + roz, filtrat, cu rafale lente
    "wind": ("anoisesrc=color=brown:sample_rate=48000:seed=5", "anoisesrc=color=pink:sample_rate=48000:seed=9",
             "highpass=f=80,lowpass=f=700,volume='0.55+0.45*sin(2*PI*t/29)*sin(2*PI*t/11.3)':eval=frame",
             "highpass=f=900,lowpass=f=3500,volume='0.12+0.12*sin(2*PI*t/17+1)':eval=frame"),
    # apă liniștită / pârâu
    "water": ("anoisesrc=color=pink:sample_rate=48000:seed=7", "anoisesrc=color=brown:sample_rate=48000:seed=11",
              "highpass=f=500,lowpass=f=4500,tremolo=f=0.13:d=0.35", "highpass=f=60,lowpass=f=900,volume=0.6"),
    # ploaie: zgomot alb/roz în bandă largă, constant
    "rain": ("anoisesrc=color=white:sample_rate=48000:seed=3", "anoisesrc=color=pink:sample_rate=48000:seed=13",
             "highpass=f=1200,lowpass=f=9000,volume=0.5", "highpass=f=150,lowpass=f=1500,volume=0.8"),
}


# când lipsește înregistrarea reală a unei teme, sunetul sintetic cel mai apropiat
SINTETIC_PENTRU = {"valuri": "water", "lac": "water", "parau": "water", "cascada": "water", "ploaie": "rain",
                   "furtuna": "rain", "vant": "wind", "pasari": "wind", "greieri": "wind", "foc": "wind"}


def mean_db(path):
    r = subprocess.run(["ffmpeg", "-v", "info", "-i", str(path), "-af", "volumedetect", "-f", "null", "-"],
                       capture_output=True, text=True)
    for line in r.stderr.splitlines():
        if "mean_volume" in line:
            return float(line.split(":")[1].split()[0])
    raise RuntimeError("nu am putut măsura volumul")


def add_ambient(audio, kind, below_db):
    """Pune sunetul temei sub muzică, la below_db dB sub volumul mediu al pianului."""
    length = probe_duration(audio)
    amb = WORK / f"ambient_{Path(kind).stem}.wav"
    try:                                    # sunetele reale de natură (tools/natura.py, CC0), repetate fără cusătură
        import natura
        real = kind in natura.SUNETE and natura.strat(kind, float(length), amb)
    except Exception as e:                  # numpy sau fișierul lipsă: sunetul sintetic de mai jos
        print("natura indisponibilă:", str(e)[:150])
        real = False
    if not real and kind in SINTETIC_PENTRU:
        print(f"Sunetul real „{kind}” lipsește: folosesc sunetul sintetic „{SINTETIC_PENTRU[kind]}”")
        kind = SINTETIC_PENTRU[kind]
    if real:
        pass                                # amb e gata (scris de natura.strat)
    elif kind in AMBIENT_SYNTH:
        a, b, fa, fb = AMBIENT_SYNTH[kind]
        run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", a, "-f", "lavfi", "-i", b, "-t", length,
             "-filter_complex", f"[0:a]{fa}[p];[1:a]{fb}[q];[p][q]amix=inputs=2:normalize=0,"
             "aformat=channel_layouts=stereo,aecho=0.8:0.7:23|37:0.25|0.2[o]", "-map", "[o]", "-ar", "48000", amb])
    else:                                   # fișier audio propriu, repetat
        run(["ffmpeg", "-y", "-v", "error", "-stream_loop", "-1", "-i", kind, "-t", length,
             "-ac", "2", "-ar", "48000", amb])
    gain = (mean_db(audio) - below_db) - mean_db(amb)
    out = WORK / "audio_cycle_ambient.wav"
    run(["ffmpeg", "-y", "-v", "error", "-i", audio, "-i", amb, "-filter_complex",
         f"[1:a]volume={gain:.2f}dB[a];[0:a][a]amix=inputs=2:normalize=0[o]", "-map", "[o]",
         "-ar", "48000", "-ac", "2", out])
    print(f"Fundal '{kind}' la {below_db} dB sub muzică (câștig {gain:.1f} dB)")
    return out


LOOK = [""]                 # --vivid: culori mai vii și puțin mai clar
CRF = ["24"]


# treceri blânde, alternate când se folosește --effects
TRANSITIONS_BASE = ["fade", "smoothleft", "circleopen", "fade", "smoothright", "fadeblack"]
TRANSITIONS = TRANSITIONS_BASE * 20
MAXRATE = ["3M", "6M"]      # schimbat de --maxrate
PRESET = ["medium"]         # viteza encoderului; fabrica pune "faster" la 4K ca să încapă în timpul de pe GitHub
# un cadru-cheie cel puțin la 10 s: butoanele și cadrul de final se pun re-encodând doar bucata lor
KEYS = ["-force_key_frames", "expr:gte(t,n_forced*10)"]


def enc():
    return ["-c:v", "libx264", "-preset", PRESET[0], "-crf", CRF[0], "-maxrate", MAXRATE[0],
            "-bufsize", MAXRATE[1], "-pix_fmt", "yuv420p", *KEYS]


def cadre_cheie(video):
    """Momentele (în secunde) în care fișierul are cadre-cheie: acolo se poate tăia fără re-encodare."""
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-skip_frame", "nokey",
                        "-show_entries", "frame=pts_time", "-of", "csv=p=0", str(video)],
                       capture_output=True, text=True)
    t = set()
    for linie in r.stdout.splitlines():
        x = linie.split(",")[0].strip()  # unele versiuni ffprobe pun o virgulă la final
        try:
            t.add(round(float(x), 3))
        except ValueError:
            pass
    return sorted(t)


def _overlay_variant(video, out, fps, length, cta=None, cta_windows=(), endcard=None, end_secs=25):
    """Pune butoanele (și cadrul de final) pe ciclu. Re-encodează doar bucata dintre cadrele-cheie care le cuprind;
    restul se copiază. Așa un ciclu 4K de 12 minute nu se mai re-encodează întreg de 3 ori."""
    out = Path(out)
    if os.environ.get("REUSE_CYCLE") and out.exists():
        return
    ferestre = list(cta_windows) + ([(length - end_secs, length)] if endcard else [])
    if ferestre:
        lo, hi = min(a for a, _ in ferestre) - 1, max(b for _, b in ferestre) + 1
        kf = [k for k in cadre_cheie(video) if k < length - 0.5]
        k1 = max([k for k in kf if k <= max(0, lo)], default=0)
        k2 = min([k for k in kf if k >= hi], default=length)
        if (k2 - k1) < 0.6 * length and (k1 > 0 or k2 < length):
            bucati = out.with_name(out.stem + "_bucati")
            shutil.rmtree(bucati, ignore_errors=True)
            bucati.mkdir()
            parti = []
            if k1 > 0:
                parti.append(bucati / "a.mp4")
                run(["ffmpeg", "-y", "-v", "error", "-i", video, "-t", k1, "-c", "copy", parti[-1]])
            mijloc = bucati / "b.mp4"
            _overlay_variant_intreg(video, mijloc, fps, k2 - k1, cta, [(a - k1, b - k1) for a, b in cta_windows],
                                    endcard, end_secs if endcard and k2 >= length else 0, start=k1)
            parti.append(mijloc)
            if k2 < length:
                parti.append(bucati / "c.mp4")
                run(["ffmpeg", "-y", "-v", "error", "-ss", k2, "-i", video, "-t", length - k2, "-c", "copy", parti[-1]])
            lst = bucati / "list.txt"
            lst.write_text("".join(f"file '{p.resolve()}'\n" for p in parti))
            tmp = out.with_name(out.stem + ".tmp.mp4")
            run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", tmp])
            tmp.rename(out)
            shutil.rmtree(bucati, ignore_errors=True)
            return
    _overlay_variant_intreg(video, out, fps, length, cta, cta_windows, endcard, end_secs)


def _overlay_variant_intreg(video, out, fps, length, cta=None, cta_windows=(), endcard=None, end_secs=25, start=0):
    """Re-encodează (o parte din) ciclu cu butoanele afișate în ferestrele date (cu fade)."""
    inputs = (["-ss", start] if start else []) + ["-i", video]
    parts, last, idx = [], "[0:v]", 1
    for (a, b) in cta_windows:
        inputs += ["-loop", "1", "-framerate", fps, "-t", length, "-i", cta]
        parts.append(f"[{idx}:v]format=rgba,fade=t=in:st={a}:d=1:alpha=1,"
                     f"fade=t=out:st={b - 1}:d=1:alpha=1[o{idx}]")
        parts.append(f"{last}[o{idx}]overlay=enable='between(t,{a},{b})'[c{idx}]")
        last, idx = f"[c{idx}]", idx + 1
    if endcard and end_secs:
        st = length - end_secs
        inputs += ["-loop", "1", "-framerate", fps, "-t", length, "-i", endcard]
        parts.append(f"[{idx}:v]format=rgba,fade=t=in:st={st}:d=3:alpha=1[o{idx}]")
        parts.append(f"{last}[o{idx}]overlay=enable='gte(t,{st})'[c{idx}]")
        last = f"[c{idx}]"
    out = Path(out)
    tmp = out.with_name(out.stem + ".tmp.mp4")
    if not parts:                        # nimic de pus pe bucata asta
        parts, last = ["[0:v]null[c0]"], "[c0]"
    run(["ffmpeg", "-y", "-v", "error", *inputs, "-t", length, "-filter_complex", ";".join(parts),
         "-map", last, "-r", fps, *enc(), tmp])
    tmp.rename(out)


def build(args):
    need_ffmpeg()
    WORK.mkdir(exist_ok=True)
    audio = build_audio_cycle(args.audio_fade)
    if args.ambient:
        audio = add_ambient(audio, args.ambient, args.ambient_db)
    video = build_video_cycle(args)
    total = int(args.hours * 3600)
    out = Path(args.output)
    vin = ["-stream_loop", "-1", "-i", video]
    if args.cta or args.endcard:
        # butoane la început, la mijloc și la sfârșit + cadru de final:
        # doar ciclurile care le conțin se re-encodează, restul se copiază
        period = probe_duration(video)
        n_full, rest = divmod(total, period)
        n_full = int(n_full)
        if rest < 60:                      # ultimul ciclu prea scurt -> îl lungim pe cel de dinainte
            n_full, rest = n_full - 1, rest + period
        assert n_full >= 2, "durata e prea scurtă pentru butoane la început/mijloc/sfârșit"
        fps = args.fps
        seg = WORK / "segments"
        seg.mkdir(exist_ok=True)
        cw = lambda t: (t, t + args.cta_seconds)
        start_v = seg / "start.mp4"
        _overlay_variant(video, start_v, fps, period, args.cta, [cw(args.cta_start)] if args.cta else [])
        mid_t = total / 2
        mid_k = min(int(mid_t // period), n_full - 1)
        mid_v = seg / "mid.mp4"
        if mid_k == 0:
            mid_k = 1
        _overlay_variant(video, mid_v, fps, period, args.cta,
                         [cw(max(5, min(mid_t - mid_k * period, period - args.cta_seconds - 5)))]
                         if args.cta else [])
        end_v = seg / "end.mp4"
        tail_src = video
        if rest > period:                  # sfârșitul ține mai mult de un ciclu
            tail_src = seg / "tail_src.mp4"
            run(["ffmpeg", "-y", "-v", "error", "-stream_loop", "1", "-i", video, "-t", rest,
                 "-c", "copy", tail_src])
        end_cta = [cw(rest - args.end_seconds - args.cta_seconds - 30)] if args.cta else []
        _overlay_variant(tail_src, end_v, fps, rest, args.cta, end_cta, args.endcard, args.end_seconds)
        order = [start_v] + [video] * (mid_k - 1) + [mid_v] + [video] * (n_full - mid_k - 1) + [end_v]
        lst = seg / "list.txt"
        lst.write_text("".join(f"file '{Path(p).resolve()}'\n" for p in order))
        vin = ["-f", "concat", "-safe", "0", "-i", lst]
    fades = f"afade=t=in:d=3,afade=t=out:st={total - 8}:d=8"
    if args.water:
        # pârâu fin în fundal: zgomot roz filtrat (clipocit) + zgomot maro (murmur), sub muzică
        g = args.water
        water = [
            "-f", "lavfi", "-i", "anoisesrc=color=pink:sample_rate=48000:seed=7",
            "-f", "lavfi", "-i", "anoisesrc=color=brown:sample_rate=48000:seed=11",
        ]
        afilt = ["-filter_complex",
                 f"[2:a]highpass=f=500,lowpass=f=4500,tremolo=f=0.13:d=0.35,volume={g}[w1];"
                 f"[3:a]highpass=f=60,lowpass=f=900,volume={g * 0.6}[w2];"
                 f"[w1][w2]amix=inputs=2:normalize=0,aformat=channel_layouts=stereo,"
                 f"aecho=0.8:0.7:23|37:0.25|0.2[wt];"
                 f"[1:a][wt]amix=inputs=2:normalize=0,{fades}[aout]",
                 "-map", "0:v", "-map", "[aout]"]
    else:
        water, afilt = [], ["-map", "0:v", "-map", "1:a", "-af", fades]
    run(["ffmpeg", "-y", *vin,
         "-stream_loop", "-1", "-i", audio, *water,
         "-t", total, *afilt,
         "-c:v", "copy",
         "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out])
    print(f"\nGata: {out}  ({probe_duration(out) / 3600:.2f} ore)")


# ----------------------------------------------------------------------------
def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("step", choices=["images", "music", "build", "all"])
    ap.add_argument("--hours", type=float, default=3.0, help="durata finală (implicit 3)")
    ap.add_argument("--images", type=int, default=24, help="câte imagini să genereze")
    ap.add_argument("--seconds-per-image", type=int, default=40)
    ap.add_argument("--fade", type=int, default=4, help="secunde de dizolvare între imagini")
    ap.add_argument("--tracks", type=int, default=6, help="câte piese să genereze")
    ap.add_argument("--track-seconds", type=int, default=180)
    ap.add_argument("--audio-fade", type=int, default=4, help="secunde de dizolvare între piese")
    ap.add_argument("--music-dir", help="folder cu piesele tale (în loc de generare Lyria)")
    ap.add_argument("--logo", help="logo PNG pus în colțul stânga-jos (opțional)")
    ap.add_argument("--cta", help="PNG transparent cu butoanele (tools/make_overlay.py)")
    ap.add_argument("--cta-start", type=float, default=8, help="secunda la care apar prima dată")
    ap.add_argument("--cta-seconds", type=float, default=15, help="cât timp stau pe ecran")
    ap.add_argument("--endcard", help="PNG cu cadrul de final (tools/make_overlay.py --endcard)")
    ap.add_argument("--end-seconds", type=float, default=25)
    ap.add_argument("--maxrate", default="3M",
                    help="debit video maxim (ex. 1.3M pentru un fișier de ~2 GB la 3 ore)")
    ap.add_argument("--zoom", type=float, default=0,
                    help="zoom lent pe fiecare imagine (0 = imagini nemișcate, ex. 0.1 = 10%%)")
    ap.add_argument("--effects", action="store_true",
                    help="efecte variate: zoom alternativ (apropiere/depărtare) și treceri diferite")
    ap.add_argument("--water", type=float, default=0,
                    help="sunet fin de apă curgătoare sub muzică (ex. 0.08; 0 = fără)")
    ap.add_argument("--ambient", help="sunetul temei sub pian: valuri, lac, parau, ploaie, furtuna, pasari, vant, greieri, "
                                      "foc, cascada (tools/natura.py), wind, water, rain (sintetic) sau un fișier audio")
    ap.add_argument("--ambient-db", type=float, default=12, help="cu câți dB sub pian (implicit 12)")
    ap.add_argument("--vivid", action="store_true", help="culori mai vii și imagine mai clară")
    ap.add_argument("--crf", default="24", help="calitate compresie (mai mic = mai clar, ex. 18)")
    ap.add_argument("--images-dir", help="folder cu imaginile (implicit work/images)")
    ap.add_argument("--size", default="1920x1080")
    ap.add_argument("--fps", type=int, default=24)
    ap.add_argument("--output", default="video_3_ore.mp4")
    args = ap.parse_args()
    rate = float(args.maxrate.rstrip("Mm"))
    MAXRATE[:] = [args.maxrate, f"{rate * 2:g}M"]
    CRF[0] = args.crf
    if args.vivid:
        LOOK[0] = ",eq=saturation=1.15:contrast=1.04,unsharp=5:5:0.5:5:5:0.0"

    if args.step in ("images", "all"):
        make_images(args)
    if args.step in ("music", "all"):
        make_music(args)
    if args.step in ("build", "all"):
        build(args)


if __name__ == "__main__":
    main()
