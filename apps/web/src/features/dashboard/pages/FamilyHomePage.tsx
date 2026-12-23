import { resolveProjectCapabilities } from '@yunpu/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  ArrowLeftRight,
  ArrowRight,
  Bell,
  CheckCircle2,
  Info,
  Megaphone,
  Pin,
  QrCode,
  Settings,
  Sparkles,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { FamilyIcon } from '@/components/common/FamilyIcon';
import { Button } from '@/components/ui/button';
import { useCensusPendingCountQuery } from '@/features/census/queries';
import { errorMessage } from '@/lib/api';
import {
  createProjectInvite,
  updateProject,
  type LatestUpdateItem,
} from '../api';
import {
  AssetEditorModal,
  type AssetEditorSubmitValues,
} from '../components/AssetEditorModal';
import { FamilySwitcherModal } from '../components/FamilySwitcherModal';
import InviteLinkDialog from '../components/InviteLinkDialog';
import { deriveFamilyProgress } from '../domain/familyProgress';
import {
  dashboardKeys,
  invalidateVisibleProjects,
  useFamilyLayoutConfigQuery,
  useFamilyRemindersQuery,
  useProjectQuery,
  useProjectStatsQuery,
} from '../queries';

export interface FamilyHomePageProps {
  projectId: string;
}

const HOME_LATEST_UPDATES_LIMIT = 5;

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
 * 单家族首页（修谱总览工作台，ADR-0174 / ADR-0180）：
 * - 顶部家族名片 + 右上角「切换家族（弹窗）/ 邀请族人（弹窗）/ 家族信息（弹窗）/ 家族设置（独立页）」；
 * - 中部「3 步修谱进度条 + 动态唯一主按钮」让新手一眼知道下一步点哪；
 * - 下方主区展示「最新动态」（公告、新增/更新动态、生辰忌日与节庆提醒，支持点击直达）。
 */
