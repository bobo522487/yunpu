import { useState } from 'react'
import { KeyRound } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { changePasswordRequest } from '@/features/dashboard/api'
import { errorMessage } from '@/lib/api'

const MIN_PASSWORD_LENGTH = 8

/**
 * 账号安全页：修改登录密码，失败原因以 role="alert" 就地呈现。
 */
export function AccountSecurityPage() {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const isTooShort =
    newPassword.length > 0 && newPassword.length < MIN_PASSWORD_LENGTH
  const canSubmit =
    !submitting &&
    currentPassword.length > 0 &&
    newPassword.length >= MIN_PASSWORD_LENGTH

  const handleSubmit = async () => {
    if (!canSubmit) return

    setSubmitting(true)
    setFormError(null)
    try {
      await changePasswordRequest(currentPassword, newPassword)
      setCurrentPassword('')
      setNewPassword('')
      toast.success('密码已修改')
    } catch (error) {
      setFormError(errorMessage(error))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className='space-y-4 border-t border-border pt-6'>
      <div className='space-y-1.5'>
        <h2 className='yp-h3 text-foreground'>登录安全</h2>
        <p className='text-[12px] text-muted-foreground'>
          修改密码后，其他设备上的登录态不会立即失效。
        </p>
      </div>

      <div className='space-y-4'>
        <div className='space-y-1.5'>
          <Label htmlFor='account-current-password'>当前密码</Label>
          <Input
            id='account-current-password'
            type='password'
            placeholder='当前密码'
            autoComplete='current-password'
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
          />
        </div>

        <div className='space-y-1.5'>
          <Label htmlFor='account-new-password'>新密码</Label>
          <Input
            id='account-new-password'
            type='password'
            placeholder='新密码（至少 8 个字符）'
            autoComplete='new-password'
            aria-invalid={isTooShort}
            aria-describedby={isTooShort ? 'new-password-error' : undefined}
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
          />
          {isTooShort && (
            <p
              id='new-password-error'
              className='text-[12px] text-destructive'
            >
              新密码至少需要 8 个字符
            </p>
          )}
        </div>
      </div>

      {formError && (
        <p role='alert' className='text-[12px] text-destructive'>
          {formError}
        </p>
      )}

      <Button
        onClick={() => {
          void handleSubmit()
        }}
        disabled={!canSubmit}
      >
        <KeyRound aria-hidden='true' className='mr-1.5 size-3.5' />
        {submitting ? '提交中…' : '修改密码'}
      </Button>
    </section>
  )
}
