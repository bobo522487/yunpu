import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ReactFlow,
  ReactFlowProvider,
  MiniMap,
  useNodesState,
  useEdgesState,
  addEdge,
  type Connection,
  type Edge,
  useReactFlow,
  useViewport,
  type Node,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import {
  Sparkles,
  RotateCcw,
  Map as MapIcon,
  Filter,
  Printer,
  Search,
  ChevronDown,
  X,
} from 'lucide-react'
import { type LineageGraphIndex } from '../domain/lineageGraphIndex'
import { type PersonRecord } from '../types'
import {
  buildDisplayPersonMap,
  filterLineageGraphIndex,
} from '../utils/lineageGraphView'
import { resolveMiniMapNodeColor } from '../utils/lineageTheme'
import { formatPersonAliases } from '../utils/personHelpers'
import { CanvasZoomBar } from './components/CanvasZoomBar'
import { GenealogyEdge } from './edges/GenealogyEdge'
import { PersonNode } from './nodes/PersonNode'
import { UnionNode } from './nodes/UnionNode'
import { type GenealogyFlowNode, type GenealogyFlowEdge } from './types'
import {
  computeTopologySignature,
  patchFlowNodesAttributes,
} from './utils/canvasGraphDiff'
import { layoutWithElk } from './utils/elkLayout'
import { buildGenealogyGraph } from './utils/layoutBuilder'

const nodeTypes = {
  person: PersonNode,
  union: UnionNode,
}

const edgeTypes = {
  genealogy: GenealogyEdge,
}

interface GenealogyCanvasProps {
  index: LineageGraphIndex
  selectedPersonId?: string | null
  branchTitle?: string
  clanSurname?: string
  onSelectPerson?: (id: string | null) => void
  onAddChild?: (fatherId: string, gender?: 'male' | 'female') => void
  onAddSibling?: (refPersonId: string, gender?: 'male' | 'female') => void
  onAddSpouse?: (personId: string) => void
  onAddParent?: (personId: string) => void
  onDeletePerson?: (id: string) => void
  onAddPersonDirectly?: (
    person: Partial<PersonRecord>,
    position?: { x: number; y: number }
  ) => void
  onUpdatePersonFather?: (childId: string, fatherId: string | null) => void
  maxGenerationFilter?: number
}

interface CardTreeCanvasViewProps {
  index: LineageGraphIndex
  filteredPersons: PersonRecord[]
  selectedPersonId?: string | null
  clanSurname?: string
  showMiniMap: boolean
  locateNonce: number
  resetNonce: number
  elkNonce: number
  onIsLayoutingChange: (layouting: boolean) => void
  onSelectPerson?: (id: string | null) => void
  onAddChild?: (fatherId: string, gender?: 'male' | 'female') => void
  onAddSibling?: (refPersonId: string, gender?: 'male' | 'female') => void
  onAddSpouse?: (personId: string) => void
  onAddParent?: (personId: string) => void
  onDeletePerson?: (id: string) => void
  onUpdatePersonFather?: (childId: string, fatherId: string | null) => void
  toolbar?: React.ReactNode
}

