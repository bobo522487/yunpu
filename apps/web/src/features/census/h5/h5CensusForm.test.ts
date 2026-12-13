import { describe, expect, it } from 'vitest';
import {
  buildHouseholdPayloadFromDraft,
  createEmptyHouseholdDraft,
  createEmptyMemberDraft,
  submissionToHouseholdDraft,
} from './h5CensusForm';

describe('h5CensusForm', () => {
  it('rejects submission when main person displayName is blank', () => {
    const draft = createEmptyHouseholdDraft();
    const res = buildHouseholdPayloadFromDraft(draft, { collectIdCard: false });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toContain('姓名');
    }
  });

  it('normalizes optional fields and strips idCard when task disables collectIdCard', () => {
    const draft = createEmptyHouseholdDraft();
    draft.submitterPhone = ' 13800138000 ';
    draft.relationToAnchor = 'child';
    draft.relationNote = ' 长子一支 ';
    draft.mainPerson.displayName = ' 张翠山 ';
    draft.mainPerson.sex = 'male';
    draft.mainPerson.birthDate = ' 1988-05-01 ';
    draft.mainPerson.idCard = ' 520322198805011234 ';
    draft.spouse = {
      ...createEmptyMemberDraft('female'),
      displayName: ' 殷素素 ',
      idCard: '520322199001011234',
    };
    draft.children = [
      {
        ...createEmptyMemberDraft('male'),
        displayName: ' 张无忌 ',
      },
    ];

    const resNoId = buildHouseholdPayloadFromDraft(draft, { collectIdCard: false });
    expect(resNoId.ok).toBe(true);
    if (resNoId.ok) {
      expect(resNoId.submitterPhone).toBe('13800138000');
      expect(resNoId.household.mainPerson.displayName).toBe('张翠山');
      expect(resNoId.household.mainPerson.idCard).toBeNull();
      expect(resNoId.household.spouse?.displayName).toBe('殷素素');
      expect(resNoId.household.spouse?.idCard).toBeNull();
      expect(resNoId.household.children).toHaveLength(1);
      expect(resNoId.household.children[0]?.displayName).toBe('张无忌');
    }

    const resWithId = buildHouseholdPayloadFromDraft(draft, { collectIdCard: true });
    expect(resWithId.ok).toBe(true);
    if (resWithId.ok) {
      expect(resWithId.household.mainPerson.idCard).toBe('520322198805011234');
      expect(resWithId.household.spouse?.idCard).toBe('520322199001011234');
    }
  });

  it('hydrates an editable draft from an existing submission', () => {
    const draft = submissionToHouseholdDraft({
      id: '00000000-0000-4000-8000-000000000001',
      taskId: '00000000-0000-4000-8000-000000000002',
      taskCode: 'ABC12345',
      taskTitle: '测试任务',
      taskAccepting: true,
      familyName: '清河张氏',
      hallName: '百忍堂',
      lineageName: '主脉',
      anchorPersonName: '张三丰',
      status: 'rejected',
      rejectReason: '出生年份有误',
      submitterPhone: '13800138000',
      submitterPhoneMasked: '138****8000',
      memberCount: 2,
      collectIdCard: false,
      canEdit: true,
      canWithdraw: true,
      isLockedReadOnly: false,
      reviewedAt: null,
      createdAt: '2026-12-13T00:00:00.000Z',
      updatedAt: '2026-12-13T00:00:00.000Z',
      household: {
        relationToAnchor: 'grandchild',
        relationNote: '二房',
        mainPerson: {
          displayName: '张无忌',
          sex: 'male',
          isLiving: true,
          birthDate: '1995-03-02',
        },
        spouse: {
          displayName: '赵敏',
          sex: 'female',
          isLiving: true,
        },
        children: [],
      },
    });

    expect(draft.submitterPhone).toBe('13800138000');
    expect(draft.relationToAnchor).toBe('grandchild');
    expect(draft.mainPerson.displayName).toBe('张无忌');
    expect(draft.spouse?.displayName).toBe('赵敏');
    expect(draft.children).toEqual([]);
  });
});
