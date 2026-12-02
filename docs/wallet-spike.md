# Wallet spike

The player connects their own wallet and pays their own testnet gas. testnet SUI has no value. Fill a row on a real device before treating that path as proven. Nothing below is a measured result.

Default until a row says the in-page wallet failed: connect in the page. A failed popup uses Open in Slush.

## Checklist

| Surface | Browser and wallet | Connect | Sign in | Climb | If the popup fails |
| --- | --- | --- | --- | --- | --- |
| Desktop Chrome, Slush extension | | | | | |
| Desktop Chrome, Slush web wallet | | | | | Open in Slush |
| Desktop Safari, Slush web wallet | | | | | Open in Slush |
| iOS Safari, no extension | | | | | Open in Slush |
| Android Chrome, no extension | | | | | Open in Slush |
| Slush app, Open in Slush, installed | | | | | |
| Slush app missing, Open in Slush | | | | | |
| Installed home-screen window | | | | | Open in Slush |

## What to watch

- `window.open` returns null, the popup closes at once, or nothing answers within 60 seconds.
- Slush has no documented auto-approve for this game. Do not depend on one. If a wallet offers a trusted-app setting, write its name here and leave it off.

Date:

Tester:
