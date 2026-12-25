/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_BURNER_WALLET?: string;
  /** Set by `convex deploy` or `convex dev`. Without it the game is practice only. */
  readonly VITE_CONVEX_URL?: string;
  /** Set by `vite.config.ts` once the contract is published. */
  readonly VITE_PRIZES?: string;
}
