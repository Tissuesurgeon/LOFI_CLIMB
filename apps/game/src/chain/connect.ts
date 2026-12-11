/** Why a wallet connect attempt failed, so the screen can say so. */
export function connectProblem(
  error: unknown,
): { kind: "blocked" } | { kind: "no-account" } | { kind: "message"; message: string } {
  const message = error instanceof Error ? error.message : "";
  if (/failed to open new window|popup/i.test(message)) return { kind: "blocked" };
  if (/no accounts/i.test(message)) return { kind: "no-account" };
  return { kind: "message", message: message || "Could not connect" };
}

export function shortAddress(address: string): string {
  if (address.length <= 10) return address;
  return `${address.slice(0, 4)}…${address.slice(-4)}`;
}
