import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { UserCheck, UserPlus, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { errorMessage } from '../../../lib/api';
import { useAuthStore } from '../../auth/useAuthStore';
import { AdminBindPersonModal } from '../../person-binding/AdminBindPersonModal';
import {
  usePersonBindingMutations,
  usePersonBindingRequestsQuery,
} from '../../person-binding/useMyPersonBinding';
import { JoinRequestReviewModal } from './JoinRequestReviewModal';
import {
  rejectProjectJoinRequest,
  type JoinRequestRecord,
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
  admin: '管理者',
  editor: '编辑者',
  viewer: '查看者',
};

interface ClanSectionProps {
  projectId: string;
  projectName: string;
  canManageMembers: boolean;
}

export const ProjectClanRequestsSection: React.FC<ClanSectionProps> = ({
  projectId,
  projectName,
  canManageMembers,
}) => {
  const queryClient = useQueryClient();
  const joinRequestsQuery = useProjectJoinRequestsQuery(projectId, {
    enabled: canManageMembers,
  });
  const bindingRequestsQuery = usePersonBindingRequestsQuery(projectId, {
    enabled: canManageMembers,
  });
  const { approveRequestMutation, rejectRequestMutation } =
    usePersonBindingMutations(projectId);
  const [busyRequestId, setBusyRequestId] = useState<string | null>(null);
  const [busyBindingRequestId, setBusyBindingRequestId] = useState<string | null>(
    null,
  );
  const [reviewState, setReviewState] = useState<{
    mode: 'bind_existing' | 'create_person';
    request: JoinRequestRecord;
  } | null>(null);

  const joinRequests = joinRequestsQuery.data?.items ?? [];
  const bindingRequests = bindingRequestsQuery.data?.items ?? [];
  const totalPendingCount = joinRequests.length + bindingRequests.length;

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

  const handleRejectRequest = async (requestId: string) => {
    setBusyRequestId(requestId);
    try {
      await rejectProjectJoinRequest(projectId, requestId);
      toast.success('已拒绝该加入申请');
      await invalidateClanQueries();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusyRequestId(null);
    }
  };

  const handleApproveBindingRequest = async (requestId: string) => {
    setBusyBindingRequestId(requestId);
    try {
      await approveRequestMutation.mutateAsync(requestId);
      toast.success('已通过');
      await invalidateClanQueries();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusyBindingRequestId(null);
    }
  };

  const handleRejectBindingRequest = async (requestId: string) => {
    setBusyBindingRequestId(requestId);
    try {
      await rejectRequestMutation.mutateAsync(requestId);
      toast.success('已拒绝');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusyBindingRequestId(null);
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          审批通过邀请链接提交的「{projectName}」族人加入申请。
        </p>
        {canManageMembers && totalPendingCount > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium tabular-nums text-amber-700 dark:text-amber-400">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
            待审批 {totalPendingCount}
          </span>
        )}
      </div>

      {canManageMembers && bindingRequests.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-medium text-foreground">
            绑定申请（{bindingRequests.length}）
          </div>
          <div className="divide-y divide-border rounded-lg border border-border bg-card">
            {bindingRequests.map((req) => (
              <div
                key={req.id}
                data-testid={`binding-request-row-${req.id}`}
                className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-medium text-foreground">
                      {req.userName || req.userPhone || req.userEmail}
                    </span>
                    <span className="text-muted-foreground">→</span>
                    <span className="font-medium text-foreground">
                      {req.personName}
                    </span>
                    {req.lineageName && (
                      <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                        {req.lineageName}
                      </span>
                    )}
                    {req.generationWord && (
                      <span className="text-muted-foreground">
                        {req.generationWord}字辈
                      </span>
                    )}
                    {req.birthYear && (
                      <span className="text-muted-foreground">
                        {req.birthYear}年生
                      </span>
                    )}
                  </div>
                  <div className="text-muted-foreground">
                    {req.userPhone || req.userEmail}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busyBindingRequestId === req.id}
                    onClick={() => void handleRejectBindingRequest(req.id)}
                  >
                    拒绝
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={busyBindingRequestId === req.id}
                    onClick={() => void handleApproveBindingRequest(req.id)}
                  >
                    通过
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {!canManageMembers ? (
        <p className="border-l-2 border-border pl-3 text-xs text-muted-foreground">
          仅家族所有者可审批族人加入申请。
        </p>
      ) : joinRequestsQuery.isPending ? (
        <div className="border-y border-border py-10 text-center text-xs text-muted-foreground">
          正在加载族人申请...
        </div>
      ) : joinRequests.length === 0 ? (
        bindingRequests.length === 0 ? (
          <div className="border-y border-border py-10 text-center text-xs text-muted-foreground">
            暂无待审批申请
          </div>
        ) : null
      ) : (
        <div className="divide-y divide-border border-y border-border">
          {joinRequests.map((req) => {
            const p = req.applicantProfile;
            const sexLabel =
              p?.sex === 'male'
                ? '男性'
                : p?.sex === 'female'
                  ? '女性'
                  : p?.sex === 'unknown'
                    ? '未知'
                    : null;
            return (
              <div
                key={req.id}
                className="flex flex-wrap items-start justify-between gap-3 py-3.5 text-xs"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-foreground">
                      {p?.displayName || req.userName || req.userPhone || req.userEmail}
                    </span>
                    {sexLabel && (
                      <span className="text-muted-foreground">({sexLabel})</span>
                    )}
                    {p?.generationWord && (
                      <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                        {p.generationWord}字辈
                      </span>
                    )}
                    <span className="text-muted-foreground">
                      申请 {ROLE_LABELS[req.role]}
                    </span>
                    {req.inviter && (
                      <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[11px] text-primary">
                        推荐人：
                        {req.inviter.personName || req.inviter.userName}
                        {(req.inviter.generation != null ||
                          req.inviter.lineageName) && (
                          <>
                            （
                            {[
                              req.inviter.generation != null
                                ? `${req.inviter.generation}世`
                                : null,
                              req.inviter.lineageName,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                            ）
                          </>
                        )}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-muted-foreground">
                    {p?.alias && <span>别名：{p.alias}</span>}
                    {p?.birthDate && <span>出生：{p.birthDate}</span>}
                    {p?.birthPlace && <span>出生地点：{p.birthPlace}</span>}
                    {p?.education && <span>学历：{p.education}</span>}
                    {p?.occupation && <span>职业：{p.occupation}</span>}
                    {(p?.phone || req.userPhone) && (
                      <span>手机：{p?.phone || req.userPhone}</span>
                    )}
                    {p?.email && <span>邮箱：{p.email}</span>}
                    {p?.wechat && <span>微信：{p.wechat}</span>}
                    {p?.currentResidence && (
                      <span>地址：{p.currentResidence}</span>
                    )}
                  </div>
                  {(p?.biography || req.note) && (
                    <p className="line-clamp-2 text-muted-foreground">
                      {p?.biography || req.note}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busyRequestId === req.id}
                    onClick={() => void handleRejectRequest(req.id)}
                  >
                    <X className="mr-1 h-3.5 w-3.5" />
                    拒绝
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busyRequestId === req.id}
                    onClick={() =>
                      setReviewState({ mode: 'create_person', request: req })
                    }
                  >
                    <UserPlus className="mr-1 h-3.5 w-3.5" />
                    新建族人
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={busyRequestId === req.id}
                    onClick={() =>
                      setReviewState({ mode: 'bind_existing', request: req })
                    }
                  >
                    <UserCheck className="mr-1 h-3.5 w-3.5" />
                    绑定已有族人
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <JoinRequestReviewModal
        open={Boolean(reviewState)}
        mode={reviewState?.mode ?? 'bind_existing'}
        projectId={projectId}
        request={reviewState?.request ?? null}
        onOpenChange={(open) => {
          if (!open) setReviewState(null);
        }}
        onCompleted={() => {
          void invalidateClanQueries();
        }}
      />
    </section>
  );
};

export const ProjectClanBindingsSection: React.FC<ClanSectionProps> = ({
  projectId,
  projectName,
  canManageMembers,
}) => {
  const queryClient = useQueryClient();
  const currentUser = useAuthStore((s) => s.user);
  const membersQuery = useProjectMembersQuery(projectId);
  const [bindTarget, setBindTarget] = useState<ProjectMemberRecord | null>(
    null,
  );

  const members = membersQuery.data?.items ?? [];
  const boundCount = members.filter((m) => Boolean(m.boundPerson)).length;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          维护「{projectName}」成员账号与谱系人物的一对一绑定关系。
        </p>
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
                        {member.boundPerson.lineageName
                          ? `${member.boundPerson.lineageName} · `
                          : ''}
                        {member.boundPerson.displayName}
                      </button>
                    ) : (
                      <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                        {member.boundPerson.lineageName
                          ? `${member.boundPerson.lineageName} · `
                          : ''}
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
            void queryClient.invalidateQueries({
              queryKey: dashboardKeys.projectMembers(projectId),
            });
          }}
        />
      )}
    </section>
  );
};
