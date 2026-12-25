# Demo script

Three to five minutes, for the CLAY Hackathon III submission (YouTube preferred). Testnet SUI has no value: say that on camera.

1. **The pitch (20 s).** "Lofi's Climb is a free endless runner starring Lofi the Yeti. Every run is a deterministic simulation, so Sui can replay it and check the score."
2. **Practice, no wallet (60 s).** Open the game and press Play. Jump a small snowball, hold for a high jump over a big one, duck under a mid owl. Land a near miss so "+50 near miss" shows. Point at the weekly challenge panel and its progress bar.
3. **Run over (20 s).** Show the breakdown (distance, obstacles, near misses, snowflakes), "New best!" and Run again. Then press "Race your best" to show the ghost.
4. **Phone and offline (30 s).** Show the phone layout with the JUMP and DUCK buttons. Turn the network off, reload, and play: practice still runs.
5. **Weekly leaderboard (20 s).** Open it: the modifier chip, the Monday 00:00 UTC reset, the podium.
6. **Connect Slush (30 s).** Connect on Testnet. The player pays their own testnet gas and the page never holds a key.
7. **Ranked run on Sui (60 s, once ranked runs ship).** Start a ranked run: one approval draws the seed with `sui::random`. Play, then save: the Move module replays the input log and checks the points. Open the transaction on Suiscan and show the `RunVerified` event, then the board with your row.
8. **Under the hood (20 s).** Show `packages/sim` and the golden vectors that pin TypeScript and Move together. Close on the package id and the repo link.

Do not show a private key, a seed phrase, or a balance as if it had value.
