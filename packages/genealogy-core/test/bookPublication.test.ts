import { describe, expect, it } from "vitest";
import {
  BOOK_SECTION_LABELS,
  buildFlipSpreads,
  extractBookToc,
  findSpreadIndexForPage,
  getBookPageDisplayTitle,
  htmlToParagraphs,
  normalizeCompiledPage,
  resolveDirectionStep,
  resolveSpreadVisualSlots,
  toChineseNumeral,
} from "../src/bookPublication";

describe("bookPublication", () => {
  it("converts positive integers to traditional Chinese book numerals", () => {
    expect(toChineseNumeral(1)).toBe("一");
    expect(toChineseNumeral(9)).toBe("九");
    expect(toChineseNumeral(10)).toBe("十");
    expect(toChineseNumeral(12)).toBe("十二");
    expect(toChineseNumeral(20)).toBe("二十");
    expect(toChineseNumeral(23)).toBe("二十三");
    expect(toChineseNumeral(99)).toBe("九十九");
    expect(toChineseNumeral(100)).toBe("一百");
    expect(toChineseNumeral(105)).toBe("一百零五");
    expect(toChineseNumeral(110)).toBe("一百一十");
    expect(toChineseNumeral(115)).toBe("一百一十五");
    expect(toChineseNumeral(128)).toBe("一百二十八");
    expect(toChineseNumeral(200)).toBe("二百");
    expect(toChineseNumeral(1005)).toBe("一千零五");
    expect(toChineseNumeral(1010)).toBe("一千零一十");
    expect(toChineseNumeral(1234)).toBe("一千二百三十四");
    expect(toChineseNumeral(0)).toBe("0");
    expect(toChineseNumeral(-1)).toBe("-1");
  });

  it("uses 附录 as the authoritative label for appendix section (ADR-0186)", () => {
    expect(BOOK_SECTION_LABELS.preface).toBe("卷首");
    expect(BOOK_SECTION_LABELS.body).toBe("正文");
    expect(BOOK_SECTION_LABELS.lineage).toBe("世系");
    expect(BOOK_SECTION_LABELS.appendix).toBe("附录");
  });

  it("strips scripts/styles/tags and decodes HTML entities into clean paragraphs", () => {
    expect(
      htmlToParagraphs(
        "<style>.a{}</style><p>清河张氏&nbsp;&ldquo;百忍&rdquo;&mdash;源远流长。</p><script>alert(1)</script><p>第二段<br/>换行。</p>",
      ),
    ).toEqual(["清河张氏 “百忍”—源远流长。", "第二段", "换行。"]);
    expect(htmlToParagraphs("   ")).toEqual([]);
  });

  it("extracts TOC from compiled toc page or falls back to deduplicated page headings", () => {
    const pagesWithToc = [
      { pageNo: 1, type: "cover", sectionCode: "cover", title: "封面" },
      {
        pageNo: 2,
        type: "toc",
        sectionCode: "toc",
        tocEntries: [
          { title: "总序", pageNo: 3, level: 1, sectionLabel: "卷首" },
          { title: "长房世系", pageNo: 4, level: 2, sectionLabel: "正文" },
        ],
      },
      { pageNo: 3, type: "article", sectionCode: "preface", title: "总序" },
      { pageNo: 4, type: "lineage_table", sectionCode: "body", title: "长房世系" },
    ];
    expect(extractBookToc(pagesWithToc)).toEqual([
      {
        key: "toc_0_3",
        title: "总序",
        sectionLabel: "卷首",
        level: 1,
        pageNo: 3,
        pageIndex: 2,
      },
      {
        key: "toc_1_4",
        title: "长房世系",
        sectionLabel: "正文",
        level: 2,
        pageNo: 4,
        pageIndex: 3,
      },
    ]);

    const pagesWithoutToc = [
      { pageNo: 1, type: "cover", sectionCode: "cover", title: "清河张氏族谱" },
      { pageNo: 2, type: "article", sectionCode: "appendix" },
      { pageNo: 3, type: "article", sectionCode: "appendix" },
    ];
    expect(extractBookToc(pagesWithoutToc)).toEqual([
      {
        key: "auto_0",
        title: "清河张氏族谱",
        sectionLabel: "封面",
        level: 1,
        pageNo: 1,
        pageIndex: 0,
      },
      {
        key: "auto_1",
        title: "附录",
        sectionLabel: "附录",
        level: 2,
        pageNo: 2,
        pageIndex: 1,
      },
    ]);
    expect(getBookPageDisplayTitle({ pageNo: 5 })).toBe("第 5 页");
  });

  it("normalizes all 6 CompiledPage types with platform-neutral indentLevel and row labels", () => {
    const article = normalizeCompiledPage(
      {
        pageNo: 3,
        type: "article",
        sectionCode: "appendix",
        title: "后记",
        author: "编委会",
        contentHtml: "<p>谨此志之。</p>",
      },
      2,
    );
    expect(article.sectionLabel).toBe("附录");
    expect(article.paragraphs).toEqual(["谨此志之。"]);
    expect(article.contentHtml).toBe("<p>谨此志之。</p>");

    const index = normalizeCompiledPage(
      {
        pageNo: 4,
        type: "lineage_index",
        indexRows: [
          { generation: 1, name: "张始祖", fatherName: "", pageRef: 6 },
          { generation: 12, name: "张十二", fatherName: "张十一", pageRef: 18 },
        ],
      },
      3,
    );
    expect(index.indexRows[0]).toMatchObject({
      generationLabel: "第一世",
      refLabel: "P.6",
      targetPageNo: 6,
    });
    expect(index.indexRows[1]).toMatchObject({
      generationLabel: "第十二世",
      fatherName: "张十一",
    });

    const tree = normalizeCompiledPage(
      {
        pageNo: 5,
        type: "lineage_tree",
        treePersons: [
          { id: "p2", generation: 2, name: "张二", rank: "长子" },
          { id: "p4", generation: 4, name: "张四", rank: "" },
        ],
      },
      4,
    );
    expect(tree.treePersons).toEqual([
      {
        key: "p2_0",
        generation: "2",
        generationLabel: "[二世]",
        indentLevel: 0,
        name: "张二",
        rank: "长子",
      },
      {
        key: "p4_1",
        generation: "4",
        generationLabel: "[四世]",
        indentLevel: 2,
        name: "张四",
        rank: "",
      },
    ]);

    const table = normalizeCompiledPage(
      {
        pageNo: 6,
        type: "lineage_table",
        lineageEntries: [
          {
            id: "e1",
            generation: 2,
            name: "张二",
            fatherName: "张一",
            summaryText: "字子明。",
          },
        ],
      },
      5,
    );
    expect(table.lineageEntries[0]).toMatchObject({
      generationLabel: "第二世",
      bracketGenerationLabel: "[第二世]",
      fatherText: "（张一之子）",
      summaryText: "字子明。",
    });

    const cover = normalizeCompiledPage(
      {
        pageNo: 1,
        type: "cover",
        sectionCode: "cover",
        title: "清河张氏宗谱",
        hallName: "百忍堂",
      },
      0,
    );
    expect(cover).toMatchObject({
      type: "cover",
      sectionLabel: "封面",
      title: "清河张氏宗谱",
      hallName: "百忍堂",
    });

    const toc = normalizeCompiledPage(
      {
        pageNo: 2,
        type: "toc",
        sectionCode: "toc",
        tocEntries: [{ title: "总序", pageNo: 3, level: 1, sectionLabel: "卷首" }],
      },
      1,
    );
    expect(toc.tocEntries).toEqual([
      { key: "e_0", title: "总序", pageNo: 3, level: 1, sectionLabel: "卷首" },
    ]);
  });

  it("ignores blank or invalid generation values instead of emitting 第0世/第NaN世 or corrupting tree indent", () => {
    const index = normalizeCompiledPage(
      {
        pageNo: 4,
        type: "lineage_index",
        indexRows: [
          { generation: "", name: "缺世次", fatherName: "", pageRef: 5 },
          { generation: "abc", name: "非数字", fatherName: "", pageRef: 6 },
        ],
      },
      3,
    );
    expect(index.indexRows[0].generationLabel).toBe("");
    expect(index.indexRows[1].generationLabel).toBe("");

    const tree = normalizeCompiledPage(
      {
        pageNo: 5,
        type: "lineage_tree",
        treePersons: [
          { id: "p1", generation: "", name: "缺世次" },
          { id: "p2", generation: 3, name: "张十三" },
          { id: "p2", generation: 4, name: "张十四" },
        ],
      },
      4,
    );
    expect(tree.treePersons[0]).toMatchObject({ generationLabel: "", indentLevel: 0 });
    expect(tree.treePersons[1]).toMatchObject({ key: "p2_1", generationLabel: "[三世]", indentLevel: 0 });
    expect(tree.treePersons[2]).toMatchObject({ key: "p2_2", generationLabel: "[四世]", indentLevel: 1 });
  });
});

