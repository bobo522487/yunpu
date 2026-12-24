# ADR-0183: 新建家族重构为左右分栏三步向导（封面 · 版式 · 名称）

- **状态**: Accepted
- **日期**: 2026-12-24
- **关联**: ADR-0105（双端去 AI 味文案约束）、ADR-0155（新建家族原子写入初始版式）、ADR-0172（局部替代：仅演进新建家族弹窗，编辑基本信息保持不变）、ADR-0181（古籍线装/硬壳精装与欧式/苏式/现代式正交解耦）

## 背景与问题

`ADR-0172` 曾将新建家族与编辑家族基本信息合并进轻量弹窗 `AssetEditorModal`，把封面与版式配置全部后置到「管理 → 版式设置」。实际使用中，用户首次建谱时希望在创建阶段就能直观看到族谱封面与内页版式的成书质感，而不是面对一张纯表单弹窗。

参考 NocoDB 三步创建应用（`nc-wizard-frame`）的左右分栏结构，将 Web 端「新建家族」重构为三步实时预览向导，同时保持低门槛与零后端协议破坏。

## 决策

### 1. 独立大尺寸向导弹窗 `CreateFamilyWizardModal`，与编辑模式解耦
- 新增 `apps/web/src/features/dashboard/components/CreateFamilyWizardModal.tsx` 及纯域模型 `apps/web/src/features/dashboard/domain/createFamilyWizard.ts`。
- 桌面端采用 `ModalShell`（`size="3xl"`，`max-w-[1180px]`）左右双栏布局（左栏固定 `400px` 步骤与配置区，右栏 `flex-1` 实时预览舞台）；窄屏自动上下堆叠。
- 统一替换 `FamilySwitcherModal`、`FamilyHomePage` 与 `DashboardPage` 三处「新建家族」入口；`AssetEditorModal` 仅保留「编辑家族信息」与 `kind="app"`。

### 2. 左侧三步向导骨架与正交状态模型
- 顶部横向三步条：`1 封面` → `2 版式` → `3 名称`（已完成显示勾选，支持点击自由跳步）；遵守 `ADR-0105` 省略解释性副标题。
- 第 2、3 步标题下方展示紧凑 **Recap Chip** 汇总胶囊，回显前序已选装订工艺、封面色与版式。
- **步骤 1（封面）**：模板（古籍线装[默认，开本锁定 `185×290mm`] / 硬壳精装[默认 `210×285mm`]）、颜色（圆形色板，复用 `COVER_TEMPLATE_PALETTES`；未手动选色前随模板联动墨绿/绛红）、暗纹（`COVER_PATTERN_OPTIONS` 5 项）、签条（`COVER_TITLE_SLIP_OPTIONS` 白色/鎏金）。
- **步骤 2（版式）**：欧式（`euler`）/ 苏式（`su`）/ 现代（`modern_double`）三项单选，与步骤 1 完全正交，切换版式不覆写已选装订工艺、开本与封面样式。
- **步骤 3（名称）**：收口为 6 项字段——**家族名称**、**家族姓氏**（两项必填）、**始迁祖**、**郡望**、**堂号**、**家族简介**（其余 4 项选填；所在地区留待创建后在「管理 → 家族信息」补填），全部有 label 不写 placeholder。
- 提交时通过 `CreateProjectSchema.initialLayoutConfig`（`ADR-0155`）与家族主记录在同一事务内原子写入，无需新增后端接口或字段。

### 3. 右侧同源实时预览舞台
- 100% 复用 `FrontMatterPage`（封面）与 `CompiledPageRenderer` + `buildLiveLayoutPreviewPages`（内页样页）。
- 随步骤自动切换主视图（步骤 1 显封面、步骤 2 显内页、步骤 3 切回封面并实时回显家族名/郡望/堂号），顶部提供轻量 `封面 | 内页` 切换胶囊方便随时对照。
- 未输入家族名称前使用示范字样渲染预览，键入后即时替换为真实值。

## 影响与验证
- 新增单元测试 `createFamilyWizard.test.ts`，覆盖默认状态、模板-颜色联动与手动覆写保持、封面与版式正交性、`CreateProjectSchema` 契约校验、Recap 摘要及 `ADR-0105` 无 placeholder 守护。
- 小程序端维持原生轻量化新建流程，不受影响。

## 2026-12-24 视觉细化补充

- 顶部步骤条采用 NocoDB 同款三段等宽 `3px` 进度线段（已完成与当前段高亮主色、未到段浅灰），步骤名称（封面 / 版式 / 名称）靠左置于对应线段下方并随步骤状态变色。
- 步骤 1「颜色」采用 `28px` 紧凑同色双环圆形色点；「暗纹」与「签条」统一采用 NocoDB `Sidebar style` 横向圆角按钮（左侧小缩略方格 + 右侧标签，`border-primary text-primary` 选中态）。
