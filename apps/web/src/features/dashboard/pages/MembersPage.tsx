import React, { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Crown,
  Link2,
  Mail,
  QrCode,
  RefreshCw,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FormSelect } from '@/components/ui/form-select';
import {
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalShell,
} from '@/components/ui/modal';
import { errorMessage } from '../../../lib/api';
import { useAuthStore } from '../../auth/useAuthStore';
import {
  acceptMyInviteByIdRequest,
  approveJoinRequest,
  createInviteRequest,
  rejectJoinRequest,
  removeMemberRequest,
  resendInviteRequest,
  revokeInviteRequest,
  revokeOrgCollaboratorRequest,
  transferOwnerRequest,
  updateMemberRoleRequest,
  type InviteDelivery,
  type InviteKind,
  type InviteRecord,
  type MemberRecord,
  type OrgCollaboratorSummary,
} from '../api';
import {
  dashboardKeys,
  useCurrentOrganizationId,
  useInvitesQuery,
  useJoinRequestsQuery,
  useMembersInfiniteQuery,
  useMyPendingInvitesQuery,
  useOrgCollaboratorsQuery,
  useOrganizationProjectActions,
  useOrganizationQuery,
} from '../queries';
import PageSkeleton from '../components/PageSkeleton';
import PageError from '../components/PageError';
import ConfirmDialog from '../components/ConfirmDialog';
import InviteLinkDialog from '../components/InviteLinkDialog';

const ROLE_LABELS: Record<MemberRecord['role'], string> = {
  admin: '管理员',
  editor: '编辑者',
  viewer: '查看者',
};

const INVITE_STATUS_LABELS: Record<InviteRecord['status'], string> = {
  pending: '待处理',
  accepted: '已接受',
  revoked: '已撤销',
};

type CreatedInviteModalState = {
  inviteUrl: string;
  kind: InviteKind;
  delivery?: InviteDelivery;
};

