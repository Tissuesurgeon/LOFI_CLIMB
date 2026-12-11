# Lofi's Jump: rules and points

Every number here lives in one table, [packages/sim/src/params.ts](../packages/sim/src/params.ts). The Move verifier reads the same integers from GameConfig, and the golden vectors pin both together. Units: 100 units = 1 m, 60 ticks per second.

## A run

- Lofi runs right at `v = min(22 + floor(x / 20,000), 28)` units per tick: 13.2 m/s at the start, 16.8 m/s from 1.2 km.
- **Jump** (Space, tap): a tap peaks at 144 units (1.44 m), a full hold at 254. Holding jump lowers gravity from 4 to 2 for up to 10 rising ticks. A full jump lasts 24 ticks (0.4 s).
- **Duck** (Down, swipe down): on the trail Lofi's box shrinks from 320 to 180 units tall. In the air, Down is a fast fall (gravity 8).
- A jump press less than 3 ticks after the previous accepted press is ignored. A press in the air does not jump: there is no double jump and no buffered jump. (The game client keeps a press made in the last 10 ticks before landing and sends it on the landing tick. The sim, and the input log, only ever see a press on the ground.)
- Inputs that change nothing (a release of a key that is not held, a second press while held) are ignored the same way in TypeScript and Move.
- The run ends at the first touch of an obstacle's box, or when Lofi's centre is over a crevasse while he is on the trail. A run is capped at 24,000 ticks (6 min 40 s), so a challenge can always replay it in one transaction.

## Obstacles

| Obstacle | Size (units) | From | Pass it by | Clear points |
| --- | --- | --- | --- | --- |
| Ice spikes | 80–120 tall, 80–240 wide (capped, see below) | start | jumping | 10 |
| Snow boulder | 110–170 square (capped, see below) | 200 m | jumping | 10 |
| Owl, low | 40–180 above the trail, 56 wide | 400 m | jumping | 15 |
| Owl, mid | 200–330 above the trail | 400 m | ducking | 15 |
| Owl, high | 340–470 above the trail | 600 m | staying on the trail (a jump hits it) | 15 |
| Crevasse | a 120–240 gap in the trail | 300 m | jumping | 20 |

- Once unlocked, kinds are drawn with weights spikes 6, boulder 2, low owl 1, mid owl 2, high owl 1, crevasse 2.
- The gap after an obstacle is in `[40 v, 80 v)` units at that obstacle's speed (0.67 to 1.33 s of running).
- Half of the gaps hold a snowflake, centred in the gap at 60–260 units up, in a 40 × 40 box. One in 25 is golden.
- Only one obstacle and one snowflake are live at a time, which keeps the verifier's work per tick constant.

## Points

- **Distance:** 1 point per metre, `floor(x / 100)`.
- **Clears:** spikes or boulder 10, owl 15, crevasse 20. An obstacle counts when its right edge passes Lofi's left edge.
- **Near miss:** if the smallest clearance over all ticks Lofi overlapped the obstacle is at most 12 units, add 50 × combo. The combo counts near misses in a row, capped at 4. An ordinary clear resets it.
- **Snowflakes:** 5 points, golden 50.

Points are `distance + bonus` and are only ever computed by the sim, in the browser for display and in `sim.move` for the record.

## Weekly modifiers

The week's seed picks one: `modifier = seed mod 6`.

| Id | Week | Changes |
| --- | --- | --- |
| 0 | Blizzard Week | a snowflake in every gap, golden 1 in 15 |
| 1 | Owl Migration | owl weights 3 / 6 / 3, owls from 200 m, high owls from 300 m |
| 2 | Low Gravity | gravity 3, 1 while held, fast fall 6 |
| 3 | Crevasse Country | crevasse weight 6, from 100 m |
| 4 | Speed Week | v from 26 up to 32 |
| 5 | Night Shift | near miss within 16 units |

## Weekly objectives

The seed also picks the objective: `objective = (seed >> 16) mod 6`. Meeting it in one run adds 500 to the weekly score once.

| Id | Objective |
| --- | --- |
| 0 | Dodge 5 owls in one run |
| 1 | Clear 10 crevasses in one run |
| 2 | Collect 40 snowflakes in one run |
| 3 | Score 3,000 points in one run |
| 4 | 3 near misses in a row |
| 5 | Reach 1,500 m |

## Values tuned from the rules file

The rules file lists its numbers as tunable design values. Three changed, because with the listed values some obstacles cannot be cleared at all:

1. **Speed.** The rules give `v = min(10 + floor(x / 20,000), 16)`. A full jump spends 17 ticks at or above 120 units. At 10 units per tick that is 170 units of travel, but clearing a 240-wide, 120-tall spike cluster needs Lofi's 120-wide box to travel 360 units above it. The speed is now 22 to 28, the same 6-step ramp.
2. **Width caps.** A jump-over obstacle is never wider than `clearWidth(h, v) = (N − 5) × v − 120`, where N is the number of ticks a full jump spends at or above the obstacle's top `h`. That leaves 5 ticks of timing margin. Spike widths are drawn in 80–240 and capped. Low owls are 56 wide and always fit from 22 units per tick (they would fall back to mid owls otherwise).
3. **Boulders.** The rules give a fixed 170 × 170 boulder, which only fits the margin above 32 units per tick. A boulder now draws a size in 110–170 and steps down by 10 until it fits, so the largest at top speed is 160.

Everything else (hitboxes, jump, gravity, the gap rule, owl bands, crevasses, snowflakes and the points table) is as listed.

## Balance notes

- Frame-perfect play can take a near miss on almost every obstacle: the bot that writes the golden vectors reaches 6,000 points in as few as 1,900 ticks that way. Without near misses, a 6,000-point run is about 3 km and 10,000 to 12,000 ticks. Gas is measured on the long kind.
- Badge thresholds (3,000 and 10,000 lifetime best) stay at the design values until there is real play data.
