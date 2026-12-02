import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");

function walk(dir: string, exts: string[]): string[] {
  return readdirSync(dir).flatMap((entry) => {
    if (entry === "node_modules" || entry === ".next" || entry === "dist") return [];
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) return walk(full, exts);
    return exts.some((ext) => entry.endsWith(ext)) ? [full] : [];
  });
}

describe("domain centralization guard", () => {
  it("has zero hardcoded conceitotecnologia.com literals in web/, api/src/, docs/openapi/ and examples/", () => {
    const targets = [
      ...walk(join(ROOT, "web"), [".ts", ".tsx", ".json"]),
      ...walk(join(ROOT, "api", "src"), [".ts"]),
      ...walk(join(ROOT, "docs", "openapi"), [".json", ".yaml", ".md"]),
      ...walk(join(ROOT, "examples"), [".ts", ".json", ".py", ".php", ".md"]),
    ].filter((file) => !file.endsWith("no-hardcoded-domain.test.ts") && !file.endsWith("domain.config.spec.ts"));

    const offenders = targets
      .filter((file) => /conceitotecnologia\.com/i.test(readFileSync(file, "utf8")))
      .map((file) => file.slice(ROOT.length + 1).replace(/\\/g, "/"));

    expect(offenders).toEqual([]);
  });
});
