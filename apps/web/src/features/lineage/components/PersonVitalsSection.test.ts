import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { PersonDto } from '../api';
import { buildLineageGraphIndex } from '../domain/lineageGraphIndex';
import { PersonVitalsSection } from './PersonVitalsSection';

function makePerson(
  overrides: Partial<PersonDto> & { id: string },
): PersonDto {
  return {
    projectId: 'proj-1',
    lineageId: 'branch-1',
    displayName: overrides.displayName ?? '陈伯温',
    sex: 'male',
    surname: '陈',
    birthYear: null,
    deathYear: null,
    isLiving: true,
    generationWord: '伯',
    relationTitle: null,
    biography: null,
    notes: null,
    avatarKey: null,
    version: 1,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('PersonVitalsSection static render', () => {
  it('renders merged display name, hides generationWord, and omits unknown gender', () => {
    const person = makePerson({
      id: 'p1',
      surname: '陈',
      displayName: '伯温',
      generationWord: '伯',
      sex: 'male',
    });
    const graphIndex = buildLineageGraphIndex({
      persons: [{ id: 'p1' }],
      relations: [],
      events: [],
    });

    const html = renderToStaticMarkup(
      React.createElement(PersonVitalsSection, {
        person,
        clanSurname: '陈',
        graphIndex,
        onSaveVitalMutation: () => {},
        onEditBirth: () => {},
        onEditDeath: () => {},
        onEditBurial: () => {},
      }),
    );

    expect(html).toContain('data-testid="vital-cell-name"');
    expect(html).toContain('陈伯温');
    expect(html).not.toContain('data-testid="vital-input-surname"');
    expect(html).not.toContain('data-testid="vital-input-name"');
    expect(html).not.toContain('data-testid="vital-input-generation-word"');
    expect(html).not.toContain('字辈');
    expect(html).toContain('>男<');
    expect(html).toContain('>女<');
    expect(html).not.toContain('>未知<');
  });

  it('leaves both gender options unchecked for legacy unknown/other sex', () => {
    for (const legacySex of ['unknown', 'other'] as const) {
      const person = makePerson({
        id: `p-${legacySex}`,
        sex: legacySex,
      });

      const html = renderToStaticMarkup(
        React.createElement(PersonVitalsSection, {
          person,
          clanSurname: '陈',
          onSaveVitalMutation: () => {},
          onEditBirth: () => {},
          onEditDeath: () => {},
          onEditBurial: () => {},
        }),
      );

      expect(html).not.toContain('aria-checked="true"');
    }
  });
});
