import { access, readFile } from "node:fs/promises";
import { describe, expect, test } from "vitest";

// 项目只允许一份权威术语表：仓库根目录 GLOSSARY.md。
// ADR 与 specs/ 是只读历史归档，允许保留当时的路径描述。
const LIVE_DOCS = [
  "AGENTS.md",
  "docs/constitution.md",
  "docs/coding-standards.md",
  "docs/agents/domain.md",
];

describe("单一份术语表", () => {
  test("权威术语表只存在于仓库根目录", async () => {
    await expect(access("docs/glossary.md")).rejects.toThrow();
    await expect(access("GLOSSARY.md")).resolves.toBeUndefined();
  });

  test("活跃规范文档不引用已删除的 docs/glossary.md", async () => {
    for (const file of LIVE_DOCS) {
      const text = await readFile(file, "utf8");
      expect(text, `${file} 仍引用 docs/glossary.md`).not.toContain(
        "glossary.md",
      );
      expect(text, `${file} 未指向根目录 GLOSSARY.md`).toContain("GLOSSARY.md");
    }
  });
});
