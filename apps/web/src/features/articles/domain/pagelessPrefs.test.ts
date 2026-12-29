import { describe, expect, it } from 'vitest';
import {
  LEGACY_FULL_WIDTH_KEY,
  PAGELESS_BACKGROUND_OPTIONS,
  PAGELESS_BG_KEY,
  PAGELESS_WIDTH_KEY,
  PAGELESS_WIDTH_OPTIONS,
  loadPagelessBackground,
  loadPagelessWidth,
  savePagelessBackground,
  savePagelessWidth,
} from './pagelessPrefs';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    dump: () => Object.fromEntries(map.entries()),
  };
}

describe('pagelessPrefs (ADR-0219)', () => {
  it('exposes three Google Docs style background presets and three width presets', () => {
    expect(PAGELESS_BACKGROUND_OPTIONS.map((o) => o.id)).toEqual([
      'white',
      'rice',
      'mist',
    ]);
    expect(PAGELESS_WIDTH_OPTIONS.map((o) => o.id)).toEqual([
      'standard',
      'wide',
      'full',
    ]);
  });

  it('defaults to white background and standard width when storage is empty', () => {
    const storage = createMemoryStorage();
    expect(loadPagelessBackground(storage)).toBe('white');
    expect(loadPagelessWidth(storage)).toBe('standard');
  });

  it('migrates legacy fullWidth=1 flag to full width when new key is absent', () => {
    const storage = createMemoryStorage({ [LEGACY_FULL_WIDTH_KEY]: '1' });
    expect(loadPagelessWidth(storage)).toBe('full');
  });

  it('persists background and width preferences cleanly and keeps legacy flag in sync', () => {
    const storage = createMemoryStorage();
    savePagelessBackground(storage, 'rice');
    savePagelessWidth(storage, 'wide');
    expect(loadPagelessBackground(storage)).toBe('rice');
    expect(loadPagelessWidth(storage)).toBe('wide');
    expect(storage.dump()).toEqual({
      [PAGELESS_BG_KEY]: 'rice',
      [PAGELESS_WIDTH_KEY]: 'wide',
      [LEGACY_FULL_WIDTH_KEY]: '0',
    });

    savePagelessWidth(storage, 'full');
    expect(storage.dump()[LEGACY_FULL_WIDTH_KEY]).toBe('1');
  });

  it('falls back safely on invalid stored values or throwing storage', () => {
    const invalidStorage = createMemoryStorage({
      [PAGELESS_BG_KEY]: 'neon-pink',
      [PAGELESS_WIDTH_KEY]: 'ultra',
    });
    expect(loadPagelessBackground(invalidStorage)).toBe('white');
    expect(loadPagelessWidth(invalidStorage)).toBe('standard');

    const brokenStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(loadPagelessBackground(brokenStorage)).toBe('white');
    expect(loadPagelessWidth(brokenStorage)).toBe('standard');
    expect(() => savePagelessBackground(brokenStorage, 'mist')).not.toThrow();
    expect(() => savePagelessWidth(brokenStorage, 'wide')).not.toThrow();
  });
});
