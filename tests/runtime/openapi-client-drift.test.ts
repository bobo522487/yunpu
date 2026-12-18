import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, test } from "vitest";

const REPO_ROOT = resolve(__dirname, "../..");
const WEB_SRC_ROOT = join(REPO_ROOT, "apps/web/src");
const ALLOWED_RAW_API_REQUEST_FILES = new Set([
  "lib/api.ts",
  "lib/contract-client.ts",
  "lib/api-transport.test.ts",
]);

function collectTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      results.push(...collectTsFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry)) {
      results.push(full);
    }
  }
  return results;
}

describe("OpenAPI derived clients & contract boundary (ADR-0120)", () => {
  test("apps/web OpenAPI types and apps/miniprogram/lib/routes.js match contracts/openapi.json with zero drift", () => {
    const output = execFileSync(
      process.execPath,
      [
        "--import",
        "./scripts/ts-ext-register.mjs",
        "scripts/gen-api-clients.ts",
        "--check",
      ],
      {
        cwd: REPO_ROOT,
        encoding: "utf8",
      },
    );
    expect(output).toContain("OpenAPI 派生客户端产物与契约一致");
  });

  test("Web feature modules and components must use contractRequest instead of raw apiRequest", () => {
    const offenders: string[] = [];
    for (const filePath of collectTsFiles(WEB_SRC_ROOT)) {
      const rel = relative(WEB_SRC_ROOT, filePath).replaceAll("\\", "/");
      if (ALLOWED_RAW_API_REQUEST_FILES.has(rel)) {
        continue;
      }
      const source = readFileSync(filePath, "utf8");
      if (/\bapiRequest\b/.test(source)) {
        offenders.push(rel);
      }
    }
    expect(offenders).toEqual([]);
  });
});
