import type {
  ApproveCensusSubmissionInput,
  CensusDuplicateCandidate,
  CensusMergeableField,
  CensusReviewMemberDto,
  CensusSubmissionDetailDto,
  LineageParentRelationKind,
} from '@yunpu/shared';

export const NO_PARENT_VALUE = '__none__';
export const AUTO_MERGE_SCORE_THRESHOLD = 100;

export type MemberDecisionAction = 'create' | 'merge' | 'skip';

export interface MemberDecisionState {
  action: MemberDecisionAction;
  targetPersonId: string | null;
  overrideFields: CensusMergeableField[];
}

export interface CensusReviewSessionState {
  attachParentId: string;
  attachRelationKind: LineageParentRelationKind;
  decisions: Record<string, MemberDecisionState>;
}

export type CensusReviewSessionAction =
  | { type: 'init'; detail: CensusSubmissionDetailDto }
  | { type: 'set_attach_parent'; attachParentId: string }
  | {
      type: 'set_attach_relation_kind';
      attachRelationKind: LineageParentRelationKind;
    }
  | {
      type: 'set_member_action';
      memberKey: string;
      action: MemberDecisionAction;
      fallbackTargetPersonId?: string | null;
    }
  | {
      type: 'select_merge_target';
      memberKey: string;
      targetPersonId: string | null;
    }
  | {
      type: 'toggle_override_field';
      memberKey: string;
      field: CensusMergeableField;
      checked: boolean;
    };

export type MergeFieldDiffStatus = 'blank_fill' | 'same' | 'conflict';

export interface MergeFieldDiffRow {
  field: CensusMergeableField;
  label: string;
  incoming: string;
  existing: string | null;
  status: MergeFieldDiffStatus;
  overrideChecked: boolean;
}

export type BuildApprovePayloadResult =
  | { ok: true; payload: ApproveCensusSubmissionInput }
  | { ok: false; error: string };

export const SEX_LABELS: Record<string, string> = {
  male: '男',
  female: '女',
  other: '其他',
  unknown: '未知',
};

export interface MergeFieldDefinition {
  field: CensusMergeableField;
  label: string;
  getIncoming: (m: CensusReviewMemberDto) => string | null;
  getExisting: (c: CensusDuplicateCandidate) => string | null;
}

export const MERGE_FIELD_DEFS: readonly MergeFieldDefinition[] = [
  {
    field: 'displayName',
    label: '姓名',
    getIncoming: (m) => m.displayName,
    getExisting: (c) => c.displayName,
  },
  {
    field: 'sex',
    label: '性别',
    getIncoming: (m) =>
      m.sex === 'unknown' ? null : (SEX_LABELS[m.sex] ?? m.sex),
    getExisting: (c) =>
      c.sex === 'unknown' ? null : (SEX_LABELS[c.sex] ?? c.sex),
  },
  {
    field: 'generationWord',
    label: '字辈',
    getIncoming: (m) => m.generationWord,
    getExisting: (c) => c.generationWord,
  },
  {
    field: 'courtesyName',
    label: '字',
    getIncoming: (m) => m.courtesyName,
    getExisting: (c) => c.courtesyName,
  },
  {
    field: 'artName',
    label: '号',
    getIncoming: (m) => m.artName,
    getExisting: (c) => c.artName,
  },
  {
    field: 'isLiving',
    label: '在世状态',
    getIncoming: (m) => (m.isLiving ? '在世' : '已故'),
    getExisting: (c) => (c.isLiving ? '在世' : '已故'),
  },
  {
    field: 'birthDate',
    label: '出生日期/年份',
    getIncoming: (m) => m.birthDate,
    getExisting: (c) => (c.birthYear !== null ? `${c.birthYear}年` : null),
  },
  {
    field: 'deathDate',
    label: '卒年/日期',
    getIncoming: (m) => m.deathDate,
    getExisting: (c) => (c.deathYear !== null ? `${c.deathYear}年` : null),
  },
  {
    field: 'education',
    label: '学历',
    getIncoming: (m) => m.education,
    getExisting: (c) => c.education,
  },
  {
    field: 'occupation',
    label: '职业',
    getIncoming: (m) => m.occupation,
    getExisting: (c) => c.occupation,
  },
  {
    field: 'currentResidence',
    label: '现居地',
    getIncoming: (m) => m.currentResidence,
    getExisting: (c) => c.currentResidence,
  },
  {
    field: 'phone',
    label: '手机号',
    getIncoming: (m) => m.phone ?? m.phoneMasked,
    getExisting: (c) => c.phoneMasked,
  },
  {
    field: 'idCard',
    label: '身份证号',
    getIncoming: (m) => m.idCard ?? m.idCardMasked,
    getExisting: (c) => c.idCardMasked,
  },
  {
    field: 'biography',
    label: '生平简介',
    getIncoming: (m) => m.biography,
    getExisting: (c) => c.biography,
  },
  {
    field: 'avatarMediaId',
    label: '头像照片',
    getIncoming: (m) => (m.avatarMediaId ? '已上传暂存头像' : null),
    getExisting: (c) => (c.avatarAssetId ? '已有头像' : null),
  },
];

const DEFAULT_MEMBER_DECISION: MemberDecisionState = {
  action: 'create',
  targetPersonId: null,
  overrideFields: [],
};

export function createEmptyReviewSession(): CensusReviewSessionState {
  return {
    attachParentId: NO_PARENT_VALUE,
    attachRelationKind: 'biological_parent',
    decisions: {},
  };
}

