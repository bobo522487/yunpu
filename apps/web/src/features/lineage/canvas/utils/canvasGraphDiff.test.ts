import { describe, expect, it } from 'vitest';
import {
  buildLineageGraphIndex,
  type IndexRelation,
} from '../../domain/lineageGraphIndex';
import type { PersonRecord } from '../../types';
import { patchFlowNodesAttributes } from './canvasGraphDiff';
import { buildHorizontalGenealogyGraph } from './horizontalLayoutBuilder';

function makePerson(
  overrides: Partial<PersonRecord> & { id: string }
): PersonRecord {
  return {
    branchId: 'branch-1',
    name: '测试',
    surname: '张',
    gender: 'male',
    status: 'living',
    generation: 1,
    ...overrides,
  };
}

function rel(
  id: string,
  fromPersonId: string,
  toPersonId: string,
  kind: 'biological_parent' | 'spouse'
): IndexRelation {
  return {
    id,
    fromPersonId,
    toPersonId,
    kind,
    isPrimary: kind === 'biological_parent',
    fromRoleLabel: null,
    toRoleLabel: null,
    sortOrder: 0,
  };
}

describe('patchFlowNodesAttributes', () => {
  it('横向视图下就地刷新 horizontalPerson 节点的姓名、头像、选中态与排行徽章', () => {
    const p1 = makePerson({ id: 'p-1', name: '三丰', generation: 1 });
    const p2 = makePerson({ id: 'p-2', name: '远桥', generation: 2 });
    const graphIndex = buildLineageGraphIndex({
      persons: [{ id: p1.id }, { id: p2.id }],
      relations: [rel('r-c1', p1.id, p2.id, 'biological_parent')],
    });

    const initial = buildHorizontalGenealogyGraph([p1, p2], {
      graphIndex,
      clanSurname: '张',
    });

    const updatedP1: PersonRecord = {
      ...p1,
      name: '君宝',
      avatarUrl: 'https://example.com/avatar.png',
      relationTitle: '太祖',
    };

    const patched = patchFlowNodesAttributes(initial.nodes, {
      persons: [updatedP1, p2],
      graphIndex,
      selectedPersonId: p1.id,
      clanSurname: '张',
    });

    expect(patched).not.toBe(initial.nodes);
    const patchedP1 = patched.find((n) => n.id === 'p-1');
    expect(patchedP1?.type).toBe('horizontalPerson');
    if (patchedP1?.type === 'horizontalPerson') {
      expect(patchedP1.data.person.name).toBe('君宝');
      expect(patchedP1.data.person.avatarUrl).toBe(
        'https://example.com/avatar.png'
      );
      expect(patchedP1.data.isSelected).toBe(true);
      expect(patchedP1.data.rankBadge).toBe('太祖');
    }
  });
});
