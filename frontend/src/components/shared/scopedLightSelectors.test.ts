import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// In a scoped style, `:global(.r-light) .child` compiles to plain `.r-light`,
// which applies the rule to the whole app root (it faded every game page in
// the light theme). Scoped styles must use `.r-light .child` instead.
function vueFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return vueFiles(path);
    return name.endsWith(".vue") ? [path] : [];
  });
}

describe("scoped light theme selectors", () => {
  it("never pair :global(.r-light) with a descendant selector", () => {
    const offenders = vueFiles(resolve("src")).filter((file) => {
      const source = readFileSync(file, "utf-8");
      return /<style[^>]*scoped[\s\S]*:global\(\.r-light\)\s+[.#\w[]/.test(
        source,
      );
    });
    expect(offenders).toEqual([]);
  });
});
