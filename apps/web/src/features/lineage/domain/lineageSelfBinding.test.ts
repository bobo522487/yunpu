import { describe, expect, it } from 'vitest';
import { buildLineageGraphIndex } from './lineageGraphIndex';
import {
  buildKinshipPersonsMap,
  canBindPersonAsSelf,
  canLocateSelfInLineage,
  makeSuggestionDismissKey,
  resolveSelectedKinshipTitle,
  resolveSelfBindingPlan,
  shouldShowSelfBindingSuggestion,
} from './lineageSelfBinding';

describe('lineageSelfBinding 纯领域规则', () => {
  it('resolveSelfBindingPlan: 缺失项目或已绑定时一律阻断', () => {
    expect(
      resolveSelfBindingPlan({
        projectId: '',
        myBoundPerson: null,
        canDirectBind: true,
        targetPerson: { id: 'p-1', displayName: '张三' },
        suggestedBindPerson: null,
        accountPhone: '13800138000',
      }),
    ).toEqual({ kind: 'blocked' });

    expect(
      resolveSelfBindingPlan({
        projectId: 'proj-1',
        myBoundPerson: { personId: 'p-existing', lineageId: 'lin-1' },
        canDirectBind: true,
        targetPerson: { id: 'p-2', displayName: '李四' },
        suggestedBindPerson: null,
        accountPhone: '13800138000',
      }),
    ).toEqual({ kind: 'blocked' });
  });

  it('resolveSelfBindingPlan: 有直绑权限走 direct，无直绑权限按预留手机号匹配走 sms', () => {
    expect(
      resolveSelfBindingPlan({
        projectId: 'proj-1',
        myBoundPerson: null,
        canDirectBind: true,
        targetPerson: { id: 'p-1', displayName: '张三' },
        suggestedBindPerson: null,
        accountPhone: null,
      }),
    ).toEqual({
      kind: 'direct',
      personId: 'p-1',
      displayName: '张三',
    });

    expect(
      resolveSelfBindingPlan({
        projectId: 'proj-1',
        myBoundPerson: null,
        canDirectBind: false,
        targetPerson: { id: 'p-1', displayName: '张三' },
        suggestedBindPerson: { personId: 'p-1', displayName: '张三' },
        accountPhone: '13800138000',
      }),
    ).toEqual({
      kind: 'sms',
      target: {
        personId: 'p-1',
        displayName: '张三',
        usesAccountPhone: true,
      },
    });

    expect(
      resolveSelfBindingPlan({
        projectId: 'proj-1',
        myBoundPerson: null,
        canDirectBind: false,
        targetPerson: { id: 'p-2', displayName: '李四' },
        suggestedBindPerson: { personId: 'p-1', displayName: '张三' },
        accountPhone: '13800138000',
      }),
    ).toEqual({
      kind: 'sms',
      target: {
        personId: 'p-2',
        displayName: '李四',
        usesAccountPhone: false,
      },
    });
  });

  it('canBindPersonAsSelf: 仅当未绑定本人、非本人节点且在世时允许绑定', () => {
    expect(
      canBindPersonAsSelf({
        hasSelfBinding: false,
        isSelfBound: false,
        isLiving: true,
      }),
    ).toBe(true);
    expect(
      canBindPersonAsSelf({
        hasSelfBinding: true,
        isSelfBound: false,
        isLiving: true,
      }),
    ).toBe(false);
    expect(
      canBindPersonAsSelf({
        hasSelfBinding: false,
        isSelfBound: true,
        isLiving: true,
      }),
    ).toBe(false);
    expect(
      canBindPersonAsSelf({
        hasSelfBinding: false,
        isSelfBound: false,
        isLiving: false,
      }),
    ).toBe(false);
  });

  it('shouldShowSelfBindingSuggestion: 遵循绑定态与单次关闭键控制', () => {
    const suggested = { personId: 'p-1', displayName: '张三' };
    expect(
      shouldShowSelfBindingSuggestion({
        projectId: 'proj-1',
        myBoundPerson: null,
        suggestedBindPerson: suggested,
        dismissedSuggestionKey: null,
      }),
    ).toBe(true);

    expect(
      shouldShowSelfBindingSuggestion({
        projectId: 'proj-1',
        myBoundPerson: null,
        suggestedBindPerson: suggested,
        dismissedSuggestionKey: makeSuggestionDismissKey('proj-1', 'p-1'),
      }),
    ).toBe(false);

    expect(
      shouldShowSelfBindingSuggestion({
        projectId: 'proj-1',
        myBoundPerson: { personId: 'p-1', lineageId: 'lin-1' },
        suggestedBindPerson: suggested,
        dismissedSuggestionKey: null,
      }),
    ).toBe(false);
  });

  it('resolveSelectedKinshipTitle: 正确派生父子亲属称谓，未绑定时返回 null', () => {
    const graphIndex = buildLineageGraphIndex({
      persons: [{ id: 'p-father' }, { id: 'p-son' }],
      projections: [
        { personId: 'p-father', primaryPath: '0', generation: 0 },
        { personId: 'p-son', primaryPath: '0.0', generation: 1 },
      ],
      relations: [
        {
          id: 'rel-1',
          fromPersonId: 'p-father',
          toPersonId: 'p-son',
          kind: 'biological_parent',
          isPrimary: true,
          fromRoleLabel: '父',
          toRoleLabel: '子',
          sortOrder: 0,
        },
      ],
    });
    const kinshipPersonsById = buildKinshipPersonsMap([
      { id: 'p-father', sex: 'male', birthYear: 1960 },
      { id: 'p-son', sex: 'male', birthYear: 1990 },
    ]);

    expect(
      resolveSelectedKinshipTitle({
        myBoundPersonId: null,
        selectedPersonId: 'p-father',
        graphIndex,
        kinshipPersonsById,
      }),
    ).toBeNull();

    expect(
      resolveSelectedKinshipTitle({
        myBoundPersonId: 'p-son',
        selectedPersonId: 'p-father',
        graphIndex,
        kinshipPersonsById,
      }),
    ).toBe('父亲');

    expect(
      resolveSelectedKinshipTitle({
        myBoundPersonId: 'p-father',
        selectedPersonId: 'p-son',
        graphIndex,
        kinshipPersonsById,
      }),
    ).toBe('儿子');
  });

  it('canLocateSelfInLineage: 仅当已绑定本人属于当前谱系时返回 true', () => {
    expect(
      canLocateSelfInLineage({
        myBoundPerson: { personId: 'p-1', lineageId: 'lin-1' },
        currentLineageId: 'lin-1',
      }),
    ).toBe(true);

    expect(
      canLocateSelfInLineage({
        myBoundPerson: { personId: 'p-1', lineageId: 'lin-1' },
        currentLineageId: 'lin-2',
      }),
    ).toBe(false);

    expect(
      canLocateSelfInLineage({
        myBoundPerson: null,
        currentLineageId: 'lin-1',
      }),
    ).toBe(false);

    expect(
      canLocateSelfInLineage({
        myBoundPerson: { personId: 'p-1', lineageId: 'lin-1' },
        currentLineageId: '',
      }),
    ).toBe(false);
  });
});
