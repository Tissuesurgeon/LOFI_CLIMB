# Getting Lofi's Climb into Telegram as a Mini App: step by step

This is for beginners. Follow it top to bottom. It assumes the game and server already build (prompts 1–22 in `cursor-prompts.md`). Prompt 23 automates steps 6–8.

**How to read the markers**
- ✅ Checked against the official Telegram docs (core.telegram.org) on 19 Nov 2026.
- ⚠️ **UNVERIFIED**: not found in the official docs I checked, or it depends on a third-party tool. Check it on screen or in that tool's docs before relying on it.

Official sources: [Mini Apps](https://core.telegram.org/bots/webapps) · [Bot API](https://core.telegram.org/bots/api) · [Bot features / BotFather](https://core.telegram.org/bots/features) · [Deep links](https://core.telegram.org/api/links) · [Bot Developer Terms](https://telegram.org/tos/bot-developers)

---

## 0. Before you start

You need:
- A Telegram account on your phone and on Telegram Desktop.
- The game deployed (or about to be) at an **HTTPS** URL, e.g. `https://lofi-climb.pages.dev`. Telegram needs HTTPS for Mini Apps; the test environment is the only exception (see step 9). ✅
- The server deployed at an HTTPS URL, e.g. `https://lofi-climb-server.<you>.workers.dev`.
- A password manager or `.env` file (never committed) for the secrets you're about to create.

Plan **two bots**:
1. `LofiClimbDevBot`: for testing. Point it at preview/local builds.
2. `LofiClimbBot`: the real one judges use.

A third, **backup bot**, is part of the policy-risk plan (section 13). Names must end in `bot`, and if your first choice is taken, pick another.

---

## 1. Create the bot with @BotFather ✅

1. In Telegram, open **@BotFather** (it has the blue verified tick) and press **Start**.
2. Send `/newbot`.
3. Enter a **display name**, e.g. `Lofi's Climb`.
4. Enter a **username** ending in `bot`, e.g. `LofiClimbBot`.
5. BotFather replies with a **token** like `123456789:AA...`. This is the bot's password.

**Store the token safely**
- Put it only in server secrets: `wrangler secret put BOT_TOKEN` (Cloudflare) or the Vercel env settings. Never put it in the game, the repo, a screenshot or a chat.
- If it ever leaks, use BotFather to generate a new token (`/mybots` → your bot → API Token → Revoke; ⚠️ check the button label on screen). Then update the secret and run set-webhook again (step 7).

## 2. Profile: description, about text, picture, commands ✅

These all happen in BotFather (send the command, then pick your bot):
- `/setdescription`: the text shown in an empty chat before the user presses Start (up to 512 characters). Suggested text, with no token wording:
  > Climb 15 icy ledges with Lofi. Every step is riskier. Cash out before the avalanche! 3 runs a day, streaks, missions and weekly seasons. Runs on Sui testnet: connect a Sui wallet and use free testnet SUI for the small step fees.
- `/setabouttext`: the short bio on the profile. Example: `Push-your-luck climbing with Lofi. Free, 3 runs a day.`
- `/setuserpic`: upload a square image (use `public/logo-1024.png` from prompt 21).
- `/setcommands`: paste:
  ```
  start - Open the game
  play - Post a climb link in this group
  link - Link your wallet outside Telegram
  top - This group's leaderboard
  help - How to play
  stop - Turn off reminders
  ```

## 3. Set the Main Mini App ✅ (menu path ⚠️)

The **Main Mini App** adds a **Launch app** button to the bot's profile, lets you upload media previews, and puts the bot in the Apps tab of search for people who used it (Bot API 7.8+). ✅

1. In BotFather send `/mybots` → choose your bot → **Bot Settings** → **Configure Mini App** (⚠️ check the exact button labels on screen; the docs only say "set up your bot's Main Mini App" in @BotFather).
2. Enable it and enter your game's HTTPS URL (`APP_URL`).
3. Optional: upload preview screenshots or a video (the docs mention media previews per language). ✅
4. Optional: **customize the loading screen** (icon and colours). The docs confirm loading screens can be customized in BotFather. ✅ Use Frost Navy `#1B2A4A` and the logo.

You can also use the **@BotFather Mini App**, which offers the same settings in a modern UI. ✅

**Main Mini App link** (opens in the current chat): ✅
```
https://t.me/LofiClimbBot?startapp
https://t.me/LofiClimbBot?startapp=ref_ab12cd
https://t.me/LofiClimbBot?startapp=ref_ab12cd&mode=compact
```

## 4. Named direct-link Mini App (`/newapp`) ⚠️

The deep-link spec confirms that **one bot can offer several named Mini Apps, each with a `short_name`**, opened with: ✅
```
https://t.me/<bot_username>/<short_name>?startapp=<start_parameter>&mode=<compact|fullscreen>
```
For example: `https://t.me/LofiClimbBot/climb?startapp=grp_x7k2`.

⚠️ **UNVERIFIED: how to create the named app.** The commonly used BotFather command is `/newapp`. You'd choose the bot, give a title, a description, a 640×360 photo, an optional GIF, the URL and the short name (e.g. `climb`). I could **not** find `/newapp` in the official pages I checked (Mini Apps, Bot features, Deep links). Send `/newapp` to BotFather and follow its prompts. If it isn't offered, use the BotFather Mini App's settings for your bot.

**Which link to use**
- The Main Mini App link (`t.me/<bot>?startapp=...`) works without step 4. If you skip step 4, set `MINI_APP_SHORT_NAME` empty and make the server build links in that form (one-line change in the link helper).
- The named link is nicer for group play and is what the prompts assume.

**Start parameter rules**
- Whatever follows `startapp=` arrives in the app as `start_param` (inside initData) and in the `tgWebAppStartParam` GET parameter. ✅
- Direct links also give `chat_type` and `chat_instance`. The app gets no chat access: it can't read or send messages. ✅
- Allowed characters and length: for the bot `?start=` parameter the docs say A-Z, a-z, 0-9, `_` and `-`, up to 64 characters ✅. ⚠️ I didn't find a separate limit for `startapp`, so keep codes under 64 characters in the same alphabet. The game uses ≤ 32 (`ref_`, `ghost_`, `grp_` plus a short code).

## 5. Menu button ✅

The menu button sits next to the chat's text box.
- **By hand:** BotFather `/setmenubutton` (or Bot Settings > Menu Button), then pick the bot, send the URL and the button text `Play`. ✅
- **By script** (prompt 23 does this): Bot API `setChatMenuButton` with `{"type":"web_app","text":"Play","web_app":{"url":"<APP_URL>"}}`. ✅
  ```bash
  curl -s "https://api.telegram.org/bot$BOT_TOKEN/setChatMenuButton" \
    -H 'Content-Type: application/json' \
    -d '{"menu_button":{"type":"web_app","text":"Play","web_app":{"url":"'"$APP_URL"'"}}}'
  ```

## 6. Host the game over HTTPS

- Cloudflare Pages (the plan): `pnpm --filter game build`, then `wrangler pages deploy apps/game/dist --project-name lofi-climb`. ⚠️ Check the exact flags in the current Cloudflare docs (developers.cloudflare.com/pages).
- Vercel (alternative): import the repo, set the root to `apps/game`, build with `pnpm build`, and output to `dist`. ⚠️ Follow the current Vercel docs.
- The page must load `https://telegram.org/js/telegram-web-app.js` in `<head>` before your own scripts. ✅
- **Local development:** Telegram can't reach `localhost`. Either:
  - run an HTTPS tunnel such as `cloudflared tunnel --url http://localhost:5173` and put that URL in the **dev bot** (⚠️ third-party tool; see its docs), or
  - use the test environment, where plain HTTP links are allowed (step 9). ✅

## 7. Webhook with a secret token ✅

The server receives bot updates at `POST /bot`.
1. Make a random secret of 1–256 characters using only `A-Z a-z 0-9 _ -` ✅:
   ```bash
   openssl rand -hex 32   # hex fits the allowed characters
   ```
   Store it as `BOT_WEBHOOK_SECRET` in server secrets.
2. Register the webhook (or run `pnpm tsx scripts/set-webhook.ts`):
   ```bash
   curl -s "https://api.telegram.org/bot$BOT_TOKEN/setWebhook" \
     -H 'Content-Type: application/json' \
     -d '{"url":"'"$SERVER_URL"'/bot","secret_token":"'"$BOT_WEBHOOK_SECRET"'","allowed_updates":["message","inline_query","my_chat_member"],"drop_pending_updates":true}'
   ```
3. Telegram then sends the header `X-Telegram-Bot-Api-Secret-Token: <your secret>` with every update. The server **must** reject requests without it. ✅
4. Check it: `curl -s "https://api.telegram.org/bot$BOT_TOKEN/getWebhookInfo"`. Look for your URL, `pending_update_count` and `last_error_message`. ✅
5. Webhooks need HTTPS on port 443, 80, 88 or 8443. Workers and Vercel use 443. ✅

## 8. Validate users, then link their own wallets

### 8a. Validate Telegram users on the server (never trust the client) ✅

- The game sends `Telegram.WebApp.initData` (the raw string) in the header `X-Telegram-Init-Data`.
- The server checks it as the Mini Apps docs say:
  1. Build the data-check string from every field except `hash`, sorted by key, as `key=value`, joined with `\n`.
  2. `secret_key = HMAC_SHA256(<bot_token>, "WebAppData")`, i.e. the key is the string "WebAppData".
  3. Compare `hex(HMAC_SHA256(data_check_string, secret_key))` with `hash`.
  4. Also check that `auth_date` is recent.
- `initDataUnsafe` is for display only. ✅
- Third parties can also check the `signature` field with Telegram's Ed25519 public keys (different keys for test and production). We don't need this because our server has the token. ✅

### 8b. Players connect their own wallet (Slush first)

Players **pay their own testnet gas** from their own Sui wallet. There's no sponsorship. The game uses the new dApp Kit (`@mysten/dapp-kit-react`), which already includes the **Slush web wallet**. The Slush browser extension and the Slush mobile app's in-app browser are found automatically through the Wallet Standard. (Source: sdk.mystenlabs.com/dapp-kit and /slush-wallet/dapp.)

How a player connects, tried in this order:

| Route | Where | How it works | Status |
|---|---|---|---|
| **A. Slush web wallet inside Telegram** | The Mini App webview | Tap **Connect Slush**. The Slush web wallet opens in a popup window (`window.open`) and answers the game through `window.opener.postMessage` (confirmed in the `@mysten/window-wallet-core` source). | ⚠️ **UNVERIFIED in Telegram webviews.** On iOS and Android, Telegram may open the popup in another browser or block it, which breaks the reply. Test on every platform before the demo (prompt 15 spike). |
| **B. Play inside the Slush app** | Slush mobile in-app browser | The Mini App (or the bot's `/link`) opens `https://my.slush.app/browse/<APP_URL>/?link=<code>`. This universal link opens the Slush app's browser, or the Slush web app if Slush isn't installed ✅. The one-time `link` code ties that session to your Telegram player. | ✅ The link format is documented. ⚠️ It's unverified whether the nested URL must be URL-encoded. No Telegram haptics or MainButton here. |
| **C. Desktop browser** | Chrome, Brave, etc. with the Slush extension | Open `<APP_URL>/?link=<code>` from the bot's `/link` reply. The extension is found automatically. | ✅ Wallet Standard (documented) |

**Linking (sign-in-with-Sui style)**
1. The server validates Telegram (8a), then gives the game a one-time nonce and the exact text to sign. The text names the domain, your Telegram ID, your address, `sui:testnet`, the nonce and an expiry.
2. The wallet shows the text, and the player signs it (`signPersonalMessage`). It's a message, not a transaction, so it's free.
3. The server checks the signature, links the address to the Telegram ID, and starts a session. ⚠️ Slush social-login (zkLogin) accounts need a Sui client passed to the signature check. Check the exact option in the SDK docs.

**What players approve**

| Action | Wallet approvals | Notes |
|---|---|---|
| Link wallet | 1 signature (free) | Once per wallet |
| Create badge (Profile) | 1 transaction | Once |
| Start a run + first climb | 1 transaction | Batched |
| Each further climb | 1 transaction **each** | Randomness rule: every climb must be its own transaction |
| Cash out + mission claims + badge upgrade | 1 transaction | Batched |
| Climb again after an avalanche | 1 transaction | The dead run's clean-up, the new run and its first climb are batched |

A run that reaches ledge 8 and cashes out takes about **9 approvals**. That's a real cost to the fast "one more run" loop; see the risks in section 13.

**Auto-approve:** ⚠️ No auto-approve or "trusted app" setting is documented for Slush. Slush's own guides say you approve each transaction. sui.io describes an **Auto-Confirm** feature in the Nightly wallet, limited to trusted apps; I found no evidence that it covers a hackathon app on testnet. Don't design around auto-approve.

### 8c. Getting testnet SUI (player onboarding)

Testnet SUI is free test money with no value. The game shows these steps on its **Get testnet SUI** screen:
1. Make sure your wallet is on **Testnet**: in Slush, open Settings and switch the network to Testnet. ⚠️ This menu path comes from third-party guides, not Slush's docs. dApp Kit asks for testnet, and the game blocks play until the account supports `sui:testnet`.
2. Tap **Copy address**.
3. Tap **Open faucet** to open https://faucet.sui.io, choose **Testnet**, paste your address and request testnet SUI. ✅ (faucet.sui.io is the official faucet in the Sui docs.) Alternative: sui.io says Slush has a built-in testnet faucet. ⚠️ Where it sits in the app isn't verified.
4. Come back to the game. The balance updates on its own within a minute.
5. The game shows roughly how many runs your balance covers, using the gas measured in prompt 6.

Developers can also fund test addresses with `sui client faucet` while the CLI is on testnet.

⚠️ Faucet amounts and rate limits change and aren't promised in the game. If the faucet is slow, a friend can send you testnet SUI.

## 9. Testing safely

### 9a. Quick testing in the normal environment
Use the **dev bot** (steps 1–7 with its own token, preview URL and webhook). Never point the judge bot at unfinished builds.

### 9b. Telegram test environment ✅
A completely separate Telegram: you need a **new account and a new bot** there.
- **iOS:** tap the Settings icon 10 times > Accounts > Login to another account > Test.
- **Telegram Desktop:** ☰ Settings > Shift + Alt + right-click "Add Account" > "Test Server".
- **macOS app:** click the Settings icon 10 times for the Debug Menu, then ⌘ + click "Add Account" and log in by phone number.
- Bot API calls use `https://api.telegram.org/bot<token>/test/METHOD_NAME`.
- Plain **HTTP** Mini App links are allowed there, which is handy for a laptop on the same Wi-Fi.
- ⚠️ The server's initData check uses the same HMAC with the test bot's token. If you also verify `signature`, use the **test** public key.

### 9c. Testing on your phone
1. Open the bot, then press **Play** in the menu, the profile **Launch app**, and a direct link you've sent yourself.
2. Go through the manual checklist from prompt 22 (`docs/manual-telegram-test.md`): fullscreen and safe areas, haptics, MainButton/SecondaryButton/BackButton, light/dark theme, reopening mid-run, reminder opt-in and `/stop`.

### 9d. Debugging (inspect the web view) ✅
| Platform | How |
|---|---|
| iOS | Tap Settings 10× → turn on **Allow Web View Inspection**. Connect by USB → Safari on a Mac → **Develop > [device]**. |
| Android | Turn on USB debugging. In Telegram Settings, scroll to the bottom and press-and-hold the version number twice → **Enable WebView Debug**. On the computer open `chrome://inspect/#devices`. |
| Telegram Desktop (Windows/Linux) | Use the **Beta** version → Settings > Advanced > Experimental settings > **Enable webview inspection** → right-click → Inspect. |
| Telegram macOS | Use the **Beta** version → click Settings 5× → enable **Debug Mini Apps** → right-click → Inspect Element. |

## 10. Groups, inline mode and sharing

- `/setjoingroups` in BotFather: allow the bot to be added to groups (needed for `/play` and `/top`). ✅
- `/setprivacy`: with privacy mode on (the default), the bot still gets commands sent to it in groups, which is all we need. Leave it on. ✅ (privacy mode behaviour is in the Bot features docs.)
- `/setinline`: turn on **inline mode** and set the placeholder, e.g. `Share a climb…`. The game's **Share climb** uses `switchInlineQuery("ghost_<code>")`, so this must be on. ✅
- Inside groups, an inline keyboard **web_app** button only works in private chats. That's why `/play` in a group posts a **URL button with the direct link** (`t.me/<bot>/<app>?startapp=grp_<code>`) instead. ✅
- Group context: the bot creates `grp_<code>` mapped to the group's `chat_id`. The app reads the code from the **validated** `start_param`. `chat_instance` is stored only for analytics; it isn't the chat ID. ✅
- Rate limits for sending: about 1 message per second per chat, 20 per minute per group, about 30 per second overall. On HTTP 429, wait `retry_after` seconds. ✅ (Bot FAQ / Bot API.)

## 11. Environment variable checklist

| Name | Where | Secret? | Example / note |
|---|---|---|---|
| `BOT_TOKEN` | server | **yes** | From BotFather. Never in the client. |
| `BOT_WEBHOOK_SECRET` | server | **yes** | 1–256 chars `A-Za-z0-9_-` |
| `BOT_USERNAME` | server | no | `LofiClimbBot` |
| `MINI_APP_SHORT_NAME` | server | no | `climb` (empty if you only use the Main Mini App) |
| `APP_URL` | server | no | `https://lofi-climb.pages.dev` |
| `NETWORK` | server, game | no | `testnet` (only value allowed) |
| `PACKAGE_ID`, `GAME_CONFIG_ID`, `LEADERBOARD_ID`, `REGISTRY_ID`, `BADGE_ART_ID` | server, game | no | from `deployments/testnet.json` |
| `SESSION_SECRET` | server | **yes** | random 32+ bytes; signs wallet-link sessions |
| `VITE_APP_URL` | game | no | same as `APP_URL`; used to build Slush `browse` links |
| `VITE_FAUCET_URL` | game | no | `https://faucet.sui.io` |
| `VITE_BURNER_WALLET` | game | no | `false` in production; `true` only for local E2E (dApp Kit's dev-only burner wallet) |
| `TEST_PLAYER_SECRET_KEY` | your machine only (`.env.local`) | **yes** | throwaway faucet-funded testnet key for smoke/E2E scripts; never deployed |

There are **no** Enoki or sponsor variables: players pay their own testnet gas.
| `VITE_API_URL` | game | no | server URL |
| `DEMO_SEED`, `DEMO_MODE` | server | no | `false` in production |

## 12. Go-live checklist

- [ ] Judge bot made; name, description, about text, picture and commands set (steps 1–2).
- [ ] Main Mini App set to the production `APP_URL`; loading screen customised (step 3).
- [ ] Named app created and the `t.me/<bot>/<short_name>` link opens (step 4) — or the Main Mini App links used everywhere.
- [ ] Menu button says **Play** and opens the game (step 5).
- [ ] Game on HTTPS, loads `telegram-web-app.js` first, and has CSP headers (step 6).
- [ ] `getWebhookInfo` shows the right URL with no recent errors; secret header enforced (step 7).
- [ ] A forged or expired initData gets 401 (step 8, test from prompt 22).
- [ ] Contracts freshly published to **testnet**; `deployments/testnet.json`, server vars and game vars updated.
- [ ] A full run works on iOS, Android and Desktop (step 9c).
- [ ] Inline mode on; Share climb makes a card whose button opens the game (step 10).
- [ ] `/play` and `/top` work in a test group.
- [ ] Reminders: opt-in only, max one a day; `/stop` works.
- [ ] Wording check passes: no token or trading words; wallet words only on the connect/onboarding screens, the approve overlay and On-chain proof; always "testnet SUI".
- [ ] Wallet spike done on iOS, Android, Desktop and Web (section 8b routes A/B/C), with the default route chosen per platform.
- [ ] Slush on Testnet connects, signs the link message and pays for a full run; the Get testnet SUI steps work end to end.
- [ ] Gas per run measured (prompt 6) and shown correctly in onboarding.
- [ ] Backup bot and the web fallback build ready (section 13).

## 13. Policy-risk note and the fallback switch

**The risk (accepted by Richard, now higher):** Telegram's Bot Developer Terms (section 7) and Blockchain Guidelines say Mini Apps that use blockchain must use **TON** only. Clause **7.2** says any Mini App with wallet features "must only interface with wallets connected via the TON Connect SDK", including "user authorization and signing of blockchain transactions" ✅. **Connecting players' own Slush (Sui) wallets from inside the Mini App is exactly what 7.2 forbids.** This isn't a grey area: it's a direct breach, and a visible one, since every climb pops up a non-TON wallet. Restriction of the Mini App is more likely than in the earlier design. Bots without a Mini App aren't covered by section 7.

**What lowers the risk (already built in):**
- Free to play, no payments, no tokens, no trading; testnet only, and the game never asks anyone to buy SUI.
- No "crypto/token/NFT" words in gameplay; wallet words stay on the connect, onboarding and approval screens. The badge is an in-game item.
- These steps reduce noise but **don't** make the wallet connection compliant. The real mitigation is the fallback below. Route B (playing inside the Slush app's browser) already moves wallet signing out of Telegram's webview and is a natural bridge to path 2.

**Two other risks from players paying their own gas:**
- **Gas cost per run.** Every climb costs testnet gas, so a typical run is about 9–10 transactions. Testnet SUI is free, but players need to visit the faucet first, and the balance can run out mid-streak. Prompt 6 measures the real cost; the game shows it and warns before a run if the balance is low.
- **Wallet friction vs. the addiction loop.** A wallet approval on every ledge slows the fast, tense "one more step" loop, and every extra screen loses players. Batching (start + first climb, cash out + claims, clean-up + restart) removes about 2 approvals per run, but each climb must stay its own transaction. Measure drop-off at the connect, faucet and first-approval steps, and expect lower retention than the sponsored design.

**The fallback switch (path 2: a bot plus a web game), planned to take about a day:**
1. The same game build runs as a normal website: `platform/web.ts` is picked automatically when there's no Telegram initData.
2. In BotFather, turn **off** the Main Mini App and remove the menu button's web_app (or `setChatMenuButton` with `{"type":"default"}`). ✅
3. Change the bot's `/start` and `/play` replies to **URL buttons** that open `https://<APP_URL>` in the browser, not web_app buttons.
4. Web sign-in uses the bot's `/link` codes (section 8b, route B/C) plus the wallet link signature, which needs no extra Telegram setup. Telegram Login (OIDC) in `auth/oidc.ts` stays optional (`OIDC_ENABLED=true`). ⚠️ Its BotFather setup must be checked against the current Telegram login docs.
5. Keep leaderboards, reminders and inline ghost cards in the bot; they don't need a Mini App.
6. If the main bot is restricted, point the **backup bot** at the same server: new token, set-webhook, and update `BOT_USERNAME`.

## 14. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Mini App shows a blank white screen | JS error, or the SDK script isn't loaded first | Inspect (step 9d); put `telegram-web-app.js` in `<head>` before the bundle |
| "Can't open" / page doesn't load | URL not HTTPS, or wrong URL in BotFather | Use HTTPS and re-check the Main Mini App, menu button and `/newapp` URLs |
| Server returns 401 for every call | Wrong bot token (dev vs prod), header missing, or the clock is off | Make sure the token matches the bot that opened the app; send `X-Telegram-Init-Data`; check `auth_date` tolerance |
| 401 only after an hour in the app | initData older than the freshness window | Ask the player to reopen, or allow longer for read-only calls |
| Bot doesn't reply | Webhook not set, or the secret doesn't match | `getWebhookInfo` → `last_error_message`; run set-webhook again with the same secret the server has |
| Webhook "wrong response" errors | Server slow or throwing | Return 200 fast; do work asynchronously (`ctx.waitUntil`) |
| `start_param` is empty | Link used `?start=` (bot chat) instead of `?startapp=` | Use the `startapp` links from step 4 |
| Play button in a group does nothing | web_app buttons only work in private chats | Use a URL button with the direct link |
| Inline share opens nothing | Inline mode off | `/setinline` in BotFather |
| Fullscreen not applied | Old Telegram (< 8.0) | Guarded by `isVersionAtLeast`; it falls back to expanded |
| Swiping down closes the game | Vertical swipes still on | `disableVerticalSwipes()` (7.7+) |
| Settings not saved | CloudStorage unavailable (< 6.9) | The adapter falls back to localStorage |
| Connect Slush does nothing, or the popup opens in another browser and never returns | Telegram webview blocks or redirects `window.open` (route A) | Use route B, **Play in Slush** (section 8b); record the platform in docs/wallet-spike.md |
| "Wrong network" / transactions fail at once | Wallet is on mainnet | Switch Slush to Testnet; the game checks `sui:testnet` |
| "Insufficient gas" | No testnet SUI | Get testnet SUI steps (section 8c) |
| Player rejected an approval | Normal | Nothing happened on chain; tap again |
| Game asks to re-link | Player switched accounts in the wallet | Switch back, or link the new account (it gets a new badge) |
| Link signature rejected by the server | Nonce expired/used, or a zkLogin account checked without a client | Request a new nonce; pass a Sui client to the signature check |
| Transaction fails with stale object versions | Two tabs or devices played at once | The game rebuilds and resends once |
| Everything broke after a testnet reset | Objects wiped | `./scripts/deploy-testnet.sh`, sync env, redeploy the server and game; players may need testnet SUI again |
| 429 Too Many Requests from the Bot API | Sent too fast | Wait `retry_after`; keep within the limits in step 10 |

## 15. Things I couldn't verify (check before relying on them)

1. The BotFather `/newapp` command and its exact prompts (step 4). The `short_name` link format itself is verified.
2. Exact BotFather button labels for configuring the Main Mini App and loading screen (step 3). The features are verified.
3. A length limit specific to `startapp` (step 4). 64 characters is documented for `?start=`.
4. Cloudflare Pages, Workers, Vercel and cloudflared command flags (step 6): use their current docs.
5. BotFather setup for Telegram Login (OIDC) in the web fallback (section 13).
6. Whether the Slush web wallet popup (route A) works inside Telegram's iOS, Android, Desktop and Web webviews.
7. Whether the nested URL in `my.slush.app/browse/<url>` must be URL-encoded, and whether `WebApp.openLink` hands my.slush.app links to the Slush app.
8. The Slush menu path for switching to Testnet, and where Slush's built-in testnet faucet sits.
9. Any auto-approve or trusted-app setting in Slush for testnet (none documented). Nightly's Auto-Confirm is described by sui.io for trusted apps only.
10. The exact `slushWalletConfig` fields in `createDAppKit`, and how to verify zkLogin personal-message signatures server-side.
11. Faucet amounts and rate limits.
