import {
  getParents,
  type LineageGraphIndex,
  resolveAttachedSpouseAnchorId,
} from '../../domain/lineageGraphIndex';

export type InitialViewportAction =
  | { type: 'skip' }
  | { type: 'focus_self'; personId: string; zoom: 1 }
  | { type: 'reset_ancestor' };

export interface InitialViewportParams {
  hasPersons: boolean;
  viewportKey: string;
  initializedViewportKey: string | null;
  selfFocusAppliedKey: string | null;
  userInteractedViewportKey: string | null;
  focusConsumedViewportKey: string | null;
  pendingFocusNonce: number | null;
  lastHandledFocusNonce: number | null;
  selfBoundPersonId: string | null;
  hasTargetSelfNode: boolean;
}

export interface ViewportFocusRequest {
  personId: string;
  nonce: number;
}

export type ExplicitFocusResolution =
  | { type: 'skip' }
  | { type: 'expand_ancestors'; ancestorIds: string[] }
  | { type: 'focus_person'; personId: string; nonce: number };

/**
 * 判定进入 / 切换世系视图时的初始化视口动作（ADR-0088）：
 * - 若已有显式聚焦请求（新增/搜索）占用当前视口，或用户已手动交互，则跳过；
 * - 首次进入当前 `viewportKey` 时，若当前世系存在已绑定本人节点，以 100% 缩放居中本人；否则以 100% 缩放复位始祖；
 * - 若绑定本人信息在首帧后异步到达，且用户尚未手动操作当前视口，则补执行一次 100% 缩放居中本人。
 */
export function resolveInitialViewportAction(
  params: InitialViewportParams,
): InitialViewportAction {
  const {
    hasPersons,
    viewportKey,
    initializedViewportKey,
    selfFocusAppliedKey,
    userInteractedViewportKey,
    focusConsumedViewportKey,
    pendingFocusNonce,
    lastHandledFocusNonce,
    selfBoundPersonId,
    hasTargetSelfNode,
  } = params;

  if (!hasPersons) return { type: 'skip' };

  const hasPendingExplicitFocus =
    pendingFocusNonce !== null && lastHandledFocusNonce !== pendingFocusNonce;
  if (
    focusConsumedViewportKey === viewportKey ||
    hasPendingExplicitFocus ||
    userInteractedViewportKey === viewportKey
  ) {
    return { type: 'skip' };
  }

  const canFocusSelf = Boolean(selfBoundPersonId && hasTargetSelfNode);

  if (initializedViewportKey !== viewportKey) {
    if (canFocusSelf && selfBoundPersonId) {
      return { type: 'focus_self', personId: selfBoundPersonId, zoom: 1 };
    }
    return { type: 'reset_ancestor' };
  }

  if (canFocusSelf && selfBoundPersonId && selfFocusAppliedKey !== viewportKey) {
    return { type: 'focus_self', personId: selfBoundPersonId, zoom: 1 };
  }

  return { type: 'skip' };
}

/**
 * 解析聚焦目标节点被折叠隐藏时需要展开的祖先节点列表（含附挂配偶的锚点族人）。
 */
export function collectCollapsedAncestorsToExpand(
  graphIndex: LineageGraphIndex,
  targetPersonId: string,
  collapsedNodeIds: ReadonlySet<string>,
): string[] {
  if (collapsedNodeIds.size === 0) return [];
  const ancestorIds = new Set<string>();
  const queue: string[] = [targetPersonId];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    const anchorId = resolveAttachedSpouseAnchorId(graphIndex, cur);
    if (anchorId && !ancestorIds.has(anchorId)) {
      ancestorIds.add(anchorId);
      queue.push(anchorId);
    }
    for (const edge of getParents(graphIndex, cur)) {
      if (!ancestorIds.has(edge.parentId)) {
        ancestorIds.add(edge.parentId);
        queue.push(edge.parentId);
      }
    }
  }
  return Array.from(ancestorIds).filter((id) => collapsedNodeIds.has(id));
}

