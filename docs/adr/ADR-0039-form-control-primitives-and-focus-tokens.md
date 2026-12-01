# ADR-0039: 表单控件原语底座与焦点光晕令牌规范

- **状态**: 已采纳（Accepted）
- **日期**: 2026-12-01
- **关联**: [ADR-0023](./ADR-0023-design-system-and-theme-tokens.md)

## 背景与问题

在云谱前端（`apps/web`）长期演进过程中，表单控件形成了两套并存且割裂的视觉实现：

1. **焦点光晕过重与双层叠加**：
   - shadcn/ui 基础原语（`Input`、`Textarea`、`Select`、`Checkbox`、`RadioGroup`、`Switch`、`InputOTP`）沿用默认的 `focus-visible:ring-[3px] focus-visible:ring-ring/50`，3px 宽度与 50% 不透明度在亮/暗底色下均偏厚重。
   - 自定义表单控件（`NativeSelect`、`DateInput`、`PlaceInput` 及多处内联输入框）同时叠加了 `focus-visible:ring-1 focus-visible:ring-primary` 与 `focus-visible:shadow-[var(--shadow-focus-halo)]`（4px 扩散阴影），叠加边框后视觉外扩超过 5px；且错误态聚焦时仍透出主色光晕。
2. **同表单内底座不统一**：
   - 普通输入框使用 `bg-transparent`、无 hover 边框加深、`placeholder:text-muted-foreground`；日期/地点/原生下拉则使用 `bg-card`、`hover:border-[var(--border-strong)]`、`placeholder:text-placeholder`，且 `DateInput`/`PlaceInput` 硬编码 `rounded-[6px]`。
3. **画布节点与表单字段共用同一阴影令牌**：
   - `--shadow-focus-halo` 同时被谱系画布节点（`PersonNode`、`HorizontalPersonNode`、`UnionNode`）用于选中高亮。直接缩减该令牌会削弱画布选中节点的辨识度。

## 决策

1. **拆分独立表单焦点令牌（覆盖全部 4 套主题预设）**：
   - 在 `apps/web/src/styles/theme.css` 的 4 套预设（Default 亮/暗、Solar Dusk 亮/暗）中新增：
     - `--shadow-field-focus`: `0 0 0 2px` 低透明主色柔晕（浅色 `0.12`，暗色 `0.16`）。
     - `--shadow-field-focus-error`: `0 0 0 2px` 低透明错误色柔晕（浅色 `0.14`，暗色 `0.18`）。
   - 修订（2026-12-01）：同步将 `--shadow-focus-halo` 4 套预设收敛为 2px 克制柔晕，并将谱系画布人物卡片（`PersonNode`、`HorizontalPersonNode`）选中/聚焦态收口为 `ring-[1.5px] ring-primary` + `--shadow-field-focus`，画布内 `+` 按钮与 `CollapseToggleButton` 同步对齐 `--shadow-field-focus`，保持全站激活态语言完全一致。
2. **建立表单控件样式单一事实源（`components/ui/field-styles.ts`）**：
   - 所有文本/选择类输入控件（`Input`、`Textarea`、`NativeSelect`、`SelectTrigger`、`DateInput`、`PlaceInput`、`PasswordInput`）统一使用：
     - 底座：`rounded-md border border-input bg-card text-foreground shadow-[var(--shadow-control)] placeholder:text-placeholder hover:border-[var(--border-strong)] transition-[color,border-color,box-shadow] duration-150 outline-none`
     - 聚焦态：仅使用单一层级 `focus-visible:border-primary focus-visible:shadow-[var(--shadow-field-focus)]`，禁止再叠加 `ring-1` 或 `ring-[3px]`。
     - 错误态：`aria-invalid:border-destructive` 且聚焦时切换为 `focus-visible:border-destructive focus-visible:shadow-[var(--shadow-field-focus-error)]`。
     - 禁用态：统一 `disabled:bg-muted/50 disabled:text-muted-foreground disabled:border-border/60 disabled:shadow-none disabled:hover:border-border/60 disabled:cursor-not-allowed`，与可编辑态清晰区分。
   - `Checkbox`、`RadioGroupItem`、`Switch`、`InputOTPSlot` 以及人物编辑弹窗中的自定义单选控件（`BlueThemeRadio`、`VitalRadioOption`）同步收口为 `--shadow-field-focus` 焦点柔晕。
3. **统一标签与辅助反馈层级**：
   - `Label` 统一为 `text-[13px] leading-snug font-medium text-foreground/90`，`FormItem` 间距收口为 `gap-1.5`（6px），必填星号使用 `text-destructive` 并标注 `aria-hidden="true"`。

## 后果

- **正面**：全站表单与弹窗在 4 套主题下拥有克制、统一、无割裂感的输入与聚焦手感；画布节点选中高亮不受影响；未来新增表单控件只需复用 `field-styles.ts` 即可自动合规。
- **约束**：新增表单控件严禁直接引用 `--shadow-focus-halo` 或叠加 `ring-[3px]`；主题契约单元测试（`field-styles.test.ts`）持续守护 4 套预设令牌与原语一致性。

4. **表单占位符与辅助提示克制规范（2026-12-01 补充）**：
   - 已有明确中文 `Label` 的纯文本/名称/备注字段保持 `placeholder` 留白，严禁使用「请输入 XXX」「……或点右侧选择」「（选填）」「（留空可清空）」等复读或说教式占位符；
   - 仅在需要格式信号的字段（日期 `YYYY-MM-DD`、地点 `省市区县 / 原始地名`、拼音 `Su`/`Shi`、邮箱、密码、字辈）保留 1 词极简示范；
   - 移除纯名词解释类的 `?` 帮助气泡，仅保留影响排版或校验规则的精简提示。
