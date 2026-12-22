---
status: accepted
---

# ADR-0142: 账号级个人隐私设置与普通族员只读脱敏

- **日期**: 2026-12-21
- **关联**: ADR-0030、ADR-0085、ADR-0139、ADR-0140、`GLOSSARY.md`
- **2026-12-22 修订（ADR-0153）**: 小程序侧撤销「我的」页「隐私设置」入口与独立页 `pages/me/privacy`，隐私三档并入 `pages/me/profile` 最下方「隐私」段落（标签「公开 / 部分 / 本人」+「隐私政策」入口，后者调 `wx.openPrivacyContract()`），随底部「保存资料」统一提交（可见范围变更时调 `PATCH /api/v1/account/privacy`）；Web 端保持不变。

## Context

族人加入家族并绑定自身谱系节点（`project_person_binding`）后，其出生日期、现居地、职业、学历、联系方式及个人传记均会在谱系详情页及生日提醒中向同族成员展示。部分在世族人希望保留在谱系树中的世系位置并配合族长/编修整理谱书，但不希望普通族员（`viewer`）看到自己的敏感个人信息。此前系统仅有 `person.privacy_level` 字段，尚未提供面向个人账号的三档隐私控制与后端脱敏执行层。

## Decision

### 1. 存储归属：账号级全局设置（为后续分支级扩展留出兜底）

- 在账号层新增用户级隐私等级字段 `auth."user".profile_privacy`（`text NOT NULL DEFAULT 'public'`，枚举 `ACCOUNT_PRIVACY_LEVELS = ['public', 'partial', 'private']`），经 `GET /api/v1/account` 返回，并通过 `PATCH /api/v1/account/privacy` 更新。
- 该设置属于**账号级全局默认值**，未加入任何家族时亦可提前配置；对该账号在所有已加入家族中通过 `project_person_binding` 绑定的「本人」节点统一生效。未来升级为「针对具体分支/家族」的细粒度策略时，此字段自然作为全局默认兜底。
- 未绑定任何注册账号的谱系人物不受本设置影响，按既有默认可见规则展示。

### 2. 角色豁免与后端统一脱敏

- **豁免角色**：家族 `owner`（族长/拥有者）、`editor`（编修/管理员）以及该节点**本人**始终完整可见，完全不影响后台管理、族人编修、GEDCOM 导入导出与谱书/PDF 整理。
- **执行层**：脱敏逻辑在后端 API 层统一执行（而非仅前端隐藏），对其他 `viewer`（普通族员）在微信小程序与 Web 端查看谱系节点详情时均生效，防止通过接口抓包获取已隐藏字段。

### 3. 三档可见范围与字段切分

1. **`public`（公开 · 本族可见完整资料，默认）**：同族成员可见该人的完整谱系资料。
2. **`partial`（部分可见）**：
   - **保留展示**：姓名、性别、代数、字辈、字/号/功名/别名（`names`）、排行、头像（`avatarKey`）及亲属关系连线（保证谱系不断链）。
   - **后端脱敏隐藏**：出生日期/忌日等生命事件（`events`）、出生地/现居地地址、职业、学历、手机/微信/邮箱等联系方式、个人传记（`biography`）及扩展隐私属性（`attributes`）；接口返回标记 `privacyRestricted: 'partial'`。
3. **`private`（仅本人和管理员可见）**：
   - 谱系树画布仅保留节点姓名、性别、代数与亲属连线（避免族谱断代），后端清空 `names`、`avatarKey`、`biography`、`events`、`attributes` 等全部详细字段，并返回标记 `privacyRestricted: 'private'`。
   - 普通族员在 Web 端人物详情抽屉或小程序 `person-detail-sheet` 打开该人资料时，整页展示锁定提示：「**该用户已设置隐私，隐藏了个人信息**」，不渲染详细资料与联系方式。

### 4. 联动场景边界

- **我的日历 & 最新动态（ADR-0139）**：当某已绑定账号设为 `partial` 或 `private`（均隐藏出生日期）时，对其以外的 `viewer` 同步过滤该人的生日提醒与日历条目，避免通过日历倒推出生日期；本人及 `owner`/`editor` 不受影响。
- **已发布谱书 / PDF**：保持不受个人隐私开关动态重算影响，仍由谱书排版与发布权限独立控制。

### 5. 双端入口与界面规范（严格遵循 ADR-0085 语义令牌）

- **色彩与主题规范**：参考截图仅取信息结构与三档交互语义，**禁止引入硬编码 hex 色值**；Web 与小程序全部视觉元素必须使用云谱语义设计令牌（ADR-0085），确保 `theme-default` 与 `theme-solar-dusk` 两套预设在浅色/深色模式下均具备 ≥ 4.5:1 对比度。
- **Web 端**：在「个人设置」（`/account/*`）左侧导航新增 **`隐私设置`**（`/account/privacy`，位于「个人资料」下方），遵循同级设置页（`AccountProfilePage` / `AccountPreferencesPage`）布局规范：顶部采用轻量页头（`border-t border-border pt-6` + `yp-h3` 标题 + 一行说明），下方为三张 `bg-card` 语义单选卡片（选中态使用 `border-primary` / `bg-primary` / `text-primary-foreground` / `bg-primary/10`）、底部 `bg-muted/40` 升级提示条与标准主按钮（`Button`）。
- **微信小程序**：在「我的」（`pages/me/index`）功能列表新增 **`隐私设置`** 入口（位于「个人资料」下方），跳转二级页 `pages/me/privacy`；保留紧凑的 `var(--primary)` 主题色顶部说明卡（前景用 `var(--primary-fg)`），三档选项卡片与主按钮统一复用 `var(--card)`、`var(--border)`、`var(--primary)`、`var(--accent)`、`var(--muted)`、`.btn-primary`，`yp-icon` 传入 `var(--primary)` / `var(--muted-fg)` / `var(--primary-fg)`。
- **详情态隐私提示**：Web `PersonDetailPanel` 与小程序 `person-detail-sheet` 的 `private` 锁定图标统一使用 `bg-primary/10 text-primary` / `var(--accent)` + `var(--primary)`；`partial` 提示条统一使用语义告警色（`var(--warning-bg)` + `var(--warning-fg)` / 对应语义类）。
- 顶部说明副标题统一为跨端准确表述：「隐私设置仅影响普通族员查看你的资料，不影响管理员编修与谱书整理。」

## Consequences

- 需新增数据库迁移（`0082_auth_user_profile_privacy.sql`）为 `auth."user"` 增加 `profile_privacy` 列及 CHECK 约束，并确认应用数据库角色具备查询与更新权限。
- 需扩展 `@yunpu/shared`（`ACCOUNT_PRIVACY_LEVELS`、`AccountRecordSchema`、`UpdateAccountPrivacySchema`、`PersonViewSchema.privacyRestricted`），重新生成 `contracts/openapi.json`、Web 客户端类型与小程序路由清单。
- 需在后端人物视图组装、谱系图谱读取与日历/最新动态聚合层引入统一隐私脱敏纯函数，并补齐单元测试覆盖三档权限与角色豁免矩阵。
