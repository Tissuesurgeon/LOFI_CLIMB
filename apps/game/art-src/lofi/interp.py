"""
Make every frame in frames.py as a cropped RGBA PNG: painted keys are copied,
in-betweens come from FILM (Google's large-motion frame interpolation, the
PyTorch port at github.com/dajes/frame-interpolation-pytorch, Apache-2.0).

FILM works on RGB, so each in-between is made twice, over black and over
white, and the alpha is solved from the pair:
    over_black = a * c,  over_white = a * c + (1 - a)  =>  a = 1 - (white - black)

Usage:
  python interp.py --keys ~/lofi-poses-src --model film_net_fp32.pt --out build/frames
"""
import argparse
import os
import sys

import numpy as np
import torch
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from frames import CROP, all_frames, frame_id  # noqa: E402


def load_key(keys_dir: str, name: str) -> np.ndarray:
    im = Image.open(os.path.join(keys_dir, f"{name}.png")).convert("RGBA").crop(CROP)
    return np.asarray(im).astype(np.float32) / 255.0


def over(rgba: np.ndarray, bg: float) -> torch.Tensor:
    a = rgba[..., 3:4]
    rgb = rgba[..., :3] * a + bg * (1 - a)
    return torch.from_numpy(rgb).permute(2, 0, 1)[None].contiguous()


def run(model, a: np.ndarray, b: np.ndarray, t: float) -> np.ndarray:
    dt = torch.full((1, 1), float(t))
    with torch.no_grad():
        blk = model(over(a, 0.0), over(b, 0.0), dt)[0].permute(1, 2, 0).clamp(0, 1).numpy()
        wht = model(over(a, 1.0), over(b, 1.0), dt)[0].permute(1, 2, 0).clamp(0, 1).numpy()
    alpha = np.clip(1.0 - (wht - blk).mean(axis=2, keepdims=True), 0, 1)
    # Snap near-empty and near-solid alpha so FILM noise does not leave haze or holes.
    alpha = np.where(alpha < 0.04, 0, np.where(alpha > 0.96, 1, alpha))
    rgb = np.where(alpha > 1e-3, blk / np.maximum(alpha, 1e-3), 0)
    return np.concatenate([np.clip(rgb, 0, 1), alpha], axis=2)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--keys", required=True)
    ap.add_argument("--model", required=True)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    torch.set_num_threads(os.cpu_count() or 4)
    model = torch.jit.load(args.model, map_location="cpu").float().eval()
    done = set()
    for _, f in all_frames():
        fid = frame_id(f)
        path = os.path.join(args.out, f"{fid}.png")
        if fid in done or os.path.exists(path):
            done.add(fid)
            continue
        if f[0] == "key":
            rgba = load_key(args.keys, f[1])
        else:
            rgba = run(model, load_key(args.keys, f[1]), load_key(args.keys, f[2]), f[3])
        Image.fromarray((rgba * 255 + 0.5).astype(np.uint8), "RGBA").save(path)
        done.add(fid)
        print("made", fid, flush=True)


if __name__ == "__main__":
    main()
