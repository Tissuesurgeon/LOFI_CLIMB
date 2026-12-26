# Security

Testnet only. Testnet SUI has no value. The contract has not been audited: it needs that, and a redesign of the points under "Known limits", before it could hold anything of value.

## The fees

- Entry fees sit inside the round's object on Sui. No admin function can reach them. They leave in two ways only: `settle` pays the winners and the treasury's 10%, or `refund` returns each player's fee to that player.
- The entry fee, the treasury address and the rules are frozen when a round opens. The admin can change the treasury address, the price setter and the pause, for later rounds only. A pause stops new rounds and entries. It never blocks saving, payouts or refunds.
- Anyone can call `open_round`, `settle` and `refund`, so a round does not depend on our server. A round's times and trail come from the calendar, so nobody can choose them.
- Each run gets its own random course, so inputs cannot be copied between players. It must be saved within 10 minutes of starting, and no sooner than it takes to play.
- A saved score is a claim with its inputs. `remove_false` replays it. A false one is removed, and its player is barred from that round and does not get the fee back, unless the whole round is refunded. A true one cannot be removed. Every removal leaves at least 30 more minutes of checking.

## The server

- The chain is the truth. Convex keeps a copy that can be rebuilt. A wrong copy can show a wrong board, but it cannot move money.
- The checker holds one key, as a Convex secret. It pays gas for `open_round`, `remove_false`, `relist`, `settle` and `refund`, which anyone may call. It is also the price setter: whoever holds it can set the fee of later rounds to between 0.05 and 50 testnet SUI. The wallet shows the fee before a player pays, and the admin can name a new price setter.
- With the $2 setting on, the price comes from two public exchanges. If one is missing, or they are more than 5% apart, the last fee stays.
- The public `refresh` action takes only a transaction digest, reads that transaction from the chain itself, and is rate limited.

## Sign-in

Only needed to pick a display name. The server makes a message with a single-use code that lasts a few minutes. A reused or expired code, or another wallet's signature, is refused. Sessions last a week and only their hash is stored.

## The page

The game asks the player's own wallet to sign. It holds no key. An unsaved challenge run is kept in the browser's storage: changing it there only makes a false claim, which the replay catches.

## Known limits

- **Bots.** The replay proves a run follows the rules, not that a person played it.
- **Several wallets.** One person can enter with more than one. That also raises the number of players, and so the number of winners.
- **Paid entry.** Players fund the prize, so with real money this could count as gambling in some countries. It must stay on testnet until a lawyer has looked at it.
- **Spam.** A false score costs little to send and up to about 1.2 testnet SUI to remove. If the checker wallet runs dry and nobody else steps in, a false score could be paid.
