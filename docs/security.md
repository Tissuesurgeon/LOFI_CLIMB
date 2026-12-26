# Security

Testnet only. Testnet SUI has no value. The contract has not been audited: it needs that, and a redesign of the points under "Known limits", before it could hold anything of value.

## The prize

- The prize sits inside the challenge object on Sui. No admin function can reach it. It leaves in two ways only: `settle` pays the winners and returns unfilled places to the creator, or the creator calls `cancel` before the first try.
- Anyone can call `settle` after checking ends, so a prize does not depend on our server.
- The creator cannot enter. Each try gets its own random course, so inputs cannot be copied between players. A try must be saved within 10 minutes of starting, and no sooner than the run takes to play.
- A saved score is a claim with its inputs. `remove_false` replays it. A false one is removed and its player is barred from that challenge. A true one cannot be removed. Every removal leaves at least 30 more minutes of checking.

## Ranked runs

- There is no prize on the weekly board. A saved run is a claim with its inputs, like a prize try, and `challenge` replays it and removes a false one.
- The game's board hides a false run as soon as the server has replayed it. The contract's board may hold it until the server's wallet, or anyone else, sends `challenge`.
- A false run does not bar its player: they can save an honest one.


- The chain is the truth. Convex keeps a copy that can be rebuilt. A wrong copy can show a wrong board, but it cannot move a prize.
- The checker holds one key, as a Convex secret. It has no special rights: it pays gas for `remove_false`, `relist`, `settle` and `challenge`, which anyone may call. Losing it costs the coins in that wallet.
- The public `refresh` action takes only a transaction digest, reads that transaction from the chain itself, and is rate limited.

## Sign-in

Only needed to pick a display name. The server makes a message with a single-use code that lasts a few minutes. A reused or expired code, or another wallet's signature, is refused. Sessions last a week and only their hash is stored.

## The page

The game asks the player's own wallet to sign. It holds no key. An unsaved prize or ranked run is kept in the browser's storage: changing it there only makes a false claim, which the replay catches.

## Known limits

- **Bots.** The replay proves a run follows the rules, not that a person played it.
- **Several wallets.** One person can enter with more than one.
- **Spam.** A false score costs little to send and up to about 1.2 testnet SUI to remove. If the checker wallet runs dry and nobody else steps in, a false score could be paid.
- **Titles.** Anyone can write one. They are shown as plain text, and the owner can hide them.
