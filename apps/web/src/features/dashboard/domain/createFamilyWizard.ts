import {
  createEmptyBookSections,
  DEFAULT_BOOK_LAYOUT,
  type BookBindingStyle,
  type BookLineageStyle,
  type BookPaperSize,
  type PartialFamilyLayoutConfigInput,
} from '@yunpu/shared';
import {
  COVER_PALETTE_BY_STYLE,
  COVER_PATTERN_OPTIONS,
  COVER_TITLE_SLIP_OPTIONS,
  type CoverPatternId,
  type CoverTitleSlipStyle,
  type NormalizedCoverStyle,
} from '../../books/domain/bookCover';
import { BOOK_STYLE_PRESETS } from '../../books/domain/bookLayoutPresets';
import type { BookLayoutConfig, BookRecord } from '../../books/types';
import type { ProjectStatus } from '../api';

export type CreateFamilyStepId = 'cover' | 'layout' | 'name';
export type CreateFamilyPreviewTab = 'cover' | 'interior';

export interface CreateFamilyStepMeta {
  id: CreateFamilyStepId;
  index: 1 | 2 | 3;
  label: string;
  heading: string;
}

export const CREATE_FAMILY_STEPS: readonly CreateFamilyStepMeta[] = [
  { id: 'cover', index: 1, label: '封面', heading: '选择封面' },
  { id: 'layout', index: 2, label: '版式', heading: '选择版式' },
  { id: 'name', index: 3, label: '名称', heading: '命名家族' },
] as const;

export interface CreateFamilyWizardState {
  bindingStyle: BookBindingStyle;
  coverStyle: NormalizedCoverStyle;
  coverStyleTouched: boolean;
  coverPattern: CoverPatternId;
  coverTitleSlipStyle: CoverTitleSlipStyle;
  lineageStyle: BookLineageStyle;
  name: string;
  surname: string;
  ancestor: string;
  junwang: string;
  hallName: string;
  description: string;
}

export interface CreateFamilyWizardFieldErrors {
  name?: string;
  surname?: string;
}

export interface CreateFamilyWizardSubmitValues {
  name: string;
  description: string;
  status: ProjectStatus;
  surname?: string;
  ancestor?: string;
  junwang?: string;
  hallName?: string;
  projectLevel: number;
  initialLayoutConfig: PartialFamilyLayoutConfigInput;
}

export interface CreateFamilyRecapSummary {
  swatchHex: string;
  bindingLabel: string;
  colorLabel: string;
  patternLabel: string;
  layoutLabel: string;
}

export const DEMO_PREVIEW_FAMILY = {
  name: '清河张氏宗谱',
  junwang: '清河郡',
  hallName: '百忍堂',
  ancestor: '张挥',
} as const;

export function defaultCoverStyleForBinding(
  bindingStyle: BookBindingStyle,
): NormalizedCoverStyle {
  return bindingStyle === 'hardcover' ? 'cinnabar_gold' : 'pine_gold';
}

export function defaultPaperSizeForBinding(
  bindingStyle: BookBindingStyle,
): BookPaperSize {
  return bindingStyle === 'hardcover' ? 'd16_210x285' : 'thread_185x290';
}

export function createInitialWizardState(): CreateFamilyWizardState {
  return {
    bindingStyle: 'thread',
    coverStyle: defaultCoverStyleForBinding('thread'),
    coverStyleTouched: false,
    coverPattern: 'none',
    coverTitleSlipStyle: 'white',
    lineageStyle: 'euler',
    name: '',
    surname: '',
    ancestor: '',
    junwang: '',
    hallName: '',
    description: '',
  };
}

export function selectWizardBindingStyle(
  state: CreateFamilyWizardState,
  bindingStyle: BookBindingStyle,
): CreateFamilyWizardState {
  return {
    ...state,
    bindingStyle,
    coverStyle: state.coverStyleTouched
      ? state.coverStyle
      : defaultCoverStyleForBinding(bindingStyle),
  };
}

export function selectWizardCoverStyle(
  state: CreateFamilyWizardState,
  coverStyle: NormalizedCoverStyle,
): CreateFamilyWizardState {
  return {
    ...state,
    coverStyle,
    coverStyleTouched: true,
  };
}

export function selectWizardLineageStyle(
  state: CreateFamilyWizardState,
  lineageStyle: BookLineageStyle,
): CreateFamilyWizardState {
  return {
    ...state,
    lineageStyle,
  };
}

export function defaultPreviewTabForStep(
  step: CreateFamilyStepId,
): CreateFamilyPreviewTab {
  return step === 'layout' ? 'interior' : 'cover';
}

export function getWizardStyleOnlyPatch(
  lineageStyle: BookLineageStyle,
): Partial<BookLayoutConfig> {
  const preset =
    BOOK_STYLE_PRESETS.find((item) => item.id === lineageStyle) ??
    BOOK_STYLE_PRESETS[0];
  const {
    bindingStyle: _b,
    openDirection: _o,
    paperSize: _p,
    ...styleOnly
  } = preset.layoutPatch;
  return styleOnly;
}

