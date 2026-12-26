# Lofi's Climb

![Lofi running up the icy trail](docs/art/gameplay.png)

A free endless runner starring Lofi the Yeti, built on Sui for CLAY Hackathon III. Lofi climbs an icy mountain trail. Jump the rolling snowballs, duck the owls, and grab snowflakes. Every run is a deterministic simulation from one seed, so any run can be replayed exactly from its inputs. That is what lets Sui check a score instead of trusting it.

It is a responsive browser game. It installs to a phone's home screen and practice plays offline. Players can also set challenges with a testnet prize locked in a smart contract. Entry is always free. There is no wagering and nothing to pay for.

**Play it: https://energized-whale-634.convex.site**

The contract on Sui testnet: [`0xca285d…e1fb2e`](https://suiscan.xyz/testnet/object/0xca285d1a854fc75636ed05ff99e2f6143c9bdb8f213510ba339d55575fe1fb2e)

## Try it in 60 seconds

1. Open the link on a phone or a laptop and press **Play**. No wallet needed.
2. Tap to jump, hold to jump higher, swipe down to duck. Skim a snowball for a near-miss bonus.
3. Connect Slush on testnet, press **Ranked run**, and save your score to the weekly board on Sui. A tick appears once the server has replayed your run.

## Play

- **Space / Up / tap:** jump. Hold for a higher jump.
- **Down / swipe down:** duck. In the air it is a fast fall.
- **Space / Enter / tap** after a crash: run again.

On a portrait phone the game shows big JUMP and DUCK buttons.

Practice needs no wallet: open the game and press Play. Your best and your last run's ghost stay on the device. "Race your best" replays your best run as a translucent Lofi beside you.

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

## Prize challenges

Anyone can set a challenge: a name, a prize in testnet SUI, 1 to 5 paid places, the trail condition, and how long it stays open. One wallet approval locks the prize in the contract.

Playing is free apart from testnet gas. Each try gets its own random course from the contract and lasts up to 2 minutes. When the challenge closes, every score that could win is replayed. False ones are removed, and the prize goes straight to the winners' wallets. The contract does the paying, and anyone can trigger it. How it is protected, and what it cannot stop: [docs/security.md](docs/security.md).

## Weekly ranked runs

One board for everyone, reset every Monday at 00:00 UTC. The contract draws the week's trail and objective when the week's first run starts, and a new random course for every run. Your best score counts, and meeting the objective adds 500.

A saved run shows at once with a "…" mark. The server then replays it. A true run gets a tick. A false one leaves the game's board straight away, and the server's wallet asks the contract to replay it and remove it there too. Anyone can make that call.

## The weekly challenge

Practice also has one modifier and one objective each week, the same for every player. They are set by the calendar, so they can differ from the ranked ones:

- **Modifiers:** Blizzard Week, Owl Migration, Low Gravity, Snowball Week, Speed Week, Night Shift.
- **Objectives:** dodge 5 owls, clear 10 snowballs, collect 40 snowflakes, score 3,000, 3 near misses in a row, reach 1,500 m.

Full rules and every number: [docs/rules-and-points.md](docs/rules-and-points.md). All numbers live in one table, [packages/sim/src/params.ts](packages/sim/src/params.ts).

## Where Sui comes in

The simulation in `packages/sim` (`@lofi/sim`) uses integers only: no floats, no clock, no `Math.random`. Its random numbers come from xorshift64 seeded by the run seed. The same seed and the same input log always give the same run and the same points. 240 golden vectors in `packages/sim/vectors/golden.json` pin this down.

Ranked runs build on that. The run seed is drawn with `sui::random`, and the run plays locally. The input log and the claimed points are then saved on chain, where a Move module can replay them. `scripts/vectors-to-move.ts` turns the golden vectors into Move tests, so the TypeScript and Move versions must agree.

Saving is cheap because the on-chain replay runs only when someone doubts a score: `game::challenge` (ranked) and `prize::remove_false` (prizes) replay the run and remove it if the claim was wrong.

Status: practice, weekly ranked runs and prize challenges are live on Sui testnet. The ids are in [deployments/testnet.json](deployments/testnet.json).

## Wallet

Players connect their own wallet (Slush first, any Wallet Standard wallet works) and pay their own testnet gas. Testnet SUI has no value: get it at https://faucet.sui.io. The page never holds a key. The server holds one, for the score checker, with no special rights. On a phone with no wallet in the browser, use Open in Slush.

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
| `apps/server` | Convex: a live copy of the boards and challenges, the score checker, board names |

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

`pnpm -r test` covers the sim (including the golden vectors), the SDK, the game and the server. `scripts/prize-e2e.ts` plays ranked runs and whole prize challenges, cheats included, on a local Sui network. `pnpm exec playwright test` skips until a live server is set. The device checklist is [docs/test-matrix.md](docs/test-matrix.md).

## Ethics

The game is free. There is no wagering, no pay-to-play and nothing to purchase. Prizes come only from the person who sets a challenge, never from players. Testnet SUI has no value.

## Art

Lofi the Yeti belongs to the Lofi team. The art in this repo is not official Lofi art. See [apps/game/ASSETS.md](apps/game/ASSETS.md).

## License

MIT. See [LICENSE](LICENSE).
