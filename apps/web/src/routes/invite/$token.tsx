import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import {
  EDUCATION_LEVEL_OPTIONS,
  type InvitePreviewPayload,
  type SubmitInviteProfileInput,
  type PersonSex,
} from '@yunpu/shared';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAuthStore } from '@/features/auth/useAuthStore';
import {
  confirmInviteSelfVerify,
  previewInvite,
  sendInviteSelfVerifySms,
  submitInviteProfile,
} from '@/features/dashboard/api';
import { invalidateVisibleProjects } from '@/features/dashboard/queries';
import { errorMessage } from '@/lib/api';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

export const Route = createFileRoute('/invite/$token')({
  component: InviteAcceptRoute,
});

type Step = 'loading' | 'error' | 'login' | 'member' | 'profile' | 'verify' | 'done';

const SEX_OPTIONS: { value: PersonSex; label: string }[] = [
  { value: 'male', label: '男' },
  { value: 'female', label: '女' },
  { value: 'other', label: '其他' },
  { value: 'unknown', label: '未知' },
];

function InviteAcceptRoute() {
  const { token } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const authStatus = useAuthStore((s) => s.status);
  const authUser = useAuthStore((s) => s.user);
  const setActiveProjectId = useWorkspaceStore((s) => s.setActiveProjectId);

  const [step, setStep] = useState<Step>('loading');
  const [preview, setPreview] = useState<InvitePreviewPayload | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Living personal profile form state
  const [displayName, setDisplayName] = useState('');
  const [sex, setSex] = useState<PersonSex>('male');
  const [birthDate, setBirthDate] = useState('');
  const [birthPlace, setBirthPlace] = useState('');
  const [alias, setAlias] = useState('');
  const [education, setEducation] = useState('');
  const [occupation, setOccupation] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [currentResidence, setCurrentResidence] = useState('');
  const [biography, setBiography] = useState('');
  const [submittingProfile, setSubmittingProfile] = useState(false);

  // Step 2: self-verify SMS state
  const [verifyPhone, setVerifyPhone] = useState('');
  const [smsCode, setSmsCode] = useState('');
  const [smsSent, setSmsSent] = useState(false);
  const [sendingSms, setSendingSms] = useState(false);
  const [verifyingSms, setVerifyingSms] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [verifyHint, setVerifyHint] = useState<string | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [boundDisplayName, setBoundDisplayName] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  useEffect(() => {
    if (authStatus === 'loading') return;
    let active = true;
    setStep('loading');
    setErrorMsg(null);
    void previewInvite(token)
      .then((res) => {
        if (!active) return;
        setPreview(res);
        if (res.status === 'revoked') {
          setErrorMsg('该邀请链接已被撤销，请联系家族管理员重新获取');
          setStep('error');
          return;
        }
        if (res.isExpired) {
          setErrorMsg('该邀请链接已过期，请联系家族管理员重新获取');
          setStep('error');
          return;
        }
        if (res.isExhausted) {
          setErrorMsg('该邀请链接已达到使用上限');
          setStep('error');
          return;
        }
        if (authStatus === 'anonymous') {
          setStep('login');
          return;
        }
        if (res.alreadyMember) {
          setStep('member');
          return;
        }
        const saved = res.applicantProfile;
        const defaultPhone = saved?.phone ?? authUser?.phoneNumber ?? '';
        setPhone((prev) => prev || defaultPhone);
        setVerifyPhone((prev) => prev || defaultPhone);
        if (saved) {
          setDisplayName((prev) => prev || saved.displayName || '');
          if (saved.sex) setSex(saved.sex);
          setBirthDate((prev) => prev || saved.birthDate || '');
          setBirthPlace((prev) => prev || saved.birthPlace || '');
          setAlias((prev) => prev || saved.alias || '');
          setEducation((prev) => prev || saved.education || '');
          setOccupation((prev) => prev || saved.occupation || '');
          setEmail((prev) => prev || saved.email || '');
          setCurrentResidence((prev) => prev || saved.currentResidence || '');
          setBiography((prev) => prev || saved.biography || '');
        }
        if (res.joinRequestStatus === 'pending') {
          setStep('verify');
        } else {
          setStep('profile');
        }
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(errorMessage(err));
        setStep('error');
      });
    return () => {
      active = false;
    };
  }, [token, authStatus, authUser?.phoneNumber, authUser?.name]);

  const enterFamily = async (projectId: string) => {
    await invalidateVisibleProjects(queryClient);
    setActiveProjectId(projectId);
    void navigate({
      to: '/projects/$projectId/lineage',
      params: { projectId },
      replace: true,
    });
  };

  const handleSubmitProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = displayName.trim();
    if (!trimmedName) {
      toast.error('请填写姓名');
      return;
    }
    const trimmedBirthDate = birthDate.trim();
    if (!trimmedBirthDate) {
      toast.error('请选择出生日期');
      return;
    }
    const profile: SubmitInviteProfileInput['profile'] = {
      displayName: trimmedName,
      sex,
      birthDate: trimmedBirthDate,
      ...(birthPlace.trim() ? { birthPlace: birthPlace.trim() } : {}),
      ...(alias.trim() ? { alias: alias.trim() } : {}),
      ...(education.trim() ? { education: education.trim() } : {}),
      ...(occupation.trim() ? { occupation: occupation.trim() } : {}),
      ...(phone.trim() ? { phone: phone.trim() } : {}),
      ...(email.trim() ? { email: email.trim() } : {}),
      ...(currentResidence.trim()
        ? { currentResidence: currentResidence.trim() }
        : {}),
      ...(biography.trim() ? { biography: biography.trim() } : {}),
    };

    setSubmittingProfile(true);
    try {
      const res = await submitInviteProfile({ token, profile });
      if (res.status === 'accepted' || res.status === 'already_member') {
        toast.success(
          res.projectName ? `已加入家族「${res.projectName}」` : '已加入家族',
        );
        await enterFamily(res.projectId);
        return;
      }
      if (phone.trim()) {
        setVerifyPhone(phone.trim());
      }
      toast.success('资料已提交，可进行手机号自助认证或等待管理员审核');
      setStep('verify');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSubmittingProfile(false);
    }
  };

  const handleSendSms = async () => {
    const trimmedPhone = verifyPhone.trim();
    if (!trimmedPhone) {
      setVerifyError('请输入手机号');
      return;
    }
    setSendingSms(true);
    setVerifyError(null);
    setVerifyHint(null);
    try {
      const res = await sendInviteSelfVerifySms({ token, phone: trimmedPhone });
      if (res.matched) {
        setSmsSent(true);
        setCooldown(60);
        toast.success('验证码已发送，请查收短信');
      } else {
        setSmsSent(false);
        setVerifyHint(
          res.message ||
            '谱系中暂未匹配到您的预留手机号，您的资料已提交给家族管理员，请等待人工审核与绑定。',
        );
      }
    } catch (err) {
      setVerifyError(errorMessage(err));
    } finally {
      setSendingSms(false);
    }
  };

  const handleConfirmSms = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedPhone = verifyPhone.trim();
    const trimmedCode = smsCode.trim();
    if (!trimmedPhone || trimmedCode.length !== 6) {
      setVerifyError('请输入手机号和 6 位数字验证码');
      return;
    }
    setVerifyingSms(true);
    setVerifyError(null);
    try {
      const res = await confirmInviteSelfVerify({
        token,
        phone: trimmedPhone,
        code: trimmedCode,
      });
      setBoundDisplayName(res.displayName);
      setStep('done');
      toast.success(`认证成功，已绑定为「${res.displayName}」`);
      await invalidateVisibleProjects(queryClient);
    } catch (err) {
      setVerifyError(errorMessage(err));
    } finally {
      setVerifyingSms(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4 py-10">
      <div className="w-full max-w-xl rounded-xl border border-border bg-card p-6 sm:p-8 shadow-sm">
        {step === 'loading' && (
          <div className="py-12 text-center">
            <h1 className="text-lg font-semibold mb-2">正在加载家族邀请…</h1>
            <p className="text-sm text-muted-foreground">请稍候</p>
          </div>
        )}

        {step === 'error' && (
          <div className="py-8 text-center space-y-4">
            <h1 className="text-lg font-semibold text-destructive">无法接受邀请</h1>
            <p className="text-sm text-muted-foreground">{errorMsg}</p>
            <Button onClick={() => void navigate({ to: '/projects' })}>
              返回我的家族
            </Button>
          </div>
        )}

        {step === 'login' && preview && (
          <div className="py-6 text-center space-y-4">
            <div className="text-xs uppercase tracking-wider text-muted-foreground">
              云谱 · 家族邀请
            </div>
            <h1 className="text-xl font-semibold">
              受邀加入「{preview.projectName || '家族'}」
            </h1>
            <p className="text-sm text-muted-foreground">
              请先登录云谱账号，然后填写在世个人资料并完成身份认证即可入族。
            </p>
            <div className="pt-2">
              <Button
                onClick={() =>
                  void navigate({
                    to: '/login',
                    search: { invite: token },
                    replace: true,
                  })
                }
              >
                前往登录并继续
              </Button>
            </div>
          </div>
        )}

        {step === 'member' && preview && (
          <div className="py-6 text-center space-y-4">
            <h1 className="text-xl font-semibold">
              您已是「{preview.projectName || '该家族'}」的成员
            </h1>
            <p className="text-sm text-muted-foreground">
              无需重复提交入族申请，可直接进入谱系浏览。
            </p>
            <div className="pt-2">
              <Button
                onClick={() => {
                  if (preview.projectId) {
                    void enterFamily(preview.projectId);
                  } else {
                    void navigate({ to: '/projects' });
                  }
                }}
              >
                进入家族谱系
              </Button>
            </div>
          </div>
        )}

        {step === 'profile' && preview && (
          <form onSubmit={(e) => void handleSubmitProfile(e)} className="space-y-5">
            <div className="space-y-1 border-b border-border pb-4">
              <div className="text-xs text-muted-foreground">
                步骤 1 / 2 · 填写在世个人资料
              </div>
              <h1 className="text-xl font-semibold">
                加入「{preview.projectName || '家族'}」
              </h1>
              <p className="text-xs text-muted-foreground">
                请如实填写您的个人资料，系统将自动补充您的手机号与微信号，审核或自助认证通过后写入家族谱系档案。
              </p>
            </div>

            <div className="space-y-5">
              <div className="space-y-3">
                <h2 className="text-xs font-semibold tracking-wide text-primary">
                  重要资料
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="invite-displayName">
                      姓名 <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="invite-displayName"
                      required
                      placeholder="请输入真实姓名"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label>
                      性别 <span className="text-destructive">*</span>
                    </Label>
                    <div className="flex gap-2">
                      {SEX_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setSex(opt.value)}
                          className={`flex-1 h-9 rounded-full border text-xs font-medium transition-colors cursor-pointer ${
                            sex === opt.value
                              ? 'border-primary bg-primary/10 text-primary'
                              : 'border-border bg-background text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="invite-birthDate">
                      出生日期 <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="invite-birthDate"
                      type="date"
                      required
                      value={birthDate}
                      onChange={(e) => setBirthDate(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="invite-birthPlace">出生地点</Label>
                    <Input
                      id="invite-birthPlace"
                      placeholder="省/市/县"
                      value={birthPlace}
                      onChange={(e) => setBirthPlace(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-3 border-t border-border pt-4">
                <h2 className="text-xs font-semibold tracking-wide text-primary">
                  基本资料
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="invite-alias">别名</Label>
                    <Input
                      id="invite-alias"
                      placeholder="如：曾用名、乳名或常用别称"
                      value={alias}
                      onChange={(e) => setAlias(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="invite-education">学历</Label>
                    <select
                      id="invite-education"
                      value={education}
                      onChange={(e) => setEducation(e.target.value)}
                      className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    >
                      <option value="">请选择学历（选填）</option>
                      {EDUCATION_LEVEL_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="invite-occupation">职业</Label>
                    <Input
                      id="invite-occupation"
                      placeholder="选填"
                      value={occupation}
                      onChange={(e) => setOccupation(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="invite-phone">手机</Label>
                    <Input
                      id="invite-phone"
                      placeholder="自动预填账号手机号"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="invite-email">邮箱</Label>
                    <Input
                      id="invite-email"
                      type="email"
                      placeholder="选填，如：name@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="invite-residence">地址</Label>
                    <Input
                      id="invite-residence"
                      placeholder="当前居住城市或地址"
                      value={currentResidence}
                      onChange={(e) => setCurrentResidence(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-3 border-t border-border pt-4">
                <h2 className="text-xs font-semibold tracking-wide text-primary">
                  传记
                </h2>
                <Textarea
                  id="invite-bio"
                  rows={3}
                  placeholder="可填写个人经历、求学工作或补充说明（选填）"
                  value={biography}
                  onChange={(e) => setBiography(e.target.value)}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => void navigate({ to: '/projects' })}
              >
                暂不加入
              </Button>
              <Button type="submit" disabled={submittingProfile}>
                {submittingProfile ? '提交中…' : '提交资料并下一步'}
              </Button>
            </div>
          </form>
        )}

        {step === 'verify' && preview && (
          <div className="space-y-5">
            <div className="space-y-1 border-b border-border pb-4">
              <div className="text-xs text-muted-foreground">
                步骤 2 / 2 · 自助手机号认证 / 管理员审核
              </div>
              <h1 className="text-xl font-semibold">
                资料已提交至「{preview.projectName || '家族'}」
              </h1>
              <p className="text-xs text-muted-foreground">
                若谱系中已录入您的手机号，可立即通过短信验证码自助认证入族；若暂未录入，请等待家族管理员人工审核并为您绑定或新建族人档案。
              </p>
            </div>

            <form
              onSubmit={(e) => void handleConfirmSms(e)}
              className="space-y-4 rounded-lg border border-border bg-muted/20 p-4"
            >
              <div className="text-sm font-medium">自助手机号认证</div>
              <div className="space-y-1.5">
                <Label htmlFor="verify-phone">预留手机号</Label>
                <div className="flex gap-2">
                  <Input
                    id="verify-phone"
                    placeholder="请输入 11 位手机号"
                    value={verifyPhone}
                    onChange={(e) => setVerifyPhone(e.target.value)}
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={sendingSms || cooldown > 0}
                    onClick={() => void handleSendSms()}
                    className="shrink-0"
                  >
                    {cooldown > 0
                      ? `${cooldown}s`
                      : sendingSms
                        ? '校验中…'
                        : smsSent
                          ? '重新发送'
                          : '获取验证码'}
                  </Button>
                </div>
              </div>

              {smsSent && (
                <div className="space-y-1.5">
                  <Label htmlFor="verify-code">短信验证码</Label>
                  <Input
                    id="verify-code"
                    maxLength={6}
                    placeholder="请输入 6 位数字验证码"
                    value={smsCode}
                    onChange={(e) => setSmsCode(e.target.value)}
                  />
                </div>
              )}

              {verifyHint && (
                <div className="rounded-md bg-amber-500/10 border border-amber-500/25 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                  {verifyHint}
                </div>
              )}

              {verifyError && (
                <div className="rounded-md bg-destructive/10 border border-destructive/25 px-3 py-2 text-xs text-destructive">
                  {verifyError}
                </div>
              )}

              {smsSent && (
                <Button type="submit" disabled={verifyingSms} className="w-full">
                  {verifyingSms ? '认证中…' : '验证并立即入族'}
                </Button>
              )}
            </form>

            <div className="flex items-center justify-between pt-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setStep('profile')}
              >
                返回修改资料
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void navigate({ to: '/projects' })}
              >
                等待管理员审核，返回家族列表
              </Button>
            </div>
          </div>
        )}

        {step === 'done' && preview && (
          <div className="py-8 text-center space-y-4">
            <h1 className="text-xl font-semibold text-emerald-700 dark:text-emerald-400">
              认证成功，欢迎加入「{preview.projectName || '家族'}」
            </h1>
            <p className="text-sm text-muted-foreground">
              {boundDisplayName
                ? `您已成功绑定为谱系人物「${boundDisplayName}」，所填个人资料已同步更新。`
                : '您已成功入族并完成身份绑定。'}
            </p>
            <div className="pt-2">
              <Button
                onClick={() => {
                  if (preview.projectId) {
                    void enterFamily(preview.projectId);
                  } else {
                    void navigate({ to: '/projects' });
                  }
                }}
              >
                进入家族谱系
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
