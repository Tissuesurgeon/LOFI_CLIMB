# Security

The server trusts a Telegram user only after the init data HMAC matches. A forged or expired init data gets 401. A repeated hash gets 401.

The link message is built on the server, stored with a single-use nonce, and expires in 10 minutes. The signature must recover to the address being linked. One address belongs to one Telegram user. Replacing an address needs an explicit confirm.

A reported run is loaded from the chain. The transaction sender must be the linked address. The client does not get to send the altitude.

`climb` is not public. Tests call a test-only function. Abort paths after the draw do the same writes, so a caller cannot cheaply filter one outcome by gas.

The game asks the player's own wallet to sign. It does not contain a sponsor key or a player key. Look-alike sites are outside this repo: the proof screen shows the package id so a player can compare it.

A testnet reset invalidates the published ids in `deployments/testnet.json`. Republish and run `scripts/sync-env.ts` after that. Do not point this build at any other network.
