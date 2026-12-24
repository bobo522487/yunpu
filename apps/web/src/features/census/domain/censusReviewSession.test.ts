import { describe, expect, it } from 'vitest';
import type {
  CensusDuplicateCandidate,
  CensusReviewMemberDto,
  CensusSubmissionDetailDto,
} from '@yunpu/shared';
import {
  buildApprovePayload,
  censusReviewSessionReducer,
  computeMergeFieldDiffs,
  getMemberDecision,
  initCensusReviewSession,
  NO_PARENT_VALUE,
} from './censusReviewSession';

function makeCandidate(
  overrides: Partial<CensusDuplicateCandidate> = {},
): CensusDuplicateCandidate {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    displayName: '张明远',
    sex: 'male',
    generationWord: '明',
    courtesyName: null,
    artName: null,
    isLiving: true,
    birthYear: 1988,
    deathYear: null,
    education: '本科',
    occupation: null,
    currentResidence: '杭州',
    biography: null,
    phoneMasked: '138****8888',
    idCardMasked: null,
    avatarAssetId: null,
    matchScore: 100,
    matchReasons: ['姓名+出生年一致'],
    ...overrides,
  };
}

function makeMember(
  overrides: Partial<CensusReviewMemberDto> = {},
): CensusReviewMemberDto {
  return {
    memberKey: 'main',
    role: 'main',
    roleLabel: '主申报人',
    displayName: '张明远',
    sex: 'male',
    generationWord: '明',
    courtesyName: '致远',
    artName: null,
    isLiving: true,
    birthDate: '1988年',
    deathDate: null,
    education: '硕士',
    occupation: '工程师',
    currentResidence: '杭州',
    biography: null,
    phone: '13800008888',
    phoneMasked: '138****8888',
    idCard: null,
    idCardMasked: null,
    avatarMediaId: null,
    avatarPreviewUrl: null,
    duplicateCandidates: [],
    ...overrides,
  };
}

function makeDetail(
  overrides: Partial<CensusSubmissionDetailDto> = {},
): CensusSubmissionDetailDto {
  return {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    projectId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    taskId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    taskTitle: '2026 春季采丁',
    lineageId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
    lineageName: '张氏总世系图',
    anchorPersonId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
    anchorPersonName: '张德厚',
    status: 'pending',
    relationToAnchor: 'child',
    relationNote: null,
    submitterPhone: '13800008888',
    submitterPhoneMasked: '138****8888',
    rejectReason: null,
    resolvedPersonMap: {},
    createdAt: '2026-12-12T00:00:00.000Z',
    reviewedAt: null,
    reviewedBy: null,
    updatedAt: '2026-12-12T00:00:00.000Z',
    defaultAttachParentPersonId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
    parentOptions: [
      {
        id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
        displayName: '张德厚',
        sex: 'male',
        generationWord: '德',
        birthYear: 1960,
      },
    ],
    members: [makeMember()],
    ...overrides,
  };
}

