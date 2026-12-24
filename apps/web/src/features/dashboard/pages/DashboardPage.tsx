import { resolveProjectCapabilities } from '@yunpu/shared';
import React, { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import {
  ArrowRight,
  BookOpen,
  GitBranch,
  Plus,
  Sparkles,
  Ticket,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { FamilyIcon } from '@/components/common/FamilyIcon';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { errorMessage } from '@/lib/api';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import {
  acceptInvite,
  createProject,
  updateProject,
  type ProjectRecord,
} from '../api';
import {
  AssetEditorModal,
  type AssetEditorSubmitValues,
} from '../components/AssetEditorModal';
import { CreateFamilyWizardModal } from '../components/CreateFamilyWizardModal';
import type { CreateFamilyWizardSubmitValues } from '../domain/createFamilyWizard';
import {
  FamilyCard,
  type FamilyCardSubPath,
} from '../components/FamilyCard';
import {
  deriveFamilyProgress,
  formatFamilyProgressStats,
} from '../domain/familyProgress';
import { toCreateProjectPayload } from '../projectPayload';
import {
  dashboardKeys,
  invalidateVisibleProjects,
  useVisibleProjectsQuery,
} from '../queries';

const DashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const activeProjectId = useWorkspaceStore((s) => s.activeProjectId);
  const setActiveProjectId = useWorkspaceStore((s) => s.setActiveProjectId);

  const projectsQuery = useVisibleProjectsQuery();
  const items = useMemo(
    () => projectsQuery.data?.items ?? [],
    [projectsQuery.data?.items],
  );

  const effectiveCurrentId = useMemo(() => {
    if (activeProjectId && items.some((p) => p.id === activeProjectId)) {
      return activeProjectId;
    }
    return items[0]?.id ?? '';
  }, [activeProjectId, items]);

  const effectiveCurrentProject = useMemo(
    () => items.find((p) => p.id === effectiveCurrentId) ?? null,
    [items, effectiveCurrentId],
  );

  const currentProgress = useMemo(() => {
    if (!effectiveCurrentProject) return null;
    const canWrite = !resolveProjectCapabilities(
      effectiveCurrentProject.myRole,
    ).isViewer;
    return deriveFamilyProgress({
      personCount: effectiveCurrentProject.personCount ?? 0,
      lineageCount: effectiveCurrentProject.lineageCount ?? 0,
      articleCount: effectiveCurrentProject.articleCount ?? 0,
      bookCount: effectiveCurrentProject.bookCount ?? 0,
      canWrite,
    });
  }, [effectiveCurrentProject]);

  // 单一扁平列表：按创建时间倒序稳定排列（激活当前家族或编辑资料不改变卡片位置）
  const sortedItems = useMemo(() => {
    return [...items].sort((a, b) => {
      const cmp = b.createdAt.localeCompare(a.createdAt);
      return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
    });
  }, [items]);

  // 轻量家族基本信息弹窗状态（新建 + 编辑，ADR-0172）
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<ProjectRecord | null>(
    null,
  );
  const [savingProject, setSavingProject] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // 邀请码加入弹窗状态
  const [joinOpen, setJoinOpen] = useState(false);
  const [inviteToken, setInviteToken] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinErr, setJoinErr] = useState<string | null>(null);

  const openCreateModal = () => {
    setSaveError(null);
    setEditingProject(null);
    setModalOpen(true);
  };

  const openEditModal = (project: ProjectRecord) => {
    setSaveError(null);
    setEditingProject(project);
    setModalOpen(true);
  };

  const handleNavigate = (
    project: ProjectRecord,
    subPath: FamilyCardSubPath,
  ) => {
    setActiveProjectId(project.id);
    if (subPath === '/home') {
      void navigate({
        to: '/projects/$projectId',
        params: { projectId: project.id },
      });
    } else if (subPath === '/lineage') {
      void navigate({
        to: '/projects/$projectId/lineage',
        params: { projectId: project.id },
      });
    } else if (subPath === '/articles') {
      void navigate({
        to: '/projects/$projectId/articles',
        params: { projectId: project.id },
      });
    } else if (subPath === '/books') {
      void navigate({
        to: '/projects/$projectId/books',
        params: { projectId: project.id },
      });
    } else if (subPath === '/info') {
      openEditModal(project);
    } else {
      void navigate({
        to: '/projects/$projectId/settings',
        params: { projectId: project.id },
        search: { section: 'settings' },
      });
    }
  };

  const handleEditProject = async (values: AssetEditorSubmitValues) => {
    if (!editingProject) return;
    setSavingProject(true);
    setSaveError(null);
    try {
      const updated = await updateProject(editingProject.id, {
        name: values.name,
        surname: values.surname ?? '',
        ancestor: values.ancestor ?? '',
        junwang: values.junwang ?? '',
        hallName: values.hallName ?? '',
        originText: values.originText ?? '',
        description: values.description ?? '',
        version: editingProject.version,
      });
      await Promise.all([
        invalidateVisibleProjects(queryClient),
        queryClient.invalidateQueries({
          queryKey: dashboardKeys.project(editingProject.id),
        }),
      ]);
      setModalOpen(false);
      setEditingProject(null);
      toast.success(`已更新家族「${updated.name}」基本信息`);
    } catch (err) {
      setSaveError(errorMessage(err));
    } finally {
      setSavingProject(false);
    }
  };

  const handleCreateProject = async (values: CreateFamilyWizardSubmitValues) => {
    setSavingProject(true);
    setSaveError(null);
    try {
      const created = await createProject(toCreateProjectPayload(values));
      await invalidateVisibleProjects(queryClient);
      setActiveProjectId(created.id);
      setModalOpen(false);
      toast.success(`已创建家族「${created.name}」，接下来按引导开始修谱吧`);
      void navigate({
        to: '/projects/$projectId',
        params: { projectId: created.id },
      });
    } catch (err) {
      setSaveError(errorMessage(err));
    } finally {
      setSavingProject(false);
    }
  };

  const handleAcceptInvite = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = inviteToken.trim();
    if (!trimmed) {
      setJoinErr('请输入邀请码或粘贴邀请链接中的令牌');
      return;
    }
    const token = trimmed.includes('/invite/')
      ? (trimmed.split('/invite/').pop()?.split(/[?#]/)[0] ?? trimmed)
      : trimmed;

    setJoining(true);
    setJoinErr(null);
    try {
      const res = await acceptInvite(token);
      await invalidateVisibleProjects(queryClient);
      setJoinOpen(false);
      setInviteToken('');
      if (res.status === 'pending_approval') {
        toast.info('已提交加入申请，请等待家族所有者审批');
        return;
      }
      setActiveProjectId(res.projectId);
      toast.success(
        res.projectName ? `已加入家族「${res.projectName}」` : '已加入家族',
      );
      void navigate({
        to: '/projects/$projectId',
        params: { projectId: res.projectId },
      });
    } catch (err) {
      setJoinErr(errorMessage(err));
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-5xl px-6 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            我的家族
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            选择一个家族进入修谱首页，或新建一个家族从零开始修谱
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setJoinErr(null);
              setJoinOpen(true);
            }}
          >
            <Ticket className="mr-1.5 h-4 w-4" />
            邀请码加入
          </Button>
          <Button size="sm" onClick={openCreateModal}>
            <Plus className="mr-1.5 h-4 w-4" />
            新建家族
          </Button>
        </div>
      </div>

      {projectsQuery.isLoading ? (
        <div className="mt-8 grid grid-cols-2 gap-5 md:grid-cols-3 lg:grid-cols-4">
          {[1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className="h-[396px] animate-pulse rounded-2xl border border-border bg-muted/40"
            />
          ))}
        </div>
      ) : projectsQuery.isError ? (
        <div className="mt-8 rounded-xl border border-destructive/30 bg-destructive/5 p-6 text-sm text-destructive">
          加载家族列表失败：{errorMessage(projectsQuery.error)}
        </div>
      ) : sortedItems.length === 0 ? (
        <div
          data-testid="dashboard-empty-onboarding"
          className="mt-10 rounded-2xl border border-dashed border-border bg-card/60 px-6 py-12 text-center space-y-8"
        >
          <div className="space-y-2.5 max-w-lg mx-auto">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <GitBranch className="h-6 w-6" />
            </div>
            <h2 className="text-lg font-bold text-foreground">
              3 步轻松修成一本家族谱书
            </h2>
            <p className="text-sm text-muted-foreground leading-relaxed">
              不需要懂专业排版，也不用一次备齐所有资料——建好家族后，系统会一步步带您完成。
            </p>
          </div>

          <div className="mx-auto grid max-w-3xl grid-cols-1 gap-3 text-left sm:grid-cols-3">
            <div className="rounded-xl border border-border/80 bg-background p-4 space-y-1.5">
              <div className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Users className="h-4 w-4" />
              </div>
              <p className="text-sm font-semibold text-foreground">1. 建家族</p>
              <p className="text-xs text-muted-foreground leading-relaxed">
                填上家族名称与姓氏，几秒钟搭好专属修谱空间。
              </p>
            </div>
            <div className="rounded-xl border border-border/80 bg-background p-4 space-y-1.5">
              <div className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <GitBranch className="h-4 w-4" />
              </div>
              <p className="text-sm font-semibold text-foreground">
                2. 录族人 / 发采丁码
              </p>
              <p className="text-xs text-muted-foreground leading-relaxed">
                自己录始祖与子孙，或发微信二维码让族人自助填报。
              </p>
            </div>
            <div className="rounded-xl border border-border/80 bg-background p-4 space-y-1.5">
              <div className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <BookOpen className="h-4 w-4" />
              </div>
              <p className="text-sm font-semibold text-foreground">
                3. 一键成书发给族人
              </p>
              <p className="text-xs text-muted-foreground leading-relaxed">
                自动排成古籍版式，支持下载 PDF 或微信扫码翻阅。
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button size="lg" onClick={openCreateModal}>
              <Plus className="mr-1.5 h-4 w-4" />
              新建第一个家族
            </Button>
            <Button
              variant="outline"
              size="lg"
              onClick={() => {
                setJoinErr(null);
                setJoinOpen(true);
              }}
            >
              <Ticket className="mr-1.5 h-4 w-4" />
              我有邀请码，加入家族
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-6 space-y-7">
          {/* 当前家族「继续修谱」聚焦条（ADR-0174） */}
          {effectiveCurrentProject && currentProgress && (
            <section
              data-testid="dashboard-continue-card"
              className="rounded-2xl border border-primary/20 bg-gradient-to-r from-primary/[0.06] via-card to-card p-4 sm:p-5 flex flex-col gap-4 md:flex-row md:items-center md:justify-between shadow-2xs"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="shrink-0">
                  <FamilyIcon project={effectiveCurrentProject} size="md" />
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                      <span>继续修谱</span>
                    </span>
                    <h2 className="text-base font-bold text-foreground truncate">
                      {effectiveCurrentProject.name}
                    </h2>
                  </div>
                  <p className="text-xs text-muted-foreground truncate">
                    {formatFamilyProgressStats(effectiveCurrentProject)} ·{' '}
                    {currentProgress.badgeText}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  size="sm"
                  data-testid="dashboard-continue-primary-btn"
                  onClick={() => {
                    setActiveProjectId(effectiveCurrentProject.id);
                    void navigate({
                      to: currentProgress.primaryAction.to,
                      params: { projectId: effectiveCurrentProject.id },
                    });
                  }}
                  className="gap-1.5"
                >
                  <span>{currentProgress.primaryAction.label}</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  data-testid="dashboard-continue-home-btn"
                  onClick={() =>
                    handleNavigate(effectiveCurrentProject, '/home')
                  }
                >
                  进入家族首页
                </Button>
              </div>
            </section>
          )}

          {/* 家族书架网格 */}
          <div
            id="familyCardList"
            className="grid grid-cols-1 gap-6 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4"
          >
            {sortedItems.map((project) => (
              <FamilyCard
                key={project.id}
                project={project}
                isCurrent={project.id === effectiveCurrentId}
                onNavigate={handleNavigate}
              />
            ))}
          </div>
        </div>
      )}

      {/* 新建家族三步向导弹窗（ADR-0183） */}
      {modalOpen && !editingProject && (
        <CreateFamilyWizardModal
          open
          submitting={savingProject}
          error={saveError}
          onClose={() => {
            if (!savingProject) {
              setModalOpen(false);
            }
          }}
          onSubmit={(values) => void handleCreateProject(values)}
        />
      )}

      {/* 轻量家族基本信息编辑弹窗 */}
      {modalOpen && editingProject && (
        <AssetEditorModal
          open
          mode="edit"
          kind="project"
          initialValue={{
            id: editingProject.id,
            name: editingProject.name,
            description: editingProject.description ?? '',
            surname: editingProject.surname ?? '',
            ancestor: editingProject.ancestor ?? '',
            junwang: editingProject.junwang ?? '',
            hallName: editingProject.hallName ?? '',
            originText: editingProject.originText ?? '',
            status: editingProject.status,
            projectLevel: editingProject.projectLevel,
          }}
          submitting={savingProject}
          error={saveError}
          onClose={() => {
            if (!savingProject) {
              setModalOpen(false);
              setEditingProject(null);
            }
          }}
          onSubmit={(values) => void handleEditProject(values)}
        />
      )}

      {/* 邀请码加入弹窗 */}
      <Dialog open={joinOpen} onOpenChange={setJoinOpen}>
        <DialogContent className="sm:max-w-md">
          <form onSubmit={(e) => void handleAcceptInvite(e)}>
            <DialogHeader>
              <DialogTitle>邀请码加入</DialogTitle>
            </DialogHeader>
            <div className="grid gap-3 py-4">
              <div className="grid gap-1.5">
                <Label htmlFor="invite-token-input">邀请链接或令牌</Label>
                <Input
                  id="invite-token-input"
                  value={inviteToken}
                  onChange={(e) => setInviteToken(e.target.value)}
                  autoFocus
                />
              </div>
              {joinErr && <p className="text-xs text-destructive">{joinErr}</p>}
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setJoinOpen(false)}
                disabled={joining}
              >
                取消
              </Button>
              <Button type="submit" disabled={joining}>
                {joining ? '加入中…' : '加入'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default DashboardPage;
