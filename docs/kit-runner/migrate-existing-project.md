# Changing the existing project's game to Lofi's Climb (game only)

Use this in **Cursor Agent mode** on the existing project at `/home/richy/Desktop/lofi's_climb`. Paste the steps one at a time, and do not start the next until the check at the end of the current step passes.

This is a **game-only** change. You are replacing the ledge-climbing scene in `apps/game` with a Chrome-dino-style endless runner called **Lofi's Climb**.

**Do not touch** `contracts/`, `packages/sdk`, `apps/server`, `deployments/`, or the existing chain layer (`apps/game/src/chain/`). Do not add `packages/sim`. Do not republish a Move package, measure gas, or invent a new on-chain verifier. If the runner needs a score or a "start run" hook, put a small local interface in the game (like the existing `mockClimb.ts`) and implement it with local or mock data. Wiring real on-chain run saving to the runner is **out of scope**.

Art and the visual spec live in this kit: `docs/kit-runner/images/` (the same files as `runner-art/` on the design box). The canonical look is `docs/kit-runner/images/climb-gameplay-mockup.jpg`. Positions, colours and fonts are in `docs/kit-runner/.cursor/rules/lofi-jump.mdc` under **Visual spec**. Use those for the scene and HUD only; ignore any contract, sim-package or gas sections in the kit.

Existing files you will replace or rewrite in `apps/game`: `src/game/ClimbScene.ts`, `tension.ts`, `mockClimb.ts`, `climbFlow.ts`, `audio.ts`, `src/screens/loop.ts`, `results.tsx`, `FreePlay.tsx`, `Meta.tsx`. Keep wallet connect, the device layer, Shell, i18n, and the PWA setup. The Connect Slush pill on the HUD should open the existing connect flow, not a new one.

---

## Step 0: Don't overwrite uncommitted work

```text
In the repo root, run git status and git diff --stat. List every uncommitted file and summarise what it looks like it is for. Do not edit, restore, or overwrite any of those files, and do not create a branch or commit until I say the list is fine. Stop here and show me the list.
```

Check: you have printed the uncommitted files and you have not changed anything.

---

## Step 1: Point the game at the mockup and rename it Lofi's Climb

```text
Copy docs/kit-runner/images/* into apps/game/public/art/ref/ so the mockup is in the game tree. In apps/game only, keep user-facing names as "Lofi's Climb": document.title, the PWA manifest name and short_name, index.html title, and strings in src/i18n/en.json (and any other game copy). Leave contracts, server, SDK and comments in chain/ alone.

Run: pnpm --filter game dev
```

Check: the browser tab and the first screen say "Lofi's Climb". You have not changed any file outside `apps/game`.

---

## Step 2: Local runner rules (in the game, not a new package)

```text
Create a small local module under apps/game/src/game/runner/ (for example sim.ts, not a new workspace package) that runs a fixed 60 ticks per second, integer-friendly world units (100 units = 1 metre), and exposes step(state, input) plus a way to start a fresh run.

Rules to implement now:
- Jump starts only on the ground. Space/Up/tap starts a jump; holding applies lower gravity for a higher jump; Down/swipe-down ducks on the ground and fast-falls in the air.
- Obstacles: ice spikes, snow boulders (from 200 m), snowy owls at low, mid and high bands (from 400 m / 600 m for high), crevasses (from 300 m), snowflakes, with golden snowflakes about 1 in 25.
- Speed: 6 m/s at the start, stepping up every 200 m, cap 9.6 m/s at 1,200 m.
- Points: 1 per metre; 10 for spikes or a boulder, 15 for an owl, 20 for a crevasse; a near miss (tight clearance) scores 50 × combo (combo 1–4, reset on an ordinary clear); a snowflake is 5, a golden one 50.
- The run ends on the first collision (or falling into a crevasse).

Add unit tests for jump height (tap vs hold), ducking under a mid owl, dying on a high owl if you jump, near-miss combo, and a short scripted run's points.

Run: pnpm --filter game test
```

Check: the new tests pass. There is still no `packages/sim` and no contract change.

---

## Step 3: The playfield, matching the mockup

```text
Replace the ledge climb scene with a Phaser 3 runner scene driven by the local sim. Use a requestAnimationFrame accumulator so the sim steps at 60 ticks per second and drawing interpolates between ticks.

Look like docs/kit-runner/images/climb-gameplay-mockup.jpg (and the Visual spec in the kit rules): pale blue sky and falling snow, snowy mountains, a blue ice-cliff trail that rises slightly to the right, Lofi in a red scarf running left to right, ice-spike clusters, a snowy owl, snow boulders, crevasses and snowflakes. Placeholder art is fine if it matches that style; use the kit images as the reference.

Lofi stays in a fixed screen slot (about x 25–46%, y 38–76% of the game area) and the world scrolls. Do not hook this up to wallet transactions.

Run: pnpm --filter game dev
```

Check: opening the game shows Lofi running on the icy trail with at least spikes and an owl, in the mockup's colours, with no wallet prompt required.

---

## Step 4: Controls and a one-tap restart

