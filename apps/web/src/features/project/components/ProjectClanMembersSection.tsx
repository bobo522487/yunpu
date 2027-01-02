import React, { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import {
  CheckCircle2,
  ExternalLink,
  Phone,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { errorMessage } from '../../../lib/api'
import { useLineageStore } from '../../../store/useLineageStore'
import { useAuthStore } from '../../auth/useAuthStore'
import {
  rejectProjectJoinRequest,
  type JoinRequestRecord,
  type MemberRole,
  type ProjectMemberRecord,
} from '../../dashboard/api'
import {
  dashboardKeys,
  useProjectJoinRequestsQuery,
  useProjectMembersQuery,
} from '../../dashboard/queries'
import { AdminBindPersonModal } from '../../person-binding/AdminBindPersonModal'
import {
  useMyPersonBinding,
  usePersonBindingMutations,
  usePersonBindingRequestsQuery,
} from '../../person-binding/useMyPersonBinding'
import { JoinRequestReviewModal } from './JoinRequestReviewModal'

const ROLE_LABELS: Record<MemberRole, string> = {
  owner: '所有者',
  admin: '管理者',
  editor: '编辑者',
  viewer: '查看者',
}

interface ClanSectionProps {
  projectId: string
  projectName: string
  canManageMembers: boolean
}

const REJECT_REASON_PRESETS = [
  '信息不足，请补充父母或配偶姓名',
  '与谱内人物信息不符，请确认后再申请',
  '请先电话或微信联系管理员核实身份',
] as const

function formatCompactTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export const ProjectClanRequestsSection: React.FC<ClanSectionProps> = ({
  projectId,
  projectName,
  canManageMembers,
}) => {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const selectNode = useLineageStore((s) => s.selectNode)
  const selectPerson = useLineageStore((s) => s.selectPerson)
  const myBindingQuery = useMyPersonBinding(projectId)
  const canReviewBindings =
    canManageMembers || Boolean(myBindingQuery.data?.canReviewBindingRequests)

  const joinRequestsQuery = useProjectJoinRequestsQuery(projectId, {
    enabled: canManageMembers,
  })
  const bindingRequestsQuery = usePersonBindingRequestsQuery(projectId, {
    enabled: canReviewBindings,
  })
  const { approveRequestMutation, rejectRequestMutation } =
    usePersonBindingMutations(projectId)
  const [busyRequestId, setBusyRequestId] = useState<string | null>(null)
  const [busyBindingRequestId, setBusyBindingRequestId] = useState<
    string | null
  >(null)
  const [rejectTarget, setRejectTarget] = useState<{
    id: string
    applicantLabel: string
    personName: string
  } | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [reviewState, setReviewState] = useState<{
    mode: 'bind_existing' | 'create_person'
    request: JoinRequestRecord
  } | null>(null)

  const joinRequests = joinRequestsQuery.data?.items ?? []
  const bindingRequests = bindingRequestsQuery.data?.items ?? []
  const totalPendingCount = joinRequests.length + bindingRequests.length

  const invalidateClanQueries = async () => {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: dashboardKeys.projectMembers(projectId),
      }),
      queryClient.invalidateQueries({
        queryKey: dashboardKeys.projectJoinRequests(projectId),
      }),
    ])
  }

  const handleRejectRequest = async (requestId: string) => {
    setBusyRequestId(requestId)
    try {
      await rejectProjectJoinRequest(projectId, requestId)
      toast.success('已拒绝该加入申请')
      await invalidateClanQueries()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusyRequestId(null)
    }
  }

  const handleApproveBindingRequest = async (requestId: string) => {
    setBusyBindingRequestId(requestId)
    try {
      await approveRequestMutation.mutateAsync(requestId)
      toast.success('已通过')
      await invalidateClanQueries()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusyBindingRequestId(null)
    }
  }

  const handleConfirmRejectBindingRequest = async () => {
    if (!rejectTarget) return
    setBusyBindingRequestId(rejectTarget.id)
    try {
      await rejectRequestMutation.mutateAsync({
        requestId: rejectTarget.id,
        reason: rejectReason.trim() || undefined,
      })
      toast.success('已拒绝该绑定申请')
      setRejectTarget(null)
      setRejectReason('')
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusyBindingRequestId(null)
    }
  }

  const handleLocatePersonInLineage = (lineageId: string, personId: string) => {
    selectNode(projectId, lineageId)
    selectPerson(projectId, lineageId, personId)
    void navigate({
      to: '/projects/$projectId/lineage',
      params: { projectId },
    })
  }

  return (
    <section className='space-y-4'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <p className='text-sm text-muted-foreground'>
          审批通过邀请链接提交的「{projectName}」族人加入申请。
        </p>
        {canReviewBindings && totalPendingCount > 0 && (
          <span className='inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-700 tabular-nums dark:text-amber-400'>
            <span className='h-1.5 w-1.5 rounded-full bg-amber-500' />
            待审批 {totalPendingCount}
          </span>
        )}
      </div>

      {canReviewBindings && bindingRequests.length > 0 && (
        <div className='space-y-2'>
          <div className='text-xs font-medium text-foreground'>
            {canManageMembers
              ? `绑定申请（${bindingRequests.length}）`
              : `直系近亲委托绑定申请（${bindingRequests.length}）`}
          </div>
          <div className='divide-y divide-border rounded-lg border border-border bg-card'>
            {bindingRequests.map((req) => {
              const applicantLabel =
                req.userName || req.userPhone || req.userEmail
              const accountContact = req.userPhone || req.userEmail
              const anchors = [
                req.fatherName ? `父：${req.fatherName}` : null,
                req.motherName ? `母：${req.motherName}` : null,
                req.spouseNames && req.spouseNames.length > 0
                  ? `配偶：${req.spouseNames.join('、')}`
                  : null,
              ].filter(Boolean)
              const createdLabel = formatCompactTime(req.createdAt)

              return (
                <div
                  key={req.id}
                  data-testid={`binding-request-row-${req.id}`}
                  className='flex flex-wrap items-start justify-between gap-3 px-4 py-3.5 text-xs'
                >
                  <div className='min-w-0 flex-1 space-y-1.5'>
                    <div className='flex flex-wrap items-center gap-1.5'>
                      <span className='text-sm font-medium text-foreground'>
                        {applicantLabel}
                      </span>
                      <span className='text-muted-foreground'>→</span>
                      <button
                        type='button'
                        onClick={() =>
                          handleLocatePersonInLineage(
                            req.lineageId,
                            req.personId
                          )
                        }
                        className='inline-flex cursor-pointer items-center gap-1 font-medium text-primary hover:underline'
                        title='在世系图中定位查看此人'
                      >
                        <span>{req.personName}</span>
                        <ExternalLink className='h-3 w-3' aria-hidden='true' />
                      </button>
                      {req.lineageName && (
                        <span className='rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground'>
                          {req.lineageName}
                        </span>
                      )}
                      {req.generation != null && (
                        <span className='rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground tabular-nums'>
                          {req.generation}世
                        </span>
                      )}
                      {req.generationWord && (
                        <span className='text-muted-foreground'>
                          {req.generationWord}字辈
                        </span>
                      )}
                      {req.birthYear && (
                        <span className='text-muted-foreground'>
                          {req.birthYear}年生
                        </span>
                      )}
                      {req.phoneMatched && (
                        <span
                          data-testid={`binding-request-phone-matched-${req.id}`}
                          className='inline-flex items-center gap-1 rounded bg-emerald-600/15 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400'
                        >
                          <CheckCircle2
                            className='h-3 w-3'
                            aria-hidden='true'
                          />
                          手机号与谱内一致
                        </span>
                      )}
                    </div>

                    {(anchors.length > 0 || req.personPhone) && (
                      <div className='flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11.5px] text-muted-foreground'>
                        {anchors.length > 0 && (
                          <span>谱内亲属：{anchors.join(' · ')}</span>
                        )}
                        {req.personPhone && (
                          <span className='tabular-nums'>
                            谱内手机：{req.personPhone}
                          </span>
                        )}
                      </div>
                    )}

                    <div className='flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11.5px] text-muted-foreground'>
                      {accountContact && <span>账号：{accountContact}</span>}
                      {req.contactPhone &&
                        req.contactPhone !== accountContact && (
                          <span className='inline-flex items-center gap-1 text-foreground tabular-nums'>
                            <Phone
                              className='h-3 w-3 text-muted-foreground'
                              aria-hidden='true'
                            />
                            联系手机：{req.contactPhone}
                          </span>
                        )}
                      {createdLabel && <span>申请于 {createdLabel}</span>}
                    </div>

                    {req.verificationNote && (
                      <div
                        data-testid={`binding-request-note-${req.id}`}
                        className='rounded-md border-l-2 border-primary/40 bg-muted/40 px-2.5 py-1.5 text-xs text-foreground'
                      >
                        <span className='text-muted-foreground'>
                          核验说明：
                        </span>
                        {req.verificationNote}
                      </div>
                    )}
                  </div>

                  <div className='flex shrink-0 items-center gap-2'>
                    <Button
                      type='button'
                      size='sm'
                      variant='outline'
                      disabled={busyBindingRequestId === req.id}
                      onClick={() => {
                        setRejectTarget({
                          id: req.id,
                          applicantLabel,
                          personName: req.personName,
                        })
                        setRejectReason('')
                      }}
                    >
                      拒绝
                    </Button>
                    <Button
                      type='button'
                      size='sm'
                      disabled={busyBindingRequestId === req.id}
                      onClick={() => void handleApproveBindingRequest(req.id)}
                    >
                      通过
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      <Dialog
        open={Boolean(rejectTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setRejectTarget(null)
            setRejectReason('')
          }
        }}
      >
        <DialogContent className='sm:max-w-[420px]'>
          <DialogHeader>
            <DialogTitle className='text-base'>拒绝绑定申请</DialogTitle>
            <DialogDescription className='text-xs'>
              {rejectTarget
                ? `将拒绝「${rejectTarget.applicantLabel}」绑定「${rejectTarget.personName}」的申请，选填原因后会提示申请人补充信息。`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <div className='space-y-3'>
            <div className='flex flex-wrap gap-1.5'>
              {REJECT_REASON_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type='button'
                  onClick={() => setRejectReason(preset)}
                  className='cursor-pointer rounded-full border border-border bg-muted/40 px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground'
                >
                  {preset}
                </button>
              ))}
            </div>
            <Textarea
              rows={3}
              maxLength={200}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder='选填拒绝原因，例如：请补充父母姓名或联系管理员核实'
              className='text-xs'
            />
          </div>
          <DialogFooter className='gap-2 sm:gap-2'>
            <Button
              type='button'
              variant='outline'
              size='sm'
              onClick={() => {
                setRejectTarget(null)
                setRejectReason('')
              }}
            >
              取消
            </Button>
            <Button
              type='button'
              size='sm'
              variant='destructive'
              disabled={busyBindingRequestId !== null}
              onClick={() => void handleConfirmRejectBindingRequest()}
            >
              确认拒绝
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {!canManageMembers ? (
        canReviewBindings ? (
          bindingRequests.length === 0 ? (
            <div className='border-y border-border py-10 text-center text-xs text-muted-foreground'>
              暂无待审批的直系近亲绑定申请
            </div>
          ) : null
        ) : (
          <p className='border-l-2 border-border pl-3 text-xs text-muted-foreground'>
            仅所有者与管理者可审批。
          </p>
        )
      ) : joinRequestsQuery.isPending ? (
        <div className='border-y border-border py-10 text-center text-xs text-muted-foreground'>
          正在加载族人申请...
        </div>
      ) : joinRequests.length === 0 ? (
        bindingRequests.length === 0 ? (
          <div className='border-y border-border py-10 text-center text-xs text-muted-foreground'>
            暂无待审批申请
          </div>
        ) : null
      ) : (
        <div className='divide-y divide-border border-y border-border'>
          {joinRequests.map((req) => {
            const p = req.applicantProfile
            const sexLabel =
              p?.sex === 'male'
                ? '男性'
                : p?.sex === 'female'
                  ? '女性'
                  : p?.sex === 'unknown'
                    ? '未知'
                    : null
            return (
              <div
                key={req.id}
                className='flex flex-wrap items-start justify-between gap-3 py-3.5 text-xs'
              >
                <div className='min-w-0 flex-1 space-y-1'>
                  <div className='flex flex-wrap items-center gap-2'>
                    <span className='text-sm font-medium text-foreground'>
                      {p?.displayName ||
                        req.userName ||
                        req.userPhone ||
                        req.userEmail}
                    </span>
                    {sexLabel && (
                      <span className='text-muted-foreground'>
                        ({sexLabel})
                      </span>
                    )}
                    {p?.generationWord && (
                      <span className='rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground'>
                        {p.generationWord}字辈
                      </span>
                    )}
                    <span className='text-muted-foreground'>
                      申请 {ROLE_LABELS[req.role]}
                    </span>
                    {req.inviter && (
                      <span className='rounded bg-primary/10 px-1.5 py-0.5 text-[11px] text-primary'>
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
                  <div className='flex flex-wrap gap-x-3 gap-y-0.5 text-muted-foreground'>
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
                    <p className='line-clamp-2 text-muted-foreground'>
                      {p?.biography || req.note}
                    </p>
                  )}
                </div>
                <div className='flex flex-wrap items-center gap-1.5'>
                  <Button
                    type='button'
                    size='sm'
                    variant='ghost'
                    disabled={busyRequestId === req.id}
                    onClick={() => void handleRejectRequest(req.id)}
                  >
                    <X className='mr-1 h-3.5 w-3.5' />
                    拒绝
                  </Button>
                  <Button
                    type='button'
                    size='sm'
                    variant='outline'
                    disabled={busyRequestId === req.id}
                    onClick={() =>
                      setReviewState({ mode: 'create_person', request: req })
                    }
                  >
                    <UserPlus className='mr-1 h-3.5 w-3.5' />
                    新建族人
                  </Button>
                  <Button
                    type='button'
                    size='sm'
                    disabled={busyRequestId === req.id}
                    onClick={() =>
                      setReviewState({ mode: 'bind_existing', request: req })
                    }
                  >
                    <UserCheck className='mr-1 h-3.5 w-3.5' />
                    绑定已有族人
                  </Button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <JoinRequestReviewModal
        open={Boolean(reviewState)}
        mode={reviewState?.mode ?? 'bind_existing'}
        projectId={projectId}
        request={reviewState?.request ?? null}
        onOpenChange={(open) => {
          if (!open) setReviewState(null)
        }}
        onCompleted={() => {
          void invalidateClanQueries()
        }}
      />
    </section>
  )
}

export const ProjectClanBindingsSection: React.FC<ClanSectionProps> = ({
  projectId,
  projectName,
  canManageMembers,
}) => {
  const queryClient = useQueryClient()
  const currentUser = useAuthStore((s) => s.user)
  const membersQuery = useProjectMembersQuery(projectId)
  const [bindTarget, setBindTarget] = useState<ProjectMemberRecord | null>(null)

  const members = membersQuery.data?.items ?? []
  const boundCount = members.filter((m) => Boolean(m.boundPerson)).length

  return (
    <section className='space-y-4'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <p className='text-sm text-muted-foreground'>
          维护「{projectName}」成员账号与世系人物的一对一绑定关系。
        </p>
        {members.length > 0 && (
          <span className='text-xs text-muted-foreground tabular-nums'>
            已绑定 {boundCount} / 共 {members.length} 人
          </span>
        )}
      </div>

      <div className='divide-y divide-border border-y border-border'>
        {membersQuery.isPending ? (
          <div className='py-10 text-center text-xs text-muted-foreground'>
            正在加载族人列表...
          </div>
        ) : members.length === 0 ? (
          <div className='py-10 text-center text-xs text-muted-foreground'>
            暂无族人记录
          </div>
        ) : (
          members.map((member) => {
            const isSelf = currentUser?.id === member.userId
            const displayName = member.name || '未命名用户'
            const initial = displayName.trim().slice(0, 1).toUpperCase()
            const contact = member.phoneNumber || member.email || '微信账号'

            return (
              <div
                key={member.userId}
                className='flex flex-wrap items-center justify-between gap-3 py-3.5 sm:flex-nowrap'
              >
                <div className='flex min-w-0 items-center gap-3'>
                  <div className='flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-foreground/80'>
                    {initial}
                  </div>
                  <div className='min-w-0'>
                    <div className='flex items-center gap-1.5'>
                      <span className='truncate text-sm font-medium text-foreground'>
                        {displayName}
                      </span>
                      {isSelf && (
                        <span className='rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground'>
                          我
                        </span>
                      )}
                      <span className='text-[11px] text-muted-foreground'>
                        · {ROLE_LABELS[member.role]}
                      </span>
                    </div>
                    <div className='truncate text-xs text-muted-foreground'>
                      {contact}
                    </div>
                  </div>
                </div>

                <div className='flex shrink-0 items-center gap-2'>
                  {member.boundPerson ? (
                    canManageMembers ? (
                      <button
                        type='button'
                        onClick={() => setBindTarget(member)}
                        title='点击改绑或解绑世系人物'
                        className='cursor-pointer rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-700 transition-colors hover:bg-emerald-500/20 dark:text-emerald-400'
                      >
                        {member.boundPerson.lineageName
                          ? `${member.boundPerson.lineageName} · `
                          : ''}
                        {member.boundPerson.displayName}
                      </button>
                    ) : (
                      <span className='rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-400'>
                        {member.boundPerson.lineageName
                          ? `${member.boundPerson.lineageName} · `
                          : ''}
                        {member.boundPerson.displayName}
                      </span>
                    )
                  ) : canManageMembers ? (
                    <button
                      type='button'
                      onClick={() => setBindTarget(member)}
                      className='cursor-pointer text-xs text-muted-foreground underline-offset-2 transition-colors hover:text-primary hover:underline'
                    >
                      绑定人物
                    </button>
                  ) : (
                    <span className='text-xs text-muted-foreground/60'>
                      未绑定
                    </span>
                  )}
                </div>
              </div>
            )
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
                    m.userId !== bindTarget?.userId && m.boundPerson?.personId
                )
                .map((m) => m.boundPerson!.personId)
            )
          }
          onClose={() => setBindTarget(null)}
          onChanged={() => {
            toast.success('已更新族人的世系人物绑定')
            void queryClient.invalidateQueries({
              queryKey: dashboardKeys.projectMembers(projectId),
            })
          }}
        />
      )}
    </section>
  )
}
