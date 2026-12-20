#!/usr/bin/env python3
"""Pagina „De aprobat”: Igor apasă „✅ Aprob” (issue „Aprob: TAG”) și clipul fabricii trece din
„de_aprobat” în „aprobat” în videos.json. Scrie în aprobare.md ce are de făcut pe YouTube.

  python3 tools/aprobare.py "Aprob: fabrica-2026-12-21" --out aprobare.md
"""
import argparse
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent


def tag_din(titlu):
    m = re.match(r"^\s*Aprob\s*:?\s*(\S+)", titlu or "")
    return m.group(1) if m else ""


def aproba(tag, vf=REPO / "videos.json"):
    vids = json.loads(vf.read_text())
    for v in vids:
        if (v.get("fabrica") or {}).get("tag") == tag or v.get("id") == tag:
            v["stare"] = "aprobat"
            v["aprobat"] = datetime.now(timezone.utc).strftime("%Y-%m-%d")
            vf.write_text(json.dumps(vids, ensure_ascii=False, indent=2) + "\n")
            return v
    return None


def mesaj(v):
    f = v.get("fabrica") or {}
    rez = str(v.get("resolution", "")).upper()
    return "\n".join([
        f"✅ **Aprobat: {v['title']}**", "",
        "Pașii pentru YouTube Studio (de pe tabletă):",
        f"1. Descarcă clipul{' ' + rez if rez else ''}: {v.get('download') or '—'}",
        f"2. Ia titlul, descrierea și etichetele (3 blocuri separate): {f.get('texte', '—')}",
        "3. Urcă clipul în YouTube Studio, pune miniatura și textele.",
        "4. La „Conținut modificat sau sintetic” alege **Da** (muzica e făcută cu AI).",
    ])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("titlu")
    ap.add_argument("--out", default="aprobare.md")
    a = ap.parse_args()
    tag = tag_din(a.titlu)
    v = aproba(tag) if tag else None
    if not v:
        Path(a.out).write_text(f"Nu găsesc clipul „{tag or a.titlu}” în videos.json. Titlul trebuie să fie „Aprob: TAG”.")
        sys.exit(1)
    Path(a.out).write_text(mesaj(v))
    print("aprobat:", tag)


if __name__ == "__main__":
    main()
