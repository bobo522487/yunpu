---
status: accepted
---

# ADR-0045: 全站统一自定义下拉（FormSelect）、日期平铺网格与搜索优先地点组件

2026-12-02，为消除全站 15 处浏览器原生 `<select>` 样式割裂、提升农历/公历/年号下拉点选效率，并淘汰笨重的 4 级地点选择弹窗，确立全站表单选择类组件规范：

## Decision

1. **全站统一 `FormSelect`（基于 Radix `Select`）**：
   - 新增 `apps/web/src/components/ui/form-select.tsx`，封装选项、分组（`groups`）、空值哨兵（兼容 `value=""`）、尺寸预设（`xs / sm / md`）与高 `z-[150]` 浮层层级，确保在 Modal/Popover 内部永不被遮挡。
   - 全站 15 处原生 `<select>` / `NativeSelect`（人物事件/地址/别名/属性/添加亲属弹窗、成员管理、文章工具栏/元数据/检视器/状态筛选、书稿排版与目录编辑、以及日期组件朝代/年号）全部迁移至 `FormSelect`，移除废弃的 `native-select.tsx`。
2. **日期组件（`DatePickerPopover`）全宽多列平铺网格下拉**：
   - 年/月/日/时下拉由单列窄列表升级为全宽多列平铺网格，顶部统一提供整行「不填」清除按钮，选中态主色高亮：
     - **年**：4 列网格；农历模式每格双行展示「公历数字年 + 干支」（如 `2025` / `乙巳`），选定后输入框显示中文年份（如 `二〇二五`）。
     - **月**：4 列网格（农历含闰月提示）。
     - **日**：5 列网格。
     - **时**：农历/年号 4 列双行（如 `子时` / `23-01`），公历 6 列（`0时`–`23时`）。
3. **地点组件（`PlaceInput`）搜索优先重构**：
   - 彻底移除 `PlaceInputDialog.tsx` 4 级原生下拉弹窗。
   - 原地升级 `PlaceInput` 为搜索优先单框组件：IME 中文输入法合成防抖、关键词 `<mark>` 高亮、完整上级消歧路径、层级徽标（`省 / 市 / 区县 / 国家`）、宗族高频地名置顶、无结果一键「使用原文「…」」自由文本兜底。
   - `place-core.ts` 内置常见已撤销历史区县（如北京宣武/崇文、上海闸北/卢湾、杭州下城/江干、广州东山/芳村等，带 `已撤销` 徽标）与轻量级省市拼音首字母检索（零外部依赖）。
   - 已选路径胶囊与「细化到下一级（可选）」平铺按钮收进下拉浮层内部，表单静止态保持单行紧凑不撑高弹窗。

## Consequences

- 删除 `apps/web/src/components/ui/native-select.tsx` 与 `apps/web/src/features/place-input/components/PlaceInputDialog.tsx`，全仓零原生 `<select>` 残留。
- 100% 兼容既有 `GenealogyDate` / `GenealogyPlace` 数据模型与 GEDCOM 7.0 编解码。
