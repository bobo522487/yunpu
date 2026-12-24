/**
 * 统一渐进式本地折叠引擎（ADR-0092）：
 * - 以单一全量 `/graph` 拓扑为真相源，通过 `visibleRootId`（可见树顶）+ `collapsedPersonIds` 联合裁剪；
 * - 「五服视角」与「全谱视角」均为同一棵世系树的初始折叠预设；
 * - 支持向上 +1 代逐级展开（旁系自动折叠）与搜索/定位最小路径自动展开。
 */
import { type Topology } from "./topology";
export type ProgressiveFoldPreset = "wufu" | "full" | "custom";
export interface ProgressiveFoldState {
    /** 当前局部可见树顶（null 表示从世系顶层始祖/全谱根开始展示）。 */
    readonly visibleRootId: string | null;
    /** 被折叠隐藏后代的人物 ID 集合（主脉父辈或依附配偶）。 */
    readonly collapsedPersonIds: ReadonlySet<string>;
    /** 当前视角预设标签。 */
    readonly preset: ProgressiveFoldPreset;
}
export interface WufuPresetOptions {
    /** 向上追溯高祖父的最大代数，默认 4（本 → 父 → 祖 → 曾祖 → 高祖）。 */
    upDepth?: number;
    /** 从本人向下默认展开的最大代数，默认 4（本人下 4 代，更深后代折叠）。 */
    downDepth?: number;
}
export interface FullPresetOptions {
    /** 全谱人数超过该阈值时默认折叠深层分支；默认 150。 */
    autoFoldThreshold?: number;
    /** 超阈值时从始祖起默认展示的代数；默认 4（即第 4 代节点默认折叠）。 */
    initialDepth?: number;
    /** 显式要求一键展开全谱（忽略 autoFoldThreshold）。 */
    expandAll?: boolean;
}
export declare const DEFAULT_WUFU_UP_DEPTH = 4;
export declare const DEFAULT_WUFU_DOWN_DEPTH = 4;
export declare const DEFAULT_FULL_AUTO_FOLD_THRESHOLD = 150;
export declare const DEFAULT_FULL_INITIAL_DEPTH = 4;
/**
 * 五服视角初始折叠预设（ADR-0092）：
 * - 以已绑定本人（依附配偶借道主脉伴侣）向上至多 `upDepth`（默认 4）代的高祖父作为 `visibleRootId`；
 * - 若该高祖父本身已无父辈，则 `visibleRootId = null`；
 * - 向下展开至本人往下 `downDepth`（默认 4）代，达到该边界且仍有子女的节点默认折叠。
 */
export declare function computeWufuPreset(topology: Topology, boundPersonId: string, options?: WufuPresetOptions): ProgressiveFoldState;
/**
 * 全谱视角预设（ADR-0092）：
 * - `visibleRootId = null`（从始祖/顶层根开始）；
 * - 当 `expandAll !== true` 且全谱人数 > `autoFoldThreshold`（默认 150）时，
 *   默认展开前 `initialDepth`（默认 4）代，处于第 `initialDepth` 代且有子女的节点自动折叠。
 */
export declare function computeFullPreset(topology: Topology, options?: FullPresetOptions): ProgressiveFoldState;
/**
 * 统一初始折叠态：已绑定本人且在本谱内 → 五服视角；否则 → 全谱视角。
 */
export declare function computeInitialFoldState(topology: Topology, boundPersonId: string | null | undefined, options?: {
    wufu?: WufuPresetOptions;
    full?: FullPresetOptions;
}): ProgressiveFoldState;
export declare function expandUpwardOneGeneration(topology: Topology, state: ProgressiveFoldState): ProgressiveFoldState;
/**
 * 最小路径自动展开（ADR-0092）：
 * 当搜索或「定位到我」命中当前被折叠或位于 `visibleRootId` 之上的族人时：
 * - 若目标已在当前可见树内，直接返回原状态；
 * - 若目标位于 `visibleRootId` 之上/旁系，将 `visibleRootId` 上移到两者的最近公共祖先
 *   （跨孤立树时退回 `null`），沿途新露出的无关旁系保持折叠；
 * - 仅移除通往目标人物路径上的折叠标记（含主脉祖先及对应依附配偶），并对新打开路径上的无关旁系保持折叠。
 */
export declare function revealPersonByMinimalPath(topology: Topology, state: ProgressiveFoldState, targetPersonId: string): ProgressiveFoldState;
