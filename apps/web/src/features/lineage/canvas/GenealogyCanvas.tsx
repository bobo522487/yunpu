import { SelfBoundPersonContext } from './SelfBoundPersonContext';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  addEdge,
  type Connection,
  type Edge,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  useViewport,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  computeFullPreset,
  computeInitialFoldState,
  expandUpwardOneGeneration,
  revealPersonByMinimalPath,
  type ProgressiveFoldState,
} from '@yunpu/genealogy-core';
import {
  type LineageGraphIndex,
} from '../domain/lineageGraphIndex';
import type { PersonDto } from '../api';
import { getPersonGeneration } from '../utils/personDisplay';
import {
  CanvasToolbar,
  type LineageViewDirection,
} from './components/CanvasToolbar';
import { GenerationRuler } from './components/GenerationRuler';
import { GenealogyEdge } from './edges/GenealogyEdge';
import { HorizontalActionNode } from './nodes/HorizontalActionNode';
import { HorizontalCollapseNode } from './nodes/HorizontalCollapseNode';
import { HorizontalPersonNode } from './nodes/HorizontalPersonNode';
import { PersonNode } from './nodes/PersonNode';
import { type GenealogyFlowEdge, type GenealogyFlowNode } from './types';
import {
  applyLineageHighlight,
  buildCanvasGraph,
  type CanvasActions,
  computeCanvasSignature,
  patchCanvasNodes,
} from './utils/canvasLayoutEngine';
import { createLineageViewportController } from './utils/initialViewport';

const nodeTypes = {
  person: PersonNode,
  horizontalPerson: HorizontalPersonNode,
  horizontalAction: HorizontalActionNode,
  horizontalCollapse: HorizontalCollapseNode,
};

const edgeTypes = {
  genealogy: GenealogyEdge,
};

const MIN_ZOOM = 0.2;
const MAX_ZOOM = 2;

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
const VIEW_DIRECTION_STORAGE_KEY = 'yunpu:lineage-view-direction';

function readStoredViewDirection(): LineageViewDirection {
  try {
    const raw = window.localStorage.getItem(VIEW_DIRECTION_STORAGE_KEY);
    return raw === 'vertical' ? 'vertical' : 'horizontal';
  } catch {
    return 'horizontal';
  }
}

function writeStoredViewDirection(direction: LineageViewDirection): void {
  try {
    window.localStorage.setItem(VIEW_DIRECTION_STORAGE_KEY, direction);
  } catch {
    // 忽略无痕模式或存储受限错误
  }
}

export interface CanvasFocusRequest {
  personId: string;
  nonce: number;
}

interface GenealogyCanvasProps {
  projectId?: string;
  chartKey?: string;
  persons: PersonDto[];
  graphIndex: LineageGraphIndex;
  selectedPersonId?: string | null;
  focusRequest?: CanvasFocusRequest | null;
  clanSurname?: string;
  selfBoundPersonId?: string | null;
  onLocateMe?: () => void;
  onInitialLocateSelf?: (personId: string) => void;
  onSearchPersons?: (query: string) => PersonDto[];
  onAsyncSearchPersons?: (query: string) => Promise<PersonDto[]>;
  onSelectSearchResult?: (person: PersonDto) => void;
  onSelectPerson?: (id: string | null) => void;
  onAddChild?: (fatherId: string, gender?: 'male' | 'female') => void;
  onAddSibling?: (refPersonId: string, gender?: 'male' | 'female') => void;
  onAddSpouse?: (personId: string) => void;
  onAddParent?: (personId: string) => void;
  onDeletePerson?: (id: string) => void;
  onUpdatePersonFather?: (childId: string, fatherId: string | null) => void;
  readOnly?: boolean;
}

interface CardTreeCanvasViewProps extends GenealogyCanvasProps {
  viewDirection: LineageViewDirection;
  onChangeViewDirection: (direction: LineageViewDirection) => void;
}

