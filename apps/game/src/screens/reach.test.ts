import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) files(path, out);
    else if (name.endsWith(".tsx")) out.push(path);
  }
  return out;
}

describe("screen reach", () => {
  it("opens the proof screen from Settings only", () => {
    const importers = files(new URL(".", import.meta.url).pathname).filter((path) =>
      readFileSync(path, "utf8").includes("OnChainProof"),
    );
    expect(importers.every((path) => path.endsWith("OnChainProof.tsx") || path.endsWith("Meta.tsx"))).toBe(true);
  });
});
