import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Loader2, RotateCcw } from 'lucide-react';
import {
  composeBookLayoutConfig,
  createEmptyBookSections,
  type BookPaperSize,
  type BookPublishingMeta,
  type FamilyFrontMatterDefaults,
  type FamilyLayoutConfigInput,
  type FrontMatterBgPageKey,
} from '@yunpu/shared';
import { Button } from '@/components/ui/button';
import {
  buildFrontMatterPages,
  FRONT_MATTER_CUSTODY_NOTE,
  TITLE_PAGE_VISIBILITY_OPTIONS,
} from '../domain/bookFrontMatter';
import { buildLiveLayoutPreviewPages } from '../domain/bookLayoutPreviewData';
import type { BookStylePreset } from '../domain/bookLayoutPresets';
import {
  resolveTargetPreviewPageForSettingsFocus,
  type BookSettingsPreviewFocus,
} from '../domain/bookSettingsPreviewJump';
import { BookBindingAndStylePicker } from '../components/BookBindingAndStylePicker';
import {
  BookModeMobileBar,
  BookModeSegmentedBar,
  FAMILY_SETTINGS_MODE_OPTIONS,
} from '../components/BookModeSegmentedBar';
import { BookPreviewResizeHandle } from '../components/BookPreviewResizeHandle';
import { BookUnifiedReaderStage } from '../components/BookUnifiedReaderStage';
import {
  BookLayoutSettingsPanel,
  type LayoutSettingsTab,
} from '../components/BookLayoutSettingsPanel';
import { useBookPreviewPaneWidth } from '../hooks/useBookPreviewPaneWidth';
import type { BookLayoutConfig, BookRecord, CompiledPage } from '../types';
import { useAutoSaveQueue } from '../../project/hooks/useAutoSaveQueue';
import {
  applyBookOverrideLayoutPatch,
  applyBookOverrideLineageStyle,
  applyBookOverridePageBgImage,
  applyBookOverridePageBgMode,
  applyFamilyLayoutPatch,
  applyFrontMatterDefaultsPatch,
  applyLineageStyleOrthogonal,
  applyPageBgImage,
  applyPageBgMode,
  formatDefaultBookFormatLabel,
  hasBookWorkbenchOverrides,
  PREVIEW_SPREAD_IDS,
  resetBookDraftToFamilyDefaults,
  resolveBindingChangePatch,
  resolveBookFrontMatterFormValues,
  resolveFamilyFrontMatterFormValues,
  resolveLayoutSectionInteractSpread,
  resolveTopTabChangeSpread,
  type BookWorkbenchDraft,
  type UnifiedPreviewSpreadId,
} from './bookStyleWorkbenchModel';
import {
  FrontMatterSettingsForm,
  type FrontMatterStylePatch,
  type FrontMatterTextFieldPatch,
} from './FrontMatterSettingsForm';
import { MiniInputRow, type WorkbenchAssetUploader } from './WorkbenchFormRows';

export type BookContextualSettingsSection =
  | 'global'
  | FrontMatterBgPageKey
  | 'toc'
  | 'index'
  | 'lineage_tree'
  | 'lineage_table';

const TEXT_DEBOUNCE_MS = 600;
const DISCRETE_DEBOUNCE_MS = 220;

export interface WorkbenchSaveError {
  message: string;
  canRefresh?: boolean;
}

export interface FamilyWorkbenchSource {
  scope: 'family';
  entityKey: string;
  projectId: string;
  familyName: string;
  hallName: string;
  junwang: string;
  initialLayout: FamilyLayoutConfigInput;
  persist: (nextLayout: FamilyLayoutConfigInput) => Promise<boolean>;
}

export interface BookWorkbenchSource {
  scope: 'book';
  entityKey: string;
  projectId: string;
  bookId: string;
  familyName: string;
  hallName: string;
  familyLayout: FamilyLayoutConfigInput;
  initialDraft: BookWorkbenchDraft;
  headerName?: string;
  sections?: BookRecord['sections'];
  updatedAt?: string;
  qrImageDataUrl?: string;
  qrUrl?: string;
  persist: (
    nextDraft: BookWorkbenchDraft,
    options?: { replacePublishingMeta?: boolean },
  ) => Promise<boolean>;
  onResetComplete?: () => void;
}

export type BookStyleWorkbenchSource =
  | FamilyWorkbenchSource
  | BookWorkbenchSource;

export interface BookStyleWorkbenchProps {
  source: BookStyleWorkbenchSource;
  canEdit: boolean;
  readonlyReason?: string | null;
  saveError?: WorkbenchSaveError | null;
  externalSaveStatus?: 'idle' | 'saving' | 'saved' | 'error';
  onRefreshLatest?: () => void;
  uploadAsset: WorkbenchAssetUploader;
  embeddedPanel?: 'cover' | 'layout';
  /** 单册上下文编辑区按模块切片渲染（ADR-0188） */
  contextSection?: BookContextualSettingsSection;
  initialPanel?: 'cover' | 'layout';
  initialLayoutDialog?: { kind: 'tocStyle' | 'indexTableStyle'; seq: number } | null;
  onLayoutDialogConsumed?: () => void;
  onPreviewFocus?: (focus: BookSettingsPreviewFocus) => void;
  headerLeading?: React.ReactNode;
  headerBadge?: string;
  containerTestId?: string;
}

/**
 * 谱书版式工作台（BookStyleWorkbench）——统一家族默认版式母版与单册谱书覆写的单一 deep module。
 */
