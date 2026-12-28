import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ClipboardList,
  Plus,
  UserPlus,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  CN_MOBILE_REGEX,
  type MpCensusMySubmissionDto,
  type MpCensusSubmissionReceipt,
  type MpCensusTaskPublicSummary,
} from '@yunpu/shared';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { errorMessage } from '@/lib/api';
import {
  ANCHOR_RELATION_OPTIONS,
  buildHouseholdPayloadFromDraft,
  createEmptyHouseholdDraft,
  createEmptyMemberDraft,
  submissionToHouseholdDraft,
  type HouseholdDraft,
} from './h5CensusForm';
import { H5CensusMemberCard } from './H5CensusMemberCard';
import {
  H5CensusPasscodeGate,
  H5CensusReceiptCard,
} from './H5CensusStatusCards';
import { H5CensusSubmissionsPanel } from './H5CensusSubmissionsPanel';
import {
  ensureH5CensusToken,
  inspectH5CensusTask,
  listMyH5Submissions,
  sendH5RecoverSmsCode,
  submitH5Household,
  updateMyH5Submission,
  uploadH5CensusAvatar,
  verifyH5RecoverSmsCode,
  withdrawMyH5Submission,
} from './h5Session';

const UNAVAILABLE_LABELS: Record<string, string> = {
  paused: '该采丁任务已暂停收集，请联系家族修谱人',
  closed: '该采丁任务已关闭，不再接受新的信息登记',
  expired: '该采丁任务已过截止日期，请联系修谱人延期或获取最新海报',
};

interface H5CensusPageProps {
  code?: string;
}