/** 构造提交至 POST /projects 的 initialLayoutConfig（ADR-0155 + ADR-0181 正交合成）。 */
export function buildWizardInitialLayoutConfig(
  state: CreateFamilyWizardState,
): PartialFamilyLayoutConfigInput {
  const styleOnly = getWizardStyleOnlyPatch(state.lineageStyle);
  const paperSize = defaultPaperSizeForBinding(state.bindingStyle);
  const openDirection = state.bindingStyle === 'thread' ? 'right' : 'left';

  return {
    ...(styleOnly as PartialFamilyLayoutConfigInput),
    bindingStyle: state.bindingStyle,
    openDirection,
    paperSize,
    lineageStyle: state.lineageStyle,
    coverPattern: state.coverPattern,
    coverTitleSlipStyle: state.coverTitleSlipStyle,
    pageTemplates: {
      cover: state.coverStyle,
    },
  };
}

/** 构造右侧实时预览用的虚拟 BookRecord 与完整 BookLayoutConfig。 */
export function buildWizardPreviewModel(state: CreateFamilyWizardState): {
  previewBook: BookRecord;
  previewLayout: BookLayoutConfig;
  resolvedHall: string;
} {
  const initialLayout = buildWizardInitialLayoutConfig(state);
  const trimmedName = state.name.trim();
  const trimmedJunwang = state.junwang.trim();
  const trimmedHall = state.hallName.trim();
  const trimmedAncestor = state.ancestor.trim();

  const hasAnyCustomIdentity = Boolean(
    trimmedName || trimmedJunwang || trimmedHall || trimmedAncestor,
  );
  const displayName = trimmedName || DEMO_PREVIEW_FAMILY.name;
  const displayJunwang = hasAnyCustomIdentity
    ? trimmedJunwang
    : DEMO_PREVIEW_FAMILY.junwang;
  const displayHall = hasAnyCustomIdentity
    ? trimmedHall
    : DEMO_PREVIEW_FAMILY.hallName;
  const displayAncestor = hasAnyCustomIdentity
    ? trimmedAncestor
    : DEMO_PREVIEW_FAMILY.ancestor;

  const previewLayout: BookLayoutConfig = {
    ...DEFAULT_BOOK_LAYOUT,
    ...(initialLayout as Partial<BookLayoutConfig>),
    bindingStyle: state.bindingStyle,
    openDirection: state.bindingStyle === 'thread' ? 'right' : 'left',
    paperSize: defaultPaperSizeForBinding(state.bindingStyle),
    lineageStyle: state.lineageStyle,
    coverPattern: state.coverPattern,
    coverTitleSlipStyle: state.coverTitleSlipStyle,
    publishingMeta: {
      ...(DEFAULT_BOOK_LAYOUT.publishingMeta ?? {}),
      junwang: displayJunwang,
      coverSubtitle: displayAncestor,
      coverPattern: state.coverPattern,
      coverTitleSlipStyle: state.coverTitleSlipStyle,
      pageTemplates: {
        ...(DEFAULT_BOOK_LAYOUT.publishingMeta?.pageTemplates ?? {}),
        cover: state.coverStyle,
      },
    },
  };

  const previewBook: BookRecord = {
    id: 'create-family-wizard-preview',
    projectId: 'create-family-wizard-preview',
    bookName: displayName,
    headerName: displayName,
    hallName: displayHall,
    volumeNo: '',
    editor: '',
    compilationDate: '',
    sections: createEmptyBookSections(),
    layoutConfig: previewLayout,
    createdAt: '',
    updatedAt: '',
  };

  return {
    previewBook,
    previewLayout,
    resolvedHall: displayHall,
  };
}

export function buildWizardRecapSummary(
  state: CreateFamilyWizardState,
): CreateFamilyRecapSummary {
  const palette = COVER_PALETTE_BY_STYLE[state.coverStyle];
  const pattern = COVER_PATTERN_OPTIONS.find((p) => p.id === state.coverPattern);
  const layoutName =
    state.lineageStyle === 'euler'
      ? '欧式'
      : state.lineageStyle === 'su'
        ? '苏式'
        : '现代';

  return {
    swatchHex: palette.clothBg,
    bindingLabel: state.bindingStyle === 'hardcover' ? '硬壳精装' : '古籍线装',
    colorLabel: palette.name,
    patternLabel: pattern && pattern.id !== 'none' ? pattern.label : '',
    layoutLabel: layoutName,
  };
}

export function validateWizardNameStep(
  state: Pick<CreateFamilyWizardState, 'name' | 'surname'>,
): CreateFamilyWizardFieldErrors {
  const errors: CreateFamilyWizardFieldErrors = {};
  if (!state.name.trim()) {
    errors.name = '请填写家族名称';
  }
  if (!state.surname.trim()) {
    errors.surname = '请填写家族姓氏';
  }
  return errors;
}

export function toCreateFamilySubmitValues(
  state: CreateFamilyWizardState,
): CreateFamilyWizardSubmitValues {
  return {
    name: state.name.trim(),
    description: state.description.trim(),
    status: 'in_progress',
    surname: state.surname.trim() || undefined,
    ancestor: state.ancestor.trim() || undefined,
    junwang: state.junwang.trim() || undefined,
    hallName: state.hallName.trim() || undefined,
    projectLevel: 1,
    initialLayoutConfig: buildWizardInitialLayoutConfig(state),
  };
}

export { COVER_PATTERN_OPTIONS, COVER_TITLE_SLIP_OPTIONS };
