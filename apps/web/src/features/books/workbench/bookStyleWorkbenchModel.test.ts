import { describe, expect, it } from 'vitest';
import {
  composeBookLayoutConfig,
  DEFAULT_FAMILY_LAYOUT,
  type FamilyLayoutConfigInput,
} from '@yunpu/shared';
import { BOOK_STYLE_PRESETS } from '../domain/bookLayoutPresets';
import {
  applyBookOverrideLayoutPatch,
  applyBookOverrideLineageStyle,
  applyBookOverridePageBgColor,
  applyBookOverridePageBgImage,
  applyBookOverridePageDirection,
  applyBookOverridePageBgMode,
  applyBookStylePreset,
  applyFamilyLayoutPatch,
  applyLineageStyleOrthogonal,
  applyPageBgColor,
  applyPageBgImage,
  applyPageDirection,
  applyPageBgMode,
  clampSplitPercent,
  DEFAULT_SPLIT_PERCENT,
  formatDefaultBookFormatLabel,
  getAllowedPaperSizesForBinding,
  hasBookWorkbenchOverrides,
  MAX_SPLIT_PERCENT,
  MIN_SPLIT_PERCENT,
  resetBookDraftToFamilyDefaults,
  resolveBindingChangePatch,
  resolveBookFrontMatterFormValues,
  resolveFamilyFrontMatterFormValues,
  resolveLayoutSectionInteractSpread,
  createWorkbenchScopeAdapter,
  resolveTopTabChangeSpread,
  WORKBENCH_DISCRETE_DEBOUNCE_MS,
  WORKBENCH_TEXT_DEBOUNCE_MS,
  type BookWorkbenchDraft,
  type BookWorkbenchSource,
  type FamilyWorkbenchSource,
} from './bookStyleWorkbenchModel';

const eulerPreset = BOOK_STYLE_PRESETS.find((p) => p.id === 'euler_vertical')!;
const suPreset = BOOK_STYLE_PRESETS.find((p) => p.id === 'su_vertical')!;
const modernPreset = BOOK_STYLE_PRESETS.find((p) => p.id === 'modern_horizontal')!;

