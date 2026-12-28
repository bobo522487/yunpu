import { resolveProjectCapabilities } from '@yunpu/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  ArrowRight,
  Bell,
  BookOpen,
  FileText,
  GitFork,
  Megaphone,
  Pin,
  QrCode,
  RotateCw,
  UserCheck,
  UserRound,
  X,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { FamilySwitcherDropdown } from '@/components/layout/family-switcher-dropdown';
import { WorkspaceFrame } from '@/components/layout/workspace-frame';
import { Button } from '@/components/ui/button';
import {
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalShell,
} from '@/components/ui/modal';
import { useBooksQuery } from '@/features/books/queries';
import { useCensusPendingCountQuery } from '@/features/census/queries';
import { useMyPersonBinding } from '@/features/person-binding/useMyPersonBinding';
import { errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import {
  createProjectInvite,
  updateProject,
  type LatestUpdateItem,
} from '../api';
import {
  AssetEditorModal,
  type AssetEditorSubmitValues,
} from '../components/AssetEditorModal';
import { FamilyBookShowcase } from '../components/FamilyBookShowcase';
import InviteLinkDialog from '../components/InviteLinkDialog';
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

type HubRowId = 'lineage' | 'articles' | 'books';

interface FamilyHubRow {
  id: HubRowId;
  title: string;
  subtitle: string;
  count: number;
  unit: string;
  to:
    | '/projects/$projectId/lineage'
    | '/projects/$projectId/articles'
    | '/projects/$projectId/books';
  icon: React.ComponentType<{ className?: string }>;
}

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
 * 单家族首页（左侧平面最新谱书封面 + 右侧等比例紧凑三行「世系 / 谱文 / 谱书」工作入口，ADR-0212）：
 * - 家族切换与新建统一收口至顶栏 FamilySwitcherDropdown，首页完全聚焦于当前家族；
 * - 桌面端 max-w-4xl 左右分栏：左侧 212×298 纯净平面封面（仅展示最新一本谱书，hover/focus 浮现底部磨砂操作胶囊），右侧三行纵向等高对齐；
 * - 下方同宽衔接「最新动态」（最多 5 条，支持公告详情弹窗与精确跳转）。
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
  const booksQuery = useBooksQuery(projectId);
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

  const [infoModalOpen, setInfoModalOpen] = useState(false);
  const [savingInfo, setSavingInfo] = useState(false);
  const [saveInfoError, setSaveInfoError] = useState<string | null>(null);

  const [creatingInvite, setCreatingInvite] = useState(false);
  const [inviteDialogUrl, setInviteDialogUrl] = useState<string | null>(null);
  const [activeAnnouncement, setActiveAnnouncement] =
    useState<LatestUpdateItem | null>(null);

  const books = useMemo(() => booksQuery.data ?? [], [booksQuery.data]);
  const personCount = stats?.totalPersons ?? project?.personCount ?? 0;
  const lineageCount = stats?.lineageCount ?? project?.lineageCount ?? 0;
  const articleCount = stats?.articleCount ?? project?.articleCount ?? 0;
  const bookCount =
    books.length > 0 ? books.length : (stats?.bookCount ?? project?.bookCount ?? 0);

  const latestUpdates = useMemo(
    () =>
      (remindersQuery.data?.latestUpdates ?? []).slice(
        0,
        HOME_LATEST_UPDATES_LIMIT,
      ),
    [remindersQuery.data?.latestUpdates],
  );

  const recommendedRowId: HubRowId = useMemo(() => {
    if (!canWrite) {
      return bookCount > 0 ? 'books' : 'lineage';
    }
    if (personCount === 0) return 'lineage';
    return 'books';
  }, [canWrite, bookCount, personCount]);

  const hubRows: readonly FamilyHubRow[] = useMemo(
    () => [
      {
        id: 'lineage',
        title: '世系',
        subtitle:
          personCount > 0
            ? lineageCount > 0
              ? `已录 ${personCount} 位族人 · ${lineageCount} 条支系`
              : `已录 ${personCount} 位族人，持续维护世系脉络`
            : canWrite
              ? '录入始祖或发采丁码，立起家族世系脉络'
              : '查看家族世系脉络与成员关系',
        count: personCount,
        unit: '位族人',
        to: '/projects/$projectId/lineage',
        icon: GitFork,
      },
      {
        id: 'articles',
        title: '谱文',
        subtitle:
          articleCount > 0
            ? `已收录 ${articleCount} 篇序言、家训与家族源流`
            : canWrite
              ? '撰写序言、家训、源流与先贤传记'
              : '阅览家族序言、家训与源流文献',
        count: articleCount,
        unit: '篇',
        to: '/projects/$projectId/articles',
        icon: FileText,
      },
      {
        id: 'books',
        title: '谱书',
        subtitle:
          bookCount > 0
            ? `已编撰 ${bookCount} 本谱书，支持排版校对与在线翻阅`
            : canWrite
              ? '一键排版成书，导出印刷或发给族人翻阅'
              : '在线翻阅已发布的家族谱书',
        count: bookCount,
        unit: '本',
        to: '/projects/$projectId/books',
        icon: BookOpen,
      },
    ],
    [personCount, lineageCount, articleCount, bookCount, canWrite],
  );

  const handleOpenBook = (bookId?: string) => {
    if (!project) return;
    if (bookId) {
      void navigate({
        to: '/projects/$projectId/books',
        params: { projectId: project.id },
        search: { book: bookId },
      });
      return;
    }
    void navigate({
      to: '/projects/$projectId/books',
      params: { projectId: project.id },
    });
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
    if (item.targetKind === 'announcement') {
      setActiveAnnouncement(item);
      return;
    }
    if (item.targetKind === 'article') {
      void navigate({
        to: '/projects/$projectId/articles',
        params: { projectId: project.id },
        search: item.targetId ? { articleId: item.targetId } : undefined,
      });
      return;
    }
    if (item.targetKind === 'book') {
      void navigate({
        to: '/projects/$projectId/books',
        params: { projectId: project.id },
        search: item.targetId ? { book: item.targetId } : undefined,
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
      <WorkspaceFrame
        scrollable
        headerLeading={<FamilySwitcherDropdown projectId={projectId} />}
      >
        <div className="mx-auto w-full max-w-4xl space-y-6 px-5 py-8 sm:px-8">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-[212px_minmax(0,1fr)] md:gap-6">
            <div className="mx-auto h-[298px] w-[212px] animate-pulse rounded-[6px] bg-muted/40" />
            <div className="flex flex-col gap-2.5 md:h-[298px]">
              {[1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="h-[92px] flex-1 animate-pulse rounded-xl bg-muted/40"
                />
              ))}
            </div>
          </div>
        </div>
      </WorkspaceFrame>
    );
  }

  if (projectError || !project) {
    return (
      <div className="mx-auto w-full max-w-3xl px-6 py-12">
        <div className="space-y-4 rounded-2xl border border-destructive/30 bg-destructive/5 p-6">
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

  return (
    <WorkspaceFrame
      scrollable
      headerLeading={<FamilySwitcherDropdown projectId={project.id} />}
    >
      <div
        data-testid="family-home-page"
        className="min-h-full bg-background"
      >
        <div className="mx-auto w-full max-w-4xl space-y-6 px-5 pt-6 pb-10 sm:px-8">
          {/* 条件状态提醒条（仅只读角色、未绑定本人或存在待审采丁/入族申请时浮现） */}
          {(hasPendingReminders || showUnboundReminder || !canWrite) && (
            <div className="flex flex-wrap items-center gap-2">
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
                    className="inline-flex items-center gap-1.5 rounded-l-full py-1 pr-1.5 pl-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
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
                  className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-800 transition-colors hover:bg-amber-500/15 dark:text-amber-200"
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
                  className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-800 transition-colors hover:bg-amber-500/15 dark:text-amber-200"
                >
                  <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>有 {pendingJoinRequestCount} 条入族申请待审批</span>
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </Link>
              )}
            </div>
          )}

          {/* 首屏主舞台：左侧 212×298 平面最新谱书封面 + 右侧等高紧凑三行「世系 / 谱文 / 谱书」 */}
          <section
            data-testid="family-home-stage"
            className="grid grid-cols-1 items-center gap-5 md:grid-cols-[212px_minmax(0,1fr)] md:items-stretch md:gap-6"
          >
            <FamilyBookShowcase
              project={project}
              books={books}
              activeFamilyLayoutConfig={familyLayoutRecord?.layoutConfig}
              canWrite={canWrite}
              canAccessSettings={canAccessSettings}
              canManageMembers={canManageMembers}
              creatingInvite={creatingInvite}
              onOpenBook={handleOpenBook}
              onOpenInfo={() => {
                setSaveInfoError(null);
                setInfoModalOpen(true);
              }}
              onQuickInvite={() => void handleQuickInvite()}
            />

            <div
              data-testid="family-home-hub-rows"
              className="flex flex-col gap-2.5 md:h-[298px]"
            >
              {hubRows.map((row) => {
                const Icon = row.icon;
                const isRecommended = row.id === recommendedRowId;
                return (
                  <Link
                    key={row.id}
                    to={row.to}
                    params={{ projectId: project.id }}
                    data-testid={`family-home-row-${row.id}`}
                    className={cn(
                      'group relative flex flex-1 items-center justify-between gap-3 overflow-hidden rounded-xl border px-4 py-3 transition-[border-color,background-color,box-shadow,transform] duration-200 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:px-5 motion-reduce:transition-none motion-reduce:hover:translate-y-0',
                      isRecommended
                        ? 'border-primary/35 bg-primary/[0.045] hover:border-primary/55 hover:bg-primary/[0.07]'
                        : 'border-border/75 bg-card hover:border-primary/35 hover:bg-muted/25',
                    )}
                  >
                    {isRecommended && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-y-3 left-0 w-[3px] rounded-r-full bg-primary"
                      />
                    )}

                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={cn(
                          'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors duration-200',
                          isRecommended
                            ? 'bg-primary text-primary-foreground shadow-xs'
                            : 'bg-muted/80 text-muted-foreground group-hover:bg-primary/10 group-hover:text-primary',
                        )}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>

                      <div className="min-w-0 space-y-0.5">
                        <h2 className="text-[15px] font-semibold tracking-tight text-foreground">
                          {row.title}
                        </h2>
                        <p className="truncate text-xs text-muted-foreground">
                          {row.subtitle}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-3">
                      <div className="flex items-baseline gap-1 text-right">
                        <span
                          className={cn(
                            'text-xl font-semibold tracking-tight tabular-nums',
                            isRecommended ? 'text-primary' : 'text-foreground',
                          )}
                        >
                          {row.count}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {row.unit}
                        </span>
                      </div>

                      <ArrowRight
                        className={cn(
                          'h-4 w-4 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0',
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

          {/* 首屏下方：最新动态（与主舞台同宽对齐，最多 5 条） */}
          <section
            data-testid="family-home-latest-updates"
            className="w-full space-y-4 rounded-2xl border border-border/80 bg-card p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-primary" aria-hidden="true" />
                <h2 className="text-base font-semibold text-foreground">
                  最新动态
                </h2>
                {latestUpdates.length > 0 && (
                  <span className="text-xs font-medium tabular-nums text-muted-foreground">
                    {latestUpdates.length}
                  </span>
                )}
              </div>
              {canAccessSettings && (
                <Link
                  to="/projects/$projectId/settings"
                  params={{ projectId: project.id }}
                  search={{ section: 'announcements' }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-primary"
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
              <div className="space-y-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-6 text-center">
                <div className="space-y-1">
                  <p className="text-sm font-medium text-destructive">
                    最新动态加载失败
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {errorMessage(remindersQuery.error)}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="family-home-updates-retry-btn"
                  disabled={remindersQuery.isFetching}
                  onClick={() => void remindersQuery.refetch()}
                >
                  <RotateCw
                    className={cn(
                      'mr-1.5 h-3.5 w-3.5',
                      remindersQuery.isFetching && 'animate-spin',
                    )}
                    aria-hidden="true"
                  />
                  {remindersQuery.isFetching ? '重新加载中…' : '重新加载'}
                </Button>
              </div>
            ) : latestUpdates.length === 0 ? (
              <div className="space-y-1.5 rounded-xl border border-dashed border-border/80 bg-muted/20 px-4 py-8 text-center">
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
                    item.targetKind === 'announcement' ||
                    item.targetKind === 'person' ||
                    item.targetKind === 'article' ||
                    item.targetKind === 'book' ||
                    item.targetKind === 'calendar';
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
                          ? '-mx-2 cursor-pointer rounded-lg px-2 transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
                          : ''
                      }`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex shrink-0 items-center rounded-md border px-1.5 py-0.5 text-xs font-medium ${UPDATE_TAG_BADGE_CLASS[item.tag]}`}
                          >
                            {item.tagLabel}
                          </span>
                          {item.isPinned && (
                            <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-medium text-amber-700 dark:text-amber-300">
                              <Pin className="h-3 w-3" aria-hidden="true" />
                              置顶
                            </span>
                          )}
                          <span className="truncate text-sm font-medium text-foreground">
                            {item.title}
                          </span>
                        </div>
                        {detailText && (
                          <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                            {detailText}
                          </p>
                        )}
                      </div>
                      {timeLabel && (
                        <span className="shrink-0 pt-0.5 text-xs tabular-nums text-muted-foreground">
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

        {/* 家族公告全文详情弹窗（所有角色均可查看，管理员可直达公告管理） */}
        <ModalShell
          open={Boolean(activeAnnouncement)}
          onClose={() => setActiveAnnouncement(null)}
          size="md"
          data-testid="family-home-announcement-modal"
          ariaLabel={activeAnnouncement?.title ?? '家族公告详情'}
        >
          {activeAnnouncement && (
            <>
              <ModalHeader
                title={activeAnnouncement.title}
                subtitle={
                  <span className="inline-flex items-center gap-2">
                    {activeAnnouncement.isPinned && (
                      <span className="inline-flex items-center gap-0.5 font-medium text-amber-700 dark:text-amber-300">
                        <Pin className="h-3 w-3" aria-hidden="true" />
                        置顶公告
                      </span>
                    )}
                    {formatUpdateTime(activeAnnouncement) && (
                      <span>{formatUpdateTime(activeAnnouncement)}</span>
                    )}
                  </span>
                }
                icon={<Megaphone className="h-4 w-4 text-primary" aria-hidden="true" />}
                onClose={() => setActiveAnnouncement(null)}
              />
              <ModalBody>
                <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
                  {activeAnnouncement.announcementContent?.trim() ||
                    activeAnnouncement.summary ||
                    '暂无公告正文'}
                </p>
              </ModalBody>
              <ModalFooter>
                {canAccessSettings && (
                  <Button
                    variant="outline"
                    size="sm"
                    asChild
                    onClick={() => setActiveAnnouncement(null)}
                  >
                    <Link
                      to="/projects/$projectId/settings"
                      params={{ projectId: project.id }}
                      search={{ section: 'announcements' }}
                    >
                      管理家族公告
                    </Link>
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setActiveAnnouncement(null)}
                >
                  我知道了
                </Button>
              </ModalFooter>
            </>
          )}
        </ModalShell>

        {/* 邀请族人链接与二维码弹窗 */}
        {inviteDialogUrl && (
          <InviteLinkDialog
            inviteUrl={inviteDialogUrl}
            kind="link"
            onClose={() => setInviteDialogUrl(null)}
          />
        )}

        {/* 轻量家族基本信息编辑弹窗 */}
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
