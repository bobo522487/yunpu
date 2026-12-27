import { resolveProjectCapabilities } from '@yunpu/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  ArrowRight,
  Bell,
  BookOpen,
  CheckCircle2,
  FileText,
  GitFork,
  Info,
  Megaphone,
  Pin,
  QrCode,
  Settings,
  UserCheck,
  UserPlus,
  UserRound,
  X,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useCensusPendingCountQuery } from '@/features/census/queries';
import { useMyPersonBinding } from '@/features/person-binding/useMyPersonBinding';
import { errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import { FamilySwitcherDropdown } from '@/components/layout/family-switcher-dropdown';
import { WorkspaceFrame } from '@/components/layout/workspace-frame';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import {
  createProject,
  createProjectInvite,
  updateProject,
  type LatestUpdateItem,
  type ProjectRecord,
} from '../api';
import {
  AssetEditorModal,
  type AssetEditorSubmitValues,
} from '../components/AssetEditorModal';
import { CreateFamilyWizardModal } from '../components/CreateFamilyWizardModal';
import type { CreateFamilyWizardSubmitValues } from '../domain/createFamilyWizard';
import { FamilyCoverCarousel } from '../components/FamilyCoverCarousel';
import InviteLinkDialog from '../components/InviteLinkDialog';
import { deriveFamilyProgress, type FamilyProgressStep } from '../domain/familyProgress';
import { toCreateProjectPayload } from '../projectPayload';
import {
  dashboardKeys,
  invalidateVisibleProjects,
  useFamilyLayoutConfigQuery,
  useFamilyRemindersQuery,
  useProjectQuery,
  useProjectStatsQuery,
  useVisibleProjectsQuery,
} from '../queries';

export interface FamilyHomePageProps {
  projectId: string;
}

const HOME_LATEST_UPDATES_LIMIT = 5;

const STEP_ICONS: Record<FamilyProgressStep['id'], React.ComponentType<{ className?: string }>> = {
  lineage: GitFork,
  articles: FileText,
  books: BookOpen,
};

const UPDATE_TAG_BADGE_CLASS: Record<LatestUpdateItem['tag'], string> = {
  announcement:
    'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300',
  added:
    'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300',
  updated:
    'border-sky-500/30 bg-sky-500/10 text-sky-800 dark:text-sky-300',
  birthday:
    'border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-rose-300',
  memorial:
    'border-slate-500/30 bg-slate-500/10 text-slate-700 dark:text-slate-300',
  festival:
    'border-primary/30 bg-primary/10 text-primary',
};

function formatUpdateTime(item: LatestUpdateItem): string {
  if (typeof item.daysUntil === 'number') {
    if (item.daysUntil === 0) return '今天';
    if (item.daysUntil === 1) return '明天';
    return `${item.daysUntil} 天后`;
  }
  if (!item.occurredAt) return '';
  const date = new Date(item.occurredAt);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  if (diffMs >= 0 && diffMs < 60_000) return '刚刚';
  if (diffMs >= 0 && diffMs < 3_600_000) {
    return `${Math.floor(diffMs / 60_000)} 分钟前`;
  }
  if (diffMs >= 0 && diffMs < 86_400_000) {
    return `${Math.floor(diffMs / 3_600_000)} 小时前`;
  }
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return y === now.getFullYear() ? `${m}-${d}` : `${y}-${m}-${d}`;
}

/**
 * 单家族首页（画廊书封切换舞台 + 封面浮动毛玻璃图标操作组，ADR-0174 / ADR-0180）：
 * - 首屏居中呈现小程序同款横向书封画廊（左侧「+ 新建家族」槽位，默认居中当前家族）；
 * - 去掉封面下方重复标题/堂号文字，将「家族信息 / 家族设置 / 邀请族人」收束为当前书封底部的无文字浮动图标胶囊；
 * - 指示条下方直接衔接「录族人 / 写谱文 / 编成书」三步卡片（融合推荐下一步高亮与完成态统计）；
 * - 向下滚动自然呈现「最新动态」（最多 5 条，支持点击直达）。
 */
export const FamilyHomePage: React.FC<FamilyHomePageProps> = ({
  projectId,
}) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const setActiveProjectId = useWorkspaceStore((s) => s.setActiveProjectId);

  const {
    data: project,
    isLoading: projectLoading,
    isError: projectError,
    error: projectErrObj,
  } = useProjectQuery(projectId);
  const visibleProjectsQuery = useVisibleProjectsQuery();
  const { data: stats } = useProjectStatsQuery(projectId, {
    enabled: Boolean(projectId),
  });
  const { data: familyLayoutRecord } = useFamilyLayoutConfigQuery(projectId, {
    enabled: Boolean(projectId),
  });
  const remindersQuery = useFamilyRemindersQuery(projectId, {
    enabled: Boolean(projectId) && Boolean(project),
  });

  const capabilities = resolveProjectCapabilities(project?.myRole);
  const canWrite = !capabilities.isViewer;
  const canAccessSettings = capabilities.canAccessSettings;
  const canManageMembers = capabilities.canManageMembers;

  const { data: censusPending } = useCensusPendingCountQuery(
    projectId,
    Boolean(projectId) && Boolean(project) && canWrite,
  );
  const myBindingQuery = useMyPersonBinding(projectId);
  const pendingCensusCount = censusPending?.pendingCount ?? 0;
  const pendingJoinRequestCount = stats?.pendingJoinRequestCount ?? 0;
  const [dismissedUnboundProjectIds, setDismissedUnboundProjectIds] = useState<
    Record<string, boolean>
  >({});

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [creatingProject, setCreatingProject] = useState(false);
  const [createProjectError, setCreateProjectError] = useState<string | null>(null);

  const [infoModalOpen, setInfoModalOpen] = useState(false);
  const [savingInfo, setSavingInfo] = useState(false);
  const [saveInfoError, setSaveInfoError] = useState<string | null>(null);

  const [creatingInvite, setCreatingInvite] = useState(false);
  const [inviteDialogUrl, setInviteDialogUrl] = useState<string | null>(null);

  const personCount = stats?.totalPersons ?? project?.personCount ?? 0;
  const lineageCount = stats?.lineageCount ?? project?.lineageCount ?? 0;
  const articleCount = stats?.articleCount ?? project?.articleCount ?? 0;
  const bookCount = stats?.bookCount ?? project?.bookCount ?? 0;

  const carouselProjects = useMemo(() => {
    const items = visibleProjectsQuery.data?.items ?? [];
    if (!project) return items;
    if (items.some((item) => item.id === project.id)) {
      return items;
    }
    return [project, ...items];
  }, [visibleProjectsQuery.data?.items, project]);

  const latestUpdates = useMemo(
    () =>
      (remindersQuery.data?.latestUpdates ?? []).slice(
        0,
        HOME_LATEST_UPDATES_LIMIT,
      ),
    [remindersQuery.data?.latestUpdates],
  );

  const progress = useMemo(
    () =>
      deriveFamilyProgress({
        personCount,
        lineageCount,
        articleCount,
        bookCount,
        pendingCensusCount,
        canWrite,
      }),
    [
      personCount,
      lineageCount,
      articleCount,
      bookCount,
      pendingCensusCount,
      canWrite,
    ],
  );

  const recommendedStepId: FamilyProgressStep['id'] = useMemo(() => {
    if (!canWrite) {
      return bookCount > 0 ? 'books' : 'lineage';
    }
    if (personCount === 0) return 'lineage';
    return 'books';
  }, [canWrite, bookCount, personCount]);

  const handleSelectProject = (target: ProjectRecord) => {
    if (target.id === project?.id) return;
    setActiveProjectId(target.id);
    void navigate({
      to: '/projects/$projectId',
      params: { projectId: target.id },
    });
  };

  const handleOpenActiveCover = () => {
    if (!project) return;
    void navigate({
      to: progress.primaryAction.to,
      params: { projectId: project.id },
    });
  };

  const handleCreateProject = async (values: CreateFamilyWizardSubmitValues) => {
    setCreatingProject(true);
    setCreateProjectError(null);
    try {
      const created = await createProject(toCreateProjectPayload(values));
      await invalidateVisibleProjects(queryClient);
      setActiveProjectId(created.id);
      setCreateModalOpen(false);
      toast.success(`已创建家族「${created.name}」`);
      void navigate({
        to: '/projects/$projectId',
        params: { projectId: created.id },
      });
    } catch (err) {
      setCreateProjectError(errorMessage(err));
    } finally {
      setCreatingProject(false);
    }
  };

  const handleSaveBasicInfo = async (values: AssetEditorSubmitValues) => {
    if (!project) return;
    setSavingInfo(true);
    setSaveInfoError(null);
    try {
      const updated = await updateProject(project.id, {
        name: values.name,
        surname: values.surname ?? '',
        ancestor: values.ancestor ?? '',
        junwang: values.junwang ?? '',
        hallName: values.hallName ?? '',
        originText: values.originText ?? '',
        description: values.description ?? '',
        version: project.version,
      });
      await Promise.all([
        invalidateVisibleProjects(queryClient),
        queryClient.invalidateQueries({
          queryKey: dashboardKeys.project(project.id),
        }),
      ]);
      setInfoModalOpen(false);
      toast.success(`已更新家族「${updated.name}」基本信息`);
    } catch (err) {
      setSaveInfoError(errorMessage(err));
    } finally {
      setSavingInfo(false);
    }
  };

  const handleQuickInvite = async () => {
    if (!project || !canManageMembers || creatingInvite) return;
    setCreatingInvite(true);
    try {
      const result = await createProjectInvite(project.id, {
        kind: 'link',
        role: 'viewer',
        requireApproval: true,
      });
      if (result.inviteUrl) {
        setInviteDialogUrl(result.inviteUrl);
      } else {
        toast.success('已生成邀请链接');
      }
      await queryClient.invalidateQueries({
        queryKey: dashboardKeys.projectInvites(project.id, { limit: 50 }),
      });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleUpdateClick = (item: LatestUpdateItem) => {
    if (!project) return;
    if (item.targetKind === 'article') {
      void navigate({
        to: '/projects/$projectId/articles',
        params: { projectId: project.id },
      });
      return;
    }
    if (item.targetKind === 'book') {
      void navigate({
        to: '/projects/$projectId/books',
        params: { projectId: project.id },
      });
      return;
    }
    if (item.targetKind === 'announcement' && canAccessSettings) {
      void navigate({
        to: '/projects/$projectId/settings',
        params: { projectId: project.id },
        search: { section: 'announcements' },
      });
      return;
    }
    if (item.targetKind === 'person' || item.targetKind === 'calendar') {
      void navigate({
        to: '/projects/$projectId/lineage',
        params: { projectId: project.id },
      });
    }
  };

  if (projectLoading && !project) {
    return (
      <div className="mx-auto flex w-full max-w-4xl flex-col items-center gap-6 px-6 py-10">
        <div className="h-[298px] w-[212px] animate-pulse rounded-[6px] bg-muted/50" />
        <div className="grid w-full max-w-3xl grid-cols-1 gap-3 sm:grid-cols-3">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-24 animate-pulse rounded-2xl bg-muted/40"
            />
          ))}
        </div>
      </div>
    );
  }

  if (projectError || !project) {
    return (
      <div className="mx-auto w-full max-w-3xl px-6 py-12">
        <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-6 space-y-4">
          <h1 className="text-base font-semibold text-destructive">
            无法加载当前家族首页
          </h1>
          <p className="text-sm text-muted-foreground">
            {projectError ? errorMessage(projectErrObj) : '未找到对应家族记录。'}
          </p>
          <Button variant="outline" size="sm" asChild>
            <Link to="/projects">返回我的家族</Link>
          </Button>
        </div>
      </div>
    );
  }

  const myBoundPerson =
    myBindingQuery.data?.boundPerson ?? project.myBoundPerson ?? null;
  const myPendingBindRequest = myBindingQuery.data?.pendingRequest ?? null;
  const showUnboundReminder =
    canManageMembers &&
    !myBindingQuery.isLoading &&
    !myBoundPerson &&
    !dismissedUnboundProjectIds[project.id];

  const hasPendingReminders =
    canWrite &&
    canAccessSettings &&
    (pendingCensusCount > 0 || pendingJoinRequestCount > 0);

  const activeCoverActions =
    canAccessSettings || canManageMembers ? (
      <div
        data-testid="family-home-action-dock"
        role="toolbar"
        aria-label="家族快捷操作"
        className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/55 p-1 text-white shadow-lg backdrop-blur-md"
      >
        {canAccessSettings && (
          <>
            <button
              type="button"
              data-testid="family-home-info-btn"
              aria-label="家族信息"
              title="家族信息"
              onClick={() => {
                setSaveInfoError(null);
                setInfoModalOpen(true);
              }}
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-white/90 transition-colors hover:bg-white/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
            >
              <Info className="h-4 w-4" aria-hidden="true" />
            </button>
            <Link
              to="/projects/$projectId/settings"
              params={{ projectId: project.id }}
              search={{ section: 'settings' }}
              data-testid="family-home-settings-btn"
              aria-label="家族设置"
              title="家族设置"
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-white/90 transition-colors hover:bg-white/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
            </Link>
          </>
        )}
        {canManageMembers && (
          <button
            type="button"
            disabled={creatingInvite}
            data-testid="family-home-invite-btn"
            aria-label="邀请族人"
            title={creatingInvite ? '生成邀请链接中…' : '邀请族人'}
            onClick={() => void handleQuickInvite()}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-white/90 transition-colors hover:bg-white/20 hover:text-white disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
          >
            <UserPlus
              className={cn('h-4 w-4', creatingInvite && 'animate-pulse')}
              aria-hidden="true"
            />
          </button>
        )}
      </div>
    ) : undefined;

  return (
    <WorkspaceFrame
      scrollable
      headerLeading={<FamilySwitcherDropdown projectId={project.id} />}
    >
    <div
      data-testid="family-home-page"
      className="min-h-full bg-background"
    >
      <div className="mx-auto w-full max-w-4xl px-5 sm:px-8 pt-5 pb-10 space-y-8">
        {/* 首屏：一屏一卷书封画廊（封面内置浮动毛玻璃图标组）+ 3 步修谱 */}
        <section
          data-testid="family-home-gallery-stage"
          className="flex flex-col items-center space-y-5"
        >
          {/* 维持页面无障碍标题层级，视觉上直接由族谱书封呈现家族名与堂号 */}
          <h1 className="sr-only">{project.name}</h1>

          {/* 顶部条件状态胶囊（仅只读角色、未绑定本人或存在待审采丁/入族申请时浮现） */}
          {(hasPendingReminders || showUnboundReminder || !canWrite) && (
            <div className="flex flex-wrap items-center justify-center gap-2">
              {!canWrite && (
                <span className="inline-flex items-center rounded-full border border-border bg-muted/60 px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                  只读阅览
                </span>
              )}
              {showUnboundReminder && (
                <span
                  data-testid="family-home-unbound-pill"
                  className="inline-flex items-center rounded-full border border-primary/30 bg-primary/8 text-xs font-medium text-primary transition-colors hover:bg-primary/12"
                >
                  <Link
                    to="/projects/$projectId/settings"
                    params={{ projectId: project.id }}
                    search={{ section: 'requests' }}
                    className="inline-flex items-center gap-1.5 rounded-l-full py-1 pl-3 pr-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {myPendingBindRequest
                        ? `绑定审批中：${myPendingBindRequest.personName}`
                        : '未绑定本人 · 去绑定'}
                    </span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </Link>
                  <button
                    type="button"
                    aria-label="收起未绑定本人提醒"
                    title="收起提醒"
                    onClick={() =>
                      setDismissedUnboundProjectIds((prev) => ({
                        ...prev,
                        [project.id]: true,
                      }))
                    }
                    className="mr-0.5 inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-primary/70 transition-colors hover:bg-primary/15 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                </span>
              )}
              {hasPendingReminders && pendingCensusCount > 0 && (
                <Link
                  to="/projects/$projectId/settings"
                  params={{ projectId: project.id }}
                  search={{ section: 'census' }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-800 dark:text-amber-200 transition-colors hover:bg-amber-500/15"
                >
                  <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>有 {pendingCensusCount} 条采丁待审核</span>
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </Link>
              )}
              {hasPendingReminders && pendingJoinRequestCount > 0 && (
                <Link
                  to="/projects/$projectId/settings"
                  params={{ projectId: project.id }}
                  search={{ section: 'requests' }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-800 dark:text-amber-200 transition-colors hover:bg-amber-500/15"
                >
                  <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>有 {pendingJoinRequestCount} 条入族申请待审批</span>
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </Link>
              )}
            </div>
          )}

          {/* 中央横向书封画廊轮播（左侧「+ 新建家族」，默认居中当前家族，底部浮动毛玻璃图标组） */}
          <FamilyCoverCarousel
            projects={carouselProjects}
            currentProjectId={project.id}
            activeFamilyLayoutConfig={familyLayoutRecord?.layoutConfig}
            activeCoverActions={activeCoverActions}
            onSelectProject={handleSelectProject}
            onOpenActiveCover={handleOpenActiveCover}
            onCreateFamily={() => {
              setCreateProjectError(null);
              setCreateModalOpen(true);
            }}
          />

          {/* 录族人 / 写谱文 / 编成书 三步卡片（融合推荐下一步高亮） */}
          <div
            data-testid="family-home-steps-grid"
            className="grid w-full max-w-3xl grid-cols-1 gap-3 pt-1 sm:grid-cols-3"
          >
            {progress.steps.map((step) => {
              const Icon = STEP_ICONS[step.id];
              const isRecommended = step.id === recommendedStepId;
              return (
                <Link
                  key={step.id}
                  to={step.to}
                  params={{ projectId: project.id }}
                  data-testid={`family-home-step-${step.id}`}
                  className={cn(
                    'group relative flex flex-col justify-between gap-3 rounded-2xl border p-4 transition-[border-color,background-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary motion-reduce:transition-none motion-reduce:hover:translate-y-0',
                    isRecommended
                      ? 'border-primary/45 bg-primary/[0.04] ring-1 ring-primary/15 shadow-xs hover:bg-primary/[0.07]'
                      : 'border-border/80 bg-card hover:border-primary/35 hover:bg-muted/30',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={cn(
                        'flex h-9 w-9 items-center justify-center rounded-xl transition-colors',
                        isRecommended
                          ? 'bg-primary text-primary-foreground shadow-xs'
                          : step.done
                            ? 'bg-primary/10 text-primary'
                            : 'bg-muted text-muted-foreground group-hover:bg-primary/10 group-hover:text-primary',
                      )}
                    >
                      <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                    </span>

                    <div className="flex items-center gap-1.5">
                      {isRecommended && (
                        <span className="inline-flex items-center rounded-full bg-primary/12 px-2 py-0.5 text-[11px] font-semibold text-primary">
                          {canWrite ? '下一步' : '推荐'}
                        </span>
                      )}
                      {step.done && (
                        <CheckCircle2
                          className="h-4 w-4 text-primary"
                          aria-label="已完成"
                        />
                      )}
                    </div>
                  </div>

                  <div className="flex items-end justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <span className="block text-[15px] font-semibold text-foreground">
                        {step.title}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {step.summary}
                      </span>
                    </div>
                    <ArrowRight
                      className={cn(
                        'h-4 w-4 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5',
                        isRecommended
                          ? 'text-primary'
                          : 'text-muted-foreground/60 group-hover:text-primary',
                      )}
                      aria-hidden="true"
                    />
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {/* 首屏下方：最新动态（与小程序一致，向下滚动查看，最多 5 条） */}
        <section
          data-testid="family-home-latest-updates"
          className="mx-auto w-full max-w-3xl rounded-2xl border border-border/80 bg-card p-5 sm:p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-primary" aria-hidden="true" />
              <h2 className="text-base font-semibold text-foreground">
                最新动态
              </h2>
              {latestUpdates.length > 0 && (
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
                  {latestUpdates.length}
                </span>
              )}
            </div>
            {canAccessSettings && (
              <Link
                to="/projects/$projectId/settings"
                params={{ projectId: project.id }}
                search={{ section: 'announcements' }}
                className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-primary transition-colors"
              >
                <Megaphone className="h-3.5 w-3.5" aria-hidden="true" />
                <span>管理家族公告</span>
              </Link>
            )}
          </div>

          {remindersQuery.isLoading ? (
            <div className="space-y-2.5">
              {[1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="h-14 animate-pulse rounded-xl bg-muted/40"
                />
              ))}
            </div>
          ) : remindersQuery.isError ? (
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-6 text-center space-y-2">
              <p className="text-sm font-medium text-destructive">
                最新动态加载失败
              </p>
              <p className="text-xs text-muted-foreground">
                {errorMessage(remindersQuery.error)}
              </p>
            </div>
          ) : latestUpdates.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border/80 bg-muted/20 px-4 py-8 text-center space-y-1.5">
              <p className="text-sm font-medium text-foreground">
                暂无家族动态
              </p>
              <p className="text-xs text-muted-foreground">
                新增族人、撰写谱文、编撰谱书、发布家族公告以及生辰忌日与节庆提醒都会在这里实时汇聚。
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border/60">
              {latestUpdates.map((item) => {
                const timeLabel = formatUpdateTime(item);
                const clickable =
                  item.targetKind === 'person' ||
                  item.targetKind === 'article' ||
                  item.targetKind === 'book' ||
                  item.targetKind === 'calendar' ||
                  (item.targetKind === 'announcement' && canAccessSettings);
                const detailText =
                  item.summary || item.announcementContent || '';

                return (
                  <div
                    key={item.id}
                    data-testid="family-home-update-item"
                    onClick={
                      clickable ? () => handleUpdateClick(item) : undefined
                    }
                    role={clickable ? 'button' : undefined}
                    tabIndex={clickable ? 0 : undefined}
                    onKeyDown={
                      clickable
                        ? (e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleUpdateClick(item);
                            }
                          }
                        : undefined
                    }
                    className={`flex items-start justify-between gap-3 py-3 first:pt-1 last:pb-1 ${
                      clickable
                        ? 'cursor-pointer rounded-lg px-2 -mx-2 transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
                        : ''
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex shrink-0 items-center rounded-md border px-1.5 py-0.5 text-[11px] font-medium ${UPDATE_TAG_BADGE_CLASS[item.tag]}`}
                        >
                          {item.tagLabel}
                        </span>
                        {item.isPinned && (
                          <span className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                            <Pin className="h-3 w-3" aria-hidden="true" />
                            置顶
                          </span>
                        )}
                        <span className="truncate text-sm font-medium text-foreground">
                          {item.title}
                        </span>
                      </div>
                      {detailText && (
                        <p className="line-clamp-2 text-xs text-muted-foreground leading-relaxed">
                          {detailText}
                        </p>
                      )}
                    </div>
                    {timeLabel && (
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground pt-0.5">
                        {timeLabel}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* 新建家族三步向导弹窗（由轮播最左侧「+ 新建家族」触发，ADR-0183） */}
      {createModalOpen && (
        <CreateFamilyWizardModal
          open={createModalOpen}
          submitting={creatingProject}
          error={createProjectError}
          onClose={() => {
            if (!creatingProject) setCreateModalOpen(false);
          }}
          onSubmit={(values) => void handleCreateProject(values)}
        />
      )}

      {/* 邀请族人链接与二维码弹窗（ADR-0180） */}
      {inviteDialogUrl && (
        <InviteLinkDialog
          inviteUrl={inviteDialogUrl}
          kind="link"
          onClose={() => setInviteDialogUrl(null)}
        />
      )}

      {/* 轻量家族基本信息编辑弹窗（ADR-0172） */}
      {canAccessSettings && (
        <AssetEditorModal
          open={infoModalOpen}
          mode="edit"
          kind="project"
          initialValue={{
            id: project.id,
            name: project.name,
            description: project.description ?? '',
            surname: project.surname ?? '',
            ancestor: project.ancestor ?? '',
            junwang: project.junwang ?? '',
            hallName: project.hallName ?? '',
            originText: project.originText ?? '',
            status: project.status,
            projectLevel: project.projectLevel,
          }}
          submitting={savingInfo}
          error={saveInfoError}
          onClose={() => {
            if (!savingInfo) setInfoModalOpen(false);
          }}
          onSubmit={(values) => void handleSaveBasicInfo(values)}
        />
      )}
    </div>
    </WorkspaceFrame>
  );
};

export default FamilyHomePage;
