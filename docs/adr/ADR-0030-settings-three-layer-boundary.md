---
status: accepted
---

# ADR-0030: 设置拆分为个人、组织、家族三层边界

2026-11-30，PR 1 评审确认：设置体系由「账号设置挤在组织设置页内」的两层结构，拆分为三个层级——账号本人的**个人设置** `/account/*`、组织空间的**组织设置** `/settings`、家族项目的**家族设置** `/projects/$projectId/settings`。三层在数据依赖、权限门控与可见性上各自独立，其中个人设置只依赖当前登录账号，不依赖当前组织。

## Decision

1. 新增 `/account/*` 路由组与其下 `profile` / `security` / `preferences` 三个页面；入口来自用户下拉菜单「个人设置」，组织侧栏与页面标题上的「组织设置」仍指向 `/settings`。
2. `/account/*` 不受 onboarding 守卫拦截：`apps/web/src/routes/_authenticated/route.tsx:17-23` 的 onboarding 重定向由精确等于 `/onboarding` 改为前缀豁免 `/account/*`，使用户在无当前组织时仍可访问账号设置（FR-001 验收条件）。
3. 三层设置各自独立加载数据：个人设置只用 `useAccountQuery()`，组织设置不得读取账号查询，家族设置不复用组织设置的权限判断。任一层加载失败只在本层显示 `PageSkeleton` / `PageError`，不阻塞其它层。
4. 统一术语：三层分别称「个人设置」「组织设置」「家族设置」，写入 `docs/glossary.md`；实现中使用的 `activeWorkspaceId` 为存量别名，本期不改名，新代码统一用 `activeOrganizationId` / `useCurrentOrganizationId()`。
5. 无组织时，`/settings` 入口在用户下拉菜单与标题栏处禁用并给出提示，面包屑把 `/account/*` 映射为「个人设置」，避免把用户导向会被弹回 `/onboarding` 的组织设置页。

## Considered Options

- 保留账号设置于组织设置页，仅拆分视觉分节：否决。账号设置依赖当前组织，无组织的用户无法修改本人资料与安全设置，与 FR-001 的独立可用性冲突。
- 把 `/account/*` 放到未认证路由组：否决。账号资料与安全改动仍需登录态，绕开 `_authenticated` 会丢失会话守卫。
- 在 OrgShell 内加组织就绪门禁再放行 `/account/*`：否决。这会让个人设置重新依赖组织查询，与三层独立的决策相悖。

## Consequences

- 需要删除 `apps/web/src/components/config-drawer.tsx` 及其测试，外观与布局偏好迁入 `/account/preferences`；`ConfigDrawer` 的零引用口径包含测试文件与 ADR 引用（ADR-0028 中的历史引用需更新）。
- 存量 `activeWorkspaceId` 别名短期内继续存在；本决策只阻止新增，不安排本期重命名（避免跨模块改动面）。
- 个人设置入口、组织设置入口与家族设置入口需在用户下拉菜单、组织侧栏、面包屑三处同时校对，避免术语混用。
