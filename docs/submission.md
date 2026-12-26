# Submission

CLAY Hackathon III, track "Build a mini-game featuring Lofi". Form: https://hackathon.lofitheyeti.com. It runs to the end of 2026.

| Field | Required | Value |
| --- | --- | --- |
| Project title | yes | Lofi's Climb |
| Description | yes | An endless runner starring Lofi the Yeti. Jump snowballs, duck owls and chase near misses. Every run is deterministic, so Sui can replay it from its inputs and remove a false score. Play the free trial with no wallet, even offline. Or join the daily or weekly challenge for a small testnet entry fee: a Move contract holds the fees, pays the best half of the players (up to five), and refunds everyone when too few join. |
| Project logo (1:1, JPG or PNG) | yes | `apps/game/public/logo-1024.png` |
| Public GitHub repository | yes | https://github.com/Tissuesurgeon/LOFI_CLIMB (public) |
| Demo video, 3 to 5 min | yes | record [demo-script.md](demo-script.md), upload to YouTube |
| Website | optional | https://energized-whale-634.convex.site |
| Additional documentation | optional | the README and this `docs/` folder |
| Package ID | optional | `0x6ff183dcab398a1dd7e2f9d11d734b5f4f110d7d9737b9c7433857b22d4a2772` (Sui testnet) |

Before submitting:

- [ ] Fresh deploy, then a full run on the live URL on a laptop and a phone.
- [ ] `pnpm -r build && pnpm -r test && pnpm lint:wording` pass.
- [ ] The repo is public and the README matches what the game does.
- [ ] GitHub "About" box: a short description and the website link.
- [ ] Open the form early. Step 1 of 4 asks for a lead name, an email and a contact handle. The other steps were not readable from outside.

No exact closing time is published ("through the end of the year"), so submit by 30 December 2026.
