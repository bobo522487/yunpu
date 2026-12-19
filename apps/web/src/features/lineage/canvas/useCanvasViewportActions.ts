import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  type Dispatch,
  type MutableRefObject,
  type RefObject,
  type SetStateAction,
} from 'react';
import { useReactFlow } from '@xyflow/react';
import {
  revealPersonByMinimalPath,
  type ProgressiveFoldState,
} from '@yunpu/genealogy-core';
import type { LineageGraphIndex } from '../domain/lineageGraphIndex';
import type { LineageViewDirection } from './components/CanvasToolbar';
import type { GenealogyFlowNode } from './types';
import type { LineageViewportController } from './utils/initialViewport';

export interface CanvasFocusRequest {
  personId: string;
  nonce: number;
}

function hasPersonNode(
  nodeList: Array<{ id: string; type?: string }>,
  personId: string | null | undefined,
): boolean {
  if (!personId) return false;
  return nodeList.some(
    (n) =>
      (n.type === 'person' || n.type === 'horizontalPerson') &&
      n.id === personId,
  );
}

interface UseCanvasViewportActionsOptions {
  containerRef: RefObject<HTMLDivElement | null>;
  viewportControllerRef: MutableRefObject<LineageViewportController>;
  viewportKey: string;
  viewDirection: LineageViewDirection;
  hasPersons: boolean;
  selfBoundPersonId: string | null;
  focusRequest?: CanvasFocusRequest | null;
  onInitialLocateSelf?: (personId: string) => void;
  nodes: GenealogyFlowNode[];
  collapsedNodeIds: ReadonlySet<string>;
  graphIndex: LineageGraphIndex;
  resetNonce: number;
  setFoldState: Dispatch<SetStateAction<ProgressiveFoldState>>;
  setOpenMenuPersonId: Dispatch<SetStateAction<string | null>>;
}

