import { describe, expect, it } from 'vitest';
import {
  composeBookLayoutConfig,
  DEFAULT_FAMILY_LAYOUT,
  extractBookPublishingPayload,
  extractFamilyLayoutConfig,
  isEditionLayoutStale,
} from '@yunpu/shared';

describe('family layout config composition & stale detection (ADR-0154)', () => {
  it('strips per-book publishing fields when extracting family layout config', () => {
    const extracted = extractFamilyLayoutConfig({
      ...DEFAULT_FAMILY_LAYOUT,
      paperSize: 'k16_185x260',
      startPageNo: 15,
      showCoverHallName: false,
      publishingMeta: { junwang: '颍川郡' },
    });
    expect(extracted.paperSize).toBe('k16_185x260');
    expect('startPageNo' in extracted).toBe(false);
    expect('publishingMeta' in extracted).toBe(false);
    expect('showCoverHallName' in extracted).toBe(false);
  });

  it('extracts per-book publishingMeta and startPageNo from explicit or legacy layoutConfig payloads', () => {
    const explicit = extractBookPublishingPayload({
      publishingMeta: { junwang: '颍川郡', showCoverEditor: false },
      startPageNo: 9,
    });
    expect(explicit.publishingMeta).toEqual({
      junwang: '颍川郡',
      showCoverEditor: false,
    });
    expect(explicit.startPageNo).toBe(9);

    const legacy = extractBookPublishingPayload({
      layoutConfig: {
        ...DEFAULT_FAMILY_LAYOUT,
        startPageNo: 21,
        showCoverHallName: false,
        publishingMeta: { coverSubtitle: '续修本' },
      },
    });
    expect(legacy.startPageNo).toBe(21);
    expect(legacy.publishingMeta).toEqual({
      coverSubtitle: '续修本',
      showCoverHallName: false,
    });
  });

  it('composes runtime BookLayoutConfig from family layout + per-book publishingMeta + startPageNo', () => {
    const composed = composeBookLayoutConfig(
      { ...DEFAULT_FAMILY_LAYOUT, paperSize: 'd16_210x285', lineageStyle: 'su' },
      { junwang: '太原郡', showCoverCompilationDate: false },
      7,
    );
    expect(composed.paperSize).toBe('d16_210x285');
    expect(composed.lineageStyle).toBe('su');
    expect(composed.startPageNo).toBe(7);
    expect(composed.showCoverCompilationDate).toBe(false);
    expect(composed.showCoverHallName).toBe(true);
    expect(composed.publishingMeta?.junwang).toBe('太原郡');
  });

  it('detects stale historical edition layout snapshots accurately without false positives from per-book fields', () => {
    const snapshot = composeBookLayoutConfig(
      {
        ...DEFAULT_FAMILY_LAYOUT,
        paperSize: 'd16_210x285',
        lineageStyle: 'euler',
      },
      { junwang: '颍川郡' },
      5,
    );
    expect(
      isEditionLayoutStale(snapshot, {
        ...DEFAULT_FAMILY_LAYOUT,
        paperSize: 'd16_210x285',
        lineageStyle: 'euler',
      }),
    ).toBe(false);

    expect(
      isEditionLayoutStale(snapshot, {
        ...DEFAULT_FAMILY_LAYOUT,
        paperSize: 'k16_185x260',
        lineageStyle: 'euler',
      }),
    ).toBe(true);
  });
});
