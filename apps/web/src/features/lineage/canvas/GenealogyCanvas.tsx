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
import {
  type CanvasFocusRequest,
  useCanvasViewportActions,
} from './useCanvasViewportActions';

export type { CanvasFocusRequest };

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
  onPreviewTypeset?: () => void;
  onDownloadPdf?: () => void;
  pdfExporting?: boolean;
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
  onPreviewTypeset,
  onDownloadPdf,
  pdfExporting = false,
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

  useCanvasViewportActions({
    containerRef,
    viewportControllerRef,
    viewportKey,
    viewDirection,
    hasPersons: persons.length > 0,
    selfBoundPersonId,
    focusRequest,
    onInitialLocateSelf,
    nodes,
    collapsedNodeIds,
    graphIndex,
    resetNonce,
    setFoldState,
    setOpenMenuPersonId,
  });

  const handleResetView = useCallback(() => {
    markUserInteracted();
    setFoldState(
      computeInitialFoldState(graphIndex.topology, selfBoundPersonId),
    );
    setResetNonce((n) => n + 1);
  }, [markUserInteracted, graphIndex.topology, selfBoundPersonId]);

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
            onPreviewTypeset={onPreviewTypeset}
            onDownloadPdf={onDownloadPdf}
            pdfExporting={pdfExporting}
            onPrint={readOnly || onDownloadPdf ? undefined : () => window.print()}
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