export interface LineageViewportController {
  /** 进入或切换世系/视角/方向时重置视口周期状态（避免 A→B→A 切回残留）。 */
  enterViewport: (viewportKey: string) => void;
  /** 标记用户在当前视口进行了手动交互（平移/缩放/点选/复位），阻止后续延迟自动定位。 */
  markUserInteracted: () => void;
  /** 判定当前视口初始化或异步本人补定位动作。 */
  resolveInitialAction: (params: {
    hasPersons: boolean;
    pendingFocusNonce: number | null;
    selfBoundPersonId: string | null;
    hasTargetSelfNode: boolean;
  }) => InitialViewportAction;
  /** 在画布实际完成初始定位后记录状态转移。 */
  markInitialActionApplied: (
    action: Exclude<InitialViewportAction, { type: 'skip' }>,
  ) => void;
  /** 解析显式聚焦请求：跳过、先展开折叠祖先，或直接聚焦目标节点。 */
  resolveExplicitFocus: (params: {
    focusRequest: ViewportFocusRequest | null | undefined;
    hasTargetNode: boolean;
    collapsedNodeIds: ReadonlySet<string>;
    graphIndex: LineageGraphIndex;
  }) => ExplicitFocusResolution;
  /** 在画布实际完成显式聚焦后记录已消费的 nonce 与视口占位。 */
  markExplicitFocusApplied: (nonce: number) => void;
}

/**
 * 世系画布视口与本人聚焦状态机（ADR-0088 / ADR-0072）：
 * 内部封装 5 个视口生命周期标记与折叠祖先展开判定，对外暴露窄事件接口。
 */
export function createLineageViewportController(
  initialViewportKey = '',
): LineageViewportController {
  let activeViewportKey = initialViewportKey;
  let initializedViewportKey: string | null = null;
  let selfFocusAppliedKey: string | null = null;
  let userInteractedViewportKey: string | null = null;
  let focusConsumedViewportKey: string | null = null;
  let lastHandledFocusNonce: number | null = null;

  return {
    enterViewport(viewportKey: string) {
      activeViewportKey = viewportKey;
      initializedViewportKey = null;
      selfFocusAppliedKey = null;
      userInteractedViewportKey = null;
      focusConsumedViewportKey = null;
    },

    markUserInteracted() {
      userInteractedViewportKey = activeViewportKey;
    },

    resolveInitialAction({
      hasPersons,
      pendingFocusNonce,
      selfBoundPersonId,
      hasTargetSelfNode,
    }) {
      return resolveInitialViewportAction({
        hasPersons,
        viewportKey: activeViewportKey,
        initializedViewportKey,
        selfFocusAppliedKey,
        userInteractedViewportKey,
        focusConsumedViewportKey,
        pendingFocusNonce,
        lastHandledFocusNonce,
        selfBoundPersonId,
        hasTargetSelfNode,
      });
    },

    markInitialActionApplied(action) {
      initializedViewportKey = activeViewportKey;
      if (action.type === 'focus_self') {
        selfFocusAppliedKey = activeViewportKey;
      }
    },

    resolveExplicitFocus({
      focusRequest,
      hasTargetNode,
      collapsedNodeIds,
      graphIndex,
    }) {
      if (!focusRequest) return { type: 'skip' };
      if (lastHandledFocusNonce === focusRequest.nonce) {
        return { type: 'skip' };
      }
      if (!hasTargetNode) {
        const ancestorIds = collectCollapsedAncestorsToExpand(
          graphIndex,
          focusRequest.personId,
          collapsedNodeIds,
        );
        return ancestorIds.length > 0
          ? { type: 'expand_ancestors', ancestorIds }
          : { type: 'skip' };
      }
      return {
        type: 'focus_person',
        personId: focusRequest.personId,
        nonce: focusRequest.nonce,
      };
    },

    markExplicitFocusApplied(nonce: number) {
      lastHandledFocusNonce = nonce;
      focusConsumedViewportKey = activeViewportKey;
      initializedViewportKey = activeViewportKey;
    },
  };
}
