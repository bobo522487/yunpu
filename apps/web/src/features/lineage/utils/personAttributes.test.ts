import assert from 'node:assert/strict';
import { describe, test } from 'vitest';
import { PERSON_ADDRESS_KINDS, PERSON_ATTRIBUTE_KINDS } from '@yunpu/shared';
import {
  ADDRESS_KIND_LABELS,
  ATTRIBUTE_KIND_LABELS,
  buildAttributeTypeGroups,
  resolveAttributeDisplayLabel,
} from './personAttributes.ts';

describe('personAttributes — 4 语义分组词表、地址词表与展示标签（ADR-0053 / ADR-0054）', () => {
  test('完整模式下包含 4 个语义分组且覆盖别名、地址及全部 11 种属性枚举', () => {
    const groups = buildAttributeTypeGroups({ mode: 'create', allowExtended: true });
    assert.deepEqual(
      groups.map((g) => g.label),
      ['身份', '联系', '背景', '其他']
    );

    const allValues = groups.flatMap((g) => g.options.map((o) => o.value));
    assert.equal(allValues.includes('__alias__'), true);
    assert.equal(allValues.includes('__address__'), true);

    for (const kind of PERSON_ATTRIBUTE_KINDS) {
      assert.equal(
        allValues.includes(kind),
        true,
        `缺少属性枚举值: ${kind}`
      );
      assert.ok(ATTRIBUTE_KIND_LABELS[kind]);
    }

    for (const addrKind of PERSON_ADDRESS_KINDS) {
      assert.ok(ADDRESS_KIND_LABELS[addrKind], `缺少地址枚举标签: ${addrKind}`);
    }
  });

  test('无项目上下文模式（allowExtended: false）仅提供别名入口', () => {
    const groups = buildAttributeTypeGroups({ mode: 'create', allowExtended: false });
    assert.deepEqual(
      groups.flatMap((g) => g.options.map((o) => o.value)),
      ['__alias__']
    );
  });

  test('resolveAttributeDisplayLabel 优先展示自定义名称，否则回退标准标签', () => {
    assert.equal(resolveAttributeDisplayLabel('custom', '字号'), '字号');
    assert.equal(resolveAttributeDisplayLabel('custom', '  '), '其他');
    assert.equal(resolveAttributeDisplayLabel('id_card', null), '身份证');
    assert.equal(resolveAttributeDisplayLabel('phone', '工作手机'), '工作手机');
  });
});
