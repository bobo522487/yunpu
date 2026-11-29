---
status: accepted
---

# ADR-0029: 全站折叠动画改用 Grid 并移除 slideDown/slideUp

2026-11-29，RFC 提出以 `.yp-accordion-grid`（`grid-template-rows: 0fr → 1fr`）替代 `apps/web/src/styles/index.css:62-88` 的 `.CollapsibleContent`（300ms height 关键帧，依赖 `--radix-collapsible-content-height`）。决定全站统一替换，不留双轨。

## Decision

1. 所有 Radix `Collapsible` 内容统一使用 `.yp-accordion-grid`；删除旧 `.CollapsibleContent` 类与 `slideDown` / `slideUp` 关键帧，包括 `apps/web/src/components/layout/nav-group.tsx:94` 的调用点。
2. 动效时长与缓动只使用 RFC 定义的 `--motion-fast` / `--motion-exit` / `--motion-enter` 与 `--ease-motion-out/in/spring`；交错最多 6 项 × 24ms。`apps/web/src/styles/domain.css:57-66` 的 `prefers-reduced-motion` 0.01ms 规则继续生效。
3. 测试锁定 `aria-expanded`、键盘焦点不丢失、reduced-motion 下 0.01ms，并在四套主题下校验文本对比度 ≥ 4.5:1、指示器相邻表面 ≥ 3:1。

## Considered Options

- 只替换业务侧栏：否决。用户选择全站统一，避免两套折叠动画并存。
- 替换但保留旧关键帧做回退：否决。双轨增加维护面，且旧类已无调用点。
- 渐进迁移：否决。本轮目标是收口，不是长期共存。

## Consequences

- `index.css:62-88` 的旧动画代码删除；依赖 `--radix-collapsible-content-height` 的断言需重写。
- 全局替换会触及组织侧栏的折叠内容，但不会改变 ADR-0024 / ADR-0025 的 1px 分隔线归属。
- 若 reduced-motion 测试失败，优先修 token 降级，不回退到 height 关键帧。
