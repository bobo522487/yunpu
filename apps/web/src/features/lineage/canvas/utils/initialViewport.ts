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

/**
 * 判定进入 / 切换谱系视图时的初始化视口动作（ADR-0088）：
 * - 若已有显式聚焦请求（新增/搜索）占用当前视口，或用户已手动交互，则跳过；
 * - 首次进入当前 `viewportKey` 时，若当前谱系存在已绑定本人节点，以 100% 缩放居中本人；否则以 100% 缩放复位始祖；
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