```text
Wire controls to the sim: Space or Up (or a tap) jumps, hold for a higher jump, Down or swipe-down ducks. On game over, after a short 300 ms guard so a panicked tap is ignored, Space, Enter or a tap starts a new run at once.

Run: pnpm --filter game dev
```

Check: you can jump, hold for a higher jump, duck under a mid owl, crash, and start again with one tap. Nothing asks you to approve a transaction.

---

## Step 5: HUD, exactly as the mockup

```text
Add the HUD as an overlay, positions as a percentage of the game area, matching climb-gameplay-mockup.jpg:

- Top-left: Weekly Challenge panel (title, a progress bar, for example "3/5 owls dodged") and a rank chip under it (for example "Week 49 / rank #17"). Practice can show a small Practice tag.
- Top-right: "POINTS" with a big outlined number (zero-padded like 04,820) and "BEST" under it.
- A "Weekly Leaderboard" button under the points (it can open a blank or coming-soon panel until Step 8).
- The existing Connect Slush control in the top-right corner of the chrome, using the current connect flow, not a new wallet stack.
- Bottom hint: "Space to jump, Down to duck" (on touch: "Tap to jump, swipe down to duck"), fading after the first few jumps.
- Floating "+50 near miss" (spelled correctly) over Lofi on a close shave.
- Every 100 m: flash the POINTS number and play a short chime.

Run: pnpm --filter game dev
```

Check: at 1280×720 the HUD lines up with the mockup (challenge panel, rank chip, POINTS, BEST, Weekly Leaderboard, hint). A near miss shows "+50 near miss". The score ticks up as you run.

---

## Step 6: Start screen and game-over screen

```text
Add a simple start screen (title "Lofi's Climb", a short line about jumping and ducking, a big Play button that starts practice with no wallet).

On crash, show a game-over card in the style of docs/kit-runner/images/runner-ui-result.jpg: the points, a short breakdown (distance, obstacles, near misses, snowflakes), a "So close!" line when you are just under your best, "Run again", and "Share ghost". Share ghost can copy a local link or the score; it does not need the server or a new contract. Do not add a "Save score on-chain" button in this prompt.

Run: pnpm --filter game dev
```

Check: a full play goes start → run → crash → game-over with the breakdown and a working Run again. Share ghost does something local (copy or a simple share sheet). Still no chain calls for the run.

---

## Step 7: Practice mode and offline play

```text
Practice is the default: no wallet, a random course, local best stored in the browser, instant restart. Keep the existing PWA so that after one visit the game still loads and practice still plays with the network off. Do not cache API or wallet pages in a new way that would break the existing app.

The Connect Slush pill can stay visible, but play must not depend on it.

Run: pnpm --filter game dev, play a run, then (after a first load) try the site offline or with the network throttled to offline.
```

Check: you can play and restart with no wallet, and practice still runs after the network is cut.

---

## Step 8: Weekly challenge and weekly leaderboard (local or mock data)

```text
Build the Weekly Challenge panel and a Weekly Leaderboard overlay in the style of docs/kit-runner/images/runner-ui-weekly-board.jpg: title, a modifier chip (for example "Blizzard Week"), a reset line (Monday 00:00 UTC), tabs if they fit, a short list of names and points, a Race ghost action that can replay a saved local run as a translucent Lofi, and a pinned "You" row.

Drive this from local or mock data only (a fixture, localStorage, or a tiny in-game store). Do not change the server or the on-chain leaderboard module.

Run: pnpm --filter game dev
```

Check: the challenge panel shows a title, a progress bar and a rank chip during a run. The Weekly Leaderboard button opens a board with mock or local rows. Nothing in contracts/ or apps/server was edited.

---

## Step 9: Mobile layout

```text
Match docs/kit-runner/images/runner-ui-mobile.jpg on a portrait phone: the same HUD scaled to the width, the playfield in the middle, and big Jump (hold = higher) and Duck buttons at the bottom in the same blue button style, with the hint "Tap to jump, swipe down to duck". Landscape can keep the desktop layout and use touch zones.

Run: pnpm --filter game dev, and resize to a 390×844 viewport (or a phone).
```

Check: on a tall narrow viewport you can play with the on-screen Jump and Duck buttons, and the HUD is still readable.

---

## Step 10: Take Telegram out of the game, then tidy copy

```text
In apps/game only, remove Telegram UI and imports (for example startParam, WebApp, initData, MainButton). Grep apps/game for telegram, initdata, startapp, WebApp and MainButton and delete or replace what is still in the game. Do not delete docs, scripts, server files or kit history in this prompt.

Grep apps/game for "Lofi's Climb" and leftover ledge copy (cash out, avalanche, climb a ledge) and switch the player-facing text to Lofi's Climb and runner wording. Keep pnpm lint:wording passing if that script already runs on game copy.

Run: pnpm --filter game test && pnpm --filter game build
```

Check: the game still builds and plays. `rg -i 'telegram|initdata|startapp' apps/game` is clean (or only mentions that Telegram was removed). The UI says Lofi's Climb.

---

## Done when

You can open the game, play a practice run with jump, hold-jump and duck, see the mockup HUD, crash, restart with one tap, open a weekly leaderboard of local or mock scores, and play on a phone-sized viewport, all without a wallet and without any change to the contract, server or SDK.
