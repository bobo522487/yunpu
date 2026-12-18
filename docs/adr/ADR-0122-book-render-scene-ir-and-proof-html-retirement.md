# ADR-0122: 谱书统一渲染场景 IR 与退役 HTML 印刷校样通道

- **状态**: 已采纳（Accepted）
- **日期**: 2026-12-18
- **关联 / 替代范围**: 承接 `ADR-0110`（纯前端 Canvas PDF 导出与全屏仿真翻书阅读器）、`ADR-0112`/`ADR-0114`（现代体例与版心收敛）、`ADR-0118`（吊线配偶附注与谱系表配偶兜底）、`ADR-0121`（行传词条级前后缀与富文本加粗 `summaryRuns`）；正式取代 `ADR-0058`、`ADR-0059`、`ADR-0100`、`ADR-0102` 中「以 `apps/web/src/features/books/bookProofHtml.ts`（`generateProofHtmlDocument`）作为谱书校样与打印渲染通道」的历史约定。

## 背景

1. **生产零调用却持续漂移的第三分叉**：`ADR-0110` 将谱书在线阅读切换为全屏 `CompiledPageRenderer`（DOM）、将 PDF 导出切换为 `bookPdfGenerator.ts`（Canvas 2D + `pdfBinaryWriter.ts`）后，全站所有 UI 组件均已停止调用 `bookProofHtml.ts`（`generateProofHtmlDocument`），仅剩 4 个单元测试文件引用它；而 `bookProofHtml.ts` 长期绕开 `banxinChromeModel.ts`，缺少现代检索分组与真吊线连线，变成一条与线上彻底脱节的平行死路径。
2. **双活渲染端存在重复业务逻辑与巨型单体**：`CompiledPageRenderer.tsx`（1,244 行）、`FrontMatterPage.tsx`（833 行）与 `bookPdfGenerator.ts`（3,309 行）各自保留 `switch(page.type)`，重复计算目录降级与竖横排结构、谱文标题去重判定、现代/古籍谱系表判定、世次分组、传记粗体分词与兜底配偶称谓，以及封面/扉页/版权/封底四页场景数据，导致诸如 `isModernBook` 与 `style === 'modern_double' || opts.headerStyle === 'style_3'` 之类隐性条件漂移。
3. **持久化契约约束**：`public.book_edition.pages`（JSONB）与 `@yunpu/shared` 的 `CompiledPageSchema` 仍需稳定兼容存量快照及微信小程序阅读器（`@yunpu/genealogy-core/bookPublication`），不能破坏编译输出数据结构。

## 决策

1. **确立 `CompiledPage` → 无框架 `PageRenderScene` / `FrontMatterScene` IR → 双端薄适配器唯一渲染链**：
   - 在 `apps/web/src/features/books/domain/` 建立 `bookPageScene.ts` 与扩展 `frontMatterScene.ts`，将目录、正文标头去重、族人检索（现代笔画拼音分组 vs 古籍多栏表）、吊线图（横竖布局配置与配偶附注）、谱系表（现代行传 vs 古籍条目、世次分组、传记 token、父母子女分组与兜底配偶）以及封面/扉页/版权/封底四页场景解析收敛为纯函数 IR，与既有的 `banxinChromeModel.ts` 共同作为唯一真相源。
   - React DOM 渲染器（`CompiledPageRenderer.tsx`、`FrontMatterPage.tsx`）与 Canvas PDF 绘制模块仅负责像素映射与交互绑定，不再各自重写业务判断；保留导出阶段基于 Canvas `measureText` 的 `paginateArticlePagesForPdf` 二次分页校准，保障导出 PDF 零排版退化。
2. **将 `bookPdfGenerator.ts` 拆解为严格无环 DAG 子模块**：
   - 保持 `bookPdfGenerator.ts` 既有导出签名不变（兼容调用方与单测），内部按绘图原语、版心/无框外框、前后置四页、目录与谱文、谱系三表拆分为独立单责模块，消除 3,309 行巨型文件。
3. **正式退役 `bookProofHtml.ts`**：
   - 删除 `apps/web/src/features/books/bookProofHtml.ts` 及纯测试 HTML `@page` 字符串的过时单测；`bookCoverFields.test.ts` 等测试迁移至 `FrontMatterScene` / `CompiledPageRenderer` / `bookPdfGenerator` 模块守护同源契约。谱文模块独立使用的 `apps/web/src/features/articles/domain/articleProofHtml.ts` 与 `apps/web/src/lib/banxinTypography.ts` 保持不变。

## 权衡与后果

- **收益**：彻底消灭不进生产环境的第三分叉 `bookProofHtml.ts`，React 在线翻书阅读器与 Canvas PDF 导出共享完全一致的页面决策逻辑与前后页场景模型；PDF 生成器拆分为 300–900 行的单责无环子模块，大幅降低演进风险。
- **代价与边界**：桌面端页面场景 IR 留在 `apps/web/src/features/books/domain/`，不强行塞进 `@yunpu/genealogy-core`；小程序仍通过 `bookPublication.ts` 维持轻量移动端只读渲染（`ADR-0082`）。若未来重新需要服务端/离线 HTML 校样通道，应直接基于 `PageRenderScene` 新增单一 HTML 适配器，不得恢复旧平行逻辑。
