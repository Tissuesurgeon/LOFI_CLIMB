const START = /^(ref|ghost|grp)_([A-Za-z0-9_-]{1,32})$/;

export function parseStartParam(value: string | undefined): { kind: "ref" | "ghost" | "grp"; code: string } | null {
  if (!value) return null;
  const match = START.exec(value);
  const kind = match?.[1];
  const code = match?.[2];
  if (kind !== "ref" && kind !== "ghost" && kind !== "grp") return null;
  if (!code) return null;
  return { kind, code };
}
