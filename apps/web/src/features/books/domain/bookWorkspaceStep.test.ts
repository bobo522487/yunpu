import { describe, expect, it } from 'vitest';
import { createEmptyBookSections as createEmptySections } from '@yunpu/shared';
import {
  countBookCatalogNodes,
  getNextBookStep,
  getPreviousBookStep,
  parseBookWorkspaceSearch,
  resolveBookWorkspaceStep,
} from './bookWorkspaceStep';

describe('bookWorkspaceStep', () => {
  it('defaults unknown or missing steps to catalog', () => {
    expect(resolveBookWorkspaceStep(undefined)).toBe('catalog');
    expect(resolveBookWorkspaceStep('unknown')).toBe('catalog');
    expect(resolveBookWorkspaceStep('layout')).toBe('layout');
    expect(resolveBookWorkspaceStep('editions')).toBe('editions');
  });

  it('parses URL search into whitelisted step and book id', () => {
    expect(parseBookWorkspaceSearch({})).toEqual({});
    expect(
      parseBookWorkspaceSearch({ step: 'editions', book: ' book-1 ', extra: 'x' }),
    ).toEqual({ step: 'editions', book: 'book-1' });
    expect(parseBookWorkspaceSearch({ step: 'bad', book: '  ' })).toEqual({});
  });

  it('walks previous and next steps in order', () => {
    expect(getPreviousBookStep('catalog')).toBeNull();
    expect(getNextBookStep('catalog')).toBe('layout');
    expect(getNextBookStep('layout')).toBe('editions');
    expect(getNextBookStep('editions')).toBeNull();
    expect(getPreviousBookStep('editions')).toBe('layout');
  });

  it('counts active catalog nodes for completion checks', () => {
    const sections = createEmptySections();
    expect(countBookCatalogNodes(sections)).toBe(0);
    (sections.preface.items as unknown[]).push({ id: 'a' });
    (sections.lineage.items as unknown[]).push({ id: 'legacy' });
    (sections.body.items as unknown[]).push({ id: 'b' });
    expect(countBookCatalogNodes(sections)).toBe(2);
  });
});
