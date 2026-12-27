import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { diffTreeDirectoryMoves } from './treePersistence';
import type { TreeItem } from './types';

describe('TreeItem rename regression guard & book folder persistence', () => {
  it('TreeItem startEditing sets isEditing(true) and never recurses onto itself', () => {
    const filePath = path.resolve(
      import.meta.dirname,
      './components/TreeItem.tsx',
    );
    const source = fs.readFileSync(filePath, 'utf-8');
    const match = source.match(/const startEditing\s*=\s*\(\)\s*=>\s*\{[\s\S]*?\};/);
    expect(match).not.toBeNull();
    const body = match?.[0] ?? '';
    expect(body).toContain('setIsEditing(true)');
    // Ensure startEditing does not recursively call itself inside its own body.
    const inner = body.slice(body.indexOf('{') + 1);
    expect(inner).not.toMatch(/\bstartEditing\s*\(/);
    // Menu-triggered rename must wait for Radix DropdownMenu onCloseAutoFocus instead of racing with requestAnimationFrame
    expect(source).toMatch(/onCloseAutoFocus=\{\(e\) => \{[\s\S]*?e\.preventDefault\(\);[\s\S]*?startEditing\(\);/);
  });

  it('computes folder reorder and book move into folder cleanly', () => {
    const foldersById = new Map([
      ['f1', { id: 'f1', seq: 0 }],
      ['f2', { id: 'f2', seq: 1 }],
    ]);
    const booksById = new Map([
      ['b1', { id: 'b1', folderId: null, seq: 0, version: 2 }],
    ]);

    const nextItems: TreeItem[] = [
      { id: 'f2', type: 'folder', data: { name: '宗谱' }, children: [] },
      {
        id: 'f1',
        type: 'folder',
        data: { name: '房谱' },
        children: [{ id: 'b1', type: 'book', data: { name: '第一卷' }, children: [] }],
      },
    ];

    const { folderSeqUpdates, leafMoveUpdates } = diffTreeDirectoryMoves(
      nextItems,
      foldersById,
      booksById,
    );

    expect(folderSeqUpdates).toEqual([
      { id: 'f2', seq: 0 },
      { id: 'f1', seq: 1 },
    ]);
    expect(leafMoveUpdates).toEqual([
      { id: 'b1', folderId: 'f1', seq: 0, version: 2 },
    ]);
  });
});
