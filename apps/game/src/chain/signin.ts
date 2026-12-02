export interface SignInDeps {
  address: string;
  fetchNonce: (address: string) => Promise<{ nonce: string; message: string }>;
  sign: (message: string) => Promise<string>;
  verify: (body: { nonce: string; signature: string }) => Promise<{ session: string; address: string }>;
}

export async function signIn(deps: SignInDeps) {
  const issued = await deps.fetchNonce(deps.address);
  const signature = await deps.sign(issued.message);
  const session = await deps.verify({ nonce: issued.nonce, signature });
  return { ...session, message: issued.message };
}

export function linkStatus(sessionAddress: string | null, connected: string | null): "ready" | "paused" | "unsigned" {
  if (!sessionAddress || !connected) return "unsigned";
  return sessionAddress.toLowerCase() === connected.toLowerCase() ? "ready" : "paused";
}

export function supportsTestnet(chains: readonly string[]): boolean {
  return chains.includes("sui:testnet");
}

/**
 * Open the game inside Slush. The nested URL is not encoded.
 * VERIFY: Slush docs say to encode parameter values, and their browse examples are not encoded.
 */
export function slushBrowseUrl(appUrl: string, query = ""): string {
  const target = query ? `${appUrl}/?${query}` : appUrl;
  return `https://my.slush.app/browse/${target}`;
}

export function walletPath(input: { wallets: number; standalone: boolean }): "connect" | "open-in-slush" {
  if (input.standalone || input.wallets === 0) return "open-in-slush";
  return "connect";
}

const SESSION_KEY = "lofi.session";

export function saveSession(storage: Storage, token: string) {
  storage.setItem(SESSION_KEY, token);
}

export function loadSession(storage: Storage): string | null {
  return storage.getItem(SESSION_KEY);
}
