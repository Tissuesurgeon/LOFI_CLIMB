import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = dirname(fileURLToPath(import.meta.url));
const FILES = readdirSync(SRC).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));

/** Source with comments and string contents removed, so only code is scanned. */
function codeOnly(source: string): string {
  let out = "";
  let i = 0;
  while (i < source.length) {
    const c = source[i]!;
    const next = source[i + 1];
    if (c === "/" && next === "/") {
      while (i < source.length && source[i] !== "\n") i += 1;
    } else if (c === "/" && next === "*") {
      const end = source.indexOf("*/", i + 2);
      i = end < 0 ? source.length : end + 2;
      out += " ";
    } else if (c === '"' || c === "'" || c === "`") {
      i += 1;
      while (i < source.length && source[i] !== c) i += source[i] === "\\" ? 2 : 1;
      i += 1;
      out += '""';
    } else {
      out += c;
      i += 1;
    }
  }
  return out;
}

const ALLOWED_MATH = new Set(["Math.min", "Math.max", "Math.floor"]);

describe("the sim uses integer math only", () => {
  it("scans every source file", () => {
    expect(FILES).toContain("course.ts");
    expect(FILES).toContain("int.ts");
  });

  it.each(FILES)("%s", (file) => {
    const code = codeOnly(readFileSync(join(SRC, file), "utf8"));
    const math = code.match(/Math\.\w+/g) ?? [];
    expect(math.filter((m) => !ALLOWED_MATH.has(m))).toEqual([]);
    expect(code).not.toMatch(/\b\d[\d_]*\.\d|\b\d[\d_]*[eE][+-]?\d|\*\*/);
    expect(code).not.toMatch(/parseFloat|toFixed|Date\.now|performance\.|Float(32|64)Array/);
    if (file === "int.ts") {
      expect(code.match(/\//g)).toHaveLength(1);
      expect(code).toContain("Math.floor(a / b)");
    } else {
      expect(code, "divide with idiv() from int.ts").not.toContain("/");
      expect(code).not.toContain("Math.floor");
    }
  });
});
