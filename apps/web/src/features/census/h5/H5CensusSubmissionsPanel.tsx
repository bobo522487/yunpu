import React from 'react';
import { Edit3, RotateCcw, ShieldCheck, Smartphone } from 'lucide-react';
import type { MpCensusMySubmissionDto } from '@yunpu/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SUBMISSION_STATUS_META } from './h5CensusForm';

const STATUS_BADGE_STYLES: Record<'amber' | 'emerald' | 'rose' | 'slate', string> = {
  amber: 'bg-amber-100 text-amber-900 border-amber-200',
  emerald: 'bg-emerald-100 text-emerald-900 border-emerald-200',
  rose: 'bg-rose-100 text-rose-900 border-rose-200',
  slate: 'bg-slate-100 text-slate-700 border-slate-200',
};

interface H5CensusSubmissionsPanelProps {
  submissions: MpCensusMySubmissionDto[];
  loading: boolean;
  showRecover: boolean;
  recoverPhone: string;
  recoverCode: string;
  sendingSms: boolean;
  smsCooldown: number;
  verifyingRecover: boolean;
  onToggleRecover: () => void;
  onRecoverPhoneChange: (value: string) => void;
  onRecoverCodeChange: (value: string) => void;
  onSendRecoverSms: () => void;
  onVerifyRecover: (e: React.FormEvent) => void;
  onStartEdit: (sub: MpCensusMySubmissionDto) => void;
  onWithdraw: (submissionId: string) => void;
}

export const H5CensusSubmissionsPanel: React.FC<H5CensusSubmissionsPanelProps> = ({
  submissions,
  loading,
  showRecover,
  recoverPhone,
  recoverCode,
  sendingSms,
  smsCooldown,
  verifyingRecover,
  onToggleRecover,
  onRecoverPhoneChange,
  onRecoverCodeChange,
  onSendRecoverSms,
  onVerifyRecover,
  onStartEdit,
  onWithdraw,
}) => (
  <section className='space-y-3'>
    {/* 跨设备手机号短信找回入口 */}
    <div className='rounded-2xl border border-[#8b5e3c]/15 bg-white p-4 shadow-xs space-y-3'>
      <div className='flex items-center justify-between gap-2'>
        <div className='flex items-center gap-2 text-xs text-[#6b4e3d]'>
          <Smartphone className='h-4 w-4 text-[#7c3f1c]' />
          <span>换手机或清缓存看不到记录？可用预留手机号找回</span>
        </div>
        <Button
          type='button'
          size='sm'
          variant='outline'
          className='h-8 shrink-0 border-[#8b5e3c]/25 text-xs'
          onClick={onToggleRecover}
        >
          {showRecover ? '收起' : '短信找回'}
        </Button>
      </div>

      {showRecover && (
        <form
          onSubmit={onVerifyRecover}
          className='space-y-2.5 border-t border-[#8b5e3c]/10 pt-3'
        >
          <div className='flex gap-2'>
            <Input
              type='tel'
              maxLength={11}
              value={recoverPhone}
              onChange={(e) => onRecoverPhoneChange(e.target.value)}
              placeholder='填报时预留的 11 位手机号'
              className='h-10 bg-[#fcfaf7]'
            />
            <Button
              type='button'
              variant='outline'
              disabled={sendingSms || smsCooldown > 0}
              onClick={onSendRecoverSms}
              className='h-10 shrink-0 border-[#8b5e3c]/25 text-xs'
            >
              {smsCooldown > 0 ? `${smsCooldown}s` : '获取验证码'}
            </Button>
          </div>
          <div className='flex gap-2'>
            <Input
              type='text'
              inputMode='numeric'
              maxLength={6}
              value={recoverCode}
              onChange={(e) => onRecoverCodeChange(e.target.value)}
              placeholder='6 位短信验证码'
              className='h-10 bg-[#fcfaf7]'
            />
            <Button
              type='submit'
              disabled={verifyingRecover}
              className='h-10 shrink-0 bg-[#7c3f1c] text-xs text-[#faf6ee] hover:bg-[#663315]'
            >
              {verifyingRecover ? '核验中...' : '确认找回'}
            </Button>
          </div>
        </form>
      )}
    </div>

    {loading ? (
      <div className='rounded-2xl border border-[#8b5e3c]/15 bg-white p-8 text-center text-sm text-[#7c6652]'>
        正在加载我的申报记录...
      </div>
    ) : submissions.length === 0 ? (
      <div className='rounded-2xl border border-[#8b5e3c]/15 bg-white p-8 text-center text-sm text-[#7c6652] space-y-2'>
        <p>当前设备暂无采丁申报记录</p>
        <p className='text-xs'>
          点击上方「填报信息」即可登记，或使用「短信找回」同步其他手机提交的记录。
        </p>
      </div>
    ) : (
      submissions.map((sub) => {
        const meta = SUBMISSION_STATUS_META[sub.status];
        return (
          <div
            key={sub.id}
            className='rounded-2xl border border-[#8b5e3c]/15 bg-white p-4 shadow-xs space-y-2.5'
          >
            <div className='flex items-start justify-between gap-2'>
              <div>
                <div className='text-base font-semibold text-[#2b2118]'>
                  {sub.household.mainPerson.displayName}
                  <span className='ml-1.5 text-xs font-normal text-[#7c6652]'>
                    等 {sub.memberCount} 人
                  </span>
                </div>
                <div className='text-xs text-[#7c6652]'>
                  {sub.familyName} · {sub.lineageName}
                </div>
              </div>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE_STYLES[meta.tone]}`}
              >
                {meta.label}
              </span>
            </div>

            {sub.status === 'rejected' && sub.rejectReason && (
              <div className='rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-800'>
                驳回说明：{sub.rejectReason}
              </div>
            )}

            {sub.status === 'approved' && (
              <div className='flex items-center gap-1.5 text-xs text-emerald-700'>
                <ShieldCheck className='h-3.5 w-3.5' />
                已由家族编委审核入谱并锁定
              </div>
            )}

            <div className='flex items-center justify-between pt-1 text-xs text-[#8c7865]'>
              <span>提交于 {sub.createdAt.slice(0, 10)}</span>
              <div className='flex items-center gap-2'>
                {sub.canEdit && (
                  <Button
                    type='button'
                    size='sm'
                    variant='outline'
                    className='h-8 border-[#8b5e3c]/25 text-xs'
                    onClick={() => onStartEdit(sub)}
                  >
                    <Edit3 className='mr-1 h-3.5 w-3.5' />
                    {sub.status === 'rejected' ? '修改重提' : '修改'}
                  </Button>
                )}
                {sub.canWithdraw && (
                  <Button
                    type='button'
                    size='sm'
                    variant='ghost'
                    className='h-8 text-xs text-rose-700 hover:bg-rose-50'
                    onClick={() => onWithdraw(sub.id)}
                  >
                    <RotateCcw className='mr-1 h-3.5 w-3.5' />
                    撤回
                  </Button>
                )}
              </div>
            </div>
          </div>
        );
      })
    )}
  </section>
);
