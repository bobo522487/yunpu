import { describe, expect, it } from 'vitest';
import type { GedcomMergePreview } from '@yunpu/shared';
import { summarizeMergePlan } from './gedcomMergePlan';

function makePreview(): GedcomMergePreview {
  return {
    existingPersonCount: 10,
    newPersonCount: 3,
    matchedPersonCount: 1,
    newRelationCount: 4,
    duplicateRelationCount: 1,
    cycleSkippedCount: 0,
    possibleDuplicateCount: 2,
    matchedPersons: [
      {
        xref: '@I1@',
        displayName: '陈明',
        existingPersonId: 'existing-1',
        existingDisplayName: '陈明',
        birthYear: 1930,
        deathYear: null,
        matchedAnchors: ['birthYear'],
        fillFields: ['生平传记'],
        addedNameCount: 0,
        addedEventCount: 1,
        relationCount: 2,
      },
    ],
    matchedPersonsTruncated: false,
    possibleDuplicates: [
      {
        xref: '@I2@',
        displayName: '陈伟',
        sex: 'male',
        birthYear: null,
        deathYear: null,
        parentNames: [],
        relationCount: 3,
        reason: '缺少锚点',
        candidates: [
          {
            existingPersonId: 'existing-2',
            displayName: '陈伟',
            sex: 'male',
            birthYear: 1960,
            deathYear: null,
            parentNames: ['陈明'],
            matchedAnchors: [],
          },
        ],
      },
      {
        xref: '@I3@',
        displayName: '陈伟',
        sex: 'male',
        birthYear: null,
        deathYear: null,
        parentNames: [],
        relationCount: 1,
        reason: '缺少锚点',
        candidates: [
          {
            existingPersonId: 'existing-2',
            displayName: '陈伟',
            sex: 'male',
            birthYear: 1960,
            deathYear: null,
            parentNames: ['陈明'],
            matchedAnchors: [],
          },
        ],
      },
    ],
    possibleDuplicatesTruncated: false,
    newPersons: [
      {
        xref: '@I4@',
        displayName: '陈远',
        sex: 'male',
        birthYear: 1995,
        deathYear: null,
        relationCount: 2,
        eventCount: 1,
      },
    ],
    newPersonsTruncated: false,
  };
}

describe('summarizeMergePlan', () => {
  it('returns baseline counts with zero conflicts when no user overrides exist', () => {
    const summary = summarizeMergePlan(makePreview(), {});
    expect(summary.finalNewCount).toBe(3);
    expect(summary.finalMatchedCount).toBe(1);
    expect(summary.finalSkippedCount).toBe(0);
    expect(summary.duplicateTargetConflicts).toEqual([]);
    expect(summary.overrideCount).toBe(0);
  });

  it('recomputes counts accurately when merging a duplicate, overriding an auto-match, and skipping a new person', () => {
    const summary = summarizeMergePlan(makePreview(), {
      '@I1@': { xref: '@I1@', action: 'create' },
      '@I2@': { xref: '@I2@', action: 'merge', targetPersonId: 'existing-2' },
      '@I4@': { xref: '@I4@', action: 'skip' },
    });

    // baseline: 3 new, 1 matched
    // @I1@ create => +1 new, -1 matched
    // @I2@ merge => -1 new, +1 matched
    // @I4@ skip => -1 new, +1 skipped (relationCount 2)
    expect(summary.finalNewCount).toBe(2);
    expect(summary.finalMatchedCount).toBe(1);
    expect(summary.finalSkippedCount).toBe(1);
    expect(summary.estimatedSkippedRelationCount).toBe(2);
    expect(summary.duplicateTargetConflicts).toEqual([]);
    expect(summary.overrideCount).toBe(3);
  });

  it('detects duplicate target conflict when two imported persons map to the same existingPersonId', () => {
    const summary = summarizeMergePlan(makePreview(), {
      '@I2@': { xref: '@I2@', action: 'merge', targetPersonId: 'existing-2' },
      '@I3@': { xref: '@I3@', action: 'merge', targetPersonId: 'existing-2' },
    });

    expect(summary.duplicateTargetConflicts).toHaveLength(1);
    expect(summary.duplicateTargetConflicts[0]).toMatchObject({
      targetPersonId: 'existing-2',
      targetDisplayName: '陈伟',
      xrefs: ['@I2@', '@I3@'],
    });
  });
});
