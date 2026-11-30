import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { derivePersonFamilyModel } from '../domain/personFamilyModel';
import type { PersonRecord } from '../types';
import {
  buildCoupleDivorceEventId,
  buildCoupleMarriageEventId,
} from '../utils/personMarriageEvents';
import { PersonFamilySection } from './PersonFamilySection';

function makePerson(
  overrides: Partial<PersonRecord> & { id: string }
): PersonRecord {
  return {
    branchId: 'branch-1',
    name: '测试',
    gender: 'male',
    status: 'living',
    generation: 1,
    fatherId: null,
    ...overrides,
  };
}

describe('PersonFamilySection read-only unified rendering (T4)', () => {
  it('renders unified family unit card with read-only marriage/divorce strip, accordion grid, and zero write/edit controls', () => {
    const father = makePerson({
      id: 'p-f',
      surname: '陈',
      name: '兴恕',
      birth: {
        structuredDate: {
          schemaVersion: 1,
          kind: 'date',
          calendar: 'gregorian',
          qualifier: 'exact',
          precision: 'year',
          parts: { year: 1943 },
        },
      },
      events: [
        {
          id: buildCoupleMarriageEventId('p-f', 'p-w'),
          type: 'marriage',
          structuredDate: {
            schemaVersion: 1,
            kind: 'date',
            calendar: 'gregorian',
            qualifier: 'exact',
            precision: 'year',
            parts: { year: 1970 },
          },
          structuredPlace: {
            schemaVersion: 1,
            kind: 'phrase',
            originalText: '贵州贵阳',
          },
        },
        {
          id: buildCoupleDivorceEventId('p-f', 'p-w'),
          type: 'divorce',
          structuredDate: {
            schemaVersion: 1,
            kind: 'date',
            calendar: 'gregorian',
            qualifier: 'exact',
            precision: 'year',
            parts: { year: 1985 },
          },
        },
      ],
    });
    const mother = makePerson({
      id: 'p-w',
      surname: '张',
      name: '宗仙',
      gender: 'female',
      spouseOfId: 'p-f',
      siblingOrder: 1,
    });
    const child = makePerson({
      id: 'p-c',
      surname: '陈',
      name: '洪',
      generation: 2,
      fatherId: 'p-f',
      motherId: 'p-w',
      siblingOrder: 1,
    });

    const model = derivePersonFamilyModel(
      father,
      [father, mother, child],
      '陈'
    );
    const html = renderToStaticMarkup(
      React.createElement(PersonFamilySection, {
        model,
        isWide: true,
        onSelectPerson: () => {},
      })
    );

    // Unified container, focus highlight, sr-only gender, accordion grid
    expect(html).toContain('data-testid="family-unit-card"');
    expect(html).toContain('data-testid="focusPersonHighlight"');
    expect(html).toContain('class="sr-only">男</span>');
    expect(html).toContain('class="sr-only">女</span>');
    expect(html).toContain('yp-accordion-grid');
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('aria-controls=');
    expect(html).toContain('子女（1）');

    // Read-only marriage & divorce single-line strip
    expect(html).toContain('data-testid="couple-event-marriage"');
    expect(html).toContain('1970年 · 贵州贵阳');
    expect(html).toContain('data-testid="couple-event-divorce"');
    expect(html).toContain('1985年');

    // Only spouse/children group exists -> forces single column even when isWide=true
    expect(html).toContain('grid-cols-1');
    expect(html).not.toContain('grid-cols-2');
    expect(html).not.toContain('family-group-parents-siblings');

    // Zero write / edit controls
    expect(html).not.toContain('加入配偶');
    expect(html).not.toContain('加入子女');
    expect(html).not.toContain('加入父亲');
    expect(html).not.toContain('加入母亲');
    expect(html).not.toContain('parent-child-relationship-view-button');
    expect(html).not.toContain('couple-relationship-view-button');
  });

  it('uses two columns when both groups exist in wide drawer and omits empty event/children blocks', () => {
    const grandpa = makePerson({ id: 'p-g', surname: '陈', name: '祖' });
    const father = makePerson({
      id: 'p-f',
      surname: '陈',
      name: '兴恕',
      generation: 2,
      fatherId: 'p-g',
    });
    const wife = makePerson({
      id: 'p-w',
      surname: '张',
      name: '宗仙',
      gender: 'female',
      generation: 2,
      spouseOfId: 'p-f',
    });

    const model = derivePersonFamilyModel(
      father,
      [grandpa, father, wife],
      '陈'
    );
    const html = renderToStaticMarkup(
      React.createElement(PersonFamilySection, {
        model,
        isWide: true,
        onSelectPerson: () => {},
      })
    );

    expect(html).toContain('grid-cols-2');
    expect(html).toContain('family-group-spouses-children');
    expect(html).toContain('family-group-parents-siblings');
    // No marriage/divorce events recorded -> omitted
    expect(html).not.toContain('couple-lifecycle-events');
    // Spouse couple has 0 children -> no 子女（0）
    expect(html).not.toContain('子女（0）');
  });

  it('renders nothing for an isolated person with no family relations', () => {
    const solo = makePerson({ id: 'p-solo', surname: '陈', name: '独' });
    const model = derivePersonFamilyModel(solo, [solo], '陈');
    const html = renderToStaticMarkup(
      React.createElement(PersonFamilySection, { model, isWide: true })
    );
    expect(html).toBe('');
  });

  it('contains no hardcoded Tailwind palette classes or hex colors (ADR-0023)', () => {
    const source = readFileSync(
      resolve(import.meta.dirname, './PersonFamilySection.tsx'),
      'utf8'
    );
    expect(source).not.toMatch(/\b(sky|rose|slate|blue|pink|amber|stone)-\d{2,3}\b/);
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});
