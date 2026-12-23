# ADR-0174: 家族首页总览与零门槛修谱引导（Phase 2）

- **状态**: 已采纳
- **日期**: 2026-12-23
- **关联**: ADR-0078（单一业务工作台外框）、ADR-0143（家族统计与两字导航）、ADR-0156（纯净封面家族卡）、ADR-0172（家族/谱书 2×2 对称交互）、ADR-0173（谱书编撰极简体验）

## 背景与问题

完成谱书编撰工作台的极简化重构（ADR-0173）后，用户进入产品的第一站（「家族大厅 `/projects`」与「单家族入口 `/projects/$projectId/`」）仍存在明显认知断层：

1. `/projects/$projectId/` 直接重定向到复杂的谱系画布，新手创建完家族或点击家族封面后，立即面对空白画布与专业工具栏，不知道应该先录始祖、发微信采丁码还是写序言。
2. `/projects` 列表页空态缺乏 3 步流程说明；有家族时封面卡片看不到已录族人数、谱书数与当前进度，无法一键续接上次修谱。
3. 后端 `GET /api/v1/projects/:projectId/stats` 与可见家族列表已提供 `totalPersons / personCount / lineageCount / articleCount / bookCount / pendingJoinRequestCount`，但尚未转化为面向普通用户的「下一步」行动指引。

## 决策

### 1. 双层联动：家族大厅 + 单家族首页（`/projects/$projectId/`）
- **单家族首页（`FamilyHomePage`）**：将原本仅做重定向的 `/projects/$projectId/` 升级为真正的单家族修谱总览页，包含：
  - 顶部家族名片（堂号/郡望/姓氏）与右上角 2×2 对称按钮（轻量「家族信息」弹窗 + 「家族设置」独立页，以及「切换家族」返回大厅）。
  - 3 步修谱进度条（`录族人` → `写谱文` → `编成书`）与动态唯一主按钮（由纯领域函数 `deriveFamilyProgress` 计算）：
    - `personCount === 0`：主推「录入第一位始祖」，次推「发微信采丁码让族人自助填」；
    - `personCount > 0 && bookCount === 0`：主推「一键生成第一本谱书」（直达谱书工作台并衔接 ADR-0173 自动成书），次推「写篇序言 / 家训」；
    - `bookCount > 0`：主推「预览并发布给族人」，次推「继续录族人 / 发采丁码」；
    - 只读族人（`!canWrite`）：主推「翻阅家族谱书」，次推「查看家族谱系」。
  - 4 张高可读性模块入口卡（谱系 / 谱文 / 谱书 / 采丁），直白展示当前数量与一句话说明；有待审核采丁记录或入族申请时高亮提醒。
- **家族大厅（`DashboardPage`）**：
  - 0 家族空态展示「3 步修成一本家族谱书」可视化流程指引与「新建家族 / 邀请码加入」入口。
  - 有家族时顶部增加「继续修谱」当前家族聚焦卡，下方保留纯净封面书架卡片（ADR-0156）并在卡片底部增加低干扰的人数/谱书数摘要条。

### 2. 默认落点与导航收口
- 登录后默认跳转（`/_authenticated/`）、新建家族、接受邀请、以及点击家族封面卡片，统一落到单家族首页 `/projects/$projectId`。
- 左侧 `ProjectMiniRail` 在「家族」之后新增「**首页**」（`/projects/:projectId`），全员保持两汉字规范（`家族 / 首页 / 谱系 / 谱文 / 谱书 / 采丁`）。老用户直接点击左侧「谱系 / 谱文 / 谱书 / 采丁」仍直达对应工作台。

## 影响与验收
- 新增纯领域模块 `apps/web/src/features/dashboard/domain/familyProgress.ts` 及单元测试。
- 新增 `FamilyHomePage.tsx` 并挂载到 `/projects/$projectId/`。
- 更新 `DashboardPage.tsx`、`FamilyCard.tsx`、`_authenticated/index.tsx`、`project-mini-rail-items.ts`、`project-mini-rail.tsx` 及对应单测。
- 零后端 API 破坏性变更，100% 复用现有统计与家族信息接口。
