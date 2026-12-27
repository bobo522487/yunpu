import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  FolderOpen,
  GitFork,
  LibraryBig,
  LocateFixed,
  Plus,
  QrCode,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import { useNavigate } from '@tanstack/react-router';
import { Button } from '@/components/ui/button';
import {
  WorkspaceFrame,
  WorkspaceToolbarButton,
} from '@/components/layout/workspace-frame';
import { findItemDeep } from '../../../components/common/Tree/utilities';
import { useActiveProject } from '../../../hooks/useActiveProject';
import { useResizable } from '../../../hooks/useResizable';
import { errorMessage } from '../../../lib/api';
import {
  findFirstChartId,
  type LineageChartMeta,
  makeChartStorageKey,
  resolveChartSurname,
  useLineageStore,
} from '../../../store/useLineageStore';
import { directoryToTreeItems } from '../domain/lineageDtoAdapters';
import {
  createLineageRequest,
  type PersonDto,
} from '../api';
import {
  invalidateLineageDirectory,
  useLineageDirectoryQuery,
} from '../queries';
import { useLineageSession } from '../hooks/useLineageSession';
import { GenealogyCanvas, type CanvasFocusRequest } from '../canvas/GenealogyCanvas';
import { PersonDetailPanel } from '../components/PersonDetailPanel';
import { AddRelativeModal } from '../components/AddRelativeModal';
import {
  type AddRelativeContext,
  type AddRelativeSubmitPayload,
  buildAddChildContext,
  buildAddParentContext,
  buildAddSiblingContext,
  buildAddSpouseContext,
} from '../domain/addRelativeForm';
import { LineageEditorModal } from '../../project/components/LineageEditorModal';
import { resolveProjectCapabilities } from '@yunpu/shared';
import { AdminBindMemberToPersonModal } from '../../person-binding/AdminBindMemberToPersonModal';
import {
  useMyPersonBinding,
  usePersonBindingMutations,
} from '../../person-binding/useMyPersonBinding';
import { computeKinshipTitle } from '../domain/kinship';

const EMPTY_COLLAPSED: Record<string, boolean> = {};

