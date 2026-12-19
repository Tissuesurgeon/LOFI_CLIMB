"""
Pack the Blender renders into atlases for the game and write lofi-anim.json.

  python pack.py --render build/render --out ../../public/art/runner/blender
"""
import argparse
import json
import os
import sys

from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from frames import CROP, GROUPS, LEAN_DEG, LOOPS, MARGIN_L, SCALE, SOLE  # noqa: E402

COLS = 4
ROWS = 6
# Painted source: idle head top, and the painted canvas centre x (source px).
IDLE_TOP = 145
CENTRE_X = 400


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--render", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--quality", type=int, default=90)
    a = ap.parse_args()
    files = sorted(f for f in os.listdir(a.render) if f.endswith(".png"))
    frames = [Image.open(os.path.join(a.render, f)).convert("RGBA") for f in files]
    fw, fh = frames[0].size
    per = COLS * ROWS
    sheets = []
    for s in range(0, len(frames), per):
        chunk = frames[s : s + per]
        rows = (len(chunk) + COLS - 1) // COLS
        sheet = Image.new("RGBA", (COLS * fw, rows * fh), (0, 0, 0, 0))
        for i, im in enumerate(chunk):
            sheet.paste(im, ((i % COLS) * fw, (i // COLS) * fh))
        name = f"lofi-anim-{chr(ord('a') + len(sheets))}.webp"
        path = os.path.join(a.out, name)
        sheet.save(path, "WEBP", quality=a.quality, method=6, alpha_quality=100)
        sheets.append({"file": name, "first": s, "count": len(chunk), "w": sheet.width, "h": sheet.height, "kb": os.path.getsize(path) // 1024})
    groups, start = {}, 0
    for g, fr in GROUPS.items():
        groups[g] = {"start": start, "count": len(fr), "loop": g in LOOPS}
        start += len(fr)
    assert start == len(frames), (start, len(frames))
    h_src = CROP[3] - CROP[1]
    meta = {
        "frameW": fw,
        "frameH": fh,
        "originX": round((CENTRE_X - CROP[0] + MARGIN_L) / (CROP[2] - CROP[0] + MARGIN_L), 4),
        "originY": round((SOLE - CROP[1]) / h_src, 4),
        "charHFrac": round((SOLE - IDLE_TOP) / h_src, 4),
        "scale": SCALE,
        "leanDeg": LEAN_DEG,
        "cols": COLS,
        "sheets": sheets,
        "groups": groups,
    }
    with open(os.path.join(a.out, "lofi-anim.json"), "w") as fh_:
        json.dump(meta, fh_, indent=1)
    print(json.dumps(meta, indent=1))


if __name__ == "__main__":
    main()
