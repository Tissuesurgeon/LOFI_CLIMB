# Review — sign-in — 2026-12-02

Scope: the browser server scaffold and wallet sign-in. No blocker or major findings.

## Minor

- zkLogin verification falls through to the testnet client only when the offline check mentions zkLogin. No Slush social-login account has signed a message here. `// VERIFY` stays on `verifySignIn`.
- `scripts/smoke-signin.ts` exits before any request when the throwaway key or the local server is missing.

## Checked

- A nonce is single-use, lasts 10 minutes, and the message names the domain, address, `sui:testnet`, and the nonce.
- The session is HMAC-SHA256, expires in 24 hours, and `requireSession` reads the address from the token only.
- Tests cover a valid Ed25519 sign-in, a wrong signer, an expired nonce, a reused nonce, a tampered message, a nonce for another address, and a tampered or expired session.
- Display names reject a short value and a duplicate.
- The server source has no sponsor key and no secret key literal.
