import {
  auditColumnBaselineAlignment,
  auditPrintBoxBleed,
  auditSpreadBanxinAlignment,
  type CanonicalPaperSize,
  DEFAULT_MAX_ALIGNMENT_ERROR_MM,
  type PageBoxSnapshotMm,
  pxRectToMm,
  resolvePaperDimensionsMm,
  resolvePrintPageBoxes,
} from "@yunpu/book-engine";
import type { BookHeaderStyle } from "@yunpu/shared";
import { describe, expect, it } from "vitest";
import { resolvePageChromeGeometry } from "@/features/books/domain/banxinChromeModel";
import type { BookLayoutConfig } from "@/features/books/types";

const PAPER_SIZES: CanonicalPaperSize[] = [
  "thread_185x290",
  "d16_210x285",
  "k16_185x260",
];

const HEADER_STYLES: BookHeaderStyle[] = [
  "style_1",
  "style_2",
  "classical_3",
  "tongzi",
  "tongzi_center",
  "style_3",
  "none",
];

const BINDING_STYLES: Array<BookLayoutConfig["bindingStyle"]> = [
  "thread",
  "hardcover",
];

const OPEN_DIRECTIONS: Array<"left" | "right"> = ["left", "right"];

function makeLayout(params: {
  paperSize: CanonicalPaperSize;
  headerStyle: BookHeaderStyle;
  bindingStyle: BookLayoutConfig["bindingStyle"];
  openDirection: "left" | "right";
}): BookLayoutConfig {
  return {
    paperSize: params.paperSize,
    bindingStyle: params.bindingStyle,
    openDirection: params.openDirection,
    headerStyle: params.headerStyle,
    borderStyle: "double_line",
    fishtailStyle: "black",
    fontFamily: "song",
    density: "standard",
    pageNumberStyle: "chinese",
    lineageStyle:
      params.bindingStyle === "thread" ? "ou_style" : "modern_double",
  } as BookLayoutConfig;
}

describe("ADR-0152 print geometry & <= 0.5 mm banxin/column alignment gate", () => {
  it("passes <= 0.5 mm whole-book spread banxin & frame alignment across all 3 papers × 7 header styles × 2 bindings × 2 open directions", () => {
    // 300 DPI equivalent (~11.811 px/mm) and Proof print mode (7 px/mm)
    const densities = [7, 300 / 25.4];

    for (const pxPerMm of densities) {
      for (const paperSize of PAPER_SIZES) {
        const { widthMm, heightMm } = resolvePaperDimensionsMm(paperSize);
        const widthPx = Math.round(widthMm * pxPerMm);
        const heightPx = Math.round(heightMm * pxPerMm);

        for (const headerStyle of HEADER_STYLES) {
          for (const bindingStyle of BINDING_STYLES) {
            for (const openDirection of OPEN_DIRECTIONS) {
              const layout = makeLayout({
                paperSize,
                headerStyle,
                bindingStyle,
                openDirection,
              });

              const leftGeom = resolvePageChromeGeometry({
                layout,
                widthPx,
                heightPx,
                pxPerMm,
                banxinSide: "left",
                mirrorCenterTongzi: true,
              });
              const rightGeom = resolvePageChromeGeometry({
                layout,
                widthPx,
                heightPx,
                pxPerMm,
                banxinSide: "right",
                mirrorCenterTongzi: true,
              });

              const leftSnap: PageBoxSnapshotMm = {
                pageNo: 2,
                side: "left",
                trimWidthMm: widthPx / pxPerMm,
                trimHeightMm: heightPx / pxPerMm,
                frameRectMm: pxRectToMm(leftGeom.frameRect, pxPerMm),
                innerRectMm: pxRectToMm(leftGeom.innerRect, pxPerMm),
                railRectMm: leftGeom.railRect
                  ? pxRectToMm(leftGeom.railRect, pxPerMm)
                  : null,
                contentBoxMm: pxRectToMm(leftGeom.contentBox, pxPerMm),
              };
              const rightSnap: PageBoxSnapshotMm = {
                pageNo: 3,
                side: "right",
                trimWidthMm: widthPx / pxPerMm,
                trimHeightMm: heightPx / pxPerMm,
                frameRectMm: pxRectToMm(rightGeom.frameRect, pxPerMm),
                innerRectMm: pxRectToMm(rightGeom.innerRect, pxPerMm),
                railRectMm: rightGeom.railRect
                  ? pxRectToMm(rightGeom.railRect, pxPerMm)
                  : null,
                contentBoxMm: pxRectToMm(rightGeom.contentBox, pxPerMm),
              };

              const report = auditSpreadBanxinAlignment(leftSnap, rightSnap, {
                maxErrorMm: DEFAULT_MAX_ALIGNMENT_ERROR_MM,
                isTongziCenter: headerStyle === "tongzi_center",
              });

              expect(
                report.passed,
                `Failed [${paperSize}/${headerStyle}/${bindingStyle}/${openDirection}@${pxPerMm.toFixed(2)}px/mm]: ${report.failures.map((f) => `${f.name}(${f.deltaMm}mm)`).join(", ")}`,
              ).toBe(true);
              expect(report.maxDeltaMm).toBeLessThanOrEqual(
                DEFAULT_MAX_ALIGNMENT_ERROR_MM,
              );
            }
          }
        }
      }
    }
  });

  it("keeps multi-column prose and lineage table rails aligned within <= 0.5 mm inside resolved contentBox", () => {
    const pxPerMm = 300 / 25.4;
    for (const paperSize of PAPER_SIZES) {
      const { widthMm, heightMm } = resolvePaperDimensionsMm(paperSize);
      const layout = makeLayout({
        paperSize,
        headerStyle: "style_1",
        bindingStyle: "thread",
        openDirection: "right",
      });
      const geom = resolvePageChromeGeometry({
        layout,
        widthPx: Math.round(widthMm * pxPerMm),
        heightPx: Math.round(heightMm * pxPerMm),
        pxPerMm,
        banxinSide: "right",
      });
      const boxMm = pxRectToMm(geom.contentBox, pxPerMm);

      // Simulate 5-column Ou-style lineage table evenly partitioned across contentBox
      const cols = 5;
      const colGapMm = 0; // adjacent ruled columns
      const colWidthMm = (boxMm.w - colGapMm * (cols - 1)) / cols;
      const bands = Array.from({ length: cols }, (_, i) => ({
        columnIndex: i,
        xMm: boxMm.x + i * (colWidthMm + colGapMm),
        widthMm: colWidthMm,
        topBaselineMm: boxMm.y,
        bottomBaselineMm: boxMm.y + boxMm.h,
      }));

      const report = auditColumnBaselineAlignment(bands, {
        maxErrorMm: DEFAULT_MAX_ALIGNMENT_ERROR_MM,
        expectedColumnGapMm: 0,
      });
      expect(report.passed).toBe(true);
      expect(report.maxDeltaMm).toBeLessThanOrEqual(0.05);
    }
  });

  it("verifies 3 mm bleed box geometry has 0.00 mm trim-origin drift for all canonical book sizes", () => {
    for (const paperSize of PAPER_SIZES) {
      const { widthMm, heightMm } = resolvePaperDimensionsMm(paperSize);
      const boxSpec = resolvePrintPageBoxes({
        trimWidthMm: widthMm,
        trimHeightMm: heightMm,
        bleedMm: 3,
        includeCropMarks: false,
      });
      const bleedAudit = auditPrintBoxBleed(boxSpec, 3, 0.05);
      expect(bleedAudit.passed).toBe(true);
      expect(bleedAudit.maxDeltaMm).toBeLessThanOrEqual(0.01);
    }
  });
});
