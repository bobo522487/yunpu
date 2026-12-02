/**
 * 全站表单控件统一底座与焦点样式（ADR-0039）。
 *
 * 约定：
 * - 表单字段聚焦仅使用 `border-primary` + `--shadow-field-focus`（2px 低透明柔晕），
 *   不叠加 `ring-1` / `ring-[3px]`，也不复用画布节点的 `--shadow-focus-halo`。
 * - 错误态聚焦自动切换为 `--shadow-field-focus-error`，避免红框外透出主色光晕。
 */
export const FIELD_CONTROL_SURFACE_CLASS =
  'rounded-md border border-input bg-card text-foreground shadow-[var(--shadow-control)] transition-[color,border-color,box-shadow] duration-150 outline-none placeholder:text-placeholder hover:border-[var(--border-strong)]'

export const FIELD_CONTROL_FOCUS_CLASS =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:shadow-[var(--shadow-field-focus)]'

export const FIELD_CONTROL_INVALID_CLASS =
  'aria-invalid:border-destructive aria-invalid:hover:border-destructive aria-invalid:focus-visible:border-destructive aria-invalid:focus-visible:ring-destructive aria-invalid:focus-visible:shadow-[var(--shadow-field-focus-error)]'

export const FIELD_CONTROL_DISABLED_CLASS =
  'disabled:cursor-not-allowed disabled:bg-muted/50 disabled:text-muted-foreground disabled:border-border/60 disabled:shadow-none disabled:hover:border-border/60 disabled:opacity-100'

export const FIELD_CONTROL_CLASS = [
  FIELD_CONTROL_SURFACE_CLASS,
  FIELD_CONTROL_FOCUS_CLASS,
  FIELD_CONTROL_INVALID_CLASS,
  FIELD_CONTROL_DISABLED_CLASS,
].join(' ')

/** 适用于点击即聚焦（如内联重命名、筛选输入框）的克制焦点类 */
export const FIELD_FOCUS_ANY_CLASS =
  'focus:outline-none focus:ring-2 focus:ring-ring focus:shadow-[var(--shadow-field-focus)]'
