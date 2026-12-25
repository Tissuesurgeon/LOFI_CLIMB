/** Typed here so the game, which has no Node types, can read the API's types too. */
declare const process: { env: Record<string, string | undefined> };

export function env(name: string): string | undefined {
  return process.env[name];
}
