---
status: accepted
amends: ADR-0022-project-rail-redesign-and-family-icon
---

# ADR-0026: 图标导航条保留书签式滑动指示器

2026-11-29，三层侧边栏重构方案提出以 CSS `transform` + `ResizeObserver` 驱动的「滑动书签指示器」替代当前图标导航条的扁平高亮。核查现状后确认：ADR-0022 已移除左侧 2px 竖线，`apps/web/src/components/layout/project-mini-rail.tsx:88-91` 现有 `transition-colors duration-150` 的扁平高亮并非完全瞬切。因此本决策不是修复状态缺失，而是决定是否引入一种新的几何动效锚点。

## Decision

1. **只在图标导航条保留 2.5px 书签竖线。** 它与胶囊底色、`border-primary/20` 共同构成当前入口的视觉标记；视觉层 `aria-hidden="true"`，可访问状态仍由链接 `aria-current="page"` 表达。
2. **不恢复全站竖线。** 组织侧栏、业务侧栏与 1px 分隔线继续遵守 ADR-0024 / ADR-0025 的「一条边界一个绘制者」；不重新引入旧 `--rail-*` 令牌，只新增 `--surface-rail` 与 `--sidebar-indicator` 两个平台级表面令牌。
3. **降级与测试必须同时落地。** 首屏测量完成前不播放过渡；`prefers-reduced-motion` 下直接到位；四套主题（Default / Solar Dusk × 浅/深）下指示器与相邻表面对比度 ≥ 3:1 必须由测试锁定，文本仍 ≥ 4.5:1。

## Considered Options

- 完全恢复 ADR-0022 前的全站左侧竖线：否决。会让已收口的 1px 分隔线边界重新出现重复描边风险，且与业务侧栏扁平语义不一致。
- 维持现状、只保留胶囊 + 边框 + 色彩过渡：否决。长时编修更需要「书签」式的几何定位，而不只是颜色态变化；本 ADR 接受为它增加一次受控的 ADR 修订成本。
- 在组织侧栏和业务侧栏也加同款竖线：否决。视觉锚点只应出现在图标导航条，避免与 ADR-0024 / ADR-0025 的独占 1px 边冲突。

## Consequences

- ADR-0022 关于「彻底移除左侧 2px 竖线」的决定被限定修订：仅图标导航条新增 2.5px 例外，其余扁平语义、56px 顶线、家族图标等决定不变。
- 术语「滑动书签指示器」写入 `docs/glossary.md`；「案头修谱工作台」只作为设计隐喻，不进入术语表。
- 实现必须配套对比度与 reduced-motion 测试；若测试无法证明 ≥ 3:1，回退到 ADR-0022 的纯扁平高亮，不降低验收线。
