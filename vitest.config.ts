import { resolve } from "node:path";
import { loadEnvFile } from "./packages/db/src/load-env";
import { defineConfig } from "vitest/config";

function loadEnvTest(): Record<string, string> {
  // Prefer the gitignored repo-root copy written by `env.sh up test`, then
  // the runtime file under `.local/` (same contents) for CI/fresh checkouts.
  for (const relative of [".env.test", ".local/runtime/test/.env"]) {
    try {
      return loadEnvFile(resolve(__dirname, relative));
    } catch {
      // try next candidate
    }
  }
  return {};
}

export default defineConfig({
  resolve: {
    // 跨端 parity 测试直接从仓库根运行时，需要解析 Web 源码内部的 `@/` 别名
    alias: {
      "@": resolve(__dirname, "apps/web/src"),
      "@yunpu/book-engine": resolve(__dirname, "packages/book-engine/src/index.ts"),
      "@yunpu/genealogy-core": resolve(__dirname, "packages/genealogy-core/src/index.ts"),
      "@yunpu/shared": resolve(__dirname, "packages/shared/src/index.ts"),
    },
  },
  test: {
    include: [
      "tests/**/*.test.ts",
      "apps/api/test/**/*.test.ts",
      "apps/api/src/**/*.test.ts",
    ],
    fileParallelism: false,
    sequence: { concurrent: false },
    env: loadEnvTest(),
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
