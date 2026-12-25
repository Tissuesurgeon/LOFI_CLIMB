# World art

`build.py` makes everything around Lofi from the painted originals in
`public/art/runner/`, and writes WebP files to `public/art/runner/world/`.

```sh
python -I build.py              # everything, a few seconds
python -I build.py owl trail    # only some: owl, balls, trail, sky, star
```

It needs Python 3 with numpy and Pillow.

- **owl**: one drawing cut into body, wings and tail, then posed into an
  8-frame flap. The script prints the frame size, the origin (middle of the
  head and chest) and the height of the body; `OWL` in
  `src/game/RunScene.ts` must match them, because the body fills the hit box.
- **balls**: three snowball surfaces that rotate, one light and outline that
  stays still on top, and the snow pushed up in front.
- **trail**: the painted trail without the pink cut-out edge, with drifts and
  glints. It repeats sideways. The last two rows are clear on purpose, or a
  hairline shows above the snow.
- **star**: the golden ice star that gives Lofi his power, with its glow.
- **sky**: a gradient for each time of day, stars, moon, clouds, and the far
  and near mountains as cut-outs. The mountains are saved in daylight only;
  the game grades them for dusk, night and blizzard with the colours in
  `src/game/atmosphere.ts`.
