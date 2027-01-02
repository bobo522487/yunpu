import React, { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { MemberInvitePolicy } from '@yunpu/shared'
import {
  Check,
  Copy,
  Inbox,
  Link2,
  MailPlus,
  RefreshCw,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { errorMessage } from '../../../lib/api'
import {
  createProjectInviteRequest,
  resendProjectInviteRequest,
  revokeProjectInviteRequest,
  updateProject,
  type ProjectInviteRole,
} from '../../dashboard/api'
import {
  dashboardKeys,
  invalidateVisibleProjects,
  useProjectInvitesQuery,
  useProjectJoinRequestsQuery,
} from '../../dashboard/queries'
import {
  useMyPersonBinding,
  usePersonBindingRequestsQuery,
} from '../../person-binding/useMyPersonBinding'
import type { RequestsWorkbenchTab } from '../familyManagementSection'
import {
  ProjectClanBindingsSection,
  ProjectClanRequestsSection,
} from './ProjectClanMembersSection'

export interface ProjectRequestsWorkbenchSectionProps {
  projectId: string
  projectName: string
  projectVersion: number
  memberInvitePolicy: MemberInvitePolicy
  canManageMembers: boolean
  activeTab: RequestsWorkbenchTab
  onTabChange: (tab: RequestsWorkbenchTab) => void
}

/**
 * 申请管理三合一工作台（ADR-0143 §2）：
 * 统一收口「待审批」「邀请入族（含成员邀请策略与邀请链接）」「已绑定认领」。
 */
export const ProjectRequestsWorkbenchSection: React.FC<
  ProjectRequestsWorkbenchSectionProps
> = ({
  projectId,
  projectName,
  projectVersion,
  memberInvitePolicy,
  canManageMembers,
  activeTab,
  onTabChange,
}) => {
  const queryClient = useQueryClient()
  const myBindingQuery = useMyPersonBinding(projectId)
  const canReviewBindings =
    canManageMembers || Boolean(myBindingQuery.data?.canReviewBindingRequests)
  const joinRequestsQuery = useProjectJoinRequestsQuery(projectId, {
    enabled: canManageMembers,
  })
  const bindingRequestsQuery = usePersonBindingRequestsQuery(projectId, {
    enabled: canReviewBindings,
  })
  const invitesQuery = useProjectInvitesQuery(projectId, {
    limit: 50,
    enabled: canManageMembers && activeTab === 'invites',
  })

  const pendingJoinCount =
    (joinRequestsQuery.data?.items?.length ?? 0) +
    (bindingRequestsQuery.data?.items?.length ?? 0)
  const pendingInvites = (invitesQuery.data?.items ?? []).filter(
    (item) => item.status === 'pending'
  )

  // 邀请策略状态
  const [savingPolicy, setSavingPolicy] = useState(false)

  // 创建邀请表单状态
  const [inviteKind, setInviteKind] = useState<'link' | 'targeted'>('link')
  const [inviteRole, setInviteRole] = useState<ProjectInviteRole>('viewer')
  const [inviteEmail, setInviteEmail] = useState('')
  const [creatingInvite, setCreatingInvite] = useState(false)
  const [latestInviteUrl, setLatestInviteUrl] = useState<string | null>(null)
  const [copiedUrl, setCopiedUrl] = useState(false)
  const [busyInviteId, setBusyInviteId] = useState<string | null>(null)

  const handlePolicyChange = async (nextPolicy: MemberInvitePolicy) => {
    if (
      !canManageMembers ||
      savingPolicy ||
      nextPolicy === memberInvitePolicy
    ) {
      return
    }
    setSavingPolicy(true)
    try {
      const updated = await updateProject(projectId, {
        memberInvitePolicy: nextPolicy,
        version: projectVersion,
      })
      queryClient.setQueryData(dashboardKeys.project(projectId), updated)
      await invalidateVisibleProjects(queryClient)
      toast.success('成员邀请策略已更新')
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setSavingPolicy(false)
    }
  }

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canManageMembers || creatingInvite) return
    if (inviteKind === 'targeted' && !inviteEmail.trim()) {
      toast.error('请填写受邀人邮箱')
      return
    }
    setCreatingInvite(true)
    try {
      const result = await createProjectInviteRequest(projectId, {
        kind: inviteKind,
        role: inviteRole,
        requireApproval: inviteKind === 'link',
        ...(inviteKind === 'targeted' ? { email: inviteEmail.trim() } : {}),
      })
      setLatestInviteUrl(result.inviteUrl ?? null)
      setCopiedUrl(false)
      setInviteEmail('')
      toast.success(
        inviteKind === 'link' ? '已生成家族邀请链接' : '已发送定向邀请'
      )
      await queryClient.invalidateQueries({
        queryKey: dashboardKeys.projectInvites(projectId, { limit: 50 }),
      })
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setCreatingInvite(false)
    }
  }

  const handleCopyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url)
      setCopiedUrl(true)
      toast.success('已复制邀请链接')
    } catch {
      toast.error('复制失败，请手动选中复制')
    }
  }

  const handleResend = async (inviteId: string) => {
    setBusyInviteId(inviteId)
    try {
      const res = await resendProjectInviteRequest(projectId, inviteId)
      setLatestInviteUrl(res.inviteUrl)
      toast.success('已刷新邀请链接')
      await queryClient.invalidateQueries({
        queryKey: dashboardKeys.projectInvites(projectId, { limit: 50 }),
      })
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusyInviteId(null)
    }
  }

  const handleRevoke = async (inviteId: string) => {
    setBusyInviteId(inviteId)
    try {
      await revokeProjectInviteRequest(projectId, inviteId)
      toast.success('邀请已撤销')
      await queryClient.invalidateQueries({
        queryKey: dashboardKeys.projectInvites(projectId, { limit: 50 }),
      })
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusyInviteId(null)
    }
  }

  const tabs: Array<{
    key: RequestsWorkbenchTab
    label: string
    icon: React.ComponentType<{ className?: string }>
    badge?: number
  }> = [
    {
      key: 'pending',
      label: '待审批',
      icon: Inbox,
      badge: pendingJoinCount > 0 ? pendingJoinCount : undefined,
    },
    {
      key: 'invites',
      label: '邀请入族',
      icon: MailPlus,
    },
    {
      key: 'bindings',
      label: '已绑定认领',
      icon: Link2,
    },
  ]

  return (
    <div className='space-y-6'>
      {/* 分段 Tab 导航 */}
      <div
        role='tablist'
        aria-label='申请管理子视图'
        className='inline-flex flex-wrap gap-1 rounded-lg border border-border bg-muted/40 p-1'
      >
        {tabs.map((item) => {
          const Icon = item.icon
          const isActive = activeTab === item.key
          return (
            <button
              key={item.key}
              type='button'
              role='tab'
              aria-selected={isActive}
              onClick={() => onTabChange(item.key)}
              className={cn(
                'inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Icon className='h-4 w-4' aria-hidden='true' />
              <span>{item.label}</span>
              {typeof item.badge === 'number' && (
                <span className='inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground tabular-nums'>
                  {item.badge}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* Tab 1: 待审批 */}
      {activeTab === 'pending' && (
        <ProjectClanRequestsSection
          projectId={projectId}
          projectName={projectName}
          canManageMembers={canManageMembers}
        />
      )}

      {/* Tab 2: 邀请入族 + 邀请策略 */}
      {activeTab === 'invites' && (
        <div className='space-y-6'>
          {/* 成员邀请策略 */}
          <div className='space-y-3 rounded-lg border border-border bg-card p-5'>
            <div className='flex items-center justify-between gap-2'>
              <label
                htmlFor='requests-member-invite-policy'
                className='text-sm font-semibold text-foreground'
              >
                成员邀请策略
              </label>
              {!canManageMembers && (
                <span className='text-xs text-muted-foreground'>
                  仅族长可调整
                </span>
              )}
            </div>
            <select
              id='requests-member-invite-policy'
              value={memberInvitePolicy}
              disabled={!canManageMembers || savingPolicy}
              onChange={(e) =>
                void handlePolicyChange(e.target.value as MemberInvitePolicy)
              }
              className='h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60'
            >
              <option value='invite_only'>
                允许已绑定族人邀请亲友（统一由管理员审批）
              </option>
              <option value='delegated_approval'>
                允许已绑定族人邀请并开放直系委托审批（仅限配偶/父母/兄妹/直系后代）
              </option>
              <option value='disabled'>
                禁止普通成员邀请（仅族长可发邀请，立即拦截已有成员链接）
              </option>
            </select>
            <p className='text-xs leading-relaxed text-muted-foreground'>
              开启后，已完成本人绑定的族人可在小程序转发受限邀请卡；受邀人仍须经手机号自助认证或人工审核后方可入族。
            </p>
          </div>

          {/* 发起邀请 */}
          {canManageMembers && (
            <form
              onSubmit={(e) => void handleCreateInvite(e)}
              className='space-y-4 rounded-lg border border-border bg-card p-5'
            >
              <div className='text-sm font-semibold text-foreground'>
                生成邀请链接或定向邀请
              </div>

              <div className='grid gap-3 sm:grid-cols-3'>
                <div className='space-y-1.5'>
                  <label className='text-xs font-medium text-muted-foreground'>
                    邀请方式
                  </label>
                  <select
                    value={inviteKind}
                    onChange={(e) =>
                      setInviteKind(e.target.value as 'link' | 'targeted')
                    }
                    className='h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground'
                  >
                    <option value='link'>公开邀请链接</option>
                    <option value='targeted'>指定邮箱定向邀请</option>
                  </select>
                </div>

                <div className='space-y-1.5'>
                  <label className='text-xs font-medium text-muted-foreground'>
                    加入后角色
                  </label>
                  <select
                    value={inviteRole}
                    onChange={(e) =>
                      setInviteRole(e.target.value as ProjectInviteRole)
                    }
                    className='h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground'
                  >
                    <option value='viewer'>普通族员（查看）</option>
                    <option value='editor'>家族编修（编辑）</option>
                  </select>
                </div>

                {inviteKind === 'targeted' && (
                  <div className='space-y-1.5'>
                    <label className='text-xs font-medium text-muted-foreground'>
                      受邀人邮箱
                    </label>
                    <Input
                      type='email'
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      className='h-9 text-sm'
                    />
                  </div>
                )}
              </div>

              <div className='flex flex-wrap items-center gap-3'>
                <Button type='submit' size='sm' disabled={creatingInvite}>
                  <MailPlus className='mr-1.5 h-4 w-4' aria-hidden='true' />
                  {creatingInvite ? '生成中…' : '生成邀请'}
                </Button>
              </div>

              {latestInviteUrl && (
                <div className='flex flex-wrap items-center gap-2 rounded-lg border border-primary/25 bg-primary/5 px-3 py-2.5'>
                  <code className='min-w-0 flex-1 truncate text-xs text-foreground'>
                    {latestInviteUrl}
                  </code>
                  <Button
                    type='button'
                    size='sm'
                    variant='outline'
                    onClick={() => void handleCopyUrl(latestInviteUrl)}
                    className='h-7 shrink-0 gap-1 text-xs'
                  >
                    {copiedUrl ? (
                      <Check className='h-3.5 w-3.5' aria-hidden='true' />
                    ) : (
                      <Copy className='h-3.5 w-3.5' aria-hidden='true' />
                    )}
                    {copiedUrl ? '已复制' : '复制链接'}
                  </Button>
                </div>
              )}
            </form>
          )}

          {/* 进行中的邀请列表 */}
          <div className='space-y-3 rounded-lg border border-border bg-card p-5'>
            <div className='flex items-center justify-between'>
              <h3 className='text-sm font-semibold text-foreground'>
                有效邀请记录（{pendingInvites.length}）
              </h3>
            </div>
            {pendingInvites.length === 0 ? (
              <p className='py-6 text-center text-xs text-muted-foreground'>
                当前没有待接受的邀请记录
              </p>
            ) : (
              <ul className='divide-y divide-border'>
                {pendingInvites.map((inv) => (
                  <li
                    key={inv.id}
                    className='flex flex-wrap items-center justify-between gap-3 py-3 text-sm'
                  >
                    <div className='min-w-0'>
                      <div className='font-medium text-foreground'>
                        {inv.kind === 'link'
                          ? '公开邀请链接'
                          : inv.email || '定向邀请'}
                      </div>
                      <div className='mt-0.5 text-xs text-muted-foreground'>
                        角色：{inv.role === 'editor' ? '编修' : '族员'}
                      </div>
                    </div>
                    {canManageMembers && (
                      <div className='flex items-center gap-2'>
                        {inv.kind === 'targeted' && (
                          <Button
                            type='button'
                            size='sm'
                            variant='outline'
                            disabled={busyInviteId === inv.id}
                            onClick={() => void handleResend(inv.id)}
                            className='h-8 gap-1 text-xs'
                          >
                            <RefreshCw
                              className='h-3.5 w-3.5'
                              aria-hidden='true'
                            />
                            重发
                          </Button>
                        )}
                        <Button
                          type='button'
                          size='sm'
                          variant='ghost'
                          disabled={busyInviteId === inv.id}
                          onClick={() => void handleRevoke(inv.id)}
                          className='h-8 gap-1 text-xs text-destructive hover:text-destructive'
                        >
                          <Trash2 className='h-3.5 w-3.5' aria-hidden='true' />
                          撤销
                        </Button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: 已绑定认领 */}
      {activeTab === 'bindings' && (
        <ProjectClanBindingsSection
          projectId={projectId}
          projectName={projectName}
          canManageMembers={canManageMembers}
        />
      )}
    </div>
  )
}
