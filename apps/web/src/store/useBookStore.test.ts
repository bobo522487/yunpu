import { beforeEach, describe, expect, it } from 'vitest';
import { useBookStore } from './useBookStore';

describe('useBookStore pure UI state', () => {
  beforeEach(() => {
    useBookStore.setState({
      selectedBookIdByProject: {},
      collapsedFoldersByProject: {},
    });
  });

  it('tracks selected book per project without persistence state', () => {
    useBookStore.getState().selectBook('p1', 'b1');
    useBookStore.getState().selectBook('p2', 'b2');
    expect(useBookStore.getState().selectedBookIdByProject).toEqual({
      p1: 'b1',
      p2: 'b2',
    });
    expect('bookSaveByKey' in useBookStore.getState()).toBe(false);
  });

  it('tracks collapsed folders per project', () => {
    useBookStore.getState().setFolderCollapsed('p1', 'f1', true);
    useBookStore.getState().setFolderCollapsed('p1', 'f2', false);
    expect(useBookStore.getState().collapsedFoldersByProject.p1).toEqual({
      f1: true,
      f2: false,
    });

    useBookStore.getState().setCollapsedFolders('p1', { f3: true });
    expect(useBookStore.getState().collapsedFoldersByProject.p1).toEqual({
      f3: true,
    });
  });
});