describe('bookStyleWorkbenchModel (ADR-0171 / ADR-0181 unified domain)', () => {
  it('enforces binding-to-paper-size constraints and unified book format labels', () => {
    expect(getAllowedPaperSizesForBinding('thread').map((s) => s.id)).toEqual([
      'thread_185x290',
    ]);
    expect(
      getAllowedPaperSizesForBinding('hardcover').map((s) => s.id),
    ).toEqual(['d16_210x285', 'k16_185x260']);

    expect(resolveBindingChangePatch('thread', 'd16_210x285')).toEqual({
      bindingStyle: 'thread',
      paperSize: 'thread_185x290',
    });
    expect(resolveBindingChangePatch('hardcover', 'thread_185x290')).toEqual({
      bindingStyle: 'hardcover',
      paperSize: 'd16_210x285',
    });
    expect(resolveBindingChangePatch('hardcover', 'k16_185x260')).toEqual({
      bindingStyle: 'hardcover',
      paperSize: 'k16_185x260',
    });

    expect(formatDefaultBookFormatLabel('thread_185x290')).toBe(
      '线装（185×290mm）',
    );
    expect(formatDefaultBookFormatLabel('d16_210x285')).toBe(
      '大16开（210×285mm）',
    );
    expect(formatDefaultBookFormatLabel('k16_185x260')).toBe(
      '小16开（185×260mm）',
    );
    expect(formatDefaultBookFormatLabel(undefined)).toBe('线装（185×290mm）');
  });

  it('applies lineage style orthogonally on family layout without clobbering binding/paperSize or custom bio', () => {
    const base: FamilyLayoutConfigInput = {
      ...DEFAULT_FAMILY_LAYOUT,
      bindingStyle: 'hardcover',
      openDirection: 'left',
      paperSize: 'k16_185x260',
      biographyTemplate: {
        customized: true,
        personBlocks: [],
      } as FamilyLayoutConfigInput['biographyTemplate'],
    };

    const afterSu = applyLineageStyleOrthogonal(base, suPreset, '默认保管语');
    expect(afterSu.lineageStyle).toBe('su');
    expect(afterSu.bindingStyle).toBe('hardcover');
    expect(afterSu.openDirection).toBe('left');
    expect(afterSu.paperSize).toBe('k16_185x260');
    expect(afterSu.biographyTemplate?.customized).toBe(true);
    expect(afterSu.showBackCoverCustodyNote).toBe(false);

    const afterModern = applyLineageStyleOrthogonal(
      afterSu,
      modernPreset,
      '默认保管语',
    );
    expect(afterModern.lineageStyle).toBe('modern_double');
    expect(afterModern.bindingStyle).toBe('hardcover');
    expect(afterModern.paperSize).toBe('k16_185x260');
    expect(afterModern.showBackCoverCustodyNote).toBe(true);
    expect(afterModern.frontMatterDefaults?.summary).toBe('默认保管语');
  });

  it('keeps family layout as single source of truth when composing book layouts (ADR-0193)', () => {
    const familyLayout: FamilyLayoutConfigInput = {
      ...DEFAULT_FAMILY_LAYOUT,
      bindingStyle: 'thread',
      openDirection: 'right',
      paperSize: 'thread_185x290',
    };
    const initialDraft: BookWorkbenchDraft = {
      bookName: '桐梓毛台陈氏宗谱',
      volumeNo: '卷二',
      editor: '陈氏编委会',
      compilationDate: '2026年',
      startPageNo: 1,
      publishingMeta: {},
    };

    const afterBinding = applyBookOverrideLayoutPatch(
      initialDraft,
      resolveBindingChangePatch('hardcover', 'k16_185x260'),
    );
    expect(hasBookWorkbenchOverrides(afterBinding.publishingMeta)).toBe(true);

    const afterEuler = applyBookOverrideLineageStyle(
      afterBinding,
      familyLayout,
      eulerPreset,
      '妥善珍藏',
    );
    // ADR-0193：运行时合成始终以家族版式为准，忽略单册 layoutOverride
    const composedEuler = composeBookLayoutConfig(
      familyLayout,
      afterEuler.publishingMeta,
      afterEuler.startPageNo,
    );
    expect(composedEuler.bindingStyle).toBe('thread');
    expect(composedEuler.paperSize).toBe('thread_185x290');
    expect(composedEuler.lineageStyle).toBe('euler');

    const afterModern = applyBookOverrideLineageStyle(
      afterEuler,
      familyLayout,
      modernPreset,
      '妥善珍藏',
    );
    expect(afterModern.publishingMeta.showBackCoverCustodyNote).toBe(true);
    expect(afterModern.publishingMeta.summary).toBe('妥善珍藏');
    const reset = resetBookDraftToFamilyDefaults(afterModern);
    expect(hasBookWorkbenchOverrides(reset.publishingMeta)).toBe(false);
    expect(reset.bookName).toBe('桐梓毛台陈氏宗谱');
    expect(reset.volumeNo).toBe('卷二');
  });

  it('merges custom page background modes & images per page without clobbering sibling pages', () => {
    const fam1 = applyPageBgMode(DEFAULT_FAMILY_LAYOUT, 'cover', 'custom');
    const fam2 = applyPageBgImage(fam1, 'cover', 'https://cdn/cover.png');
    const fam3 = applyPageBgImage(fam2, 'title_page', 'https://cdn/title.png');
    expect(fam3.frontMatterDefaults?.customPageImages).toEqual({
      cover: 'https://cdn/cover.png',
      title_page: 'https://cdn/title.png',
    });
    const fam4 = applyPageBgImage(fam3, 'cover', undefined);
    expect(fam4.frontMatterDefaults?.customPageImages).toEqual({
      title_page: 'https://cdn/title.png',
    });

    const bookDraft: BookWorkbenchDraft = {
      bookName: '总谱',
      volumeNo: '卷一',
      editor: '',
      compilationDate: '',
      startPageNo: 1,
      publishingMeta: {},
    };
    const b1 = applyBookOverridePageBgMode(bookDraft, 'copyright', 'custom');
    const b2 = applyBookOverridePageBgImage(b1, 'copyright', 'https://cdn/cp.png');
    expect(b2.publishingMeta.customPageBgModes?.copyright).toBe('custom');
    expect(b2.publishingMeta.customPageImages?.copyright).toBe('https://cdn/cp.png');
  });

  it('projects consistent front-matter form values across family and book scopes', () => {
    const familyLayout = applyFamilyLayoutPatch(DEFAULT_FAMILY_LAYOUT, {
      paperSize: 'thread_185x290',
    });
    const famForm = resolveFamilyFrontMatterFormValues(
      familyLayout,
      '清河张氏',
      2026,
    );
    expect(famForm.bookName).toBe('清河张氏家谱');
    expect(famForm.bookFormat).toBe('线装（185×290mm）');
    expect(famForm.issueDate).toBe('2026年');

    const bookDraft: BookWorkbenchDraft = {
      bookName: '清河张氏分谱',
      volumeNo: '卷二',
      editor: '编委会',
      compilationDate: '2026年秋',
      startPageNo: 1,
      publishingMeta: {},
    };
    const composed = composeBookLayoutConfig(familyLayout, {}, 1);
    const bookForm = resolveBookFrontMatterFormValues(
      bookDraft,
      composed,
      familyLayout,
      2026,
    );
    expect(bookForm.bookFormat).toBe('线装（185×290mm）');
    expect(bookForm.bookName).toBe('清河张氏分谱');
  });

  it('clamps split percent and resolves spread navigation transitions cleanly', () => {
    expect(clampSplitPercent(Number.NaN)).toBe(DEFAULT_SPLIT_PERCENT);
    expect(clampSplitPercent(10)).toBe(MIN_SPLIT_PERCENT);
    expect(clampSplitPercent(95)).toBe(MAX_SPLIT_PERCENT);
    expect(clampSplitPercent(55)).toBe(55);

    expect(resolveTopTabChangeSpread('front_matter', 'lineage_tree')).toBe(
      'cover',
    );
    expect(resolveTopTabChangeSpread('layout', 'cover')).toBe('lineage_tree');
    expect(resolveTopTabChangeSpread('layout', 'lineage_table')).toBe(
      'lineage_table',
    );
    expect(resolveLayoutSectionInteractSpread('general', 'cover')).toBe(
      'copyright_toc',
    );
    expect(resolveLayoutSectionInteractSpread('biography', 'cover')).toBe(
      'lineage_table',
    );
  });

  it('restores showDiaoxian and showShixi when switching to chart-capable presets (euler / su / modern_double)', () => {
    const disabled = applyFamilyLayoutPatch(DEFAULT_FAMILY_LAYOUT, {
      showDiaoxian: false,
      showShixi: false,
    });
    expect(disabled.showDiaoxian).toBe(false);
    expect(disabled.showShixi).toBe(false);

    for (const preset of BOOK_STYLE_PRESETS) {
      const viaOrthogonal = applyLineageStyleOrthogonal(disabled, preset);
      expect(viaOrthogonal.showDiaoxian).toBe(true);
      expect(viaOrthogonal.showShixi).toBe(true);

      const viaPreset = applyBookStylePreset(disabled, preset);
      expect(viaPreset.showDiaoxian).toBe(true);
      expect(viaPreset.showShixi).toBe(true);
    }
  });
});