export const BookStyleWorkbench: React.FC<BookStyleWorkbenchProps> = ({
  source,
  canEdit,
  readonlyReason,
  saveError,
  externalSaveStatus,
  onRefreshLatest,
  uploadAsset,
  embeddedPanel,
  contextSection,
  initialPanel = 'cover',
  initialLayoutDialog,
  onLayoutDialogConsumed,
  onPreviewFocus,
  headerLeading,
  headerBadge,
  containerTestId,
}) => {
  const isFamily = source.scope === 'family';
  const isEmbedded = embeddedPanel !== undefined || contextSection !== undefined;

  const [familyDraftState, setFamilyDraftState] = useState<{
    entityKey: string;
    layout: FamilyLayoutConfigInput;
  } | null>(null);
  const [bookDraftState, setBookDraftState] = useState<{
    entityKey: string;
    draft: BookWorkbenchDraft;
  } | null>(null);

  const currentFamilyLayout: FamilyLayoutConfigInput =
    source.scope === 'family'
      ? familyDraftState && familyDraftState.entityKey === source.entityKey
        ? familyDraftState.layout
        : source.initialLayout
      : source.familyLayout;

  const currentBookDraft: BookWorkbenchDraft | null =
    source.scope === 'book'
      ? bookDraftState && bookDraftState.entityKey === source.entityKey
        ? bookDraftState.draft
        : source.initialDraft
      : null;

  const familyLayoutRef = useRef(currentFamilyLayout);
  familyLayoutRef.current = currentFamilyLayout;
  const bookDraftRef = useRef(currentBookDraft);
  bookDraftRef.current = currentBookDraft;

  const persistFamily = useCallback(
    async (next: FamilyLayoutConfigInput): Promise<boolean> => {
      if (!canEdit || source.scope !== 'family') return true;
      return source.persist(next);
    },
    [canEdit, source],
  );

  const persistBook = useCallback(
    async (payload: {
      draft: BookWorkbenchDraft;
      replacePublishingMeta?: boolean;
    }): Promise<boolean> => {
      if (!canEdit || source.scope !== 'book') return true;
      return source.persist(payload.draft, {
        replacePublishingMeta: payload.replacePublishingMeta,
      });
    },
    [canEdit, source],
  );

  const familyAutoSave = useAutoSaveQueue(persistFamily);
  const bookAutoSave = useAutoSaveQueue(persistBook);

  const prevEntityKeyRef = useRef(source.entityKey);
  useEffect(() => {
    if (prevEntityKeyRef.current !== source.entityKey) {
      prevEntityKeyRef.current = source.entityKey;
      familyAutoSave.cancel();
      bookAutoSave.cancel();
      setFamilyDraftState(null);
      setBookDraftState(null);
    }
  }, [source.entityKey, familyAutoSave, bookAutoSave]);

  const [activeTopTab, setActiveTopTab] = useState<'front_matter' | 'layout'>(
    (embeddedPanel ?? initialPanel) === 'layout' ? 'layout' : 'front_matter',
  );
  const [mobilePane, setMobilePane] = useState<'settings' | 'preview'>(
    'settings',
  );
  const [activeSpreadId, setActiveSpreadIdState] =
    useState<UnifiedPreviewSpreadId>(
      (embeddedPanel ?? initialPanel) === 'layout' ? 'lineage_tree' : 'cover',
    );
  const [previewTargetPage, setPreviewTargetPage] = useState<number | null>(
    null,
  );
  const [previewTargetSeq, setPreviewTargetSeq] = useState(0);

  const frontMatterSectionRef = useRef<HTMLElement | null>(null);
  const layoutSectionRef = useRef<HTMLElement | null>(null);

  const activeSettingsPanel: 'cover' | 'layout' =
    embeddedPanel ?? (activeTopTab === 'layout' ? 'layout' : 'cover');

  const currentYear = useMemo(() => new Date().getFullYear(), []);
  const liveHallName = source.hallName.trim();

  const composedLayout = useMemo<BookLayoutConfig>(() => {
    if (source.scope === 'family') {
      const defaults = currentFamilyLayout.frontMatterDefaults ?? {};
      const isModernPreset =
        currentFamilyLayout.lineageStyle === 'modern_double';
      const uploadedQr =
        (defaults.copyrightQrImageUrl ?? '').trim() || undefined;
      return composeBookLayoutConfig(
        currentFamilyLayout,
        {
          junwang: source.junwang.trim() || undefined,
          showBackCoverJunwang:
            currentFamilyLayout.showBackCoverJunwang ?? isModernPreset,
          showBackCoverHallName:
            currentFamilyLayout.showBackCoverHallName ?? isModernPreset,
          showBackCoverCustodyNote:
            currentFamilyLayout.showBackCoverCustodyNote ?? isModernPreset,
          showCopyrightQr: Boolean(uploadedQr),
          copyrightQrImageUrl: uploadedQr,
          ...(defaults.volumeTitle === undefined ? { volumeTitle: '总谱' } : {}),
          ...(defaults.editionRound === undefined
            ? { editionRound: '初修' }
            : {}),
          ...(defaults.issueDate === undefined
            ? { issueDate: `${currentYear}年` }
            : {}),
          ...(defaults.bookFormat === undefined
            ? {
                bookFormat: formatDefaultBookFormatLabel(
                  currentFamilyLayout.paperSize,
                ),
              }
            : {}),
          ...(defaults.printSheets === undefined
            ? { printSheets: '162页' }
            : {}),
          ...(defaults.printRun === undefined ? { printRun: '100本' } : {}),
        },
        currentFamilyLayout.defaultStartPageNo ?? 1,
      );
    }
    const draft = currentBookDraft!;
    return composeBookLayoutConfig(
      source.familyLayout,
      draft.publishingMeta,
      draft.startPageNo,
    );
  }, [source, currentFamilyLayout, currentBookDraft, currentYear]);

  const frontMatterValues = useMemo(() => {
    if (source.scope === 'family') {
      return resolveFamilyFrontMatterFormValues(
        currentFamilyLayout,
        source.familyName,
        currentYear,
      );
    }
    return resolveBookFrontMatterFormValues(
      currentBookDraft!,
      composedLayout,
      source.familyLayout,
      currentYear,
    );
  }, [
    source,
    currentFamilyLayout,
    currentBookDraft,
    composedLayout,
    currentYear,
  ]);

  const effectiveVolumeNo =
    source.scope === 'family'
      ? (currentFamilyLayout.defaultVolumeNo ?? '卷一')
      : currentBookDraft!.volumeNo;

  const hasOverrides = useMemo(
    () =>
      source.scope === 'book' &&
      hasBookWorkbenchOverrides(currentBookDraft?.publishingMeta),
    [source.scope, currentBookDraft],
  );

  const previewBook = useMemo<BookRecord>(() => {
    if (source.scope === 'family') {
      const familyLabel = source.familyName.trim() || '家族';
      const defaults = currentFamilyLayout.frontMatterDefaults ?? {};
      const title =
        defaults.bookName !== undefined
          ? defaults.bookName
          : `${familyLabel}家谱`;
      const editor =
        defaults.editor !== undefined
          ? defaults.editor
          : `${familyLabel}编纂委员会`;
      return {
        id: `family-unified-preview-${source.projectId}`,
        projectId: source.projectId,
        folderId: null,
        bookName: title,
        headerName: title,
        hallName: liveHallName,
        volumeNo: effectiveVolumeNo,
        editor,
        compilationDate: defaults.compilationDate ?? '',
        sections: createEmptyBookSections(),
        publishingMeta: composedLayout.publishingMeta,
        startPageNo: currentFamilyLayout.defaultStartPageNo ?? 1,
        layoutConfig: composedLayout,
        seq: 0,
        version: 1,
        createdAt: '',
        updatedAt: '',
      };
    }
    const draft = currentBookDraft!;
    const fallbackName = source.familyName
      ? `${source.familyName}家谱`
      : '家族谱书';
    return {
      id: source.bookId,
      bookName: draft.bookName.trim() || fallbackName,
      headerName:
        source.headerName?.trim() || draft.bookName.trim() || fallbackName,
      hallName: liveHallName,
      volumeNo: draft.volumeNo.trim() || '卷一',
      editor: draft.editor.trim(),
      compilationDate: draft.compilationDate.trim(),
      sections: source.sections ?? createEmptyBookSections(),
      publishingMeta: composedLayout.publishingMeta,
      startPageNo: draft.startPageNo,
      layoutConfig: composedLayout,
      updatedAt: source.updatedAt ?? '',
    };
  }, [
    source,
    currentFamilyLayout,
    currentBookDraft,
    composedLayout,
    effectiveVolumeNo,
    liveHallName,
  ]);

  const frontMatterPages = useMemo(() => {
    if (isEmbedded) return null;
    const qrDataUrl =
      source.scope === 'family'
        ? frontMatterValues.copyrightQrImageUrl
        : composedLayout.publishingMeta?.copyrightQrImageUrl ||
          source.qrImageDataUrl;
    return buildFrontMatterPages(previewBook, {
      resolvedHall: liveHallName,
      qrImageDataUrl: qrDataUrl,
      qrUrl: source.scope === 'book' ? source.qrUrl : undefined,
    });
  }, [
    isEmbedded,
    source,
    previewBook,
    liveHallName,
    frontMatterValues.copyrightQrImageUrl,
    composedLayout.publishingMeta?.copyrightQrImageUrl,
  ]);

  const interiorBundle = useMemo(
    () =>
      isEmbedded
        ? null
        : buildLiveLayoutPreviewPages(previewBook, composedLayout),
    [isEmbedded, previewBook, composedLayout],
  );

  const previewStagePages = useMemo<CompiledPage[]>(() => {
    if (!frontMatterPages || !interiorBundle) return [];
    const ordered: CompiledPage[] = [
      frontMatterPages.coverSpread[0],
      frontMatterPages.insideSpread[0],
      frontMatterPages.titleSpread[0],
      frontMatterPages.titleSpread[1],
      ...interiorBundle.allPages,
      frontMatterPages.insideSpread[1],
      frontMatterPages.coverSpread[1],
    ];
    return ordered.map((page, index) => ({
      ...page,
      pageNo: index + 1,
    }));
  }, [frontMatterPages, interiorBundle]);

  const previewStagePagesRef = useRef(previewStagePages);
  previewStagePagesRef.current = previewStagePages;

  const focusSpread = useCallback(
    (spreadId: UnifiedPreviewSpreadId) => {
      setActiveSpreadIdState(spreadId);
      onPreviewFocus?.(spreadId);
      if (!isEmbedded) {
        const target = resolveTargetPreviewPageForSettingsFocus(
          previewStagePagesRef.current,
          spreadId,
        );
        if (target != null) {
          setPreviewTargetPage(target);
          setPreviewTargetSeq((seq) => seq + 1);
        }
      }
    },
    [isEmbedded, onPreviewFocus],
  );

  useEffect(() => {
    if (isEmbedded) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const idx = PREVIEW_SPREAD_IDS.indexOf(activeSpreadId);
      const delta = e.key === 'ArrowRight' ? 1 : -1;
      const next = PREVIEW_SPREAD_IDS[idx + delta];
      if (next) {
        e.preventDefault();
        focusSpread(next);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isEmbedded, activeSpreadId, focusSpread]);

  const commitFamily = useCallback(
    (nextLayout: FamilyLayoutConfigInput, delayMs: number) => {
      if (!canEdit || source.scope !== 'family') return;
      familyLayoutRef.current = nextLayout;
      setFamilyDraftState({ entityKey: source.entityKey, layout: nextLayout });
      familyAutoSave.schedule(nextLayout, delayMs);
    },
    [canEdit, source, familyAutoSave],
  );

  const commitBook = useCallback(
    (
      nextDraft: BookWorkbenchDraft,
      delayMs: number,
      replacePublishingMeta?: boolean,
    ) => {
      if (!canEdit || source.scope !== 'book') return;
      bookDraftRef.current = nextDraft;
      setBookDraftState({ entityKey: source.entityKey, draft: nextDraft });
      bookAutoSave.schedule(
        { draft: nextDraft, replacePublishingMeta },
        delayMs,
      );
    },
    [canEdit, source, bookAutoSave],
  );

  const flushNow = useCallback(() => {
    if (source.scope === 'family') {
      familyAutoSave.flushNow();
    } else {
      bookAutoSave.flushNow();
    }
  }, [source.scope, familyAutoSave, bookAutoSave]);

  const handleSelectBinding = useCallback(
    (binding: 'thread' | 'hardcover') => {
      const currentPaperSize =
        source.scope === 'family'
          ? familyLayoutRef.current.paperSize
          : composedLayout.paperSize;
      const patch = resolveBindingChangePatch(binding, currentPaperSize);
      if (source.scope === 'family') {
        commitFamily(
          applyFamilyLayoutPatch(familyLayoutRef.current, patch),
          DISCRETE_DEBOUNCE_MS,
        );
      } else {
        commitBook(
          applyBookOverrideLayoutPatch(bookDraftRef.current!, patch),
          0,
        );
      }
      focusSpread('cover');
    },
    [source.scope, composedLayout.paperSize, commitFamily, commitBook, focusSpread],
  );

  const handleSelectPaperSize = useCallback(
    (paperSize: BookPaperSize) => {
      if (source.scope === 'family') {
        commitFamily(
          applyFamilyLayoutPatch(familyLayoutRef.current, { paperSize }),
          DISCRETE_DEBOUNCE_MS,
        );
      } else {
        commitBook(
          applyBookOverrideLayoutPatch(bookDraftRef.current!, { paperSize }),
          0,
        );
      }
      focusSpread('cover');
    },
    [source.scope, commitFamily, commitBook, focusSpread],
  );

  const handleSelectPreset = useCallback(
    (preset: BookStylePreset) => {
      if (source.scope === 'family') {
        commitFamily(
          applyLineageStyleOrthogonal(
            familyLayoutRef.current,
            preset,
            FRONT_MATTER_CUSTODY_NOTE,
          ),
          DISCRETE_DEBOUNCE_MS,
        );
      } else {
        commitBook(
          applyBookOverrideLineageStyle(
            bookDraftRef.current!,
            source.familyLayout,
            preset,
            FRONT_MATTER_CUSTODY_NOTE,
          ),
          0,
        );
      }
      focusSpread('lineage_tree');
    },
    [source, commitFamily, commitBook, focusSpread],
  );

  const handleLayoutPanelPatch = useCallback(
    (patch: Partial<BookLayoutConfig>) => {
      if (source.scope === 'family') {
        const { startPageNo, ...rest } = patch;
        commitFamily(
          applyFamilyLayoutPatch(familyLayoutRef.current, {
            ...rest,
            ...(startPageNo !== undefined
              ? { defaultStartPageNo: startPageNo }
              : {}),
          }),
          DISCRETE_DEBOUNCE_MS,
        );
      } else {
        commitBook(
          applyBookOverrideLayoutPatch(bookDraftRef.current!, patch),
          0,
        );
      }
    },
    [source.scope, commitFamily, commitBook],
  );

  const handleVolumeNoChange = useCallback(
    (nextVol: string) => {
      if (source.scope === 'family') {
        commitFamily(
          applyFamilyLayoutPatch(familyLayoutRef.current, {
            defaultVolumeNo: nextVol,
          }),
          DISCRETE_DEBOUNCE_MS,
        );
      } else {
        commitBook({ ...bookDraftRef.current!, volumeNo: nextVol }, 0);
      }
    },
    [source.scope, commitFamily, commitBook],
  );

  const handleFrontMatterTextChange = useCallback(
    (patch: FrontMatterTextFieldPatch) => {
      if (source.scope === 'family') {
        const { volumeNo, ...defaultPatch } = patch;
        let next = familyLayoutRef.current;
        if (volumeNo !== undefined) {
          next = applyFamilyLayoutPatch(next, { defaultVolumeNo: volumeNo });
        }
        if (Object.keys(defaultPatch).length > 0) {
          next = applyFrontMatterDefaultsPatch(
            next,
            defaultPatch as Partial<FamilyFrontMatterDefaults>,
          );
        }
        commitFamily(next, TEXT_DEBOUNCE_MS);
      } else {
        const {
          bookName,
          volumeNo,
          editor,
          compilationDate,
          ...metaPatch
        } = patch;
        const prev = bookDraftRef.current!;
        const next: BookWorkbenchDraft = {
          ...prev,
          ...(bookName !== undefined ? { bookName } : {}),
          ...(volumeNo !== undefined ? { volumeNo } : {}),
          ...(editor !== undefined ? { editor } : {}),
          ...(compilationDate !== undefined ? { compilationDate } : {}),
          ...(Object.keys(metaPatch).length > 0
            ? {
                publishingMeta: {
                  ...prev.publishingMeta,
                  ...(metaPatch as Partial<BookPublishingMeta>),
                },
              }
            : {}),
        };
        commitBook(next, TEXT_DEBOUNCE_MS);
      }
    },
    [source.scope, commitFamily, commitBook],
  );

  const handleFrontMatterStyleChange = useCallback(
    (patch: FrontMatterStylePatch, immediate = false) => {
      const delayMs = immediate ? 0 : DISCRETE_DEBOUNCE_MS;
      if (source.scope === 'family') {
        const cur = familyLayoutRef.current;
        const curDefaults = cur.frontMatterDefaults ?? {};
        const nextLayoutPatch: Partial<FamilyLayoutConfigInput> = {};
        const nextDefaultsPatch: Partial<FamilyFrontMatterDefaults> = {};

        if (patch.coverStyle !== undefined || patch.titleStyle !== undefined) {
          nextLayoutPatch.pageTemplates = {
            ...(cur.pageTemplates ?? {}),
            ...(patch.coverStyle !== undefined ? { cover: patch.coverStyle } : {}),
            ...(patch.titleStyle !== undefined ? { title: patch.titleStyle } : {}),
          };
        }
        if (patch.coverPattern !== undefined) {
          nextLayoutPatch.coverPattern = patch.coverPattern;
        }
        if (patch.coverTitleSlipStyle !== undefined) {
          nextLayoutPatch.coverTitleSlipStyle = patch.coverTitleSlipStyle;
        }
        if (patch.showCoverJunwang !== undefined) {
          nextLayoutPatch.showCoverJunwang = patch.showCoverJunwang;
        }
        if (patch.showCoverHallName !== undefined) {
          nextLayoutPatch.showCoverHallName = patch.showCoverHallName;
        }
        for (const item of TITLE_PAGE_VISIBILITY_OPTIONS) {
          if (patch[item.key] !== undefined) {
            nextLayoutPatch[item.key] = patch[item.key];
          }
        }
        if (patch.showBackCoverJunwang !== undefined) {
          nextLayoutPatch.showBackCoverJunwang = patch.showBackCoverJunwang;
        }
        if (patch.showBackCoverHallName !== undefined) {
          nextLayoutPatch.showBackCoverHallName = patch.showBackCoverHallName;
        }
        if (patch.showBackCoverSeal !== undefined) {
          nextLayoutPatch.showBackCoverSeal = patch.showBackCoverSeal;
        }
        if (patch.showBackCoverCustodyNote !== undefined) {
          nextLayoutPatch.showBackCoverCustodyNote =
            patch.showBackCoverCustodyNote;
          if (patch.showBackCoverCustodyNote) {
            nextDefaultsPatch.summary = FRONT_MATTER_CUSTODY_NOTE;
          }
        }
        if (patch.showCopyrightQr !== undefined) {
          nextDefaultsPatch.showCopyrightQr = patch.showCopyrightQr;
        }
        if ('copyrightQrImageUrl' in patch) {
          nextDefaultsPatch.copyrightQrImageUrl = patch.copyrightQrImageUrl;
        }
        if (patch.resetBgModeToDefault) {
          nextDefaultsPatch.customPageBgModes = {
            ...(curDefaults.customPageBgModes ?? {}),
            [patch.resetBgModeToDefault]: 'default',
          };
        }

        let next = cur;
        if (Object.keys(nextLayoutPatch).length > 0) {
          next = applyFamilyLayoutPatch(next, nextLayoutPatch);
        }
        if (Object.keys(nextDefaultsPatch).length > 0) {
          next = applyFrontMatterDefaultsPatch(next, nextDefaultsPatch);
        }
        commitFamily(next, delayMs);
      } else {
        const prev = bookDraftRef.current!;
        let next = prev;
        const layoutPatch: Partial<BookLayoutConfig> = {};
        const metaPatch: Partial<BookPublishingMeta> = {};

        if (patch.coverStyle !== undefined || patch.titleStyle !== undefined) {
          metaPatch.pageTemplates = {
            ...(prev.publishingMeta.pageTemplates ?? {}),
            ...(patch.coverStyle !== undefined ? { cover: patch.coverStyle } : {}),
            ...(patch.titleStyle !== undefined ? { title: patch.titleStyle } : {}),
          };
        }
        if (patch.coverPattern !== undefined) {
          layoutPatch.coverPattern = patch.coverPattern;
        }
        if (patch.coverTitleSlipStyle !== undefined) {
          layoutPatch.coverTitleSlipStyle = patch.coverTitleSlipStyle;
        }
        if (patch.showCoverJunwang !== undefined) {
          layoutPatch.showCoverJunwang = patch.showCoverJunwang;
        }
        if (patch.showCoverHallName !== undefined) {
          layoutPatch.showCoverHallName = patch.showCoverHallName;
        }
        for (const item of TITLE_PAGE_VISIBILITY_OPTIONS) {
          if (patch[item.key] !== undefined) {
            metaPatch[item.key] = patch[item.key];
          }
        }
        if (patch.showBackCoverJunwang !== undefined) {
          metaPatch.showBackCoverJunwang = patch.showBackCoverJunwang;
        }
        if (patch.showBackCoverHallName !== undefined) {
          metaPatch.showBackCoverHallName = patch.showBackCoverHallName;
        }
        if (patch.showBackCoverSeal !== undefined) {
          metaPatch.showBackCoverSeal = patch.showBackCoverSeal;
        }
        if (patch.showBackCoverCustodyNote !== undefined) {
          metaPatch.showBackCoverCustodyNote = patch.showBackCoverCustodyNote;
          if (
            patch.showBackCoverCustodyNote &&
            prev.publishingMeta.summary === undefined
          ) {
            metaPatch.summary = FRONT_MATTER_CUSTODY_NOTE;
          }
        }
        if (patch.showCopyrightQr !== undefined) {
          metaPatch.showCopyrightQr = patch.showCopyrightQr;
        }
        if ('copyrightQrImageUrl' in patch) {
          metaPatch.copyrightQrImageUrl = patch.copyrightQrImageUrl;
        }
        if (patch.resetBgModeToDefault) {
          metaPatch.customPageBgModes = {
            ...(prev.publishingMeta.customPageBgModes ?? {}),
            [patch.resetBgModeToDefault]: 'default',
          };
        }

        if (Object.keys(layoutPatch).length > 0) {
          next = applyBookOverrideLayoutPatch(next, layoutPatch);
        }
        if (Object.keys(metaPatch).length > 0) {
          next = {
            ...next,
            publishingMeta: {
              ...next.publishingMeta,
              ...metaPatch,
            },
          };
        }
        commitBook(next, 0);
      }
    },
    [source.scope, commitFamily, commitBook],
  );

  const handleBgModeChange = useCallback(
    (pageKey: FrontMatterBgPageKey, mode: 'default' | 'custom') => {
      if (source.scope === 'family') {
        commitFamily(applyPageBgMode(familyLayoutRef.current, pageKey, mode), 0);
      } else {
        commitBook(
          applyBookOverridePageBgMode(bookDraftRef.current!, pageKey, mode),
          0,
        );
      }
    },
    [source.scope, commitFamily, commitBook],
  );

  const handleBgImageChange = useCallback(
    (pageKey: FrontMatterBgPageKey, url: string | undefined) => {
      if (source.scope === 'family') {
        commitFamily(
          applyPageBgImage(familyLayoutRef.current, pageKey, url),
          0,
        );
      } else {
        commitBook(
          applyBookOverridePageBgImage(bookDraftRef.current!, pageKey, url),
          0,
        );
      }
    },
    [source.scope, commitFamily, commitBook],
  );

  const handleResetToFamilyDefaults = useCallback(() => {
    if (!canEdit || source.scope !== 'book') return;
    const cleared = resetBookDraftToFamilyDefaults(bookDraftRef.current!);
    commitBook(cleared, 0, true);
    source.onResetComplete?.();
  }, [canEdit, source, commitBook]);

  const handleSettingsPanelChange = (panel: 'cover' | 'layout') => {
    const nextTab = panel === 'layout' ? 'layout' : 'front_matter';
    setActiveTopTab(nextTab);
    focusSpread(resolveTopTabChangeSpread(nextTab, activeSpreadId));
    setMobilePane('settings');
  };

  const handleLayoutSectionInteract = (section: LayoutSettingsTab) => {
    focusSpread(resolveLayoutSectionInteractSpread(section, activeSpreadId));
  };

  const {
    splitContainerRef,
    width: previewWidth,
    bounds: previewBounds,
    isResizing: isResizingPreview,
    startResizing: startResizingPreview,
    resetWidth: resetPreviewWidth,
  } = useBookPreviewPaneWidth(source.projectId, composedLayout.paperSize);

  const effectiveSaveStatus =
    externalSaveStatus ??
    (source.scope === 'family' ? familyAutoSave.status : bookAutoSave.status);

  const renderAutoSaveStatus = () => {
    if (!canEdit) return <span>只读预览</span>;
    if (effectiveSaveStatus === 'saving') {
      return (
        <>
          <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
          <span>保存中…</span>
        </>
      );
    }
    if (effectiveSaveStatus === 'saved' && !saveError) {
      return (
        <>
          <Check className="h-3.5 w-3.5 text-emerald-600" />
          <span>已保存</span>
        </>
      );
    }
    return null;
  };

  const handleRefresh = () => {
    familyAutoSave.cancel();
    bookAutoSave.cancel();
    setFamilyDraftState(null);
    setBookDraftState(null);
    onRefreshLatest?.();
  };

  const settingsContent = (
    <>
      {!canEdit && readonlyReason && (
        <p
          role="status"
          data-testid="unified-settings-readonly-banner"
          className="rounded-lg border border-border bg-muted/50 px-3 py-2 text-[12px] text-muted-foreground"
        >
          {readonlyReason}
        </p>
      )}

      {saveError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-[12px] text-destructive"
        >
          <span>{saveError.message}</span>
          {saveError.canRefresh && onRefreshLatest && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleRefresh}
              className="h-7 px-2 text-[12px]"
            >
              刷新最新数据
            </Button>
          )}
        </div>
      )}

      {contextSection === undefined && activeSettingsPanel === 'cover' && (
        <>
          <BookBindingAndStylePicker
            previewBook={previewBook}
            layout={composedLayout}
            resolvedHall={liveHallName}
            disabled={!canEdit}
            visibleSections="cover"
            compact
            onSelectBinding={handleSelectBinding}
            onSelectPaperSize={handleSelectPaperSize}
            onSelectLineageStyle={handleSelectPreset}
          />
          <FrontMatterSettingsForm
            idPrefix={isFamily ? 'family' : 'book'}
            sectionTestId={
              isFamily
                ? 'unified-section-front-matter'
                : 'book-settings-section-front-matter'
            }
            sectionRef={frontMatterSectionRef}
            disabled={!canEdit}
            values={frontMatterValues}
            showCopyrightQrToggle={!isFamily}
            showCopyrightBookNameInput={isFamily}
            onChangeText={handleFrontMatterTextChange}
            onFlushText={flushNow}
            onChangeStyle={handleFrontMatterStyleChange}
            onChangeBgMode={handleBgModeChange}
            onChangeBgImage={handleBgImageChange}
            onUploadFile={uploadAsset}
            onFocusSpread={focusSpread}
          />
        </>
      )}

      {contextSection === undefined && activeSettingsPanel === 'layout' && (
        <section
          ref={layoutSectionRef}
          role="tabpanel"
          aria-label="体例设置"
          data-testid={
            isFamily
              ? 'unified-section-layout'
              : 'book-settings-section-layout'
          }
          className="pb-6"
        >
          <BookLayoutSettingsPanel
            embedded
            book={previewBook}
            onSelectPreset={handleSelectPreset}
            volumeNo={effectiveVolumeNo}
            onVolumeNoChange={handleVolumeNoChange}
            onSectionInteract={handleLayoutSectionInteract}
            onLayoutPatch={handleLayoutPanelPatch}
            onIndexInteract={() => focusSpread('copyright_toc')}
            initialDialog={initialLayoutDialog}
            onInitialDialogConsumed={onLayoutDialogConsumed}
            disabled={!canEdit}
          />
        </section>
      )}
      {contextSection === 'global' && !isFamily && (
        <div
          data-testid="book-settings-section-global"
          className="space-y-5 pb-8"
        >
          <div className="space-y-1.5">
            <div className="px-1 text-[12px] font-medium text-muted-foreground">
              基本信息
            </div>
            <div className="rounded-xl border border-border/70 bg-card divide-y divide-border/55 overflow-hidden">
              <MiniInputRow
                id="book-global-book-name"
                label="谱名"
                disabled={!canEdit}
                maxLength={200}
                value={frontMatterValues.bookName}
                onChange={(v) => handleFrontMatterTextChange({ bookName: v })}
                onBlur={flushNow}
              />
              <MiniInputRow
                id="book-global-volume-no"
                label="卷号"
                disabled={!canEdit}
                maxLength={40}
                value={frontMatterValues.volumeNo}
                onChange={(v) => handleFrontMatterTextChange({ volumeNo: v })}
                onBlur={flushNow}
              />
              <MiniInputRow
                id="book-global-volume-title"
                label="卷名"
                disabled={!canEdit}
                maxLength={80}
                value={frontMatterValues.volumeTitle}
                onChange={(v) => handleFrontMatterTextChange({ volumeTitle: v })}
                onBlur={flushNow}
              />
              <MiniInputRow
                id="book-global-cover-year"
                label="年份"
                disabled={!canEdit}
                maxLength={40}
                value={frontMatterValues.coverYear}
                onChange={(v) => handleFrontMatterTextChange({ coverYear: v })}
                onBlur={flushNow}
              />
              <MiniInputRow
                id="book-global-edition-round"
                label="修次"
                disabled={!canEdit}
                maxLength={60}
                value={frontMatterValues.editionRound}
                onChange={(v) => handleFrontMatterTextChange({ editionRound: v })}
                onBlur={flushNow}
              />
              <MiniInputRow
                id="book-global-editor"
                label="编者"
                disabled={!canEdit}
                maxLength={120}
                value={frontMatterValues.editor}
                onChange={(v) => handleFrontMatterTextChange({ editor: v })}
                onBlur={flushNow}
              />
              <MiniInputRow
                id="book-global-compilation-date"
                label="编纂日期"
                disabled={!canEdit}
                maxLength={60}
                value={frontMatterValues.compilationDate}
                onChange={(v) =>
                  handleFrontMatterTextChange({ compilationDate: v })
                }
                onBlur={flushNow}
              />
              <MiniInputRow
                id="book-global-archive-code"
                label="存档号"
                disabled={!canEdit}
                maxLength={120}
                value={currentBookDraft?.publishingMeta?.archiveCode ?? ''}
                onChange={(v) =>
                  handleFrontMatterTextChange({ archiveCode: v })
                }
                onBlur={flushNow}
              />
            </div>
          </div>

          <BookLayoutSettingsPanel
            embedded
            visibleSections={['preset', 'general', 'style']}
            book={previewBook}
            onSelectPreset={handleSelectPreset}
            volumeNo={effectiveVolumeNo}
            onVolumeNoChange={handleVolumeNoChange}
            onSectionInteract={handleLayoutSectionInteract}
            onLayoutPatch={handleLayoutPanelPatch}
            disabled={!canEdit}
          />
        </div>
      )}

      {contextSection !== undefined &&
        (contextSection === 'cover' ||
          contextSection === 'cover_inside' ||
          contextSection === 'title_page' ||
          contextSection === 'copyright' ||
          contextSection === 'back_cover_inside' ||
          contextSection === 'back_cover') && (
          <FrontMatterSettingsForm
            idPrefix="book"
            sectionTestId={`book-settings-section-${contextSection}`}
            disabled={!canEdit}
            values={frontMatterValues}
            visiblePage={contextSection}
            showCopyrightQrToggle
            onChangeText={handleFrontMatterTextChange}
            onFlushText={flushNow}
            onChangeStyle={handleFrontMatterStyleChange}
            onChangeBgMode={handleBgModeChange}
            onChangeBgImage={handleBgImageChange}
            onUploadFile={uploadAsset}
            onFocusSpread={focusSpread}
          />
        )}

      {contextSection !== undefined &&
        (contextSection === 'toc' ||
          contextSection === 'index' ||
          contextSection === 'lineage_tree' ||
          contextSection === 'lineage_table') && (
          <section
            data-testid={`book-settings-section-${contextSection}`}
            className="pb-6"
          >
            <BookLayoutSettingsPanel
              embedded
              visibleSections={[contextSection]}
              hideLineageOutputToggles={!isFamily}
              book={previewBook}
              onLayoutPatch={handleLayoutPanelPatch}
              onSectionInteract={handleLayoutSectionInteract}
              onIndexInteract={() => focusSpread('copyright_toc')}
              disabled={!canEdit}
            />
          </section>
        )}
    </>
  );

  if (isEmbedded) {
    return (
      <div className="flex-1 h-full overflow-y-auto bg-background">
        <div
          className={`relative w-full ${
            contextSection !== undefined
              ? 'max-w-2xl mx-auto px-5 sm:px-7 py-5'
              : 'px-3.5 py-3'
          }`}
        >
          <div
            data-testid={containerTestId ?? 'book-settings-page'}
            className="flex flex-col min-h-0"
          >
            <div className="w-full space-y-4 min-h-0">
              {canEdit && hasOverrides && (
                <div
                  className={
                    contextSection !== undefined
                      ? 'flex justify-end'
                      : 'contents'
                  }
                >
                  <button
                    type="button"
                    data-testid="book-settings-reset-family-defaults-btn"
                    onClick={handleResetToFamilyDefaults}
                    title="恢复家族默认"
                    aria-label="恢复家族默认"
                    className={
                      contextSection !== undefined
                        ? 'inline-flex h-7 items-center gap-1 rounded-md border border-border/70 bg-background px-2.5 text-[12px] text-muted-foreground hover:bg-accent hover:text-foreground transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
                        : 'absolute top-2.5 right-3 z-10 inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
                    }
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    {contextSection !== undefined && <span>恢复默认</span>}
                  </button>
                </div>
              )}
              {settingsContent}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const modeSwitcherTestId = isFamily
    ? 'family-settings-mode-switcher'
    : 'book-settings-mode-switcher';
  const modeItemPrefix = isFamily
    ? 'family-settings-panel-'
    : 'book-settings-panel-';

  return (
    <div
      data-testid={
        containerTestId ??
        (isFamily ? 'project-unified-settings-section' : 'book-settings-page')
      }
      className="flex-1 h-full flex flex-col min-w-0 bg-background overflow-hidden"
    >
      <header
        data-testid={
          isFamily ? 'family-settings-topbar' : 'book-settings-topbar'
        }
        className="h-12 px-3 sm:px-4 border-b border-border/80 bg-card/80 backdrop-blur-xs flex items-center justify-between lg:grid lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-2 shrink-0"
      >
        <div className="flex items-center gap-2 min-w-0">
          {headerLeading}
          <h1 className="text-[14px] font-semibold text-foreground truncate">
            {isFamily ? source.familyName || '家族' : previewBook.bookName}
          </h1>
          {headerBadge && (
            <span className="rounded-full bg-muted px-2 py-0.5 text-[12px] font-medium text-muted-foreground shrink-0">
              {headerBadge}
            </span>
          )}
          <div
            role="status"
            aria-live="polite"
            data-testid={
              isFamily
                ? 'unified-autosave-status'
                : 'book-settings-autosave-status'
            }
            className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground shrink-0"
          >
            {renderAutoSaveStatus()}
          </div>
        </div>

        <BookModeSegmentedBar
          options={FAMILY_SETTINGS_MODE_OPTIONS}
          activeId={activeSettingsPanel}
          onChange={handleSettingsPanelChange}
          navAriaLabel={isFamily ? '家族设置模式' : '谱书设置模式'}
          tablistAriaLabel={isFamily ? '家族设置模式' : '谱书设置模式'}
          testId={modeSwitcherTestId}
          itemTestIdPrefix={modeItemPrefix}
        />

        <div className="flex items-center justify-end gap-2 shrink-0">
          {canEdit && hasOverrides && (
            <button
              type="button"
              data-testid="book-settings-reset-family-defaults-btn"
              onClick={handleResetToFamilyDefaults}
              title="恢复家族默认"
              aria-label="恢复家族默认"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </header>

      <BookModeMobileBar
        options={FAMILY_SETTINGS_MODE_OPTIONS}
        activeId={activeSettingsPanel}
        isPreviewActive={mobilePane === 'preview'}
        onSelectMode={handleSettingsPanelChange}
        onSelectPreview={() => setMobilePane('preview')}
      />

      <div
        ref={splitContainerRef}
        className="flex-1 min-h-0 flex overflow-hidden"
      >
        <div
          data-testid={
            isFamily
              ? `family-settings-left-pane-${activeSettingsPanel}`
              : `book-settings-left-pane-${activeSettingsPanel}`
          }
          className={`${
            mobilePane === 'settings' ? 'flex w-full' : 'hidden'
          } lg:flex flex-1 min-w-0 lg:min-w-[300px] h-full min-h-0 flex-col overflow-y-auto px-3.5 py-3 space-y-4`}
        >
          {settingsContent}
        </div>

        <BookPreviewResizeHandle
          width={previewWidth}
          minWidth={previewBounds.minWidth}
          maxWidth={previewBounds.maxWidth}
          isResizing={isResizingPreview}
          onMouseDown={startResizingPreview}
          onDoubleClick={resetPreviewWidth}
        />

        <div
          data-testid="unified-preview-stage"
          style={
            {
              '--book-preview-width': `${previewWidth}px`,
            } as React.CSSProperties
          }
          className={`${
            mobilePane === 'preview' ? 'flex w-full flex-1' : 'hidden'
          } lg:flex lg:flex-none lg:shrink-0 lg:w-[var(--book-preview-width)] min-w-0 h-full min-h-0 flex-col overflow-hidden`}
        >
          <BookUnifiedReaderStage
            key={`${source.scope}-preview-${source.entityKey}`}
            title={previewBook.bookName}
            book={previewBook}
            pages={previewStagePages}
            layout={composedLayout}
            resolvedHall={liveHallName}
            pdfFileName={`${previewBook.bookName}.pdf`}
            embedded
            compactWorkbench
            defaultProofWatermark={false}
            targetPageNumber={previewTargetPage}
            targetPageSeq={previewTargetSeq}
          />
        </div>
      </div>
    </div>
  );
};
