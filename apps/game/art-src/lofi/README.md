# Lofi runner atlas

Builds `public/art/runner/blender/lofi-anim-{a,b,c}.webp` and `lofi-anim.json`
from the painted Lofi keys (`lofi-poses-src/*.png`, 800x800 RGBA). The frame
table in `src/game/blenderAnim.ts` must match the JSON this writes.

1. **In-betweens** (`interp.py`): [FILM](https://github.com/dajes/frame-interpolation-pytorch)
   (Apache-2.0, `film_net_fp32.pt` from its v1.0.2 release). It needs a torch
   that still has TorchScript (`torch.jit.load`), such as 2.5.1. Alpha is
   recovered by running each pair over black and over white.
2. **Blender** (`build_atlas.py`, Blender 5.2): each frame goes on a dense grid mesh.
   The scarf tails get a travelling wind wave, and the body gets a 12 degree
   lean shear with the soles fixed on the ground line. FILM frames get ghost
   and island clean-up. The frames are rendered flat with Cycles.
3. **Pack** (`pack.py`): 4x6 atlases (no side over 2048 px), plus the JSON.

```sh
python interp.py --keys ~/lofi-poses-src --model film_net_fp32.pt --out build/frames
blender -b --factory-startup --python build_atlas.py -- --frames build/frames --out build/render
python pack.py --render build/render --out ../../public/art/runner/blender
```

`frames.py` says which key or in-between makes each frame. FILM is only used
where it came out clean: contact→down, up→contact2 and recover→walk. Where an
arm or the scarf swings from behind the body, FILM doubles or drops the limb,
so those steps hold the painted key. The way to get more motion there is to
paint another key and add it to `frames.py`.
