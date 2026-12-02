---
status: accepted
---

# ADR-0045: 全站统一自定义下拉（FormSelect）、日期与地点组件统一逐级平铺规范

2026-12-02，为消除全站 15 处浏览器原生 `<select>` 样式割裂，并统一日期与地点组件的逐级平铺点选与回退交互，确立全站表单选择类组件规范：

## Decision

1. **全站统一 `FormSelect`（基于 Radix `Select`）**：
   - 新增 `apps/web/src/components/ui/form-select.tsx`，封装选项、分组（`groups`）、空值哨兵（兼容 `value=""`）、尺寸预设（`xs / sm / md`）与高 `z-[150]` 浮层层级。
   - 全站 15 处原生 `<select>` / `NativeSelect` 全部迁移至 `FormSelect`，移除废弃的 `native-select.tsx`。
2. **地点组件（`PlaceInput`）单一浮层状态机（国内省 / 市 / 地区平铺 + 即时搜索）**：
   - 彻底移除 `PlaceInputDialog.tsx`，并将浮层收口为**单一状态机**，消除两套下拉逻辑冲突：
     - **逐级平铺浏览态（聚焦未打字 / 点击图标）**：仅面向国内 34 个省级行政区（不含海外）；顶部仅保留可点击回退的层级条（`省 › 市 › 地区`）与当前层级标识，彻底去掉所有多余说明文字。点「省」自动推进「市」、点「市」自动推进「地区」（直辖市/港澳跳过「市」直达「地区」），点击层级条中已选的「省」或「市」随时回退重选；已撤销历史区县（如北京宣武/崇文、杭州下城/江干等）附轻量「旧」/「已撤销」标记。
     - **打字搜索态（键入文字时）**：同一浮层原地切换为国内全层级即时搜索结果（支持中文 IME 合成期间不吞字、直接搜 `贵阳市`/`白云区`/`gy`、同名消歧路径、关键词 `<mark>` 高亮、层级与 `已撤销` 徽标、底部 `使用原文「…」` 自由文本兜底，不含海外）。
3. **日期组件（`DatePickerPopover`）与地点组件交互对齐**：
   - **鼠标激活即弹出**：与 `PlaceInput` 保持一致，鼠标点击/聚焦 `DateInput` 即刻弹出 `DatePickerPopover`；直接键入文字时自动切回实时联想补全，关闭/确认不触发二次弹出。
   - 年/月/日/时下拉采用全宽多列平铺网格（农历年 4 列双行带干支，月 4 列，日 5 列，时辰 4 列 / 公历时 6 列），顶部提供可点击切换的 `年 / 月 / 日 / 时` 层级条与 `不填` 按钮。
   - 选完自动递进 `年 → 月 → 日 → 时`（选完时收起网格），聚焦或点击任意段随时回退切换候选，不再反复开关。

## Consequences

- 删除 `apps/web/src/components/ui/native-select.tsx` 与 `apps/web/src/features/place-input/components/PlaceInputDialog.tsx`，全仓零原生 `<select>` 残留。
- 100% 兼容既有 `GenealogyDate` / `GenealogyPlace` 数据模型与 GEDCOM 7.0 编解码。
