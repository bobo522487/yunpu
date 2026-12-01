---
status: accepted
---

# ADR-0032: 抽取共享的组织切换辅助函数，路由跳转留给调用方

2026-11-30，PR 1 评审确认归档组织与退出组织两条流程都需要「刷新组织列表 → 选中下一个组织 → 无组织时清理会话」。当前 `apps/web/src/features/dashboard/organizationProjectModule.ts:280-304` 的 `archiveOrganization` 内联了这段逻辑（含 `:240-251` 的 `switchOrganization`），而退出组织流程尚不存在；若不抽取，两条流程会产生重复实现且行为漂移。

## Decision

1. 抽取共享 helper，只负责：刷新组织列表查询缓存、按 `defaultOrganizationId` 优先选中下一个组织、无组织时清理会话与默认组织状态；无组织时返回 `null`，有组织时返回选中的组织。
2. helper **不执行路由跳转**。跳转目标由调用方决定：退出组织且仍有组织 → `/projects` replace；无组织 → `/onboarding` replace。这样 feature 层不依赖 router。
3. `archiveOrganization` 与退出组织流程都调用该 helper；归档成功后由页面根据返回的选中结果决定留在设置页还是跳转。
4. helper 的输出作为纯数据返回，便于单测直接断言「有下一组织 / 无组织」两条分支。

## Considered Options

- 在退出组织流程中复制归档的切换逻辑：否决。两份实现容易在会话清理顺序上不一致，且重复代码增加维护成本。
- 让 helper 直接调用 router 跳转到 `/projects` 或 `/onboarding`：否决。会让 feature 模块依赖路由层，归档流程的目标与退出流程不同，被迫在 helper 内加场景分支。
- 把切换逻辑放进后端响应：否决。组织列表缓存与前端会话状态属于客户端关注点，超出 PR 1 的后端契约不变原则。

## Consequences

- `apps/web/src/features/dashboard/organizationProjectModule.ts:240-251,280-304` 需重构为调用 helper，页面层补上跳转分支。
- 单测覆盖两条分支：切换后存在下一组织、切换后无组织；断言会话状态与默认组织被正确清理。
- 归档与退出共用同一套「下一个组织」选择规则，避免用户看到两个不同的落点。
