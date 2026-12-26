# Demo script

Three to four minutes, for the CLAY Hackathon III submission (the form allows 3 to 5, YouTube preferred). Testnet SUI has no value: say that on camera.

Before recording: open https://energized-whale-634.convex.site on a laptop and a phone, with Slush on testnet and some testnet SUI. Join the daily challenge the day before with two or more wallets, so there is a paid one to show under Earlier challenges.

1. **Gameplay first (30 s).** No talking over a title card. Jump a small snowball, hold to clear a big one, duck an owl, land a near miss, grab the golden ice star and smash through. "This is Lofi's Climb, an endless runner starring Lofi the Yeti."
2. **Phone (20 s).** The JUMP and DUCK buttons. Turn on flight mode and play again: the free trial needs no wallet and no internet.
3. **Join the daily challenge (60 s).** Press Challenge mode and point at the prize, the entry fee and the rules. Join: one approval pays the fee and starts the run, and the contract draws a random course with `sui::random`. Play, save, and show your row turn from "…" to a tick.
4. **The proof (20 s).** Open the save transaction on Suiscan and show the `RunSaved` event with the points and the input log. "The whole run is in there. Anyone can replay it."
5. **Catching a cheat (40 s).** Record this part on a local network with `pnpm exec tsx scripts/contest-e2e.ts`, and say so. Ten players join and one claims 50,000 points too many. Show the last lines: the contract replays that run and removes it, then pays the five best.
6. **The payout (40 s).** Open an earlier challenge and show the winners' shares and the platform's 10%. "The contract pays. If only one player joins, the fee goes back."
7. **Close (15 s).** "The same integer simulation runs in TypeScript and in Move, held together by 240 recorded runs." Show the link and the repo.

Do not show a private key, a recovery phrase, or a balance as if it had value.
