import { describe, expect, it } from 'vitest';
import { createEmptyBookSections, DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import type { BookLayoutConfig, BookRecord, CompiledPage } from '../types';
import {
  computeClassicalCoverSceneGeometry,
  COVER_STITCH_HOLE_RATIOS,
  COVER_TITLE_SLIP_RATIOS,
  resolveFrontMatterScene,
} from './frontMatterScene';

function makeBook(
  layoutOverrides?: Partial<BookLayoutConfig>,
  bookOverrides?: Partial<BookRecord>,
): BookRecord {
  const layoutConfig: BookLayoutConfig = {
    ...DEFAULT_BOOK_LAYOUT,
    ...layoutOverrides,
  };
  return {
    id: 'book-fm-scene',
    bookName: '桐梓毛台陈氏宗谱',
    headerName: '桐梓陈氏',
    hallName: '聚兴堂',
    volumeNo: '卷一',
    editor: '陈氏编委会',
    compilationDate: '2026-10',
    sections: createEmptyBookSections(),
    layoutConfig,
    updatedAt: '2026-12-18T00:00:00Z',
    ...bookOverrides,
  };
}

describe('frontMatterScene', () => {
  it('computes symmetric stitch and title-slip geometry for right-spine covers', () => {
    const g = computeClassicalCoverSceneGeometry(1000, 1400, 'right');
    expect(g.spineSide).toBe('right');
    expect(g.stitchLineX).toBe(928);
    expect(g.stitchHoleYs).toEqual(COVER_STITCH_HOLE_RATIOS.map((r) => r * 1400));
    expect(g.titleSlipRect).toEqual({
      x: Math.round(1000 * COVER_TITLE_SLIP_RATIOS.side),
      y: Math.round(1400 * COVER_TITLE_SLIP_RATIOS.top),
      w: Math.round(1000 * COVER_TITLE_SLIP_RATIOS.width),
      h: Math.round(1400 * COVER_TITLE_SLIP_RATIOS.height),
    });
  });

  it('mirrors title slip away from left-spine covers', () => {
    const g = computeClassicalCoverSceneGeometry(1000, 1400, 'left');
    expect(g.stitchLineX).toBe(72);
    expect(g.titleSlipRect.x).toBe(1000 - 95 - 295);
  });

  it('resolves threadbound cover & mirrored back_cover scene while respecting explicit empty hallName', () => {
    const book = makeBook(
      {
        bindingStyle: 'thread',
        openDirection: 'right',
        publishingMeta: {
          ...DEFAULT_BOOK_LAYOUT.publishingMeta,
          junwang: '颍川郡',
          coverSubtitle: '箕公支系',
        },
      },
      { hallName: '' },
    );
    const coverPage: CompiledPage = {
      pageNo: 1,
      type: 'cover',
      sectionCode: 'cover',
      headerTitle: '桐梓陈氏',
      eyebrowTitle: '',
      hallName: '',
      title: '桐梓毛台陈氏宗谱',
      frontMatter: {
        style: 'cinnabar_gold',
        junwang: '颍川郡',
        hallName: '',
        title: '桐梓毛台陈氏宗谱',
        subtitle: '箕公支系',
        volumeNo: '卷一',
      },
    };
    const coverScene = resolveFrontMatterScene({
      page: coverPage,
      book,
      resolvedHall: '应当被忽略的族堂号',
    });
    expect(coverScene.kind).toBe('cover');
    if (coverScene.kind === 'cover') {
      expect(coverScene.coverStyle).toBe('cinnabar_gold');
      expect(coverScene.palette.isThreadBound).toBe(true);
      expect(coverScene.spineSide).toBe('right');
      expect(coverScene.hallName).toBe('');
      expect(coverScene.junwang).toBe('颍川郡');
      expect(coverScene.eyebrowText).toBe('颍川郡');
    }

    const backScene = resolveFrontMatterScene({
      page: {
        pageNo: 2,
        type: 'back_cover',
        sectionCode: 'back_cover',
        headerTitle: '',
        eyebrowTitle: '',
        hallName: '',
      },
      book,
    });
    expect(backScene.kind).toBe('back_cover');
    if (backScene.kind === 'back_cover') {
      expect(backScene.spineSide).toBe('left');
      expect(backScene.isThreadBinding).toBe(true);
    }
  });

  it('resolves title_page & copyright scene with QR sanitization and font weight derivation', () => {
    const book = makeBook({
      publishingMeta: {
        ...DEFAULT_BOOK_LAYOUT.publishingMeta,
        pageTemplates: { cover: 'modern', title: 'song_landscape' },
        responsibleEditor: '陈兴恕',
        fieldStyles: {
          'title.title': { fontFamily: 'song', fontSize: 32, letterSpacing: 4 },
        },
      },
    });
    const titleScene = resolveFrontMatterScene({
      page: {
        pageNo: 2,
        type: 'title_page',
        sectionCode: 'title_page',
        headerTitle: '',
        eyebrowTitle: '',
        hallName: '聚兴堂',
      },
      book,
    });
    expect(titleScene.kind).toBe('title_page');
    if (titleScene.kind === 'title_page') {
      expect(titleScene.titleStyle).toBe('song_landscape');
      expect(titleScene.isModern).toBe(false);
      expect(titleScene.visual.insetFrame).toBe(false);
      expect(titleScene.title).toBe('桐梓毛台陈氏宗谱');
    }

    const copyrightScene = resolveFrontMatterScene({
      page: {
        pageNo: 3,
        type: 'copyright',
        sectionCode: 'copyright',
        headerTitle: '',
        eyebrowTitle: '',
        hallName: '聚兴堂',
        frontMatter: {
          style: 'song_landscape',
          qrImageDataUrl: 'javascript:alert(1)',
        },
      },
      book,
    });
    expect(copyrightScene.kind).toBe('copyright');
    if (copyrightScene.kind === 'copyright') {
      expect(copyrightScene.qrSrc).toMatch(/^data:image\//);
      expect(copyrightScene.responsibleEditor).toBe('陈兴恕');
      expect(copyrightScene.titleFontWeight).toBe(600);
    }
  });

  it('uses uploaded copyrightQrImageUrl (relative /api or https URL) on copyright scene', () => {
    const book = makeBook({
      publishingMeta: {
        ...DEFAULT_BOOK_LAYOUT.publishingMeta,
        showCopyrightQr: true,
        copyrightQrImageUrl: '/api/v1/assets/custom-qr.png',
      },
    });
    const scene = resolveFrontMatterScene({
      page: {
        pageNo: 4,
        type: 'copyright',
        sectionCode: 'copyright',
        headerTitle: '桐梓陈氏',
        eyebrowTitle: '版权',
        hallName: '聚兴堂',
      },
      book,
    });
    expect(scene.kind).toBe('copyright');
    if (scene.kind === 'copyright') {
      expect(scene.qrSrc).toBe('/api/v1/assets/custom-qr.png');
    }
  });

  it('hides qrSrc when showCopyrightQr is false and forwards copyrightRows', () => {
    const book = makeBook({
      publishingMeta: {
        ...DEFAULT_BOOK_LAYOUT.publishingMeta,
        showCopyrightQr: false,
        issueDate: '2026年12月',
        bookFormat: '16开',
        printSheets: '12印张',
        printRun: '500册',
        archiveCode: '天字第壹号',
      },
    });
    const scene = resolveFrontMatterScene({
      page: {
        pageNo: 4,
        type: 'copyright',
        sectionCode: 'copyright',
        headerTitle: '桐梓陈氏',
        eyebrowTitle: '版权',
        hallName: '聚兴堂',
      },
      book,
      qrImageDataUrl: 'data:image/png;base64,ZmFrZQ==',
    });
    expect(scene.kind).toBe('copyright');
    if (scene.kind === 'copyright') {
      expect(scene.qrSrc).toBeUndefined();
      expect(scene.copyrightRows.map((r) => [r.label, r.value])).toEqual([
        ['编者', '陈氏编委会'],
        ['出版时间', '2026年12月'],
        ['开本', '16开'],
        ['页码', '12印张'],
        ['印数', '500册'],
        ['领谱字号', '天字第壹号'],
      ]);
    }
  });

  it('decouples cover and back_cover thread-bound appearance strictly from lineageStyle', () => {
    const threadWithModernLayout = makeBook({
      bindingStyle: 'thread',
      openDirection: 'right',
      lineageStyle: 'modern_double',
    });
    const coverPage: CompiledPage = {
      pageNo: 1,
      type: 'cover',
      sectionCode: 'cover',
      headerTitle: '桐梓陈氏',
      eyebrowTitle: '',
      hallName: '聚兴堂',
      title: '桐梓毛台陈氏宗谱',
      frontMatter: { style: 'indigo_gold' },
    };
    const backPage: CompiledPage = {
      pageNo: 2,
      type: 'back_cover',
      sectionCode: 'back_cover',
      headerTitle: '',
      eyebrowTitle: '',
      hallName: '聚兴堂',
      frontMatter: { style: 'indigo_gold' },
    };
    const threadCover = resolveFrontMatterScene({
      page: coverPage,
      book: threadWithModernLayout,
    });
    const threadBack = resolveFrontMatterScene({
      page: backPage,
      book: threadWithModernLayout,
    });
    expect(threadCover.kind === 'cover' && threadCover.isThreadBound).toBe(true);
    expect(threadCover.kind === 'cover' && threadCover.isThreadBinding).toBe(true);
    expect(threadBack.kind === 'back_cover' && threadBack.isThreadBound).toBe(true);

    const hardcoverWithEulerLayout = makeBook({
      bindingStyle: 'hardcover',
      openDirection: 'left',
      lineageStyle: 'euler',
    });
    const hcCover = resolveFrontMatterScene({
      page: coverPage,
      book: hardcoverWithEulerLayout,
    });
    const hcBack = resolveFrontMatterScene({
      page: backPage,
      book: hardcoverWithEulerLayout,
    });
    expect(hcCover.kind === 'cover' && hcCover.isThreadBound).toBe(false);
    expect(hcCover.kind === 'cover' && hcCover.isThreadBinding).toBe(false);
    expect(hcBack.kind === 'back_cover' && hcBack.isThreadBound).toBe(false);
  });

  it('exposes archiveCode as receiptNo and verbatim compilationDate on title_page scene', () => {
    const book = makeBook({
      publishingMeta: {
        ...DEFAULT_BOOK_LAYOUT.publishingMeta,
        archiveCode: '天字第壹号',
      },
    });
    const scene = resolveFrontMatterScene({
      page: {
        pageNo: 3,
        type: 'title_page',
        sectionCode: 'title_page',
        headerTitle: '桐梓陈氏',
        eyebrowTitle: '扉页',
        hallName: '聚兴堂',
      },
      book,
    });
    expect(scene.kind).toBe('title_page');
    if (scene.kind === 'title_page') {
      expect(scene.receiptNo).toBe('天字第壹号');
      expect(scene.compilationDate).toBe('2026-10');
    }
  });
});
