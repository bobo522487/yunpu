import React, { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Crown,
  Link2,
  Mail,
  QrCode,
  RefreshCw,
  Shield,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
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
import { AdminBindPersonModal } from '../../person-binding/AdminBindPersonModal';
import {
  approveProjectJoinRequest,
  createProjectInviteRequest,
  rejectProjectJoinRequest,
  removeProjectMemberRequest,
  resendProjectInviteRequest,
  revokeProjectInviteRequest,
  updateProjectMemberRoleRequest,
  type InviteDelivery,
  type InviteKind,
  type InviteRecord,
  type MemberRole,
  type ProjectCollaboratorRole,
  type ProjectMemberRecord,
} from '../../dashboard/api';
import {
  dashboardKeys,
  useProjectInvitesQuery,
  useProjectJoinRequestsQuery,
  useProjectMembersQuery,
} from '../../dashboard/queries';
import ConfirmDialog from '../../dashboard/components/ConfirmDialog';
import InviteLinkDialog from '../../dashboard/components/InviteLinkDialog';

const ROLE_LABELS: Record<MemberRole, string> = {
  admin: '所有者',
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

function ProjectInviteFormDialog(props: {
  projectId: string;
  projectName: string;
  onClose: () => void;
  onCreatedInvite: (state: CreatedInviteModalState) => void;
  onAddedMember: (message: string) => void;
}) {
  const { projectId, projectName, onClose, onCreatedInvite, onAddedMember } =
    props;
  const [tab, setTab] = useState<'targeted' | 'link'>('targeted');
  const [identifier, setIdentifier] = useState('');
  const [role, setRole] = useState<ProjectCollaboratorRole>('editor');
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
        const result = await createProjectInviteRequest(projectId, {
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

      const result = await createProjectInviteRequest(projectId, {
        kind: 'targeted',
        identifier: identifier.trim(),
        role,
        requireApproval: false,
      });

      if (result.outcome === 'added_member' && result.projectMember) {
        const label =
          result.projectMember.name ||
          result.projectMember.phoneNumber ||
          result.projectMember.email ||
          '该用户';
        onAddedMember(
          `已将「${label}」直接添加为「${projectName}」的${ROLE_LABELS[result.projectMember.role]}`,
        );
        onClose();
        return;
      }

      if (result.outcome === 'already_member' && result.projectMember) {
        const label =
          result.projectMember.name ||
          result.projectMember.phoneNumber ||
          result.projectMember.email ||
          '该用户';
        setError(
          `「${label}」已是本家族协作者（当前角色：${ROLE_LABELS[result.projectMember.role]}）`,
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
      ariaLabel={`邀请加入「${projectName}」`}
    >
      <ModalHeader
        title={`邀请加入「${projectName}」`}
        onClose={onClose}
        closeDisabled={saving}
      />

      <ModalBody className="space-y-4">
        <p className="text-xs text-muted-foreground">
          仅授予本家族的协作权限，不会暴露组织内其他家族。
        </p>
        <div
          role="tablist"
          aria-label="家族邀请方式"
          className="grid grid-cols-2 rounded-lg bg-muted/60 p-1 text-xs"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'targeted'}
            onClick={() => {
              setTab('targeted');
              setError(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors cursor-pointer ${
              tab === 'targeted'
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Mail size={13} />
            手机号 / 邮箱精准添加
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'link'}
            onClick={() => {
              setTab('link');
              setError(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors cursor-pointer ${
              tab === 'link'
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <QrCode size={13} />
            微信 / 链接邀请
          </button>
        </div>

        {tab === 'targeted' ? (
          <div>
            <Label htmlFor="project-invite-identifier" className="mb-1.5 block">
              手机号或邮箱
            </Label>
            <Input
              id="project-invite-identifier"
              type="text"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="13800138000 或 member@example.com"
              disabled={saving}
              autoFocus
            />
            <p className="mt-1.5 text-[11px] text-muted-foreground">
              若对方已注册，将直接加入本家族；若未注册，将生成定向邀请链接。
            </p>
          </div>
        ) : (
          <div className="space-y-3 rounded-lg border border-border bg-muted/20 p-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label
                  htmlFor="project-invite-expires"
                  className="mb-1 block text-xs"
                >
                  有效期
                </Label>
                <FormSelect
                  id="project-invite-expires"
                  value={expiresInHours}
                  onValueChange={setExpiresInHours}
                  disabled={saving}
                  options={[
                    { value: '24', label: '24 小时' },
                    { value: '168', label: '7 天（默认）' },
                    { value: '720', label: '30 天' },
                  ]}
                />
              </div>
              <div>
                <Label
                  htmlFor="project-invite-max-uses"
                  className="mb-1 block text-xs"
                >
                  使用次数上限
                </Label>
                <FormSelect
                  id="project-invite-max-uses"
                  value={maxUsesOption}
                  onValueChange={setMaxUsesOption}
                  disabled={saving}
                  options={[
                    { value: '1', label: '1 次（单人专用）' },
                    { value: '10', label: '10 次（小群）' },
                    { value: 'unlimited', label: '不限次数（族亲群）' },
                  ]}
                />
              </div>
            </div>
            <label className="flex items-start gap-2 text-xs text-foreground cursor-pointer select-none">
              <input
                type="checkbox"
                checked={requireApproval}
                onChange={(e) => setRequireApproval(e.target.checked)}
                disabled={saving}
                className="mt-0.5 rounded border-border"
              />
              <span>
                需要家族管理员审批后入组
                <span className="block text-[11px] text-muted-foreground">
                  适合发到家族微信群，审批通过后对方才能访问本家族数据。
                </span>
              </span>
            </label>
          </div>
        )}

        <div>
          <Label htmlFor="project-invite-role" className="mb-1.5 block">
            家族协作角色
          </Label>
          <FormSelect
            id="project-invite-role"
            value={role}
            onValueChange={(value) => setRole(value as ProjectCollaboratorRole)}
            disabled={saving}
            options={[
              { value: 'editor', label: '编辑者（推荐 · 可编辑谱系与文章）' },
              { value: 'viewer', label: '查看者（仅浏览）' },
              { value: 'admin', label: '家族管理员（可管理本家族协作者，不可删除家族）' },
            ]}
          />
        </div>

        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
      </ModalBody>

      <ModalFooter>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onClose}
          disabled={saving}
        >
          取消
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={() => void submit()}
          disabled={saving || (tab === 'targeted' && !identifier.trim())}
        >
          {saving
            ? '处理中...'
            : tab === 'link'
              ? '生成家族邀请链接'
              : '添加 / 发送邀请'}
        </Button>
      </ModalFooter>
    </ModalShell>
  );
}

export const ProjectCollaboratorsSection: React.FC<{
  projectId: string;
  projectName: string;
  canManageMembers: boolean;
}> = ({ projectId, projectName, canManageMembers }) => {
  const queryClient = useQueryClient();
  const currentUser = useAuthStore((s) => s.user);

  const membersQuery = useProjectMembersQuery(projectId);
  const invitesQuery = useProjectInvitesQuery(projectId, {
    limit: 50,
    enabled: canManageMembers,
  });
  const joinRequestsQuery = useProjectJoinRequestsQuery(projectId, {
    enabled: canManageMembers,
  });

  const [showInviteForm, setShowInviteForm] = useState(false);
  const [createdInvite, setCreatedInvite] =
    useState<CreatedInviteModalState | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [busyInviteId, setBusyInviteId] = useState<string | null>(null);
  const [busyRequestId, setBusyRequestId] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] =
    useState<ProjectMemberRecord | null>(null);
  const [bindTarget, setBindTarget] =
    useState<ProjectMemberRecord | null>(null);

  const members = membersQuery.data?.items ?? [];
  const joinRequests = joinRequestsQuery.data?.items ?? [];

  const pendingInvites = useMemo(
    () =>
      (invitesQuery.data?.items ?? []).filter(
        (item) => item.status === 'pending',
      ),
    [invitesQuery.data?.items],
  );

  const invalidateAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: dashboardKeys.projectMembers(projectId),
      }),
      queryClient.invalidateQueries({
        queryKey: dashboardKeys.projectInvites(projectId, { limit: 50 }),
      }),
      queryClient.invalidateQueries({
        queryKey: dashboardKeys.projectJoinRequests(projectId),
      }),
    ]);
  };

  const handleRoleChange = async (userId: string, role: ProjectCollaboratorRole) => {
    setBusyUserId(userId);
    try {
      await updateProjectMemberRoleRequest(projectId, userId, role);
      toast.success('家族协作者角色已更新');
      await invalidateAll();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleRemove = async () => {
    if (!removeTarget) return;
    setBusyUserId(removeTarget.userId);
    try {
      await removeProjectMemberRequest(projectId, removeTarget.userId);
      toast.success(`已移除「${removeTarget.name || removeTarget.email}」的本家族协作权限`);
      setRemoveTarget(null);
      await invalidateAll();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleResendInvite = async (inviteId: string) => {
    setBusyInviteId(inviteId);
    try {
      const result = await resendProjectInviteRequest(projectId, inviteId);
      setCreatedInvite({
        inviteUrl: result.inviteUrl,
        kind: 'targeted',
        delivery: result.delivery,
      });
      await invalidateAll();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusyInviteId(null);
    }
  };

  const handleRevokeInvite = async (inviteId: string) => {
    setBusyInviteId(inviteId);
    try {
      await revokeProjectInviteRequest(projectId, inviteId);
      toast.success('家族邀请已撤销');
      await invalidateAll();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusyInviteId(null);
    }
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
      await invalidateAll();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusyRequestId(null);
    }
  };

  return (
    <section className="rounded-xl border border-border bg-card p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold text-foreground">
            家族协作成员
          </h2>
          <p className="text-[12px] text-muted-foreground mt-1">
            单家族协作者仅能访问「{projectName}」，看不到组织内其他家族；组织核心成员自动继承本家族权限。
          </p>
        </div>
        {canManageMembers && (
          <Button
            type="button"
            size="sm"
            onClick={() => setShowInviteForm(true)}
          >
            <UserPlus size={14} className="mr-1.5" />
            添加 / 邀请家族协作者
          </Button>
        )}
      </div>

      {/* 待审批家族加入申请 */}
      {canManageMembers && joinRequests.length > 0 && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 space-y-3">
          <div className="text-xs font-semibold text-foreground">
            待审批的家族加入申请（{joinRequests.length}）
          </div>
          <div className="space-y-2">
            {joinRequests.map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-background px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-medium text-foreground">
                    {req.userName || req.userPhone || req.userEmail}
                  </span>
                  <span className="ml-2 text-muted-foreground">
                    申请角色：{ROLE_LABELS[req.role]}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busyRequestId === req.id}
                    onClick={() => void handleReviewRequest(req.id, false)}
                  >
                    <X size={13} className="mr-1" />
                    拒绝
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={busyRequestId === req.id}
                    onClick={() => void handleReviewRequest(req.id, true)}
                  >
                    <Check size={13} className="mr-1" />
                    同意加入
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 成员列表 */}
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-left text-[13px]">
          <thead className="bg-muted/40 text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2.5 font-medium">成员</th>
              <th className="px-4 py-2.5 font-medium">来源</th>
              <th className="px-4 py-2.5 font-medium">本家族角色</th>
              <th className="px-4 py-2.5 font-medium">绑定人物</th>
              {canManageMembers && (
                <th className="px-4 py-2.5 text-right font-medium">操作</th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {membersQuery.isPending ? (
              <tr>
                <td
                  colSpan={canManageMembers ? 5 : 4}
                  className="px-4 py-6 text-center text-xs text-muted-foreground"
                >
                  正在加载成员列表...
                </td>
              </tr>
            ) : members.length === 0 ? (
              <tr>
                <td
                  colSpan={canManageMembers ? 5 : 4}
                  className="px-4 py-6 text-center text-xs text-muted-foreground"
                >
                  暂无协作成员
                </td>
              </tr>
            ) : (
              members.map((member) => {
                const isSelf = currentUser?.id === member.userId;
                const isProjectOnly = member.source === 'project';
                return (
                  <tr key={member.userId} className="hover:bg-muted/20">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-1.5 font-medium text-foreground">
                        <span>{member.name || '未命名用户'}</span>
                        {member.isOrgOwner && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                            <Crown size={10} />
                            所有者
                          </span>
                        )}
                        {isSelf && (
                          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                            我
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {member.phoneNumber || member.email || '微信账号'}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      {isProjectOnly ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                          单家族协作
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                          <Shield size={10} />
                          组织核心成员
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      {canManageMembers && isProjectOnly && !isSelf ? (
                        <div className="w-32">
                          <FormSelect
                            value={member.role}
                            disabled={busyUserId === member.userId}
                            onValueChange={(value) =>
                              void handleRoleChange(
                                member.userId,
                                value as ProjectCollaboratorRole,
                              )
                            }
                            options={[
                              { value: 'admin', label: '管理员' },
                              { value: 'editor', label: '编辑者' },
                              { value: 'viewer', label: '查看者' },
                            ]}
                          />
                        </div>
                      ) : (
                        <span className="text-foreground">
                          {ROLE_LABELS[member.role]}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        {member.boundPerson ? (
                          <span className="inline-flex items-center rounded bg-emerald-600/15 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                            {member.boundPerson.displayName}
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            未绑定
                          </span>
                        )}
                        {canManageMembers && (
                          <button
                            type="button"
                            onClick={() => setBindTarget(member)}
                            className="text-[11px] text-primary hover:underline underline-offset-2 cursor-pointer"
                          >
                            {member.boundPerson ? '改绑' : '绑定'}
                          </button>
                        )}
                      </div>
                    </td>
                    {canManageMembers && (
                      <td className="px-4 py-2.5 text-right">
                        {isProjectOnly && !isSelf ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="text-destructive hover:text-destructive"
                            disabled={busyUserId === member.userId}
                            onClick={() => setRemoveTarget(member)}
                          >
                            <Trash2 size={13} className="mr-1" />
                            移除
                          </Button>
                        ) : (
                          <span className="text-[11px] text-muted-foreground">
                            {isProjectOnly ? '当前账号' : '由组织继承'}
                          </span>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* 待处理的家族邀请 */}
      {canManageMembers && pendingInvites.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-medium text-muted-foreground">
            待处理的家族邀请（{pendingInvites.length}）
          </div>
          <div className="divide-y divide-border rounded-lg border border-border">
            {pendingInvites.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
              >
                <div className="flex items-center gap-2">
                  {inv.kind === 'link' ? (
                    <Link2 size={13} className="text-muted-foreground" />
                  ) : (
                    <Mail size={13} className="text-muted-foreground" />
                  )}
                  <span className="font-medium text-foreground">
                    {inv.kind === 'link'
                      ? `微信 / 链接邀请（已用 ${inv.usedCount}${inv.maxUses ? `/${inv.maxUses}` : ' / 不限'}）`
                      : inv.phone || inv.email}
                  </span>
                  <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                    {ROLE_LABELS[inv.role]}
                  </span>
                  <span className="text-muted-foreground">
                    {INVITE_STATUS_LABELS[inv.status]}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {inv.kind === 'targeted' && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busyInviteId === inv.id}
                      onClick={() => void handleResendInvite(inv.id)}
                    >
                      <RefreshCw size={12} className="mr-1" />
                      重发
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-destructive hover:text-destructive"
                    disabled={busyInviteId === inv.id}
                    onClick={() => void handleRevokeInvite(inv.id)}
                  >
                    撤销
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {showInviteForm && (
        <ProjectInviteFormDialog
          projectId={projectId}
          projectName={projectName}
          onClose={() => setShowInviteForm(false)}
          onCreatedInvite={(state) => {
            setCreatedInvite(state);
            void invalidateAll();
          }}
          onAddedMember={(msg) => {
            toast.success(msg);
            void invalidateAll();
          }}
        />
      )}

      {createdInvite && (
        <InviteLinkDialog
          inviteUrl={createdInvite.inviteUrl}
          kind={createdInvite.kind}
          delivery={createdInvite.delivery}
          onClose={() => setCreatedInvite(null)}
        />
      )}

      <ConfirmDialog
        open={removeTarget !== null}
        title="移除家族协作者"
        description={`移除后，「${(removeTarget?.name || removeTarget?.phoneNumber || removeTarget?.email) ?? ''}」将立即失去访问「${projectName}」的权限。`}
        confirmLabel="确认移除"
        danger
        pending={removeTarget !== null && busyUserId === removeTarget.userId}
        onCancel={() => setRemoveTarget(null)}
        onConfirm={() => void handleRemove()}
      />

      <AdminBindPersonModal
        projectId={projectId}
        member={bindTarget}
        boundPersonIdsByOther={
          new Set(
            members
              .filter(
                (m) => m.userId !== bindTarget?.userId && m.boundPerson?.personId,
              )
              .map((m) => m.boundPerson!.personId),
          )
        }
        onClose={() => setBindTarget(null)}
        onChanged={() => {
          toast.success('已更新成员的谱系人物绑定');
          void invalidateAll();
        }}
      />
    </section>
  );
};
