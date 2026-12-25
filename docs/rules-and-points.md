# Lofi's Jump: rules and points

Every number here lives in one table, [packages/sim/src/params.ts](../packages/sim/src/params.ts). The Move verifier reads the same integers from GameConfig, and the golden vectors pin both together. Units: 100 units = 1 m, 60 ticks per second.

## A run

- Lofi runs right at `v = min(12 + floor(x / 2,000), 22)` units per tick: 7.2 m/s at the start, 13.2 m/s from 200 m.
- **Jump** (Space, tap): a tap peaks at 225 units (2.25 m) and lasts 27 ticks. A full hold peaks at 325 and lasts 33 ticks (0.55 s). Rising gravity is 2, or 1 for up to 8 ticks while jump is held. Falling gravity is 3, so Lofi comes down faster than he goes up.
- **Duck** (Down, swipe down): on the trail Lofi's box shrinks from 320 to 180 units tall. In the air, Down is a fast fall (gravity 8).
- A jump press less than 3 ticks after the previous accepted press is ignored. A press in the air does not jump: there is no double jump and no buffered jump. (The game client keeps a press made in the last 10 ticks before landing and sends it on the landing tick. The sim, and the input log, only ever see a press on the ground.)
- Inputs that change nothing (a release of a key that is not held, a second press while held) are ignored the same way in TypeScript and Move.
- The run ends at the first touch of an obstacle's box, unless the golden ice star's power is on and the obstacle is a snowball. A run is capped at 24,000 ticks (6 min 40 s), so a challenge can always replay it in one transaction.

## Obstacles

| Obstacle | Size (units) | From | Pass it by | Clear points |
| --- | --- | --- | --- | --- |
| Small snowball (`spikes` in the code) | 80 square | start | jumping | 10 |
| Big snowball (`boulder`) | 100-145 square (capped, see below) | 100 m | jumping | 20 |
| Owl, low | 40-180 above the trail, 90 wide | 140 m | jumping | 15 |
| Owl, mid | 200-330 above the trail | 140 m | ducking | 15 |
| Owl, high | 340-470 above the trail | 280 m | staying on the trail (a jump hits it) | 15 |

- The first obstacle is 16 m up the trail. Once unlocked, kinds are drawn with weights small snowball 5, big snowball 4, low owl 1, mid owl 3, high owl 2.
- The gap after an obstacle is in `[72 v, 144 v)` units at that obstacle's speed (1.2 to 2.4 s of running).
- Half of the gaps hold a snowflake, centred in the gap at 60-260 units up, in a 40 x 40 box. One in 12 is a **golden ice star** instead, about one every 40 seconds.
- Only one obstacle and one snowflake are live at a time, which keeps the verifier's work per tick constant.
- A jump-over obstacle is never wider than `clearWidth(h, v) = (N - 5) x v - 120`, where N is the number of ticks a full jump spends at or above the obstacle's top `h`. That leaves 5 ticks of timing margin.
- Crevasses stay in the table for the verifier but have weight 0.

## The golden ice star

- Picking one up gives 50 points and 900 ticks (15 s) of power. A second star starts the 15 s again; time does not add up.
- With the power on, running into a small or big snowball smashes it. Lofi keeps going, and it gives its usual clear points once he is past it.
- Owls still end the run.
- A smash is not a near miss, and it leaves a near-miss combo as it was.
- A smashed snowball stays harmless, even if the power runs out while Lofi is on top of it.

## Points

- **Distance:** 1 point per metre, `floor(x / 100)`.
- **Clears:** small snowball 10, big snowball 20, owl 15. An obstacle counts when its right edge passes Lofi's left edge.
- **Near miss:** if the smallest clearance over all ticks Lofi overlapped the obstacle is at most 12 units, add 50 × combo. The combo counts near misses in a row, capped at 4. An ordinary clear resets it.
- **Snowflakes:** 5 points, golden ice star 50.

Points are `distance + bonus` and are only ever computed by the sim, in the browser for display and in `sim.move` for the record.

## Weekly modifiers

The week's seed picks one: `modifier = seed mod 6`.

| Id | Week | Changes |
| --- | --- | --- |
| 0 | Blizzard Week | a snowflake in every gap, golden ice star 1 in 24 |
| 1 | Owl Migration | owl weights 2 / 5 / 3, owls from 60 m, high owls from 150 m |
| 2 | Low Gravity | gravity 1 rising and 2 falling, jump speed 24, fast fall 4; every jump peaks at 300 and lasts 41 ticks |
| 3 | Snowball Week | small snowball weight 3, big 6, big ones from 40 m |
| 4 | Speed Week | v from 15 up to 26 |
| 5 | Night Shift | near miss within 16 units |

## Weekly objectives

The seed also picks the objective: `objective = (seed >> 16) mod 6`. Meeting it in one run adds 500 to the weekly score once.

| Id | Objective |
| --- | --- |
| 0 | Dodge 5 owls in one run |
| 1 | Clear 10 big snowballs in one run |
| 2 | Collect 40 snowflakes in one run |
| 3 | Score 3,000 points in one run |
| 4 | 3 near misses in a row |
| 5 | Reach 1,500 m |

## Balance notes

- Frame-perfect play can take a near miss on almost every obstacle: the bot that writes the golden vectors reaches 6,000 points far sooner that way. The longest 6,000-point golden run takes 16,557 ticks. Gas is measured on the long kind.
- Badge thresholds (3,000 and 10,000 lifetime best) stay at the design values until there is real play data.
