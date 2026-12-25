# Submission

CLAY Hackathon III, track "Build a mini-game featuring Lofi". Form: https://hackathon.lofitheyeti.com. It runs to the end of 2026.

| Field | Required | Value |
| --- | --- | --- |
| Project title | yes | Lofi's Climb |
| Description | yes | A free endless runner starring Lofi the Yeti. Jump snowballs, duck owls, chase near misses and a weekly challenge. Runs are deterministic, so Sui can replay a run's inputs and verify its score. Anyone can set a challenge with a testnet prize locked in a Move contract: entry is free, false scores are removed by replay, and the contract pays the winners. Practice plays offline with no wallet. No wagering. |
| Project logo (1:1, JPG or PNG) | yes | `apps/game/public/logo-1024.png` |
| Public GitHub repository | yes | this repository (make it public before submitting) |
| Demo video, 3 to 5 min | yes | record [demo-script.md](demo-script.md), upload to YouTube |
| Website | optional | the Pages URL from [deploy.md](deploy.md) |
| Additional documentation | optional | the README and this `docs/` folder |
| Package ID | optional | `packageId` in `deployments/testnet.json`, after `pnpm run deploy:contract` |

Before submitting:

- [ ] Fresh deploy, then a full run on the live URL on a laptop and a phone.
- [ ] `pnpm -r build && pnpm -r test && pnpm lint:wording` pass.
- [ ] The repo is public and the README matches what the game does.
- [ ] Art: only official Lofi art with written permission from the Lofi team.
