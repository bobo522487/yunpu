import React, { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { GitBranch, Plus, Ticket } from 'lucide-react';
import { toast } from 'sonner';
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
import {
  FamilyCard,
  type FamilyCardSubPath,
} from '../components/FamilyCard';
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
    if (subPath === '/lineage') {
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

  const handleSubmitProject = async (values: AssetEditorSubmitValues) => {
    setSavingProject(true);
    setSaveError(null);
    try {
      if (editingProject) {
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
        return;
      }

      const created = await createProject(toCreateProjectPayload(values));
      await invalidateVisibleProjects(queryClient);
      setActiveProjectId(created.id);
      setModalOpen(false);
      toast.success(`已创建家族「${created.name}」`);
      void navigate({
        to: '/projects/$projectId/lineage',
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
        to: '/projects/$projectId/lineage',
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
            家族
          </h1>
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
        <div className="mt-12 flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card/50 px-6 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
            <GitBranch className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-foreground">
            暂无家族
          </h2>
          <div className="mt-6 flex items-center gap-3">
            <Button onClick={openCreateModal}>
              <Plus className="mr-1.5 h-4 w-4" />
              新建家族
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setJoinErr(null);
                setJoinOpen(true);
              }}
            >
              <Ticket className="mr-1.5 h-4 w-4" />
              邀请码加入
            </Button>
          </div>
        </div>
      ) : (
        <div
          id="familyCardList"
          className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4"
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
      )}

      {/* 轻量家族基本信息弹窗（新建 / 编辑） */}
      <AssetEditorModal
        open={modalOpen}
        mode={editingProject ? 'edit' : 'create'}
        kind="project"
        initialValue={
          editingProject
            ? {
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
              }
            : undefined
        }
        submitting={savingProject}
        error={saveError}
        onClose={() => {
          if (!savingProject) {
            setModalOpen(false);
            setEditingProject(null);
          }
        }}
        onSubmit={(values) => void handleSubmitProject(values)}
      />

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
