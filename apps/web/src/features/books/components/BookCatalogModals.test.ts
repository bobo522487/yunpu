// @vitest-environment happy-dom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    children,
    className,
    onClick,
    ...rest
  }: {
    children?: React.ReactNode;
    className?: string;
    onClick?: React.MouseEventHandler<HTMLAnchorElement>;
    'data-testid'?: string;
  }) =>
    React.createElement(
      'a',
      {
        href: '#',
        className,
        onClick,
        'data-testid': rest['data-testid'],
      },
      children,
    ),
}));
import {
  createEmptyBookSections,
  DEFAULT_BOOK_LAYOUT,
} from '@yunpu/shared';
import type { PersonDto } from '../../lineage/api';
import { buildLineageGraphIndex } from '../../lineage/domain/lineageGraphIndex';
import type { BookRecord } from '../types';
import { AddArticleModal } from './AddArticleModal';
import { AddLineageModal } from './AddLineageModal';
import { LineageMemberPickerModal } from './LineageMemberPickerModal';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement | null = null;

afterEach(() => {
  host?.remove();
  host = null;
  document.body.innerHTML = '';
});

function makeBook(): BookRecord {
  return {
    id: 'book-1',
    bookName: '桐梓毛台陈氏宗谱',
    headerName: '陈氏宗谱',
    hallName: '颍川堂',
    volumeNo: '卷一',
    editor: '陈氏编委会',
    compilationDate: '2026',
    sections: createEmptyBookSections(),
    layoutConfig: DEFAULT_BOOK_LAYOUT,
    updatedAt: '2026-12-17T00:00:00Z',
  };
}

function makePerson(id: string, name: string, generation: number): PersonDto {
  return {
    id,
    chartId: 'chart-1',
    displayName: name,
    surname: '陈',
    givenName: name.slice(1),
    gender: 'M',
    generation,
    isLiving: false,
    birthDate: null,
    deathDate: null,
    biography: null,
    avatarUrl: null,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  } as unknown as PersonDto;
}

