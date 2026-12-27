import assert from 'node:assert/strict';
import { test } from 'vitest';
import { filterSlashCommands, SLASH_COMMANDS } from './slashCommands.ts';

test('斜杠命令按标题、分组和关键字过滤', () => {
  assert.equal(filterSlashCommands('夹注')[0]?.id, 'interlinear');
  assert.equal(filterSlashCommands('表格')[0]?.id, 'table');
  assert.equal(filterSlashCommands('图片')[0]?.id, 'imageLibrary');
  assert.equal(filterSlashCommands('族人')[0]?.id, 'personMention');
  assert.ok(filterSlashCommands('').length >= 10);
  assert.deepEqual(
    Array.from(new Set(SLASH_COMMANDS.map((c) => c.group))),
    ['标题', '列表', '谱文块'],
  );
});