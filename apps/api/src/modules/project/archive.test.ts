import { describe, expect, it } from "vitest";
import { toReplaceLineageGraphInput } from "../gedcom/adapter";
import { parseGedcomV7 } from "../gedcom/gedcomParser";
import { serializeGedcomV7 } from "../gedcom/gedcomSerializer";
import {
  buildArchiveFileChecksum,
  buildArticleMarkdown,
  buildReadmeText,
  parseArticleMarkdownFallback,
  resolveFileExtension,
  resolveMimeTypeFromExtension,
  sanitizeArchiveSegment,
  tiptapJsonToMarkdown,
} from "./archive-format";

describe("sanitizeArchiveSegment", () => {
  it("保留合法中文与字母数字并清理路径非法字符", () => {
    expect(sanitizeArchiveSegment("桐梓毛台陈氏宗谱", "fallback")).toBe(
      "桐梓毛台陈氏宗谱",
    );
    expect(sanitizeArchiveSegment('房支/A:B*C?"<>|', "fallback")).toBe(
      "房支_A_B_C_____",
    );
  });

  it("在空值或全空白时返回兜底名称并截断超长片段", () => {
    expect(sanitizeArchiveSegment("", "family")).toBe("family");
    expect(sanitizeArchiveSegment("   \t\n  ", "family")).toBe("family");
    expect(sanitizeArchiveSegment(null, "family")).toBe("family");
    expect(sanitizeArchiveSegment("字".repeat(100), "family")).toHaveLength(64);
  });
});

describe("resolveFileExtension", () => {
  it("根据 MIME 或后缀准确解析图片扩展名", () => {
    expect(resolveFileExtension("image/png")).toBe("png");
    expect(resolveFileExtension("image/webp")).toBe("webp");
    expect(resolveFileExtension("projects/1/avatar.jpeg")).toBe("jpg");
    expect(resolveFileExtension(null, "jpg")).toBe("jpg");
  });
});

describe("tiptapJsonToMarkdown", () => {
  it("将标题、段落、引用、有序与无序列表转为可读 Markdown", () => {
    const doc = {
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "一、迁徙源流" }],
        },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "明末清初入黔。" },
            { type: "hardBreak" },
            { type: "text", text: "定居桐梓毛台。" },
          ],
        },
        {
          type: "blockquote",
          content: [
            {
              type: "paragraph",
              content: [{ type: "text", text: "慎终追远，民德归厚。" }],
            },
          ],
        },
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: "长房" }],
                },
              ],
            },
            {
              type: "listItem",
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: "二房" }],
                },
              ],
            },
          ],
        },
        {
          type: "orderedList",
          content: [
            {
              type: "listItem",
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: "修谱凡例" }],
                },
              ],
            },
          ],
        },
        { type: "horizontalRule" },
      ],
    };

    expect(tiptapJsonToMarkdown(doc)).toBe(
      [
        "## 一、迁徙源流",
        "明末清初入黔。\n定居桐梓毛台。",
        "> 慎终追远，民德归厚。",
        "- 长房\n- 二房",
        "1. 修谱凡例",
        "---",
      ].join("\n\n"),
    );
  });

  it("空节点或非法输入安全返回空字符串", () => {
    expect(tiptapJsonToMarkdown(null)).toBe("");
    expect(tiptapJsonToMarkdown(undefined)).toBe("");
    expect(tiptapJsonToMarkdown("plain")).toBe("");
  });
});

describe("buildArticleMarkdown & buildReadmeText", () => {
  it("生成带标题、副标题、作者和更新时间的 Markdown 与 README 摘要", () => {
    const md = buildArticleMarkdown({
      title: "修谱序",
      subtitle: "丙午重修",
      author: "陈博",
      updatedAt: new Date("2027-01-01T00:00:00Z"),
      contentJson: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "正文内容。" }],
          },
        ],
      },
    });
    expect(md).toContain("# 修谱序");
    expect(md).toContain("> 丙午重修");
    expect(md).toContain("作者：陈博 · 更新时间：2027-01-01");
    expect(md).toContain("正文内容。");

    const readme = buildReadmeText(
      {
        projectId: "proj-1",
        projectName: "桐梓毛台陈氏宗谱",
        surname: "陈",
        hallName: "颍川堂",
        lineages: [
          {
            id: "lin-1",
            name: "文祥公支",
            filePath: "lineage/01-文祥公支.ged",
            personCount: 120,
            gedcomText: "0 HEAD\n",
          },
        ],
        articles: [
          {
            id: "art-1",
            title: "修谱序",
            filePath: "articles/01-修谱序.md",
            markdown: md,
          },
        ],
        mediaRefs: [
          {
            kind: "portrait",
            objectKey: "projects/proj-1/a.jpg",
            zipPath: "media/portraits/陈文祥-12345678.jpg",
          },
        ],
      },
      new Date("2027-01-01T08:00:00Z"),
    );
    expect(readme).toContain("《桐梓毛台陈氏宗谱》家族传世归档包");
    expect(readme).toContain("支系数：1 个（共 120 位族人）");
    expect(readme).toContain("影像数：1 张人物一寸肖像，0 张相册原图");
  });
});

