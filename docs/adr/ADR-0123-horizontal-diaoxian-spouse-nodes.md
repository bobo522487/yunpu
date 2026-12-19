# ADR-0123：横排吊线图配偶入图与按配偶分房出线重构

- **日期**：2026-12-19
- **状态**：已采纳（Accepted；部分替代 ADR-0118 的横排吊线图配偶呈现规则）

## 背景

ADR-0118 曾通过 `layoutConfig.showTreeSpouse` 在吊线图直系节点下方叠加灰色小字 `配XXX`（不改变树形连线拓扑）。该方案在横排吊线图（现代双栏版式与横向谱系风格）存在两项结构性缺陷：

1. **视觉与交互割裂**：画布端的横向谱系视图（`canvasHorizontalLayout.ts`）已将配偶作为同世次独立行画入树中，并通过左侧婚姻总线连接、按 `groupChildrenBySpouse` 分房连出子女；而谱书横排吊线图仍停留在「节点下方附注小字 `配XX`」，导致用户心智不一致。
2. **多配偶分房信息丢失**：小字附注无法表达再婚/多配偶家庭中各房配偶分别所出的子女归属，且在多字名场景下易被截断。

## 决策

1. **数据契约扩展（向后兼容）**：
   - `CompiledPage['treePersons']`（`DiaoxianPerson`）新增可选字段 `isSpouse?: boolean` 与 `spouseOfId?: string`，历史已发布谱书快照无须迁移。
   - 仅当 **横排吊线图** 且开启 `showTreeSpouse` 时，编译器（`bookLineagePages.ts`）复用 `@yunpu/genealogy-core` 的 `groupChildrenBySpouse`，为每位主脉族人的挂靠配偶生成独立节点（继承伴侣世次、保留完整外姓 `formatBookSpouseName`、`isSpouse: true`、`spouseOfId: partner.id`）；归属于某配偶的子女将其树父锚点（`fatherId`）指向该配偶节点，生母/另一半未记录的子女仍指向主脉本人。
2. **横排吊线图布局与分页（`diaoxianLayout.ts`）**：
   - **行分配**：有配偶的主脉族人独占当前行，其挂靠配偶紧随其后在同世次列逐行向下排布，各配偶所生子女从对应配偶行对齐向右展开；未归属配偶的子女排在配偶子树之后并从主脉本人向右出线。无配偶族人维持原 DFS 首子同行算法不变。
   - **纵向分页不拆夫妻首对**：若主脉族人恰好落在分页末行而其第一位配偶在下一页首行，将断页点前移一行使夫妻首对同页；同一人多配偶跨页时，下一页配偶标记 `parentOnPrevPage: true`，由顶部婚姻续接线承接。
   - **横向续页锚点精简**：跨世次窗口续页（如第 9 世作第 2 页首列）时，仅将「在续页有后代」的配偶连同其主脉伴侣一并带入续页首列，无续页后代的配偶不重复占位。
3. **视觉区分与双端同源（预览 + PDF）**：
   - 网页预览（`CompiledPageRenderer.tsx`）与 PDF 导出（`pdfLineageRenderer.ts`）共享 `computeHorizontalDiaoxianConnectors`，同步渲染两类连线：
     - 血缘连线（`parent_child` / `top_continuation`）：维持红色实线（`#c81e1e`）。
     - 婚姻总线（`spouse_bus` / `top_spouse_continuation`）：同世次列左侧竖向细虚线（`#a87676`），连接主脉本人圆点与各配偶圆点。
   - 配偶节点保留性别圆点（`●` 男 / `○` 女）与完整姓名（含外姓，不加「配」前缀），采用常规字重与柔和墨色（`#3f3833`），与主脉粗体谱名区分；横排模式不再渲染底部灰色 `配XX` 附注。
4. **竖排古籍吊线图保持不变**：
   - `direction === 'vertical'` 的传统自上而下竖排方框体例维持 ADR-0118 框内左侧小字附注（`配XX`）不变。

## 影响

- **向后兼容**：`showTreeSpouse` 关闭时及竖排古籍吊线图的布局与渲染完全不变；历史快照缺省 `isSpouse`/`spouseOfId` 时自动按旧直系树渲染。
- **预览 / PDF 一致**：横排吊线图行分配、婚姻总线与跨页续接在网页预览与 PDF 导出中共享同一布局与连线纯函数。
