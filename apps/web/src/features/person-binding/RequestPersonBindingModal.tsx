import React, { useEffect, useState } from 'react'
import type { MyRejectedPersonBindingRequest } from '@yunpu/shared'
import {
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
  Smartphone,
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
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { errorMessage } from '../../lib/api'
import { useAuthStore } from '../auth/useAuthStore'
import { usePersonBindingMutations } from './useMyPersonBinding'

export interface RequestPersonBindingTarget {
  id: string
  name: string
  lineageName?: string | null
  birthYear?: number | null
}

interface RequestPersonBindingModalProps {
  projectId: string
  target: RequestPersonBindingTarget | null
  lastRejectedRequest?: MyRejectedPersonBindingRequest | null
  onClose: () => void
}

const PHONE_LIKE_REGEX = /^(?:\+?86|0086)?1[3-9]\d{9}$/

/**
 * 成员「申请绑定为我」核验弹窗（ADR-0244）：
 * - 极简两项：联系手机（账号已绑手机自动预填）+ 身份核验说明（必填）；
 * - 若账号无已验证手机，支持通过「手机号自助核验」触发 L2 短信验证码秒过；
 * - 若账号已有已验证手机且命中谱内预留，提交时由后端 L1 自动直通生效；
 * - 否则作为 L3 人工申请提交至管理员或直系委托近亲审批。
 */
export const RequestPersonBindingModal: React.FC<
  RequestPersonBindingModalProps
> = ({ projectId, target, lastRejectedRequest, onClose }) => {
  const authUser = useAuthStore((s) => s.user)
  const accountPhone = authUser?.phoneNumber?.trim() ?? ''
  const { requestBindMutation, sendBindSmsMutation, confirmBindSmsMutation } =
    usePersonBindingMutations(projectId)

  const [contactPhone, setContactPhone] = useState(accountPhone)
  const [verificationNote, setVerificationNote] = useState('')
  const [smsSent, setSmsSent] = useState(false)
  const [smsCode, setSmsCode] = useState('')
  const [smsMessage, setSmsMessage] = useState<string | null>(null)
  const [smsDevCode, setSmsDevCode] = useState<string | null>(null)
  const [smsCooldown, setSmsCooldown] = useState(0)

  useEffect(() => {
    if (smsCooldown <= 0) return
    const timer = window.setTimeout(() => setSmsCooldown((c) => c - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [smsCooldown])

  if (!target) return null

  const cleanedPhone = contactPhone.replace(/[\s\-().]/g, '')
  const isPhoneValid = PHONE_LIKE_REGEX.test(cleanedPhone)
  const showRejectedBanner =
    lastRejectedRequest && lastRejectedRequest.personId === target.id
  const busy =
    requestBindMutation.isPending ||
    sendBindSmsMutation.isPending ||
    confirmBindSmsMutation.isPending

  const handleSendSms = async () => {
    if (!isPhoneValid || busy || smsCooldown > 0) return
    setSmsMessage(null)
    setSmsDevCode(null)
    try {
      const res = await sendBindSmsMutation.mutateAsync({
        personId: target.id,
        phone: cleanedPhone,
      })
      setSmsMessage(res.message)
      if (res.matched) {
        setSmsSent(true)
        setSmsCooldown(res.resendAfterSeconds ?? 60)
        setSmsDevCode(res.devCode ?? null)
        toast.success('验证码已发送，验证后将直接完成绑定')
      } else {
        setSmsSent(false)
      }
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  const handleConfirmSms = async () => {
    if (!smsSent || smsCode.trim().length !== 6 || busy) return
    try {
      await confirmBindSmsMutation.mutateAsync({
        personId: target.id,
        phone: cleanedPhone,
        code: smsCode.trim(),
      })
      toast.success(`已验证通过并绑定为「${target.name}」`)
      onClose()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  const handleSubmitManual = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    if (!cleanedPhone) {
      toast.error('请填写联系手机，便于管理员核实身份')
      return
    }
    if (!isPhoneValid) {
      toast.error('请输入有效的 11 位手机号')
      return
    }
    if (!verificationNote.trim()) {
      toast.error('请填写身份核验说明（如父/母姓名、配偶姓名或所属房支）')
      return
    }

    try {
      const res = await requestBindMutation.mutateAsync({
        personId: target.id,
        contactPhone: cleanedPhone,
        verificationNote: verificationNote.trim(),
      })
      if (res.autoApproved) {
        toast.success(`手机号与谱内预留一致，已自动绑定为「${target.name}」`)
      } else {
        toast.success('已提交绑定申请，请等待管理员或直系近亲审批')
      }
      onClose()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  return (
    <Dialog open={Boolean(target)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className='sm:max-w-[460px]'>
        <DialogHeader>
          <DialogTitle className='flex items-center gap-2 text-base'>
            <ShieldCheck className='h-4 w-4 text-primary' aria-hidden='true' />
            申请绑定为「{target.name}」
          </DialogTitle>
          <DialogDescription className='text-xs'>
            {[
              target.lineageName,
              target.birthYear ? `${target.birthYear}年生` : null,
            ]
              .filter(Boolean)
              .join(' · ') ||
              '填写简短核验信息，便于族谱管理员或直系近亲快速确认身份。'}
          </DialogDescription>
        </DialogHeader>

        {showRejectedBanner && (
          <div
            data-testid='binding-last-rejected-banner'
            className='flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300'
          >
            <AlertCircle
              className='mt-0.5 h-3.5 w-3.5 shrink-0'
              aria-hidden='true'
            />
            <div className='space-y-0.5'>
              <div className='font-medium'>上次绑定申请未通过</div>
              <div>
                {lastRejectedRequest.rejectionReason ||
                  '请补充更清晰的亲属关系或联系手机后重新提交'}
              </div>
            </div>
          </div>
        )}

        <form
          onSubmit={(e) => void handleSubmitManual(e)}
          className='space-y-4'
        >
          <div className='space-y-1.5'>
            <label
              htmlFor='bind-req-phone'
              className='flex items-center justify-between text-xs font-medium text-foreground'
            >
              <span>
                联系手机 <span className='text-destructive'>*</span>
              </span>
              {accountPhone && (
                <span className='text-[11px] font-normal text-emerald-700 dark:text-emerald-400'>
                  已预填账号手机，命中谱内预留将自动秒过
                </span>
              )}
            </label>
            <div className='flex items-center gap-2'>
              <Input
                id='bind-req-phone'
                data-testid='bind-request-phone-input'
                type='tel'
                inputMode='numeric'
                value={contactPhone}
                onChange={(e) => {
                  setContactPhone(e.target.value)
                  setSmsSent(false)
                  setSmsMessage(null)
                }}
                placeholder='请输入 11 位手机号'
                disabled={busy}
                className='h-9 text-sm'
              />
              {!accountPhone && (
                <Button
                  type='button'
                  size='sm'
                  variant='outline'
                  data-testid='bind-request-sms-send-btn'
                  disabled={!isPhoneValid || busy || smsCooldown > 0}
                  onClick={() => void handleSendSms()}
                  className='h-9 shrink-0 gap-1.5 text-xs'
                >
                  <Smartphone className='h-3.5 w-3.5' aria-hidden='true' />
                  {smsCooldown > 0 ? `${smsCooldown}s 后重试` : '短信秒过'}
                </Button>
              )}
            </div>
            {smsMessage && (
              <p
                data-testid='bind-request-sms-message'
                className={
                  smsSent
                    ? 'flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400'
                    : 'text-[11px] text-muted-foreground'
                }
              >
                {smsSent && <CheckCircle2 className='h-3 w-3 shrink-0' />}
                <span>
                  {smsMessage}
                  {smsDevCode ? `（开发验证码：${smsDevCode}）` : ''}
                </span>
              </p>
            )}
          </div>

          {smsSent && (
            <div className='space-y-2 rounded-md border border-emerald-500/30 bg-emerald-500/5 p-3'>
              <label
                htmlFor='bind-req-sms-code'
                className='block text-xs font-medium text-foreground'
              >
                输入 6 位短信验证码，立即自动完成绑定
              </label>
              <div className='flex items-center gap-2'>
                <Input
                  id='bind-req-sms-code'
                  data-testid='bind-request-sms-code-input'
                  type='text'
                  inputMode='numeric'
                  maxLength={6}
                  value={smsCode}
                  onChange={(e) =>
                    setSmsCode(e.target.value.replace(/\D/g, ''))
                  }
                  placeholder='6 位数字验证码'
                  disabled={busy}
                  className='h-9 text-sm tracking-widest tabular-nums'
                />
                <Button
                  type='button'
                  size='sm'
                  data-testid='bind-request-sms-confirm-btn'
                  disabled={smsCode.trim().length !== 6 || busy}
                  onClick={() => void handleConfirmSms()}
                  className='h-9 shrink-0'
                >
                  验证并绑定
                </Button>
              </div>
            </div>
          )}

          <div className='space-y-1.5'>
            <label
              htmlFor='bind-req-note'
              className='block text-xs font-medium text-foreground'
            >
              身份核验说明 <span className='text-destructive'>*</span>
            </label>
            <Textarea
              id='bind-req-note'
              data-testid='bind-request-note-input'
              rows={3}
              maxLength={500}
              value={verificationNote}
              onChange={(e) => setVerificationNote(e.target.value)}
              placeholder='请填写您的父/母姓名、配偶姓名或所属房支，便于管理员核实（例如：父陈某某、配偶陈波，桐梓毛台房）'
              disabled={busy}
              className='text-xs leading-relaxed'
            />
          </div>

          <DialogFooter className='gap-2 sm:gap-2'>
            <Button
              type='button'
              variant='outline'
              size='sm'
              onClick={onClose}
              disabled={busy}
            >
              取消
            </Button>
            <Button
              type='submit'
              size='sm'
              data-testid='bind-request-submit-btn'
              disabled={busy}
            >
              {requestBindMutation.isPending ? '提交中…' : '提交绑定申请'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