describe("buildArchiveFileChecksum", () => {
  it("计算 UTF-8 文本与二进制数据的准确字节长度与 SHA-256", () => {
    const textChecksum = buildArchiveFileChecksum("README.txt", "hello");
    expect(textChecksum).toEqual({
      path: "README.txt",
      bytes: 5,
      sha256:
        "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824",
    });

    const binChecksum = buildArchiveFileChecksum(
      "media/portraits/a.jpg",
      new Uint8Array([1, 2, 3, 4]),
    );
    expect(binChecksum.bytes).toBe(4);
    expect(binChecksum.sha256).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("ADR-0246 GEDCOM 7.0 OBJE/UID & Markdown 降级还原", () => {
  it("serializeGedcomV7 为原生 UUID 人物输出标准 UID 与顶层 OBJE/FILE 肖像引用", () => {
    const personUuid = "11111111-2222-4333-8444-555555555555";
    const gedcom = serializeGedcomV7({
      lineage: { name: "文祥公支", surname: "陈" },
      persons: [
        {
          id: personUuid,
          surname: "陈",
          displayName: "陈文祥",
          sex: "male",
          isLiving: false,
          names: [{ kind: "genealogy", value: "陈文祥", isPrimary: true }],
          events: [],
        },
      ],
      relations: [],
      coupleEvents: [],
      portraitMediaByPersonId: new Map([
        [
          personUuid,
          {
            filePath: "media/portraits/陈文祥-11111111.jpg",
            mimeType: resolveMimeTypeFromExtension("jpg"),
            title: "陈文祥 肖像",
          },
        ],
      ]),
    });

    expect(gedcom).toContain(`1 UID ${personUuid}`);
    expect(gedcom).toContain("1 OBJE @O1@");
    expect(gedcom).toContain("0 @O1@ OBJE");
    expect(gedcom).toContain("1 FILE media/portraits/陈文祥-11111111.jpg");
    expect(gedcom).toContain("2 FORM image/jpeg");
    expect(gedcom).toContain("2 TITL 陈文祥 肖像");

    // 验证往返解析后 UID 完整保留在 provenance 及落库 extras.gedcom 中
    const parsed = parseGedcomV7(gedcom);
    expect(parsed.persons).toHaveLength(1);
    expect(parsed.persons[0]?.provenance?.uid).toBe(personUuid);
    const replaceInput = toReplaceLineageGraphInput(parsed);
    const prov = (
      replaceInput.persons[0]?.input.extras as { gedcom?: { uid?: string } }
    )?.gedcom;
    expect(prov?.uid).toBe(personUuid);
  });

  it("parseArticleMarkdownFallback 能将历史 v1 纯 Markdown 谱文降级还原为 TipTap 结构", () => {
    const md = [
      "# 修谱序",
      "> 丙午重修",
      "作者：陈博 · 更新时间：2027-01-01",
      "",
      "## 一、源流",
      "",
      "明末清初入黔。",
      "",
      "> 慎终追远",
      "",
      "- 长房",
      "- 二房",
    ].join("\n");

    const restored = parseArticleMarkdownFallback(md);
    expect(restored.title).toBe("修谱序");
    expect(restored.subtitle).toBe("丙午重修");
    expect(restored.author).toBe("陈博");
    expect(restored.wordCount).toBeGreaterThan(0);
    expect(tiptapJsonToMarkdown(restored.contentJson)).toContain("## 一、源流");
    expect(tiptapJsonToMarkdown(restored.contentJson)).toContain("- 长房");
  });
});
