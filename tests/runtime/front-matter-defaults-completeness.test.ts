import {
  type BookPublishingMeta,
  extractFamilyLayoutConfig,
  FAMILY_FRONT_MATTER_DEFAULT_KEYS,
  type FamilyFrontMatterDefaults,
  FamilyFrontMatterDefaultsSchema,
} from "@yunpu/shared";
import { describe, expect, it } from "vitest";

describe("FAMILY_FRONT_MATTER_DEFAULT_KEYS completeness", () => {
  it("matches every key of FamilyFrontMatterDefaultsSchema", () => {
    const schemaKeys = Object.keys(
      FamilyFrontMatterDefaultsSchema.shape,
    ).sort();
    const listKeys = [...FAMILY_FRONT_MATTER_DEFAULT_KEYS].sort();
    expect(listKeys).toEqual(schemaKeys);
  });

  it("preserves all 26 schema keys through extractFamilyLayoutConfig round-trip", () => {
    const sample: Required<FamilyFrontMatterDefaults> = {
      showCoverPage: true,
      showTitlePage: false,
      bookName: "清河张氏宗谱",
      coverSubtitle: "续修本",
      editionRound: "六修",
      coverYear: "丙午年",
      compilationDate: "2026年12月",
      editor: "张氏修谱委员会",
      responsibleEditor: "张明",
      editorialBoard: "张一、张二",
      publisher: "清河堂",
      summary: "家族珍藏，妥善保存",
      receiptNoMode: "manual",
      archiveCode: "QH-2026-01",
      issueDate: "2026-12",
      coverInsideText: "封二题记",
      backCoverInsideText: "封三附记",
      bookFormat: "大16开",
      printSheets: "18",
      printRun: "300",
      volumeTitle: "卷一",
      customPageBgModes: { cover: "image" },
      customPageImages: { cover: "https://example.com/cover.png" },
      showCopyrightQr: true,
      copyrightQrImageUrl: "https://example.com/qr.png",
      hiddenFields: ["junwang"],
    };

    const extracted = extractFamilyLayoutConfig({
      publishingMeta: sample as unknown as BookPublishingMeta,
    });

    expect(extracted.frontMatterDefaults).toEqual(sample);
  });

  it("keeps empty-string filtering for truthy string keys and empty-array filtering for hiddenFields", () => {
    const extracted = extractFamilyLayoutConfig({
      publishingMeta: {
        coverSubtitle: "",
        responsibleEditor: "",
        editorialBoard: "",
        publisher: "",
        summary: "",
        hiddenFields: [],
      },
    });

    expect(extracted.frontMatterDefaults).toEqual({
      summary: "",
    });
  });
});
