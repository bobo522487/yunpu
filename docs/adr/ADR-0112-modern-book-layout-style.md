# ADR-0112: "Modern Book" (现代书籍) Layout Style

- **Status**: Accepted
- **Date**: 2026-12-18
- **Related**: ADR-0109, ADR-0110, ADR-0111

## Context

Previously, the `modern_double` layout preset was labeled 「现代式 / 现代双栏」 and paired a single-line modern header (`style_3`) with compact dual-column lineage cards. Users preparing modern hardcover genealogies requested a canonical **现代书籍** layout matching modern left-to-right reading conventions while retaining classical genealogy elegance:

- Classical double-border black-fishtail banxin frame (`style_1`) with symmetric left/right spread headers;
- Horizontal 9-generation tree diagram (**横九世**) extending left-to-right with cross-referenced biography page numbers;
- Full-width single-column biography table (**行传不分栏**) with centered octagonal generation plaques;
- 4-column stroke-count + pinyin-initial index (**索引**).

## Decision

1. **Preserve enum ID `modern_double` for backward compatibility**: Keep the persisted enum value `"modern_double"` unchanged so existing books and APIs require zero schema migration, while renaming all user-facing labels, template names, and copy to **「现代书籍」** with description: *「以现代书籍阅读习惯及设计风格，对世系、行传进行排版设计；符合现代人从左至右的阅读习惯。」*
2. **Default preset configuration**:
   - Hardcover left-opening (`bindingStyle: 'hardcover'`, `openDirection: 'left'`), D16 (`d16_210x285`, 21.0×28.5cm);
   - Classical-1 header (`headerStyle: 'style_1'`, `borderStyle: 'double'`, `fishtailStyle: 'black'`);
   - Horizontal TOC (`tocStyle: 'horizontal'`), 4-column horizontal index (`indexTableStyle: 'horizontal'`, `indexTableColumns: 4`), horizontal 9-generation tree (`lineageTreeStyle: 'horizontal'`, `lineageTreeGenerations: 9`), Arabic page numbers (`pageNumberStyle: 'arabic'`).
3. **Symmetric odd/even banxin rail (`style_1` in Modern Book)**:
   - Even (left) pages place the banxin rail on the left outer edge and display the current section/chapter title in the middle section.
   - Odd (right) pages place the banxin rail on the right outer edge and display the book subtitle (`resolveCoverSubtitle`, falling back to `volumeNo`) in the middle section.
   - Bottom section below the lower bar displays the hall name vertically and the Arabic page number centered at the foot.
4. **4-Column Stroke + Pinyin Index**: Group index entries by first-character stroke count (black rounded pill `四画`, `六画`…) and pinyin initial (`【Y】`, `【G】`…), flowing top-to-bottom across 4 columns separated by subtle vertical rules.
5. **Horizontal 9-Generation Tree & Full-Width Biography**:
   - Tree renders `1世`–`9世` octagonal plaques across the top, expanding parent-to-child branches left-to-right with red node markers and `图N` cross-references to biography pages.
   - Biography table renders centered octagonal generation plaques (`第一世`…) and full-width left-to-right member entries with father/spouse/children lines and `PN` cross-references.
6. **Watermark-Free Template Samples**: Replace the legacy single `modern-01.svg` sample with three clean vector SVG previews (`modern-01.svg` index/TOC, `modern-02.svg` horizontal 9-gen tree, `modern-03.svg` full-width biography).

## Consequences

- Existing books stored with `lineageStyle: "modern_double"` automatically upgrade to the Modern Book visual grammar without migration.
- Both browser preview (`CompiledPageRenderer`) and client PDF export (`bookPdfGenerator`) share the same symmetric banxin, stroke/pinyin index, horizontal 9-gen tree, and full-width biography structure.
