import { describe, expect, it } from 'vitest';
import { diffTreeDirectoryMoves } from './treePersistence';
import type { TreeItem } from './types';

describe('TreeItem rename regression guard & book folder persistence', () => {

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
