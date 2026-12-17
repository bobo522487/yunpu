import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { ProjectMemberRecord } from '@yunpu/shared'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useImeInputProps } from '@/lib/ime'
import { fetchLineagePersonsPage } from '../lineage/api'
import { usePersonBindingMutations } from './useMyPersonBinding'

interface AdminBindPersonModalProps {
  projectId: string
  member: ProjectMemberRecord | null
  boundPersonIdsByOther: ReadonlySet<string>
  onClose: () => void
  onChanged?: () => void
}

const SEARCH_DEBOUNCE_MS = 250
const CANDIDATE_LIMIT = 50

export function AdminBindPersonModal({
  projectId,
  member,
  boundPersonIdsByOther,
  onClose,
  onChanged,
}: AdminBindPersonModalProps) {
  const [search, setSearch] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [error, setError] = useState<string | null>(null)
  const { adminBindMutation, adminUnbindMutation } =
    usePersonBindingMutations(projectId)

  useEffect(() => {
    const trimmed = search.trim()
    const timer = window.setTimeout(() => {
      setDebouncedQuery(trimmed)
    }, SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [search])

  const searchImeProps = useImeInputProps<HTMLInputElement>({
    value: search,
    onChange: (e) => setSearch(e.target.value),
  })

  const personsQuery = useQuery({
    queryKey: ['admin-bind-persons', projectId, debouncedQuery],
    queryFn: () =>
      fetchLineagePersonsPage(projectId, {
        q: debouncedQuery || undefined,
        limit: CANDIDATE_LIMIT,
      }),
    enabled: Boolean(member),
    staleTime: 15_000,
  })

  const candidates = useMemo(() => {
    const persons = personsQuery.data?.persons ?? []
    return persons.filter((p) => {
      if (!p.isLiving || p.mergedIntoId) return false
      if (boundPersonIdsByOther.has(p.id)) return false
      return true
    })
  }, [personsQuery.data?.persons, boundPersonIdsByOther])

  const resetAndClose = () => {
    setSearch('')
    setDebouncedQuery('')
    setError(null)
    onClose()
  }

  if (!member) return null

  const busy = adminBindMutation.isPending || adminUnbindMutation.isPending
  const isSearching =
    personsQuery.isPending || search.trim() !== debouncedQuery

  const handleBind = async (personId: string) => {
    setError(null)
    try {
      await adminBindMutation.mutateAsync({ userId: member.userId, personId })
      resetAndClose()
      onChanged?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : '绑定失败，请稍后重试')
    }
  }

  const handleUnbind = async () => {
    setError(null)
    try {
      await adminUnbindMutation.mutateAsync(member.userId)
      resetAndClose()
      onChanged?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : '解绑失败，请稍后重试')
    }
  }

  return (
    <Dialog
      open={Boolean(member)}
      onOpenChange={(open) => !open && resetAndClose()}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            为「{member.name || '未命名用户'}」绑定谱系人物
          </DialogTitle>
          <DialogDescription>
            仅显示本家族中在世且未被其他成员绑定的谱系人物（严格 1 对 1）。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-1">
          {member.boundPerson ? (
            <div className="flex items-center justify-between rounded-md border border-border bg-muted/40 px-3 py-2 text-xs">
              <span>
                当前已绑定：
                <strong className="ml-1 font-medium text-foreground">
                  {member.boundPerson.displayName}
                </strong>
              </span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={busy}
                className="h-7 px-2 text-xs text-destructive hover:text-destructive"
                onClick={handleUnbind}
              >
                解除绑定
              </Button>
            </div>
          ) : null}

          <Input
            placeholder="输入姓名、字辈或字号搜索全谱在世人物..."
            {...searchImeProps}
          />

          <div className="max-h-60 overflow-y-auto divide-y divide-border rounded-md border border-border">
            {isSearching ? (
              <div className="p-4 text-center text-xs text-muted-foreground">
                正在搜索在世谱系人物...
              </div>
            ) : personsQuery.isError ? (
              <div
                role="alert"
                className="p-4 text-center text-xs text-destructive"
              >
                加载人物列表失败，请稍后重试
              </div>
            ) : candidates.length === 0 ? (
              <div className="p-4 text-center text-xs text-muted-foreground">
                {debouncedQuery
                  ? `未找到匹配「${debouncedQuery}」的可绑定在世人物`
                  : '没有可绑定的在世人物'}
              </div>
            ) : (
              candidates.map((p) => {
                const isCurrent = member.boundPerson?.personId === p.id
                const metaParts: string[] = []
                if (p.generationWord) metaParts.push(`${p.generationWord}字辈`)
                if (p.birthYear) metaParts.push(`生于 ${p.birthYear} 年`)
                return (
                  <div
                    key={p.id}
                    className="flex items-center justify-between px-3 py-2 text-sm hover:bg-muted/30"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-foreground">
                        {p.displayName || '未命名人物'}
                      </div>
                      {metaParts.length > 0 ? (
                        <div className="text-xs text-muted-foreground">
                          {metaParts.join(' · ')}
                        </div>
                      ) : null}
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant={isCurrent ? 'secondary' : 'outline'}
                      disabled={busy || isCurrent}
                      className="h-7 shrink-0 px-2.5 text-xs"
                      onClick={() => void handleBind(p.id)}
                    >
                      {isCurrent ? '已绑定' : '选择'}
                    </Button>
                  </div>
                )
              })
            )}
          </div>

          {!debouncedQuery && personsQuery.data?.nextCursor ? (
            <p className="text-[11px] text-muted-foreground">
              仅展示首批人物，请输入姓名搜索全谱。
            </p>
          ) : null}

          {error ? (
            <p className="text-xs text-destructive" role="alert">
              {error}
            </p>
          ) : null}
        </div>

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={resetAndClose}>
            关闭
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
