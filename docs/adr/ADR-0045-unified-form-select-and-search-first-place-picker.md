---
status: accepted
---

# ADR-0045: 全站统一自定义下拉（FormSelect）与地点/日期同构即点即生效浮层规范

2026-12-02，为消除全站浏览器原生 `<select>` 样式割裂，并让地点与日期两个高频复合表单控件拥有 100% 同构的交互手感，确立全站表单选择类组件规范：

## Decision

1. **全站统一 `FormSelect` 平铺网格浮层**：
   - 新增并升级 `apps/web/src/components/ui/form-select.tsx`，采用与地点/日期组件 100% 一致的平铺网格浮层（圆角边框阴影、主色选中高亮、分组小标题、即点即生效收起、`Esc`/外部关闭、`z-[150]` 层级与 `FIELD_CONTROL_CLASS` 焦点令牌）。
   - 短标签选项（事件类型、属性类型、别名类型、地址类型、亲属关系、朝代/年号、书稿排版、成员角色、文章字号/状态等）默认自适应 2–4 列平铺网格；长标题/动态名称（引用谱文来源、图谱名称、配偶/母亲姓名）采用 `layout="list"` 单列宽行展示。全站 15 处原生 `<select>` / `NativeSelect` 全部迁移并移除 `native-select.tsx`。
2. **地点组件（`PlaceInput`）单一浮层 + 非末级自动推进（仅国内）**：
   - 彻底移除 `PlaceInputDialog.tsx`，鼠标激活输入框即刻弹出国内 34 省级平铺网格。
   - **逐级浏览与打字搜索共用同一递进规则**：无论通过平铺点选还是直接键入搜索（支持中文 IME 合成不吞字、直接搜 `贵阳市`/`白云区`/`gy`、同名消歧路径、历史 `已撤销` 徽标与底部自由文本兜底），只要选中的不是末级节点（如省或市），立即写入主输入框并自动推进到下一级平铺候选（省 → 市/地区，市 → 地区）；末级（地区或自由文本）自动收起。
   - 浮层顶部仅留可点击回退的面包屑条（`省 › 市 › 地区`），零冗余文案。
3. **日期组件（`DateInput` + `DatePickerPopover`）与地点组件完全同构**：
   - **鼠标激活即弹出**：默认「公历」模式并直接展示年份平铺网格（当前年 → 1800 年；农历每格双行带干支，右侧提供 `带干支` 开关；年号模式附 2 列 `FormSelect` 朝代/年号选择）。
   - **即点即生效，零确认/取消/二次输入框**：彻底去掉弹窗内 4 个小输入框、「记为：…」预览行、「自定义」Tab 与底部「清空 / 取消 / 确定」按钮。每次点选实时写入主输入框并自动推进下一级（`年 → 月 → 日 → 时`），选完时自动收起；点击面包屑 `年 › 月 › 日 › 时` 随时回退，右侧 `不填` 清空当前级；直接打字自动切换为联想与自由文本兜底，清空直接用主输入框 `×`。

4. **全站表单字段零冗余占位提示词（Placeholder）**：
   - 统一清空有标签表单字段（`DateInput`、`PlaceInput`、`FormSelect`、姓氏/名字拼音、书稿/字辈/认证/成员/属性等表单输入框）内的占位提示词，依赖字段 `<label>` 与即点即弹的平铺选单表达语义，保持表单视觉纯净。

5. **全站表单激活/聚焦态统一为 2px 清晰主色环（对齐「传记」字段）**：
   - 将 `FIELD_CONTROL_FOCUS_CLASS`、`FIELD_FOCUS_ANY_CLASS`、`FormSelect`、`DateInput`、`PlaceInput` 及行内表单输入框统一升级为 `focus-visible:ring-2 focus-visible:ring-ring`（弹出态同步保持 `ring-2 ring-ring`），与人物详情页「传记」输入框的 2px 清晰激活边框完全一致。

## Consequences

- 删除 `apps/web/src/components/ui/native-select.tsx` 与 `apps/web/src/features/place-input/components/PlaceInputDialog.tsx`，全仓零原生 `<select>` 残留。
- `PlaceInput` 与 `DateInput` 在激活方式、面包屑回退、非末级自动推进、即点即生效与自由文本兜底上 100% 同构，完全兼容既有 `GenealogyDate` / `GenealogyPlace` 数据模型与 GEDCOM 7.0 编解码。
