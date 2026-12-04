import React, { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import {
  CheckCircle2,
  GitBranch,
  Plus,
  Settings2,
  Ticket,
  UserCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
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
import { FamilyIcon } from '@/components/common/FamilyIcon';
import { errorMessage } from '@/lib/api';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import {
  acceptInvite,
  createProject,
  type MemberRole,
  type ProjectRecord,
} from '../api';
import { invalidateVisibleProjects, useVisibleProjectsQuery } from '../queries';

const ROLE_LABEL: Record<MemberRole, string> = {
  owner: '所有者',
  editor: '编辑者',
  viewer: '查看者',
};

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

  const ownedProjects = useMemo(
    () => items.filter((item) => item.myRole === 'owner'),
    [items],
  );
  const joinedProjects = useMemo(
    () => items.filter((item) => item.myRole !== 'owner'),
    [items],
  );

  const effectiveCurrentId = useMemo(() => {
    if (activeProjectId && items.some((p) => p.id === activeProjectId)) {
      return activeProjectId;
    }
    return items[0]?.id ?? '';
  }, [activeProjectId, items]);

  // 新建家族弹窗状态
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [surname, setSurname] = useState('');
  const [hallName, setHallName] = useState('');
  const [originText, setOriginText] = useState('');
  const [creating, setCreating] = useState(false);
  const [createErr, setCreateErr] = useState<string | null>(null);

  // 邀请码加入弹窗状态
  const [joinOpen, setJoinOpen] = useState(false);
  const [inviteToken, setInviteToken] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinErr, setJoinErr] = useState<string | null>(null);

  const handleOpenProject = (project: ProjectRecord) => {
    setActiveProjectId(project.id);
    void navigate({
      to: '/projects/$projectId/lineage',
      params: { projectId: project.id },
    });
  };

  const handleOpenSettings = (
    event: React.MouseEvent,
    project: ProjectRecord,
  ) => {
    event.stopPropagation();
    setActiveProjectId(project.id);
    void navigate({
      to: '/projects/$projectId/settings',
      params: { projectId: project.id },
    });
  };

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setCreateErr('请输入家族名称');
      return;
    }
    setCreating(true);
    setCreateErr(null);
    try {
      const created = await createProject({
        name: trimmedName,
        ...(surname.trim() ? { surname: surname.trim() } : {}),
        ...(hallName.trim() ? { hallName: hallName.trim() } : {}),
        ...(originText.trim() ? { originText: originText.trim() } : {}),
      });
      await invalidateVisibleProjects(queryClient);
      setActiveProjectId(created.id);
      setCreateOpen(false);
      setName('');
      setSurname('');
      setHallName('');
      setOriginText('');
      toast.success(`已创建家族「${created.name}」`);
      void navigate({
        to: '/projects/$projectId/lineage',
        params: { projectId: created.id },
      });
    } catch (err) {
      setCreateErr(errorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  const handleAcceptInvite = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = inviteToken.trim();
    if (!trimmed) {
      setJoinErr('请输入邀请码或粘贴邀请链接中的令牌');
      return;
    }
    // 支持用户直接粘贴完整 /invite/<token> URL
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

  const renderCard = (project: ProjectRecord) => {
    const isCurrent = project.id === effectiveCurrentId;
    const metaParts = [
      project.surname ? `${project.surname}氏` : null,
      project.hallName || null,
      project.originText || null,
    ].filter(Boolean);

    return (
      <div
        key={project.id}
        role="button"
        tabIndex={0}
        onClick={() => handleOpenProject(project)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleOpenProject(project);
          }
        }}
        className={`group relative flex flex-col justify-between rounded-xl border bg-card p-5 text-left transition-all cursor-pointer hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
          isCurrent
            ? 'border-primary/50 ring-1 ring-primary/25 shadow-xs'
            : 'border-border hover:border-primary/30'
        }`}
      >
        <div>
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <FamilyIcon project={project} size="md" />
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="truncate text-[15px] font-semibold text-foreground">
                    {project.name}
                  </h3>
                  {isCurrent && (
                    <Badge
                      variant="secondary"
                      className="h-5 gap-1 bg-primary/10 px-1.5 text-[11px] font-medium text-primary"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      当前家族
                    </Badge>
                  )}
                </div>
                {metaParts.length > 0 && (
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {metaParts.join(' · ')}
                  </p>
                )}
              </div>
            </div>
            <Badge variant="outline" className="shrink-0 text-[11px]">
              {ROLE_LABEL[project.myRole]}
            </Badge>
          </div>

          {project.description && (
            <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
              {project.description}
            </p>
          )}
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-border/60 pt-3">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            {project.myBoundPerson ? (
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                <UserCheck className="h-3.5 w-3.5" />
                我：{project.myBoundPerson.displayName}
              </span>
            ) : (
              <span>点击进入谱系</span>
            )}
          </div>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
              onClick={(e) => handleOpenSettings(e, project)}
            >
              <Settings2 className="mr-1 h-3.5 w-3.5" />
              设置
            </Button>
            <Button
              type="button"
              variant={isCurrent ? 'default' : 'secondary'}
              size="sm"
              className="h-7 px-2.5 text-xs"
            >
              <GitBranch className="mr-1 h-3.5 w-3.5" />
              {isCurrent ? '进入谱系' : '切换进入'}
            </Button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex-1 overflow-y-auto px-6 py-6 md:px-10 md:py-8">
      <div className="mx-auto max-w-5xl space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-foreground">
              家族
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              选择或切换当前家族，左侧「谱系 / 谱文 / 谱书 / 设置」始终作用于当前家族。
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setJoinErr(null);
                setJoinOpen(true);
              }}
            >
              <Ticket className="mr-1.5 h-4 w-4" />
              输入邀请码加入
            </Button>
            <Button
              type="button"
              onClick={() => {
                setCreateErr(null);
                setCreateOpen(true);
              }}
            >
              <Plus className="mr-1.5 h-4 w-4" />
              新建家族
            </Button>
          </div>
        </div>

        {projectsQuery.isPending ? (
          <div className="py-16 text-center text-sm text-muted-foreground">
            正在加载家族列表...
          </div>
        ) : projectsQuery.isError ? (
          <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-6 text-center text-sm text-destructive">
            {errorMessage(projectsQuery.error)}
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/20 px-6 py-16 text-center">
            <h2 className="text-base font-semibold text-foreground">
              还没有加入任何家族
            </h2>
            <p className="mt-1.5 max-w-md text-sm text-muted-foreground">
              您可以立即创建一个新的家族开始编修家谱，或者输入亲友分享的邀请码加入已有家族。
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Button type="button" onClick={() => setCreateOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" />
                创建第一个家族
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setJoinOpen(true)}
              >
                <Ticket className="mr-1.5 h-4 w-4" />
                输入邀请码加入家族
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-8">
            {ownedProjects.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-sm font-medium text-muted-foreground">
                  我管理的家族（{ownedProjects.length}）
                </h2>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {ownedProjects.map(renderCard)}
                </div>
              </section>
            )}

            {joinedProjects.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-sm font-medium text-muted-foreground">
                  我参与的家族（{joinedProjects.length}）
                </h2>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {joinedProjects.map(renderCard)}
                </div>
              </section>
            )}
          </div>
        )}
      </div>

      {/* 新建家族弹窗 */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>新建家族</DialogTitle>
            <DialogDescription>
              创建后您将成为该家族的所有者，可随时邀请宗亲协作修谱或查看。
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="new-family-name">家族名称 *</Label>
              <Input
                id="new-family-name"
                placeholder="例如：桐梓毛台陈氏"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="new-family-surname">姓氏</Label>
                <Input
                  id="new-family-surname"
                  placeholder="例如：陈"
                  value={surname}
                  onChange={(e) => setSurname(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="new-family-hall">堂号</Label>
                <Input
                  id="new-family-hall"
                  placeholder="例如：颍川堂"
                  value={hallName}
                  onChange={(e) => setHallName(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-family-origin">祖籍 / 发源地</Label>
              <Input
                id="new-family-origin"
                placeholder="例如：贵州遵义桐梓"
                value={originText}
                onChange={(e) => setOriginText(e.target.value)}
              />
            </div>
            {createErr && (
              <p className="text-xs text-destructive" role="alert">
                {createErr}
              </p>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setCreateOpen(false)}
              >
                取消
              </Button>
              <Button type="submit" disabled={creating}>
                {creating ? '创建中...' : '创建并进入谱系'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* 输入邀请码加入家族弹窗 */}
      <Dialog open={joinOpen} onOpenChange={setJoinOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>输入邀请码加入家族</DialogTitle>
            <DialogDescription>
              粘贴家族所有者发给您的邀请链接或邀请令牌即可加入该家族。
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => void handleAcceptInvite(e)}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="join-invite-token">邀请链接或令牌</Label>
              <Input
                id="join-invite-token"
                placeholder="粘贴邀请链接或邀请令牌"
                value={inviteToken}
                onChange={(e) => setInviteToken(e.target.value)}
                required
              />
            </div>
            {joinErr && (
              <p className="text-xs text-destructive" role="alert">
                {joinErr}
              </p>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setJoinOpen(false)}
              >
                取消
              </Button>
              <Button type="submit" disabled={joining}>
                {joining ? '加入中...' : '确认加入'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default DashboardPage;
