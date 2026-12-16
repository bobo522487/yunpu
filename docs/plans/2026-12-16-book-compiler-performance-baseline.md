# 谱书编译器性能基线与共享编译口径评估（W15）

- **日期**：2026-12-16
- **关联**：ADR-0099 §8、`docs/plans/2026-12-16-web-book-workflow-hardening-tasks.md` W15
- **基准用例**：`apps/web/src/features/books/bookCompiler.perf.test.ts`（默认跳过，`YUNPU_BOOK_PERF=1` 启用）

## 1. 复现方式

```bash
# 仓库根目录执行；使用 happy-dom 因为 Tiptap generateHTML 需要 DOM，但计时段落在 JS 计算与 React SSR
YUNPU_BOOK_PERF=1 pnpm --filter @yunpu/web exec vitest run --config vitest.unit.config.ts src/features/books/bookCompiler.perf.test.ts
```

用例会校验夹具结果（页面数 > 50、谱系人数等于夹具人数、含 `lineage_table` 页），输出单行 `BOOK_COMPILER_BASELINE {json}`。每个指标先预热 2 次再采样 7 次，取中位数/p95。

## 2. 夹具定义（代表性大谱系）

- 谱系：1 张谱系图，1000 人二叉树世系（12 世），含父系 `biological_parent` 关系与世次投影；无配偶关系（保守规模）。
- 谱书：30 篇谱文（每篇 6 段约 1400 字，走真实 Tiptap JSON → `contentJsonToOutputHtml` 编译），3 个正文编章；2 个谱系引用：
  - 全谱（`descendantScope=all`，检索表 + 吊线图 + 谱系表全开）；
  - 长房支谱（`descendantScope=generations`，最多 5 世）。
- 生成结果：296 页、1000 位入谱族人。

## 3. 基线数据

### 主环境：开发服务器（Linux，Node v26.13.1）

| 指标 | 中位数 | p95 | min–max |
|---|---:|---:|---:|
| `compileBookEdition`（1000 人 / 30 篇 / 296 页） | **178.71 ms** | 211.59 ms | 171.78–211.59 ms |
| 印刷版 HTML 生成 `generateProofHtmlDocument('print')` | 4.44 ms | 6.58 ms | 2.51–6.58 ms |
| 单页预览渲染（谱文页，SSR `CompiledPageRenderer`） | 0.66 ms | 0.73 ms | 0.57–0.73 ms |
| 单页预览渲染（谱系表页） | 0.85 ms | 0.91 ms | 0.72–0.91 ms |
| 步骤切换（`liveEdition` 已缓存，渲染版式步骤视图 `BookLayoutStep`） | 32.25 ms | 35.30 ms | 29.48–35.30 ms |

规模曲线（固定 30 篇谱文）：

| 谱系人数 | 生成页数 | `compileBookEdition` 中位数 |
|---:|---:|---:|
| 300 | 140 | 65.49 ms |
| 1000 | 296 | 175.64 ms |
| 2500 | 629 | 877.28 ms |

### 参考环境：本机 Windows 11，Node v22.23.4

| 指标 | 中位数 |
|---|---:|
| `compileBookEdition`（1000 人 / 296 页） | 100.47 ms |
| 印刷版 HTML 生成 | 2.29 ms |
| 谱文页预览渲染 | 0.54 ms |
| 谱系表页预览渲染 | 0.98 ms |
| 版式步骤切换渲染 | 17.05 ms |
| 规模曲线（300 / 1000 / 2500 人） | 35.05 / 94.46 / 495.41 ms |

环境差异说明：开发服务器是虚拟化 Linux 主机，单核绝对耗时高于本机 Windows；量级与超线性趋势一致，结论以相对量级和规模趋势为准。

## 4. 结论：是否需要缓存 / Worker