export function initCensusReviewSession(
  detail: CensusSubmissionDetailDto,
): CensusReviewSessionState {
  const decisions: Record<string, MemberDecisionState> = {};

  for (const member of detail.members) {
    const topDup = member.duplicateCandidates[0];
    if (topDup && topDup.matchScore >= AUTO_MERGE_SCORE_THRESHOLD) {
      decisions[member.memberKey] = {
        action: 'merge',
        targetPersonId: topDup.id,
        overrideFields: [],
      };
    } else {
      decisions[member.memberKey] = {
        action: 'create',
        targetPersonId: topDup?.id ?? null,
        overrideFields: [],
      };
    }
  }

  return {
    attachParentId: detail.defaultAttachParentPersonId ?? NO_PARENT_VALUE,
    attachRelationKind: 'biological_parent',
    decisions,
  };
}

export function getMemberDecision(
  session: CensusReviewSessionState,
  memberKey: string,
): MemberDecisionState {
  return session.decisions[memberKey] ?? DEFAULT_MEMBER_DECISION;
}

export function censusReviewSessionReducer(
  state: CensusReviewSessionState,
  action: CensusReviewSessionAction,
): CensusReviewSessionState {
  switch (action.type) {
    case 'init':
      return initCensusReviewSession(action.detail);

    case 'set_attach_parent':
      return {
        ...state,
        attachParentId: action.attachParentId,
      };

    case 'set_attach_relation_kind':
      return {
        ...state,
        attachRelationKind: action.attachRelationKind,
      };

    case 'set_member_action': {
      const existing = state.decisions[action.memberKey] ?? DEFAULT_MEMBER_DECISION;
      if (action.action === 'merge') {
        const nextTargetId =
          existing.targetPersonId ?? action.fallbackTargetPersonId ?? null;
        const targetChanged = nextTargetId !== existing.targetPersonId;
        return {
          ...state,
          decisions: {
            ...state.decisions,
            [action.memberKey]: {
              action: 'merge',
              targetPersonId: nextTargetId,
              overrideFields: targetChanged ? [] : existing.overrideFields,
            },
          },
        };
      }
      return {
        ...state,
        decisions: {
          ...state.decisions,
          [action.memberKey]: {
            ...existing,
            action: action.action,
          },
        },
      };
    }

    case 'select_merge_target': {
      const existing = state.decisions[action.memberKey] ?? DEFAULT_MEMBER_DECISION;
      const targetChanged = action.targetPersonId !== existing.targetPersonId;
      return {
        ...state,
        decisions: {
          ...state.decisions,
          [action.memberKey]: {
            action: 'merge',
            targetPersonId: action.targetPersonId,
            overrideFields: targetChanged ? [] : existing.overrideFields,
          },
        },
      };
    }

    case 'toggle_override_field': {
      const existing = state.decisions[action.memberKey] ?? {
        action: 'merge' as const,
        targetPersonId: null,
        overrideFields: [],
      };
      const nextOverrides = action.checked
        ? Array.from(new Set([...existing.overrideFields, action.field]))
        : existing.overrideFields.filter((f) => f !== action.field);
      return {
        ...state,
        decisions: {
          ...state.decisions,
          [action.memberKey]: {
            ...existing,
            overrideFields: nextOverrides,
          },
        },
      };
    }
  }
}

export function computeMergeFieldDiffs(
  member: CensusReviewMemberDto,
  candidate: CensusDuplicateCandidate,
  overrideFields: readonly CensusMergeableField[],
): MergeFieldDiffRow[] {
  const rows: MergeFieldDiffRow[] = [];
  for (const def of MERGE_FIELD_DEFS) {
    const incoming = def.getIncoming(member);
    if (!incoming) continue;
    const existing = def.getExisting(candidate);
    const status: MergeFieldDiffStatus = !existing
      ? 'blank_fill'
      : existing === incoming
        ? 'same'
        : 'conflict';
    rows.push({
      field: def.field,
      label: def.label,
      incoming,
      existing,
      status,
      overrideChecked: overrideFields.includes(def.field),
    });
  }
  return rows;
}

export function buildApprovePayload(
  detail: CensusSubmissionDetailDto,
  session: CensusReviewSessionState,
): BuildApprovePayloadResult {
  const decisions = detail.members.map((member) => {
    const state = getMemberDecision(session, member.memberKey);
    return {
      memberKey: member.memberKey,
      role: member.role,
      action: state.action,
      targetPersonId: state.action === 'merge' ? state.targetPersonId : null,
      overrideFields: state.action === 'merge' ? [...state.overrideFields] : [],
    };
  });

  const skippedMain = decisions.find(
    (d) => d.role === 'main' && d.action === 'skip',
  );
  if (skippedMain) {
    return {
      ok: false,
      error: '主申报人不可跳过，请选择「新建族人」或「合并已有」',
    };
  }

  const missingTarget = decisions.find(
    (d) => d.action === 'merge' && !d.targetPersonId,
  );
  if (missingTarget) {
    return {
      ok: false,
      error: '请为选择「合并至已有族人」的成员指定合并目标',
    };
  }

  return {
    ok: true,
    payload: {
      attachParentPersonId:
        session.attachParentId === NO_PARENT_VALUE
          ? null
          : session.attachParentId,
      attachRelationKind: session.attachRelationKind,
      decisions: decisions.map(
        ({ memberKey, action, targetPersonId, overrideFields }) => ({
          memberKey,
          action,
          targetPersonId,
          overrideFields,
        }),
      ),
    },
  };
}