export function useCanvasViewportActions({
  containerRef,
  viewportControllerRef,
  viewportKey,
  viewDirection,
  hasPersons,
  selfBoundPersonId,
  focusRequest,
  onInitialLocateSelf,
  nodes,
  collapsedNodeIds,
  graphIndex,
  resetNonce,
  setFoldState,
  setOpenMenuPersonId,
}: UseCanvasViewportActionsOptions): void {
  const reactFlow = useReactFlow();
  const lastRevealedFocusNonceRef = useRef<number | null>(null);

  const resetViewportToFirstAncestor = useCallback(
    (duration = 350) => {
      const targetZoom = 1;
      const currentNodes = reactFlow.getNodes();

      if (viewDirection === 'horizontal') {
        const rootNode =
          currentNodes.find(
            (n) =>
              n.type === 'horizontalPerson' &&
              Boolean((n.data as { isFirstAncestor?: boolean })?.isFirstAncestor),
          ) ?? currentNodes.find((n) => n.type === 'horizontalPerson');

        if (rootNode) {
          reactFlow.setViewport(
            {
              x: 64 - rootNode.position.x * targetZoom,
              y: 80 - rootNode.position.y * targetZoom,
              zoom: targetZoom,
            },
            { duration },
          );
          return;
        }
        reactFlow.setViewport({ x: 64, y: 80, zoom: targetZoom }, { duration });
        return;
      }

      const rootNode =
        currentNodes.find(
          (n) =>
            n.type === 'person' &&
            Boolean((n.data as { isFirstAncestor?: boolean })?.isFirstAncestor),
        ) ?? currentNodes.find((n) => n.type === 'person');

      if (rootNode) {
        const containerWidth = containerRef.current?.clientWidth || 1000;
        const cardWidth = rootNode.measured?.width ?? 176;
        reactFlow.setViewport(
          {
            x:
              containerWidth / 2 -
              (rootNode.position.x + cardWidth / 2) * targetZoom,
            y: 56 - rootNode.position.y * targetZoom,
            zoom: targetZoom,
          },
          { duration },
        );
        return;
      }

      reactFlow.setViewport({ x: 64, y: 56, zoom: targetZoom }, { duration });
    },
    [containerRef, reactFlow, viewDirection],
  );

  const focusPersonInViewport = useCallback(
    (personId: string, duration = 350, targetZoom?: number): boolean => {
      const currentNodes = reactFlow.getNodes();
      const targetNode = currentNodes.find(
        (n) =>
          (n.type === 'person' || n.type === 'horizontalPerson') &&
          n.id === personId,
      );
      if (!targetNode) return false;

      const containerWidth = containerRef.current?.clientWidth || 1000;
      const containerHeight = containerRef.current?.clientHeight || 700;
      const zoomToUse = targetZoom ?? (reactFlow.getViewport().zoom || 1);
      const cardWidth =
        targetNode.measured?.width ??
        (targetNode.type === 'horizontalPerson' ? 260 : 132);
      const cardHeight =
        targetNode.measured?.height ??
        (targetNode.type === 'horizontalPerson' ? 44 : 196);

      reactFlow.setViewport(
        {
          x:
            containerWidth / 2 -
            (targetNode.position.x + cardWidth / 2) * zoomToUse,
          y:
            containerHeight / 2 -
            (targetNode.position.y + cardHeight / 2) * zoomToUse,
          zoom: zoomToUse,
        },
        { duration },
      );
      return true;
    },
    [containerRef, reactFlow],
  );

  // Smoothly focus newly added / searched person in viewport once its layout node is present
  const focusRequestRef = useRef<CanvasFocusRequest | null | undefined>(
    focusRequest,
  );
  useEffect(() => {
    focusRequestRef.current = focusRequest;
  }, [focusRequest]);

  const onInitialLocateSelfRef = useRef(onInitialLocateSelf);
  useEffect(() => {
    onInitialLocateSelfRef.current = onInitialLocateSelf;
  }, [onInitialLocateSelf]);

  // 进入/切换谱系、视角或方向时重置浮层菜单与视口状态机（ADR-0088 / ADR-0092）
  useEffect(() => {
    viewportControllerRef.current.enterViewport(viewportKey);
    setOpenMenuPersonId(null);
  }, [viewportControllerRef, viewportKey, setOpenMenuPersonId]);

  const hasSelfNodeInLayout = useMemo(
    () => hasPersonNode(nodes, selfBoundPersonId),
    [nodes, selfBoundPersonId],
  );

  useEffect(() => {
    const ctrl = viewportControllerRef.current;
    const getAction = (hasTargetSelfNode: boolean) =>
      ctrl.resolveInitialAction({
        hasPersons,
        pendingFocusNonce: focusRequestRef.current?.nonce ?? null,
        selfBoundPersonId,
        hasTargetSelfNode,
      });

    if (getAction(hasSelfNodeInLayout).type === 'skip') return;

    let rafId = 0;
    const timer = setTimeout(() => {
      rafId = requestAnimationFrame(() => {
        const liveAction = getAction(
          hasPersonNode(reactFlow.getNodes(), selfBoundPersonId),
        );
        if (liveAction.type === 'skip') return;

        if (liveAction.type === 'focus_self') {
          if (focusPersonInViewport(liveAction.personId, 350, liveAction.zoom)) {
            ctrl.markInitialActionApplied(liveAction);
            onInitialLocateSelfRef.current?.(liveAction.personId);
            return;
          }
        }
        resetViewportToFirstAncestor(350);
        ctrl.markInitialActionApplied({ type: 'reset_ancestor' });
      });
    }, 150);
    return () => {
      clearTimeout(timer);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [
    viewportControllerRef,
    viewportKey,
    hasPersons,
    selfBoundPersonId,
    hasSelfNodeInLayout,
    reactFlow,
    focusPersonInViewport,
    resetViewportToFirstAncestor,
  ]);

  useEffect(() => {
    const ctrl = viewportControllerRef.current;
    const hasTargetNode = Boolean(
      focusRequest && hasPersonNode(nodes, focusRequest.personId),
    );
    // ADR-0092：仅针对尚未消费的新 focusRequest.nonce 执行一次最小路径展开，
    // 防止用户后续手动折叠或切回五服视角时被旧 focusRequest 强制重展开。
    if (
      focusRequest &&
      !hasTargetNode &&
      lastRevealedFocusNonceRef.current !== focusRequest.nonce &&
      graphIndex.topology.personById.has(focusRequest.personId)
    ) {
      lastRevealedFocusNonceRef.current = focusRequest.nonce;
      setFoldState((prev) =>
        revealPersonByMinimalPath(
          graphIndex.topology,
          prev,
          focusRequest.personId,
        ),
      );
      return;
    }

    const resolution = ctrl.resolveExplicitFocus({
      focusRequest,
      hasTargetNode,
      collapsedNodeIds,
      graphIndex,
    });
    if (resolution.type !== 'focus_person') return;

    const rafId = requestAnimationFrame(() => {
      if (focusPersonInViewport(resolution.personId, 350)) {
        lastRevealedFocusNonceRef.current = resolution.nonce;
        ctrl.markExplicitFocusApplied(resolution.nonce);
      }
    });
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [
    viewportControllerRef,
    focusRequest,
    nodes,
    viewportKey,
    focusPersonInViewport,
    collapsedNodeIds,
    graphIndex,
    setFoldState,
  ]);

  useEffect(() => {
    if (resetNonce === 0) return;
    const rafId = requestAnimationFrame(() => {
      if (selfBoundPersonId && hasPersonNode(nodes, selfBoundPersonId)) {
        focusPersonInViewport(selfBoundPersonId, 350, 1);
      } else {
        resetViewportToFirstAncestor(350);
      }
    });
    return () => cancelAnimationFrame(rafId);
  }, [
    resetNonce,
    nodes,
    selfBoundPersonId,
    focusPersonInViewport,
    resetViewportToFirstAncestor,
  ]);
}
