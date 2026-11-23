export interface OwnedObject {
  objectId: string;
  type: string;
  json?: Record<string, unknown> | null;
}

export interface ReadClient {
  listOwnedObjects(input: {
    owner: string;
    type?: string;
    limit?: number;
    include?: { json?: boolean };
  }): Promise<{ objects: OwnedObject[] }>;
  getObject(input: { id: string; include?: { json?: boolean } }): Promise<{ object: OwnedObject }>;
}

export async function getProfile(
  client: ReadClient,
  address: string,
  packageId: string,
): Promise<OwnedObject | null> {
  const listed = await client.listOwnedObjects({
    owner: address,
    type: `${packageId}::profile::Profile`,
    limit: 1,
    include: { json: true },
  });
  return listed.objects[0] ?? null;
}

export async function getActiveRun(
  client: ReadClient,
  address: string,
  packageId: string,
): Promise<OwnedObject | null> {
  const listed = await client.listOwnedObjects({
    owner: address,
    type: `${packageId}::run::Run`,
    include: { json: true },
  });
  return listed.objects.find((object) => object.json?.alive !== false) ?? null;
}

export async function getLeaderboard(client: ReadClient, leaderboardId: string): Promise<OwnedObject> {
  const response = await client.getObject({ id: leaderboardId, include: { json: true } });
  return response.object;
}

export async function getConfig(client: ReadClient, gameConfigId: string): Promise<OwnedObject> {
  const response = await client.getObject({ id: gameConfigId, include: { json: true } });
  return response.object;
}
