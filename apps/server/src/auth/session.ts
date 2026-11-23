const SESSION_MS = 24 * 60 * 60 * 1000;
const PENDING_MS = 15 * 60 * 1000;

export interface SessionClaims {
  tgId: string;
  address: string | null;
  exp: number;
  pending?: boolean;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function base64UrlToBytes(value: string): Uint8Array {
  const padded = value.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - (value.length % 4)) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function hmac(secret: string, message: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
}

function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  return diff === 0;
}

export async function signSession(secret: string, claims: SessionClaims): Promise<string> {
  const body = bytesToBase64Url(new TextEncoder().encode(JSON.stringify(claims)));
  const mac = bytesToBase64Url(await hmac(secret, body));
  return `${body}.${mac}`;
}

export function sessionExpiry(now = Date.now()): number {
  return now + SESSION_MS;
}

export function pendingExpiry(now = Date.now()): number {
  return now + PENDING_MS;
}

export async function readSession(token: string, secret: string, now = Date.now()): Promise<SessionClaims | null> {
  const [body, mac] = token.split(".");
  if (!body || !mac || token.split(".").length !== 2) return null;
  const expected = await hmac(secret, body);
  let actual: Uint8Array;
  try {
    actual = base64UrlToBytes(mac);
  } catch {
    return null;
  }
  if (!sameBytes(expected, actual)) return null;
  try {
    const claims = JSON.parse(new TextDecoder().decode(base64UrlToBytes(body))) as SessionClaims;
    if (!claims.tgId || typeof claims.exp !== "number" || claims.exp <= now) return null;
    return claims;
  } catch {
    return null;
  }
}