const CardTreeCanvasView: React.FC<CardTreeCanvasViewProps> = ({
  index,
  filteredPersons,
  selectedPersonId,
  clanSurname = '',
  showMiniMap,
  locateNonce,
  resetNonce,
  elkNonce,
  onIsLayoutingChange,
  onSelectPerson,
  onAddChild,
  onAddSibling,
  onAddSpouse,
  onAddParent,
  onDeletePerson,
  onUpdatePersonFather,
  toolbar,
}) => {
  const reactFlow = useReactFlow()
  const { zoom } = useViewport()
  const [collapsedNodeIds, setCollapsedNodeIds] = useState<Set<string>>(
    new Set()
  )
  const [openMenuPersonId, setOpenMenuPersonId] = useState<string | null>(null)

  const handleToggleCollapse = useCallback((personId: string) => {
    setCollapsedNodeIds((prev) => {
      const next = new Set(prev)
      if (next.has(personId)) {
        next.delete(personId)
      } else {
        next.add(personId)
      }
      return next
    })
  }, [])

  const callbacksRef = useRef({
    onSelectPerson,
    onAddChild,
    onAddSibling,
    onAddSpouse,
    onAddParent,
    onDeletePerson,
    onIsLayoutingChange,
  })
  useEffect(() => {
    callbacksRef.current = {
      onSelectPerson,
      onAddChild,
      onAddSibling,
      onAddSpouse,
      onAddParent,
      onDeletePerson,
      onIsLayoutingChange,
    }
  })

  const stableOnSelectPerson = useCallback(
    (id: string | null) => callbacksRef.current.onSelectPerson?.(id),
    []
  )
  const stableOnAddChild = useCallback(
    (fatherId: string, gender?: 'male' | 'female') =>
      callbacksRef.current.onAddChild?.(fatherId, gender),
    []
  )
  const stableOnAddSibling = useCallback(
    (refPersonId: string, gender?: 'male' | 'female') =>
      callbacksRef.current.onAddSibling?.(refPersonId, gender),
    []
  )
  const stableOnAddSpouse = useCallback(
    (personId: string) => callbacksRef.current.onAddSpouse?.(personId),
    []
  )
  const stableOnAddParent = useCallback(
    (personId: string) => callbacksRef.current.onAddParent?.(personId),
    []
  )
  const stableOnDeletePerson = useCallback(
    (id: string) => callbacksRef.current.onDeletePerson?.(id),
    []
  )

  const topologySignature = useMemo(
    () => computeTopologySignature(index, collapsedNodeIds, clanSurname),
    [index, collapsedNodeIds, clanSurname]
  )

  const buildGraphWithLatestCallbacks = useCallback(
    () =>
      buildGenealogyGraph(index, {
        selectedPersonId,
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
      index,
      selectedPersonId,
      openMenuPersonId,
      clanSurname,
      collapsedNodeIds,
      handleToggleCollapse,
      stableOnSelectPerson,
      stableOnAddChild,
      stableOnAddSibling,
      stableOnAddSpouse,
      stableOnAddParent,
      stableOnDeletePerson,
    ]
  )

  const [initialGraph] = useState(() => buildGraphWithLatestCallbacks())

  const [nodes, setNodes, onNodesChange] = useNodesState<GenealogyFlowNode>(
    initialGraph.nodes
  )
  const [edges, setEdges, onEdgesChange] = useEdgesState<GenealogyFlowEdge>(
    initialGraph.edges
  )

  const prevTopologyRef = useRef<string>(topologySignature)
  const latestBuildRef = useRef(buildGraphWithLatestCallbacks)
  useEffect(() => {
    latestBuildRef.current = buildGraphWithLatestCallbacks
  }, [buildGraphWithLatestCallbacks])

  useEffect(() => {
    if (prevTopologyRef.current !== topologySignature) {
      prevTopologyRef.current = topologySignature
      const next = latestBuildRef.current()
      setNodes(next.nodes)
      setEdges(next.edges)
      return
    }

    setNodes((prev) =>
      patchFlowNodesAttributes(prev, {
        index,
        selectedPersonId,
        openMenuPersonId,
        clanSurname,
      })
    )
  }, [
    topologySignature,
    index,
    selectedPersonId,
    openMenuPersonId,
    clanSurname,
    setNodes,
    setEdges,
  ])

  useEffect(() => {
    let rafId = 0
    const timer = setTimeout(() => {
      rafId = requestAnimationFrame(() => {
        reactFlow.fitView({ padding: 0.15, duration: 400 })
      })
    }, 150)
    return () => {
      clearTimeout(timer)
      if (rafId) cancelAnimationFrame(rafId)
    }
  }, [filteredPersons.length, resetNonce, reactFlow])

  useEffect(() => {
    if (locateNonce === 0 || !selectedPersonId) return
    const match = reactFlow.getNode(selectedPersonId)
    if (match) {
      reactFlow.setCenter(match.position.x, match.position.y, {
        duration: 600,
        zoom: 1.1,
      })
    }
  }, [locateNonce, selectedPersonId, reactFlow])

  useEffect(() => {
    if (elkNonce === 0) return
    const abortController = new AbortController()
    let fitViewTimer: ReturnType<typeof setTimeout> | null = null

    const run = async () => {
      callbacksRef.current.onIsLayoutingChange(true)
      try {
        const currentNodes = reactFlow.getNodes() as GenealogyFlowNode[]
        const currentEdges = reactFlow.getEdges() as GenealogyFlowEdge[]
        const layoutedNodes = await layoutWithElk(currentNodes, currentEdges, {
          signal: abortController.signal,
          index,
        })
        if (!abortController.signal.aborted) {
          setNodes(layoutedNodes)
          fitViewTimer = setTimeout(() => {
            if (!abortController.signal.aborted) {
              reactFlow.fitView({ padding: 0.15, duration: 500 })
            }
          }, 50)
        }
      } catch {
        // Ignore cancellation or auto-layout failures and keep existing positions
      } finally {
        if (!abortController.signal.aborted) {
          callbacksRef.current.onIsLayoutingChange(false)
        }
      }
    }
    run()
    return () => {
      abortController.abort()
      if (fitViewTimer !== null) {
        clearTimeout(fitViewTimer)
      }
    }
  }, [elkNonce, index, reactFlow, setNodes])

  const isValidConnection = useCallback(
    (connection: Connection | Edge) => {
      if (connection.source === connection.target) return false
      const sourceNode = nodes.find((n) => n.id === connection.source)
      const targetNode = nodes.find((n) => n.id === connection.target)
      if (!sourceNode || !targetNode) return false

      const sourceGen =
        (
          sourceNode.data as {
            person?: { generation?: number }
            generation?: number
          }
        )?.person?.generation ||
        (sourceNode.data as { generation?: number })?.generation
      const targetGen =
        (
          targetNode.data as {
            person?: { generation?: number }
            generation?: number
          }
        )?.person?.generation ||
        (targetNode.data as { generation?: number })?.generation
      if (sourceGen && targetGen) {
        return sourceGen < targetGen
      }
      return true
    },
    [nodes]
  )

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
      )
      if (connection.source && connection.target && onUpdatePersonFather) {
        onUpdatePersonFather(connection.target, connection.source)
      }
    },
    [setEdges, onUpdatePersonFather]
  )

  return (
    <div className='relative h-full w-full border border-border'>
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
          setOpenMenuPersonId(null)
          onSelectPerson?.(null)
        }}
        minZoom={0.2}
        maxZoom={2.8}
        defaultViewport={{ x: 60, y: 60, zoom: 0.9 }}
        className='fs-card-tree-stage touch-none'
      >
        {showMiniMap && (
          <MiniMap
            position='top-right'
            nodeColor={(node: Node) =>
              resolveMiniMapNodeColor(
                node as {
                  id: string
                  type?: string
                  data?: { person?: { generation?: number } }
                },
                selectedPersonId
              )
            }
            nodeStrokeWidth={2}
            className='!h-32 !w-44 !rounded-lg !border-border !bg-card/95 !shadow-[var(--shadow-card-hover)] !backdrop-blur'
          />
        )}
      </ReactFlow>

      {/* Top-Left Floating Toolbar (separated from Bottom-Left ZoomBar & Top-Right MiniMap) */}
      {toolbar && (
        <div
          data-no-print='true'
          className={`pointer-events-none absolute top-3 left-3 z-30 ${
            showMiniMap ? 'right-52' : 'right-3'
          }`}
        >
          <div className='pointer-events-auto inline-flex max-w-full'>
            {toolbar}
          </div>
        </div>
      )}

      {/* Bottom-Left Compact Zoom Controls */}
      <div
        data-no-print='true'
        className='pointer-events-none absolute bottom-3 left-3 z-30'
      >
        <div className='pointer-events-auto shrink-0'>
          <CanvasZoomBar
            zoom={zoom}
            minZoom={0.2}
            maxZoom={2.8}
            onZoomOut={() => reactFlow.zoomOut({ duration: 150 })}
            onZoomIn={() => reactFlow.zoomIn({ duration: 150 })}
            onResetZoom={() => reactFlow.zoomTo(1, { duration: 200 })}
          />
        </div>
      </div>
    </div>
  )
}

