import assert from 'node:assert/strict';
import { describe, test } from 'vitest';
import { PERSON_ATTRIBUTE_KINDS } from '@yunpu/shared';
import {
  ATTRIBUTE_KIND_LABELS,
  buildAttributeTypeGroups,
  resolveAttributeDisplayLabel,
} from './personAttributes.ts';

describe('personAttributes — 4 语义分组词表与展示标签（ADR-0053）', () => {
  test('新建态包含 4 个语义分组且覆盖别名、地址及全部 11 种属性枚举', () => {
    const groups = buildAttributeTypeGroups({ mode: 'create' });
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
  });

  test('编辑态不包含别名与地址切换项，仍保留全部 11 种属性枚举', () => {
    const groups = buildAttributeTypeGroups({ mode: 'edit' });
    const allValues = groups.flatMap((g) => g.options.map((o) => o.value));
    assert.equal(allValues.includes('__alias__'), false);
    assert.equal(allValues.includes('__address__'), false);
    assert.equal(allValues.length, PERSON_ATTRIBUTE_KINDS.length);
  });

  test('resolveAttributeDisplayLabel 优先展示自定义名称，否则回退标准标签', () => {
    assert.equal(resolveAttributeDisplayLabel('custom', '字号'), '字号');
    assert.equal(resolveAttributeDisplayLabel('custom', '  '), '其他');
    assert.equal(resolveAttributeDisplayLabel('id_card', null), '身份证');
    assert.equal(resolveAttributeDisplayLabel('phone', '工作手机'), '工作手机');
  });
});