describe("bookPublication flip spreads (ADR-0139)", () => {
  it("follows physical binding: cover -> [inside, title] -> [copyright, toc] -> ... -> back_cover", () => {
    const spreads7 = buildFlipSpreads(7, true);
    expect(spreads7).toEqual([
      { indices: [0], isCover: true },
      { indices: [null, 1] },
      { indices: [2, 3] },
      { indices: [4, 5] },
      { indices: [6], isBackCover: true },
    ]);
    expect(findSpreadIndexForPage(spreads7, 0)).toBe(0);
    expect(findSpreadIndexForPage(spreads7, 1)).toBe(1);
    expect(findSpreadIndexForPage(spreads7, 3)).toBe(2);
    expect(findSpreadIndexForPage(spreads7, 6)).toBe(4);

    const spreads6 = buildFlipSpreads(6, true);
    expect(spreads6).toEqual([
      { indices: [0], isCover: true },
      { indices: [null, 1] },
      { indices: [2, 3] },
      { indices: [4, null] },
      { indices: [5], isBackCover: true },
    ]);
  });

  it("uses real cover_inside pages and handles no-cover slices", () => {
    const withInside = buildFlipSpreads(7, true, [
      { type: "cover" },
      { type: "cover_inside" },
      { type: "title_page" },
      { type: "copyright" },
      { type: "toc" },
      { type: "article" },
      { type: "back_cover" },
    ]);
    expect(withInside).toEqual([
      { indices: [0], isCover: true },
      { indices: [1, 2] },
      { indices: [3, 4] },
      { indices: [5, null] },
      { indices: [6], isBackCover: true },
    ]);

    const noCover = buildFlipSpreads(4, true, [
      { type: "article" },
      { type: "article" },
      { type: "article" },
      { type: "article" },
    ]);
    expect(noCover).toEqual([
      { indices: [0, 1] },
      { indices: [2, 3] },
    ]);
  });

  it("single-page mode keeps one page per spread", () => {
    expect(buildFlipSpreads(3, false)).toEqual([
      { indices: [0], isCover: true, isBackCover: false },
      { indices: [1], isCover: false, isBackCover: false },
      { indices: [2], isCover: false, isBackCover: true },
    ]);
  });

  it("resolves facing-page slots by open direction", () => {
    const titleSpread = { indices: [null, 1] };
    expect(resolveSpreadVisualSlots(titleSpread, "right")).toEqual({
      rightIndex: null,
      leftIndex: 1,
    });
    expect(resolveSpreadVisualSlots(titleSpread, "left")).toEqual({
      leftIndex: null,
      rightIndex: 1,
    });
    expect(resolveSpreadVisualSlots({ indices: [2, 3] }, "left")).toEqual({
      leftIndex: 2,
      rightIndex: 3,
    });
    expect(resolveSpreadVisualSlots({ indices: [0] }, "left")).toEqual({
      singleIndex: 0,
    });
  });

  it("maps navigation direction to spread step", () => {
    expect(resolveDirectionStep("left", "right")).toBe(1);
    expect(resolveDirectionStep("right", "right")).toBe(-1);
    expect(resolveDirectionStep("right", "left")).toBe(1);
    expect(resolveDirectionStep("left", "left")).toBe(-1);
  });
});