describe('createWorkbenchScopeAdapter (family & book dual adapters)', () => {
  it('routes family scope mutations, projections, debounce timing, and null reset through family adapter', async () => {
    const persisted: unknown[] = [];
    const source: FamilyWorkbenchSource = {
      scope: 'family',
      entityKey: 'proj-1',
      projectId: 'proj-1',
      familyName: '清河张氏',
      hallName: '百忍堂',
      junwang: '清河郡',
      initialLayout: { ...DEFAULT_FAMILY_LAYOUT },
      persist: async (next) => {
        persisted.push(next);
        return true;
      },
    };
    const adapter = createWorkbenchScopeAdapter(source);
    let snap = adapter.getInitialSnapshot();
    expect(adapter.hasOverrides(snap)).toBe(false);
    expect(adapter.getVolumeNo(snap)).toBe('卷一');
    expect(adapter.resetToFamilyDefaults(snap)).toBeNull();

    const textRes = adapter.changeFrontMatterText(snap, {
      bookName: '清河张氏总谱',
      volumeNo: '卷二',
    });
    expect(textRes.delayMs).toBe(WORKBENCH_TEXT_DEBOUNCE_MS);
    snap = textRes.snapshot;
    expect(adapter.getVolumeNo(snap)).toBe('卷二');

    const styleRes = adapter.changeFrontMatterStyle(snap, {
      coverStyle: 'modern',
      showBackCoverCustodyNote: true,
    });
    expect(styleRes.delayMs).toBe(WORKBENCH_DISCRETE_DEBOUNCE_MS);
    snap = styleRes.snapshot;

    const layoutRes = adapter.applyLayoutPatch(snap, { startPageNo: 5 });
    expect(layoutRes.delayMs).toBe(WORKBENCH_DISCRETE_DEBOUNCE_MS);
    snap = layoutRes.snapshot;

    const composed = adapter.composeLayout(snap, 2026);
    const fmValues = adapter.resolveFrontMatterValues(snap, composed, 2026);
    const previewBook = adapter.buildPreviewBook(snap, composed, '百忍堂');
    expect(fmValues.bookName).toBe('清河张氏总谱');
    expect(fmValues.coverStyle).toBe('modern');
    expect(previewBook.startPageNo).toBe(5);
    expect(previewBook.volumeNo).toBe('卷二');

    await adapter.persist({ snapshot: snap });
    expect(persisted).toHaveLength(1);
  });

  it('routes book scope overrides, archiveCode, immediate discrete saves, and resetToFamilyDefaults through book adapter', async () => {
    const persisted: Array<{ draft: BookWorkbenchDraft; replace?: boolean }> = [];
    let resetNotified = false;
    const source: BookWorkbenchSource = {
      scope: 'book',
      entityKey: 'book-1',
      projectId: 'proj-1',
      bookId: 'book-1',
      familyName: '清河张氏',
      hallName: '百忍堂',
      familyLayout: { ...DEFAULT_FAMILY_LAYOUT },
      initialDraft: {
        bookName: '清河张氏分谱',
        volumeNo: '卷一',
        editor: '编委会',
        compilationDate: '2026年',
        startPageNo: 1,
        publishingMeta: {},
      },
      persist: async (draft, opts) => {
        persisted.push({ draft, replace: opts?.replacePublishingMeta });
        return true;
      },
      onResetComplete: () => {
        resetNotified = true;
      },
    };
    const adapter = createWorkbenchScopeAdapter(source);
    let snap = adapter.getInitialSnapshot();
    expect(adapter.hasOverrides(snap)).toBe(false);

    const textRes = adapter.changeFrontMatterText(snap, {
      bookName: '清河张氏东房谱',
      archiveCode: 'ARC-001',
    });
    expect(textRes.delayMs).toBe(WORKBENCH_TEXT_DEBOUNCE_MS);
    snap = textRes.snapshot;
    expect(adapter.getArchiveCode(snap)).toBe('ARC-001');

    const styleRes = adapter.changeFrontMatterStyle(snap, {
      coverPattern: 'pattern_1',
      titleStyle: 'modern',
    });
    expect(styleRes.delayMs).toBe(0);
    snap = styleRes.snapshot;
    expect(adapter.hasOverrides(snap)).toBe(true);

    const composed = adapter.composeLayout(snap, 2026);
    const previewBook = adapter.buildPreviewBook(snap, composed, '百忍堂');
    expect(previewBook.bookName).toBe('清河张氏东房谱');
    expect(composed.coverPattern).toBe('pattern_1');

    const resetRes = adapter.resetToFamilyDefaults(snap);
    expect(resetRes).not.toBeNull();
    expect(resetRes?.delayMs).toBe(0);
    expect(resetRes?.replacePublishingMeta).toBe(true);
    snap = resetRes!.snapshot;
    expect(adapter.hasOverrides(snap)).toBe(false);

    await adapter.persist({
      snapshot: snap,
      replacePublishingMeta: resetRes!.replacePublishingMeta,
    });
    adapter.notifyResetComplete();
    expect(persisted).toHaveLength(1);
    expect(persisted[0]?.replace).toBe(true);
    expect(resetNotified).toBe(true);
  });

  it('merges customPageBackgroundColors and customPageDirections per page across family and book scopes (ADR-0208)', () => {
    const fam1 = applyPageBgColor(DEFAULT_FAMILY_LAYOUT, 'cover', '#132220');
    const fam2 = applyPageDirection(fam1, 'cover', 'horizontal');
    expect(fam2.frontMatterDefaults?.customPageBackgroundColors).toEqual({
      cover: '#132220',
    });
    expect(fam2.frontMatterDefaults?.customPageDirections).toEqual({
      cover: 'horizontal',
    });
    const famForm = resolveFamilyFrontMatterFormValues(fam2, '毛台陈氏', 2026);
    expect(famForm.customPageBackgroundColors.cover).toBe('#132220');
    expect(famForm.customPageDirections.cover).toBe('horizontal');

    const draft: BookWorkbenchDraft = {
      bookName: '总谱',
      volumeNo: '卷一',
      editor: '',
      compilationDate: '',
      startPageNo: 1,
      publishingMeta: {},
    };
    const b1 = applyBookOverridePageBgColor(draft, 'title_page', '#FAF7F2');
    const b2 = applyBookOverridePageDirection(b1, 'title_page', 'vertical');
    expect(b2.publishingMeta.customPageBackgroundColors?.title_page).toBe(
      '#FAF7F2',
    );
    expect(b2.publishingMeta.customPageDirections?.title_page).toBe('vertical');
  });

  it('persists cover_inside/back_cover_inside none preset and clears stale custom bg overrides when switching cover preset', () => {
    const bookDraft: BookWorkbenchDraft = {
      bookName: '毛台陈氏宗谱',
      volumeNo: '卷一',
      editor: '编委会',
      compilationDate: '2026年',
      startPageNo: 1,
      publishingMeta: {
        customPageBgModes: { cover: 'custom' },
        customPageImages: { cover: 'https://cdn/stale-cover.jpg' },
        customPageBackgroundColors: { cover: '#123456' },
      },
    };
    const adapter = createWorkbenchScopeAdapter({
      scope: 'book',
      entityKey: 'book:1',
      projectId: 'proj-1',
      bookId: 'book-1',
      familyName: '陈氏',
      hallName: '颍川堂',
      initialDraft: bookDraft,
      familyLayout: DEFAULT_FAMILY_LAYOUT,
      persist: async () => true,
    });
    const snap0 = adapter.getInitialSnapshot();
    const res1 = adapter.changeFrontMatterStyle(snap0, {
      coverInsidePreset: 'none',
      backCoverInsidePreset: 'none',
    });
    const layout1 = adapter.composeLayout(res1.snapshot, 2026);
    const form1 = adapter.resolveFrontMatterValues(res1.snapshot, layout1, 2026);
    expect(form1.coverInsidePreset).toBe('none');
    expect(form1.backCoverInsidePreset).toBe('none');

    const res2 = adapter.changeFrontMatterStyle(res1.snapshot, {
      coverStyle: 'cinnabar_gold',
      resetBgModeToDefault: 'cover',
    });
    const layout2 = adapter.composeLayout(res2.snapshot, 2026);
    const form2 = adapter.resolveFrontMatterValues(res2.snapshot, layout2, 2026);
    expect(form2.coverStyle).toBe('cinnabar_gold');
    expect(layout2.publishingMeta?.customPageBgModes?.cover).toBe('default');
    expect(layout2.publishingMeta?.customPageImages?.cover).toBe('');
    expect(layout2.publishingMeta?.customPageBackgroundColors?.cover).toBe('');
  });
});
