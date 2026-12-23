import React, { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Check, Plus, Search, Ticket } from 'lucide-react';
import { toast } from 'sonner';
import { FamilyIcon } from '@/components/common/FamilyIcon';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalShell,
} from '@/components/ui/modal';
import { errorMessage } from '@/lib/api';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { acceptInvite, createProject, type ProjectRecord } from '../api';
import {
  AssetEditorModal,
  type AssetEditorSubmitValues,
} from './AssetEditorModal';
import { toCreateProjectPayload } from '../projectPayload';
import { invalidateVisibleProjects, useVisibleProjectsQuery } from '../queries';

export interface FamilySwitcherModalProps {
  open: boolean;
  onClose: () => void;
  currentProjectId: string;
}

/**
 * 切换家族弹窗（ADR-0180）：
 * - 支持搜索家族、高亮当前激活家族、一键切换并进入目标家族首页；
 * - 底部提供「新建家族」与「邀请码加入家族」入口，替代侧边栏中的独立「家族」页跳转。
 */
export const FamilySwitcherModal: React.FC<FamilySwitcherModalProps> = ({
  open,
  onClose,
  currentProjectId,
}) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const setActiveProjectId = useWorkspaceStore((s) => s.setActiveProjectId);

  const projectsQuery = useVisibleProjectsQuery({ enabled: open });
  const items = useMemo(
    () => projectsQuery.data?.items ?? [],
    [projectsQuery.data?.items],
  );

  const [keyword, setKeyword] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [joinOpen, setJoinOpen] = useState(false);
  const [inviteToken, setInviteToken] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  const filteredItems = useMemo(() => {
    const sorted = [...items].sort((a, b) => {
      const cmp = b.createdAt.localeCompare(a.createdAt);
      return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
    });
    const q = keyword.trim().toLowerCase();
    if (!q) return sorted;
    return sorted.filter((p) => {
      const haystack = [
        p.name,
        p.surname,
        p.hallName,
        p.junwang,
        p.originText,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [items, keyword]);

  const handleSelectProject = (project: ProjectRecord) => {
    setActiveProjectId(project.id);
    onClose();
    void navigate({
      to: '/projects/$projectId',
      params: { projectId: project.id },
    });
  };

  const handleCreateProject = async (values: AssetEditorSubmitValues) => {
    setCreating(true);
    setCreateError(null);
    try {
      const created = await createProject(toCreateProjectPayload(values));
      await invalidateVisibleProjects(queryClient);
      setActiveProjectId(created.id);
      setCreateOpen(false);
      onClose();
      toast.success(`已创建家族「${created.name}」`);
      void navigate({
        to: '/projects/$projectId',
        params: { projectId: created.id },
      });
    } catch (err) {
      setCreateError(errorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  const handleAcceptInvite = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = inviteToken.trim();
    if (!trimmed) {
      setJoinError('请输入邀请码或粘贴邀请链接');
      return;
    }
    const token = trimmed.includes('/invite/')
      ? (trimmed.split('/invite/').pop()?.split(/[?#]/)[0] ?? trimmed)
      : trimmed;

    setJoining(true);
    setJoinError(null);
    try {
      const res = await acceptInvite(token);
      await invalidateVisibleProjects(queryClient);
      setJoinOpen(false);
      setInviteToken('');
      if (res.status === 'pending_approval') {
        toast.info('已提交加入申请，请等待家族所有者审批');
        onClose();
        return;
      }
      setActiveProjectId(res.projectId);
      toast.success(
        res.projectName ? `已加入家族「${res.projectName}」` : '已加入家族',
      );
      onClose();
      void navigate({
        to: '/projects/$projectId',
        params: { projectId: res.projectId },
      });
    } catch (err) {
      setJoinError(errorMessage(err));
    } finally {
      setJoining(false);
    }
  };

  return (
    <>
      <ModalShell
        open={open}
        onClose={onClose}
        size="md"
        zIndexClass="z-[90]"
        ariaLabel="切换家族"
      >
        <ModalHeader
          title="切换家族"
          subtitle="选择一个家族进入工作台，或新建 / 加入家族"
          onClose={onClose}
        />
        <ModalBody className="space-y-3" data-testid="family-switcher-modal">
          {items.length > 3 && (
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="搜索家族名称、姓氏、堂号或祖籍…"
                aria-label="搜索家族"
                data-testid="family-switcher-search"
                className="pl-9"
              />
            </div>
          )}

          {projectsQuery.isLoading ? (
            <div className="space-y-2 py-2">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-14 animate-pulse rounded-xl bg-muted/50"
                />
              ))}
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border py-8 text-center text-sm text-muted-foreground">
              {items.length === 0
                ? '暂无家族，点击下方「新建家族」或「邀请码加入」开始'
                : '未找到匹配的家族'}
            </div>
          ) : (
            <div
              className="max-h-[340px] space-y-1.5 overflow-y-auto pr-1"
              data-testid="family-switcher-list"
            >
              {filteredItems.map((project) => {
                const isCurrent = project.id === currentProjectId;
                const meta = [
                  project.surname ? `${project.surname}氏` : '',
                  project.hallName || '',
                  `${project.personCount ?? 0} 位族人`,
                ]
                  .filter(Boolean)
                  .join(' · ');

                return (
                  <button
                    key={project.id}
                    type="button"
                    data-testid={`family-switcher-item-${project.id}`}
                    aria-current={isCurrent ? 'true' : undefined}
                    onClick={() => handleSelectProject(project)}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      isCurrent
                        ? 'border-primary/40 bg-primary/[0.06]'
                        : 'border-border/70 bg-card hover:border-primary/30 hover:bg-muted/40'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <FamilyIcon project={project} size="sm" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-semibold text-foreground">
                            {project.name}
                          </span>
                          {isCurrent && (
                            <span className="shrink-0 rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-medium text-primary">
                              当前
                            </span>
                          )}
                        </div>
                        {meta && (
                          <p className="truncate text-xs text-muted-foreground">
                            {meta}
                          </p>
                        )}
                      </div>
                    </div>
                    {isCurrent && (
                      <Check
                        className="h-4 w-4 shrink-0 text-primary"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {joinOpen && (
            <form
              onSubmit={(e) => void handleAcceptInvite(e)}
              data-testid="family-switcher-join-form"
              className="space-y-2.5 rounded-xl border border-border bg-muted/30 p-3.5"
            >
              <Label
                htmlFor="family-switcher-invite-token"
                className="text-xs font-medium"
              >
                输入邀请码或粘贴邀请链接
              </Label>
              <div className="flex items-center gap-2">
                <Input
                  id="family-switcher-invite-token"
                  value={inviteToken}
                  onChange={(e) => {
                    setInviteToken(e.target.value);
                    if (joinError) setJoinError(null);
                  }}
                  placeholder="粘贴完整邀请链接或令牌"
                  disabled={joining}
                  className="h-8 text-xs"
                />
                <Button type="submit" size="sm" disabled={joining}>
                  {joining ? '加入中…' : '加入'}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={joining}
                  onClick={() => {
                    setJoinOpen(false);
                    setJoinError(null);
                  }}
                >
                  取消
                </Button>
              </div>
              {joinError && (
                <p role="alert" className="text-xs text-destructive">
                  {joinError}
                </p>
              )}
            </form>
          )}
        </ModalBody>
        <ModalFooter className="justify-between">
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="family-switcher-join-btn"
            onClick={() => {
              setJoinError(null);
              setJoinOpen((prev) => !prev);
            }}
            className="gap-1.5"
          >
            <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
            <span>邀请码加入</span>
          </Button>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              data-testid="family-switcher-create-btn"
              onClick={() => {
                setCreateError(null);
                setCreateOpen(true);
              }}
              className="gap-1.5"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>新建家族</span>
            </Button>
          </div>
        </ModalFooter>
      </ModalShell>

      {createOpen && (
        <AssetEditorModal
          open={createOpen}
          mode="create"
          kind="project"
          submitting={creating}
          error={createError}
          onClose={() => {
            if (!creating) setCreateOpen(false);
          }}
          onSubmit={(values) => void handleCreateProject(values)}
        />
      )}
    </>
  );
};

export default FamilySwitcherModal;
