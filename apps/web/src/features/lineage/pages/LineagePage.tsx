import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { resolveProjectCapabilities } from '@yunpu/shared'
import { GitFork, LibraryBig, QrCode, RefreshCw, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { WorkspaceFrame } from '@/components/layout/workspace-frame'
import { findItemDeep } from '../../../components/common/Tree/utilities'
import { useActiveProject } from '../../../hooks/useActiveProject'
import { useResizable } from '../../../hooks/useResizable'
import { errorMessage } from '../../../lib/api'
import {
  findFirstChartId,
  type LineageChartMeta,
  makeChartStorageKey,
  resolveChartSurname,
  useLineageStore,
} from '../../../store/useLineageStore'
import { AdminBindMemberToPersonModal } from '../../person-binding/AdminBindMemberToPersonModal'
import {
  RequestPersonBindingModal,
  type RequestPersonBindingTarget,
} from '../../person-binding/RequestPersonBindingModal'
import {
  useMyPersonBinding,
  usePersonBindingMutations,
} from '../../person-binding/useMyPersonBinding'
import { LineageEditorModal } from '../../project/components/LineageEditorModal'
import { createLineageRequest, type PersonDto } from '../api'
import {
  GenealogyCanvas,
  type CanvasFocusRequest,
} from '../canvas/GenealogyCanvas'
import { AddRelativeModal } from '../components/AddRelativeModal'
import { PersonDetailPanel } from '../components/PersonDetailPanel'
import {
  type AddRelativeContext,
  type AddRelativeSubmitPayload,
  buildAddChildContext,
  buildAddParentContext,
  buildAddSiblingContext,
  buildAddSpouseContext,
} from '../domain/addRelativeForm'
import { computeKinshipTitle } from '../domain/kinship'
import { directoryToTreeItems } from '../domain/lineageDtoAdapters'
import { useLineageSession } from '../hooks/useLineageSession'
import {
  invalidateLineageDirectory,
  useLineageDirectoryQuery,
} from '../queries'

const EMPTY_COLLAPSED: Record<string, boolean> = {}

const LineagePage: React.FC = () => {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const {
    projectId: activeProjectId,
    project: activeProject,
    surname: projectSurname,
    canWrite,
  } = useActiveProject()

  const selectedNodeIdByProject = useLineageStore(
    (s) => s.selectedNodeIdByProject
  )
  const selectedPersonIdByChart = useLineageStore(
    (s) => s.selectedPersonIdByChart
  )
  const collapsedFolders = useLineageStore(
    (s) => s.collapsedFoldersByProject[activeProjectId] ?? EMPTY_COLLAPSED
  )
  const selectNode = useLineageStore((s) => s.selectNode)
  const selectPersonStore = useLineageStore((s) => s.selectPerson)

  const [isCreateLineageOpen, setIsCreateLineageOpen] = useState(false)
  const [createSaving, setCreateSaving] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  const [dismissedStarterTips, setDismissedStarterTips] = useState<
    Record<string, boolean>
  >({})

  const { width: inspectorWidth, startResizing } = useResizable({
    initialWidth: 320,
    minWidth: 312,
    maxWidth: 440,
    edge: 'right',
  })

  const directoryQuery = useLineageDirectoryQuery(activeProjectId)

  const lineageTree = useMemo(
    () =>
      directoryToTreeItems(
        directoryQuery.data?.folders ?? [],
        directoryQuery.data?.lineages ?? [],
        collapsedFolders
      ),
    [directoryQuery.data, collapsedFolders]
  )

  const defaultChartId = useMemo(
    () => findFirstChartId(lineageTree) || String(lineageTree[0]?.id || ''),
    [lineageTree]
  )

  const selectedLineageId =
    selectedNodeIdByProject[activeProjectId] ?? defaultChartId

  const selectedLineageNode = useMemo(() => {
    const candidate = selectedLineageId
      ? findItemDeep(lineageTree, selectedLineageId)
      : null
    if (candidate && candidate.type !== 'folder') return candidate
    return defaultChartId
      ? findItemDeep(lineageTree, defaultChartId)
      : undefined
  }, [lineageTree, selectedLineageId, defaultChartId])

  const chartId = selectedLineageNode ? String(selectedLineageNode.id) : ''
  const chartStorageKey = makeChartStorageKey(activeProjectId, chartId)

  const activeLineage = useMemo(
    () =>
      directoryQuery.data?.lineages.find((item) => item.id === chartId) ?? null,
    [directoryQuery.data, chartId]
  )

  const selectedPersonId = selectedPersonIdByChart[chartStorageKey] ?? null

  const effectiveSurname = useMemo(
    () => resolveChartSurname(selectedLineageNode, projectSurname),
    [selectedLineageNode, projectSurname]
  )

  const myBindingQuery = useMyPersonBinding(activeProjectId)
  const { selfBindMutation, requestBindMutation, withdrawRequestMutation } =
    usePersonBindingMutations(activeProjectId)
  const myBoundPerson =
    myBindingQuery.data?.boundPerson ?? activeProject?.myBoundPerson ?? null
  const myPendingBindRequest = myBindingQuery.data?.pendingRequest ?? null
  const boundPersonIdsSet = useMemo(
    () => new Set(myBindingQuery.data?.boundPersonIds ?? []),
    [myBindingQuery.data?.boundPersonIds]
  )
  const [adminBindPersonTarget, setAdminBindPersonTarget] = useState<{
    id: string
    name: string
  } | null>(null)
  const [requestBindTarget, setRequestBindTarget] =
    useState<RequestPersonBindingTarget | null>(null)
  const selfBoundPersonId = myBoundPerson?.personId ?? null
  const isBoundInCurrentChart = Boolean(
    myBoundPerson && chartId && myBoundPerson.lineageId === chartId
  )
  const wufuRootPersonId = isBoundInCurrentChart ? selfBoundPersonId : null
  const effectiveSelectedPersonId =
    !activeProjectId || !chartId ? null : selectedPersonId
  const session = useLineageSession({
    projectId: activeProjectId,
    lineage: activeLineage,
    clanSurname: effectiveSurname,
    selectedPersonId: effectiveSelectedPersonId,
    wufuRootPersonId,
  })

  const chartPersons = useMemo(
    () => (!chartId ? [] : session.persons),
    [chartId, session.persons]
  )

  const selectedPerson = !chartId ? null : session.selectedPerson
  const panelPerson = selectedPerson

  const [addRelativeContext, setAddRelativeContext] =
    useState<AddRelativeContext | null>(null)
  const [canvasFocusRequest, setCanvasFocusRequest] =
    useState<CanvasFocusRequest | null>(null)
  const [canvasHighlightPersonId, setCanvasHighlightPersonId] = useState<
    string | null
  >(null)

  const handleFocusBoundPerson = useCallback((personId: string) => {
    setCanvasHighlightPersonId(personId)
    setCanvasFocusRequest((prev) => ({
      personId,
      nonce: (prev?.nonce ?? 0) + 1,
    }))
  }, [])

  const handleSelectPersonForSelf = useCallback(
    (personId: string) => {
      if (activeProjectId && chartId) {
        selectPersonStore(activeProjectId, chartId, personId)
      }
    },
    [activeProjectId, chartId, selectPersonStore]
  )

  const { canManageMembers } = resolveProjectCapabilities(activeProject?.myRole)

  const onLocateMe = useMemo(() => {
    if (!isBoundInCurrentChart || !selfBoundPersonId) return undefined
    return () => {
      handleSelectPersonForSelf(selfBoundPersonId)
      handleFocusBoundPerson(selfBoundPersonId)
    }
  }, [
    isBoundInCurrentChart,
    selfBoundPersonId,
    handleSelectPersonForSelf,
    handleFocusBoundPerson,
  ])

  const panelBinding = useMemo(() => {
    if (!selfBoundPersonId || !selectedPerson) return undefined
    const isSelfBound = selectedPerson.id === selfBoundPersonId
    if (isSelfBound) {
      return { isSelfBound: true, kinshipTitle: null }
    }
    if (!isBoundInCurrentChart) {
      return { isSelfBound: false, kinshipTitle: null }
    }
    const personsById = new Map(
      chartPersons.map((p) => [
        p.id,
        {
          id: p.id,
          sex: p.sex,
          birthYear: p.birthYear ?? null,
        },
      ])
    )
    const res = computeKinshipTitle({
      graphIndex: session.graphIndex,
      personsById,
      selfPersonId: selfBoundPersonId,
      targetPersonId: selectedPerson.id,
    })
    return {
      isSelfBound: false,
      kinshipTitle: res?.title ?? null,
    }
  }, [
    selfBoundPersonId,
    isBoundInCurrentChart,
    selectedPerson,
    chartPersons,
    session.graphIndex,
  ])

  useEffect(() => {
    setAddRelativeContext(null)
    setCanvasFocusRequest(null)
    setCanvasHighlightPersonId(null)
    if (activeProjectId && chartId) {
      selectPersonStore(activeProjectId, chartId, null)
    }
  }, [activeProjectId, chartId, selectPersonStore])

  const handleSelectPerson = (personId: string | null) => {
    if (!chartId) return
    setCanvasHighlightPersonId(null)
    selectPersonStore(activeProjectId, chartId, personId)
  }

  const handleDeletePerson = async (personId: string) => {
    if (!chartId) return
    const ok = await session.deletePerson(personId)
    if (ok && selectedPersonId === personId) {
      selectPersonStore(activeProjectId, chartId, null)
    }
  }

  const handleOpenAddChild = (
    parentId: string,
    gender: 'male' | 'female' = 'male',
    motherInfo?: { motherId?: string; motherName?: string }
  ) => {
    if (!chartId) return
    const rawParent = chartPersons.find((p) => p.id === parentId)
    if (!rawParent) return
    setAddRelativeContext(
      buildAddChildContext({
        rawParent,
        allPersons: chartPersons,
        graphIndex: session.graphIndex,
        gender,
        motherInfo,
      })
    )
  }

  const handleOpenAddSibling = (
    refPersonId: string,
    gender: 'male' | 'female' = 'male'
  ) => {
    if (!chartId) return
    const rawTarget = chartPersons.find((p) => p.id === refPersonId)
    if (!rawTarget) return
    setAddRelativeContext(
      buildAddSiblingContext({
        rawTarget,
        allPersons: chartPersons,
        graphIndex: session.graphIndex,
        gender,
      })
    )
  }

  const handleOpenAddSpouse = (personId: string) => {
    if (!chartId) return
    const rawTarget = chartPersons.find((p) => p.id === personId)
    if (!rawTarget) return
    setAddRelativeContext(
      buildAddSpouseContext({
        rawTarget,
        allPersons: chartPersons,
        graphIndex: session.graphIndex,
      })
    )
  }

  const handleOpenAddParent = (personId: string) => {
    if (!chartId) return
    const target = chartPersons.find((p) => p.id === personId)
    if (!target) return
    setAddRelativeContext(
      buildAddParentContext({
        target,
        allPersons: chartPersons,
        graphIndex: session.graphIndex,
      })
    )
  }

  const handleConfirmAddRelative = async (
    context: AddRelativeContext,
    payload: AddRelativeSubmitPayload,
    options?: { keepOpen?: boolean }
  ) => {
    if (!chartId) return
    const wasInspectorOpen = Boolean(selectedPersonId)
    const created = await session.addRelative(context, payload)
    if (!created) return
    setCanvasFocusRequest({ personId: created.selectId, nonce: Date.now() })
    if (options?.keepOpen) {
      setCanvasHighlightPersonId(created.selectId)
      const addedName = (payload.name || '').trim()
      toast.success(
        addedName
          ? `已添加「${addedName}」，可继续录入下一位`
          : '已添加，可继续录入下一位'
      )
      return
    }
    if (wasInspectorOpen) {
      setCanvasHighlightPersonId(null)
      selectPersonStore(activeProjectId, chartId, created.selectId)
    } else {
      setCanvasHighlightPersonId(created.selectId)
    }
    setAddRelativeContext(null)
  }

  const handleQuickCreateMainLineage = () => {
    const defaultName = activeProject?.name
      ? `${activeProject.name}主世系`
      : projectSurname
        ? `${projectSurname}氏主世系`
        : '主世系'
    const defaultProgenitor =
      activeProject?.ancestor?.trim() ||
      (projectSurname ? `${projectSurname}一世` : '一世祖')
    void handleCreateLineageSubmit(
      {
        name: defaultName,
        surname: projectSurname,
        hallName: activeProject?.hallName || '',
        progenitor: defaultProgenitor,
        startGeneration: 1,
        region: null,
      },
      null
    )
  }

  const handleCreateLineageSubmit = async (
    values: LineageChartMeta,
    folderId?: string | null
  ) => {
    setCreateSaving(true)
    setCreateError(null)
    try {
      const created = await createLineageRequest(activeProjectId, {
        name: values.name,
        folderId: folderId ?? null,
        surname: values.surname?.trim() || undefined,
        hallName: values.hallName?.trim() || undefined,
        progenitor: values.progenitor?.trim() || undefined,
        startGeneration: values.startGeneration ?? 1,
        region: values.region ?? null,
        seq: directoryQuery.data?.lineages.length ?? 0,
      })
      await invalidateLineageDirectory(queryClient, activeProjectId)
      selectNode(activeProjectId, created.lineage.id)
      setIsCreateLineageOpen(false)
    } catch (err) {
      setCreateError(errorMessage(err))
    } finally {
      setCreateSaving(false)
    }
  }

  if (directoryQuery.isPending) {
    return (
      <div className='flex flex-1 items-center justify-center bg-background p-6 text-[13px] text-muted-foreground'>
        正在加载世系工作区...
      </div>
    )
  }

  if (lineageTree.length === 0) {
    return (
      <WorkspaceFrame
        breadcrumbs={[
          {
            label: activeProject?.name || '当前家族',
            to: '/projects/$projectId',
            params: { projectId: activeProjectId },
          },
          { label: '世系' },
        ]}
        contentClassName='flex items-center justify-center p-6'
      >
        <div
          data-testid='lineage-empty-quick-start'
          className='w-full max-w-lg space-y-5 rounded-2xl border border-dashed border-border bg-card p-8 text-center'
        >
          <div className='mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10 text-primary'>
            <GitFork size={22} />
          </div>
          <div className='space-y-2'>
            <h2 className='text-lg font-bold text-foreground'>暂无世系图</h2>
            <p className='text-[13px] leading-relaxed text-muted-foreground'>
              {canWrite
                ? '新建主世系开始录入族人。'
                : '当前家族尚未创建世系图。'}
            </p>
          </div>
          {createError && (
            <p className='text-xs text-destructive'>{createError}</p>
          )}
          {canWrite && (
            <div className='flex flex-col items-center gap-2.5 pt-1'>
              <Button
                size='lg'
                disabled={createSaving}
                data-testid='lineage-quick-start-btn'
                onClick={handleQuickCreateMainLineage}
                className='gap-1.5 font-semibold'
              >
                <Sparkles size={15} />
                <span>{createSaving ? '创建中…' : '新建主世系'}</span>
              </Button>
              <div className='flex flex-wrap items-center justify-center gap-2'>
                <Button
                  type='button'
                  size='sm'
                  variant='outline'
                  data-testid='lineage-empty-census-btn'
                  onClick={() =>
                    void navigate({
                      to: '/projects/$projectId/settings',
                      params: { projectId: activeProjectId },
                      search: { section: 'requests', tab: 'invites' },
                    })
                  }
                  className='gap-1.5'
                >
                  <QrCode size={14} />
                  <span>发邀请码</span>
                </Button>
                <Button
                  type='button'
                  size='sm'
                  variant='ghost'
                  data-testid='lineage-empty-custom-create-btn'
                  onClick={() => {
                    setCreateError(null)
                    setIsCreateLineageOpen(true)
                  }}
                >
                  自定义参数
                </Button>
              </div>
            </div>
          )}
        </div>

        <LineageEditorModal
          open={isCreateLineageOpen}
          mode='create'
          saving={createSaving}
          submitError={createError}
          initialValue={{
            name: '',
            surname: projectSurname,
            hallName: activeProject?.hallName || '',
            progenitor: activeProject?.ancestor || '',
            startGeneration: 1,
            region: null,
          }}
          onClose={() => setIsCreateLineageOpen(false)}
          onSubmit={(values) => handleCreateLineageSubmit(values, null)}
        />
      </WorkspaceFrame>
    )
  }

  const activeChartLabel =
    activeLineage?.name || selectedLineageNode?.data?.name || '主世系'
  return (
    <WorkspaceFrame
      scrollable={false}
      breadcrumbs={[
        {
          label: activeProject?.name || '当前家族',
          to: '/projects/$projectId',
          params: { projectId: activeProjectId },
        },
        { label: '世系' },
        { label: activeChartLabel },
      ]}
      footerLeading={
        <>
          <span className='tabular-nums'>
            {session.isPending && !session.graphData
              ? '加载中…'
              : `共 ${chartPersons.length} 位族人`}
          </span>
          {effectiveSurname && (
            <>
              <span aria-hidden='true'>·</span>
              <span>姓氏：{effectiveSurname}</span>
            </>
          )}
          {(activeLineage?.hallName || activeProject?.hallName) && (
            <>
              <span aria-hidden='true'>·</span>
              <span className='truncate'>
                堂号：{activeLineage?.hallName || activeProject?.hallName}
              </span>
            </>
          )}
        </>
      }
      footerTrailing={
        <span className='hidden sm:inline'>
          {typeof navigator !== 'undefined' &&
          /Mac|iPhone|iPad|iPod/i.test(navigator.platform)
            ? '⌘'
            : 'Ctrl'}
          \ 切换侧栏
        </span>
      }
    >
      {session.mutationError && (
        <div
          role='alert'
          className='flex shrink-0 items-center justify-between gap-3 border-b border-destructive/30 bg-destructive/10 px-4 py-2 text-[12px] text-destructive'
        >
          <span>{session.mutationError}</span>
          <div className='flex shrink-0 items-center gap-2'>
            {session.isVersionConflict && (
              <button
                type='button'
                onClick={() => void session.refresh()}
                className='inline-flex cursor-pointer items-center gap-1 rounded bg-destructive px-2 py-0.5 text-[11px] text-destructive-foreground'
              >
                <RefreshCw size={11} /> 刷新最新数据
              </button>
            )}
            <button
              type='button'
              onClick={session.clearError}
              className='cursor-pointer text-[11px] underline'
            >
              关闭
            </button>
          </div>
        </div>
      )}

      <div className='relative flex min-h-0 flex-1 overflow-hidden'>
        <div className='relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-muted/10'>
          {/* 新手画布轻量指引条（1～3 位族人时展示，ADR-0175） */}
          {canWrite &&
            chartId &&
            chartPersons.length > 0 &&
            chartPersons.length <= 3 &&
            !dismissedStarterTips[chartId] && (
              <div
                data-testid='lineage-starter-tip-banner'
                className='flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-primary/20 bg-primary/[0.05] px-4 py-2 text-xs'
              >
                <div className='flex min-w-0 items-center gap-2'>
                  <Sparkles
                    size={14}
                    className='shrink-0 text-primary'
                    aria-hidden='true'
                  />
                  <span className='leading-snug text-foreground/90'>
                    点击族人卡片编辑或添加亲属。
                  </span>
                </div>
                <div className='flex shrink-0 items-center gap-1.5'>
                  <Button
                    type='button'
                    size='sm'
                    variant='outline'
                    onClick={() =>
                      void navigate({
                        to: '/projects/$projectId/settings',
                        params: { projectId: activeProjectId },
                        search: { section: 'requests', tab: 'invites' },
                      })
                    }
                    className='h-7 gap-1 bg-background px-2.5 text-xs'
                  >
                    <QrCode size={12} />
                    <span>发邀请码</span>
                  </Button>
                  <Button
                    type='button'
                    size='sm'
                    variant='outline'
                    onClick={() =>
                      void navigate({
                        to: '/projects/$projectId/books',
                        params: { projectId: activeProjectId },
                      })
                    }
                    className='h-7 gap-1 bg-background px-2.5 text-xs'
                  >
                    <LibraryBig size={12} />
                    <span>制作谱书</span>
                  </Button>
                  <Button
                    type='button'
                    size='sm'
                    variant='ghost'
                    className='h-7 px-2 text-xs text-muted-foreground'
                    onClick={() =>
                      setDismissedStarterTips((prev) => ({
                        ...prev,
                        [chartId]: true,
                      }))
                    }
                  >
                    知道了
                  </Button>
                </div>
              </div>
            )}
          {session.isPending && !session.graphData ? (
            <div className='flex flex-1 items-center justify-center text-[13px] text-muted-foreground'>
              加载中…
            </div>
          ) : (
            <div className='relative h-full min-h-0 w-full flex-1 overflow-hidden bg-background'>
              <GenealogyCanvas
                projectId={activeProjectId}
                chartKey={chartId ?? ''}
                persons={chartPersons}
                graphIndex={session.graphIndex}
                selectedPersonId={
                  selectedPerson?.id ?? canvasHighlightPersonId ?? null
                }
                focusRequest={canvasFocusRequest}
                clanSurname={effectiveSurname}
                selfBoundPersonId={
                  isBoundInCurrentChart ? selfBoundPersonId : null
                }
                onInitialLocateSelf={setCanvasHighlightPersonId}
                onLocateMe={onLocateMe}
                onSearchPersons={
                  chartPersons.length > 0
                    ? session.searchLineagePersons
                    : undefined
                }
                onSelectSearchResult={(person: PersonDto) => {
                  if (!activeProjectId || !chartId) return
                  // ADR-0092：全谱骨架已在本地，点击搜索结果直接由画布按最小路径自动展开并聚焦
                  selectPersonStore(activeProjectId, chartId, person.id)
                  handleFocusBoundPerson(person.id)
                }}
                readOnly={!canWrite}
                onSelectPerson={handleSelectPerson}
                onAddChild={canWrite ? handleOpenAddChild : undefined}
                onAddSibling={canWrite ? handleOpenAddSibling : undefined}
                onAddSpouse={canWrite ? handleOpenAddSpouse : undefined}
                onAddParent={canWrite ? handleOpenAddParent : undefined}
                onDeletePerson={
                  canWrite ? (pid) => void handleDeletePerson(pid) : undefined
                }
                onUpdatePersonFather={
                  canWrite
                    ? (childId, fatherId) =>
                        void session.reparentPerson(childId, fatherId)
                    : undefined
                }
              />
            </div>
          )}
        </div>

        {selectedPerson && (
          <>
            <div
              className='relative z-40 w-[1px] shrink-0 cursor-col-resize bg-border transition-colors hover:bg-primary'
              onMouseDown={startResizing}
            >
              <div className='absolute inset-y-0 -left-1 z-40 w-3 cursor-col-resize' />
            </div>

            <PersonDetailPanel
              readOnly={!canWrite}
              projectId={activeProjectId}
              person={panelPerson}
              personDetail={session.focusedDetail}
              allPersons={chartPersons}
              graphIndex={session.graphIndex}
              clanSurname={effectiveSurname}
              onSelectPerson={handleSelectPerson}
              onUpdatePersonAggregate={(id, mutation) =>
                session.updatePersonAggregate(id, mutation)
              }
              onReorderChildren={(personId, childIds) =>
                session.reorderPersonChildren(personId, childIds)
              }
              onDeletePerson={(id) => void handleDeletePerson(id)}
              mutationError={session.mutationError}
              onClearMutationError={session.clearError}
              width={inspectorWidth}
              onClose={() => handleSelectPerson(null)}
              selfBinding={panelBinding}
              onAddSpouse={
                canWrite || panelBinding?.isSelfBound
                  ? handleOpenAddSpouse
                  : undefined
              }
              onAddChild={
                canWrite || panelBinding?.isSelfBound
                  ? (pid) => handleOpenAddChild(pid, 'male')
                  : undefined
              }
              onAddParent={
                canWrite || panelBinding?.isSelfBound
                  ? handleOpenAddParent
                  : undefined
              }
              onAddSibling={
                canWrite || panelBinding?.isSelfBound
                  ? handleOpenAddSibling
                  : undefined
              }
              canSelfBindDirect={Boolean(
                canWrite &&
                !myBoundPerson &&
                panelPerson?.isLiving &&
                !panelPerson.mergedIntoId &&
                !boundPersonIdsSet.has(panelPerson.id)
              )}
              canRequestBind={Boolean(
                !canWrite &&
                !myBoundPerson &&
                panelPerson?.isLiving &&
                !panelPerson.mergedIntoId &&
                !boundPersonIdsSet.has(panelPerson.id)
              )}
              pendingBindRequest={
                myPendingBindRequest
                  ? {
                      id: myPendingBindRequest.id,
                      isThisPerson:
                        myPendingBindRequest.personId === panelPerson?.id,
                    }
                  : null
              }
              bindingBusy={
                selfBindMutation.isPending ||
                requestBindMutation.isPending ||
                withdrawRequestMutation.isPending
              }
              onSelfBind={(pid) => {
                void selfBindMutation.mutateAsync(pid).catch((err) => {
                  toast.error(errorMessage(err))
                })
              }}
              onRequestBind={(pid) => {
                setRequestBindTarget({
                  id: pid,
                  name: panelPerson?.displayName || '未命名',
                  lineageName: activeLineage?.name ?? null,
                  birthYear: panelPerson?.birthYear ?? null,
                })
              }}
              onWithdrawBindRequest={(reqId) => {
                void withdrawRequestMutation
                  .mutateAsync(reqId)
                  .then(() => toast.success('已撤回'))
                  .catch((err) => {
                    toast.error(errorMessage(err))
                  })
              }}
              onAdminBindMember={
                canManageMembers &&
                panelPerson?.isLiving &&
                !panelPerson.mergedIntoId
                  ? (pid) =>
                      setAdminBindPersonTarget({
                        id: pid,
                        name: panelPerson.displayName || '未命名',
                      })
                  : undefined
              }
            />
          </>
        )}
      </div>

      {requestBindTarget && (
        <RequestPersonBindingModal
          key={requestBindTarget.id}
          projectId={activeProjectId}
          target={requestBindTarget}
          lastRejectedRequest={myBindingQuery.data?.lastRejectedRequest ?? null}
          onClose={() => setRequestBindTarget(null)}
        />
      )}

      {canManageMembers && adminBindPersonTarget && (
        <AdminBindMemberToPersonModal
          open
          projectId={activeProjectId}
          personId={adminBindPersonTarget.id}
          personName={adminBindPersonTarget.name}
          lineageName={activeLineage?.name ?? null}
          onOpenChange={(open) => {
            if (!open) setAdminBindPersonTarget(null)
          }}
        />
      )}

      {(canWrite || Boolean(addRelativeContext)) && (
        <AddRelativeModal
          projectId={activeProjectId}
          context={addRelativeContext}
          allPersons={chartPersons}
          clanSurname={effectiveSurname}
          graphIndex={session.graphIndex}
          onClose={() => setAddRelativeContext(null)}
          onSubmit={(ctx, payload, opts) =>
            void handleConfirmAddRelative(ctx, payload, opts)
          }
        />
      )}

      <LineageEditorModal
        open={isCreateLineageOpen}
        mode='create'
        saving={createSaving}
        submitError={createError}
        initialValue={{
          name: '',
          surname: projectSurname,
          hallName: activeProject?.hallName || '',
          progenitor: '',
          startGeneration: 1,
          region: null,
        }}
        onClose={() => setIsCreateLineageOpen(false)}
        onSubmit={(values) => handleCreateLineageSubmit(values, null)}
      />
    </WorkspaceFrame>
  )
}

export default LineagePage