const CardTreeCanvasView: React.FC<CardTreeCanvasViewProps> = ({
  projectId,
  chartKey = '',
  persons,
  graphIndex,
  selectedPersonId,
  focusRequest,
  clanSurname = '',
  selfBoundPersonId = null,
  onLocateMe,
  onInitialLocateSelf,
  onSearchPersons,
  onAsyncSearchPersons,
  onSelectSearchResult,
  viewDirection,
  onChangeViewDirection,
  onSelectPerson,
  onAddChild,
  onAddSibling,
  onAddSpouse,
  onAddParent,
  onDeletePerson,
  onUpdatePersonFather,
  readOnly = false,
}) => {
  const reactFlow = useReactFlow();
  const { zoom } = useViewport();
  const [foldState, setFoldState] = useState<ProgressiveFoldState>(() =>
    computeInitialFoldState(graphIndex.topology, selfBoundPersonId),
  );
  const collapsedNodeIds = foldState.collapsedPersonIds;
  const visibleRootId = foldState.visibleRootId;
  const [openMenuPersonId, setOpenMenuPersonId] = useState<string | null>(null);

  // ADR-0092 / ADR-0093：当切换谱系图、图谱首次就绪或本人绑定态变化时，0ms 本地重算初始折叠预设
  const foldPresetSyncRef = useRef<{
    chartKey: string;
    hasPersons: boolean;
    selfBoundPersonId: string | null;
  }>({
    chartKey,
    hasPersons: persons.length > 0,
    selfBoundPersonId,
  });

  useEffect(() => {
    const hasData = persons.length > 0;
    const prev = foldPresetSyncRef.current;
    const changed =
      prev.chartKey !== chartKey ||
      (!prev.hasPersons && hasData) ||
      prev.selfBoundPersonId !== selfBoundPersonId;
    if (!changed) return;

    foldPresetSyncRef.current = {
      chartKey,
      hasPersons: hasData,
      selfBoundPersonId,
    };

    if (!hasData) {
      setFoldState({
        visibleRootId: null,
        collapsedPersonIds: new Set(),
        preset: selfBoundPersonId ? 'wufu' : 'full',
      });
      return;
    }

    setFoldState(
      computeInitialFoldState(graphIndex.topology, selfBoundPersonId),
    );
  }, [chartKey, persons.length, selfBoundPersonId, graphIndex.topology]);

  const handleToggleCollapse = useCallback((personId: string) => {
    setFoldState((prev) => {
      const next = new Set(prev.collapsedPersonIds);
      if (next.has(personId)) {
        next.delete(personId);
      } else {
        next.add(personId);
      }
      return {
        visibleRootId: prev.visibleRootId,
        collapsedPersonIds: next,
        preset: 'custom',
      };
    });
  }, []);

  const handleExpandUpward = useCallback(() => {
    setFoldState((prev) =>
      expandUpwardOneGeneration(graphIndex.topology, prev),
    );
  }, [graphIndex.topology]);

  const viewportKey = `${chartKey}::${viewDirection}`;
  const lastRevealedFocusNonceRef = useRef<number | null>(null);
  const viewportControllerRef = useRef(
    createLineageViewportController(viewportKey),
  );
  const markUserInteracted = useCallback(() => {
    viewportControllerRef.current.markUserInteracted();
  }, []);

  const handleSelectPersonFromNode = useCallback(
    (id: string | null) => {
      markUserInteracted();
      onSelectPerson?.(id);
    },
    [markUserInteracted, onSelectPerson],
  );

  // 单一回调引用，避免为每个回调维护独立的 stableOn* useCallback
  const actionsRef = useRef<CanvasActions>({
    onSelectPerson: handleSelectPersonFromNode,
    onAddChild,
    onAddSibling,
    onAddSpouse,
    onAddParent,
    onDeletePerson,
    onToggleCollapse: handleToggleCollapse,
    onExpandUpward: handleExpandUpward,
    onToggleAddMenu: setOpenMenuPersonId,
  });
  useEffect(() => {
    actionsRef.current = {
      onSelectPerson: handleSelectPersonFromNode,
      onAddChild,
      onAddSibling,
      onAddSpouse,
      onAddParent,
      onDeletePerson,
      onToggleCollapse: handleToggleCollapse,
      onExpandUpward: handleExpandUpward,
      onToggleAddMenu: setOpenMenuPersonId,
    };
  }, [
    handleSelectPersonFromNode,
    onAddChild,
    onAddSibling,
    onAddSpouse,
    onAddParent,
    onDeletePerson,
    handleToggleCollapse,
    handleExpandUpward,
  ]);

  const stableActions = useMemo<CanvasActions>(
    () => ({
      onSelectPerson: (id) => actionsRef.current.onSelectPerson?.(id),
      onAddChild: (fatherId, gender) =>
        actionsRef.current.onAddChild?.(fatherId, gender),
      onAddSibling: (refPersonId, gender) =>
        actionsRef.current.onAddSibling?.(refPersonId, gender),
      onAddSpouse: (personId) => actionsRef.current.onAddSpouse?.(personId),
      onAddParent: (personId) => actionsRef.current.onAddParent?.(personId),
      onDeletePerson: (id) => actionsRef.current.onDeletePerson?.(id),
      onToggleCollapse: (personId) =>
        actionsRef.current.onToggleCollapse?.(personId),
      onExpandUpward: () => actionsRef.current.onExpandUpward?.(),
      onToggleAddMenu: (personId) =>
        actionsRef.current.onToggleAddMenu?.(personId),
    }),
    []
  );

  const topologySignature = useMemo(
    () =>
      computeCanvasSignature(persons, {
        viewDirection,
        collapsedNodeIds,
        visibleRootId,
        selectedPersonId,
        clanSurname,
        graphIndex,
        readOnly,
      }),
    [
      viewDirection,
      selectedPersonId,
      persons,
      collapsedNodeIds,
      visibleRootId,
      clanSurname,
      graphIndex,
      readOnly,
    ]
  );

  const buildGraphWithLatestCallbacks = useCallback(
    () =>
      buildCanvasGraph(persons, {
        projectId,
        viewDirection,
        selectedPersonId,
        graphIndex,
        openMenuPersonId,
        clanSurname,
        collapsedNodeIds,
        visibleRootId,
        actions: stableActions,
        readOnly,
      }),
    [
      projectId,
      viewDirection,
      persons,
      selectedPersonId,
      openMenuPersonId,
      clanSurname,
      collapsedNodeIds,
      visibleRootId,
      graphIndex,
      stableActions,
      readOnly,
    ]
  );

  const [initialGraph] = useState(() => buildGraphWithLatestCallbacks());
  const [minGeneration, setMinGeneration] = useState(
    () => initialGraph.minGeneration
  );
  const [maxGeneration, setMaxGeneration] = useState(
    () => initialGraph.maxGeneration
  );

  const [nodes, setNodes, onNodesChange] =
    useNodesState<GenealogyFlowNode>(initialGraph.nodes);
  const [edges, setEdges, onEdgesChange] =
    useEdgesState<GenealogyFlowEdge>(initialGraph.edges);

  const [resetNonce, setResetNonce] = useState(0);
  const prevTopologyRef = useRef<string>(topologySignature);
  const prevResetNonceRef = useRef<number>(0);
  const latestBuildRef = useRef(buildGraphWithLatestCallbacks);
  useEffect(() => {
    latestBuildRef.current = buildGraphWithLatestCallbacks;
  }, [buildGraphWithLatestCallbacks]);

  useEffect(() => {
    if (
      prevTopologyRef.current !== topologySignature ||
      prevResetNonceRef.current !== resetNonce
    ) {
      prevTopologyRef.current = topologySignature;
      prevResetNonceRef.current = resetNonce;
      const next = latestBuildRef.current();
      setNodes(next.nodes);
      setEdges(next.edges);
      setMinGeneration(next.minGeneration);
      setMaxGeneration(next.maxGeneration);
      return;
    }

    setNodes((prev) =>
      patchCanvasNodes(prev, {
        projectId,
        persons,
        graphIndex,
        selectedPersonId,
        openMenuPersonId,
        clanSurname,
      })
    );
  }, [
    topologySignature,
    resetNonce,
    projectId,
    persons,
    graphIndex,
    selectedPersonId,
    openMenuPersonId,
    clanSurname,
    setNodes,
    setEdges,
  ]);

  const containerRef = useRef<HTMLDivElement>(null);

  const resetViewportToFirstAncestor = useCallback(
    (duration = 350) => {
      const targetZoom = 1;
      const currentNodes = reactFlow.getNodes();

      if (viewDirection === 'horizontal') {
        const rootNode =
          currentNodes.find(
            (n) =>
              n.type === 'horizontalPerson' &&
              Boolean((n.data as { isFirstAncestor?: boolean })?.isFirstAncestor)
          ) ?? currentNodes.find((n) => n.type === 'horizontalPerson');

        if (rootNode) {
          reactFlow.setViewport(
            {
              x: 64 - rootNode.position.x * targetZoom,
              y: 80 - rootNode.position.y * targetZoom,
              zoom: targetZoom,
            },
            { duration }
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
            Boolean((n.data as { isFirstAncestor?: boolean })?.isFirstAncestor)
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
          { duration }
        );
        return;
      }

      reactFlow.setViewport({ x: 64, y: 56, zoom: targetZoom }, { duration });
    },
    [reactFlow, viewDirection]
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
    [reactFlow],
  );

  // Smoothly focus newly added / searched person in viewport once its layout node is present
  const focusRequestRef = useRef<CanvasFocusRequest | null | undefined>(focusRequest);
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
  }, [viewportKey]);

  const hasPersons = persons.length > 0;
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
    focusRequest,
    nodes,
    viewportKey,
    focusPersonInViewport,
    collapsedNodeIds,
    graphIndex,
  ]);

  const handleResetView = useCallback(() => {
    markUserInteracted();
    setFoldState(
      computeInitialFoldState(graphIndex.topology, selfBoundPersonId),
    );
    setResetNonce((n) => n + 1);
  }, [markUserInteracted, graphIndex.topology, selfBoundPersonId]);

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

  const handleExpandAll = useCallback(() => {
    markUserInteracted();
    setFoldState(
      computeFullPreset(graphIndex.topology, { expandAll: true }),
    );
  }, [markUserInteracted, graphIndex.topology]);

  const activeGeneration = useMemo(() => {
    if (!selectedPersonId) return null;
    if (viewDirection === 'horizontal') {
      const renderedNode = nodes.find(
        (n) => n.type === 'horizontalPerson' && n.id === selectedPersonId
      );
      if (renderedNode && renderedNode.type === 'horizontalPerson') {
        return renderedNode.data.generation;
      }
    }
    const target = persons.find((p) => p.id === selectedPersonId);
    return target ? getPersonGeneration(target.id, graphIndex) : null;
  }, [nodes, persons, selectedPersonId, viewDirection, graphIndex]);

  const { nodes: displayNodes, edges: displayEdges } = useMemo(
    () => applyLineageHighlight(nodes, edges, selectedPersonId, graphIndex),
    [nodes, edges, selectedPersonId, graphIndex]
  );

  const isValidConnection = useCallback(
    (connection: Connection | Edge) => {
      if (connection.source === connection.target) return false;
      const sourceNode = nodes.find((n) => n.id === connection.source);
      const targetNode = nodes.find((n) => n.id === connection.target);
      if (!sourceNode || !targetNode) return false;

      const sourceGen = (sourceNode.data as { generation?: number })?.generation;
      const targetGen = (targetNode.data as { generation?: number })?.generation;
      if (sourceGen && targetGen) {
        return sourceGen < targetGen;
      }
      return true;
    },
    [nodes]
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      setEdges((eds) =>
        addEdge(
          {
            ...connection,
            type: 'genealogy',
            data: { relationship: 'bloodline' },
          },
          eds
        )
      );
      if (connection.source && connection.target && onUpdatePersonFather) {
        onUpdatePersonFather(connection.target, connection.source);
      }
    },
    [setEdges, onUpdatePersonFather]
  );

  return (
    <div ref={containerRef} className="w-full h-full relative border border-border">
      {/* 统一世次悬浮标尺（横向顶部跟随 / 竖向左侧跟随） */}
      {nodes.length > 0 && (
        <GenerationRuler
          direction={viewDirection}
          minGeneration={minGeneration}
          maxGeneration={maxGeneration}
          activeGeneration={activeGeneration}
        />
      )}

      <ReactFlow
        nodes={displayNodes}
        edges={displayEdges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        nodesDraggable={false}
        nodesConnectable={!readOnly}
        onConnect={readOnly ? undefined : onConnect}
        isValidConnection={isValidConnection}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onMoveStart={(event) => {
          if (event) markUserInteracted();
        }}
        onPaneClick={() => {
          setOpenMenuPersonId(null);
          onSelectPerson?.(null);
        }}
        minZoom={MIN_ZOOM}
        maxZoom={MAX_ZOOM}
        defaultViewport={{ x: 64, y: 80, zoom: 1 }}
        onlyRenderVisibleElements
        className="touch-none fs-card-tree-stage"
      />

      {/* 左下角统一谱系画布工具栏（ADR-0036 / ADR-0037） */}
      <div className="absolute bottom-3 left-3 z-30 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-2">
          <CanvasToolbar
            zoom={zoom}
            minZoom={MIN_ZOOM}
            maxZoom={MAX_ZOOM}
            viewDirection={viewDirection}
            onExpandAll={persons.length > 0 ? handleExpandAll : undefined}
            onZoomIn={() => {
              markUserInteracted();
              reactFlow.zoomIn({ duration: 150 });
            }}
            onZoomOut={() => {
              markUserInteracted();
              reactFlow.zoomOut({ duration: 150 });
            }}
            onZoomReset={() => {
              markUserInteracted();
              reactFlow.zoomTo(1, { duration: 150 });
            }}
            onResetView={handleResetView}
            onLocateMe={onLocateMe}
            onPrint={readOnly ? undefined : () => window.print()}
            onSearchPersons={onSearchPersons}
            onAsyncSearchPersons={onAsyncSearchPersons}
            onSelectSearchResult={onSelectSearchResult}
            onChangeViewDirection={onChangeViewDirection}
          />
        </div>
      </div>
    </div>
  );
};

export const GenealogyCanvas: React.FC<GenealogyCanvasProps> = (props) => {
  const [viewDirection, setViewDirection] = useState<LineageViewDirection>(() =>
    readStoredViewDirection()
  );

  const handleChangeViewDirection = useCallback(
    (next: LineageViewDirection) => {
      setViewDirection(next);
      writeStoredViewDirection(next);
    },
    []
  );

  return (
    <div className="w-full h-full relative overflow-hidden bg-lineage-canvas-bg text-foreground select-none">
      <SelfBoundPersonContext.Provider value={props.selfBoundPersonId ?? null}>
        <ReactFlowProvider>
          <CardTreeCanvasView
            {...props}
            viewDirection={viewDirection}
            onChangeViewDirection={handleChangeViewDirection}
          />
        </ReactFlowProvider>
      </SelfBoundPersonContext.Provider>
    </div>
  );
};
