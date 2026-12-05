import assert from 'node:assert/strict';
import { describe, test } from 'vitest';
import { classifyFamilyMutationError } from './familyMutationError.ts';

describe('classifyFamilyMutationError', () => {
  test('VERSION_CONFLICT 被归类为版本冲突并透传调用点的刷新指引', () => {
    assert.deepEqual(
      classifyFamilyMutationError(
        'VERSION_CONFLICT',
        '项目已被他人修改，请刷新后重试',
      ),
      { kind: 'version_conflict', message: '项目已被他人修改，请刷新后重试' },
    );
  });

  test('其它 409 语义（所有者保护等）与无错误码都归类为普通冲突', () => {
    for (const code of ['CONFLICT', 'INTERNAL', undefined]) {
      assert.deepEqual(
        classifyFamilyMutationError(code, '请先转移所有权再退出家族'),
        { kind: 'conflict', message: '请先转移所有权再退出家族' },
      );
    }
  });
});