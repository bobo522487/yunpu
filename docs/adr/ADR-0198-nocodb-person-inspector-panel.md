# ADR-0198: NocoDB 风格扁平属性检查器重构个人详情面板

- **状态**: Accepted
- **日期**: 2026-12-27
- **相关**: ADR-0089, ADR-0091, ADR-0197

## 背景

既有 `PersonDetailPanel`（ADR-0091）在纯白底面上嵌套了 6 张 `PersonSectionCard` 圆角边框卡片与 6 个折叠手风琴，顶栏采用 3px 性别彩条 + 2 行重型头部，且几乎所有字段编辑（甚至改姓名、改性别、切在世状态）都需要悬停找铅笔并弹出居中 Modal（共 5 套独立弹窗），导致视觉噪音偏高、编辑链路过长。

参照 NocoDB Classic Apps 画廊右侧属性面板（实测 `312px` 紧凑宽、`40px` 单行面包屑顶栏、扁平无框 `gap: 20px` 分区、左标签 + 右 `32px` 控件行内直编、复杂项通过面包屑原地向面板内下钻、无底部保存栏），对个人详情面板进行整体重构，使世系图侧栏与已落地的 NocoDB 应用外壳及谱文编辑器（ADR-0197）保持统一的极简设计语言。

## 决策

1. **外壳与宽度**：纯白底面（`#FFFFFF`）+ 左侧 `1px solid #E7E7E9` 分割线；`LineagePage` 默认宽度收紧为 `320px`，保留拖拽调宽范围 `312px–440px`；无底部固定保存栏，纯滚动且底部留 `64px` 缓冲。
2. **两层分离顶栏**：
   - 顶部固定 `40px` 单行面包屑栏（`1px` 底边线）：一级显示人物姓名，下钻后显示 `张某某 > 子视图名`（点击父级返回一级），右侧仅留 `画布定位`、`⋮` 更多菜单（绑定成员、添加配偶/子女/父母、删除此人）与 `×` 关闭。
   - 顶栏下方作为随内容滚动的「无标题身份摘要块」（去掉 3px 性别彩条，展示 `40px` 肖像 + 姓名/世次/排行/称谓徽章 + 生卒摘要 + 绑定操作，底部单条 `1px #E7E7E9` 分割线）。
3. **彻底去卡片化与去折叠**：移除 `PersonSectionCard` 圆角框、折叠箭头及 `localStorage` 折叠状态；采用 `13px / 550 / #1F293A` 组标题 + `20px` 组间距（`gap-5`），零组间分割线。
4. **「基本资料」行内直编**：废弃 `PersonVitalEditModal`。`姓氏`、`名字`、`字辈` 改为 `32px` 行内文本输入框（失焦/回车自动保存）；`性别` 改为三段式分段控件（`男 | 女 | 未知`）；`状态` 改为二段式分段控件（`在世 | 已故`），切换为已故后下方显露 `死亡` 与 `安葬` 下钻入口行。
5. **混合分层下钻（In-Panel Drill-Down）**：废弃 `PersonAttributeModal` 与 `PersonEventModal`。`出生 / 死亡 / 安葬`、`详细资料（称谓与属性）`、`事件`、`家庭成员` 均通过右侧 `值 + >` 按钮在面板内以面包屑方式下钻到专属子视图；重媒体与拖拽排序交互（`PersonPortraitModal` 裁剪、照片灯箱预览、`ChildrenRankModal` 排行拖拽）保留居中 Modal。
6. **一级内容区密度**：`家庭成员` 在一级收敛为单行计数入口（`共 N 位 >`），下钻后全宽展示四组家庭关系与行内关系修改；`传记` 在一级直接提供扁平可编辑多行文本域（失焦自动保存 + 右上角「自动生成」）；`照片` 在一级平铺 4 列缩略图网格 + `+ 上传`。
7. **视觉 Token**：中性色阶对齐 NocoDB（`#FFFFFF` / `#E7E7E9` / `#1F293A` / `#374151` / `#4A5268`），激活高亮色复用全站 `--primary`。

## 影响

- 移除 `PersonSectionCard.tsx`、`PersonVitalEditModal.tsx`、`PersonAttributeModal.tsx`、`PersonEventModal.tsx`。
- 新增 `PersonInspectorPrimitives.tsx`、`PersonAttributeSubView.tsx`、`PersonEventSubView.tsx`。
- 更新 `PersonDetailPanel.tsx`、各 Section 组件、`usePersonDetailController.ts`、`LineagePage.tsx` 及对应单测守护。
