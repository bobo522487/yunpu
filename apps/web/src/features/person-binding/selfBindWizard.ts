import type { PersonBindingCandidate, PersonSex } from '@yunpu/shared';

export interface SelfBindProfileDraft {
  name: string;
  sex: PersonSex | '';
  birthYear: string;
  fatherName: string;
}

export type SelfBindWizardStep = 'profile' | 'candidates' | 'confirm';

const DRAFT_STORAGE_KEY = 'yunpu:self-bind-draft:v1';
const SKIP_STORAGE_PREFIX = 'yunpu:self-bind-skipped:v1:';

export const EMPTY_SELF_BIND_DRAFT: SelfBindProfileDraft = {
  name: '',
  sex: '',
  birthYear: '',
  fatherName: '',
};

export function loadSelfBindDraft(): SelfBindProfileDraft {
  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return { ...EMPTY_SELF_BIND_DRAFT };
    const parsed = JSON.parse(raw) as Partial<SelfBindProfileDraft>;
    return {
      name: typeof parsed.name === 'string' ? parsed.name : '',
      sex:
        parsed.sex === 'male' || parsed.sex === 'female' ? parsed.sex : '',
      birthYear: typeof parsed.birthYear === 'string' ? parsed.birthYear : '',
      fatherName:
        typeof parsed.fatherName === 'string' ? parsed.fatherName : '',
    };
  } catch {
    return { ...EMPTY_SELF_BIND_DRAFT };
  }
}

export function saveSelfBindDraft(draft: SelfBindProfileDraft): void {
  try {
    window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // 忽略无痕模式或存储配额异常
  }
}

export function hasSkippedSelfBindWizard(projectId: string): boolean {
  if (!projectId) return true;
  try {
    return window.localStorage.getItem(`${SKIP_STORAGE_PREFIX}${projectId}`) === '1';
  } catch {
    return false;
  }
}

export function markSkippedSelfBindWizard(projectId: string): void {
  if (!projectId) return;
  try {
    window.localStorage.setItem(`${SKIP_STORAGE_PREFIX}${projectId}`, '1');
  } catch {
    // ignore
  }
}

export function parseOptionalBirthYear(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const num = Number(trimmed);
  if (!Number.isInteger(num) || num < 1850 || num > 2100) return undefined;
  return num;
}

export function formatCandidateRelationsLine(
  candidate: Pick<
    PersonBindingCandidate,
    'fatherName' | 'motherName' | 'spouseNames'
  >,
): string {
  const parts: string[] = [];
  if (candidate.fatherName) parts.push(`父：${candidate.fatherName}`);
  if (candidate.motherName) parts.push(`母：${candidate.motherName}`);
  if (candidate.spouseNames.length > 0) {
    parts.push(`配偶：${candidate.spouseNames.slice(0, 2).join('、')}`);
  }
  return parts.join(' · ');
}

export function buildAdminContactCopyText(
  candidate: Pick<
    PersonBindingCandidate,
    'displayName' | 'lineageName' | 'generation' | 'birthYear' | 'fatherName'
  >,
): string {
  const parts = [`姓名：${candidate.displayName}`, `所属谱系：${candidate.lineageName}`];
  if (candidate.generation) parts.push(`世次：第 ${candidate.generation} 世`);
  if (candidate.birthYear) parts.push(`出生年份：${candidate.birthYear}年`);
  if (candidate.fatherName) parts.push(`父亲：${candidate.fatherName}`);
  return `您好，我在家谱中找到了自己（${parts.join('，')}），麻烦帮我补录预留手机号或在成员页直接绑定我的账号。`;
}

export function buildUnlistedProfileCopyText(draft: SelfBindProfileDraft): string {
  const parts: string[] = [];
  if (draft.name.trim()) parts.push(`姓名：${draft.name.trim()}`);
  if (draft.sex === 'male') parts.push('性别：男');
  if (draft.sex === 'female') parts.push('性别：女');
  if (draft.birthYear.trim()) parts.push(`出生年份：${draft.birthYear.trim()}年`);
  if (draft.fatherName.trim()) parts.push(`父亲姓名：${draft.fatherName.trim()}`);
  return `您好，我在家谱中暂未查到自己，这是我的基本资料（${parts.join('，')}），麻烦帮我录入谱系并登记手机号。`;
}