1. **步骤切换本身不触发全量编译**：`BookWorkspace` 的 `liveEdition` 由 `useMemo` 缓存，切换 `step`/`book` 只渲染目标步骤视图；1000 人时版式步骤 SSR 渲染 ~32 ms（浏览器中通常更低），可接受。
2. **编辑会触发全量同步编译**：目录/版式修改通过乐观更新替换 `activeBook`，导致 `compileBookEdition` 在当前主线程同步重算。1000 人/296 页约 **179 ms**、2500 人/629 页约 **877 ms**，远超 16.7 ms 帧预算，大谱系下编辑会明显掉帧。
3. **生成时存在一次重复编译**：`BookWorkspace.handleGenerateEdition` 使用 `liveEdition`，而 `useBookActions.generateEdition` 又调用一次 `compileBookEdition`；生成一份版本会额外多花一次全量编译（1000 人约 179 ms）。
4. **本次不实施缓存/Worker**（W15 要求先产出结论、不盲目改造）：
   - 现阶段 <300 人或 <140 页时 65 ms 内可接受，直接上 Worker/复杂缓存收益有限；
   - 建议作为后续独立改造（P1）：① 生成版本时复用 `liveEdition` 结果，消除重复编译；② 对大谱书（阈值建议 ≥300 人或 ≥150 页）将编译放入 Web Worker 或 `startTransition` + 防抖（200ms），保留 last-good 预览，并用请求版本号丢弃过期结果；③ 增量缓存按 `articleId + updatedAt/version + density` 缓存谱文分页 HTML，按 `chartId + 节点配置 + 图谱版本` 缓存谱系切片/读模型，版式密度变化时整体失效；须用“编辑目录后预览与同步编译结果一致”的快照测试守护。
5. **共享编译口径评估**：
   - **不建议现在把 `compileBookEdition` 整体下沉共享包**：它依赖 Web 侧 `articleContentCodec`（Tiptap + DOM）、`lineageReadModel`/`personBiographyGenerator`、`treeOps` 等模块，直接迁移会把前端/谱系领域依赖拖入共享包，风险高、收益不明确。
   - **建议后续下沉的是纯展示归一化口径**：Web `bookFormat`/`CompiledPageRenderer`/`bookProofHtml` 与小程序 `apps/miniprogram/lib/book-reader.js` 存在重复的 `toChineseNumeral`、分区标签、谱系页（检索表/吊线图/谱系表）行文与视图模型归一化（世次文案、父讳括注、页码引用、缩进）。可在后续 ADR 中抽成纯函数包（例如 `@yunpu/book-core` 或 `@yunpu/genealogy-core` 子模块），先补双端同用例测试，再由生成脚本产出小程序 CJS 版本；`compileBookEdition` 留在 Web，直至谱文/谱系领域模块完成解耦再评估。

## 6. ADR-0100 封面确认区复测（2026-12-16 追加）

ADR-0100 要求在版式步新增"封面确认区"（字段显示开关 + 大图预览），并约束"确认区预览必须复用 `liveEdition`，不得引入第二次全量编译"。复测结论：

- **静态保证**：新增断言测试 `bookCoverFields.test.ts` 校验组件层唯一的 `compileBookEdition` 调用点仍是 `BookWorkspace`；`BookLayoutStep` 只消费传入的 `edition`，源码中不出现 `compileBookEdition(...)`。封面大图直接渲染 `edition.pages[0]`，与分页浏览/印刷校样/导出 PDF 共用同一 `liveEdition` 快照。
- **渲染开销**：本机 Windows / Node v22.23.4 复测，`BookLayoutStep`（含封面确认区）SSR 渲染中位 **17.83 ms**，与 W15 参考基线 17.05 ms 量级一致，未因新增确认区产生可观测退化。
- **编译主基线**：`compileBookEdition`（1000 人 / 296 页）中位 96.66 ms、`generateProofHtmlDocument` 2.17 ms，与 W15 参考基线（100.47 / 2.29 ms）一致。
- **结论**：封面确认区不新增编译、不新增渲染口径；W15 关于缓存/Worker 的后续建议维持不变。

## 7. ADR-0101 封面独立首步复测（2026-12-16 追加）

ADR-0101 把封面确认区从 `BookLayoutStep` 抽出为独立第一步 `BookCoverStep`，流程回到四步。复测结论：

- **同源保证延续**：静态断言改指向 `BookCoverStep`——它与 `BookLayoutStep` 均只消费 `BookWorkspace` 传入的 `edition`，源码中不出现 `compileBookEdition(...)`；组件层唯一编译调用点仍是 `BookWorkspace`。封面大图渲染 `edition.pages[0]`，与印刷校样/导出 PDF/生成版本固化封面共用同一 `liveEdition` 快照。UI 归属迁移未改变编译与渲染口径。
- **编译主基线**：本机 Windows / Node v22.23.4，`compileBookEdition`（1000 人 / 296 页）中位 **104.97 ms**（p95 111.18）、`generateProofHtmlDocument` 2.12 ms，与 §6（96.66 / 2.17 ms）及 W15 参考基线量级一致，无退化。
- **结论**：四步改造是信息架构变更，不影响编译器性能；W15/§6 关于缓存/Worker 的后续建议维持不变。
