import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import {
  extractBookToc as coreExtractBookToc,
  htmlToParagraphs as coreHtmlToParagraphs,
  normalizeCompiledPage as coreNormalizeCompiledPage,
  toChineseNumeral as coreToChineseNumeral,
} from "../../packages/genealogy-core/src/bookPublication";

const require = createRequire(import.meta.url);
const {
  htmlToParagraphs,
  extractBookToc,
  normalizeCompiledPage,
  toChineseNumeral,
} = require("../../apps/miniprogram/lib/book-reader.js") as {
  htmlToParagraphs: (html: string) => string[];
  extractBookToc: (
    pages: Array<Record<string, unknown>>,
  ) => Array<{ title: string; pageNo: number; pageIndex: number }>;
  toChineseNumeral: (num: number) => string;
  normalizeCompiledPage: (
    page: Record<string, unknown>,
    index: number,
  ) => {
    type: string;
    sectionLabel?: string;
    pageNo: number;
    paragraphs: string[];
    indexRows: Array<{
      name: string;
      pageRef: string;
      generationLabel?: string;
      refLabel?: string;
      targetPageNo?: number;
    }>;
    treePersons?: Array<{
      name: string;
      generationLabel?: string;
      indentRpx?: number;
    }>;
    lineageEntries: Array<{
      name: string;
      summaryText: string;
      generationLabel?: string;
      fatherText?: string;
    }>;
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

  it("renders the three lineage page types with Web-aligned row grammar", () => {
    expect(toChineseNumeral(1)).toBe("一");
    expect(toChineseNumeral(12)).toBe("十二");
    expect(toChineseNumeral(20)).toBe("二十");

    const indexPage = normalizeCompiledPage(
      {
        pageNo: 5,
        type: "lineage_index",
        indexRows: [
          { generation: 1, name: "张三", fatherName: "", pageRef: 3 },
          { generation: 12, name: "张十二", fatherName: "张三", pageRef: 9 },
        ],
      },
      4,
    );
    expect(indexPage.indexRows[0]).toMatchObject({
      generationLabel: "第一世",
      refLabel: "P.3",
      targetPageNo: 3,
    });
    expect(indexPage.indexRows[1]).toMatchObject({
      generationLabel: "第十二世",
      fatherName: "张三",
    });

    const treePage = normalizeCompiledPage(
      {
        pageNo: 6,
        type: "lineage_tree",
        treePersons: [
          { id: "t1", generation: 1, name: "张三", rank: "长子" },
          { id: "t2", generation: 3, name: "张五", rank: "" },
        ],
      },
      5,
    );
    expect(treePage.treePersons?.[0]).toMatchObject({
      generationLabel: "[一世]",
      indentRpx: 0,
    });
    expect(treePage.treePersons?.[1]).toMatchObject({
      generationLabel: "[三世]",
      indentRpx: 56,
    });

    const tablePage = normalizeCompiledPage(
      {
        pageNo: 7,
        type: "lineage_table",
        lineageEntries: [
          {
            id: "e1",
            generation: 2,
            name: "张四",
            fatherName: "张三",
            summaryText: "勤俭持家。",
          },
        ],
      },
      6,
    );
    expect(tablePage.lineageEntries[0]).toMatchObject({
      generationLabel: "第二世",
      fatherText: "（张三之子）",
      summaryText: "勤俭持家。",
    });
  });

  it("normalizes appendix pages with authoritative 卷末 label", () => {
    const appendixPage = normalizeCompiledPage(
      {
        pageNo: 8,
        type: "article",
        sectionCode: "appendix",
        title: "后记",
        contentHtml: "<p>编纂志略。</p>",
      },
      7,
    );
    expect(appendixPage.sectionLabel).toBe("卷末");
    expect(appendixPage.paragraphs).toEqual(["编纂志略。"]);
  });

  it("matches @yunpu/genealogy-core bookPublication outputs directly", () => {
    const sample = {
      pageNo: 6,
      type: "lineage_tree",
      sectionCode: "lineage",
      treePersons: [
        { id: "t1", generation: 2, name: "张三", rank: "长子" },
        { id: "t2", generation: 4, name: "张五", rank: "" },
      ],
    };
    expect(toChineseNumeral(23)).toBe(coreToChineseNumeral(23));
    expect(htmlToParagraphs("<p>甲</p><p>乙</p>")).toEqual(
      coreHtmlToParagraphs("<p>甲</p><p>乙</p>"),
    );
    expect(extractBookToc([sample])).toEqual(coreExtractBookToc([sample]));
    const coreVm = coreNormalizeCompiledPage(sample, 5);
    const mpVm = normalizeCompiledPage(sample, 5);
    expect(mpVm.treePersons?.map((p) => p.indentRpx)).toEqual(
      coreVm.treePersons.map((p) => p.indentLevel * 28),
    );
  });
});
