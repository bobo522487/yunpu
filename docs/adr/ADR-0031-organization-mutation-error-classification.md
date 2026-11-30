---
status: accepted
---

# ADR-0031: 按 409 错误码分类组织写入失败，仅版本冲突提供刷新入口

2026-11-30，PR 1 评审发现 `apps/web/src/features/dashboard/organizationProjectModule.ts:117-122` 把所有 409 都当作版本冲突处理。实际上服务层至少存在三类语义不同的 409：项目更新的版本冲突（`versionConflict()`，错误码 `VERSION_CONFLICT`）、所有者退出组织的约束冲突（`conflict('请先转移所有权再退出组织')`）、归档组织写入冲突（DB 触发器 GX012 → `CONFLICT`）。把它们统一呈现为「刷新最新数据」会给出错误的用户指引。

## Decision

1. 新增 web 侧纯函数 `classifyOrganizationMutationError(code, fallbackMessage)`，返回 `{ kind: 'version_conflict' | 'conflict', message }`。
2. 只有 `kind === 'version_conflict'` 时显示内联错误与「刷新最新数据」按钮（点击后 `refetch` 并清空草稿）；`kind === 'conflict'` 时显示具体指引文案（如退出组织的「请先转移所有权」、归档组织的「组织已归档，无法写入」），不提供刷新按钮。
3. 项目编辑保存传入版本冲突默认消息「项目已被他人修改，请刷新后重试」；退出组织与归档组织写入分别传入各自的约束消息。
4. 任何错误都同时设置 `role="alert"`，错误文案使用 `text-[12px] text-destructive`。

## Considered Options

- 保持现状，所有 409 一律提示刷新：否决。所有者退出与归档写入不是版本问题，刷新无法解决，误导用户。
- 按 HTTP 状态码 409 细分到每个调用点硬编码分支：否决。分支散落在多个页面组件，容易遗漏；用一处纯函数集中分类并提供单测接缝。
- 让后端为不同场景返回不同状态码：否决。超出 PR 1 范围，且后端契约本期不变。

## Consequences

- `apps/web/src/features/dashboard/organizationProjectModule.ts:117-122` 的通用 409 处理需改为调用该分类函数；调用方不得再自行把任意 409 解释为版本冲突。
- 纯函数便于单测覆盖：传入 `VERSION_CONFLICT` 返回 `version_conflict`，传入其它 409 错误码返回 `conflict`。
- 错误文案属于 UI 展示层，不改变后端返回的错误码与消息约定。
