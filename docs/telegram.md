# Telegram

Create the bot in BotFather, set the menu button to the game URL, and set the webhook with `scripts/set-webhook.ts`. The server rejects updates whose `X-Telegram-Bot-Api-Secret-Token` does not match.

Every game request sends the raw `Telegram.WebApp.initData` in `X-Telegram-Init-Data`. The server checks the HMAC, that `auth_date` is within an hour, and that the hash was not used before. The unsafe client object is display only.

Haptics go through `platform.haptic`: `ledgeLight`, `ledgeMedium`, `ledgeHeavy`, `crack`, `golden`, `avalanche`, `nearMiss`, `cashOut`, `select`. Game code does not import the Telegram script.

Link codes use the path `/l/<code>`. The Slush browse link is `https://my.slush.app/browse/<APP_URL>/l/<code>`.
