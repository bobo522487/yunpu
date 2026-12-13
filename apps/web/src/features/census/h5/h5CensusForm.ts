import type {
  CensusAnchorRelation,
  CensusHouseholdPayload,
  CensusMemberPayload,
  CensusSubmissionStatus,
  MpCensusMySubmissionDto,
} from '@yunpu/shared';

export interface MemberDraft {
  displayName: string;
  sex: CensusMemberPayload['sex'];
  generationWord: string;
  courtesyName: string;
  artName: string;
  isLiving: boolean;
  birthDate: string;
  deathDate: string;
  education: string;
  occupation: string;
  currentResidence: string;
  biography: string;
  phone: string;
  idCard: string;
  avatarMediaId: string | null;
}

export interface HouseholdDraft {
  relationToAnchor: CensusAnchorRelation;
  relationNote: string;
  submitterPhone: string;
  mainPerson: MemberDraft;
  spouse: MemberDraft | null;
  children: MemberDraft[];
}

export const ANCHOR_RELATION_OPTIONS: ReadonlyArray<{
  value: CensusAnchorRelation;
  label: string;
}> = [
  { value: 'child', label: '子女' },
  { value: 'grandchild', label: '孙辈 / 后裔' },
  { value: 'sibling', label: '兄弟姐妹' },
  { value: 'parent', label: '父母 / 长辈' },
  { value: 'self', label: '本人' },
  { value: 'other', label: '其他亲属' },
];

export const SUBMISSION_STATUS_META: Record<
  CensusSubmissionStatus,
  { label: string; tone: 'amber' | 'emerald' | 'rose' | 'slate' }
> = {
  pending: { label: '待审核', tone: 'amber' },
  approved: { label: '已入谱', tone: 'emerald' },
  rejected: { label: '已驳回', tone: 'rose' },
  withdrawn: { label: '已撤回', tone: 'slate' },
};

export function createEmptyMemberDraft(
  sex: CensusMemberPayload['sex'] = 'male',
): MemberDraft {
  return {
    displayName: '',
    sex,
    generationWord: '',
    courtesyName: '',
    artName: '',
    isLiving: true,
    birthDate: '',
    deathDate: '',
    education: '',
    occupation: '',
    currentResidence: '',
    biography: '',
    phone: '',
    idCard: '',
    avatarMediaId: null,
  };
}

export function createEmptyHouseholdDraft(): HouseholdDraft {
  return {
    relationToAnchor: 'child',
    relationNote: '',
    submitterPhone: '',
    mainPerson: createEmptyMemberDraft('male'),
    spouse: null,
    children: [],
  };
}

function memberPayloadToDraft(member: CensusMemberPayload): MemberDraft {
  return {
    displayName: member.displayName ?? '',
    sex: member.sex ?? 'unknown',
    generationWord: member.generationWord ?? '',
    courtesyName: member.courtesyName ?? '',
    artName: member.artName ?? '',
    isLiving: member.isLiving ?? true,
    birthDate: member.birthDate ?? '',
    deathDate: member.deathDate ?? '',
    education: member.education ?? '',
    occupation: member.occupation ?? '',
    currentResidence: member.currentResidence ?? '',
    biography: member.biography ?? '',
    phone: member.phone ?? '',
    idCard: member.idCard ?? '',
    avatarMediaId: member.avatarMediaId ?? null,
  };
}

export function submissionToHouseholdDraft(
  submission: MpCensusMySubmissionDto,
): HouseholdDraft {
  return {
    relationToAnchor: submission.household.relationToAnchor ?? 'child',
    relationNote: submission.household.relationNote ?? '',
    submitterPhone: submission.submitterPhone ?? '',
    mainPerson: memberPayloadToDraft(submission.household.mainPerson),
    spouse: submission.household.spouse
      ? memberPayloadToDraft(submission.household.spouse)
      : null,
    children: (submission.household.children ?? []).map(memberPayloadToDraft),
  };
}

function cleanOptional(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeMemberDraft(
  draft: MemberDraft,
  collectIdCard: boolean,
): CensusMemberPayload {
  return {
    displayName: draft.displayName.trim(),
    sex: draft.sex,
    generationWord: cleanOptional(draft.generationWord),
    courtesyName: cleanOptional(draft.courtesyName),
    artName: cleanOptional(draft.artName),
    isLiving: draft.isLiving,
    birthDate: cleanOptional(draft.birthDate),
    deathDate: draft.isLiving ? null : cleanOptional(draft.deathDate),
    education: cleanOptional(draft.education),
    occupation: cleanOptional(draft.occupation),
    currentResidence: cleanOptional(draft.currentResidence),
    biography: cleanOptional(draft.biography),
    phone: cleanOptional(draft.phone),
    idCard: collectIdCard ? cleanOptional(draft.idCard) : null,
    avatarMediaId: draft.avatarMediaId,
  };
}

export type BuildHouseholdResult =
  | {
      ok: true;
      household: CensusHouseholdPayload;
      submitterPhone: string | null;
    }
  | {
      ok: false;
      error: string;
    };

export function buildHouseholdPayloadFromDraft(
  draft: HouseholdDraft,
  options: { collectIdCard: boolean },
): BuildHouseholdResult {
  if (!draft.mainPerson.displayName.trim()) {
    return { ok: false, error: '请填写主登记人的姓名' };
  }

  if (draft.spouse && !draft.spouse.displayName.trim()) {
    return { ok: false, error: '已添加配偶栏，请填写配偶姓名或先移除配偶栏' };
  }

  for (let i = 0; i < draft.children.length; i += 1) {
    if (!draft.children[i]?.displayName.trim()) {
      return { ok: false, error: `请填写第 ${i + 1} 位子女的姓名，或移除空白项` };
    }
  }

  const submitterPhone = cleanOptional(draft.submitterPhone);
  if (submitterPhone && !/^1\d{10}$/.test(submitterPhone)) {
    return { ok: false, error: '联系手机号格式不正确（请输入 11 位大陆手机号或留空）' };
  }

  return {
    ok: true,
    submitterPhone,
    household: {
      relationToAnchor: draft.relationToAnchor,
      relationNote: cleanOptional(draft.relationNote),
      mainPerson: normalizeMemberDraft(draft.mainPerson, options.collectIdCard),
      spouse: draft.spouse
        ? normalizeMemberDraft(draft.spouse, options.collectIdCard)
        : null,
      children: draft.children.map((child) =>
        normalizeMemberDraft(child, options.collectIdCard),
      ),
    },
  };
}
