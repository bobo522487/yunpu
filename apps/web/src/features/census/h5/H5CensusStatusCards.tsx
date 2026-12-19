import React from 'react';
import { CheckCircle2, KeyRound } from 'lucide-react';
import type { MpCensusSubmissionReceipt } from '@yunpu/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface H5CensusPasscodeGateProps {
  passcodeInput: string;
  verifying: boolean;
  onPasscodeChange: (value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const H5CensusPasscodeGate: React.FC<H5CensusPasscodeGateProps> = ({
  passcodeInput,
  verifying,
  onPasscodeChange,
  onSubmit,
}) => (
  <form
    onSubmit={onSubmit}
    className='rounded-2xl border border-[#8b5e3c]/15 bg-white p-5 shadow-xs space-y-4'
  >
    <div className='flex items-center gap-2 text-[#7c3f1c]'>
      <KeyRound className='h-5 w-5' />
      <h2 className='text-base font-semibold'>本任务已启用口令保护</h2>
    </div>
    <p className='text-xs text-[#6b4e3d]'>
      请输入家族修谱人提供的填报口令后继续登记。
    </p>
    <Input
      value={passcodeInput}
      onChange={(e) => onPasscodeChange(e.target.value)}
      placeholder='请输入填报口令'
      className='h-11 text-base bg-[#fcfaf7]'
    />
    <Button
      type='submit'
      disabled={verifying}
      className='h-11 w-full rounded-xl bg-[#7c3f1c] text-[#faf6ee] hover:bg-[#663315]'
    >
      {verifying ? '核验中...' : '验证口令并进入填报'}
    </Button>
  </form>
);

interface H5CensusReceiptCardProps {
  receipt: MpCensusSubmissionReceipt;
  onViewSubmissions: () => void;
  onRegisterAnother: () => void;
}

export const H5CensusReceiptCard: React.FC<H5CensusReceiptCardProps> = ({
  receipt,
  onViewSubmissions,
  onRegisterAnother,
}) => (
  <section className='rounded-2xl border border-emerald-200 bg-white p-6 text-center shadow-xs space-y-4'>
    <div className='mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700'>
      <CheckCircle2 className='h-7 w-7' />
    </div>
    <div className='space-y-1'>
      <h2 className='text-lg font-bold text-[#2b2118]'>登记提交成功</h2>
      <p className='text-sm text-[#6b4e3d]'>
        已登记 <strong>{receipt.memberCount}</strong> 位家庭成员，等待家族编委审核入谱。
      </p>
      {receipt.submitterPhoneMasked && (
        <p className='text-xs text-[#7c6652]'>
          已绑定联系手机号 {receipt.submitterPhoneMasked}，换手机也可凭短信找回进度。
        </p>
      )}
    </div>
    <div className='flex flex-col gap-2 pt-2 sm:flex-row'>
      <Button
        type='button'
        variant='outline'
        className='h-11 flex-1 rounded-xl border-[#8b5e3c]/25'
        onClick={onViewSubmissions}
      >
        查看我的申报进度
      </Button>
      <Button
        type='button'
        className='h-11 flex-1 rounded-xl bg-[#7c3f1c] text-[#faf6ee] hover:bg-[#663315]'
        onClick={onRegisterAnother}
      >
        继续登记另一户
      </Button>
    </div>
  </section>
);
