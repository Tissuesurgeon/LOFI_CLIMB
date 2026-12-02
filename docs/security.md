# Security

Sign-in uses a wallet signature. The server builds the message, stores a single-use nonce for 10 minutes, and checks the signature before it issues an HMAC session. A wrong signer, an expired nonce, a reused nonce, or a tampered session gets 401. The address comes from the session only.

A player can set `referred_by` once, and never with their own code. Display names are short, unique, and checked against a small block list.

A reported run is loaded from the chain. The transaction sender must be the signed-in address, and the package must be ours. The client does not get to send the altitude. Crew scores are written only for members.

`climb` is not public. Tests call a test-only function. Abort paths after the draw do the same writes, so a caller cannot cheaply filter one outcome by gas.

CORS allows only the configured origins. Share previews escape stored names. Mutating routes are rate limited. The game asks the player's own wallet to sign. It does not contain a sponsor key or a player key.

A testnet reset invalidates the published ids in `deployments/testnet.json`. Republish and run `scripts/sync-env.ts` after that. Do not point this build at any other network.
