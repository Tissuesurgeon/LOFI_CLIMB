# Demo script

Three to four minutes, for the CLAY Hackathon III submission (the form allows 3 to 5, YouTube preferred). Testnet SUI has no value: say that on camera.

Before recording: open https://energized-whale-634.convex.site on a laptop and a phone, with Slush on testnet and some testnet SUI. Set a prize challenge the day before with a short closing time, so there is a paid one to show.

1. **Gameplay first (30 s).** No talking over a title card. Jump a small snowball, hold to clear a big one, duck an owl, land a near miss, grab the golden ice star and smash through. "This is Lofi's Climb, a free endless runner starring Lofi the Yeti."
2. **Phone (20 s).** The JUMP and DUCK buttons. Turn on flight mode and play again: practice needs no wallet and no internet.
3. **Ranked run on Sui (60 s).** Press Ranked run and point at the week's trail and objective. Start: the wallet asks once, and the contract draws a random course with `sui::random`. Play, save, and show your row turn from "…" to a tick.
4. **The proof (20 s).** Open the save transaction on Suiscan and show the `RunSubmitted` event with the points and the input log. "The whole run is in there. Anyone can replay it."
5. **Catching a cheat (40 s).** Record this part on a local network with `pnpm exec tsx scripts/prize-e2e.ts --ranked`, and say so. A player claims 5,000 points too many. Show the last lines: the false run leaves our board, then the contract replays it and removes it.
6. **Prize challenge (40 s).** Set one: name, prize in testnet SUI, paid places. The prize is locked in the contract. Then open the paid one and show that the winner was sent the prize. "Entry is free. The contract pays."
7. **Close (15 s).** "The same integer simulation runs in TypeScript and in Move, held together by 240 recorded runs." Show the link and the repo.

Do not show a private key, a recovery phrase, or a balance as if it had value.
