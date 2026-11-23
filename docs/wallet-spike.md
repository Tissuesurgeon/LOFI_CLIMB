# Wallet spike

The player connects their own Slush account and pays their own testnet gas. testnet SUI has no value. Fill this in on a real phone and desktop before treating a route as the default. Nothing below is a measured result.

Default until a row says route A failed: route A, the player's own Slush account inside the game, on testnet.

## Checklist

| Surface | Client version | Connect | Sign the link message | Sign a climb | Route if A fails |
| --- | --- | --- | --- | --- | --- |
| Telegram iOS | | | | | B if A fails |
| Telegram Android | | | | | B if A fails |
| Telegram Desktop | | | | | C, open the `/l/<code>` link |
| Telegram Web | | | | | C |
| Slush iOS in-app browser | | | | | B |
| Slush Android in-app browser | | | | | B |

Route A is the connect screen inside Telegram. Route B opens `https://my.slush.app/browse/<APP_URL>/l/<code>`. Route C opens that same `/l/<code>` link in a desktop browser.

## What to watch

- `window.open` returns null, the popup closes at once, or nothing answers within 60 seconds. That is a failed route A.
- Slush has no documented auto-approve for this game. Do not turn one on, and do not depend on one. If a wallet offers a trusted-app setting, write the name here and leave it off.

## Notes

Date:

Tester:
