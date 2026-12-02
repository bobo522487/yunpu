import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('UnionNode 几何汇流点连线连续性回归守护', () => {
  it('union-top 与 union-children-out 锚点必须重合于同一中心点（top: 50%），避免竖干线与子女总线之间出现断口', () => {
    const unionPath = path.resolve(import.meta.dirname, 'UnionNode.tsx');
    const src = readFileSync(unionPath, 'utf8');

    const topHandleBlock = src.slice(
      src.indexOf('id="union-top"'),
      src.indexOf('id="union-children-out"')
    );
    expect(topHandleBlock).toContain("top: '50%'");
    expect(topHandleBlock).not.toMatch(/top:\s*0\b/);
  });
});