export const GenealogyCanvas: React.FC<GenealogyCanvasProps> = ({
  index,
  selectedPersonId,
  clanSurname = '',
  onSelectPerson,
  onAddChild,
  onAddSibling,
  onAddSpouse,
  onAddParent,
  onDeletePerson,
  onUpdatePersonFather,
  maxGenerationFilter = 99,
}) => {
  const [showMiniMap, setShowMiniMap] = useState(false)
  const [activeGenFilter, setActiveGenFilter] =
    useState<number>(maxGenerationFilter)
  const [isLayouting, setIsLayouting] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [locateNonce, setLocateNonce] = useState(0)
  const [resetNonce, setResetNonce] = useState(0)
  const [elkNonce, setElkNonce] = useState(0)

  const displayById = useMemo(() => buildDisplayPersonMap(index), [index])
  const persons = useMemo(
    () =>
      index.persons
        .map((person) => displayById.get(person.id))
        .filter((person): person is PersonRecord => Boolean(person)),
    [index, displayById]
  )

  const filteredPersons = useMemo(() => {
    return persons.filter((p) => (p.generation || 1) <= activeGenFilter)
  }, [persons, activeGenFilter])

  const filteredIndex = useMemo(
    () =>
      filterLineageGraphIndex(
        index,
        new Set(filteredPersons.map((person) => person.id))
      ),
    [index, filteredPersons]
  )

  const handleSearchLocate = (query: string) => {
    setSearchQuery(query)
    const q = query.trim().toLowerCase()
    if (!q) return
    const match = filteredPersons.find((p) => {
      const hasParents = (index.parentsByChild.get(p.id)?.length ?? 0) > 0
      const hasSpouse = (index.spousesByPerson.get(p.id)?.length ?? 0) > 0
      const surname =
        p.surname?.trim() || (hasSpouse && !hasParents ? '' : clanSurname)
      const fullName =
        surname && !p.name.startsWith(surname) ? `${surname}${p.name}` : p.name
      return (
        p.name.toLowerCase().includes(q) ||
        fullName.toLowerCase().includes(q) ||
        formatPersonAliases(p).toLowerCase().includes(q)
      )
    })
    if (match) {
      onSelectPerson?.(match.id)
      setLocateNonce((n) => n + 1)
    }
  }

  const maxGen = Math.max(...persons.map((p) => p.generation || 1), 1)

  const floatingToolbar = (
    <div
      data-no-print='true'
      className='flex flex-wrap items-center gap-1 rounded-lg border border-border bg-card/95 p-1 shadow-[var(--shadow-card-hover)] backdrop-blur-md'
    >
      {/* Quick Search */}
      <div className='relative w-40 md:w-48'>
        <Search
          className='pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground'
          size={13}
        />
        <input
          type='text'
          placeholder='搜姓名或字号定位...'
          value={searchQuery}
          onChange={(e) => handleSearchLocate(e.target.value)}
          className='h-8 w-full rounded-md border border-border bg-[var(--surface-subtle)] py-1 pr-7 pl-8 text-[13px] text-foreground transition-all duration-150 outline-none placeholder:text-placeholder focus:border-primary focus:bg-card focus:shadow-[var(--shadow-focus-halo)] focus:ring-1 focus:ring-primary'
        />
        {searchQuery && (
          <button
            type='button'
            onClick={() => setSearchQuery('')}
            aria-label='清空搜索'
            className='absolute top-1/2 right-1.5 flex h-5 w-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground'
          >
            <X size={12} />
          </button>
        )}
      </div>

      <span
        aria-hidden='true'
        className='mx-0.5 hidden h-4 w-px shrink-0 bg-border sm:block'
      />

      {/* Contextual Tools & Generation Filter */}
      <div className='flex items-center gap-1'>
        <button
          type='button'
          onClick={() => setElkNonce((n) => n + 1)}
          disabled={isLayouting}
          className='flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-primary/25 bg-[var(--surface-active)] px-2.5 text-[13px] font-semibold whitespace-nowrap text-primary transition-colors hover:bg-primary/15 disabled:opacity-50'
        >
          <Sparkles size={13} className={isLayouting ? 'animate-spin' : ''} />
          <span>{isLayouting ? '排版中' : 'ELK排版'}</span>
        </button>

        {/* Generation Range Filter */}
        <div className='relative flex h-8 items-center rounded-md px-2 transition-colors hover:bg-[var(--surface-hover)]'>
          <Filter size={13} className='mr-1.5 shrink-0 text-primary' />
          <select
            aria-label='世代范围筛选'
            value={activeGenFilter}
            onChange={(e) => setActiveGenFilter(Number(e.target.value))}
            className='cursor-pointer appearance-none border-none bg-transparent pr-4 text-[13px] font-medium text-foreground tabular-nums outline-none'
          >
            <option value={99} className='bg-card text-foreground'>
              全部世代 ({maxGen}世)
            </option>
            {Array.from({ length: maxGen }, (_, i) => i + 1).map((g) => (
              <option key={g} value={g} className='bg-card text-foreground'>
                前 {g} 世
              </option>
            ))}
          </select>
          <ChevronDown
            size={13}
            aria-hidden='true'
            className='pointer-events-none absolute top-1/2 right-1.5 -translate-y-1/2 text-muted-foreground'
          />
        </div>

        <span
          aria-hidden='true'
          className='mx-0.5 h-4 w-px shrink-0 bg-border'
        />

        {/* Fit / Reset View */}
        <button
          type='button'
          onClick={() => setResetNonce((n) => n + 1)}
          className='flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium whitespace-nowrap text-muted-foreground transition-colors hover:bg-[var(--surface-active)] hover:text-primary'
          title='居中重置视图'
        >
          <RotateCcw size={13} />
          <span>居中</span>
        </button>

        {/* Print / Export */}
        <button
          type='button'
          onClick={() => window.print()}
          className='flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-[var(--surface-active)] hover:text-primary'
          title='打印谱系图'
          aria-label='打印谱系图'
        >
          <Printer size={14} />
        </button>

        {/* Toggle MiniMap */}
        <button
          type='button'
          onClick={() => setShowMiniMap(!showMiniMap)}
          className={`flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors ${
            showMiniMap
              ? 'bg-[var(--surface-active)] text-primary'
              : 'text-muted-foreground hover:bg-[var(--surface-active)] hover:text-primary'
          }`}
          title='切换小地图'
          aria-label='切换小地图'
        >
          <MapIcon size={14} />
        </button>
      </div>
    </div>
  )

  return (
    <div className='relative h-full w-full overflow-hidden bg-lineage-canvas-bg text-foreground select-none'>
      <ReactFlowProvider>
        <CardTreeCanvasView
          index={filteredIndex}
          filteredPersons={filteredPersons}
          selectedPersonId={selectedPersonId}
          clanSurname={clanSurname}
          showMiniMap={showMiniMap}
          locateNonce={locateNonce}
          resetNonce={resetNonce}
          elkNonce={elkNonce}
          onIsLayoutingChange={setIsLayouting}
          onSelectPerson={onSelectPerson}
          onAddChild={onAddChild}
          onAddSibling={onAddSibling}
          onAddSpouse={onAddSpouse}
          onAddParent={onAddParent}
          onDeletePerson={onDeletePerson}
          onUpdatePersonFather={onUpdatePersonFather}
          toolbar={floatingToolbar}
        />
      </ReactFlowProvider>
    </div>
  )
}

export default GenealogyCanvas
