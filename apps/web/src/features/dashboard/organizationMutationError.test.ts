import assert from 'node:assert/strict';
import { describe, test } from 'vitest';
import { classifyOrganizationMutationError } from './organizationMutationError.ts';

describe('classifyOrganizationMutationError', () => {
  test('VERSION_CONFLICT 被归类为版本冲突并透传调用点的刷新指引', () => {
    assert.deepEqual(
      classifyOrganizationMutationError(
        'VERSION_CONFLICT',
        '项目已被他人修改，请刷新后重试',
      ),
      { kind: 'version_conflict', message: '项目已被他人修改，请刷新后重试' },
    );
  });

  test('其它 409 语义（所有者退出、归档写入）与无错误码都归类为普通冲突', () => {
    for (const code of ['CONFLICT', 'INTERNAL', undefined]) {
      assert.deepEqual(
        classifyOrganizationMutationError(code, '请先转移所有权再退出组织'),
        { kind: 'conflict', message: '请先转移所有权再退出组织' },
      );
    }
  });
});