describe('AddArticleModal & AddLineageModal (ADR-0108)', () => {
  it('supports folder select-all and multi-article confirm in AddArticleModal', async () => {
    host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const onConfirm = vi.fn();
    const onClose = vi.fn();

    await act(async () => {
      root.render(
        React.createElement(AddArticleModal, {
          open: true,
          projectId: 'proj-1',
          book: makeBook(),
          targetSectionTitle: '卷首',
          articleTree: [
            {
              id: 'folder-1',
              type: 'folder',
              data: { name: '谱序与凡例' },
              children: [
                {
                  id: 'art-1',
                  type: 'article',
                  data: { name: '本次修谱序' },
                  children: [],
                },
                {
                  id: 'art-2',
                  type: 'article',
                  data: { name: '凡例十二条' },
                  children: [],
                },
              ],
            },
          ],
          articlesByKey: {},
          onClose,
          onConfirm,
        }),
      );
    });

    const dialog = document.querySelector('[role="dialog"]')!;
    expect(dialog.textContent).toContain('添加谱文 · 卷首');
    expect(dialog.textContent).toContain('谱序与凡例');

    // Click folder select-all checkbox (first checkbox)
    const checkboxes = dialog.querySelectorAll('input[type="checkbox"]');
    await act(async () => {
      (checkboxes[0] as HTMLInputElement).click();
    });
    expect(dialog.textContent).toContain('已选 2 篇谱文');

    const confirmBtn = Array.from(dialog.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('添加至谱书'),
    )!;
    await act(async () => {
      confirmBtn.click();
    });

    expect(onConfirm).toHaveBeenCalledWith([
      { sourceArticleId: 'art-1', sourceTitle: '本次修谱序' },
      { sourceArticleId: 'art-2', sourceTitle: '凡例十二条' },
    ]);
    expect(onClose).toHaveBeenCalledTimes(1);

    act(() => root.unmount());
  });

  it('renders single-column 3-field AddLineageModal without redundant title/eyebrow fields and submits default branch name', async () => {
    host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const onConfirm = vi.fn();
    const onClose = vi.fn();

    const p1 = makePerson('p-1', '陈文祥', 1);
    const p2 = makePerson('p-2', '陈高山', 2);
    const graphIndex = buildLineageGraphIndex({ persons: [p1, p2], relations: [] });

    await act(async () => {
      root.render(
        React.createElement(AddLineageModal, {
          open: true,
          projectId: 'proj-1',
          lineageTree: [
            {
              id: 'chart-1',
              type: 'chart',
              data: { name: '毛台陈氏总谱' },
              children: [],
            },
          ],
          personsByChart: { 'proj-1::chart-1': [p1, p2] },
          graphIndexByChart: { 'proj-1::chart-1': graphIndex },
          onClose,
          onConfirm,
        }),
      );
    });

    const dialog = document.querySelector('[role="dialog"]')!;
    expect(dialog.textContent).toContain('添加世系');
    expect(dialog.textContent).toContain('起始族丁');
    expect(dialog.textContent).toContain('支派后裔范围');
    expect(dialog.textContent).toContain('支系名称');
    expect(dialog.textContent).not.toContain('总谱||分谱标题');
    expect(dialog.textContent).not.toContain('世系谱眉名');
    expect(dialog.textContent).not.toContain('排版位置演示');
    expect(dialog.textContent).not.toContain('谱系');

    // Select 陈文祥
    const memberBtn = Array.from(dialog.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('陈文祥'),
    )!;
    await act(async () => {
      memberBtn.click();
    });

    // Switch scope to generations
    const genRadio = dialog.querySelector(
      'input[type="radio"][value="generations"]',
    ) as HTMLInputElement;
    await act(async () => {
      genRadio.click();
    });
    expect(dialog.textContent).toContain('最多显示');

    const submitBtn = Array.from(dialog.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('添加至谱书'),
    )!;
    await act(async () => {
      submitBtn.click();
    });

    expect(onConfirm).toHaveBeenCalledTimes(1);
    const payload = onConfirm.mock.calls[0][0];
    expect(payload.chartId).toBe('chart-1');
    expect(payload.startMemberId).toBe('p-1');
    expect(payload.startMemberName).toBe('陈文祥');
    expect(payload.descendantScope).toBe('generations');
    expect(payload.maxGenerations).toBe(5);
    expect(payload.totalTitle).toBe('陈文祥支系');
    expect(payload.eyebrowTitle).toBe('陈文祥支系');
    expect(onClose).toHaveBeenCalledTimes(1);

    act(() => root.unmount());
  });

  it('LineageMemberPickerModal excludes start member when picking end member and calls onPick immediately', async () => {
    host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const onClose = vi.fn();
    const onPick = vi.fn();
    const p1 = makePerson('p-1', '陈文祥', 1);
    const p2 = makePerson('p-2', '陈高治', 2);
    const graphIndex = buildLineageGraphIndex({ persons: [p1, p2], relations: [] });

    await act(async () => {
      root.render(
        React.createElement(LineageMemberPickerModal, {
          open: true,
          title: '选择「陈文祥支系」结束族人',
          projectId: 'proj-1',
          lineageTree: [
            {
              id: 'chart-1',
              type: 'chart',
              data: { name: '毛台陈氏总谱' },
              children: [],
            },
          ],
          personsByChart: { 'proj-1::chart-1': [p1, p2] },
          graphIndexByChart: { 'proj-1::chart-1': graphIndex },
          initialChartId: 'chart-1',
          restrictChartId: 'chart-1',
          excludePersonId: 'p-1',
          onClose,
          onPick,
        }),
      );
    });

    const dialog = document.querySelector('[role="dialog"]')!;
    const buttonTexts = Array.from(dialog.querySelectorAll('button')).map(
      (b) => b.textContent || '',
    );
    expect(buttonTexts.some((t) => t.includes('陈文祥'))).toBe(false);
    expect(buttonTexts.some((t) => t.includes('陈高治'))).toBe(true);

    const pickBtn = Array.from(dialog.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('陈高治'),
    )!;
    await act(async () => {
      pickBtn.click();
    });

    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick.mock.calls[0][0].person.id).toBe('p-2');
    expect(onClose).toHaveBeenCalledTimes(1);

    act(() => root.unmount());
  });
});
