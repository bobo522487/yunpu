import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ReactFlow,
  ReactFlowProvider,
  useNodesState,
  useEdgesState,
  addEdge,
  type Connection,
  type Edge,
  useReactFlow,
  useViewport,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { type LineageGraphIndex } from '../domain/lineageGraphIndex';
import { type PersonRecord } from '../types';
import { PersonNode } from './nodes/PersonNode';
import { UnionNode } from './nodes/UnionNode';
import { GenealogyEdge } from './edges/GenealogyEdge';
import { buildGenealogyGraph } from './utils/layoutBuilder';
import {
  computeTopologySignature,
  patchFlowNodesAttributes,
} from './utils/canvasGraphDiff';
import { type GenealogyFlowNode, type GenealogyFlowEdge } from './types';
import {
  CanvasToolbar,
  type LineageViewDirection,
} from './components/CanvasToolbar';

const nodeTypes = {
  person: PersonNode,
  union: UnionNode,
};

const edgeTypes = {
  genealogy: GenealogyEdge,
};

const MIN_ZOOM = 0.2;
const MAX_ZOOM = 2.8;

interface GenealogyCanvasProps {
  persons: PersonRecord[];
  graphIndex: LineageGraphIndex;
  selectedPersonId?: string | null;
  branchTitle?: string;
  clanSurname?: string;
  onSelectPerson?: (id: string | null) => void;
  onAddChild?: (fatherId: string, gender?: 'male' | 'female') => void;
  onAddSibling?: (refPersonId: string, gender?: 'male' | 'female') => void;
  onAddSpouse?: (personId: string) => void;
  onAddParent?: (personId: string) => void;
  onDeletePerson?: (id: string) => void;
  onAddPersonDirectly?: (
    person: Partial<PersonRecord>,
    position?: { x: number; y: number }
  ) => void;
  onUpdatePersonFather?: (childId: string, fatherId: string | null) => void;
}

interface CardTreeCanvasViewProps {
  persons: PersonRecord[];
  graphIndex: LineageGraphIndex;
  selectedPersonId?: string | null;
  clanSurname?: string;
  viewDirection: LineageViewDirection;
  onChangeViewDirection: (direction: LineageViewDirection) => void;
  onSelectPerson?: (id: string | null) => void;
  onAddChild?: (fatherId: string, gender?: 'male' | 'female') => void;
  onAddSibling?: (refPersonId: string, gender?: 'male' | 'female') => void;
  onAddSpouse?: (personId: string) => void;
  onAddParent?: (personId: string) => void;
  onDeletePerson?: (id: string) => void;
  onUpdatePersonFather?: (childId: string, fatherId: string | null) => void;
}