export const FamilyHomePage: React.FC<FamilyHomePageProps> = ({
  projectId,
}) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const {
    data: project,
    isLoading: projectLoading,
    isError: projectError,
    error: projectErrObj,
  } = useProjectQuery(projectId);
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
  const pendingCensusCount = censusPending?.pendingCount ?? 0;
  const pendingJoinRequestCount = stats?.pendingJoinRequestCount ?? 0;

  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [infoModalOpen, setInfoModalOpen] = useState(false);
  const [savingInfo, setSavingInfo] = useState(false);
  const [saveInfoError, setSaveInfoError] = useState<string | null>(null);

  const [creatingInvite, setCreatingInvite] = useState(false);
  const [inviteDialogUrl, setInviteDialogUrl] = useState<string | null>(null);

  const personCount = stats?.totalPersons ?? project?.personCount ?? 0;
  const lineageCount = stats?.lineageCount ?? project?.lineageCount ?? 0;
  const articleCount = stats?.articleCount ?? project?.articleCount ?? 0;
  const bookCount = stats?.bookCount ?? project?.bookCount ?? 0;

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

  const iconProject = useMemo(() => {
    if (!project) return null;
    return {
      ...project,
      ...(familyLayoutRecord?.layoutConfig
        ? { defaultLayoutConfig: familyLayoutRecord.layoutConfig }
        : {}),
    };
  }, [project, familyLayoutRecord]);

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
      <div className="mx-auto w-full max-w-5xl px-6 py-8 space-y-6">
        <div className="h-16 animate-pulse rounded-2xl bg-muted/50" />
        <div className="h-52 animate-pulse rounded-2xl bg-muted/40" />
        <div className="h-64 animate-pulse rounded-2xl bg-muted/40" />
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

  const metaTags = [
    project.surname ? `${project.surname}氏` : '',
    project.hallName || '',
    project.junwang || '',
    project.originText || '',
  ].filter(Boolean);

  return (
    <div
      data-testid="family-home-page"
      className="h-full overflow-y-auto bg-background"
    >
      <div className="mx-auto w-full max-w-5xl px-5 sm:px-8 py-6 sm:py-8 space-y-6">
        {/* 顶部家族名片 + 右上角操作区 */}
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="shrink-0">
              <FamilyIcon project={iconProject} size="lg" />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground truncate">
                  {project.name}
                </h1>
                {!canWrite && (
                  <span className="inline-flex items-center rounded-full border border-border bg-muted/60 px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                    只读阅览
                  </span>
                )}
              </div>
              {metaTags.length > 0 ? (
                <p className="text-sm text-muted-foreground truncate">
                  {metaTags.join(' · ')}
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  家族修谱总览 · 随时从这里接着修谱
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="family-home-switch-btn"
              onClick={() => setSwitcherOpen(true)}
              className="gap-1.5"
            >
              <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
              <span>切换家族</span>
            </Button>
            {canManageMembers && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={creatingInvite}
                data-testid="family-home-invite-btn"
                onClick={() => void handleQuickInvite()}
                className="gap-1.5"
              >
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                <span>{creatingInvite ? '生成中…' : '邀请族人'}</span>
              </Button>
            )}
            {canAccessSettings && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="family-home-info-btn"
                  onClick={() => {
                    setSaveInfoError(null);
                    setInfoModalOpen(true);
                  }}
                  className="gap-1.5"
                >
                  <Info className="h-4 w-4" aria-hidden="true" />
                  <span>家族信息</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  asChild
                  className="gap-1.5"
                >
                  <Link
                    to="/projects/$projectId/settings"
                    params={{ projectId: project.id }}
                    search={{ section: 'settings' }}
                    data-testid="family-home-settings-btn"
                  >
                    <Settings className="h-4 w-4" aria-hidden="true" />
                    <span>家族设置</span>
                  </Link>
                </Button>
              </>
            )}
          </div>
        </header>

        {/* 核心「下一步」傻瓜式引导卡 */}
        <section
          data-testid="family-home-next-step-card"
          className="rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/[0.06] via-card to-card p-5 sm:p-6 shadow-xs space-y-5"
        >
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{progress.badgeText}</span>
              </div>
              <h2 className="text-lg sm:text-xl font-bold tracking-tight text-foreground">
                {progress.headline}
              </h2>
              <p className="text-sm text-muted-foreground leading-relaxed">
                {progress.description}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Button
                size="lg"
                data-testid="family-home-primary-cta"
                onClick={() =>
                  void navigate({
                    to: progress.primaryAction.to,
                    params: { projectId: project.id },
                  })
                }
                className="gap-1.5 font-semibold"
              >
                <span>{progress.primaryAction.label}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
              {progress.secondaryAction && (
                <Button
                  variant="outline"
                  size="lg"
                  data-testid="family-home-secondary-cta"
                  onClick={() =>
                    void navigate({
                      to: progress.secondaryAction!.to,
                      params: { projectId: project.id },
                    })
                  }
                >
                  {progress.secondaryAction.label}
                </Button>
              )}
            </div>
          </div>

          {/* 3 步修谱进度条 */}
          <div className="pt-4 border-t border-border/70">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-medium text-muted-foreground">
                修谱 3 步进度
              </span>
              <span className="text-xs font-semibold tabular-nums text-primary">
                已完成 {progress.completedSteps} / {progress.totalSteps} 步
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {progress.steps.map((step) => (
                <Link
                  key={step.id}
                  to={step.to}
                  params={{ projectId: project.id }}
                  data-testid={`family-home-step-${step.id}`}
                  className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 transition-colors ${
                    step.done
                      ? 'border-primary/25 bg-primary/[0.04] hover:bg-primary/[0.08]'
                      : 'border-border/80 bg-background/80 hover:border-primary/35 hover:bg-muted/40'
                  }`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      step.done
                        ? 'bg-primary text-primary-foreground'
                        : 'border border-border bg-card text-muted-foreground'
                    }`}
                  >
                    {step.done ? (
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      step.stepNo
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-foreground">
                      {step.title}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {step.summary}
                    </span>
                  </span>
                </Link>
              ))}
            </div>
          </div>

          {/* 待办轻量提醒（有待审采丁或入族申请时才显示） */}
          {canWrite &&
            (pendingCensusCount > 0 || pendingJoinRequestCount > 0) && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {pendingCensusCount > 0 && canAccessSettings && (
                  <Link
                    to="/projects/$projectId/settings"
                    params={{ projectId: project.id }}
                    search={{ section: 'census' }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-800 dark:text-amber-200 hover:bg-amber-500/15"
                  >
                    <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      有 {pendingCensusCount} 条族人采丁信息待审核
                    </span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </Link>
                )}
                {pendingJoinRequestCount > 0 && canAccessSettings && (
                  <Link
                    to="/projects/$projectId/settings"
                    params={{ projectId: project.id }}
                    search={{ section: 'requests' }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-800 dark:text-amber-200 hover:bg-amber-500/15"
                  >
                    <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      有 {pendingJoinRequestCount} 条族人加入申请待审批
                    </span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </Link>
                )}
              </div>
            )}
        </section>

        {/* 最新动态（ADR-0139 / ADR-0180） */}
        <section
          data-testid="family-home-latest-updates"
          className="rounded-2xl border border-border/80 bg-card p-5 sm:p-6 space-y-4"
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

      {/* 切换家族弹窗（ADR-0180） */}
      {switcherOpen && (
        <FamilySwitcherModal
          open={switcherOpen}
          onClose={() => setSwitcherOpen(false)}
          currentProjectId={project.id}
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
  );
};

export default FamilyHomePage;
