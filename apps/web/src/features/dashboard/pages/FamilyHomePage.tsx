import { resolveProjectCapabilities } from '@yunpu/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  ArrowLeftRight,
  ArrowRight,
  BookOpenText,
  CheckCircle2,
  GitBranch,
  Info,
  LibraryBig,
  QrCode,
  Settings,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { FamilyIcon } from '@/components/common/FamilyIcon';
import { Button } from '@/components/ui/button';
import { useCensusPendingCountQuery } from '@/features/census/queries';
import { errorMessage } from '@/lib/api';
import { updateProject } from '../api';
import {
  AssetEditorModal,
  type AssetEditorSubmitValues,
} from '../components/AssetEditorModal';
import { deriveFamilyProgress } from '../domain/familyProgress';
import {
  dashboardKeys,
  invalidateVisibleProjects,
  useFamilyLayoutConfigQuery,
  useProjectQuery,
  useProjectStatsQuery,
} from '../queries';

export interface FamilyHomePageProps {
  projectId: string;
}

/**
 * 单家族首页（修谱总览工作台，ADR-0174）：
 * - 顶部家族名片 + 右上角「家族信息（轻量弹窗）/ 家族设置（独立页）」对称入口；
 * - 中部「3 步修谱进度条 + 动态唯一主按钮」让新手一眼知道下一步点哪；
 * - 下方 4 张大字快捷模块卡（谱系 / 谱文 / 谱书 / 采丁）直达各工作台。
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

  const capabilities = resolveProjectCapabilities(project?.myRole);
  const canWrite = !capabilities.isViewer;
  const canAccessSettings = capabilities.canAccessSettings;

  const { data: censusPending } = useCensusPendingCountQuery(
    projectId,
    Boolean(projectId) && Boolean(project) && canWrite,
  );
  const pendingCensusCount = censusPending?.pendingCount ?? 0;
  const pendingJoinRequestCount = stats?.pendingJoinRequestCount ?? 0;

  const [infoModalOpen, setInfoModalOpen] = useState(false);
  const [savingInfo, setSavingInfo] = useState(false);
  const [saveInfoError, setSaveInfoError] = useState<string | null>(null);

  const personCount = stats?.totalPersons ?? project?.personCount ?? 0;
  const lineageCount = stats?.lineageCount ?? project?.lineageCount ?? 0;
  const articleCount = stats?.articleCount ?? project?.articleCount ?? 0;
  const bookCount = stats?.bookCount ?? project?.bookCount ?? 0;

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
  }, [project, familyLayoutRecord?.layoutConfig]);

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

  if (projectLoading && !project) {
    return (
      <div className="mx-auto w-full max-w-5xl px-6 py-8 space-y-6">
        <div className="h-16 animate-pulse rounded-2xl bg-muted/50" />
        <div className="h-52 animate-pulse rounded-2xl bg-muted/40" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className="h-36 animate-pulse rounded-2xl bg-muted/40"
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

  const metaTags = [
    project.surname ? `${project.surname}氏` : '',
    project.hallName || '',
    project.junwang || '',
    project.originText || '',
  ].filter(Boolean);

  const moduleCards = [
    {
      key: 'lineage',
      title: '家族谱系',
      metric:
        personCount > 0
          ? `${personCount} 位族人${lineageCount > 0 ? ` · ${lineageCount} 条支系` : ''}`
          : '待录入第一位始祖',
      desc: '画出家族谱系树，记录长辈与晚辈的姓名生平。',
      icon: GitBranch,
      to: '/projects/$projectId/lineage' as const,
      badge: 0,
      visible: true,
    },
    {
      key: 'articles',
      title: '谱文典籍',
      metric: articleCount > 0 ? `已写 ${articleCount} 篇` : '可选 · 随时补充',
      desc: '撰写修谱序言、家规家训、家族源流与人物传记。',
      icon: BookOpenText,
      to: '/projects/$projectId/articles' as const,
      badge: 0,
      visible: true,
    },
    {
      key: 'books',
      title: '编撰谱书',
      metric: bookCount > 0 ? `已有 ${bookCount} 本` : '一键自动排成书',
      desc: '自动把谱系与谱文排成古籍版式，下载 PDF 或发微信给族人看。',
      icon: LibraryBig,
      to: '/projects/$projectId/books' as const,
      badge: 0,
      visible: true,
    },
    {
      key: 'census',
      title: '微信采丁',
      metric:
        pendingCensusCount > 0
          ? `${pendingCensusCount} 条待审核`
          : '发微信群收集信息',
      desc: '生成微信填报二维码，让族人自己在手机上填报家庭成员。',
      icon: QrCode,
      to: '/projects/$projectId/census' as const,
      badge: pendingCensusCount,
      visible: canWrite,
    },
  ].filter((c) => c.visible);

  return (
    <div
      data-testid="family-home-page"
      className="h-full overflow-y-auto bg-background"
    >
      <div className="mx-auto w-full max-w-5xl px-5 sm:px-8 py-6 sm:py-8 space-y-6">
        {/* 顶部家族名片 + 右上角 2×2 对称入口 */}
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
            <Button variant="ghost" size="sm" asChild className="gap-1.5">
              <Link to="/projects" data-testid="family-home-switch-btn">
                <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
                <span>切换家族</span>
              </Link>
            </Button>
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
                {pendingCensusCount > 0 && (
                  <Link
                    to="/projects/$projectId/census"
                    params={{ projectId: project.id }}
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
                    search={{ section: 'members' }}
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

        {/* 4 大工作区直达入口 */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-muted-foreground">
            常用功能直达
          </h2>
          <div
            data-testid="family-home-module-grid"
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            {moduleCards.map((card) => {
              const Icon = card.icon;
              return (
                <Link
                  key={card.key}
                  to={card.to}
                  params={{ projectId: project.id }}
                  data-testid={`family-home-card-${card.key}`}
                  className="group relative flex flex-col justify-between rounded-2xl border border-border/80 bg-card p-5 transition-all hover:border-primary/40 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      {card.badge > 0 && (
                        <span className="inline-flex min-w-[22px] h-5 items-center justify-center rounded-full bg-destructive px-1.5 text-xs font-semibold text-destructive-foreground tabular-nums">
                          {card.badge > 99 ? '99+' : card.badge}
                        </span>
                      )}
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-base font-semibold text-foreground group-hover:text-primary transition-colors">
                        {card.title}
                      </h3>
                      <p className="text-xs font-medium text-primary/90">
                        {card.metric}
                      </p>
                      <p className="text-xs text-muted-foreground leading-relaxed pt-0.5">
                        {card.desc}
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground group-hover:text-primary transition-colors">
                    <span>进入</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      </div>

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
