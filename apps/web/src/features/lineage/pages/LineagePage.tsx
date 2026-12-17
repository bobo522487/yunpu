import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  FolderOpen,
  GitFork,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { useNavigate } from '@tanstack/react-router';
import { Button } from '@/components/ui/button';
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
import { toast } from 'sonner';
import { useAuthStore } from '../../auth/useAuthStore';
import { BindPersonSmsModal } from '../../person-binding/BindPersonSmsModal';
import { SelfBindWizardModal } from '../../person-binding/SelfBindWizardModal';
import { hasSkippedSelfBindWizard } from '../../person-binding/selfBindWizard';
import {
  useLineageSelfBinding,
  useResolvedSelfBinding,
} from '../hooks/useLineageSelfBinding';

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

  const resolvedBinding = useResolvedSelfBinding({
    projectId: activeProjectId,
    chartId,
    fallbackBoundPerson: activeProject?.myBoundPerson,
    fallbackSuggestedPerson: activeProject?.suggestedBindPerson,
  });
  const effectiveSelectedPersonId =
    !activeProjectId || !chartId || isFolderSelected ? null : selectedPersonId;
  const session = useLineageSession({
    projectId: activeProjectId,
    lineage: activeLineage,
    clanSurname: effectiveSurname,
    selectedPersonId: effectiveSelectedPersonId,
    wufuRootPersonId: resolvedBinding.wufuRootPersonId,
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

  const selfBinding = useLineageSelfBinding({
    projectId: activeProjectId,
    myRole: activeProject?.myRole,
    resolvedBinding,
    chartPersons,
    selectedPersonId: selectedPerson?.id ?? null,
    graphIndex: session.graphIndex,
    onSelectPerson: handleSelectPersonForSelf,
    onFocusPerson: handleFocusBoundPerson,
  });

  const authUser = useAuthStore((s) => s.user);
  const { canDirectBind } = resolveProjectCapabilities(activeProject?.myRole);
  const [manualWizardOpen, setManualWizardOpen] = useState(false);
  const [dismissedAutoWizardIds, setDismissedAutoWizardIds] = useState<
    Record<string, boolean>
  >({});
  const [dismissedFindBannerIds, setDismissedFindBannerIds] = useState<
    Record<string, boolean>
  >({});

  const autoWizardOpen = Boolean(
    activeProjectId &&
      activeProject &&
      !resolvedBinding.myBoundPerson &&
      !dismissedAutoWizardIds[activeProjectId] &&
      !hasSkippedSelfBindWizard(activeProjectId),
  );
  const selfBindWizardOpen = manualWizardOpen || autoWizardOpen;

  const handleCloseSelfBindWizard = useCallback(() => {
    setManualWizardOpen(false);
    if (activeProjectId) {
      setDismissedAutoWizardIds((prev) => ({
        ...prev,
        [activeProjectId]: true,
      }));
    }
  }, [activeProjectId]);

  const pendingCrossLineageFocusRef = useRef<{
    lineageId: string;
    personId: string;
  } | null>(null);

  const handleLocateFromWizard = useCallback(
    (targetLineageId: string, targetPersonId: string) => {
      if (!activeProjectId) return;
      if (targetLineageId && targetLineageId !== chartId) {
        if (targetPersonId) {
          pendingCrossLineageFocusRef.current = {
            lineageId: targetLineageId,
            personId: targetPersonId,
          };
        }
        selectNode(activeProjectId, targetLineageId);
        return;
      }
      if (targetLineageId && targetPersonId) {
        selectPersonStore(activeProjectId, targetLineageId, targetPersonId);
        handleFocusBoundPerson(targetPersonId);
      }
    },
    [
      activeProjectId,
      chartId,
      selectNode,
      selectPersonStore,
      handleFocusBoundPerson,
    ],
  );

  useEffect(() => {
    setAddRelativeContext(null);
    const pending = pendingCrossLineageFocusRef.current;
    if (pending && activeProjectId && chartId === pending.lineageId) {
      pendingCrossLineageFocusRef.current = null;
      selectPersonStore(activeProjectId, chartId, pending.personId);
      handleFocusBoundPerson(pending.personId);
      return;
    }
    setCanvasFocusRequest(null);
    setCanvasHighlightPersonId(null);
    if (activeProjectId && chartId) {
      selectPersonStore(activeProjectId, chartId, null);
    }
  }, [activeProjectId, chartId, selectPersonStore, handleFocusBoundPerson]);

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
  ) => {
    if (!chartId) return;
    const wasInspectorOpen = Boolean(selectedPersonId);
    const created = await session.addRelative(context, payload);
    if (!created) return;
    setCanvasFocusRequest({ personId: created.selectId, nonce: Date.now() });
    if (wasInspectorOpen) {
      setCanvasHighlightPersonId(null);
      selectPersonStore(activeProjectId, chartId, created.selectId);
    } else {
      setCanvasHighlightPersonId(created.selectId);
    }
    setAddRelativeContext(null);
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
        正在加载谱系工作区...
      </div>
    );
  }

  if (lineageTree.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center p-6 bg-background">
        <div className="max-w-md w-full rounded-xl border border-dashed border-border bg-card p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-[var(--surface-subtle)] border border-border mx-auto flex items-center justify-center text-primary">
            <GitFork size={22} />
          </div>
          <div className="space-y-1.5">
            <h2 className="yp-h2 text-foreground">暂无谱系图谱</h2>
            <p className="text-[13px] text-muted-foreground leading-relaxed">
              为当前家族新建一份谱系图以录入始迁祖及后裔脉络。
            </p>
          </div>
          <div className="flex items-center justify-center gap-2.5 pt-1">
            <Button
              size="sm"
              onClick={() => {
                setCreateError(null);
                setIsCreateLineageOpen(true);
              }}
            >
              <Plus size={14} /> 新建谱系图
            </Button>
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
            progenitor: activeProject?.ancestor || '',
            startGeneration: 1,
            region: null,
          }}
          onClose={() => setIsCreateLineageOpen(false)}
          onSubmit={(values) => handleCreateLineageSubmit(values, null)}
        />
      </div>
    );
  }

  if (!isFolderSelected) {
    return (
      <div className="flex-1 flex flex-col min-h-0 h-full min-w-0 overflow-hidden bg-background">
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
            {!selfBinding.suggestion &&
              activeProjectId &&
              !resolvedBinding.myBoundPerson &&
              !dismissedFindBannerIds[activeProjectId] && (
                <div className="shrink-0 flex items-center justify-between gap-3 px-4 py-2 bg-primary/5 border-b border-primary/15 text-[13px]">
                  <span className="text-foreground">
                    还未绑定自己在谱系中的位置？填写基本资料，跨全家族谱系快速查找并绑定。
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      className="h-7 px-2.5 text-xs"
                      onClick={() => setManualWizardOpen(true)}
                    >
                      找到并绑定自己
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-xs text-muted-foreground"
                      onClick={() =>
                        setDismissedFindBannerIds((prev) => ({
                          ...prev,
                          [activeProjectId]: true,
                        }))
                      }
                    >
                      收起
                    </Button>
                  </div>
                </div>
              )}
            {selfBinding.suggestion && (
              <div className="shrink-0 flex items-center justify-between gap-3 px-4 py-2 bg-emerald-500/10 border-b border-emerald-500/20 text-[13px]">
                <span className="text-foreground">
                  检测到谱系中的「
                  <strong className="font-semibold">
                    {selfBinding.suggestion.displayName}
                  </strong>
                  」预留了您的手机号，绑定后可高亮「我」并自动计算亲属称谓。
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    className="h-7 px-2.5 text-xs"
                    onClick={selfBinding.suggestion.onAccept}
                  >
                    验证绑定为我
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-xs text-muted-foreground"
                    onClick={selfBinding.suggestion.onDismiss}
                  >
                    暂不
                  </Button>
                </div>
              </div>
            )}
            {session.isPending && !session.graphData ? (
              <div className="flex-1 flex items-center justify-center text-[13px] text-muted-foreground">
                正在加载谱系图谱数据...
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
                  selfBoundPersonId={
                    resolvedBinding.canLocateMe ? selfBinding.selfBoundPersonId : null
                  }
                  onInitialLocateSelf={setCanvasHighlightPersonId}
                  onLocateMe={selfBinding.onLocateMe}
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
                selfBinding={selfBinding.panelBinding}
              />
            </>
          )}
        </div>

        {activeProjectId && <BindPersonSmsModal {...selfBinding.smsModal} />}

        {activeProjectId && (
          <SelfBindWizardModal
            open={selfBindWizardOpen}
            projectId={activeProjectId}
            canDirectBind={canDirectBind}
            accountPhone={authUser?.phoneNumber ?? null}
            suggestedBindPerson={resolvedBinding.suggestedBindPerson}
            onClose={handleCloseSelfBindWizard}
            onLocateInLineage={handleLocateFromWizard}
            onBound={(bound) => {
              handleCloseSelfBindWizard();
              handleLocateFromWizard(bound.lineageId, bound.personId);
              toast.success(
                `已绑定为 ${bound.displayName}，已为您定位到所在谱系，点击任意族人可查看亲属称谓`,
              );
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
            onSubmit={(ctx, payload) => void handleConfirmAddRelative(ctx, payload)}
          />
        )}
      </div>
    );
  }

  return (
    <div className="flex-1 h-full overflow-y-auto bg-background">
      <div className="max-w-5xl mx-auto px-4 md:px-8 py-7 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-border">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl border border-border bg-[var(--surface-subtle)] flex items-center justify-center text-primary shrink-0">
              <GitFork size={18} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h1 className="yp-h2 text-foreground truncate">
                  {selectedLineageNode.data?.name || '谱系'}
                </h1>
                <span className="text-[12px] text-muted-foreground truncate">
                  {activeProject?.hallName || activeProject?.name}
                </span>
              </div>
              <p className="text-[13px] text-muted-foreground mt-0.5">
                梳理家族世代传承、支派脉络与成员亲属关系树。
              </p>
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
              <ArrowLeft size={14} /> 返回工作台概览
            </Button>
          </div>
        </div>

        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[14px] font-semibold text-foreground">
              <FolderOpen size={16} className="text-primary" />
              <span>{selectedLineageNode.data?.name}</span>
              <span className="text-[12px] font-medium text-muted-foreground tabular-nums">
                ({selectedLineageNode.children?.length || 0} 份谱系图)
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
              <Plus size={14} /> 新增谱系图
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
                该分组下暂无谱系图，可直接点击上方「新增谱系图」或从左侧拖拽节点移入。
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
    </div>
  );
};

export default LineagePage;
