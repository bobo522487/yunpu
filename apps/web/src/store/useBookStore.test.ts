import { beforeEach, describe, expect, it } from 'vitest';
import { useBookStore } from './useBookStore';

describe('useBookStore book save state', () => {
  beforeEach(() => {
    useBookStore.setState({ bookSaveByKey: {} });
  });

  it('transitions idle -> saving -> saved with a clock timestamp', () => {
    const key = 'p1::b1';
    useBookStore.getState().beginBookSave(key);
    expect(useBookStore.getState().bookSaveByKey[key]).toMatchObject({
      status: 'saving',
      pending: 1,
    });
    useBookStore.getState().finishBookSave(key);
    const saved = useBookStore.getState().bookSaveByKey[key];
    expect(saved?.status).toBe('saved');
    expect(saved?.pending).toBe(0);
    expect(saved?.savedAt).toMatch(/^\d{2}:\d{2}$/);
  });

  it('tracks queued saves and records failure with retryable error message', () => {
    const key = 'p1::b1';
    useBookStore.getState().beginBookSave(key);
    useBookStore.getState().beginBookSave(key);
    useBookStore.getState().finishBookSave(key);
    expect(useBookStore.getState().bookSaveByKey[key]).toMatchObject({
      status: 'saving',
      pending: 1,
    });
    useBookStore.getState().finishBookSave(key, '网络中断');
    expect(useBookStore.getState().bookSaveByKey[key]).toMatchObject({
      status: 'error',
      pending: 0,
      error: '网络中断',
    });
    useBookStore.getState().beginBookSave(key);
    expect(useBookStore.getState().bookSaveByKey[key]).toMatchObject({
      status: 'saving',
      pending: 1,
    });
    expect(useBookStore.getState().bookSaveByKey[key]?.error).toBeUndefined();
  });
});
