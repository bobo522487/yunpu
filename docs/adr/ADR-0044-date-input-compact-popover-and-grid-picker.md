---
status: accepted
---

# ADR-0044: 日期输入组件紧凑浮层（Popover）与分步网格点选规范

2026-12-02，为消除弹窗内嵌套大型日期编辑弹窗（`DateInputDialog`）的割裂感、提升公历/农历/年号/时辰录入效率，确立 `DateInput` 的新交互规范：

## Decision

1. **打字自动补全 + 就近紧凑 Popover 浮层**：
   - 保留输入框直接打字的实时联想补全（`generateDateSuggestions`）与回车确认能力。
   - 点击右侧日历图标改为在输入框就近弹出 `416px` 紧凑浮层（`DatePickerPopover`），彻底替代全屏居中的 `DateInputDialog` 与三套旧子表单组件。
2. **4 档历法 Tab + 年份手工输入 + 月/日/时辰网格点选**：
   - 顶部固定 4 个 Tab：**公历 / 农历 / 年号 / 自定义**。
   - **年份手工输入**：公历/农历在顶部年份栏直接手输数字年，年号在「朝代 → 帝王/年号」两级选择后手输年数，避免长列表翻找。
   - **分步点选网格**：月（公历 1–12 / 农历正月–腊月及闰月）、日（1–31 / 初一–三十）、时辰（十二时辰配时间段提示）共用网格点选，首格为 `-`（留空/不详），选完自动推进下一栏，随时可保存仅到年或年月的非完整日期。
3. **去逐条展示格式复选框，以底部实时预览替代**：
   - 保持 `GenealogyDate` 数据模型纯净，不引入单条日期的展示格式开关；浮层底部提供实时格式化预览（年号附带公历年份换算参考）。

## Consequences

- 新增 `apps/web/src/features/date-input/components/DatePickerPopover.tsx`，更新 `DateInput.tsx` 与 `date-input/index.ts`，移除废弃的 `DateInputDialog.tsx`、`GregorianDateFields.tsx`、`LunarDateFields.tsx`、`HistoricalDateFields.tsx`。
- 完全兼容既有 `GenealogyDate` Schema、自动补全解析器与 GEDCOM 7.0 编解码，无破坏性变更。
