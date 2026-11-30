---
status: accepted
---

# ADR-0028: 业务侧栏宽度写入 Zustand 偏好存储并纳入 version 7 迁移

2026-11-29，确认「刷新后记住业务侧栏宽度」为产品规则。ADR-0024 与 ADR-0025 中「宽度不记住只是因为从未写入偏好，不是产品规则」仅描述当时现状。组织侧栏宽度走 cookie `sidebar_width`（`apps/web/src/context/layout-provider.tsx:9-12,84-88`），但本决策选择把业务侧栏宽度放入 `usePreferencesStore`（localStorage `yunpu:preferences`）。

## Decision

1. 在 `apps/web/src/store/usePreferencesStore.ts:31-49` 新增 `businessSidebarWidth`，默认 252、范围 220–380、整数像素；`apps/web/src/hooks/useResizable.ts:24-31` 通过 `onWidthChange` 写回。
2. `persist` 版本从 6 升到 7；迁移对旧 state 补默认值 252。`resetLayout` 与 `/account/preferences` 页面（个人设置 → 外观与布局）的「重置外观与布局」按钮把宽度恢复为 252。组织侧栏 cookie 不变，两侧宽度互不影响（ADR-0025 Decision 5）。原先承载重置入口的 `config-drawer` 已在 PR 1 中删除。
3. 单测覆盖 clamp、migrate 与 reset；Playwright 断言刷新后宽度保留。

## Considered Options

- 沿用组织侧栏的 cookie 机制：否决。用户选择把宽度与折叠状态放在同一偏好 store；代价是必须处理 version/migrate。
- 仅内存保存：否决。刷新后仍回到 252，不满足产品规则。
- 保持不持久化：否决。与已确认的产品规则冲突。

## Consequences

- 旧用户升级后首次读取到 252；`/account/preferences` 的重置链路必须同步，否则「重置外观与布局」会留下旧宽度。
- 写入的是轻量 UI 偏好，符合 `apps/web/src/store/storageAdapter.ts:40-43` 的约束，不存领域实体。
- ADR-0024 / ADR-0025 的「不记住只是现状」说明由此决策收口。
