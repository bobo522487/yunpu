import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

async function sourceFiles(root: string): Promise<string[]> {
  const found: string[] = [];
  async function walk(dir: string): Promise<void> {
    for (const entry of await readdir(dir)) {
      const path = join(dir, entry);
      const info = await stat(path);
      if (info.isDirectory()) {
        // 夹具代表存量记录名，界面按原值显示，不属于新增文案。
        if (entry === "__fixtures__") continue;
        await walk(path);
      } else if (
        (path.endsWith(".ts") ||
          path.endsWith(".tsx") ||
          path.endsWith(".js") ||
          path.endsWith(".wxml") ||
          path.endsWith(".json")) &&
        !path.endsWith(".test.ts") &&
        !path.endsWith(".test.tsx")
      ) {
        found.push(path);
      }
    }
  }
  await walk(root);
  return found;
}

function visibleLines(text: string): { line: number; text: string }[] {
  return text
    .split("\n")
    .map((raw, index) => ({ line: index + 1, text: raw.trim() }))
    .filter(
      ({ text: line }) =>
        line.length > 0 &&
        !line.startsWith("//") &&
        !line.startsWith("/*") &&
        !line.startsWith("*") &&
        !line.startsWith("{/*"),
    );
}

async function oldTermOffenders(root: string): Promise<string[]> {
  const offenders: string[] = [];
  for (const file of await sourceFiles(root)) {
    const text = await readFile(file, "utf8");
    for (const { line, text: content } of visibleLines(text)) {
      if (content.includes("谱系"))
        offenders.push(`${file}:${line} ${content}`);
    }
  }
  return offenders;
}

function oldTermLines(text: string): string[] {
  return text
    .split("\n")
    .filter((line) => line.includes("谱系"))
    .map((line) => line.trim());
}

describe("ADR-0182 文案统一按国标标准化为世系", () => {
  test("apps/web/src 生产源码的用户可见文案不含「谱系」", async () => {
    expect(await oldTermOffenders("apps/web/src")).toEqual([]);
  });

  test("packages/shared/src 用户可见文案不含「谱系」", async () => {
    expect(await oldTermOffenders("packages/shared/src")).toEqual([]);
  });

  test("apps/miniprogram 生产源码的用户可见文案不含「谱系」", async () => {
    expect(await oldTermOffenders("apps/miniprogram")).toEqual([]);
  });

  test("新建默认名为「主世系」，demo 与目录默认文案无「谱系」", async () => {
    const projectService = await readFile(
      "apps/api/src/modules/project/service.ts",
      "utf8",
    );
    const personQueries = await readFile(
      "apps/api/src/modules/person/mutation-helpers.ts",
      "utf8",
    );
    const demoSeed = await readFile(
      "apps/api/src/modules/auth/demo-seed.ts",
      "utf8",
    );
    const demoSeedData = await readFile(
      "apps/api/src/modules/auth/demo-seed-data.ts",
      "utf8",
    );
    const bookQueries = await readFile(
      "apps/api/src/modules/book/queries.ts",
      "utf8",
    );
    const bookDefaults = await readFile(
      "packages/shared/src/bookDefaults.ts",
      "utf8",
    );

    expect(personQueries).toContain("主世系");
    expect(demoSeedData).toContain('DEMO_LINEAGE_FOLDER_NAME = "总世系与支系"');
    expect(demoSeedData).toContain('DEMO_LINEAGE_NAME = "眉山苏氏总世系"');
    expect(bookDefaults).toContain('label: "世系"');
    expect(oldTermLines(projectService)).toEqual([]);
    expect(oldTermLines(personQueries)).toEqual([]);
    expect(oldTermLines(demoSeed)).toEqual([]);
    expect(oldTermLines(demoSeedData)).toEqual([]);
    expect(oldTermLines(bookQueries)).toEqual([]);
    expect(oldTermLines(bookDefaults)).toEqual([]);
  });

  test("空世系名称的校验提示为「世系名称不能为空」", async () => {
    const { CreateLineageSchema, UpdateLineageSchema } = await import(
      "../../packages/shared/src/schemas.ts"
    );
    const created = CreateLineageSchema.safeParse({ name: "" });
    expect(created.success).toBe(false);
    if (!created.success) {
      expect(created.error.issues[0]?.message).toBe("世系名称不能为空");
    }
    const updated = UpdateLineageSchema.safeParse({ name: "", version: 1 });
    expect(updated.success).toBe(false);
    if (!updated.success) {
      expect(updated.error.issues[0]?.message).toBe("世系名称不能为空");
    }
  });
});
