import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Save } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuthStore } from '@/features/auth/useAuthStore'
import { updateAccountRequest } from '@/features/dashboard/api'
import PageError from '@/features/dashboard/components/PageError'
import PageSkeleton from '@/features/dashboard/components/PageSkeleton'
import { dashboardKeys, useAccountQuery } from '@/features/dashboard/queries'
import { errorMessage } from '@/lib/api'

/**
 * 个人资料页：账号级数据只来自 useAccountQuery，绝不读取当前组织。
 */
export function AccountProfilePage() {
  const queryClient = useQueryClient()
  const { data: account, isPending, error, refetch } = useAccountQuery()
  const [draftName, setDraftName] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  // 加载态与错误态尽早返回，避免在条件分支之后调用 hook。
  if (isPending) {
    return <PageSkeleton variant='form' />
  }

  if (error) {
    return (
      <PageError
        message={errorMessage(error)}
        onRetry={() => {
          void refetch()
        }}
      />
    )
  }

  const originalName = account?.name ?? ''
  const displayName = draftName ?? originalName
  const isDirty =
    draftName !== null &&
    draftName !== originalName &&
    draftName.trim().length > 0

  const handleSave = async () => {
    if (!isDirty || saving) return

    setSaving(true)
    setSaveError(null)
    try {
      const result = await updateAccountRequest(displayName.trim())
      queryClient.setQueryData(dashboardKeys.account(), result)
      useAuthStore.getState().setUserName(result.name)
      setDraftName(null)
      toast.success('已保存更改')
    } catch (saveFailure) {
      setSaveError(errorMessage(saveFailure))
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className='space-y-4 border-t border-border pt-6'>
      <div className='space-y-1.5'>
        <h2 className='yp-h3 text-foreground'>基本资料</h2>
        <p className='text-[12px] text-muted-foreground'>
          邮箱由管理员统一维护，这里只修改你的显示名。
        </p>
      </div>

      <div className='space-y-1.5'>
        <Label htmlFor='account-email'>邮箱</Label>
        <Input
          id='account-email'
          value={account?.email ?? ''}
          readOnly
          disabled
        />
      </div>

      <div className='space-y-1.5'>
        <Label htmlFor='account-display-name'>显示名</Label>
        <div className='flex gap-2'>
          <Input
            id='account-display-name'
            value={displayName}
            onChange={(event) => setDraftName(event.target.value)}
          />
          <Button
            size='sm'
            onClick={() => {
              void handleSave()
            }}
            disabled={!isDirty || saving}
          >
            <Save aria-hidden='true' className='mr-1.5 size-3.5' />
            {saving ? '保存中…' : '保存'}
          </Button>
        </div>
        {saveError && (
          <p role='alert' className='text-[12px] text-destructive'>
            {saveError}
          </p>
        )}
      </div>
    </section>
  )
}
