import { useEffect, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { AlertTriangle, CheckCircle2, Copy, QrCode, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import type { MpCensusTaskPublicSummary } from '@yunpu/shared'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { apiRequest, errorMessage } from '@/lib/api'

interface CensusMpSearch {
  code?: string
}

export const Route = createFileRoute('/census/mp')({
  validateSearch: (search: Record<string, unknown>): CensusMpSearch => ({
    code: typeof search.code === 'string' ? search.code.trim() : undefined,
  }),
  component: CensusMpLandingPage,
})

const UNAVAILABLE_LABELS: Record<string, string> = {
  paused: '该采丁任务已暂停收集，请联系家族修谱人',
  closed: '该采丁任务已关闭，不再接受新的信息登记',
  expired: '该采丁任务已过截止日期，请联系修谱人延期或获取最新海报',
}

function CensusMpLandingPage() {
  const { code } = Route.useSearch()
  const [loading, setLoading] = useState(Boolean(code))
  const [task, setTask] = useState<MpCensusTaskPublicSummary | null>(null)
  const [error, setError] = useState<string | null>(
    code ? null : '链接缺少采丁任务编号，请重新扫描家族修谱人分享的采丁海报。',
  )

  useEffect(() => {
    if (!code) return
    let cancelled = false
    setLoading(true)
    setError(null)
    void apiRequest<{ task: MpCensusTaskPublicSummary }>('/api/v1/census/mp/inspect', {
      method: 'POST',
      body: { code },
    })
      .then((res) => {
        if (!cancelled) {
          setTask(res.task)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(errorMessage(err) || '采丁任务不存在或已失效')
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [code])

  const handleCopyCode = async () => {
    if (!code) return
    try {
      await navigator.clipboard.writeText(code)
      toast.success('已复制采丁任务编号')
    } catch {
      toast.error('复制失败，请手动长按复制')
    }
  }

  return (
    <div className='flex min-h-screen items-center justify-center bg-[#f8f7f4] px-4 py-10 text-[#2b2118]'>
      <div className='w-full max-w-md space-y-5 rounded-2xl border border-[#9e2a2b]/15 bg-white p-6 shadow-sm'>
        <div className='flex items-center justify-between'>
          <span className='inline-flex items-center gap-1.5 rounded-full bg-[#9e2a2b] px-3 py-1 text-xs font-semibold tracking-wide text-[#faf6ee]'>
            <QrCode className='h-3.5 w-3.5' />
            云谱采丁
          </span>
          {task && (
            <Badge variant={task.accepting ? 'default' : 'secondary'}>
              {task.accepting ? '收集中' : '已停用'}
            </Badge>
          )}
        </div>

        {loading && (
          <div className='py-10 text-center text-sm text-muted-foreground'>
            正在核验采丁任务信息...
          </div>
        )}

        {!loading && error && (
          <Alert variant='destructive'>
            <AlertTriangle className='h-4 w-4' />
            <AlertTitle>无法打开采丁任务</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {!loading && task && (
          <>
            <div className='space-y-1'>
              <h1 className='text-xl font-bold text-[#2b2118]'>
                {task.familyName}
                {task.hallName ? ` · ${task.hallName}` : ''}
              </h1>
              <p className='text-sm text-[#6b4e3d]'>{task.title}</p>
            </div>

            <div className='space-y-1.5 rounded-xl bg-[#faf6ee] p-3.5 text-sm text-[#4a3f35]'>
              <div>归属谱系图：{task.lineageName}</div>
              {task.anchorPersonSummary && (
                <div className='font-medium text-[#9e2a2b]'>
                  支脉锚点：{task.anchorPersonSummary.displayName}
                  {task.anchorPersonSummary.generationWord
                    ? `（${task.anchorPersonSummary.generationWord}字辈）`
                    : ''}
                </div>
              )}
              {task.requiresPasscode && (
                <div className='flex items-center gap-1 text-xs text-[#6b4e3d]'>
                  <ShieldCheck className='h-3.5 w-3.5' />
                  本任务已启用口令保护，填报前需输入修谱人提供的口令
                </div>
              )}
            </div>

            {!task.accepting && (
              <Alert>
                <AlertTriangle className='h-4 w-4' />
                <AlertTitle>当前暂不可填报</AlertTitle>
                <AlertDescription>
                  {UNAVAILABLE_LABELS[task.unavailableReason ?? ''] ??
                    '该采丁任务当前暂不接受新申报。'}
                </AlertDescription>
              </Alert>
            )}

            {task.accepting && (
              <div className='space-y-2 rounded-xl border border-amber-500/30 bg-amber-50/70 p-3.5 text-xs leading-relaxed text-amber-950'>
                <div className='flex items-center gap-1.5 font-semibold'>
                  <CheckCircle2 className='h-4 w-4 text-amber-700' />
                  请使用微信扫描「微信小程序太阳码」进入填报
                </div>
                <p>
                  当前扫描的是普通链接降级二维码。如需直接拉起微信小程序填报，请联系家族修谱人在 PC 端配置微信小程序凭证（体验版设置
                  <code className='mx-1 rounded bg-amber-100 px-1'>
                    WECHAT_MP_ENV_VERSION=trial
                  </code>
                  ）后重新导出采丁海报，或在微信公众平台配置「扫普通链接二维码打开小程序」规则。
                </p>
              </div>
            )}

            <div className='flex items-center justify-between rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs'>
              <span className='text-muted-foreground'>任务编号</span>
              <div className='flex items-center gap-1.5'>
                <code className='font-mono font-semibold text-foreground'>
                  {task.code}
                </code>
                <Button
                  type='button'
                  size='sm'
                  variant='ghost'
                  className='h-6 px-1.5 text-xs'
                  onClick={() => void handleCopyCode()}
                >
                  <Copy className='h-3.5 w-3.5' />
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
