import React, { useState } from 'react';
import { Archive, LogOut, Save, Users, X } from 'lucide-react';
import { useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { errorMessage, type ApiError } from '../../../lib/api';
import { classifyOrganizationMutationError } from '../organizationMutationError';
import {
  useCurrentOrganizationId,
  useOrganizationProjectActions,
  useOrganizationQuery,
} from '../queries';
import ConfirmDialog from '../components/ConfirmDialog';
import PageError from '../components/PageError';
import PageSkeleton from '../components/PageSkeleton';
import type { OrgDetail } from '../api';

/** 成员角色展示文案；Owner 是身份而非成员角色，单独以「所有者」标注追加。 */
const ROLE_LABELS: Record<string, string> = {
  admin: '管理员',
  editor: '编辑者',
  viewer: '查看者',
};

function describeRole(org: OrgDetail): string {
  const label = ROLE_LABELS[org.myRole] ?? org.myRole;
  return org.isOwner ? `${label} · 所有者` : label;
}

/**
 * 组织设置页：只处理组织身份与成员归属（账号设置已迁至独立路由）。
 * 页面壳与页头沿用成员页的视觉语言，归档与退出走同一套组织切换闭环。
 */
const WorkspaceSettingsPage: React.FC = () => {
  const navigate = useNavigate();
  const activeWorkspaceId = useCurrentOrganizationId();
  const { renameOrganization, archiveOrganization, leaveOrganization } =
    useOrganizationProjectActions();

  const orgQuery = useOrganizationQuery(activeWorkspaceId);

  const [orgNameDraft, setOrgNameDraft] = useState<{
    orgId: string;
    value: string;
  } | null>(null);
  const [orgSaving, setOrgSaving] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [mutationPending, setMutationPending] = useState(false);
  // 所有写入失败统一在页头下方的错误条展示，与成员页的 actionError 行为一致。
  const [mutationError, setMutationError] = useState<string | null>(null);

  const orgDetail = orgQuery.data ?? null;
  const orgName =
    orgNameDraft && orgNameDraft.orgId === activeWorkspaceId
      ? orgNameDraft.value
      : (orgDetail?.name ?? '');
  const isDirty =
    orgNameDraft !== null &&
    orgNameDraft.orgId === activeWorkspaceId &&
    orgName.trim().length > 0 &&
    orgName !== orgDetail?.name;

  const isOwner = orgDetail?.isOwner ?? false;
  const isArchived = orgDetail?.status === 'archived';
  const canManageOrg = orgDetail?.myRole === 'admin' && !isArchived;
  const canArchive = canManageOrg;
  // Owner 不能退出；归档组织只读，也不允许退出。
  const canLeave = !isOwner && !isArchived;

  const handleSaveOrgName = async () => {
    if (!activeWorkspaceId || !isDirty) return;
    setOrgSaving(true);
    setMutationError(null);
    try {
      await renameOrganization(activeWorkspaceId, orgName);
      setOrgNameDraft(null);
      toast.success('已保存更改');
    } catch (error) {
      setMutationError(errorMessage(error));
    } finally {
      setOrgSaving(false);
    }
  };

  const handleArchive = async () => {
    if (!activeWorkspaceId) return;
    setMutationPending(true);
    setMutationError(null);
    try {
      const { nextOrganization } = await archiveOrganization(activeWorkspaceId);
      setArchiveOpen(false);
      // 有下一组织时 shared helper 已完成会话切换，留在设置页即可；
      // 无组织则进入引导流程。
      if (!nextOrganization) {
        navigate({ to: '/onboarding', replace: true });
      }
    } catch (error) {
      const { message } = classifyOrganizationMutationError(
        (error as ApiError | undefined)?.code,
        errorMessage(error),
      );
      setArchiveOpen(false);
      setMutationError(message);
    } finally {
      setMutationPending(false);
    }
  };

  const handleLeave = async () => {
    if (!activeWorkspaceId) return;
    setMutationPending(true);
    setMutationError(null);
    try {
      const { nextOrganization } = await leaveOrganization(activeWorkspaceId);
      setLeaveOpen(false);
      toast.success('已退出组织');
      // 共享 helper 已完成组织列表刷新与会话切换，这里只负责路由。
      navigate({
        to: nextOrganization ? '/home' : '/onboarding',
        replace: true,
      });
    } catch (error) {
      // 409（所有者约束）与网络错误都留在本页，按 ADR-0031 只展示具体指引。
      const { message } = classifyOrganizationMutationError(
        (error as ApiError | undefined)?.code,
        errorMessage(error),
      );
      setLeaveOpen(false);
      setMutationError(message);
    } finally {
      setMutationPending(false);
    }
  };

  if (orgQuery.isPending) {
    return (
      <div className='flex-1 h-full overflow-y-auto bg-background'>
        <div className='max-w-2xl mx-auto px-4 md:px-6 py-7'>
          <PageSkeleton variant='form' />
        </div>
      </div>
    );
  }

  if (orgQuery.error || !orgDetail) {
    return (
      <div className='flex-1 h-full overflow-y-auto bg-background'>
        <div className='max-w-2xl mx-auto px-4 md:px-6 py-7'>
          <PageError
            message={orgQuery.error ? errorMessage(orgQuery.error) : '未找到当前组织'}
            onRetry={() => void orgQuery.refetch()}
          />
        </div>
      </div>
    );
  }

  return (
    <div className='flex-1 h-full overflow-y-auto bg-background'>
      <div className='max-w-2xl mx-auto px-4 md:px-6 py-7 space-y-8'>
        <div className='flex items-center justify-between gap-4'>
          <div>
            <h1 className='yp-h1 text-foreground'>组织设置</h1>
            <p className='text-[14px] text-muted-foreground mt-1 tabular-nums'>
              {orgDetail.name} · 我的角色：{describeRole(orgDetail)}
              {isArchived ? ' · 已归档' : ''} · 共 {orgDetail.memberCount} 名成员
            </p>
          </div>
          <Button
            size='sm'
            variant='outline'
            onClick={() => navigate({ to: '/members' })}
          >
            <Users size={15} className='mr-1.5' />
            成员管理
          </Button>
        </div>

        {/* 统一错误条：与成员页的 actionError 同构，文案字号按 ADR-0031 保持 12px。 */}
        {mutationError && (
          <div
            role='alert'
            className='flex items-center justify-between rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-2.5 text-[12px] text-destructive'
          >
            <span>{mutationError}</span>
            <button
              type='button'
              onClick={() => setMutationError(null)}
              aria-label='关闭'
              className='cursor-pointer'
            >
              <X size={14} />
            </button>
          </div>
        )}

        {/* 组织名称与归档 */}
        <section className='space-y-3 border-t border-border pt-6'>
          <h2 className='yp-h3 text-foreground'>组织名称</h2>
          <div className='rounded-xl border border-border bg-card overflow-hidden shadow-[var(--shadow-card)]'>
            <div className='px-4 py-4 space-y-4'>
              <p className='text-[13px] text-muted-foreground'>
                组织名称会展示给该组织下的所有成员。
              </p>

              {!canManageOrg && (
                <p
                  role='status'
                  className='rounded-md border border-border bg-muted/30 px-3 py-2 text-[13px] text-muted-foreground'
                >
                  {isArchived
                    ? '该组织已归档，仅支持只读查看'
                    : '只有管理员可以修改组织名称。'}
                </p>
              )}

              <div className='flex flex-col gap-3 sm:flex-row sm:items-start'>
                <div className='flex-1 space-y-1.5'>
                  <Label htmlFor='org-name'>组织名称</Label>
                  <Input
                    id='org-name'
                    value={orgName}
                    disabled={!canManageOrg || orgSaving}
                    autoComplete='off'
                    onChange={(event) =>
                      setOrgNameDraft({
                        orgId: activeWorkspaceId,
                        value: event.target.value,
                      })
                    }
                    className='focus-visible:border-primary focus-visible:ring-primary/20'
                  />
                </div>
                {canManageOrg && (
                  <Button
                    type='button'
                    className='sm:mt-6'
                    disabled={!isDirty || orgSaving}
                    onClick={() => void handleSaveOrgName()}
                  >
                    <Save size={14} className='mr-1.5' />
                    保存
                  </Button>
                )}
              </div>
            </div>

            {canArchive && (
              <div className='border-t border-border px-4 py-4'>
                <Button
                  type='button'
                  variant='destructive'
                  size='sm'
                  onClick={() => {
                    setMutationError(null);
                    setArchiveOpen(true);
                  }}
                >
                  <Archive size={14} className='mr-1.5' />
                  归档组织
                </Button>
                <p className='mt-2 text-[12px] text-muted-foreground'>
                  归档后该组织仅支持只读查看，请在确认前保存所需资料。
                </p>
              </div>
            )}
          </div>
        </section>

        {/* 危险区：归档组织只读；Owner 走所有权转移；其余成员可退出。 */}
        <section className='space-y-3 border-t border-border pt-6'>
          <h2 className='yp-h3 text-foreground'>危险区</h2>
          {isArchived ? (
            <div
              role='status'
              className='rounded-lg border border-border bg-muted/30 p-5 text-[13px] text-muted-foreground'
            >
              该组织已归档，仅支持只读查看
            </div>
          ) : (
            <div className='rounded-lg border border-destructive/30 bg-destructive/5 p-5'>
              {isOwner ? (
                <>
                  <p className='text-[14px] font-medium text-foreground'>
                    退出组织前请先将所有权转移给其他成员
                  </p>
                  <p className='mt-1 text-[13px] leading-relaxed text-muted-foreground'>
                    所有者是组织唯一的所有权持有者，转移完成后即可退出。
                  </p>
                </>
              ) : (
                <>
                  <p className='text-[14px] font-medium text-foreground'>
                    退出组织
                  </p>
                  <p className='mt-1 text-[13px] leading-relaxed text-muted-foreground'>
                    退出后将无法访问该组织下的家族项目与谱系数据，请谨慎操作。
                  </p>
                  <Button
                    type='button'
                    variant='destructive'
                    size='sm'
                    className='mt-4'
                    onClick={() => {
                      setMutationError(null);
                      setLeaveOpen(true);
                    }}
                  >
                    <LogOut size={14} className='mr-1.5' />
                    退出组织
                  </Button>
                </>
              )}
            </div>
          )}
        </section>

        <ConfirmDialog
          open={archiveOpen}
          title='归档组织'
          description={`归档后「${orgDetail.name}」将仅支持只读查看，确定继续吗？`}
          confirmLabel='确认归档'
          pending={mutationPending}
          onConfirm={() => void handleArchive()}
          onCancel={() => setArchiveOpen(false)}
        />
        {canLeave && (
          <ConfirmDialog
            open={leaveOpen}
            title='退出组织'
            description={`确定退出「${orgDetail.name}」吗？退出后将无法访问该组织的数据。`}
            confirmLabel='确认退出'
            pending={mutationPending}
            onConfirm={() => void handleLeave()}
            onCancel={() => setLeaveOpen(false)}
          />
        )}
      </div>
    </div>
  );
};

export default WorkspaceSettingsPage;
