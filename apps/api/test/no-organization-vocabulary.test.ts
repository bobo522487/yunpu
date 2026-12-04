import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { expect, test } from 'vitest';

const root = process.cwd();

/**
 * ADR-0078 已把组织层从数据模型、路由与权限中删除。
 * 这里守住词汇边界：源码与默认测试里只允许出现明确标注 ADR-0078 的历史注释。
 */
const scannedDirs = [
  'apps/api/src',
  'apps/web/src',
  'packages/shared/src',
  'tests/auth',
  'apps/api/test',
];
const scannedExts = new Set(['.ts', '.tsx']);
const historicalComment = /ADR-0078/;

function* walk(dir: string): Generator<string> {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      yield* walk(path);
    } else if (scannedExts.has(entry.slice(entry.lastIndexOf('.')))) {
      yield path;
    }
  }
}

test('ADR-0078 之后，源码与默认测试不再出现 organization 词汇', () => {
  const offenders: string[] = [];

  for (const dir of scannedDirs) {
    for (const file of walk(join(root, dir))) {
      if (file.endsWith('no-organization-vocabulary.test.ts')) continue;

      for (const [index, line] of readFileSync(file, 'utf8').split('\n').entries()) {
        if (!/organization/i.test(line)) continue;
        if (historicalComment.test(line)) continue;
        offenders.push(`${relative(root, file)}:${index + 1}: ${line.trim()}`);
      }
    }
  }

  expect(offenders).toEqual([]);
});