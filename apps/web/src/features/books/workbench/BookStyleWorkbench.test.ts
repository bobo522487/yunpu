import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_FAMILY_LAYOUT } from '@yunpu/shared';
import {
  BookStyleWorkbench,
  type BookWorkbenchSource,
  type FamilyWorkbenchSource,
} from './BookStyleWorkbench';

const noopUpload = vi.fn().mockResolvedValue('https://cdn.example/img.png');

describe('BookStyleWorkbench (deep module interface with in-memory adapters)', () => {
  it('renders family scope standalone workbench with cover picker, front-matter form, and live preview stage', () => {
    const source: FamilyWorkbenchSource = {
      scope: 'family',
      entityKey: 'p1',
      projectId: 'p1',
      familyName: '清河张氏',
      hallName: '百忍堂',
      junwang: '清河郡',
      initialLayout: { ...DEFAULT_FAMILY_LAYOUT },
      persist: vi.fn().mockResolvedValue(true),
    };

    const coverHtml = renderToStaticMarkup(
      React.createElement(BookStyleWorkbench, {
        source,
        canEdit: true,
        uploadAsset: noopUpload,
        initialPanel: 'cover',
        headerBadge: '家族默认版式',
      }),
    );

    expect(coverHtml).toContain('data-testid="family-settings-mode-switcher"');
    expect(coverHtml).toContain('data-testid="book-binding-and-style-picker"');
    expect(coverHtml).toContain('data-testid="unified-section-front-matter"');
    expect(coverHtml).toContain('data-testid="unified-preview-stage"');
    expect(coverHtml).toContain('data-testid="book-preview-resize-handle"');
    expect(coverHtml).toContain('线装（185×290mm）');
    expect(coverHtml).toContain('family-fm-showTitlePageBookName');
    expect(coverHtml).toContain('family-fm-showTitlePageHallName');
    expect(coverHtml).not.toContain('book-settings-reset-family-defaults-btn');

    const layoutHtml = renderToStaticMarkup(
      React.createElement(BookStyleWorkbench, {
        source,
        canEdit: true,
        uploadAsset: noopUpload,
        initialPanel: 'layout',
      }),
    );
    expect(layoutHtml).toContain('data-testid="unified-section-layout"');
    expect(layoutHtml).toContain('欧式');
    expect(layoutHtml).toContain('苏式');
  });

  it('renders book scope embedded workbench and only exposes reset button when overrides exist', () => {
    const baseSource: BookWorkbenchSource = {
      scope: 'book',
      entityKey: 'b1',
      projectId: 'p1',
      bookId: 'b1',
      familyName: '清河张氏',
      hallName: '百忍堂',
      familyLayout: { ...DEFAULT_FAMILY_LAYOUT },
      initialDraft: {
        bookName: '清河张氏宗谱',
        volumeNo: '卷一',
        editor: '编委会',
        compilationDate: '2026年',
        startPageNo: 1,
        publishingMeta: {},
      },
      persist: vi.fn().mockResolvedValue(true),
    };

    const withoutOverrideHtml = renderToStaticMarkup(
      React.createElement(BookStyleWorkbench, {
        source: baseSource,
        canEdit: true,
        uploadAsset: noopUpload,
        embeddedPanel: 'cover',
      }),
    );
    expect(withoutOverrideHtml).toContain(
      'data-testid="book-settings-section-front-matter"',
    );
    expect(withoutOverrideHtml).toContain('线装（185×290mm）');
    expect(withoutOverrideHtml).toContain('book-fm-showTitlePageBookName');
    expect(withoutOverrideHtml).toContain('book-fm-showTitlePageHallName');
    expect(withoutOverrideHtml).not.toContain('170×260mm');
    expect(withoutOverrideHtml).not.toContain(
      'book-settings-reset-family-defaults-btn',
    );
    expect(withoutOverrideHtml).not.toContain('data-testid="unified-preview-stage"');

    const withOverrideHtml = renderToStaticMarkup(
      React.createElement(BookStyleWorkbench, {
        source: {
          ...baseSource,
          initialDraft: {
            ...baseSource.initialDraft,
            publishingMeta: {
              layoutOverride: { bindingStyle: 'hardcover' },
            },
          },
        },
        canEdit: true,
        uploadAsset: noopUpload,
        embeddedPanel: 'cover',
      }),
    );
    expect(withOverrideHtml).toContain(
      'data-testid="book-settings-reset-family-defaults-btn"',
    );
  });
});
