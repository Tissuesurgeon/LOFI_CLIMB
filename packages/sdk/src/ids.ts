/** Public deployment ids. Passed in, so this module stays free of Node APIs. */
export interface Deployment {
  network: "testnet";
  packageId: string;
  gameConfigId: string;
  leaderboardId: string;
  registryId: string;
  badgeArtId: string;
  adminCapId?: string;
  publisherId?: string;
  upgradeCapId?: string;
  publishedAt?: string;
}

export function loadDeployment(json: unknown): Deployment {
  if (!json || typeof json !== "object") throw new Error("deployment json is missing");
  const record = json as Record<string, unknown>;
  const required = ["packageId", "gameConfigId", "leaderboardId", "registryId", "badgeArtId"] as const;
  for (const key of required) {
    if (typeof record[key] !== "string" || record[key] === "") {
      throw new Error(`deployment is missing ${key}`);
    }
  }
  if (record.network !== "testnet") throw new Error("deployment network must be testnet");
  return {
    network: "testnet",
    packageId: record.packageId as string,
    gameConfigId: record.gameConfigId as string,
    leaderboardId: record.leaderboardId as string,
    registryId: record.registryId as string,
    badgeArtId: record.badgeArtId as string,
    adminCapId: optionalString(record.adminCapId),
    publisherId: optionalString(record.publisherId),
    upgradeCapId: optionalString(record.upgradeCapId),
    publishedAt: optionalString(record.publishedAt),
  };
}

function optionalString(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}
