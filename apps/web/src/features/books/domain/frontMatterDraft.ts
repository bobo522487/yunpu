import { DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import { sanitizeVolumeNo } from '../bookFormat';
import { normalizeStartPageNo } from './bookLayoutPresets';
import type {
  BookLayoutConfig,
  BookMetaInput,
  BookPublishingMeta,
} from '../types';

/**
 * Pure draft state module for Cover Spread (封面组) and Title Spread (扉页组)
 * metadata editing, extracted from `BookMetaModal.tsx` so defaulting and
 * sanitization rules can be tested in-process.
 */

export interface FrontMatterDraftState {
  bookName: string;
  headerName: string;
  hallName: string;
  volumeNo: string;
  editor: string;
  compilationDate: string;
  bindingStyle: BookLayoutConfig['bindingStyle'];
  openDirection: 'right' | 'left';
  paperSize: BookLayoutConfig['paperSize'];
  startPageNo: number;
  publishingMeta: BookPublishingMeta;
}

export function buildInitialFrontMatterDraft(
  mode: 'create' | 'edit',
  initialValue?: Partial<BookMetaInput>,
  layoutConfig?: BookLayoutConfig,
  todayIso?: string,
): FrontMatterDraftState {
  const today = todayIso ?? new Date().toISOString().slice(0, 10);
  const basePub =
    initialValue?.publishingMeta ??
    layoutConfig?.publishingMeta ??
    DEFAULT_BOOK_LAYOUT.publishingMeta ??
    {};

  const baseBinding =
    initialValue?.bindingStyle ??
    layoutConfig?.bindingStyle ??
    DEFAULT_BOOK_LAYOUT.bindingStyle;
  const baseDirection =
    initialValue?.openDirection ??
    layoutConfig?.openDirection ??
    (baseBinding === 'thread' ? 'right' : 'left');
  const rawPaperSize =
    initialValue?.paperSize ??
    layoutConfig?.paperSize ??
    (baseBinding === 'thread' ? 'thread_185x290' : 'd16_210x285');
  const basePaperSize: BookLayoutConfig['paperSize'] =
    rawPaperSize === 'thread_185x290' ||
    rawPaperSize === 'd16_210x285' ||
    rawPaperSize === 'a4_210x297' ||
    rawPaperSize === 'k16_185x260'
      ? rawPaperSize
      : baseBinding === 'thread'
        ? 'thread_185x290'
        : 'd16_210x285';

  return {
    bookName: initialValue?.bookName ?? '',
    headerName: initialValue?.headerName ?? '',
    hallName: initialValue?.hallName ?? '',
    volumeNo:
      initialValue?.volumeNo !== undefined
        ? sanitizeVolumeNo(initialValue.volumeNo)
        : mode === 'create'
          ? '卷一'
          : '',
    editor: initialValue?.editor ?? '',
    compilationDate:
      initialValue?.compilationDate ?? (mode === 'create' ? today : ''),
    bindingStyle: baseBinding,
    openDirection: baseDirection,
    paperSize: basePaperSize,
    startPageNo: normalizeStartPageNo(
      initialValue?.startPageNo ?? layoutConfig?.startPageNo,
    ),
    publishingMeta: {
      ...basePub,
      ...(basePub.pageTemplates
        ? { pageTemplates: { ...basePub.pageTemplates } }
        : {}),
      ...(basePub.fieldStyles
        ? { fieldStyles: { ...basePub.fieldStyles } }
        : {}),
    },
  };
}
