import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildCensusPosterCaption,
  formatCensusDate,
  resolveCensusTaskDisplayState,
  sanitizePosterFilename,
} from './poster';

describe('census poster & display state helpers', () => {
  it('derives active, paused, closed, and expired states accurately', () => {
    const now = new Date('2026-06-01T00:00:00.000Z');

    expect(
      resolveCensusTaskDisplayState(
        { status: 'active', expiresAt: null },
        now,
      ),
    ).toEqual({ status: 'active', label: '进行中', accepting: true });

    expect(
      resolveCensusTaskDisplayState(
        { status: 'active', expiresAt: '2026-05-31T23:59:59.000Z' },
        now,
      ),
    ).toEqual({ status: 'expired', label: '已过期', accepting: false });

    expect(
      resolveCensusTaskDisplayState(
        { status: 'paused', expiresAt: null },
        now,
      ),
    ).toEqual({ status: 'paused', label: '已暂停', accepting: false });

    expect(
      resolveCensusTaskDisplayState(
        { status: 'closed', expiresAt: null },
        now,
      ),
    ).toEqual({ status: 'closed', label: '已关闭', accepting: false });
  });

  it('builds poster caption for lineage-level and anchor-person tasks', () => {
    const lineageCaption = buildCensusPosterCaption({
      familyName: '张氏家族',
      hallName: '清河堂',
      task: {
        title: '2026清明采丁',
        lineageName: '清河张氏总谱',
        anchorPersonName: null,
        hasPasscode: false,
        expiresAt: null,
      },
    });
    expect(lineageCaption.familyHeading).toBe('张氏家族 · 清河堂');
    expect(lineageCaption.scopeLine).toBe('归属世系图：清河张氏总谱');
    expect(lineageCaption.anchorHint).toBeNull();
    expect(lineageCaption.passcodeLine).toContain('无需口令');
    expect(lineageCaption.expiryLine).toBe('有效期：长期有效');

    const anchorCaption = buildCensusPosterCaption({
      familyName: '张氏家族',
      hallName: null,
      task: {
        title: '大房支下采丁',
        lineageName: '清河张氏总谱',
        anchorPersonName: '张明远',
        hasPasscode: true,
        expiresAt: '2026-12-31T15:59:59.000Z',
      },
      passcodePlain: '2026QH',
    });
    expect(anchorCaption.familyHeading).toBe('张氏家族');
    expect(anchorCaption.anchorHint).toContain('张明远');
    expect(anchorCaption.passcodeLine).toBe('填报口令：2026QH');
    expect(anchorCaption.expiryLine).toContain('截止日期：');
  });

  it('sanitizes poster filenames and formats dates safely', () => {
    expect(sanitizePosterFilename('张氏/大房:采丁 2026')).toBe(
      '张氏-大房-采丁-2026.png',
    );
    expect(sanitizePosterFilename('   ')).toBe('天天族谱采丁海报.png');
    expect(formatCensusDate(null)).toBe('长期有效');
  });
});

describe('ADR-0178 census UX simplification & 1-click quickstart', () => {
  it('folds advanced task options and guides zero-lineage users in CreateCensusTaskModal', () => {
    const modalSrc = readFileSync(
      resolve(__dirname, './components/CreateCensusTaskModal.tsx'),
      'utf-8',
    );
    expect(modalSrc).toContain('census-advanced-toggle');
    expect(modalSrc).toContain('census-no-lineage-callout');
    expect(modalSrc).toContain('去世系页一键建图');
  });

  it('provides 3-step onboarding and 1-click QR creation on CensusWorkspacePage empty state', () => {
    const pageSrc = readFileSync(
      resolve(__dirname, './pages/CensusWorkspacePage.tsx'),
      'utf-8',
    );
    expect(pageSrc).toContain('census-onboarding-steps');
    expect(pageSrc).toContain('census-one-click-create-btn');
    expect(pageSrc).toContain('census-go-create-lineage-btn');
    expect(pageSrc).toContain('handleOneClickCreate');
  });
});
