# Browser

The game is a responsive page. Phones and desktops use the same build. A home-screen install uses `public/manifest.webmanifest` and `public/sw.js`. The service worker does not cache `/api` or wallet hosts.

Wallet connection uses dApp Kit. When no wallet is in the page, or the page is an installed window, the button opens `https://my.slush.app/browse/<game URL>`. The device notes live in [wallet-spike.md](wallet-spike.md) and [test-matrix.md](test-matrix.md). Those tables are blank until a device is checked.

The Pages header allows the testnet fullnode and `https://my.slush.app`. It does not set `Cross-Origin-Opener-Policy: same-origin`. Hosting steps are in [browser-deployment-guide.md](browser-deployment-guide.md).
