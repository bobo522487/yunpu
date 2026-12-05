import { useEffect, useState } from 'react'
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
import { Label } from '@/components/ui/label'
import { usePersonBindingMutations } from './useMyPersonBinding'

export interface BindPersonSmsTarget {
  personId: string
  displayName: string
  /** 若当前账号已验证手机号并精确命中该人物，可直接省略输入明文手机号 */
  usesAccountPhone?: boolean
}

interface BindPersonSmsModalProps {
  projectId: string
  target: BindPersonSmsTarget | null
  accountPhone?: string | null
  onClose: () => void
  onBound?: (personId: string) => void
}

function maskPhone(phone: string): string {
  if (phone.length < 7) return phone
  return `${phone.slice(0, 3)}****${phone.slice(-4)}`
}

export function BindPersonSmsModal({
  projectId,
  target,
  accountPhone,
  onClose,
  onBound,
}: BindPersonSmsModalProps) {
  const [phoneInput, setPhoneInput] = useState('')
  const [code, setCode] = useState('')
  const [cooldown, setCooldown] = useState(0)
  const [devCode, setDevCode] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const { sendSmsMutation, verifySmsMutation } =
    usePersonBindingMutations(projectId)

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = window.setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000)
    return () => window.clearTimeout(timer)
  }, [cooldown])

  const resetAndClose = () => {
    setPhoneInput('')
    setCode('')
    setCooldown(0)
    setDevCode(null)
    setError(null)
    onClose()
  }

  if (!target) return null

  const useImplicitAccountPhone = Boolean(
    target.usesAccountPhone && accountPhone && !phoneInput.trim()
  )

  const handleSendSms = async () => {
    setError(null)
    setDevCode(null)
    const explicitPhone = phoneInput.trim()
    if (!useImplicitAccountPhone && !explicitPhone) {
      setError('请输入谱系中为该人物预留的手机号')
      return
    }
    try {
      const res = await sendSmsMutation.mutateAsync({
        personId: target.personId,
        ...(explicitPhone ? { phone: explicitPhone } : {}),
      })
      setCooldown(res.cooldownSeconds ?? 60)
      if (res.devCode) {
        setDevCode(res.devCode)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '发送验证码失败，请稍后重试')
    }
  }

  const handleVerify = async () => {
    setError(null)
    const trimmedCode = code.trim()
    if (!/^\d{6}$/.test(trimmedCode)) {
      setError('请输入 6 位数字验证码')
      return
    }
    const explicitPhone = phoneInput.trim()
    try {
      await verifySmsMutation.mutateAsync({
        personId: target.personId,
        ...(explicitPhone ? { phone: explicitPhone } : {}),
        code: trimmedCode,
      })
      const boundId = target.personId
      resetAndClose()
      onBound?.(boundId)
    } catch (err) {
      setError(err instanceof Error ? err.message : '验证失败，请核对验证码后重试')
    }
  }

  return (
    <Dialog open={Boolean(target)} onOpenChange={(open) => !open && resetAndClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>验证预留手机号并绑定为「{target.displayName}」</DialogTitle>
          <DialogDescription>
            系统将向谱系中预留的手机号发送 6 位短信验证码，验证通过后即可完成本人绑定（无需管理员审批）。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {useImplicitAccountPhone && accountPhone ? (
            <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-foreground">
              将使用当前账号已验证手机号：
              <span className="ml-1 font-medium">{maskPhone(accountPhone)}</span>
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="bind-person-phone">谱系预留手机号</Label>
              <Input
                id="bind-person-phone"
                type="tel"
                placeholder="请输入 11 位中国大陆手机号"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
              />
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="bind-person-code">短信验证码</Label>
            <div className="flex gap-2">
              <Input
                id="bind-person-code"
                inputMode="numeric"
                maxLength={6}
                placeholder="请输入 6 位验证码"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
              <Button
                type="button"
                variant="outline"
                disabled={cooldown > 0 || sendSmsMutation.isPending}
                onClick={handleSendSms}
                className="shrink-0"
              >
                {sendSmsMutation.isPending
                  ? '发送中...'
                  : cooldown > 0
                    ? `${cooldown}s 后重发`
                    : '获取验证码'}
              </Button>
            </div>
            {devCode ? (
              <p className="text-xs text-muted-foreground">
                开发环境验证码：<span className="font-mono font-medium">{devCode}</span>
              </p>
            ) : null}
          </div>

          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
        </div>

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={resetAndClose}>
            取消
          </Button>
          <Button
            type="button"
            disabled={verifySmsMutation.isPending || code.trim().length !== 6}
            onClick={handleVerify}
          >
            {verifySmsMutation.isPending ? '验证中...' : '确认绑定'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
