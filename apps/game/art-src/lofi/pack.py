"""
Pack the rig renders into atlases for the game and write lofi-anim.json;
also write the single-pose fallback webps and the podium image.

  python -I pack.py --render rig/build/render --named rig/build/named --out ../../public/art/runner
"""
import argparse
import json
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "rig"))
import pose  # noqa: E402

COLS = 4
ROWS = 6
# Painted-pose fallback canvas (poses.ts): feet on the bottom row, the
# standing figure 417 of 440 px tall (PAINTED_CHAR_FRAC in blenderAnim.ts).
POSE_W, POSE_H, POSE_FIG = 469, 440, 417


def top_row(im):
    a = np.array(im)[..., 3]
    rows = np.nonzero(a.max(1) > 128)[0]
    return int(rows[0]) if len(rows) else im.height


def save_webp(im, path, quality):
    im.save(path, "WEBP", quality=quality, method=4, alpha_quality=100)


def pack_atlas(frames, out, quality):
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
        path = os.path.join(out, name)
        save_webp(sheet, path, quality)
        sheets.append({"file": name, "first": s, "count": len(chunk), "w": sheet.width, "h": sheet.height, "kb": os.path.getsize(path) // 1024})
    return sheets


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--render", required=True)
    ap.add_argument("--named", required=True)
    ap.add_argument("--out", required=True, help="public/art/runner")
    ap.add_argument("--quality", type=int, default=90)
    a = ap.parse_args()
    files = sorted(f for f in os.listdir(a.render) if f.endswith(".png"))
    frames = [Image.open(os.path.join(a.render, f)).convert("RGBA") for f in files]
    fw, fh = frames[0].size
    blender_out = os.path.join(a.out, "blender")
    sheets = pack_atlas(frames, blender_out, a.quality)
    groups, start = {}, 0
    for g, n in pose.COUNTS.items():
        groups[g] = {"start": start, "count": n, "loop": g in pose.LOOPS}
        start += n
    assert start == len(frames), (start, len(frames))
    sole = fh - pose.GROUND_Y
    walk_top = sum(top_row(frames[i]) for i in range(pose.COUNTS["walk"])) / pose.COUNTS["walk"]
    meta = {
        "frameW": fw,
        "frameH": fh,
        "originX": round(pose.ROOT_X / fw, 4),
        "originY": round(sole / fh, 4),
        "charHFrac": round((sole - walk_top) / fh, 4),
        "strideFrac": round(pose.stride_px() / (sole - walk_top), 4),
        "cols": COLS,
        "sheets": sheets,
        "groups": groups,
    }
    with open(os.path.join(blender_out, "lofi-anim.json"), "w") as f:
        json.dump(meta, f, indent=1)
    print(json.dumps(meta, indent=1))

    # Fallback poses: each on a 469x440 canvas, feet on the bottom row, all at
    # one scale so the idle figure is POSE_FIG px tall.
    idle = Image.open(os.path.join(a.named, "16-idle.png")).convert("RGBA")
    k = POSE_FIG / (sole - top_row(idle))
    big_w, big_h = round(fw * k), round(fh * k)
    ox, oy = round(POSE_W / 2 - pose.ROOT_X * k), round(POSE_H - sole * k)
    for f in sorted(os.listdir(a.named)):
        if not f.endswith(".png") or f == "sit.png":
            continue
        im = Image.open(os.path.join(a.named, f)).convert("RGBA").resize((big_w, big_h), Image.LANCZOS)
        canvas = Image.new("RGBA", (POSE_W, POSE_H), (0, 0, 0, 0))
        canvas.paste(im, (ox, oy), im)
        save_webp(canvas, os.path.join(a.out, "poses", f"lofi-p-{f[:-4]}.webp"), a.quality)

    # Podium: the sitting pose cropped to its content with a small margin.
    sit = Image.open(os.path.join(a.named, "sit.png")).convert("RGBA")
    sit = sit.crop(sit.getbbox())
    sit = sit.resize((sit.width * 2, sit.height * 2), Image.LANCZOS)
    pad = Image.new("RGBA", (sit.width + 20, sit.height + 20), (0, 0, 0, 0))
    pad.paste(sit, (10, 10), sit)
    save_webp(pad, os.path.join(a.out, "lofi-sit.webp"), a.quality)
    print("sit", pad.size)


if __name__ == "__main__":
    main()
