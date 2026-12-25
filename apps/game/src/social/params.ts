const CODE = /^[A-Za-z0-9_-]{1,32}$/;

export interface LaunchParams {
  ref?: string;
  ghost?: string;
  crew?: string;
  /** A prize challenge's object id. */
  challenge?: string;
}

export function readLaunchParams(search: string): LaunchParams {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const out: LaunchParams = {};
  for (const key of ["ref", "ghost", "crew"] as const) {
    const value = params.get(key) ?? "";
    if (CODE.test(value)) out[key] = value;
  }
  const challenge = params.get("challenge") ?? "";
  if (/^0x[0-9a-f]{64}$/.test(challenge)) out.challenge = challenge;
  return out;
}

export function launchQuery(params: LaunchParams): string {
  const search = new URLSearchParams();
  if (params.ref) search.set("ref", params.ref);
  if (params.ghost) search.set("ghost", params.ghost);
  if (params.crew) search.set("crew", params.crew);
  return search.toString();
}
