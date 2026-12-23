import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

async function sourceFiles(root: string): Promise<string[]> {
  const found: string[] = [];
  async function walk(dir: string): Promise<void> {
    for (const entry of await readdir(dir)) {
      const path = join(dir, entry);
      const info = await stat(path);
      if (info.isDirectory()) await walk(path);
      else if (path.endsWith(".ts") && !path.endsWith(".test.ts"))
        found.push(path);
    }
  }
  await walk(root);
  return found;
}

describe("single-connection transaction hygiene (P1-4)", () => {
  test("modules do not use Promise.all inside single-connection transactions", async () => {
    const files = await sourceFiles("apps/api/src/modules");
    const offenders: string[] = [];
    for (const file of files) {
      const text = await readFile(file, "utf8");
      if (/\bPromise\.(?:all|allSettled|race|any)\s*\(/.test(text)) {
        offenders.push(file);
      }
    }
    expect(offenders).toEqual([]);
  });
});
