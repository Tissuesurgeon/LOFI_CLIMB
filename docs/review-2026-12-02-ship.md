# Review — ship — 2026-12-02

Scope: the browser migration from the project rule through crews, the device layer, the climb event, and the home-screen shell. No blocker or major findings.

## Minor

- Device tables in `docs/wallet-spike.md` and `docs/test-matrix.md` are empty. The in-page wallet stays the default until a filled row says the popup failed.
- `scripts/smoke-signin.ts`, `scripts/smoke-deployed.ts`, and `scripts/seed-demo.ts` exit before any network call when their secrets or URLs are missing. Nothing has been deployed in this pass.
- zkLogin still falls through to the testnet client only when the offline check mentions zkLogin. No Slush social-login account has signed a message here.
- The service worker precaches `/` and the logo. A new deploy should bump `lofi-v1` in `public/sw.js`.

## Checked

- Sign-in nonces are single-use. The session address comes from the HMAC token. Run reports refuse another sender and a foreign package.
- Crew scores are written only for members. Preview HTML escapes a name that contains a tag.
- `ledgeAfter` moves Lofi only from a Climbed event. A rejection stays on the current ledge.
- The odds simulation stays within one point of `survivalTo` at ledges 5, 8, 10, and 12.
- The Pages header does not set `Cross-Origin-Opener-Policy: same-origin`.
- Wording lint passes. Game tests and Worker tests pass.
