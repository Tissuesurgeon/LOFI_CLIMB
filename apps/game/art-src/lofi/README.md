# Lofi runner art

Builds Lofi's runner atlas (`public/art/runner/blender/lofi-anim-{a,b,c}.webp`
and `lofi-anim.json`), the single-pose fallback (`public/art/runner/poses/`)
and the podium image (`public/art/runner/lofi-sit.webp`) from one cut-out rig
in the official [lofitheyeti.com](https://lofitheyeti.com/) style. Every frame
uses the same parts, so the character can't drift between frames. The group
counts in `rig/pose.py` must match `LOFI_ANIM.groups` in
`src/game/blenderAnim.ts`, and `originX`, `originY` and `charHFrac` there come
from the JSON.

1. **Parts** (`rig/parts.py`, PIL): the head is the official cut-out
   (`rig/src/head-256.png`, from the site's web clip) with wide-eyed hit and
   blink variants. The body follows the official banner: the head is about a
   quarter of his height, with broad shoulders, long arms and thick legs.
   - The torso, limbs, hands, feet and blue scarf use the head's whites,
     neutral greys and line weight.
   - The fur is clumps of sharp tufts combed downwards, with ink hairs.
   - Each arm and each leg is one continuous image, drawn straight, and so
     is the hunched torso. A chest ruff sits under the chin, and fringed
     cuffs hang over the hands and feet.
2. **Skin** (`rig/skin.py`, numpy): the limbs and torso are grid meshes
   with linear-blend-skinning weights, the way Spine and Godot 2D skeletons
   bend art.
   - Weights fade across each knee, elbow and the waist, so the art bends
     like a sleeve.
   - The top of each limb follows the body bone, so the limb grows out of
     the fur.
   - A simple velocity-skinning drag makes the fur's edge trail fast moves.
3. **Rig** (`rig/pose.py`, plain Python):
   - the legs are two-bone IK, and the walk is a jog with planted feet that
     roll heel to toe;
   - the arms and head are FK;
   - the scarf is a 4-piece chain with a travelling wind wave;
   - the jump, duck and hit groups blend between key poses, and the swinging
     parts overshoot a little as they settle;
   - the spine bends in two pieces, and the torso squashes and stretches;
   - the elbows, hands and head trail the body, and the held poses breathe.

   Frames are drawn in the game's slope frame: the ground is the bottom line
   and the body stands world-upright on the 22 degree incline.
4. **Render** (`rig/build_rig.py`, Blender 5.2): the skinned parts are
   meshes whose vertices are written for each frame, and the rigid parts
   (head, hands, feet, ruff, scarf) are image planes on joint empties. Every
   frame is rendered flat with Cycles.
5. **Pack** (`pack.py`): 4x6 atlases (no side over 2048 px), the JSON, the
   fallback poses and the podium image.

```sh
cd rig
python -I parts.py
blender -b --factory-startup --python build_rig.py -- --out build/render --named build/named
cd ..
python -I pack.py --render rig/build/render --named rig/build/named --out ../../public/art/runner
```

`python -I rig/preview.py out.png [group ...]` draws a quick contact sheet
with PIL, so you can tweak poses without starting Blender.

`strideFrac` in the JSON is the ground covered in one walk cycle, as a
fraction of the walking height. `walkUnitsPerFrame` in `src/game/poses.ts`
matches it at the starting speed.
