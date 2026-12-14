---
status: accepted
---

# ADR-0088: 进入谱系视图时的视口重置与初始化「定位到我」

2026-12-14，在 `ADR-0072` §2 与 `ADR-0077` 基础上，统一 Web 与微信小程序进入谱系视图时的画布初始化行为：重置缩放与折叠态、清除残留选中抽屉；当当前谱系存在已绑定本人（「定位到我」）时初始化居中高亮本人，否则复位至始祖。

## Context

1. **旧缩放比与旧选中抽屉残留**：Web 端 `focusPersonInViewport` 沿用当前 `reactFlow.getViewport().zoom`，当用户从其他谱系或缩放状态下切入新谱系时，无法回到干净的 `100%` 视图；同时 `useWorkspaceStore` 中残留的上次 `selectedPersonId` 会在切回谱系视图时自动弹出旧人物详情抽屉，遮挡画布首屏视野。
2. **初始化「定位到我」覆盖不全且存在竞态**：Web 端 `GenealogyCanvas` 仅在 `viewScope === 'wufu' && selfBoundPersonId` 时尝试居中本人，未覆盖 `full` 范围；且若 `selfBoundPersonId` 在谱系节点渲染之后异步返回，`initializedViewportKeyRef` 已锁死导致错过初始化居中。
3. **跨端初始化口径需锁定**：微信小程序在 `onShow` 与切换谱系时已通过 `loadSubtreeForLineage` + `_handleLayoutApplied` 重置 `scaleValue: 1` 并居中本人（不自动打开详情抽屉），Web 端需与之完全对齐。

## Decision

1. **进入 / 重置视图的触发边界**
   - 以下场景触发完整的视图重置（缩放重置为 `100%`、清空当前画布临时折叠节点 `collapsedNodeIds`、重新定位视口）：
     1. 首次进入谱系路由，或从家族 / 谱文 / 谱书 / 设置等其他模块切回谱系视图；
     2. 在左侧栏切换到另一张谱系图（`chartId` 变化）；
     3. 切换视图范围（`五服` ↔ `全谱`）或视图方向（`竖版` ↔ `横版`）。
   - **保留 `ADR-0072` 约束**：在当前谱系图内新增、编辑或删除人物时，绝不触发视口重置（新增人物仍沿用当前缩放平移聚焦新节点）。
2. **初始化定位策略与抽屉状态**
   - **进入/切谱系清残留选中**：进入谱系视图及切换 `chartId` 时清空上次残留的 `selectedPersonId`，保证首屏画布完整可见、不自动弹出旧人物详情抽屉。
   - **存在「定位到我」（`selfBoundPersonId` 位于当前谱系）**：无论当前处于 `五服` 还是 `全谱` 范围，初始化均以 **`100%` 缩放**将「我」居中至画布视口中央并在画布上高亮「我」（通过 `canvasHighlightPersonId`，**不自动打开**右侧人物详情抽屉）。若 `selfBoundPersonId` 晚于节点首帧异步到达，在尚未产生用户手动视口交互/选中前补执行一次初始化居中高亮。
   - **无「定位到我」（未绑定或本人不在当前谱系）**：以 **`100%` 缩放**复位至始祖（`resetViewportToFirstAncestor`）。
3. **工具栏按钮职责分离**
   - 手动点击工具栏「重置视图（复位）」保持「以 `100%` 缩放复位到始祖」；
   - 手动点击工具栏「定位到我」保持「选中并打开本人详情 + 居中聚焦本人」，二者职责清晰不重叠。
4. **跨端同步（微信小程序）**
   - 小程序 `onShow` 与切换谱系已自动复位 `scaleValue: 1` 并以「本人优先、否则始祖」居中画布且不自动弹出详情抽屉，通过单元测试锁定该行为，确保两端一致。

## Consequences

- **正向收益**：每次进入或切换谱系视图都能获得确定、干净的 `100%` 初始视口；已绑定本人用户进入即可直达自己在谱系中的位置且不被详情抽屉遮挡。
- **实现与测试影响**：
  - `GenealogyCanvas.tsx` 为 `focusPersonInViewport` 增加可选 `targetZoom` 参数（初始化传 `1`，新增/搜索聚焦沿用当前缩放）；初始化 effect 覆盖 `wufu` 与 `full` 两种范围，并在 `selfBoundPersonId` 异步就绪时安全补定位；切换 `chartKey` 时重置临时 `collapsedNodeIds`。
  - `LineagePage.tsx` 在挂载进入谱系视图及切换 `chartId` 时清空残留 `selectedPersonId`，并在初始化定位本人时同步设置画布高亮 `canvasHighlightPersonId`（不打开抽屉）。
  - 补充 Web 与小程序初始化定位单元测试。