const LineagePage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {
    projectId: activeProjectId,
    project: activeProject,
    surname: projectSurname,
    canWrite,
  } = useActiveProject();

  const selectedNodeIdByProject = useLineageStore(
    (s) => s.selectedNodeIdByProject,
  );
  const selectedPersonIdByChart = useLineageStore(
    (s) => s.selectedPersonIdByChart,
  );
  const collapsedFolders = useLineageStore(
    (s) => s.collapsedFoldersByProject[activeProjectId] ?? EMPTY_COLLAPSED,
  );
  const selectNode = useLineageStore((s) => s.selectNode);
  const selectPersonStore = useLineageStore((s) => s.selectPerson);


  const [isCreateLineageOpen, setIsCreateLineageOpen] = useState(false);
  const [createSaving, setCreateSaving] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [dismissedStarterTips, setDismissedStarterTips] = useState<
    Record<string, boolean>
  >({});

  const { width: inspectorWidth, startResizing } = useResizable({
    initialWidth: 360,
    minWidth: 340,
    maxWidth: 480,
    edge: 'right',
  });

  const directoryQuery = useLineageDirectoryQuery(activeProjectId);

  const lineageTree = useMemo(
    () =>
      directoryToTreeItems(
        directoryQuery.data?.folders ?? [],
        directoryQuery.data?.lineages ?? [],
        collapsedFolders,
      ),
    [directoryQuery.data, collapsedFolders],
  );

  const defaultChartId = useMemo(
    () =>
      findFirstChartId(lineageTree) || String(lineageTree[0]?.id || ''),
    [lineageTree],
  );

  const selectedLineageId =
    selectedNodeIdByProject[activeProjectId] ?? defaultChartId;

  const selectedLineageNode = useMemo(
    () =>
      findItemDeep(lineageTree, selectedLineageId) ||
      findItemDeep(lineageTree, defaultChartId) ||
      lineageTree[0],
    [lineageTree, selectedLineageId, defaultChartId],
  );

  const isFolderSelected = selectedLineageNode?.type === 'folder';
  const chartId =
    selectedLineageNode && !isFolderSelected
      ? String(selectedLineageNode.id)
      : '';
  const chartStorageKey = makeChartStorageKey(activeProjectId, chartId);

  const activeLineage = useMemo(
    () =>
      directoryQuery.data?.lineages.find((item) => item.id === chartId) ?? null,
    [directoryQuery.data, chartId],
  );

  const selectedPersonId =
    selectedPersonIdByChart[chartStorageKey] ?? null;

  const effectiveSurname = useMemo(
    () => resolveChartSurname(selectedLineageNode, projectSurname),
    [selectedLineageNode, projectSurname],
  );

  const myBindingQuery = useMyPersonBinding(activeProjectId);
  const {
    selfBindMutation,
    requestBindMutation,
    withdrawRequestMutation,
  } = usePersonBindingMutations(activeProjectId);
  const myBoundPerson =
    myBindingQuery.data?.boundPerson ?? activeProject?.myBoundPerson ?? null;
  const myPendingBindRequest = myBindingQuery.data?.pendingRequest ?? null;
  const boundPersonIdsSet = useMemo(
    () => new Set(myBindingQuery.data?.boundPersonIds ?? []),
    [myBindingQuery.data?.boundPersonIds],
  );
  const [adminBindPersonTarget, setAdminBindPersonTarget] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const selfBoundPersonId = myBoundPerson?.personId ?? null;
  const isBoundInCurrentChart = Boolean(
    myBoundPerson && chartId && myBoundPerson.lineageId === chartId,
  );
  const wufuRootPersonId = isBoundInCurrentChart ? selfBoundPersonId : null;
  const effectiveSelectedPersonId =
    !activeProjectId || !chartId || isFolderSelected ? null : selectedPersonId;
  const session = useLineageSession({
    projectId: activeProjectId,
    lineage: activeLineage,
    clanSurname: effectiveSurname,
    selectedPersonId: effectiveSelectedPersonId,
    wufuRootPersonId,
  });

  const chartPersons = useMemo(
    () => (!chartId || isFolderSelected ? [] : session.persons),
    [chartId, isFolderSelected, session.persons],
  );

  const selectedPerson =
    !chartId || isFolderSelected ? null : session.selectedPerson;
  const panelPerson = selectedPerson;

  const [addRelativeContext, setAddRelativeContext] =
    useState<AddRelativeContext | null>(null);
  const [canvasFocusRequest, setCanvasFocusRequest] =
    useState<CanvasFocusRequest | null>(null);
  const [canvasHighlightPersonId, setCanvasHighlightPersonId] =
    useState<string | null>(null);

  const handleFocusBoundPerson = useCallback((personId: string) => {
    setCanvasHighlightPersonId(personId);
    setCanvasFocusRequest((prev) => ({
      personId,
      nonce: (prev?.nonce ?? 0) + 1,
    }));
  }, []);

  const handleSelectPersonForSelf = useCallback(
    (personId: string) => {
      if (activeProjectId && chartId) {
        selectPersonStore(activeProjectId, chartId, personId);
      }
    },
    [activeProjectId, chartId, selectPersonStore],
  );

  const { canManageMembers } = resolveProjectCapabilities(activeProject?.myRole);

  const onLocateMe = useMemo(() => {
    if (!isBoundInCurrentChart || !selfBoundPersonId) return undefined;
    return () => {
      handleSelectPersonForSelf(selfBoundPersonId);
      handleFocusBoundPerson(selfBoundPersonId);
    };
  }, [
    isBoundInCurrentChart,
    selfBoundPersonId,
    handleSelectPersonForSelf,
    handleFocusBoundPerson,
  ]);

  const panelBinding = useMemo(() => {
    if (!selfBoundPersonId || !selectedPerson) return undefined;
    const isSelfBound = selectedPerson.id === selfBoundPersonId;
    if (isSelfBound) {
      return { isSelfBound: true, kinshipTitle: null };
    }
    if (!isBoundInCurrentChart) {
      return { isSelfBound: false, kinshipTitle: null };
    }
    const personsById = new Map(
      chartPersons.map((p) => [
        p.id,
        {
          id: p.id,
          sex: p.sex,
          birthYear: p.birthYear ?? null,
        },
      ]),
    );
    const res = computeKinshipTitle({
      graphIndex: session.graphIndex,
      personsById,
      selfPersonId: selfBoundPersonId,
      targetPersonId: selectedPerson.id,
    });
    return {
      isSelfBound: false,
      kinshipTitle: res?.title ?? null,
    };
  }, [
    selfBoundPersonId,
    isBoundInCurrentChart,
    selectedPerson,
    chartPersons,
    session.graphIndex,
  ]);

  useEffect(() => {
    setAddRelativeContext(null);
    setCanvasFocusRequest(null);
    setCanvasHighlightPersonId(null);
    if (activeProjectId && chartId) {
      selectPersonStore(activeProjectId, chartId, null);
    }
  }, [activeProjectId, chartId, selectPersonStore]);

  const handleSelectPerson = (personId: string | null) => {
    if (!chartId) return;
    setCanvasHighlightPersonId(null);
    selectPersonStore(activeProjectId, chartId, personId);
  };

  const handleDeletePerson = async (personId: string) => {
    if (!chartId) return;
    const ok = await session.deletePerson(personId);
    if (ok && selectedPersonId === personId) {
      selectPersonStore(activeProjectId, chartId, null);
    }
  };

  const handleOpenAddChild = (
    parentId: string,
    gender: 'male' | 'female' = 'male',
    motherInfo?: { motherId?: string; motherName?: string },
  ) => {
    if (!chartId) return;
    const rawParent = chartPersons.find((p) => p.id === parentId);
    if (!rawParent) return;
    setAddRelativeContext(
      buildAddChildContext({
        rawParent,
        allPersons: chartPersons,
        graphIndex: session.graphIndex,
        gender,
        motherInfo,
      }),
    );
  };

  const handleOpenAddSibling = (
    refPersonId: string,
    gender: 'male' | 'female' = 'male',
  ) => {
    if (!chartId) return;
    const rawTarget = chartPersons.find((p) => p.id === refPersonId);
    if (!rawTarget) return;
    setAddRelativeContext(
      buildAddSiblingContext({
        rawTarget,
        allPersons: chartPersons,
        graphIndex: session.graphIndex,
        gender,
      }),
    );
  };

  const handleOpenAddSpouse = (personId: string) => {
    if (!chartId) return;
    const rawTarget = chartPersons.find((p) => p.id === personId);
    if (!rawTarget) return;
    setAddRelativeContext(
      buildAddSpouseContext({
        rawTarget,
        allPersons: chartPersons,
        graphIndex: session.graphIndex,
      }),
    );
  };

  const handleOpenAddParent = (personId: string) => {
    if (!chartId) return;
    const target = chartPersons.find((p) => p.id === personId);
    if (!target) return;
    setAddRelativeContext(
      buildAddParentContext({
        target,
        allPersons: chartPersons,
        graphIndex: session.graphIndex,
      }),
    );
  };

  const handleConfirmAddRelative = async (
    context: AddRelativeContext,
    payload: AddRelativeSubmitPayload,
    options?: { keepOpen?: boolean },
  ) => {
    if (!chartId) return;
    const wasInspectorOpen = Boolean(selectedPersonId);
    const created = await session.addRelative(context, payload);
    if (!created) return;
    setCanvasFocusRequest({ personId: created.selectId, nonce: Date.now() });
    if (options?.keepOpen) {
      setCanvasHighlightPersonId(created.selectId);
      const addedName = (payload.name || '').trim();
      toast.success(
        addedName
          ? `已添加「${addedName}」，可继续录入下一位`
          : '已添加，可继续录入下一位',
      );
      return;
    }
    if (wasInspectorOpen) {
      setCanvasHighlightPersonId(null);
      selectPersonStore(activeProjectId, chartId, created.selectId);
    } else {
      setCanvasHighlightPersonId(created.selectId);
    }
    setAddRelativeContext(null);
  };

  const handleQuickCreateMainLineage = () => {
    const defaultName = activeProject?.name
      ? `${activeProject.name}主世系`
      : projectSurname
        ? `${projectSurname}氏主世系`
        : '主世系';
    const defaultProgenitor =
      activeProject?.ancestor?.trim() ||
      (projectSurname ? `${projectSurname}始祖` : '始祖');
    void handleCreateLineageSubmit(
      {
        name: defaultName,
        surname: projectSurname,
        hallName: activeProject?.hallName || '',
        progenitor: defaultProgenitor,
        startGeneration: 1,
        region: null,
      },
      null,
    );
  };


  const handleCreateLineageSubmit = async (
    values: LineageChartMeta,
    folderId?: string | null,
  ) => {
    setCreateSaving(true);
    setCreateError(null);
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
      });
      await invalidateLineageDirectory(queryClient, activeProjectId);
      selectNode(activeProjectId, created.lineage.id);
      setIsCreateLineageOpen(false);
    } catch (err) {
      setCreateError(errorMessage(err));
    } finally {
      setCreateSaving(false);
    }
  };

  if (directoryQuery.isPending) {
    return (
      <div className="flex-1 flex items-center justify-center p-6 bg-background text-[13px] text-muted-foreground">
        正在加载世系工作区...
      </div>
    );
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
        contentClassName="flex items-center justify-center p-6"
      >
        <div
          data-testid="lineage-empty-quick-start"
          className="max-w-lg w-full rounded-2xl border border-dashed border-border bg-card p-8 text-center space-y-5"
        >
          <div className="w-12 h-12 rounded-2xl bg-primary/10 border border-primary/20 mx-auto flex items-center justify-center text-primary">
            <GitFork size={22} />
          </div>
          <div className="space-y-2">
            <h2 className="text-lg font-bold text-foreground">
              {canWrite ? '一键开启家族世系' : '暂无世系图'}
            </h2>
            <p className="text-[13px] text-muted-foreground leading-relaxed">
              {canWrite
                ? '不用填复杂参数：点一下自动建好主世系并落好第一位始祖，进入画布就能接着添配偶与子女；也可以直接发微信采丁码让族人自己填。'
                : '当前家族尚未创建世系图。'}
            </p>
          </div>
          {createError && (
            <p className="text-xs text-destructive">{createError}</p>
          )}
          {canWrite && (
            <div className="flex flex-col items-center gap-2.5 pt-1">
              <Button
                size="lg"
                disabled={createSaving}
                data-testid="lineage-quick-start-btn"
                onClick={handleQuickCreateMainLineage}
                className="gap-1.5 font-semibold"
              >
                <Sparkles size={15} />
                <span>
                  {createSaving
                    ? '正在创建主世系…'
                    : '一键创建主世系并录入始祖'}
                </span>
              </Button>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  data-testid="lineage-empty-census-btn"
                  onClick={() =>
                    void navigate({
                      to: '/projects/$projectId/census',
                      params: { projectId: activeProjectId },
                    })
                  }
                  className="gap-1.5"
                >
                  <QrCode size={14} />
                  <span>发微信采丁码让族人自己填</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  data-testid="lineage-empty-custom-create-btn"
                  onClick={() => {
                    setCreateError(null);
                    setIsCreateLineageOpen(true);
                  }}
                >
                  自定义世系图参数
                </Button>
              </div>
            </div>
          )}
        </div>

      <LineageEditorModal
          open={isCreateLineageOpen}
          mode="create"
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
    );
  }

  if (!isFolderSelected) {
    const activeChartLabel =
      activeLineage?.name || selectedLineageNode?.data?.name || '主世系';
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
        headerActions={
          activeProjectId ? (
            <>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  void navigate({
                    to: '/projects/$projectId/census',
                    params: { projectId: activeProjectId },
                  })
                }
                className="h-8 gap-1.5 text-[12px]"
              >
                <QrCode size={13} />
                <span>采丁码</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  void navigate({
                    to: '/projects/$projectId/books',
                    params: { projectId: activeProjectId },
                  })
                }
                className="h-8 gap-1.5 text-[12px]"
              >
                <LibraryBig size={13} />
                <span>制作谱书</span>
              </Button>
            </>
          ) : null
        }
        toolbarLeading={
          <>
            <WorkspaceToolbarButton
              onClick={() => void session.refresh()}
              title="刷新世系数据"
            >
              <RefreshCw size={13} aria-hidden="true" />
              <span>刷新</span>
            </WorkspaceToolbarButton>
            {isBoundInCurrentChart && selfBoundPersonId && (
              <WorkspaceToolbarButton
                onClick={onLocateMe}
                title="在世系画布中定位本人"
              >
                <LocateFixed size={13} aria-hidden="true" />
                <span>定位本人</span>
              </WorkspaceToolbarButton>
            )}
            {canWrite && (
              <WorkspaceToolbarButton
                onClick={() => {
                  setCreateError(null);
                  setIsCreateLineageOpen(true);
                }}
              >
                <Plus size={13} aria-hidden="true" />
                <span>新增世系</span>
              </WorkspaceToolbarButton>
            )}
          </>
        }
        toolbarTrailing={
          <>
            {selectedPerson && (
              <span className="rounded-full bg-[var(--surface-active)] px-2 py-0.5 text-[12px] font-medium text-accent-foreground">
                当前选中：{selectedPerson.displayName || '未命名'}
              </span>
            )}
            {!canWrite && (
              <span className="rounded-full bg-muted px-2 py-0.5 text-[12px] text-muted-foreground">
                只读模式
              </span>
            )}
          </>
        }
        footerLeading={
          <>
            <span className="tabular-nums">共 {chartPersons.length} 位族人</span>
            {effectiveSurname && (
              <>
                <span aria-hidden="true">·</span>
                <span>姓氏：{effectiveSurname}</span>
              </>
            )}
            {(activeLineage?.hallName || activeProject?.hallName) && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate">
                  堂号：{activeLineage?.hallName || activeProject?.hallName}
                </span>
              </>
            )}
          </>
        }
        footerTrailing={
          <span className="hidden sm:inline">
            点击族人卡片查看详情 · ⌘\ 切换侧栏
          </span>
        }
      >
        {session.mutationError && (
          <div
            role="alert"
            className="shrink-0 border-b border-destructive/30 bg-destructive/10 px-4 py-2 text-[12px] text-destructive flex items-center justify-between gap-3"
          >
            <span>{session.mutationError}</span>
            <div className="flex items-center gap-2 shrink-0">
              {session.isVersionConflict && (
                <button
                  type="button"
                  onClick={() => void session.refresh()}
                  className="inline-flex items-center gap-1 rounded px-2 py-0.5 bg-destructive text-destructive-foreground text-[11px] cursor-pointer"
                >
                  <RefreshCw size={11} /> 刷新最新数据
                </button>
              )}
              <button
                type="button"
                onClick={session.clearError}
                className="text-[11px] underline cursor-pointer"
              >
                关闭
              </button>
            </div>
          </div>
        )}

        <div className="flex-1 flex min-h-0 overflow-hidden relative">
          <div className="flex-1 flex flex-col min-h-0 min-w-0 overflow-hidden relative bg-muted/10">
            {/* 新手画布轻量指引条（1～3 位族人时展示，ADR-0175） */}
            {canWrite &&
              chartId &&
              chartPersons.length > 0 &&
              chartPersons.length <= 3 &&
              !dismissedStarterTips[chartId] && (
                <div
                  data-testid="lineage-starter-tip-banner"
                  className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-primary/20 bg-primary/[0.05] text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Sparkles
                      size={14}
                      className="text-primary shrink-0"
                      aria-hidden="true"
                    />
                    <span className="text-foreground/90 leading-snug">
                      点击画布上任意族人卡片，即可改名字或添加配偶、子女与父母；想省事也可以发微信采丁码让族人自助填。
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        void navigate({
                          to: '/projects/$projectId/census',
                          params: { projectId: activeProjectId },
                        })
                      }
                      className="h-7 px-2.5 gap-1 bg-background text-xs"
                    >
                      <QrCode size={12} />
                      <span>发采丁码</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        void navigate({
                          to: '/projects/$projectId/books',
                          params: { projectId: activeProjectId },
                        })
                      }
                      className="h-7 px-2.5 gap-1 bg-background text-xs"
                    >
                      <LibraryBig size={12} />
                      <span>去生成谱书</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-xs text-muted-foreground"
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
              <div className="flex-1 flex items-center justify-center text-[13px] text-muted-foreground">
                加载中…
              </div>
            ) : (
              <div className="flex-1 min-h-0 w-full h-full relative overflow-hidden bg-background">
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
                  selfBoundPersonId={isBoundInCurrentChart ? selfBoundPersonId : null}
                  onInitialLocateSelf={setCanvasHighlightPersonId}
                  onLocateMe={onLocateMe}
                  onSearchPersons={chartPersons.length > 0 ? session.searchLineagePersons : undefined}
                  onSelectSearchResult={(person: PersonDto) => {
                    if (!activeProjectId || !chartId) return;
                    // ADR-0092：全谱骨架已在本地，点击搜索结果直接由画布按最小路径自动展开并聚焦
                    selectPersonStore(activeProjectId, chartId, person.id);
                    handleFocusBoundPerson(person.id);
                  }}
                  readOnly={!canWrite}
                  onSelectPerson={handleSelectPerson}
                  onAddChild={canWrite ? handleOpenAddChild : undefined}
                  onAddSibling={canWrite ? handleOpenAddSibling : undefined}
                  onAddSpouse={canWrite ? handleOpenAddSpouse : undefined}
                  onAddParent={canWrite ? handleOpenAddParent : undefined}
                  onDeletePerson={canWrite ? (pid) => void handleDeletePerson(pid) : undefined}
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
                className="w-[1px] bg-border hover:bg-primary cursor-col-resize z-40 relative transition-colors shrink-0"
                onMouseDown={startResizing}
              >
                <div className="absolute inset-y-0 -left-1 w-3 cursor-col-resize z-40" />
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
                onFocusPerson={handleFocusBoundPerson}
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
                onAddSpouse={canWrite ? handleOpenAddSpouse : undefined}
                onAddChild={canWrite ? (pid) => handleOpenAddChild(pid, 'male') : undefined}
                onAddParent={canWrite ? handleOpenAddParent : undefined}
                canSelfBindDirect={Boolean(
                  canWrite &&
                    !myBoundPerson &&
                    panelPerson?.isLiving &&
                    !panelPerson.mergedIntoId &&
                    !boundPersonIdsSet.has(panelPerson.id),
                )}
                canRequestBind={Boolean(
                  !canWrite &&
                    !myBoundPerson &&
                    panelPerson?.isLiving &&
                    !panelPerson.mergedIntoId &&
                    !boundPersonIdsSet.has(panelPerson.id),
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
                  void selfBindMutation
                    .mutateAsync(pid)
                    .catch((err) => {
                      toast.error(errorMessage(err));
                    });
                }}
                onRequestBind={(pid) => {
                  void requestBindMutation
                    .mutateAsync(pid)
                    .then(() => toast.success('已申请'))
                    .catch((err) => {
                      toast.error(errorMessage(err));
                    });
                }}
                onWithdrawBindRequest={(reqId) => {
                  void withdrawRequestMutation
                    .mutateAsync(reqId)
                    .then(() => toast.success('已撤回'))
                    .catch((err) => {
                      toast.error(errorMessage(err));
                    });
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

        {canManageMembers && adminBindPersonTarget && (
          <AdminBindMemberToPersonModal
            open
            projectId={activeProjectId}
            personId={adminBindPersonTarget.id}
            personName={adminBindPersonTarget.name}
            lineageName={activeLineage?.name ?? null}
            onOpenChange={(open) => {
              if (!open) setAdminBindPersonTarget(null);
            }}
          />
        )}



        {canWrite && (
          <AddRelativeModal
            projectId={activeProjectId}
            context={addRelativeContext}
            allPersons={chartPersons}
            clanSurname={effectiveSurname}
            graphIndex={session.graphIndex}
            onClose={() => setAddRelativeContext(null)}
            onSubmit={(ctx, payload, opts) => void handleConfirmAddRelative(ctx, payload, opts)}
          />
        )}

        <LineageEditorModal
          open={isCreateLineageOpen}
          mode="create"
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
    );
  }

  return (
    <WorkspaceFrame
      breadcrumbs={[
        {
          label: activeProject?.name || '当前家族',
          to: '/projects/$projectId',
          params: { projectId: activeProjectId },
        },
        { label: '世系' },
        { label: selectedLineageNode.data?.name || '世系卷目' },
      ]}
      footerLeading={
        <span className="tabular-nums">
          当前目录共 {selectedLineageNode.children?.length || 0} 份世系图
        </span>
      }
    >
      <div className="max-w-5xl mx-auto px-4 md:px-8 py-7 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-border">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl border border-border bg-[var(--surface-subtle)] flex items-center justify-center text-primary shrink-0">
              <GitFork size={18} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h1 className="yp-h2 text-foreground truncate">
                  {selectedLineageNode.data?.name || '世系'}
                </h1>
                <span className="text-[12px] text-muted-foreground truncate">
                  {activeProject?.hallName || activeProject?.name}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                void navigate({
                  to: '/projects/$projectId',
                  params: { projectId: activeProjectId },
                })
              }
              className="h-8 gap-1.5 text-[13px] whitespace-nowrap"
            >
              <ArrowLeft size={14} /> 返回概览
            </Button>
          </div>
        </div>

        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[14px] font-semibold text-foreground">
              <FolderOpen size={16} className="text-primary" />
              <span>{selectedLineageNode.data?.name}</span>
              <span className="text-[12px] font-medium text-muted-foreground tabular-nums">
                ({selectedLineageNode.children?.length || 0} 份世系图)
              </span>
            </div>
{canWrite && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setCreateError(null);
                setIsCreateLineageOpen(true);
              }}
              className="h-8 gap-1.5 text-[13px]"
            >
              <Plus size={14} /> 新增世系图
            </Button>
            )}
          </div>

          {selectedLineageNode.children?.length ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {selectedLineageNode.children.map((child) => (
                <button
                  key={String(child.id)}
                  type="button"
                  onClick={() => selectNode(activeProjectId, String(child.id))}
                  className="flex items-center justify-between gap-3 p-4 rounded-xl border border-border bg-card hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-card-hover)] transition-all text-left cursor-pointer group"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[var(--surface-subtle)] border border-border flex items-center justify-center text-primary shrink-0">
                      <GitFork size={15} />
                    </div>
                    <span className="text-[13px] font-semibold text-foreground truncate group-hover:text-primary transition-colors">
                      {child.data?.name || String(child.id)}
                    </span>
                  </div>
                  <ArrowRight
                    size={14}
                    className="text-muted-foreground group-hover:translate-x-0.5 transition-transform shrink-0"
                  />
                </button>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-border bg-card/50 py-12 px-6 text-center space-y-3">
              <p className="text-[13px] text-muted-foreground">
                暂无世系图
              </p>
            </div>
          )}
        </div>
      </div>

      <LineageEditorModal
        open={isCreateLineageOpen}
        mode="create"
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
        onSubmit={(values) =>
          handleCreateLineageSubmit(
            values,
            selectedLineageNode ? String(selectedLineageNode.id) : null,
          )
        }
      />
    </WorkspaceFrame>
  );
};

export default LineagePage;