describe('censusReviewSession', () => {
  it('auto-selects merge when top duplicate score >= 100 and create otherwise', () => {
    const highMatch = makeCandidate({ id: 'cand-high', matchScore: 100 });
    const lowMatch = makeCandidate({ id: 'cand-low', matchScore: 80 });
    const detail = makeDetail({
      defaultAttachParentPersonId: null,
      members: [
        makeMember({ memberKey: 'main', duplicateCandidates: [highMatch] }),
        makeMember({
          memberKey: 'child_0',
          role: 'child',
          roleLabel: '子女 1',
          displayName: '张小远',
          duplicateCandidates: [lowMatch],
        }),
      ],
    });

    const session = initCensusReviewSession(detail);

    expect(session.attachParentId).toBe(NO_PARENT_VALUE);
    expect(session.attachRelationKind).toBe('biological_parent');
    expect(getMemberDecision(session, 'main')).toEqual({
      action: 'merge',
      targetPersonId: 'cand-high',
      overrideFields: [],
    });
    expect(getMemberDecision(session, 'child_0')).toEqual({
      action: 'create',
      targetPersonId: 'cand-low',
      overrideFields: [],
    });
  });

  it('clears overrideFields when switching merge targetPersonId via select_merge_target', () => {
    const detail = makeDetail({
      members: [
        makeMember({
          memberKey: 'main',
          duplicateCandidates: [
            makeCandidate({ id: 'cand-1', matchScore: 100 }),
            makeCandidate({ id: 'cand-2', matchScore: 95 }),
          ],
        }),
      ],
    });

    let session = initCensusReviewSession(detail);
    session = censusReviewSessionReducer(session, {
      type: 'toggle_override_field',
      memberKey: 'main',
      field: 'education',
      checked: true,
    });
    expect(getMemberDecision(session, 'main').overrideFields).toEqual([
      'education',
    ]);

    // Selecting the same target preserves overrideFields
    session = censusReviewSessionReducer(session, {
      type: 'select_merge_target',
      memberKey: 'main',
      targetPersonId: 'cand-1',
    });
    expect(getMemberDecision(session, 'main').overrideFields).toEqual([
      'education',
    ]);

    // Switching to another candidate clears stale overrideFields
    session = censusReviewSessionReducer(session, {
      type: 'select_merge_target',
      memberKey: 'main',
      targetPersonId: 'cand-2',
    });
    expect(getMemberDecision(session, 'main')).toEqual({
      action: 'merge',
      targetPersonId: 'cand-2',
      overrideFields: [],
    });
  });

  it('computes blank_fill, same, and conflict rows accurately in computeMergeFieldDiffs', () => {
    const member = makeMember({
      displayName: '张明远',
      courtesyName: '致远',
      education: '硕士',
      occupation: '工程师',
      currentResidence: '杭州',
      avatarMediaId: '99999999-9999-4999-8999-999999999999',
    });
    const candidate = makeCandidate({
      displayName: '张明远',
      courtesyName: null,
      education: '本科',
      occupation: null,
      currentResidence: '杭州',
      avatarAssetId: 'existing-avatar',
    });

    const rows = computeMergeFieldDiffs(member, candidate, ['education']);
    const byField = new Map(rows.map((r) => [r.field, r]));

    expect(byField.get('displayName')?.status).toBe('same');
    expect(byField.get('courtesyName')?.status).toBe('blank_fill');
    expect(byField.get('occupation')?.status).toBe('blank_fill');
    expect(byField.get('education')).toMatchObject({
      status: 'conflict',
      existing: '本科',
      incoming: '硕士',
      overrideChecked: true,
    });
    expect(byField.get('avatarMediaId')).toMatchObject({
      status: 'conflict',
      existing: '已有头像',
      incoming: '已上传暂存头像',
      overrideChecked: false,
    });
  });

  it('validates missing merge target and main-skip, and strips non-merge fields in buildApprovePayload', () => {
    const detail = makeDetail({
      members: [
        makeMember({ memberKey: 'main', role: 'main' }),
        makeMember({ memberKey: 'spouse', role: 'spouse', roleLabel: '配偶' }),
      ],
    });

    let session = initCensusReviewSession(detail);
    // Switching main to merge without any candidate or fallback triggers error
    session = censusReviewSessionReducer(session, {
      type: 'set_member_action',
      memberKey: 'main',
      action: 'merge',
      fallbackTargetPersonId: null,
    });
    expect(buildApprovePayload(detail, session)).toEqual({
      ok: false,
      error: '请为选择「合并至已有族人」的成员指定合并目标',
    });

    // Main member cannot be skipped
    session = censusReviewSessionReducer(session, {
      type: 'set_member_action',
      memberKey: 'main',
      action: 'skip',
    });
    expect(buildApprovePayload(detail, session)).toEqual({
      ok: false,
      error: '主申报人不可跳过，请选择「新建族人」或「合并已有」',
    });

    // Valid payload: main merged with override, spouse skipped (fields stripped), parent cleared
    session = censusReviewSessionReducer(session, {
      type: 'select_merge_target',
      memberKey: 'main',
      targetPersonId: 'person-target-1',
    });
    session = censusReviewSessionReducer(session, {
      type: 'toggle_override_field',
      memberKey: 'main',
      field: 'education',
      checked: true,
    });
    session = censusReviewSessionReducer(session, {
      type: 'select_merge_target',
      memberKey: 'spouse',
      targetPersonId: 'person-spouse-1',
    });
    session = censusReviewSessionReducer(session, {
      type: 'set_member_action',
      memberKey: 'spouse',
      action: 'skip',
    });
    session = censusReviewSessionReducer(session, {
      type: 'set_attach_parent',
      attachParentId: NO_PARENT_VALUE,
    });
    session = censusReviewSessionReducer(session, {
      type: 'set_attach_relation_kind',
      attachRelationKind: 'adoptive_parent',
    });

    const built = buildApprovePayload(detail, session);
    expect(built).toEqual({
      ok: true,
      payload: {
        attachParentPersonId: null,
        attachRelationKind: 'adoptive_parent',
        decisions: [
          {
            memberKey: 'main',
            action: 'merge',
            targetPersonId: 'person-target-1',
            overrideFields: ['education'],
          },
          {
            memberKey: 'spouse',
            action: 'skip',
            targetPersonId: null,
            overrideFields: [],
          },
        ],
      },
    });
  });
});
