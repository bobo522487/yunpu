import { describe, expect, it } from 'vitest';
import type { BookRecord, BookWidgetInstance } from '../types';
import {
  formatSelectedCanvasItem,
  parseSelectedCanvasItem,
  patchWidgetBoxInList,
  prepareNewWidgetForHost,
  preparePastedWidgetForHost,
  removeWidgetFromList,
  renameWidgetInList,
  resolvePageWidgetCollection,
  toggleWidgetHiddenInList,
  toWidgetSelectionKey,
} from './pageWidgetHost';

function makeBook(): BookRecord {
  const fmWidget: BookWidgetInstance = {
    id: 'fm-w1',
    type: 'text',
    title: '扉页附注',
    body: '测试正文',
    x: 24,
    y: 28,
    width: 68,
    height: 32,
  };
  const canvasWidget: BookWidgetInstance = {
    id: 'cv-w1',
    type: 'image',
    title: '族徽',
  };
  return {
    id: 'book-1',
    projectId: 'proj-1',
    bookName: '清河张氏宗谱',
    headerName: '张氏宗谱',
    hallName: '清河堂',
    volumeNo: '卷一',
    editor: '张明',
    compilationDate: '2026',
    version: 1,
    updatedAt: '2026-12-30T00:00:00Z',
    sections: {
      volumes: [
        {
          id: 'body',
          title: '正文',
          items: [
            {
              id: 'cp-1',
              nodeType: 'canvas_page',
              title: '族徽页',
              widgets: [canvasWidget],
            },
          ],
        },
      ],
    },
    layoutConfig: {
      publishingMeta: {
        customPageWidgets: {
          cover: [fmWidget],
        },
      },
    } as unknown as BookRecord['layoutConfig'],
  } as unknown as BookRecord;
}

describe('ADR-0227 pageWidgetHost deep module', () => {
  it('parses and formats SelectedCanvasItem without leaking raw widget: string slices', () => {
    expect(parseSelectedCanvasItem(null)).toBeNull();
    expect(parseSelectedCanvasItem('widget:')).toBeNull();
    expect(parseSelectedCanvasItem('widget:abc-1')).toEqual({
      kind: 'widget',
      widgetId: 'abc-1',
    });
    expect(parseSelectedCanvasItem('cover.title')).toEqual({
      kind: 'spec',
      specId: 'cover.title',
    });

    expect(
      formatSelectedCanvasItem({ kind: 'widget', widgetId: 'abc-1' }),
    ).toBe('widget:abc-1');
    expect(
      formatSelectedCanvasItem({ kind: 'spec', specId: 'cover.title' }),
    ).toBe('cover.title');
    expect(toWidgetSelectionKey('abc-1')).toBe('widget:abc-1');
  });

  it('resolves unified widget collections for both canvas_page and front_matter hosts', () => {
    const book = makeBook();

    const canvasHost = resolvePageWidgetCollection(book, {
      kind: 'canvas_page',
      nodeId: 'cp-1',
    });
    expect(canvasHost?.kind).toBe('canvas_page');
    expect(canvasHost?.hostKey).toBe('cp-1');
    expect(canvasHost?.rowTestIdPrefix).toBe('book-canvas-layer-item');
    expect(canvasHost?.widgets.map((w) => w.id)).toEqual(['cv-w1']);

    const fmHost = resolvePageWidgetCollection(book, {
      kind: 'front_matter',
      pageKey: 'cover',
    });
    expect(fmHost?.kind).toBe('front_matter');
    expect(fmHost?.hostKey).toBe('cover');
    expect(fmHost?.rowTestIdPrefix).toBe('book-frontmatter-widget-row');
    expect(fmHost?.widgets.map((w) => w.id)).toEqual(['fm-w1']);

    expect(resolvePageWidgetCollection(book, { kind: 'global' })).toBeNull();
  });

  it('supports pure rename, visibility toggle, box patch, remove, and host-aware widget creation/pasting', () => {
    const initial: BookWidgetInstance[] = [
      { id: 'w1', type: 'text', title: '原名', body: '内容' },
    ];

    expect(renameWidgetInList(initial, 'w1', '   ')).toBeNull();
    expect(renameWidgetInList(initial, 'w1', ' 新标题 ')?.[0]?.title).toBe(
      '新标题',
    );
    expect(toggleWidgetHiddenInList(initial, 'w1')[0]?.hidden).toBe(true);
    expect(
      patchWidgetBoxInList(initial, 'w1', { x: 10, y: 20 })[0],
    ).toMatchObject({ id: 'w1', x: 10, y: 20 });
    expect(removeWidgetFromList(initial, 'w1')).toEqual([]);

    const fmNew = prepareNewWidgetForHost('image', 'front_matter', 2);
    expect(fmNew.x).toBe(36);
    expect(fmNew.y).toBe(40);
    expect(fmNew.width).toBe(60);
    expect(fmNew.height).toBe(60);

    const pasted = preparePastedWidgetForHost(initial[0]!, 'front_matter');
    expect(pasted.id).not.toBe('w1');
    expect(pasted.x).toBe(24);
    expect(pasted.y).toBe(28);
  });
});
