/**
 * 小程序共享核心 CJS 产物生成器（ADR-0085 PR3）。
 *
 * 唯一源：`packages/genealogy-core/src`
 * 产物：`apps/miniprogram/lib/generated/genealogy-core/*.js`
 *
 * 背景：小程序为原生 CommonJS，不能直接 `require` ESM TypeScript 源码；
 * 本脚本用 `tsconfig.cjs.json` 产出零外部运行时依赖的 CJS，供 `lib/tree-layout.js` 消费。
 *
 * 用法：
 *   `pnpm core:cjs:gen`   写入产物
 *   `pnpm core:cjs:check` 只校验产物是否与源码一致（CI 用，不一致退出码 1）
 */
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const projectPath = join(repoRoot, "packages/genealogy-core/tsconfig.cjs.json");
const targetDir = join(
  repoRoot,
  "apps/miniprogram/lib/generated/genealogy-core",
);
const check = process.argv.includes("--check");

const tsPackagePath = require.resolve("typescript/package.json");
const tscBin = join(dirname(tsPackagePath), "bin/tsc");

function listArtifacts(dir) {
  return existsSync(dir)
    ? readdirSync(dir)
        .filter((file) => file.endsWith(".js") || file.endsWith(".d.ts"))
        .sort()
    : [];
}

function listJs(dir) {
  return existsSync(dir)
    ? readdirSync(dir)
        .filter((file) => file.endsWith(".js"))
        .sort()
    : [];
}

function compile(outDir) {
  execFileSync(
    process.execPath,
    [tscBin, "-p", projectPath, "--outDir", outDir],
    { cwd: repoRoot, stdio: "inherit" },
  );
}

/** 运行时零外部依赖：产物只允许 require 相对路径。 */
function assertNoExternalRequire(dir) {
  for (const file of listJs(dir)) {
    const source = readFileSync(join(dir, file), "utf8");
    for (const match of source.matchAll(/require\(["']([^"']+)["']\)/g)) {
      if (!match[1].startsWith(".")) {
        throw new Error(
          `[core:cjs] ${file} 引入外部运行时依赖: ${match[1]}（核心包必须保持零运行时依赖）`,
        );
      }
    }
  }
}

if (check) {
  const outDir = mkdtempSync(join(tmpdir(), "yunpu-core-cjs-"));
  try {
    compile(outDir);
    assertNoExternalRequire(outDir);

    const expected = listArtifacts(outDir);
    const actual = listArtifacts(targetDir);
    const mismatches = [];
    if (expected.join("|") !== actual.join("|")) {
      mismatches.push(
        `文件集合不一致：生成 [${expected.join(", ")}] / 已提交 [${actual.join(", ")}]`,
      );
    }
    for (const file of expected) {
      const generated = readFileSync(join(outDir, file), "utf8");
      const committed = existsSync(join(targetDir, file))
        ? readFileSync(join(targetDir, file), "utf8")
        : null;
      if (generated !== committed) mismatches.push(file);
    }

    if (mismatches.length > 0) {
      console.error(
        "[core:cjs:check] 小程序 CJS 产物与核心源码不一致，请运行 `pnpm core:cjs:gen`：",
      );
      for (const item of mismatches) console.error(`  - ${item}`);
      process.exitCode = 1;
    } else {
      console.log(`[core:cjs:check] OK (${expected.length} files)`);
    }
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
} else {
  rmSync(targetDir, { recursive: true, force: true });
  mkdirSync(targetDir, { recursive: true });
  compile(targetDir);
  assertNoExternalRequire(targetDir);
  console.log(
    `[core:cjs:gen] 写入 ${listArtifacts(targetDir).length} files -> ${targetDir}`,
  );
}