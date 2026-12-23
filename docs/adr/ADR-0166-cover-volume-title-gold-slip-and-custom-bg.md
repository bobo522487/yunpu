# ADR-0166：封面卷名、原版鎏金题签与前/后六页自定义背景图

- **状态**：已采纳（2026-12-23）
- **关联**：ADR-0164、ADR-0165

## 背景

在 ADR-0165 合并后，实际预览检视与用户确认以下 refinements：
1. 封面需要在「卷号」之下增加「卷名」（效果图展示「卷号·卷名」）。
2. 「修次 + 年份」此前使用带左右空格的 `' · '`，竖排渲染下间距明显过宽；需与「郡望·堂号」的视觉间距保持完全一致。
3. 题签框「鎏金」色（`#F5E4B3 / #B38528 / #2A1D0D`）偏淡，需恢复为原模板经典的浓烈鎏金色（`#F4DA6B` 底 + `#161412` 双框 + `#141210` 墨字）。
4. 「封面扉页」的每一个物理页面（封一、封二、封三、封四、扉页、版权页）都需要支持「背景（默认 / 自定义）」——选择自定义时可上传图片，并**作为背景图叠在文字下面**；封二与封三因此移除原文本「内容」输入框。

## 决策

1. **卷名字段（`volumeTitle?: string`）**：
   - 新增至 `FamilyFrontMatterDefaults` 与 `BookPublishingMeta`，与 `bookName` / `editionRound` / `compilationDate` 同源；切换体例模板时保留已填卷号与卷名。
2. **三组词统一紧排间距**：
   - 数据层统一以紧排 `'·'` 拼接「郡望·堂号」「卷号·卷名」「修次·年份」（仅两项均非空时带圆点）。
   - 线装竖排统一采用 `<span>part1</span><span className="my-1 opacity-85">·</span><span>part2</span>` 渲染，使三组间距严格一致。
3. **鎏金题签色回归原模板**：
   - `resolveCoverTitleSlipPalette` 中 `gold` 固定使用 `#F4DA6B`（`slipBg`）、`#161412`（`slipBorder`）、`#141210`（`slipText`）。
   - 现代封面同步在 `gold` 模式下采用 `#F4DA6B` 强调色。
4. **六页自定义背景图（`customPageBgModes` + `customPageImages`）**：
   - 覆盖 `cover` / `cover_inside` / `back_cover_inside` / `back_cover` / `title_page` / `copyright`。
   - 每页增加一行「背景（默认 / 自定义）」，选「自定义」后展开上传按钮（复用 `uploadArticleAssetRequest`）、缩略图与清除按钮。
   - 只持久化资源 URL，不向版式 JSON 写入 Base64。
   - 渲染时背景图位于文字与印章之下（`background-size: cover; background-position: center` / PDF Canvas 同源 `drawImage` 铺底）。
   - 封二、封三移除「内容」文本框，默认保持素白衬页，自定义且上传后显示背景图。
