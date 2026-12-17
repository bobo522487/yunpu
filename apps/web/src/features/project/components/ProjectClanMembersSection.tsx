import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Check, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { errorMessage } from '../../../lib/api';
import { useAuthStore } from '../../auth/useAuthStore';
import { AdminBindPersonModal } from '../../person-binding/AdminBindPersonModal';
import {
  approveProjectJoinRequest,
  rejectProjectJoinRequest,
  type MemberRole,
  type ProjectMemberRecord,
} from '../../dashboard/api';
import {
  dashboardKeys,
  useProjectJoinRequestsQuery,
  useProjectMembersQuery,
} from '../../dashboard/queries';

const ROLE_LABELS: Record<MemberRole, string> = {
  owner: '所有者',
  editor: '编辑者',
  viewer: '查看者',
};

export const ProjectClanMembersSection: React.FC<{
  projectId: string;
  projectName: string;
  canManageMembers: boolean;
}> = ({ projectId, projectName, canManageMembers }) => {
  const queryClient = useQueryClient();
  const currentUser = useAuthStore((s) => s.user);

  const membersQuery = useProjectMembersQuery(projectId);
  const joinRequestsQuery = useProjectJoinRequestsQuery(projectId, {
    enabled: canManageMembers,
  });

  const [busyRequestId, setBusyRequestId] = useState<string | null>(null);
  const [bindTarget, setBindTarget] = useState<ProjectMemberRecord | null>(
    null,
  );

  const members = membersQuery.data?.items ?? [];
  const joinRequests = joinRequestsQuery.data?.items ?? [];
  const boundCount = members.filter((m) => Boolean(m.boundPerson)).length;

  const invalidateClanQueries = async () => {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: dashboardKeys.projectMembers(projectId),
      }),
      queryClient.invalidateQueries({
        queryKey: dashboardKeys.projectJoinRequests(projectId),
      }),
    ]);
  };

  const handleReviewRequest = async (requestId: string, approve: boolean) => {
    setBusyRequestId(requestId);
    try {
      if (approve) {
        await approveProjectJoinRequest(projectId, requestId);
        toast.success('已同意加入本家族');
      } else {
        await rejectProjectJoinRequest(projectId, requestId);
        toast.success('已拒绝该加入申请');
      }
      await invalidateClanQueries();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusyRequestId(null);
    }
  };

  return (
    <div className="space-y-8">
      <p className="text-sm text-muted-foreground">
        处理「{projectName}」的族人加入申请，并维护账号与谱系人物的绑定关系。
      </p>

      {/* 区块 1：族人申请 */}
      <section className="space-y-3" aria-labelledby="clan-join-requests-heading">
        <div className="flex items-center gap-2">
          <h2
            id="clan-join-requests-heading"
            className="text-sm font-medium text-foreground"
          >
            族人申请
          </h2>
          {canManageMembers && joinRequests.length > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium tabular-nums text-amber-700 dark:text-amber-400">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
              待审批 {joinRequests.length}
            </span>
          )}
        </div>

        {!canManageMembers ? (
          <p className="border-l-2 border-border pl-3 text-xs text-muted-foreground">
            仅家族所有者可审批族人加入申请。
          </p>
        ) : joinRequestsQuery.isPending ? (
          <div className="border-y border-border py-8 text-center text-xs text-muted-foreground">
            正在加载族人申请...
          </div>
        ) : joinRequests.length === 0 ? (
          <div className="border-y border-border py-8 text-center text-xs text-muted-foreground">
            暂无待审批的族人加入申请
          </div>
        ) : (
          <div className="divide-y divide-border border-y border-border">
            {joinRequests.map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-medium text-foreground">
                    {req.userName || req.userPhone || req.userEmail}
                  </span>
                  <span className="ml-2 text-muted-foreground">
                    申请 {ROLE_LABELS[req.role]}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busyRequestId === req.id}
                    onClick={() => void handleReviewRequest(req.id, false)}
                  >
                    <X className="mr-1 h-3.5 w-3.5" />
                    拒绝
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={busyRequestId === req.id}
                    onClick={() => void handleReviewRequest(req.id, true)}
                  >
                    <Check className="mr-1 h-3.5 w-3.5" />
                    同意
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 区块 2：族人绑定 */}
      <section className="space-y-3" aria-labelledby="clan-binding-heading">
        <div className="flex items-center justify-between gap-3">
          <h2
            id="clan-binding-heading"
            className="text-sm font-medium text-foreground"
          >
            族人绑定
          </h2>
          {members.length > 0 && (
            <span className="text-xs tabular-nums text-muted-foreground">
              已绑定 {boundCount} / 共 {members.length} 人
            </span>
          )}
        </div>

        <div className="divide-y divide-border border-y border-border">
          {membersQuery.isPending ? (
            <div className="py-10 text-center text-xs text-muted-foreground">
              正在加载族人列表...
            </div>
          ) : members.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted-foreground">
              暂无族人记录
            </div>
          ) : (
            members.map((member) => {
              const isSelf = currentUser?.id === member.userId;
              const displayName = member.name || '未命名用户';
              const initial = displayName.trim().slice(0, 1).toUpperCase();
              const contact = member.phoneNumber || member.email || '微信账号';

              return (
                <div
                  key={member.userId}
                  className="flex flex-wrap items-center justify-between gap-3 py-3.5 sm:flex-nowrap"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-foreground/80">
                      {initial}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-medium text-foreground">
                          {displayName}
                        </span>
                        {isSelf && (
                          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                            我
                          </span>
                        )}
                        <span className="text-[11px] text-muted-foreground">
                          · {ROLE_LABELS[member.role]}
                        </span>
                      </div>
                      <div className="truncate text-xs text-muted-foreground">
                        {contact}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {member.boundPerson ? (
                      canManageMembers ? (
                        <button
                          type="button"
                          onClick={() => setBindTarget(member)}
                          title="点击改绑或解绑谱系人物"
                          className="cursor-pointer rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-700 transition-colors hover:bg-emerald-500/20 dark:text-emerald-400"
                        >
                          {member.boundPerson.displayName}
                        </button>
                      ) : (
                        <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                          {member.boundPerson.displayName}
                        </span>
                      )
                    ) : canManageMembers ? (
                      <button
                        type="button"
                        onClick={() => setBindTarget(member)}
                        className="cursor-pointer text-xs text-muted-foreground underline-offset-2 transition-colors hover:text-primary hover:underline"
                      >
                        绑定人物
                      </button>
                    ) : (
                      <span className="text-xs text-muted-foreground/60">
                        未绑定
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {canManageMembers && (
        <AdminBindPersonModal
          projectId={projectId}
          member={bindTarget}
          boundPersonIdsByOther={
            new Set(
              members
                .filter(
                  (m) =>
                    m.userId !== bindTarget?.userId && m.boundPerson?.personId,
                )
                .map((m) => m.boundPerson!.personId),
            )
          }
          onClose={() => setBindTarget(null)}
          onChanged={() => {
            toast.success('已更新族人的谱系人物绑定');
            void invalidateClanQueries();
          }}
        />
      )}
    </div>
  );
};
