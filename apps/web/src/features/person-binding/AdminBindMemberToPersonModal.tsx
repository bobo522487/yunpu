import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { errorMessage } from '@/lib/api'
import { useProjectMembersQuery } from '../dashboard/queries'
import { usePersonBindingMutations } from './useMyPersonBinding'

interface AdminBindMemberToPersonModalProps {
  open: boolean
  projectId: string
  personId: string
  personName: string
  lineageName?: string | null
  onOpenChange: (open: boolean) => void
  onBound?: () => void
}

/**
 * 管理员在人物详情页快捷将当前在世未绑定人物绑定给任意族人成员（ADR-0104 2026-12-24 修订）。
 */
export function AdminBindMemberToPersonModal({
  open,
  projectId,
  personId,
  personName,
  lineageName,
  onOpenChange,
  onBound,
}: AdminBindMemberToPersonModalProps) {
  const membersQuery = useProjectMembersQuery(projectId, { enabled: open })
  const { adminBindMutation } = usePersonBindingMutations(projectId)
  const [busyUserId, setBusyUserId] = useState<string | null>(null)

  const members = membersQuery.data?.items ?? []

  const handleSelectMember = async (userId: string) => {
    setBusyUserId(userId)
    try {
      await adminBindMutation.mutateAsync({ userId, personId })
      toast.success('已绑定')
      onOpenChange(false)
      onBound?.()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusyUserId(null)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-1.5 text-base">
            <span>绑定成员 · {personName}</span>
            {lineageName && (
              <span className="rounded bg-muted px-1.5 py-0.5 text-xs font-normal text-muted-foreground">
                {lineageName}
              </span>
            )}
          </DialogTitle>
        </DialogHeader>

        <div className="max-h-72 overflow-y-auto divide-y divide-border rounded-md border border-border">
          {membersQuery.isPending ? (
            <div className="p-4 text-center text-xs text-muted-foreground">
              加载中…
            </div>
          ) : members.length === 0 ? (
            <div className="p-4 text-center text-xs text-muted-foreground">
              暂无成员
            </div>
          ) : (
            members.map((m) => {
              const isCurrent = m.boundPerson?.personId === personId
              return (
                <div
                  key={m.userId}
                  className="flex items-center justify-between gap-2 px-3 py-2 text-sm hover:bg-muted/30"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-foreground">
                      {m.name || '未命名用户'}
                    </div>
                    <div className="truncate text-xs text-muted-foreground">
                      {m.boundPerson
                        ? `当前：${m.boundPerson.lineageName ? `${m.boundPerson.lineageName} · ` : ''}${m.boundPerson.displayName}`
                        : m.phoneNumber || m.email || '未绑定'}
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant={isCurrent ? 'secondary' : 'outline'}
                    disabled={Boolean(busyUserId) || isCurrent}
                    className="h-7 shrink-0 px-2.5 text-xs"
                    onClick={() => void handleSelectMember(m.userId)}
                  >
                    {isCurrent ? '已绑定' : '绑定'}
                  </Button>
                </div>
              )
            })
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            onClick={() => onOpenChange(false)}
          >
            关闭
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