const CardTreeCanvasView: React.FC<CardTreeCanvasViewProps> = ({
  persons,
  graphIndex,
  selectedPersonId,
  clanSurname = '',
  viewDirection,
  onChangeViewDirection,
  onSelectPerson,
  onAddChild,
  onAddSibling,
  onAddSpouse,
  onAddParent,
  onDeletePerson,
  onUpdatePersonFather,
}) => {
  const reactFlow = useReactFlow();
  const { zoom } = useViewport();
  const [collapsedNodeIds, setCollapsedNodeIds] = useState<Set<string>>(
    new Set()
  );
  const [openMenuPersonId, setOpenMenuPersonId] = useState<string | null>(null);

  const handleToggleCollapse = useCallback((personId: string) => {
    setCollapsedNodeIds((prev) => {
      const next = new Set(prev);
      if (next.has(personId)) {
        next.delete(personId);
      } else {
        next.add(personId);
      }
      return next;
    });
  }, []);

  const callbacksRef = useRef({
    onSelectPerson,
    onAddChild,
    onAddSibling,
    onAddSpouse,
    onAddParent,
    onDeletePerson,
  });
  useEffect(() => {
    callbacksRef.current = {
      onSelectPerson,
      onAddChild,
      onAddSibling,
      onAddSpouse,
      onAddParent,
      onDeletePerson,
    };
  });

  const stableOnSelectPerson = useCallback(
    (id: string | null) => callbacksRef.current.onSelectPerson?.(id),
    []
  );
  const stableOnAddChild = useCallback(
    (fatherId: string, gender?: 'male' | 'female') =>
      callbacksRef.current.onAddChild?.(fatherId, gender),
    []
  );
  const stableOnAddSibling = useCallback(
    (refPersonId: string, gender?: 'male' | 'female') =>
      callbacksRef.current.onAddSibling?.(refPersonId, gender),
    []
  );
  const stableOnAddSpouse = useCallback(
    (personId: string) => callbacksRef.current.onAddSpouse?.(personId),
    []
  );
  const stableOnAddParent = useCallback(
    (personId: string) => callbacksRef.current.onAddParent?.(personId),
    []
  );
  const stableOnDeletePerson = useCallback(
    (id: string) => callbacksRef.current.onDeletePerson?.(id),
    []
  );

  const topologySignature = useMemo(
    () =>
      computeTopologySignature(
        persons,
        collapsedNodeIds,
        clanSurname,
        graphIndex
      ),
    [persons, collapsedNodeIds, clanSurname, graphIndex]
  );

  const buildGraphWithLatestCallbacks = useCallback(
    () =>
      buildGenealogyGraph(persons, {
        selectedPersonId,
        graphIndex,
        openMenuPersonId,
        clanSurname,
        collapsedNodeIds,
        onToggleCollapse: handleToggleCollapse,
        onToggleAddMenu: setOpenMenuPersonId,
        onSelectPerson: stableOnSelectPerson,
        onAddChild: stableOnAddChild,
        onAddSibling: stableOnAddSibling,
        onAddSpouse: stableOnAddSpouse,
        onAddParent: stableOnAddParent,
        onDeletePerson: stableOnDeletePerson,
      }),
    [
      persons,
      selectedPersonId,
      openMenuPersonId,
      clanSurname,
      collapsedNodeIds,
      graphIndex,
      handleToggleCollapse,
      stableOnSelectPerson,
      stableOnAddChild,
      stableOnAddSibling,
      stableOnAddSpouse,
      stableOnAddParent,
      stableOnDeletePerson,
    ]
  );

  const [initialGraph] = useState(() => buildGraphWithLatestCallbacks());

  const [nodes, setNodes, onNodesChange] =
    useNodesState<GenealogyFlowNode>(initialGraph.nodes);
  const [edges, setEdges, onEdgesChange] =
    useEdgesState<GenealogyFlowEdge>(initialGraph.edges);

  const prevTopologyRef = useRef<string>(topologySignature);
  const latestBuildRef = useRef(buildGraphWithLatestCallbacks);
  useEffect(() => {
    latestBuildRef.current = buildGraphWithLatestCallbacks;
  }, [buildGraphWithLatestCallbacks]);

  useEffect(() => {
    if (prevTopologyRef.current !== topologySignature) {
      prevTopologyRef.current = topologySignature;
      const next = latestBuildRef.current();
      setNodes(next.nodes);
      setEdges(next.edges);
      return;
    }

    setNodes((prev) =>
      patchFlowNodesAttributes(prev, {
        persons,
        graphIndex,
        selectedPersonId,
        openMenuPersonId,
        clanSurname,
      })
    );
  }, [
    topologySignature,
    persons,
    graphIndex,
    selectedPersonId,
    openMenuPersonId,
    clanSurname,
    setNodes,
    setEdges,
  ]);

  useEffect(() => {
    let rafId = 0;
    const timer = setTimeout(() => {
      rafId = requestAnimationFrame(() => {
        reactFlow.fitView({ padding: 0.15, duration: 400 });
      });
    }, 150);
    return () => {
      clearTimeout(timer);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [persons.length, reactFlow]);

  const handleResetView = useCallback(() => {
    reactFlow.fitView({ padding: 0.15, duration: 400 });
  }, [reactFlow]);

  const isValidConnection = useCallback(
    (connection: Connection | Edge) => {
      if (connection.source === connection.target) return false;
      const sourceNode = nodes.find((n) => n.id === connection.source);
      const targetNode = nodes.find((n) => n.id === connection.target);
      if (!sourceNode || !targetNode) return false;

      const sourceGen =
        (
          sourceNode.data as {
            person?: { generation?: number };
            generation?: number;
          }
        )?.person?.generation ||
        (sourceNode.data as { generation?: number })?.generation;
      const targetGen =
        (
          targetNode.data as {
            person?: { generation?: number };
            generation?: number;
          }
        )?.person?.generation ||
        (targetNode.data as { generation?: number })?.generation;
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
    <div className="w-full h-full relative border border-border">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        isValidConnection={isValidConnection}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onPaneClick={() => {
          setOpenMenuPersonId(null);
          onSelectPerson?.(null);
        }}
        minZoom={MIN_ZOOM}
        maxZoom={MAX_ZOOM}
        defaultViewport={{ x: 60, y: 60, zoom: 0.9 }}
        className="touch-none fs-card-tree-stage"
      />

      {/* 左下角统一谱系画布工具栏（ADR-0036） */}
      <div
        data-no-print="true"
        className="absolute bottom-3 left-3 z-30 pointer-events-none"
      >
        <div className="pointer-events-auto">
          <CanvasToolbar
            zoom={zoom}
            minZoom={MIN_ZOOM}
            maxZoom={MAX_ZOOM}
            viewDirection={viewDirection}
            onZoomIn={() => reactFlow.zoomIn({ duration: 150 })}
            onZoomOut={() => reactFlow.zoomOut({ duration: 150 })}
            onResetView={handleResetView}
            onPrint={() => window.print()}
            onChangeViewDirection={onChangeViewDirection}
          />
        </div>
      </div>
    </div>
  );
};

export const GenealogyCanvas: React.FC<GenealogyCanvasProps> = ({
  persons,
  graphIndex,
  selectedPersonId,
  clanSurname = '',
  onSelectPerson,
  onAddChild,
  onAddSibling,
  onAddSpouse,
  onAddParent,
  onDeletePerson,
  onUpdatePersonFather,
}) => {
  const [viewDirection, setViewDirection] =
    useState<LineageViewDirection>('vertical');

  return (
    <div className="w-full h-full relative overflow-hidden bg-lineage-canvas-bg text-foreground select-none">
      <ReactFlowProvider>
        <CardTreeCanvasView
          persons={persons}
          graphIndex={graphIndex}
          selectedPersonId={selectedPersonId}
          clanSurname={clanSurname}
          viewDirection={viewDirection}
          onChangeViewDirection={setViewDirection}
          onSelectPerson={onSelectPerson}
          onAddChild={onAddChild}
          onAddSibling={onAddSibling}
          onAddSpouse={onAddSpouse}
          onAddParent={onAddParent}
          onDeletePerson={onDeletePerson}
          onUpdatePersonFather={onUpdatePersonFather}
        />
      </ReactFlowProvider>
    </div>
  );
};
