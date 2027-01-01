#!/usr/bin/env python3
"""Din același clip, dintr-o comandă: 16:9 (YouTube), 9:16 (Shorts/TikTok/Reels) și 1:1 (Instagram).

Imaginea nu se taie urât: în formatele care nu se potrivesc, clipul stă întreg la mijloc, iar fundalul
e același clip, mărit și estompat. (Ideea „Multi-Ratio export” vine din proiectul Luna; codul e al nostru.)

  python3 tools/trei_formate.py clip.mp4                  # scrie clip_16x9.mp4, clip_9x16.mp4, clip_1x1.mp4
  python3 tools/trei_formate.py clip.mp4 --doar 9:16 1:1 --inaltime 1920
"""
import argparse
import subprocess
from pathlib import Path

FORMATE = {"16:9": (16, 9), "9:16": (9, 16), "1:1": (1, 1)}


def filtru(w, h):
    return (f"split[a][b];[a]scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},boxblur=30:2[fond];"
            f"[b]scale={w}:{h}:force_original_aspect_ratio=decrease[fata];[fond][fata]overlay=(W-w)/2:(H-h)/2,"
            "setsar=1,format=yuv420p")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("clip")
    ap.add_argument("--doar", nargs="+", choices=list(FORMATE), default=list(FORMATE))
    ap.add_argument("--inaltime", type=int, default=1080, help="latura scurtă pentru 16:9/1:1 și cea lungă pentru 9:16")
    a = ap.parse_args()
    if not 240 <= a.inaltime <= 4320:
        ap.error("--inaltime trebuie să fie între 240 și 4320")
    src = Path(a.clip).resolve()
    for f in a.doar:
        x, y = FORMATE[f]
        if f == "9:16":
            h = a.inaltime if a.inaltime >= 1280 else 1920
            w = h * x // y
        else:
            h = a.inaltime
            w = h * x // y
        w, h = w // 2 * 2, h // 2 * 2
        out = src.with_name(f"{src.stem}_{x}x{y}.mp4")
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(src), "-filter_complex", filtru(w, h),
                        "-c:v", "libx264", "-crf", "19", "-preset", "medium", "-c:a", "aac", "-b:a", "192k",
                        str(out)], check=True)
        print(f"{f}: {out} ({w}x{h})")


if __name__ == "__main__":
    main()
