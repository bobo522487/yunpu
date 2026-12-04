# ADR-0073: 全站统一中文输入法（IME）组合态保护规范

- **状态**: 已采纳
- **日期**: 2026-12-04
- **关联**: ADR-0069

## 背景

在谱系与谱文业务侧边栏目录树（`TreeItem.tsx`）内联重命名时，中文输入法存在两类重叠故障：
1. **拖拽传感器劫持按键**：编辑态下外层容器仍挂载 `dnd-kit` 的 `handleProps` 且 `<input>` 未阻断 `onKeyDown` 冒泡，导致输入中文时按空格选候选词或按回车被拖拽传感器截获；
2. **缺少 IME 组合态判断**：`onKeyDown` 直接响应 `Enter` / `Escape`，导致拼音组合态按回车直接保存残缺拼音、按 Esc 取消候选窗时直接退出重命名。

全仓审计同时发现 `DateInput`、`PlaceInput`、`ArticleImageLibraryModal`、`ArticleUtilityRail`、`BookRightPanel`、`ArticleStatusBar` 6 处交互输入框均存在同类 `onKeyDown` 漏判 IME 组合态隐患。

## 决策

1. **统一封装 `apps/web/src/lib/ime.ts`（`isImeComposingEvent`）**
   - 统一检测三重跨浏览器信号：`compositionstart/end` ref 标志、`nativeEvent.isComposing` 以及 `keyCode === 229`，覆盖 Chrome、Safari 与 Windows 各类中文输入法。
   - 现有 `apps/web/src/features/articles/domain/imeGuard.ts` 复用同一核心判定，消除重复实现。
2. **目录树 `TreeItem.tsx` 编辑态拖拽隔离与完整 IME 保护**
   - `isEditing` 为真时撤掉外层 `handleProps` 绑定，并在 `<input>` 的 `onKeyDown` 中调用 `e.stopPropagation()` 彻底阻断事件向 `dnd-kit` 冒泡；
   - 组合态下 `Enter` / `Escape` 与 `onBlur` 均不触发保存或退出；非组合态 `Enter` 保存、`Escape` 恢复原名并退出；每次进入编辑态同步最新节点名。
3. **全仓 6 处交互输入框统一接入 `isImeComposingEvent`**
   - `DateInput`、`PlaceInput` 在 `onKeyDown` 入口放行组合态按键（不拦截 `Enter`/`Escape`/`ArrowUp`/`ArrowDown`）；
   - `ArticleImageLibraryModal`（新建/重命名分组）、`ArticleUtilityRail`（谱文模板重命名）、`BookRightPanel`（成书模板重命名）、`ArticleStatusBar`（缩放百分比输入）统一接入 `isImeComposingEvent` 与组合态 `onBlur` 保护。

## 后果

- **正面**：业务侧边栏目录树及全站所有自定义键盘交互输入框均能流畅使用中文输入法选词、确认与取消，彻底杜绝拼音误提交与空格拖拽劫持。
- **权衡**：新增或修改任何监听 `Enter`/`Escape`/方向键的文本输入框时，需统一调用 `isImeComposingEvent`。