function InviteFormDialog(props: {
  organizationId: string;
  onClose: () => void;
  onCreatedInvite: (state: CreatedInviteModalState) => void;
  onAddedMember: (message: string) => void;
}) {
  const { organizationId, onClose, onCreatedInvite, onAddedMember } = props;
  const [tab, setTab] = useState<'targeted' | 'link'>('targeted');
  const [identifier, setIdentifier] = useState('');
  const [role, setRole] = useState<MemberRecord['role']>('editor');
  const [expiresInHours, setExpiresInHours] = useState<string>('168');
  const [maxUsesOption, setMaxUsesOption] = useState<string>('1');
  const [requireApproval, setRequireApproval] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setError(null);
    setSaving(true);
    try {
      if (tab === 'link') {
        const parsedMaxUses =
          maxUsesOption === 'unlimited' ? null : Number(maxUsesOption);
        const result = await createInviteRequest(organizationId, {
          kind: 'link',
          role,
          expiresInHours: Number(expiresInHours),
          maxUses: parsedMaxUses,
          requireApproval,
        });
        if (result.inviteUrl) {
          onCreatedInvite({
            inviteUrl: result.inviteUrl,
            kind: 'link',
            delivery: result.delivery,
          });
        }
        onClose();
        return;
      }

      const result = await createInviteRequest(organizationId, {
        kind: 'targeted',
        identifier: identifier.trim(),
        role,
      });

      if (result.outcome === 'added_member' && result.member) {
        const label =
          result.member.name ||
          result.member.phoneNumber ||
          result.member.email ||
          '该用户';
        onAddedMember(
          `已直接将「${label}」添加为${ROLE_LABELS[result.member.role]}`,
        );
        onClose();
        return;
      }

      if (result.outcome === 'already_member' && result.member) {
        const label =
          result.member.name ||
          result.member.phoneNumber ||
          result.member.email ||
          '该用户';
        setError(
          `「${label}」已是本组织成员（当前角色：${ROLE_LABELS[result.member.role]}）`,
        );
        return;
      }

      if (result.inviteUrl) {
        onCreatedInvite({
          inviteUrl: result.inviteUrl,
          kind: 'targeted',
          delivery: result.delivery,
        });
      }
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      open
      onClose={onClose}
      size="sm"
      zIndexClass="z-[90]"
      ariaLabel="添加或邀请成员"
    >
      <ModalHeader
        title="添加 / 邀请成员"
        onClose={onClose}
        closeDisabled={saving}
      />
      <ModalBody className="space-y-4">
        <div
          role="tablist"
          aria-label="邀请方式"
          className="grid grid-cols-2 gap-1 rounded-lg bg-[var(--surface-subtle)] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'targeted'}
            onClick={() => {
              setTab('targeted');
              setError(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors cursor-pointer ${
              tab === 'targeted'
                ? 'bg-card text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Mail size={14} />
            手机号 / 邮箱
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'link'}
            onClick={() => {
              setTab('link');
              setError(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors cursor-pointer ${
              tab === 'link'
                ? 'bg-card text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <QrCode size={14} />
            微信 / 链接二维码
          </button>
        </div>

        {tab === 'targeted' ? (
          <div className="space-y-1.5">
            <Label htmlFor="invite-identifier">手机号或邮箱</Label>
            <Input
              id="invite-identifier"
              type="text"
              placeholder="输入 11 位手机号或邮箱地址"
              value={identifier}
              onChange={(event) => setIdentifier(event.target.value)}
            />
            <p className="text-[12px] text-muted-foreground">
              对方已注册云谱将直接加入组织；未注册则自动生成定向邀请链接。
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="invite-expiry">有效期</Label>
                <FormSelect
                  id="invite-expiry"
                  value={expiresInHours}
                  onValueChange={setExpiresInHours}
                  options={[
                    { value: '24', label: '24 小时' },
                    { value: '168', label: '7 天' },
                    { value: '720', label: '30 天' },
                  ]}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="invite-max-uses">可用次数</Label>
                <FormSelect
                  id="invite-max-uses"
                  value={maxUsesOption}
                  onValueChange={setMaxUsesOption}
                  options={[
                    { value: '1', label: '1 次（单人好友）' },
                    { value: '10', label: '10 次（小群）' },
                    { value: '50', label: '50 次（宗亲群）' },
                    { value: 'unlimited', label: '不限次数' },
                  ]}
                />
              </div>
            </div>

            <label className="flex items-start gap-2.5 rounded-lg border border-border bg-[var(--surface-subtle)]/60 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={requireApproval}
                onChange={(e) => setRequireApproval(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-border accent-primary"
              />
              <span className="text-[13px] leading-snug text-foreground">
                需管理员审批后加入
                <span className="block text-[12px] text-muted-foreground mt-0.5">
                  发到微信大群时建议开启，扫码后须经管理员通过才可进入组织。
                </span>
              </span>
            </label>
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="invite-role">预设角色</Label>
          <FormSelect
            id="invite-role"
            value={role}
            onValueChange={(val) => setRole(val as MemberRecord['role'])}
            options={[
              { value: 'editor', label: '编辑者' },
              { value: 'viewer', label: '查看者' },
              { value: 'admin', label: '管理员' },
            ]}
          />
        </div>
        {error && <p className="text-[13px] text-destructive">{error}</p>}
      </ModalBody>
      <ModalFooter>
        <Button variant="outline" size="sm" onClick={onClose} disabled={saving}>
          取消
        </Button>
        <Button
          size="sm"
          onClick={() => void submit()}
          disabled={saving || (tab === 'targeted' && !identifier.trim())}
        >
          {saving
            ? '处理中…'
            : tab === 'link'
              ? '生成微信链接与二维码'
              : '添加 / 发送邀请'}
        </Button>
      </ModalFooter>
    </ModalShell>
  );
}

function formatInviteTargetLabel(invite: InviteRecord): string {
  if (invite.kind === 'link') {
    const quota =
      invite.maxUses === null
        ? `已用 ${invite.usedCount} 次（不限）`
        : `已用 ${invite.usedCount} / ${invite.maxUses} 次`;
    return invite.requireApproval ? `微信/链接邀请 · ${quota} · 需审批` : `微信/链接邀请 · ${quota}`;
  }
  return invite.phone || invite.email || '定向邀请';
}

const MembersPage: React.FC = () => {
  const queryClient = useQueryClient();
  const refreshSession = useAuthStore((s) => s.refreshSession);
  const { switchOrganization } = useOrganizationProjectActions();
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [inviteFormOpen, setInviteFormOpen] = useState(false);
  const [createdInvite, setCreatedInvite] =
    useState<CreatedInviteModalState | null>(null);
  const [removeTarget, setRemoveTarget] = useState<MemberRecord | null>(null);
  const [transferTarget, setTransferTarget] = useState<MemberRecord | null>(
    null,
  );
  const [revokeTarget, setRevokeTarget] = useState<InviteRecord | null>(null);
  const [revokeCollabTarget, setRevokeCollabTarget] = useState<OrgCollaboratorSummary | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const activeWorkspaceId = useCurrentOrganizationId();

  const orgQuery = useOrganizationQuery(activeWorkspaceId);
  const membersQuery = useMembersInfiniteQuery(activeWorkspaceId, {
    limit: 50,
  });
  const myPendingInvitesQuery = useMyPendingInvitesQuery();

  const detail = orgQuery.data ?? null;
  const isAdmin = detail?.myRole === 'admin';
  const isOwner = detail?.isOwner ?? false;

  const invitesQuery = useInvitesQuery(activeWorkspaceId, {
    limit: 50,
    enabled: isAdmin,
  });
  const joinRequestsQuery = useJoinRequestsQuery(activeWorkspaceId, {
    enabled: isAdmin,
  });
  const orgCollaboratorsQuery = useOrgCollaboratorsQuery(activeWorkspaceId, {
    enabled: isAdmin,
  });
  const orgCollaborators = orgCollaboratorsQuery.data?.items ?? [];

  const memberItems = useMemo(
    () => membersQuery.data?.pages.flatMap((page) => page.items) ?? [],
    [membersQuery.data],
  );
  const inviteItems = invitesQuery.data?.items ?? [];
  const joinRequestItems = joinRequestsQuery.data?.items ?? [];
  const myPendingInvites = myPendingInvitesQuery.data?.items ?? [];

  const runAction = async (action: () => Promise<void>) => {
    setActionError(null);
    setActionNotice(null);
    try {
      await action();
    } catch (error) {
      setActionError(errorMessage(error));
    }
  };

  const invalidateOrgCollaboration = async () => {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: dashboardKeys.members(activeWorkspaceId, { limit: 50 }),
      }),
      queryClient.invalidateQueries({
        queryKey: dashboardKeys.invites(activeWorkspaceId, { limit: 50 }),
      }),
      queryClient.invalidateQueries({
        queryKey: dashboardKeys.joinRequests(activeWorkspaceId),
      }),
      queryClient.invalidateQueries({
        queryKey: dashboardKeys.orgCollaborators(activeWorkspaceId),
      }),
      queryClient.invalidateQueries({
        queryKey: dashboardKeys.organization(activeWorkspaceId),
      }),
    ]);
  };

  const handleChangeRole = (member: MemberRecord, role: MemberRecord['role']) =>
    void runAction(async () => {
      await updateMemberRoleRequest(activeWorkspaceId, member.userId, role);
      await queryClient.invalidateQueries({
        queryKey: dashboardKeys.members(activeWorkspaceId, { limit: 50 }),
      });
    });

  const handleRemove = async () => {
    if (!removeTarget) return;
    await runAction(async () => {
      await removeMemberRequest(activeWorkspaceId, removeTarget.userId);
      await invalidateOrgCollaboration();
    });
    setRemoveTarget(null);
  };

  const handleTransfer = async () => {
    if (!transferTarget) return;
    await runAction(async () => {
      await transferOwnerRequest(activeWorkspaceId, transferTarget.userId);
      await invalidateOrgCollaboration();
    });
    setTransferTarget(null);
  };

  const handleRevokeCollaborator = async () => {
    if (!revokeCollabTarget || !activeWorkspaceId) return;
    setActionError(null);
    setBusyId(revokeCollabTarget.userId);
    try {
      const res = await revokeOrgCollaboratorRequest(
        activeWorkspaceId,
        revokeCollabTarget.userId,
      );
      const label =
        revokeCollabTarget.name ||
        revokeCollabTarget.phoneNumber ||
        revokeCollabTarget.email ||
        '该协作者';
      setActionNotice(
        `已清退「${label}」在本组织内的全部家族协作权限（共 ${res.revokedCount} 个家族）`,
      );
      setRevokeCollabTarget(null);
      await invalidateOrgCollaboration();
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleRevoke = async () => {
    if (!revokeTarget) return;
    await runAction(async () => {
      await revokeInviteRequest(activeWorkspaceId, revokeTarget.id);
      await invalidateOrgCollaboration();
    });
    setRevokeTarget(null);
  };

  const handleResendInvite = (invite: InviteRecord) =>
    void runAction(async () => {
      setBusyId(invite.id);
      try {
        const res = await resendInviteRequest(activeWorkspaceId, invite.id);
        setCreatedInvite({
          inviteUrl: res.inviteUrl,
          kind: res.invite.kind,
          delivery: res.delivery,
        });
        await invalidateOrgCollaboration();
      } finally {
        setBusyId(null);
      }
    });

  const handleReviewJoinRequest = (requestId: string, approve: boolean) =>
    void runAction(async () => {
      setBusyId(requestId);
      try {
        if (approve) {
          await approveJoinRequest(activeWorkspaceId, requestId);
          setActionNotice('已通过该加入申请，成员已进入组织名单');
        } else {
          await rejectJoinRequest(activeWorkspaceId, requestId);
          setActionNotice('已拒绝该加入申请');
        }
        await invalidateOrgCollaboration();
      } finally {
        setBusyId(null);
      }
    });

  const handleAcceptMyInvite = (inviteId: string) =>
    void runAction(async () => {
      setBusyId(inviteId);
      try {
        const res = await acceptMyInviteByIdRequest(inviteId);
        await refreshSession();
        await queryClient.invalidateQueries({
          queryKey: dashboardKeys.myPendingInvites(),
        });
        if (res.organization?.id) {
          await switchOrganization(res.organization.id);
          setActionNotice(`已加入组织「${res.organization.name}」`);
        }
      } finally {
        setBusyId(null);
      }
    });

  const visibleActionError =
    actionError ?? (orgQuery.error ? errorMessage(orgQuery.error) : null);

  return (
    <div className="flex-1 h-full overflow-y-auto bg-background">
      <div className="max-w-6xl mx-auto px-4 md:px-6 py-7 space-y-8">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="yp-h1 text-foreground">成员</h1>
            <p className="text-[14px] text-muted-foreground mt-1 tabular-nums">
              {detail?.name ?? '当前组织'} · 共 {memberItems.length} 名成员
            </p>
          </div>
          {isAdmin && (
            <Button size="sm" onClick={() => setInviteFormOpen(true)}>
              <UserPlus size={15} className="mr-1.5" />
              添加 / 邀请成员
            </Button>
          )}
        </div>

        {/* 站内待处理定向邀请提醒 */}
        {myPendingInvites.length > 0 && (
          <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-2.5">
            <div className="text-[13px] font-medium text-foreground">
              你有 {myPendingInvites.length} 条待接受的组织邀请
            </div>
            <div className="space-y-2">
              {myPendingInvites.map((inv) => (
                <div
                  key={inv.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/80 bg-card px-3.5 py-2.5 text-[13px]"
                >
                  <div>
                    <span className="font-medium text-foreground">
                      {inv.projectName
                        ? `${inv.organizationName} · ${inv.projectName}`
                        : inv.organizationName}
                    </span>
                    {inv.projectName && (
                      <span className="ml-1.5 rounded bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary">
                        单家族协作
                      </span>
                    )}
                    <span className="text-muted-foreground ml-2">
                      邀请角色：{ROLE_LABELS[inv.role]}
                    </span>
                  </div>
                  <Button
                    size="sm"
                    disabled={busyId === inv.id}
                    onClick={() => handleAcceptMyInvite(inv.id)}
                  >
                    {busyId === inv.id ? '加入中…' : '接受加入'}
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}

        {actionNotice && (
          <div
            role="status"
            className="flex items-center justify-between rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-[13px] text-emerald-700 dark:text-emerald-300"
          >
            <span>{actionNotice}</span>
            <button
              type="button"
              onClick={() => setActionNotice(null)}
              aria-label="关闭"
              className="cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {visibleActionError && (
          <div
            role="alert"
            className="flex items-center justify-between rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-2.5 text-[13px] text-destructive"
          >
            <span>{visibleActionError}</span>
            {actionError && (
              <button
                type="button"
                onClick={() => setActionError(null)}
                aria-label="关闭"
                className="cursor-pointer"
              >
                <X size={14} />
              </button>
            )}
          </div>
        )}

        {/* 待审批加入申请（链接邀请开启审批时） */}
        {isAdmin && joinRequestItems.length > 0 && (
          <section className="space-y-3">
            <h2 className="yp-h3 text-foreground">
              待审批加入申请（{joinRequestItems.length}）
            </h2>
            <div className="rounded-xl border border-border bg-card overflow-hidden shadow-[var(--shadow-card)]">
              <table className="w-full text-[14px]">
                <thead>
                  <tr className="border-b border-border bg-[var(--surface-subtle)] text-left text-[12px] text-muted-foreground">
                    <th className="px-4 py-2.5 font-medium">申请人</th>
                    <th className="px-4 py-2.5 font-medium">预设角色</th>
                    <th className="px-4 py-2.5 font-medium">申请时间</th>
                    <th className="px-4 py-2.5 font-medium">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {joinRequestItems.map((req) => (
                    <tr
                      key={req.id}
                      className="border-b border-border last:border-0 hover:bg-[var(--surface-hover)]/55 transition-colors"
                    >
                      <td className="px-4 py-3">
                        <div className="font-medium text-foreground">
                          {req.userName || req.userPhone || req.userEmail}
                        </div>
                        <div className="text-[12px] text-muted-foreground">
                          {[req.userPhone, req.userEmail]
                            .filter(Boolean)
                            .join(' · ') || '微信账号'}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-[13px] text-muted-foreground">
                        {ROLE_LABELS[req.role]}
                      </td>
                      <td className="px-4 py-3 text-[13px] text-muted-foreground tabular-nums">
                        {new Date(req.createdAt).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            disabled={busyId === req.id}
                            onClick={() =>
                              handleReviewJoinRequest(req.id, true)
                            }
                          >
                            <Check size={13} className="mr-1" />
                            通过
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={busyId === req.id}
                            onClick={() =>
                              handleReviewJoinRequest(req.id, false)
                            }
                          >
                            拒绝
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* 成员名单 */}
        <section className="space-y-3">
          <h2 className="yp-h3 text-foreground">成员名单</h2>
          {Boolean(activeWorkspaceId) && membersQuery.isPending ? (
            <PageSkeleton variant="rows" />
          ) : membersQuery.error ? (
            <PageError
              message={errorMessage(membersQuery.error)}
              onRetry={() => void membersQuery.refetch()}
            />
          ) : (
            <div className="rounded-xl border border-border bg-card overflow-hidden shadow-[var(--shadow-card)]">
              <table className="w-full text-[14px]">
                <thead>
                  <tr className="border-b border-border bg-[var(--surface-subtle)] text-left text-[12px] text-muted-foreground">
                    <th className="px-4 py-2.5 font-medium">成员</th>
                    <th className="px-4 py-2.5 font-medium">角色</th>
                    <th className="px-4 py-2.5 font-medium">加入时间</th>
                    {isAdmin && (
                      <th className="px-4 py-2.5 font-medium">操作</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {memberItems.map((member) => {
                    const contact = [member.phoneNumber, member.email]
                      .filter(Boolean)
                      .join(' · ');
                    return (
                      <tr
                        key={member.userId}
                        className="border-b border-border last:border-0 hover:bg-[var(--surface-hover)]/55 transition-colors"
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-foreground">
                              {member.name ||
                                member.phoneNumber ||
                                member.email ||
                                '未命名成员'}
                            </span>
                            {member.isOwner && (
                              <span className="inline-flex items-center gap-1 text-[12px] font-medium text-primary whitespace-nowrap shrink-0">
                                <Crown size={12} />
                                所有者
                              </span>
                            )}
                          </div>
                          {contact && (
                            <div className="text-[12px] text-muted-foreground">
                              {contact}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {isAdmin && !member.isOwner ? (
                            <FormSelect
                              size="sm"
                              className="w-28"
                              value={member.role}
                              onValueChange={(val) =>
                                handleChangeRole(
                                  member,
                                  val as MemberRecord['role'],
                                )
                              }
                              aria-label={`${member.name} 的角色`}
                              options={(
                                Object.keys(
                                  ROLE_LABELS,
                                ) as MemberRecord['role'][]
                              ).map((value) => ({
                                value,
                                label: ROLE_LABELS[value],
                              }))}
                            />
                          ) : (
                            <span className="text-[13px] text-foreground">
                              {ROLE_LABELS[member.role]}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-[13px] text-muted-foreground tabular-nums">
                          {new Date(member.joinedAt).toLocaleDateString()}
                        </td>
                        {isAdmin && (
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              {isOwner && !member.isOwner && (
                                <button
                                  type="button"
                                  className="text-[13px] text-primary hover:underline cursor-pointer whitespace-nowrap shrink-0"
                                  onClick={() => setTransferTarget(member)}
                                >
                                  设为所有者
                                </button>
                              )}
                              {!member.isOwner && (
                                <button
                                  type="button"
                                  className="inline-flex items-center gap-1 text-[13px] text-destructive hover:underline cursor-pointer whitespace-nowrap shrink-0"
                                  onClick={() => setRemoveTarget(member)}
                                >
                                  <Trash2 size={13} />
                                  移除
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {membersQuery.hasNextPage && (
                <div className="flex justify-center border-t border-border py-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={membersQuery.isFetchingNextPage}
                    onClick={() => void membersQuery.fetchNextPage()}
                  >
                    {membersQuery.isFetchingNextPage ? '加载中…' : '加载更多'}
                  </Button>
                </div>
              )}
            </div>
          )}
        </section>

        {/* 邀请列表（仅管理员可见） */}
        {isAdmin && (
          <section className="space-y-3">
            <h2 className="yp-h3 text-foreground">邀请记录</h2>
            {invitesQuery.isPending ? (
              <PageSkeleton variant="rows" />
            ) : invitesQuery.error ? (
              <PageError
                message={errorMessage(invitesQuery.error)}
                onRetry={() => void invitesQuery.refetch()}
              />
            ) : inviteItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-card px-6 py-8 text-center text-[13px] text-muted-foreground">
                暂无待处理邀请
              </div>
            ) : (
              <div className="rounded-xl border border-border bg-card overflow-hidden shadow-[var(--shadow-card)]">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border bg-[var(--surface-subtle)] text-left text-[12px] text-muted-foreground">
                      <th className="px-4 py-2.5 font-medium">方式与目标</th>
                      <th className="px-4 py-2.5 font-medium">角色</th>
                      <th className="px-4 py-2.5 font-medium">状态</th>
                      <th className="px-4 py-2.5 font-medium">有效期至</th>
                      <th className="px-4 py-2.5 font-medium">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {inviteItems.map((invite) => (
                      <tr
                        key={invite.id}
                        className="border-b border-border last:border-0 hover:bg-[var(--surface-hover)]/55 transition-colors"
                      >
                        <td className="px-4 py-3 text-foreground">
                          <div className="flex items-center gap-2">
                            {invite.kind === 'link' ? (
                              <Link2
                                size={14}
                                className="text-primary shrink-0"
                              />
                            ) : (
                              <Mail
                                size={14}
                                className="text-muted-foreground shrink-0"
                              />
                            )}
                            <span>{formatInviteTargetLabel(invite)}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-[13px] text-muted-foreground">
                          {ROLE_LABELS[invite.role]}
                        </td>
                        <td className="px-4 py-3 text-[13px] text-muted-foreground">
                          {INVITE_STATUS_LABELS[invite.status]}
                        </td>
                        <td className="px-4 py-3 text-[13px] text-muted-foreground tabular-nums">
                          {new Date(invite.expiresAt).toLocaleDateString()}
                        </td>
                        <td className="px-4 py-3">
                          {invite.status === 'pending' && (
                            <div className="flex items-center gap-3">
                              {invite.kind === 'targeted' && (
                                <button
                                  type="button"
                                  disabled={busyId === invite.id}
                                  className="inline-flex items-center gap-1 text-[13px] text-primary hover:underline cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                                  onClick={() => handleResendInvite(invite)}
                                >
                                  <RefreshCw size={12} />
                                  重发
                                </button>
                              )}
                              <button
                                type="button"
                                className="text-[13px] text-destructive hover:underline cursor-pointer whitespace-nowrap shrink-0"
                                onClick={() => setRevokeTarget(invite)}
                              >
                                撤销
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* 单家族协作者审计视图（ADR-0075 Q2：仅组织管理员可见） */}
        {isAdmin && (
          <section className="space-y-3">
            <div>
              <h2 className="yp-h3 text-foreground">
                单家族协作者（{orgCollaborators.length}）
              </h2>
              <p className="text-[12px] text-muted-foreground mt-0.5">
                以下用户仅拥有单个或多个指定家族的协作权限，并非组织核心成员，无法查看组织内其他家族。
              </p>
            </div>
            {orgCollaborators.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-card px-5 py-6 text-center text-[13px] text-muted-foreground">
                暂无单家族协作者。可在具体家族的「家族设置」中单独邀请编辑者。
              </div>
            ) : (
              <div className="rounded-xl border border-border bg-card overflow-hidden shadow-[var(--shadow-card)]">
                <table className="w-full text-[14px]">
                  <thead>
                    <tr className="border-b border-border bg-[var(--surface-subtle)] text-left text-[12px] text-muted-foreground">
                      <th className="px-4 py-2.5 font-medium">协作者</th>
                      <th className="px-4 py-2.5 font-medium">已授权家族</th>
                      <th className="px-4 py-2.5 font-medium text-right">
                        操作
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {orgCollaborators.map((collab) => (
                      <tr
                        key={collab.userId}
                        className="border-b border-border last:border-0 hover:bg-[var(--surface-hover)]/55 transition-colors"
                      >
                        <td className="px-4 py-3">
                          <div className="font-medium text-foreground">
                            {collab.name || '未命名用户'}
                          </div>
                          <div className="text-[12px] text-muted-foreground">
                            {[collab.phoneNumber, collab.email]
                              .filter(Boolean)
                              .join(' · ') || '微信账号'}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1.5">
                            {collab.projects.map((p) => (
                              <span
                                key={p.projectId}
                                className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/40 px-2.5 py-0.5 text-[12px] text-foreground"
                              >
                                <span>{p.projectName}</span>
                                <span className="text-muted-foreground">
                                  · {ROLE_LABELS[p.role]}
                                </span>
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            disabled={busyId === collab.userId}
                            className="text-[13px] text-destructive hover:underline cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                            onClick={() => setRevokeCollabTarget(collab)}
                          >
                            清退全部家族权限
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </div>

      {inviteFormOpen && (
        <InviteFormDialog
          organizationId={activeWorkspaceId}
          onClose={() => setInviteFormOpen(false)}
          onCreatedInvite={(state) => setCreatedInvite(state)}
          onAddedMember={(msg) => {
            setActionNotice(msg);
            void invalidateOrgCollaboration();
          }}
        />
      )}

      {createdInvite && (
        <InviteLinkDialog
          inviteUrl={createdInvite.inviteUrl}
          kind={createdInvite.kind}
          delivery={createdInvite.delivery}
          onClose={() => {
            setCreatedInvite(null);
            void invalidateOrgCollaboration();
          }}
        />
      )}

      <ConfirmDialog
        open={removeTarget !== null}
        title="移除成员"
        description={`移除「${(removeTarget?.name || removeTarget?.phoneNumber || removeTarget?.email) ?? ''}」后，该成员将无法再访问本组织的任何数据。`}
        confirmLabel="移除"
        onConfirm={() => void handleRemove()}
        onCancel={() => setRemoveTarget(null)}
      />

      <ConfirmDialog
        open={transferTarget !== null}
        title="转移所有权"
        description={`把所有者转移给「${(transferTarget?.name || transferTarget?.phoneNumber || transferTarget?.email) ?? ''}」后，你将不再是本组织的所有者，此操作不可撤销。`}
        confirmLabel="转移"
        onConfirm={() => void handleTransfer()}
        onCancel={() => setTransferTarget(null)}
      />

      <ConfirmDialog
        open={revokeTarget !== null}
        title="撤销邀请"
        description={`撤销「${revokeTarget ? formatInviteTargetLabel(revokeTarget) : ''}」后，该邀请立即失效，受邀者将无法再通过它加入。`}
        confirmLabel="撤销"
        onConfirm={() => void handleRevoke()}
        onCancel={() => setRevokeTarget(null)}
      />

      <ConfirmDialog
        open={revokeCollabTarget !== null}
        title="清退单家族协作者"
        description={`清退「${(revokeCollabTarget?.name || revokeCollabTarget?.phoneNumber || revokeCollabTarget?.email) ?? ''}」后，对方将立即失去本组织下全部 ${revokeCollabTarget?.projects.length ?? 0} 个已授权家族的访问权限。`}
        confirmLabel="确认清退"
        danger
        pending={
          revokeCollabTarget !== null && busyId === revokeCollabTarget.userId
        }
        onConfirm={() => void handleRevokeCollaborator()}
        onCancel={() => setRevokeCollabTarget(null)}
      />
    </div>
  );
};

export default MembersPage;