export const H5CensusPage: React.FC<H5CensusPageProps> = ({ code }) => {
  const normalizedCode = code?.trim() ?? '';

  const [mpToken, setMpToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(normalizedCode));
  const [task, setTask] = useState<MpCensusTaskPublicSummary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(
    normalizedCode ? null : '链接缺少采丁任务编号，请重新扫描家族修谱人分享的采丁海报。',
  );

  // 口令验证
  const [passcodeInput, setPasscodeInput] = useState('');
  const [verifiedPasscode, setVerifiedPasscode] = useState<string | undefined>(undefined);
  const [verifyingPasscode, setVerifyingPasscode] = useState(false);

  // 页面视图：form | submissions
  const [activeTab, setActiveTab] = useState<'form' | 'submissions'>('form');

  // 表单与编辑态
  const [draft, setDraft] = useState<HouseholdDraft>(() => createEmptyHouseholdDraft());
  const [editingSubmissionId, setEditingSubmissionId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<MpCensusSubmissionReceipt | null>(null);

  // 我的申报
  const [submissions, setSubmissions] = useState<MpCensusMySubmissionDto[]>([]);
  const [loadingSubmissions, setLoadingSubmissions] = useState(false);

  // 跨设备手机号短信找回
  const [showRecover, setShowRecover] = useState(false);
  const [recoverPhone, setRecoverPhone] = useState('');
  const [recoverCode, setRecoverCode] = useState('');
  const [sendingSms, setSendingSms] = useState(false);
  const [smsCooldown, setSmsCooldown] = useState(0);
  const [verifyingRecover, setVerifyingRecover] = useState(false);

  const fetchMySubmissions = useCallback(
    async (token: string) => {
      setLoadingSubmissions(true);
      try {
        const list = await listMyH5Submissions(token, normalizedCode || undefined);
        setSubmissions(list);
      } catch {
        // 忽略首次静默拉取失败，用户可手动刷新或找回
      } finally {
        setLoadingSubmissions(false);
      }
    },
    [normalizedCode],
  );

  useEffect(() => {
    if (!normalizedCode) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    void Promise.all([
      inspectH5CensusTask(normalizedCode),
      ensureH5CensusToken().catch(() => null),
    ])
      .then(([inspectedTask, token]) => {
        if (cancelled) return;
        setTask(inspectedTask);
        if (token) {
          setMpToken(token);
          void fetchMySubmissions(token);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(errorMessage(err) || '采丁任务不存在或已失效');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [normalizedCode, fetchMySubmissions]);

  useEffect(() => {
    if (smsCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setSmsCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [smsCooldown]);

  const handleUploadAvatar = useCallback(
    async (dataUrl: string): Promise<string> => {
      if (!task) {
        throw new Error('采丁任务未就绪，请稍后重试');
      }
      const token = mpToken ?? (await ensureH5CensusToken());
      setMpToken(token);
      const res = await uploadH5CensusAvatar({
        mpToken: token,
        code: task.code,
        passcode: verifiedPasscode,
        dataUrl,
      });
      return res.assetId;
    },
    [mpToken, task, verifiedPasscode],
  );

  const handleVerifyPasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = passcodeInput.trim();
    if (!trimmed) {
      toast.error('请输入填报口令');
      return;
    }
    setVerifyingPasscode(true);
    try {
      const inspected = await inspectH5CensusTask(normalizedCode, trimmed);
      setTask(inspected);
      setVerifiedPasscode(trimmed);
      toast.success('口令核验通过');
    } catch (err) {
      toast.error(errorMessage(err) || '填报口令不正确');
    } finally {
      setVerifyingPasscode(false);
    }
  };

  const handleSubmitHousehold = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!task) return;

    const built = buildHouseholdPayloadFromDraft(draft, {
      collectIdCard: task.fieldConfig.collectIdCard,
    });
    if (!built.ok) {
      toast.error(built.error);
      return;
    }

    setSubmitting(true);
    try {
      const token = mpToken ?? (await ensureH5CensusToken());
      setMpToken(token);

      const saved = editingSubmissionId
        ? await updateMyH5Submission({
            mpToken: token,
            submissionId: editingSubmissionId,
            passcode: verifiedPasscode,
            submitterPhone: built.submitterPhone,
            household: built.household,
          })
        : await submitH5Household({
            mpToken: token,
            code: task.code,
            passcode: verifiedPasscode,
            submitterPhone: built.submitterPhone,
            household: built.household,
          });

      setReceipt(saved);
      setEditingSubmissionId(null);
      setDraft(createEmptyHouseholdDraft());
      toast.success(editingSubmissionId ? '已更新并重新提交审核' : '登记信息已提交，等待编委审核');
      void fetchMySubmissions(token);
    } catch (err) {
      toast.error(errorMessage(err) || '提交失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartEdit = (sub: MpCensusMySubmissionDto) => {
    setDraft(submissionToHouseholdDraft(sub));
    setEditingSubmissionId(sub.id);
    setReceipt(null);
    setActiveTab('form');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleWithdraw = async (submissionId: string) => {
    if (!mpToken) return;
    if (!window.confirm('确定撤回这条待审核申报吗？')) return;
    try {
      await withdrawMyH5Submission(mpToken, submissionId);
      toast.success('已撤回该条申报');
      void fetchMySubmissions(mpToken);
    } catch (err) {
      toast.error(errorMessage(err) || '撤回失败');
    }
  };

  const handleSendRecoverSms = async () => {
    const phone = recoverPhone.trim();
    if (!CN_MOBILE_REGEX.test(phone)) {
      toast.error('请输入有效的 11 位手机号');
      return;
    }
    setSendingSms(true);
    try {
      await sendH5RecoverSmsCode(phone);
      setSmsCooldown(60);
      toast.success('验证码已发送，请注意查收短信');
    } catch (err) {
      toast.error(errorMessage(err) || '发送验证码失败');
    } finally {
      setSendingSms(false);
    }
  };

  const handleVerifyRecover = async (e: React.FormEvent) => {
    e.preventDefault();
    const phone = recoverPhone.trim();
    const sms = recoverCode.trim();
    if (!CN_MOBILE_REGEX.test(phone) || !/^\d{6}$/.test(sms)) {
      toast.error('请输入正确的手机号与 6 位验证码');
      return;
    }
    setVerifyingRecover(true);
    try {
      const recovered = await verifyH5RecoverSmsCode(phone, sms);
      setMpToken(recovered.mpToken);
      setShowRecover(false);
      setRecoverCode('');
      toast.success('已找回您的历史采丁申报记录');
      await fetchMySubmissions(recovered.mpToken);
    } catch (err) {
      toast.error(errorMessage(err) || '验证失败，请核对验证码');
    } finally {
      setVerifyingRecover(false);
    }
  };

  const needsPasscodeGate = Boolean(
    task && task.accepting && task.requiresPasscode && !task.passcodeVerified,
  );

  return (
    <div className='min-h-screen bg-[#f6f1e7] pb-16 text-[#2b2118]'>
      {/* 顶部中式暖棕抬眉 */}
      <header className='bg-[#7c3f1c] px-4 pb-6 pt-5 text-[#faf6ee]'>
        <div className='mx-auto max-w-lg space-y-2'>
          <div className='flex items-center justify-between'>
            <span className='inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium tracking-wide'>
              天天族谱 · 家族采丁登记
            </span>
            {task && (
              <Badge
                variant='outline'
                className='border-white/30 bg-white/10 text-xs text-[#faf6ee]'
              >
                {task.accepting ? '收集中' : '已停用'}
              </Badge>
            )}
          </div>
          {task ? (
            <div className='pt-1'>
              <h1 className='text-xl font-bold tracking-tight'>
                {task.familyName}
                {task.hallName ? ` · ${task.hallName}` : ''}
              </h1>
              <p className='mt-0.5 text-sm text-[#f3e5d0]'>{task.title}</p>
            </div>
          ) : (
            <h1 className='pt-1 text-xl font-bold'>家族宗亲信息采丁</h1>
          )}
        </div>
      </header>

      <main className='mx-auto -mt-3 max-w-lg space-y-4 px-4'>
        {loading && (
          <div className='rounded-2xl border border-[#8b5e3c]/15 bg-white p-8 text-center text-sm text-[#7c6652] shadow-xs'>
            正在加载采丁任务信息...
          </div>
        )}

        {!loading && loadError && (
          <Alert variant='destructive' className='rounded-2xl bg-white'>
            <AlertTriangle className='h-4 w-4' />
            <AlertTitle>无法打开采丁任务</AlertTitle>
            <AlertDescription>{loadError}</AlertDescription>
          </Alert>
        )}

        {!loading && task && (
          <>
            {/* 任务摘要卡 */}
            <section className='rounded-2xl border border-[#8b5e3c]/15 bg-white p-4 text-sm shadow-xs space-y-1.5'>
              <div className='flex items-center justify-between text-xs text-[#6b4e3d]'>
                <span>归属世系图：{task.lineageName}</span>
                <span className='font-mono text-[#8b5e3c]'>#{task.code}</span>
              </div>
              {task.anchorPersonSummary && (
                <div className='rounded-xl bg-[#faf3e6] px-3 py-2 text-xs font-medium text-[#8b3a1a]'>
                  支脉锚点：{task.anchorPersonSummary.displayName}
                  {task.anchorPersonSummary.generationWord
                    ? `（${task.anchorPersonSummary.generationWord}字辈）`
                    : ''}
                  —— 请填写与该长辈/宗亲的亲属关系
                </div>
              )}
              <p className='text-xs text-[#7c6652]'>
                无需注册账号；所填信息仅提交给本族修谱编委审核入谱，敏感信息全程加密保护。
              </p>
            </section>

            {/* 顶部双分段：填报信息 / 我的申报 */}
            <div className='grid grid-cols-2 gap-2 rounded-2xl border border-[#8b5e3c]/15 bg-white p-1.5 shadow-xs'>
              <button
                type='button'
                onClick={() => setActiveTab('form')}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-semibold transition-colors ${
                  activeTab === 'form'
                    ? 'bg-[#7c3f1c] text-[#faf6ee]'
                    : 'text-[#6b4e3d]'
                }`}
              >
                <UserPlus className='h-4 w-4' />
                {editingSubmissionId ? '修改申报' : '填报信息'}
              </button>
              <button
                type='button'
                onClick={() => {
                  setActiveTab('submissions');
                  if (mpToken) void fetchMySubmissions(mpToken);
                }}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-semibold transition-colors ${
                  activeTab === 'submissions'
                    ? 'bg-[#7c3f1c] text-[#faf6ee]'
                    : 'text-[#6b4e3d]'
                }`}
              >
                <ClipboardList className='h-4 w-4' />
                我的申报{submissions.length > 0 ? ` (${submissions.length})` : ''}
              </button>
            </div>

            {activeTab === 'form' && (
              <>
                {!task.accepting ? (
                  <Alert className='rounded-2xl border-amber-300 bg-amber-50'>
                    <AlertTriangle className='h-4 w-4 text-amber-800' />
                    <AlertTitle className='text-amber-950'>当前暂不可填报</AlertTitle>
                    <AlertDescription className='text-amber-900'>
                      {UNAVAILABLE_LABELS[task.unavailableReason ?? ''] ??
                        '该采丁任务当前暂不接受新申报。'}
                    </AlertDescription>
                  </Alert>
                ) : needsPasscodeGate ? (
                  <H5CensusPasscodeGate
                    passcodeInput={passcodeInput}
                    verifying={verifyingPasscode}
                    onPasscodeChange={setPasscodeInput}
                    onSubmit={(e) => void handleVerifyPasscode(e)}
                  />
                ) : receipt ? (
                  <H5CensusReceiptCard
                    receipt={receipt}
                    onViewSubmissions={() => {
                      setReceipt(null);
                      setActiveTab('submissions');
                      if (mpToken) void fetchMySubmissions(mpToken);
                    }}
                    onRegisterAnother={() => {
                      setReceipt(null);
                      setDraft(createEmptyHouseholdDraft());
                    }}
                  />
                ) : (
                  <form
                    onSubmit={(e) => void handleSubmitHousehold(e)}
                    className='space-y-4'
                  >
                    {editingSubmissionId && (
                      <div className='flex items-center justify-between rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950'>
                        <span>正在修改已有申报，保存后将重新提交编委审核</span>
                        <button
                          type='button'
                          className='font-semibold underline'
                          onClick={() => {
                            setEditingSubmissionId(null);
                            setDraft(createEmptyHouseholdDraft());
                          }}
                        >
                          取消修改
                        </button>
                      </div>
                    )}

                    {/* 关系与联系手机号 */}
                    <section className='rounded-2xl border border-[#8b5e3c]/15 bg-white p-4 shadow-xs space-y-3.5'>
                      <div className='space-y-1.5'>
                        <Label className='text-sm font-medium text-[#3c2d20]'>
                          {task.anchorPersonSummary
                            ? `主登记人是「${task.anchorPersonSummary.displayName}」的`
                            : '主登记人与支脉父辈的关系'}
                        </Label>
                        <div className='grid grid-cols-3 gap-2'>
                          {ANCHOR_RELATION_OPTIONS.map((opt) => {
                            const active = draft.relationToAnchor === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type='button'
                                onClick={() =>
                                  setDraft((prev) => ({
                                    ...prev,
                                    relationToAnchor: opt.value,
                                  }))
                                }
                                className={`rounded-xl border px-2 py-2 text-xs font-medium transition-colors ${
                                  active
                                    ? 'border-[#8b4513] bg-[#8b4513] text-[#faf6ee]'
                                    : 'border-[#8b5e3c]/20 bg-[#fcfaf7] text-[#4a3f35]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className='space-y-1'>
                        <Label className='text-xs text-[#5d4736]'>
                          挂接线索 / 父辈姓名备注（选填，方便编委核对房支）
                        </Label>
                        <Input
                          value={draft.relationNote}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              relationNote: e.target.value,
                            }))
                          }
                          placeholder='如：父亲张大明，长房次子'
                          className='h-10 bg-[#fcfaf7]'
                        />
                      </div>

                      <div className='space-y-1'>
                        <Label className='text-xs text-[#5d4736]'>
                          填报人联系手机号（选填，留号后换手机可短信找回记录）
                        </Label>
                        <Input
                          type='tel'
                          maxLength={11}
                          value={draft.submitterPhone}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              submitterPhone: e.target.value,
                            }))
                          }
                          placeholder='11 位手机号（加密保存，不公开）'
                          className='h-10 bg-[#fcfaf7]'
                        />
                      </div>
                    </section>

                    {/* 主登记人 */}
                    <H5CensusMemberCard
                      title='主登记人（户主 / 本人）'
                      subtitle='仅姓名和性别必填，其余不清楚可先留空'
                      value={draft.mainPerson}
                      onChange={(next) =>
                        setDraft((prev) => ({ ...prev, mainPerson: next }))
                      }
                      collectIdCard={task.fieldConfig.collectIdCard}
                      onUploadAvatar={handleUploadAvatar}
                    />

                    {/* 配偶 */}
                    {draft.spouse ? (
                      <H5CensusMemberCard
                        title='配偶'
                        value={draft.spouse}
                        onChange={(next) =>
                          setDraft((prev) => ({ ...prev, spouse: next }))
                        }
                        onRemove={() =>
                          setDraft((prev) => ({ ...prev, spouse: null }))
                        }
                        collectIdCard={task.fieldConfig.collectIdCard}
                        onUploadAvatar={handleUploadAvatar}
                      />
                    ) : (
                      <Button
                        type='button'
                        variant='outline'
                        className='h-11 w-full rounded-2xl border-dashed border-[#8b5e3c]/35 bg-white/80 text-sm text-[#6b4e3d]'
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            spouse: createEmptyMemberDraft(
                              prev.mainPerson.sex === 'male' ? 'female' : 'male',
                            ),
                          }))
                        }
                      >
                        <Plus className='mr-1.5 h-4 w-4' />
                        添加配偶信息
                      </Button>
                    )}

                    {/* 子女列表 */}
                    {draft.children.map((child, idx) => (
                      <H5CensusMemberCard
                        key={idx}
                        title={`子女 ${idx + 1}`}
                        value={child}
                        onChange={(next) =>
                          setDraft((prev) => ({
                            ...prev,
                            children: prev.children.map((c, i) =>
                              i === idx ? next : c,
                            ),
                          }))
                        }
                        onRemove={() =>
                          setDraft((prev) => ({
                            ...prev,
                            children: prev.children.filter((_, i) => i !== idx),
                          }))
                        }
                        collectIdCard={task.fieldConfig.collectIdCard}
                        onUploadAvatar={handleUploadAvatar}
                      />
                    ))}

                    {draft.children.length < 20 && (
                      <Button
                        type='button'
                        variant='outline'
                        className='h-11 w-full rounded-2xl border-dashed border-[#8b5e3c]/35 bg-white/80 text-sm text-[#6b4e3d]'
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            children: [...prev.children, createEmptyMemberDraft('male')],
                          }))
                        }
                      >
                        <Plus className='mr-1.5 h-4 w-4' />
                        添加子女（已添 {draft.children.length} 位）
                      </Button>
                    )}

                    <Button
                      type='submit'
                      disabled={submitting}
                      className='h-12 w-full rounded-2xl bg-[#7c3f1c] text-base font-semibold text-[#faf6ee] shadow-sm hover:bg-[#663315]'
                    >
                      {submitting
                        ? '提交中...'
                        : editingSubmissionId
                          ? '保存修改并重新提交'
                          : '提交登记给编委审核'}
                    </Button>
                  </form>
                )}
              </>
            )}

            {activeTab === 'submissions' && (
              <H5CensusSubmissionsPanel
                submissions={submissions}
                loading={loadingSubmissions}
                showRecover={showRecover}
                recoverPhone={recoverPhone}
                recoverCode={recoverCode}
                sendingSms={sendingSms}
                smsCooldown={smsCooldown}
                verifyingRecover={verifyingRecover}
                onToggleRecover={() => setShowRecover((prev) => !prev)}
                onRecoverPhoneChange={setRecoverPhone}
                onRecoverCodeChange={setRecoverCode}
                onSendRecoverSms={() => void handleSendRecoverSms()}
                onVerifyRecover={(e) => void handleVerifyRecover(e)}
                onStartEdit={handleStartEdit}
                onWithdraw={(id) => void handleWithdraw(id)}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
};
