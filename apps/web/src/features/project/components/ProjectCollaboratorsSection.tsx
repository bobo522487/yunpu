import React, { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Link2,
  Mail,
  QrCode,
  RefreshCw,
  Trash2,
  UserPlus,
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
import {
  createProjectInviteRequest,
  removeProjectMemberRequest,
  resendProjectInviteRequest,
  revokeProjectInviteRequest,
  updateProjectMemberRoleRequest,
  type InviteDelivery,
  type InviteKind,
  type MemberRole,
  type ProjectInviteRole,
  type ProjectMemberRecord,
} from '../../dashboard/api';
import {
  dashboardKeys,
  useProjectInvitesQuery,
  useProjectMembersQuery,
} from '../../dashboard/queries';
import ConfirmDialog from '../../dashboard/components/ConfirmDialog';
import InviteLinkDialog from '../../dashboard/components/InviteLinkDialog';

const ROLE_LABELS: Record<MemberRole, string> = {
  owner: '所有者',
  admin: '管理者',
  editor: '编辑者',
  viewer: '查看者',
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
  const [role, setRole] = useState<ProjectInviteRole>('editor');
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
            精准添加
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
            链接邀请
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
              disabled={saving}
              autoFocus
            />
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
                需要家族所有者审批后入组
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
            onValueChange={(value) => setRole(value as ProjectInviteRole)}
            disabled={saving}
            options={[
              { value: 'editor', label: '编辑者（推荐 · 可编辑谱系与文章）' },
              { value: 'viewer', label: '查看者（仅浏览）' },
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
  /** 嵌入「信息设置」时按「管理员（所有者/管理者）」「参与者（编辑者）」两张卡片展示（ADR-0168） */
  embeddedSplitCards?: boolean;
}> = ({ projectId, projectName, canManageMembers, embeddedSplitCards = false }) => {
  const queryClient = useQueryClient();
  const currentUser = useAuthStore((s) => s.user);

  const membersQuery = useProjectMembersQuery(projectId);
  const myRole = membersQuery.data?.myRole ?? null;
  const invitesQuery = useProjectInvitesQuery(projectId, {
    limit: 50,
    enabled: canManageMembers,
  });

  const [showInviteForm, setShowInviteForm] = useState(false);
  const [createdInvite, setCreatedInvite] =
    useState<CreatedInviteModalState | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [busyInviteId, setBusyInviteId] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] =
    useState<ProjectMemberRecord | null>(null);

  const members = membersQuery.data?.items ?? [];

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
    ]);
  };

  const handleRoleChange = async (userId: string, role: MemberRole) => {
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
      toast.success(
        `已移除「${removeTarget.name || removeTarget.email}」的本家族协作权限`,
      );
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

  const adminMembers = useMemo(
    () => members.filter((m) => m.role === 'owner' || m.role === 'admin'),
    [members],
  );
  const participantMembers = useMemo(
    () => members.filter((m) => m.role === 'editor'),
    [members],
  );

  const renderMemberRow = (member: ProjectMemberRecord) => {
    const isSelf = currentUser?.id === member.userId;
    const displayName = member.name || '未命名用户';
    const initial = displayName.trim().slice(0, 1).toUpperCase();
    const contact = member.phoneNumber || member.email || '微信账号';

    return (
      <div
        key={member.userId}
        className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 sm:flex-nowrap"
      >
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-foreground/80">
            {initial}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[13px] font-medium text-foreground">
                {displayName}
              </span>
              {isSelf && (
                <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                  我
                </span>
              )}
            </div>
            <div className="truncate text-xs text-muted-foreground">
              {contact}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          {canManageMembers &&
          !isSelf &&
          (myRole === 'owner' ||
            (myRole === 'admin' &&
              (member.role === 'editor' || member.role === 'viewer'))) ? (
            <div className="w-28">
              <FormSelect
                size="sm"
                value={member.role}
                disabled={busyUserId === member.userId}
                onValueChange={(value) =>
                  void handleRoleChange(member.userId, value as MemberRole)
                }
                options={
                  myRole === 'owner'
                    ? [
                        { value: 'owner', label: '所有者' },
                        { value: 'admin', label: '管理者' },
                        { value: 'editor', label: '编辑者' },
                        { value: 'viewer', label: '查看者' },
                      ]
                    : [
                        { value: 'editor', label: '编辑者' },
                        { value: 'viewer', label: '查看者' },
                      ]
                }
              />
            </div>
          ) : (
            <span className="min-w-[3.5rem] text-right text-xs text-muted-foreground">
              {ROLE_LABELS[member.role]}
            </span>
          )}

          {canManageMembers && (
            <div className="flex w-7 justify-end">
              {!isSelf &&
                (myRole === 'owner' ||
                  (myRole === 'admin' &&
                    (member.role === 'editor' || member.role === 'viewer'))) && (
                <button
                  type="button"
                  title={`移除「${displayName}」`}
                  aria-label={`移除「${displayName}」`}
                  disabled={busyUserId === member.userId}
                  onClick={() => setRemoveTarget(member)}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  if (embeddedSplitCards) {
    return (
      <div className="space-y-4">
        {/* 管理员卡片（所有者 + 管理者） */}
        <div
          data-testid="info-section-admins"
          className="space-y-1.5"
        >
          <div className="flex items-center justify-between px-1">
            <span className="text-[12px] font-medium text-muted-foreground">
              管理员（{adminMembers.length}）
            </span>
            {canManageMembers && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setShowInviteForm(true)}
                className="h-7 px-2.5 text-[12px]"
              >
                <UserPlus className="mr-1 h-3.5 w-3.5" />
                邀请成员
              </Button>
            )}
          </div>
          <div className="rounded-xl border border-border/70 bg-card divide-y divide-border/55 overflow-hidden">
            {membersQuery.isPending ? (
              <div className="py-6 text-center text-xs text-muted-foreground">
                正在加载管理员列表...
              </div>
            ) : adminMembers.length === 0 ? (
              <div className="py-6 text-center text-xs text-muted-foreground">
                暂无管理员
              </div>
            ) : (
              adminMembers.map(renderMemberRow)
            )}
          </div>
        </div>

        {/* 参与者卡片（编委编辑者） */}
        <div
          data-testid="info-section-participants"
          className="space-y-1.5"
        >
          <div className="flex items-center justify-between px-1">
            <span className="text-[12px] font-medium text-muted-foreground">
              参与者（{participantMembers.length}）
            </span>
            <span className="text-[11px] text-muted-foreground">
              可协作编修谱系与文章；普通族人请在「家族成员」查看
            </span>
          </div>
          <div className="rounded-xl border border-border/70 bg-card divide-y divide-border/55 overflow-hidden">
            {membersQuery.isPending ? (
              <div className="py-6 text-center text-xs text-muted-foreground">
                正在加载参与者列表...
              </div>
            ) : participantMembers.length === 0 ? (
              <div className="py-6 text-center text-xs text-muted-foreground">
                暂无参与者，点击上方「邀请成员」可添加家族编委
              </div>
            ) : (
              participantMembers.map(renderMemberRow)
            )}
          </div>
        </div>

        {/* 待处理邀请（仅存在时展示） */}
        {canManageMembers && pendingInvites.length > 0 && (
          <div className="space-y-1.5">
            <div className="px-1 text-[12px] font-medium text-muted-foreground">
              待处理邀请（{pendingInvites.length}）
            </div>
            <div className="rounded-xl border border-border/70 bg-card divide-y divide-border/55 overflow-hidden">
              {pendingInvites.map((inv) => (
                <div
                  key={inv.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    {inv.kind === 'link' ? (
                      <Link2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    ) : (
                      <Mail className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    )}
                    <span className="truncate font-medium text-foreground">
                      {inv.kind === 'link'
                        ? `链接邀请（已用 ${inv.usedCount}${inv.maxUses ? `/${inv.maxUses}` : ' / 不限'}）`
                        : inv.phone || inv.email}
                    </span>
                    <span className="text-muted-foreground">
                      · {ROLE_LABELS[inv.role]}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    {inv.kind === 'targeted' && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={busyInviteId === inv.id}
                        onClick={() => void handleResendInvite(inv.id)}
                        className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                      >
                        <RefreshCw className="mr-1 h-3 w-3" />
                        重发
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={busyInviteId === inv.id}
                      onClick={() => void handleRevokeInvite(inv.id)}
                      className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive"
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
      </div>
    );
  }

  return (
    <section className="space-y-6">
      {/* 顶部工具行：简洁说明 + 邀请按钮 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          管理「{projectName}」的协作成员与访问角色。
        </p>
        {canManageMembers && (
          <Button
            type="button"
            size="sm"
            onClick={() => setShowInviteForm(true)}
          >
            <UserPlus className="mr-1.5 h-3.5 w-3.5" />
            邀请成员
          </Button>
        )}
      </div>

      {/* 极简成员行列表（无表头、无死列、无横向滚动） */}
      <div className="divide-y divide-border border-y border-border">
        {membersQuery.isPending ? (
          <div className="py-10 text-center text-xs text-muted-foreground">
            正在加载成员列表...
          </div>
        ) : members.length === 0 ? (
          <div className="py-10 text-center text-xs text-muted-foreground">
            暂无协作成员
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
                {/* 左侧：首字头像 + 姓名 + 联系方式 */}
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
                    </div>
                    <div className="truncate text-xs text-muted-foreground">
                      {contact}
                    </div>
                  </div>
                </div>

                {/* 右侧：角色控制 + 移除 */}
                <div className="flex shrink-0 items-center gap-3">
                  {canManageMembers &&
                  !isSelf &&
                  (myRole === 'owner' ||
                    (myRole === 'admin' &&
                      (member.role === 'editor' || member.role === 'viewer'))) ? (
                    <div className="w-28">
                      <FormSelect
                        value={member.role}
                        disabled={busyUserId === member.userId}
                        onValueChange={(value) =>
                          void handleRoleChange(
                            member.userId,
                            value as MemberRole,
                          )
                        }
                        options={
                          myRole === 'owner'
                            ? [
                                { value: 'owner', label: '所有者' },
                                { value: 'admin', label: '管理者' },
                                { value: 'editor', label: '编辑者' },
                                { value: 'viewer', label: '查看者' },
                              ]
                            : [
                                { value: 'editor', label: '编辑者' },
                                { value: 'viewer', label: '查看者' },
                              ]
                        }
                      />
                    </div>
                  ) : (
                    <span className="min-w-[3.5rem] text-right text-xs text-muted-foreground">
                      {ROLE_LABELS[member.role]}
                    </span>
                  )}

                  {canManageMembers && (
                    <div className="flex w-8 justify-end">
                      {!isSelf &&
                        (myRole === 'owner' ||
                          (myRole === 'admin' &&
                            (member.role === 'editor' ||
                              member.role === 'viewer'))) && (
                        <button
                          type="button"
                          title={`移除「${displayName}」`}
                          aria-label={`移除「${displayName}」`}
                          disabled={busyUserId === member.userId}
                          onClick={() => setRemoveTarget(member)}
                          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* 待处理邀请（仅存在时展示） */}
      {canManageMembers && pendingInvites.length > 0 && (
        <div className="space-y-2 pt-2">
          <div className="text-xs font-medium text-muted-foreground">
            待处理邀请 · {pendingInvites.length}
          </div>
          <div className="divide-y divide-border border-y border-border">
            {pendingInvites.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
              >
                <div className="flex min-w-0 items-center gap-2">
                  {inv.kind === 'link' ? (
                    <Link2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  ) : (
                    <Mail className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  )}
                  <span className="truncate font-medium text-foreground">
                    {inv.kind === 'link'
                      ? `链接邀请（已用 ${inv.usedCount}${inv.maxUses ? `/${inv.maxUses}` : ' / 不限'}）`
                      : inv.phone || inv.email}
                  </span>
                  <span className="text-muted-foreground">
                    · {ROLE_LABELS[inv.role]}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  {inv.kind === 'targeted' && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={busyInviteId === inv.id}
                      onClick={() => void handleResendInvite(inv.id)}
                      className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                    >
                      <RefreshCw className="mr-1 h-3 w-3" />
                      重发
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busyInviteId === inv.id}
                    onClick={() => void handleRevokeInvite(inv.id)}
                    className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive"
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
    </section>
  );
};
