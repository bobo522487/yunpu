import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('GenealogyCanvas drag lock & reset view layout recovery', () => {
  const src = readFileSync(
    resolve(import.meta.dirname, 'GenealogyCanvas.tsx'),
    'utf8',
  );

  it('disables free node dragging on ReactFlow so person cards stay aligned with generation ruler', () => {
    expect(src).toContain('nodesDraggable={false}');
  });

  it('forces a full layout rebuild when resetNonce increments even if topologySignature is unchanged', () => {
    expect(src).toContain('prevResetNonceRef.current !== resetNonce');
    expect(src).toContain('prevResetNonceRef.current = resetNonce;');
    expect(src).toContain('const next = latestBuildRef.current();');
  });
});
