# Lofi's Climb

![Lofi running up the icy trail](docs/art/gameplay.png)

A free endless runner starring Lofi the Yeti, built on Sui for CLAY Hackathon III. Lofi climbs an icy mountain trail. Jump the rolling snowballs, duck the owls, and grab snowflakes. Every run is a deterministic simulation from one seed, so any run can be replayed exactly from its inputs. That is what lets Sui check a score instead of trusting it.

It is a responsive browser game. It installs to a phone's home screen and the free trial plays offline. There are two ways to play: a **free trial** with no wallet and no limits, and a **challenge mode** with a daily and a weekly round, where players pay a small testnet entry fee and the best scores share it.

**Play it: https://energized-whale-634.convex.site**

The contract on Sui testnet: [`0x6ff183…4a2772`](https://suiscan.xyz/testnet/object/0x6ff183dcab398a1dd7e2f9d11d734b5f4f110d7d9737b9c7433857b22d4a2772)

## Try it in 60 seconds

1. Open the link on a phone or a laptop and press **Free trial**. No wallet needed.
2. Tap to jump, hold to jump higher, swipe down to duck. Skim a snowball for a near-miss bonus.
3. Press **Challenge mode**, connect Slush on testnet, and join today's challenge. Play and save your score on Sui. A tick appears once the server has replayed your run.

## Play

- **Space / Up / tap:** jump. Hold for a higher jump.
- **Down / swipe down:** duck. In the air it is a fast fall.
- **Space / Enter / tap** after a crash: run again.

On a portrait phone the game shows big JUMP and DUCK buttons.

The free trial needs no wallet: open the game and press Free trial. Your best and your last run's ghost stay on the device. "Race your best" replays your best run as a translucent Lofi beside you.

## Points

| What | Points |
| --- | --- |
| Distance | 1 per metre |
| Small snowball | 10 |
| Big snowball | 20 |
| Owl (jump the low ones, duck the middle ones, stay down for the high ones) | 15 |
| Near miss (a clearance of 12 units or less) | 50 × combo, combo up to 4 |
| Snowflake / golden ice star | 5 / 50 |

The trail speeds up as you climb. Every 700 m the sky changes: day, dusk, night, blizzard.

## Challenge mode

| | Daily | Weekly |
| --- | --- | --- |
| Round (UTC) | midnight to midnight | Monday to Monday, 00:00 |
| Runs per entry | 10 | 30 |
| Entry closes | 15 minutes before the end | 15 minutes before the end |
| Scores are checked for | 30 minutes | 1 hour |

- **Entry** is once per wallet and round, and everyone in a round pays the same. On testnet it is a test fee of 0.2 testnet SUI. A server setting makes it follow the SUI price, so that it stays near $2.
- **Winners** are the best half of the players, at least 1 and at most 5: with 10 or more players the top 5 win, with 6 the top 3, with 2 the top 1.
- **The fees:** 10% goes to the platform's treasury wallet and 90% to the winners.
- **Refunds:** with only one player, or no saved scores, everyone gets the full fee back and the treasury gets nothing.

| Winners | Share of the 90% |
| --- | --- |
| 1 | 100% |
| 2 | 60, 40 |
| 3 | 50, 30, 20 |
| 4 | 38, 26, 20, 16 |
| 5 | 35, 22, 18, 13, 12 |

When every winning place is filled, even the last one gets back more than the fee. If fewer players than winning places saved a score, they share the whole 90%.

Every run gets its own random course from the contract and lasts up to 2 minutes. Your best run counts. After the end, every score that could win is replayed. False ones are removed, and the contract sends the prizes. Anyone can trigger the payout, so it does not depend on our server. How it is protected, and what it cannot stop: [docs/security.md](docs/security.md).

## Trails and goals

The trail changes each week in the free trial and the weekly challenge, and each day in the daily challenge. The free trial also has a goal for the week:

- **Modifiers:** Blizzard Week, Owl Migration, Low Gravity, Snowball Week, Speed Week, Night Shift.
- **Objectives:** dodge 5 owls, clear 10 snowballs, collect 40 snowflakes, score 3,000, 3 near misses in a row, reach 1,500 m.

Full rules and every number: [docs/rules-and-points.md](docs/rules-and-points.md). All numbers live in one table, [packages/sim/src/params.ts](packages/sim/src/params.ts).

## Where Sui comes in

The simulation in `packages/sim` (`@lofi/sim`) uses integers only: no floats, no clock, no `Math.random`. Its random numbers come from xorshift64 seeded by the run seed. The same seed and the same input log always give the same run and the same points. 240 golden vectors in `packages/sim/vectors/golden.json` pin this down.

Challenge runs build on that. The run seed is drawn with `sui::random`, and the run plays locally. The input log and the claimed points are then saved on chain, where a Move module can replay them. `scripts/vectors-to-move.ts` turns the golden vectors into Move tests, so the TypeScript and Move versions must agree.

Saving is cheap because the on-chain replay runs only when someone doubts a score: `contest::remove_false` replays the run and removes it if the claim was wrong.

Status: the free trial and challenge mode are live on Sui testnet. The ids are in [deployments/testnet.json](deployments/testnet.json).

## Wallet

Players connect their own wallet (Slush first, any Wallet Standard wallet works) and pay their own testnet gas. Testnet SUI has no value: get it at https://faucet.sui.io. The page never holds a key. The server holds one, for the score checker. It can set the entry fee of later rounds, within limits, and cannot touch a round's money. On a phone with no wallet in the browser, use Open in Slush.

## Architecture

```mermaid
flowchart LR
  player[Player wallet] --> game[apps/game]
  game --> sim[packages/sim]
  game --> server[apps/server on Convex]
  game --> chain[Sui testnet]
  server --> chain
  contracts[contracts Move] --> chain
```

| Path | What it is |
| --- | --- |
| `apps/game` | Vite + React HUD and screens, Phaser 3 scene, PWA |
| `packages/sim` | Deterministic integer simulation, course generator, input log codec |
| `packages/sdk` | Transaction builders and chain reads |
| `contracts` | Move package |
| `apps/server` | Convex: a live copy of the rounds and boards, the score checker, board names |

## Local dev

```bash
pnpm install
pnpm run dev        # Convex and the game together
pnpm -r build
pnpm -r test
pnpm lint:wording
```

Node 22 and pnpm 11. `VITE_BURNER_WALLET=true` is for local development only.

## Deploy

`pnpm run deploy:all`, after the one-time steps in [docs/deploy.md](docs/deploy.md).

## Testing

`pnpm -r test` covers the sim (including the golden vectors), the SDK, the game and the server. `scripts/contest-e2e.ts` plays whole rounds, a cheat and a refund included, on a local Sui network. `scripts/upgrade-e2e.ts` upgrades the contract in the middle of a round. `pnpm exec playwright test` skips until a live server is set. The device checklist is [docs/test-matrix.md](docs/test-matrix.md).

## Fairness

The free trial has every feature of the climb and never asks for money. Challenge mode is a paid contest of skill: players put in the prize, and most of them do not win it back. It runs on testnet only, where SUI has no value.

Before it could use real SUI it would need a contract audit, better protection against bots and extra wallets, and legal advice, because many countries regulate paid contests.

## Art

Lofi the Yeti belongs to the Lofi team. The art in this repo is not official Lofi art. See [apps/game/ASSETS.md](apps/game/ASSETS.md).

## License

MIT. See [LICENSE](LICENSE).
