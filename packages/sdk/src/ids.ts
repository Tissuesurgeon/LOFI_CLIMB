/** Public ids of the published package. Passed in, so this module stays free of Node APIs. */
export interface Deployment {
  /** The newest version of the package: calls go here. */
  packageId: string;
  /** The first version. Sui names our types and events after it, whichever version made them. */
  originalId: string;
  /** The shared `game::Game`: the rules table and the pause switch. */
  gameId: string;
  /** The shared `contest::Arena`: the rounds, the next entry fee and the treasury address. */
  arenaId: string;
  adminCapId?: string;
  upgradeCapId?: string;
  publishedAt?: string;
  /** Checkpoint of the publish: no event of ours is older. */
  checkpoint?: string;
}

const ID = /^0x[0-9a-f]{64}$/;

export function loadDeployment(json: unknown): Deployment {
  if (!json || typeof json !== "object") throw new Error("deployment json is missing");
  const record = json as Record<string, unknown>;
  const text = (key: string) => (typeof record[key] === "string" && record[key] !== "" ? (record[key] as string) : undefined);
  for (const key of ["packageId", "gameId", "arenaId"]) {
    if (!ID.test(text(key) ?? "")) throw new Error(`deployment is missing ${key}`);
  }
  if (text("originalId") && !ID.test(text("originalId")!)) throw new Error("deployment has a bad originalId");
  return {
    packageId: text("packageId")!,
    originalId: text("originalId") ?? text("packageId")!,
    gameId: text("gameId")!,
    arenaId: text("arenaId")!,
    adminCapId: text("adminCapId"),
    upgradeCapId: text("upgradeCapId"),
    publishedAt: text("publishedAt"),
    checkpoint: text("checkpoint"),
  };
}
