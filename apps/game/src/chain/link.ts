export interface LinkDeps {
  address: string;
  fetchNonce: (address: string) => Promise<{ nonce: string; message: string }>;
  sign: (message: string) => Promise<string>;
  verify: (body: { nonce: string; signature: string; confirmReplace?: boolean }) => Promise<{ session: string; linkedAddress: string }>;
  confirmReplace?: boolean;
}

export async function linkAccount(deps: LinkDeps) {
  const issued = await deps.fetchNonce(deps.address);
  const signature = await deps.sign(issued.message);
  const linked = await deps.verify({ nonce: issued.nonce, signature, confirmReplace: deps.confirmReplace });
  return { ...linked, message: issued.message };
}

export function linkStatus(linked: string | null, connected: string | null): "ready" | "paused" | "unlinked" {
  if (!linked || !connected) return "unlinked";
  return linked.toLowerCase() === connected.toLowerCase() ? "ready" : "paused";
}

export function supportsTestnet(chains: readonly string[]): boolean {
  return chains.includes("sui:testnet");
}

/** Plan: the code lives in the path so the Slush browse link stays a single URL. */
export function slushBrowseUrl(appUrl: string, code: string): string {
  return `https://my.slush.app/browse/${appUrl}/l/${code}`;
}
