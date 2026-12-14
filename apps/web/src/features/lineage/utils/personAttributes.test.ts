import assert from 'node:assert/strict';
import { describe, test } from 'vitest';
import { PERSON_ATTRIBUTE_KINDS } from '@yunpu/shared';
import {
  ATTRIBUTE_KIND_LABELS,
  buildAttributeTypeGroups,
  resolveAttributeDisplayLabel,
} from './personAttributes.ts';

describe('personAttributes — 7 项人物属性词表与展示标签（ADR-0086）', () => {
  test('包含 3 个语义分组且完整覆盖全部 7 种属性枚举（不含别称与独立地址）', () => {
    const groups = buildAttributeTypeGroups();
    assert.deepEqual(
      groups.map((g) => g.label),
      ['背景', '联系', '其他'],
    );

    const allValues = groups.flatMap((g) => g.options.map((o) => o.value));
    assert.equal(allValues.length, PERSON_ATTRIBUTE_KINDS.length);

    for (const kind of PERSON_ATTRIBUTE_KINDS) {
      assert.equal(
        allValues.includes(kind),
        true,
        `缺少属性枚举值: ${kind}`,
      );
      assert.ok(ATTRIBUTE_KIND_LABELS[kind]);
    }
  });

  test('resolveAttributeDisplayLabel 优先展示自定义名称，否则回退标准标签', () => {
    assert.equal(resolveAttributeDisplayLabel('custom', '血型'), '血型');
    assert.equal(resolveAttributeDisplayLabel('custom', '  '), '其他');
    assert.equal(resolveAttributeDisplayLabel('address', null), '地址');
    assert.equal(resolveAttributeDisplayLabel('phone', '工作手机'), '工作手机');
  });
});
