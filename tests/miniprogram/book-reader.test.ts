import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { htmlToParagraphs, extractBookToc, normalizeCompiledPage } =
  require("../../apps/miniprogram/lib/book-reader.js") as {
    htmlToParagraphs: (html: string) => string[];
    extractBookToc: (
      pages: Array<Record<string, unknown>>,
    ) => Array<{ title: string; pageNo: number; pageIndex: number }>;
    normalizeCompiledPage: (
      page: Record<string, unknown>,
      index: number,
    ) => {
      type: string;
      pageNo: number;
      paragraphs: string[];
      lineageEntries: Array<{ name: string; summaryText: string }>;
      indexRows: Array<{ name: string; pageRef: string }>;
    };
  };

describe("miniprogram book-reader", () => {
  it("strips HTML tags and scripts safely into clean paragraphs", () => {
    const paras = htmlToParagraphs(
      "<p>清河张氏&nbsp;源远流长。</p><script>alert(1)</script><p>第二段<br/>换行内容。</p>",
    );
    expect(paras).toEqual(["清河张氏 源远流长。", "第二段", "换行内容。"]);
  });

  it("extracts TOC from compiled tocEntries and maps pageNo to pageIndex", () => {
    const pages = [
      { pageNo: 1, type: "cover", sectionCode: "cover", headerTitle: "封面" },
      {
        pageNo: 2,
        type: "toc",
        sectionCode: "toc",
        headerTitle: "目录",
        tocEntries: [
          { title: "总序", pageNo: 3, level: 1 },
          { title: "世系表", pageNo: 4, level: 1 },
        ],
      },
      {
        pageNo: 3,
        type: "article",
        sectionCode: "preface",
        title: "总序",
        contentHtml: "<p>序言正文</p>",
      },
      {
        pageNo: 4,
        type: "lineage_table",
        sectionCode: "lineage",
        title: "世系表",
        lineageEntries: [
          { id: "e1", generation: 1, name: "张始祖", summaryText: "始迁祖。" },
        ],
      },
    ];

    const toc = extractBookToc(pages);
    expect(toc).toHaveLength(2);
    expect(toc[0]).toMatchObject({ title: "总序", pageNo: 3, pageIndex: 2 });
    expect(toc[1]).toMatchObject({ title: "世系表", pageNo: 4, pageIndex: 3 });

    const articleVm = normalizeCompiledPage(pages[2], 2);
    expect(articleVm.paragraphs).toEqual(["序言正文"]);

    const tableVm = normalizeCompiledPage(pages[3], 3);
    expect(tableVm.lineageEntries[0]).toMatchObject({
      name: "张始祖",
      summaryText: "始迁祖。",
    });
  });

  it("falls back to auto-generated TOC when no toc page is present", () => {
    const pages = [
      { pageNo: 1, type: "cover", sectionCode: "cover", title: "清河张氏族谱" },
      {
        pageNo: 2,
        type: "lineage_index",
        sectionCode: "lineage",
        title: "世系索引",
        indexRows: [
          { generation: 1, name: "张三", fatherName: "", pageRef: 3 },
        ],
      },
    ];
    const toc = extractBookToc(pages);
    expect(toc.map((t) => t.title)).toEqual(["清河张氏族谱", "世系索引"]);
    const indexVm = normalizeCompiledPage(pages[1], 1);
    expect(indexVm.indexRows[0]).toMatchObject({ name: "张三", pageRef: "3" });
  });
});
