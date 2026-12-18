# ADR-0111: Puwen Editor Default Typography & PDF Physical `pt` Scale

- **Status**: Accepted
- **Date**: 2026-12-18
- **Related**: ADR-0063, ADR-0109, ADR-0110

## Context

Genealogy editors (often senior clan committee members) reported that the default `16px` body size in the Puwen rich-text editor was too small for comfortable drafting, and headings (`H1`–`H3`) inherited the same serif font as body text with weak visual hierarchy. Meanwhile, auto-generated PDF book pages (TOC, Lineage Index, Diaoxian Tree, Shixi Table, and Article pages) had two inconsistencies:

1. `drawArticlePage` flattened rich-text HTML into plain paragraphs, discarding `<h1>`/`<h2>`/`<h3>` hierarchy authored in the editor.
2. Page titles and generation badges on auto-generated pages reused the body serif font (and some titles still used percentage-of-width sizing rather than physical `pt`).

If PDF article body text were scaled 1:1 from the `22px` screen editor (`≈16.5pt` at 96 dpi), a standard thread-bound page (`185×290mm`) would hold roughly ~200 characters per page and double total book length and printing cost.

## Decision

Adopt a **dual-track typography scale** separating screen editing ergonomics from physical print typesetting, paired with a unified **Heiti (sans-serif) headings/rulers + Songti (serif) body/names** contrast across the book:

### 1. Puwen Editor & Single-Article Proof HTML (Screen Ergonomics)
- **Body (`p`)**: Songti serif (`'Noto Serif SC', 'Songti SC', 'SimSun', 'STSong', Georgia, serif`), `22px`, line-height `1.85`, `2em` first-line indent.
- **Heading 1 (`h1`)**: Heiti sans-serif bold (`'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', 'Heiti SC', 'SimHei', sans-serif`), `36px`, line-height `1.35`, no indent.
- **Heading 2 (`h2`)**: Heiti bold, `30px`, line-height `1.4`, no indent.
- **Heading 3 (`h3`)**: Heiti bold, `26px`, line-height `1.45`, no indent.
- Toolbar default font-size readout reflects active block defaults (`22px` / `36px` / `30px` / `26px`), and the font-size selector includes `22px`, `26px`, `30px`, `36px`.

### 2. PDF Book Generation (Physical `pt` Print Scale)
All page titles, volume headers, inline article headings, and generation badges default to Heiti bold/semibold; body prose, TOC items, index entries, and member names use the book's configured body font (default Songti):

- **Article Pages**: Page title `18pt` Heiti bold; inline `h1 / h2 / h3` preserved and rendered at `16pt / 14pt / 12.5pt` Heiti bold; body `12pt` standard (`10.5pt` compact / `13pt` loose); independent author `10.5pt`.
- **Table of Contents (谱书总目)**: Page title `18pt` Heiti bold; volume header `12.5pt` Heiti bold; entries & page numbers `11pt` body font.
- **Lineage Index (族丁检索表)**: Page title `18pt` Heiti bold; index cells `10.5pt` body font (floor `9pt` under dense columns).
- **Diaoxian Tree (世系吊线图)**: Page title `18pt` Heiti bold; generation ruler `11pt` Heiti semibold; node names `12pt` body font bold (floor `9.5pt`).
- **Shixi Table (世系表)**:
  - Classical vertical (Ou/Su): generation badge Heiti bold; member name `12.5pt` body font bold; biography `10.5pt` body font (floor `9pt`).
  - Modern horizontal: generation bar `13pt` Heiti bold; member name `12pt` body font bold; biography `10.5pt` body font.

## Consequences

- Senior editors get comfortable `22px` / `36px` screen readability and clear heading hierarchy without inflating printed book page counts.
- Headings authored inside Puwen articles now survive compilation into both horizontal and vertical PDF book pages.
- Users who switch the book's body font family (e.g., to Kaiti or Heiti) in layout settings still override body/name typography while preserving Heiti contrast for structural titles and generation badges.
