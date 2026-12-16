import React, { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { GitBranch, Plus, Ticket } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
  deleteProject,
  updateProject,
  type ProjectRecord,
} from '../api';
import {
  AssetEditorModal,
  type AssetEditorSubmitValues,
} from '../components/AssetEditorModal';
import ConfirmDialog from '../components/ConfirmDialog';
import {
  FamilyCard,
  type FamilyCardSubPath,
} from '../components/FamilyCard';
import { ZibeiSettingsModal } from '../components/ZibeiSettingsModal';
import { toCreateProjectPayload } from '../projectPayload';
import { invalidateVisibleProjects, useVisibleProjectsQuery } from '../queries';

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

  // 新建 / 修改家族弹窗状态（复用 AssetEditorModal）
  const [editorModal, setEditorModal] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    target?: ProjectRecord;
  }>({ open: false, mode: 'create' });
  const [savingProject, setSavingProject] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // 删除家族确认弹窗状态
  const [deleteTarget, setDeleteTarget] = useState<ProjectRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  // 字辈设置弹窗状态
  const [zibeiTarget, setZibeiTarget] = useState<ProjectRecord | null>(null);
  const [savingZibei, setSavingZibei] = useState(false);
  const [zibeiError, setZibeiError] = useState<string | null>(null);

  // 邀请码加入弹窗状态
  const [joinOpen, setJoinOpen] = useState(false);
  const [inviteToken, setInviteToken] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinErr, setJoinErr] = useState<string | null>(null);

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
    } else {
      void navigate({
        to: '/projects/$projectId/settings',
        params: { projectId: project.id },
      });
    }
  };

  const openCreateModal = () => {
    setSaveError(null);
    setEditorModal({ open: true, mode: 'create' });
  };

  const openEditModal = (project: ProjectRecord) => {
    setSaveError(null);
    setEditorModal({ open: true, mode: 'edit', target: project });
  };

  const handleSubmitEditor = async (values: AssetEditorSubmitValues) => {
    setSavingProject(true);
    setSaveError(null);
    try {
      if (editorModal.mode === 'create') {
        const created = await createProject(toCreateProjectPayload(values));
        await invalidateVisibleProjects(queryClient);
        setActiveProjectId(created.id);
        setEditorModal({ open: false, mode: 'create' });
        toast.success(`已创建家族「${created.name}」`);
        void navigate({
          to: '/projects/$projectId/lineage',
          params: { projectId: created.id },
        });
      } else if (editorModal.target) {
        const target = editorModal.target;
        await updateProject(target.id, {
          version: target.version,
          name: values.name.trim(),
          status: values.status,
          surname: values.surname?.trim() || null,
          ancestor: values.ancestor?.trim() || null,
          junwang: values.junwang?.trim() || null,
          hallName: values.hallName?.trim() || null,
          originText: values.originText?.trim() || null,
          description: values.description.trim() || null,
          projectLevel: values.projectLevel ?? target.projectLevel,
        });
        await invalidateVisibleProjects(queryClient);
        setEditorModal({ open: false, mode: 'create' });
        toast.success(`已更新家族「${values.name.trim()}」`);
      }
    } catch (err) {
      setSaveError(errorMessage(err));
    } finally {
      setSavingProject(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const removedId = deleteTarget.id;
      const removedName = deleteTarget.name;
      await deleteProject(removedId);
      await invalidateVisibleProjects(queryClient);
      if (activeProjectId === removedId) {
        const next = items.find((p) => p.id !== removedId);
        setActiveProjectId(next?.id ?? '');
      }
      setDeleteTarget(null);
      toast.success(`已删除家族「${removedName}」`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setDeleting(false);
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
          <p className="mt-1 text-sm text-muted-foreground">
            管理并切换你的家族上下文，进入谱系、谱文、谱书或家族设置。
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
        <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
          {[1, 2].map((idx) => (
            <div
              key={idx}
              className="h-72 animate-pulse rounded-xl border border-border bg-muted/40"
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
            还没有加入任何家族
          </h2>
          <p className="mt-1.5 max-w-md text-sm text-muted-foreground">
            创建一个属于你们家族的宗谱项目，或输入亲友分享的邀请码立即加入协作。
          </p>
          <div className="mt-6 flex items-center gap-3">
            <Button onClick={openCreateModal}>
              <Plus className="mr-1.5 h-4 w-4" />
              创建我的第一个家族
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setJoinErr(null);
                setJoinOpen(true);
              }}
            >
              <Ticket className="mr-1.5 h-4 w-4" />
              使用邀请码加入
            </Button>
          </div>
        </div>
      ) : (
        <div
          id="familyCardList"
          className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2"
        >
          {sortedItems.map((project) => (
            <FamilyCard
              key={project.id}
              project={project}
              isCurrent={project.id === effectiveCurrentId}
              zibeiWords={project.generationWords ?? []}
              onNavigate={handleNavigate}
              onEdit={openEditModal}
              onDelete={(target) => setDeleteTarget(target)}
              onManageZibei={(target) => {
                setZibeiError(null);
                setZibeiTarget(target);
              }}
            />
          ))}
        </div>
      )}

      {/* 新建 / 修改家族弹窗 */}
      <AssetEditorModal
        open={editorModal.open}
        mode={editorModal.mode}
        kind="project"
        initialValue={
          editorModal.mode === 'edit' && editorModal.target
            ? {
                id: editorModal.target.id,
                name: editorModal.target.name,
                description: editorModal.target.description ?? '',
                iconKey: editorModal.target.iconKey,
                surname: editorModal.target.surname ?? '',
                ancestor: editorModal.target.ancestor ?? '',
                originText: editorModal.target.originText ?? '',
                junwang: editorModal.target.junwang ?? '',
                hallName: editorModal.target.hallName ?? '',
                status: editorModal.target.status,
                projectLevel: editorModal.target.projectLevel,
              }
            : undefined
        }
        submitting={savingProject}
        error={saveError}
        onClose={() => {
          if (!savingProject) {
            setEditorModal({ open: false, mode: 'create' });
          }
        }}
        onSubmit={(values) => void handleSubmitEditor(values)}
      />

      {/* 删除家族确认弹窗 */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`删除家族「${deleteTarget?.name ?? ''}」`}
        description="删除后该家族下的谱系、谱文与谱书将不再可见。请输入家族名称以确认此操作。"
        confirmLabel="确认删除"
        danger
        confirmTextMatch={deleteTarget?.name}
        confirmInputLabel="请输入家族名称确认"
        confirmInputPlaceholder={deleteTarget?.name ?? ''}
        pending={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => {
          if (!deleting) setDeleteTarget(null);
        }}
      />

      {/* 字辈设置弹窗 */}
      <ZibeiSettingsModal
        open={Boolean(zibeiTarget)}
        familyName={zibeiTarget?.name ?? ''}
        surname={zibeiTarget?.surname}
        initialWords={zibeiTarget?.generationWords ?? []}
        saving={savingZibei}
        submitError={zibeiError}
        onClose={() => {
          if (!savingZibei) {
            setZibeiError(null);
            setZibeiTarget(null);
          }
        }}
        onSave={async (words) => {
          if (!zibeiTarget || savingZibei) return;
          setSavingZibei(true);
          setZibeiError(null);
          try {
            await updateProject(zibeiTarget.id, {
              generationWords: words,
              version: zibeiTarget.version,
            });
            await invalidateVisibleProjects(queryClient);
            toast.success(`已更新「${zibeiTarget.name}」字辈`);
            setZibeiTarget(null);
          } catch (err) {
            const msg = errorMessage(err);
            setZibeiError(msg);
          } finally {
            setSavingZibei(false);
          }
        }}
      />

      {/* 邀请码加入弹窗 */}
      <Dialog open={joinOpen} onOpenChange={setJoinOpen}>
        <DialogContent className="sm:max-w-md">
          <form onSubmit={(e) => void handleAcceptInvite(e)}>
            <DialogHeader>
              <DialogTitle>使用邀请码加入家族</DialogTitle>
              <DialogDescription>
                粘贴家族管理员发送的邀请链接或邀请令牌即可加入。
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-3 py-4">
              <div className="grid gap-1.5">
                <Label htmlFor="invite-token-input">邀请链接或令牌</Label>
                <Input
                  id="invite-token-input"
                  value={inviteToken}
                  onChange={(e) => setInviteToken(e.target.value)}
                  placeholder="粘贴完整邀请链接或令牌..."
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
                {joining ? '加入中...' : '立即加入'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default DashboardPage;
