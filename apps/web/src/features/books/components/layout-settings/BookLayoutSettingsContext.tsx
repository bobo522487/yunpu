import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  resolveBookProseTypography,
  type BookBindingStyle,
  type BookBorderStyle,
  type BookChartMemberScope,
  type BookChildrenOrderPolicy,
  type BookEulerChartMode,
  type BookFontFamily,
  type BookGenerationTitleBorderStyle,
  type BookLineageEntryOrder,
  type BookLineageLineColor,
  type BookLineagePersonPageRef,
  type BookLineageTreeVariant,
  type BookOpenDirection,
  type BookPaperSize,
  type BookPhotoDisplayMode,
  type BookProseTypography,
  type BookPunctuationStyle,
  type BookRegisterDirection,
  type BookRegisterStyle,
  type BookScriptConversion,
  type BookWritingDirection,
} from '@yunpu/shared';
import { countEnabledTemplateItems } from '../../../lineage/domain/biographyTemplate';
import {
  ALL_CONTENT_DIRECTION_OPTIONS,
  BOOK_STYLE_PRESETS,
  CHART_MEMBER_SCOPE_OPTIONS,
  CHILDREN_ORDER_POLICY_OPTIONS,
  EULER_CHART_MODE_OPTIONS,
  GENERATION_TITLE_BORDER_STYLE_OPTIONS,
  getLineageTreeVariantSpec,
  INDEX_COLUMN_OPTIONS,
  LINEAGE_ENTRY_ORDER_OPTIONS,
  LINEAGE_LINE_COLOR_OPTIONS,
  LINEAGE_PERSON_PAGE_REF_OPTIONS,
  LINEAGE_TREE_VARIANT_MATRIX,
  PAGE_BORDER_STYLE_OPTIONS,
  PAGE_NUMBER_OPTIONS,
  PHOTO_DISPLAY_OPTIONS,
  PUNCTUATION_OPTIONS,
  REGISTER_DIRECTION_OPTIONS,
  REGISTER_STYLE_OPTIONS,
  resolveBookLayoutOptions,
  resolveBookStylePreset,
  resolveEffectiveLineageLineColor,
  resolveEffectiveLineagePersonPageRef,
  resolveGenerationsForTreeStyle,
  SCRIPT_CONVERSION_OPTIONS,
  type BookStylePreset,
} from '../../domain/bookLayoutPresets';
import type { BookLayoutConfig, BookRecord } from '../../types';
import { BiographyTemplateModal } from '../BiographyTemplateModal';
import {
  BookInspectorChoiceSubView,
  BookInspectorInputSubView,
  BookInspectorProseStyleSubView,
  useBookInspectorDrill,
} from '../BookInspectorDrillContext';
import { GenerationTitlePlaque } from '../GenerationTitlePlaque';
import {
  SettingsChoiceDialog,
  SettingsInputDialog,
  SettingsProseStyleDialog,
  type SettingsChoiceOption,
} from '../SettingsFieldDialog';
import {
  BINDING_STYLE_OPTIONS,
  CHINESE_FONT_SIZE_OPTIONS,
  GEN_NUM_LABELS,
  HEADER_STYLE_OPTIONS,
  LINE_HEIGHT_OPTIONS,
  OPEN_DIRECTION_OPTIONS,
  PAPER_SIZE_OPTIONS,
  PROSE_FONT_FAMILY_OPTIONS,
  type ActiveLayoutDialog,
  type LayoutSettingsTab,
} from './layoutSettingsOptions';

export interface BookLayoutSettingsProviderProps {
  book: BookRecord;
  onLayoutPatch: (patch: Partial<BookLayoutConfig>) => void;
  onSelectPreset?: (preset: BookStylePreset) => void;
  volumeNo?: string;
  onVolumeNoChange?: (nextVolumeNo: string) => void;
  embedded?: boolean;
  hideLineageOutputToggles?: boolean;
  sharedOnly?: boolean;
  onSectionInteract?: (section: LayoutSettingsTab) => void;
  onIndexInteract?: () => void;
  initialDialog?: { kind: 'tocStyle' | 'indexTableStyle'; seq: number } | null;
  onInitialDialogConsumed?: () => void;
  readOnly?: boolean;
  disabled?: boolean;
  children: React.ReactNode;
}

export interface BookLayoutSettingsContextValue {
  layout: BookLayoutConfig;
  resolved: ReturnType<typeof resolveBookLayoutOptions>;
  styleCaps: ReturnType<typeof resolveBookLayoutOptions>['styleCapabilities'];
  proseTypo: ReturnType<typeof resolveBookProseTypography>;
  currentPreset: BookStylePreset;
  isPresetCustomized: boolean;
  effectiveShowDiaoxian: boolean;
  effectiveShowShixi: boolean;
  effectiveStartPageNo: number;
  currentHeaderChoice: (typeof HEADER_STYLE_OPTIONS)[number]['value'];
  currentDirection: BookWritingDirection;
  currentVariant: BookLineageTreeVariant;
  variantList: (typeof LINEAGE_TREE_VARIANT_MATRIX)[BookWritingDirection];
  effectiveGenerations: number;
  effectiveLineColor: BookLineageLineColor;
  effectivePersonPageRef: BookLineagePersonPageRef;
  currentGenBorderStyle: BookGenerationTitleBorderStyle;
  currentIndexCols: 3 | 4 | 5;
  currentLineHeightLabel: string;
  enabledMemberCount: number;
  totalMemberCount: number;
  readOnly: boolean;
  disabled: boolean;
  sharedOnly: boolean;
  hideLineageOutputToggles: boolean;
  onLayoutPatch: (patch: Partial<BookLayoutConfig>) => void;
  onSelectPreset?: (preset: BookStylePreset) => void;
  onSectionInteract?: (section: LayoutSettingsTab) => void;
  onIndexInteract?: () => void;
  openField: (dialog: NonNullable<ActiveLayoutDialog>) => void;
  openBiographyModal: () => void;
}

const BookLayoutSettingsContext =
  createContext<BookLayoutSettingsContextValue | null>(null);

export function useBookLayoutSettings(): BookLayoutSettingsContextValue {
  const ctx = useContext(BookLayoutSettingsContext);
  if (!ctx) {
    throw new Error(
      'useBookLayoutSettings must be used within a BookLayoutSettingsProvider',
    );
  }
  return ctx;
}

export const BookLayoutSettingsProvider: React.FC<
  BookLayoutSettingsProviderProps
> = ({
  book,
  onLayoutPatch,
  onSelectPreset,
  volumeNo,
  onVolumeNoChange,
  embedded = false,
  hideLineageOutputToggles = false,
  sharedOnly = false,
  onSectionInteract,
  onIndexInteract,
  initialDialog,
  onInitialDialogConsumed,
  readOnly = false,
  disabled = false,
  children,
}) => {
  const layout = book.layoutConfig;
  const resolved = resolveBookLayoutOptions(layout);
  const styleCaps = resolved.styleCapabilities;
  const effectiveShowDiaoxian = hideLineageOutputToggles
    ? styleCaps.hasChart
    : resolved.showDiaoxian;
  const effectiveShowShixi = hideLineageOutputToggles
    ? true
    : resolved.showShixi;
  const proseTypo = resolveBookProseTypography(layout);
  const [activeDialog, setActiveDialog] = useState<ActiveLayoutDialog>(null);
  const [bioModalOpen, setBioModalOpen] = useState(false);
  const drill = useBookInspectorDrill();

  useEffect(() => {
    if (!initialDialog || disabled) return;
    if (
      initialDialog.kind === 'tocStyle' ||
      initialDialog.kind === 'indexTableStyle'
    ) {
      setActiveDialog({ kind: initialDialog.kind });
      onInitialDialogConsumed?.();
    }
  }, [initialDialog, disabled, onInitialDialogConsumed]);

  const effectiveVolumeNo = volumeNo !== undefined ? volumeNo : book.volumeNo;
  const effectiveStartPageNo = layout.startPageNo ?? book.startPageNo ?? 1;

  const patchProseTypography = (
    patch: Partial<BookProseTypography>,
    syncBodyFont?: BookFontFamily,
  ) => {
    const nextProse: BookProseTypography = {
      body: proseTypo.body,
      h1: proseTypo.h1,
      h2: proseTypo.h2,
      h3: proseTypo.h3,
      lineHeight: proseTypo.lineHeight,
      ...layout.proseTypography,
      ...patch,
    };
    onLayoutPatch({
      proseTypography: nextProse,
      ...(syncBodyFont ? { fontFamily: syncBodyFont } : {}),
    });
  };

  const currentPreset = resolveBookStylePreset(layout);

  const currentHeaderChoice: (typeof HEADER_STYLE_OPTIONS)[number]['value'] =
    resolved.headerStyle === 'style_2' ||
    resolved.headerStyle === 'classical_3' ||
    resolved.headerStyle === 'tongzi' ||
    resolved.headerStyle === 'tongzi_center' ||
    resolved.headerStyle === 'style_3' ||
    resolved.headerStyle === 'none'
      ? resolved.headerStyle
      : 'style_1';

  const currentDirection: BookWritingDirection = resolved.lineageTreeStyle;
  const currentVariant: BookLineageTreeVariant = resolved.lineageTreeVariant;
  const variantList = LINEAGE_TREE_VARIANT_MATRIX[currentDirection];
  const currentVariantSpec = getLineageTreeVariantSpec(
    currentDirection,
    currentVariant,
  );
  const allowedGenerationsForStyle =
    styleCaps.allowedGenerationsPerPage.length > 0
      ? currentVariantSpec.allowedGenerations.filter((g) =>
          styleCaps.allowedGenerationsPerPage.includes(g),
        )
      : currentVariantSpec.allowedGenerations;
  const safeAllowedGenerations =
    allowedGenerationsForStyle.length > 0
      ? allowedGenerationsForStyle
      : styleCaps.allowedGenerationsPerPage;
  const effectiveGenerations = safeAllowedGenerations.includes(
    resolved.lineageTreeGenerations,
  )
    ? resolved.lineageTreeGenerations
    : (safeAllowedGenerations[0] ??
      resolveGenerationsForTreeStyle(
        currentDirection,
        currentVariant,
        resolved.lineageTreeGenerations,
      ));
  const effectiveLineColor = resolveEffectiveLineageLineColor(
    currentDirection,
    currentVariant,
    resolved.lineageLineColor,
  );
  const effectivePersonPageRef = resolveEffectiveLineagePersonPageRef(
    currentDirection,
    currentVariant,
    resolved.lineagePersonPageRef,
  );
  const currentGenBorderStyle: BookGenerationTitleBorderStyle =
    resolved.generationTitleBorderStyle ??
    (currentDirection === 'horizontal' && currentVariant === 'style_1'
      ? 'style_7'
      : 'style_1');

  const currentIndexCols: 3 | 4 | 5 =
    resolved.indexTableColumns === 3 ||
    resolved.indexTableColumns === 4 ||
    resolved.indexTableColumns === 5
      ? resolved.indexTableColumns
      : 4;

  const enabledMemberCount = countEnabledTemplateItems(
    resolved.biographyTemplate.maleMember,
  );
  const totalMemberCount = resolved.biographyTemplate.maleMember.length;

  const allDirections = [
    resolved.tocStyle,
    resolved.articleDirection,
    resolved.indexTableStyle,
    currentDirection,
    resolved.registerDirection,
  ] as const;

  const handleAllContentDirectionChange = (nextDir: BookWritingDirection) => {
    const nextVariant: BookLineageTreeVariant =
      nextDir === 'horizontal' && currentVariant === 'euler'
        ? 'style_1'
        : currentVariant;
    const nextGenerations = resolveGenerationsForTreeStyle(
      nextDir,
      nextVariant,
      resolved.lineageTreeGenerations,
    );
    onLayoutPatch({
      tocStyle: nextDir,
      articleDirection: nextDir,
      indexTableStyle: nextDir,
      lineageTreeStyle: nextDir,
      lineageTreeVariant: nextVariant,
      lineageTreeGenerations: nextGenerations,
      registerDirection: nextDir,
    });
  };

  const handleDirectionChange = (nextDir: BookWritingDirection) => {
    const nextVariant: BookLineageTreeVariant =
      nextDir === 'horizontal' && currentVariant === 'euler'
        ? 'style_1'
        : currentVariant;
    const nextGenerations = resolveGenerationsForTreeStyle(
      nextDir,
      nextVariant,
      resolved.lineageTreeGenerations,
    );
    onLayoutPatch({
      lineageTreeStyle: nextDir,
      lineageTreeVariant: nextVariant,
      lineageTreeGenerations: nextGenerations,
    });
  };

  const handleVariantChange = (nextVariant: BookLineageTreeVariant) => {
    const nextGenerations = resolveGenerationsForTreeStyle(
      currentDirection,
      nextVariant,
      resolved.lineageTreeGenerations,
    );
    onLayoutPatch({
      lineageTreeVariant: nextVariant,
      lineageTreeGenerations: nextGenerations,
    });
  };

  const handleHeaderChoice = (
    v: (typeof HEADER_STYLE_OPTIONS)[number]['value'],
  ) => {
    if (v === 'none') {
      onLayoutPatch({
        headerStyle: 'none',
        fishtailStyle: 'none',
        borderStyle: 'none',
      });
    } else if (v === 'style_3') {
      onLayoutPatch({
        headerStyle: 'style_3',
        fishtailStyle: 'none',
      });
    } else {
      onLayoutPatch({
        headerStyle: v,
        fishtailStyle: 'black',
      });
    }
  };

  type ChoiceDescriptor = {
    title: string;
    subtitle?: string;
    value: string;
    options: ReadonlyArray<SettingsChoiceOption<string>>;
    onSelect: (value: string) => void;
  };

  const buildChoiceDescriptors = (): Partial<
    Record<NonNullable<ActiveLayoutDialog>['kind'], ChoiceDescriptor>
  > => ({
    ...(onSelectPreset
      ? {
          preset: {
            title: '版式预设',
            subtitle: '选择一键套用的传统或现代谱书体例',
            value: currentPreset.id,
            options: BOOK_STYLE_PRESETS.map((p) => ({
              value: p.id,
              label: p.name,
              description: p.description,
            })),
            onSelect: (id) => {
              const matched = BOOK_STYLE_PRESETS.find((p) => p.id === id);
              if (matched) onSelectPreset(matched);
            },
          },
        }
      : {}),
    bindingStyle: {
      title: '装订方式',
      value: layout.bindingStyle,
      options: BINDING_STYLE_OPTIONS,
      onSelect: (v) => onLayoutPatch({ bindingStyle: v as BookBindingStyle }),
    },
    openDirection: {
      title: '开本方向',
      value: resolved.openDirection,
      options: OPEN_DIRECTION_OPTIONS,
      onSelect: (v) => onLayoutPatch({ openDirection: v as BookOpenDirection }),
    },
    paperSize: {
      title: '纸张尺寸',
      value: layout.paperSize,
      options: PAPER_SIZE_OPTIONS,
      onSelect: (v) => onLayoutPatch({ paperSize: v as BookPaperSize }),
    },
    scriptConversion: {
      title: '简繁转换',
      value: resolved.scriptConversion,
      options: SCRIPT_CONVERSION_OPTIONS,
      onSelect: (v) =>
        onLayoutPatch({ scriptConversion: v as BookScriptConversion }),
    },
    allContentDirection: {
      title: '全书排向',
      value: allDirections.every((d) => d === 'horizontal')
        ? 'horizontal'
        : allDirections.every((d) => d === 'vertical')
          ? 'vertical'
          : '',
      options: ALL_CONTENT_DIRECTION_OPTIONS,
      onSelect: (v) =>
        handleAllContentDirectionChange(v as BookWritingDirection),
    },
    tocStyle: {
      title: '目录排向',
      value: resolved.tocStyle,
      options: [
        { value: 'horizontal', label: '横排' },
        { value: 'vertical', label: '竖排' },
      ],
      onSelect: (v) => onLayoutPatch({ tocStyle: v as BookWritingDirection }),
    },
    articleDirection: {
      title: '谱文排向',
      value: resolved.articleDirection,
      options: [
        { value: 'horizontal', label: '横排' },
        { value: 'vertical', label: '竖排' },
      ],
      onSelect: (v) =>
        onLayoutPatch({ articleDirection: v as BookWritingDirection }),
    },
    lineHeight: {
      title: '行距',
      subtitle: '同步应用于谱文编辑器与成书内页',
      value: String(proseTypo.lineHeight),
      options: LINE_HEIGHT_OPTIONS,
      onSelect: (v) => {
        const nextLh = Number(v);
        if (Number.isFinite(nextLh)) {
          patchProseTypography({ lineHeight: nextLh });
        }
      },
    },
    headerStyle: {
      title: '页眉样式',
      value: currentHeaderChoice,
      options: HEADER_STYLE_OPTIONS,
      onSelect: (v) =>
        handleHeaderChoice(
          v as (typeof HEADER_STYLE_OPTIONS)[number]['value'],
        ),
    },
    genBorder: {
      title: '世数边框',
      value: currentGenBorderStyle,
      options: GENERATION_TITLE_BORDER_STYLE_OPTIONS.map((opt) => ({
        value: opt.value,
        label: opt.label,
        preview: (
          <div className="w-[120px]">
            <GenerationTitlePlaque
              styleId={opt.value}
              label={opt.label}
              orientation="horizontal"
              size="picker"
            />
          </div>
        ),
      })),
      onSelect: (nextStyle) =>
        onLayoutPatch({
          generationTitleBorderStyle:
            nextStyle as BookGenerationTitleBorderStyle,
        }),
    },
    pageBorder: {
      title: '页面边框',
      value: layout.borderStyle,
      options: PAGE_BORDER_STYLE_OPTIONS.map((opt) => ({
        value: opt.value,
        label: opt.label,
        description: opt.desc,
      })),
      onSelect: (v) => onLayoutPatch({ borderStyle: v as BookBorderStyle }),
    },
    pageNumber: {
      title: '页码样式',
      value: layout.pageNumberStyle,
      options: PAGE_NUMBER_OPTIONS,
      onSelect: (v) =>
        onLayoutPatch({
          pageNumberStyle: v as BookLayoutConfig['pageNumberStyle'],
        }),
    },
    lineageDirection: {
      title: '排布方向',
      value: currentDirection,
      options: [
        { value: 'vertical', label: '竖排' },
        { value: 'horizontal', label: '横排' },
      ],
      onSelect: (v) => handleDirectionChange(v as BookWritingDirection),
    },
    lineageVariant: {
      title: '图谱样式',
      value: currentVariant,
      options: variantList.map((item) => ({
        value: item.value,
        label: item.label,
      })),
      onSelect: (v) => handleVariantChange(v as BookLineageTreeVariant),
    },
    lineageGenerations: {
      title: '每页世数',
      value: String(effectiveGenerations),
      options: safeAllowedGenerations.map((g) => ({
        value: String(g),
        label: GEN_NUM_LABELS[g] ?? `${g}世`,
      })),
      onSelect: (v) => onLayoutPatch({ lineageTreeGenerations: Number(v) }),
    },
    lineageLineColor: {
      title: '垂丝线颜色',
      value: effectiveLineColor,
      options: [...LINEAGE_LINE_COLOR_OPTIONS],
      onSelect: (v) =>
        onLayoutPatch({ lineageLineColor: v as BookLineageLineColor }),
    },
    lineagePersonPageRef: {
      title: '显示人物页码',
      value: effectivePersonPageRef,
      options: [...LINEAGE_PERSON_PAGE_REF_OPTIONS],
      onSelect: (v) =>
        onLayoutPatch({
          lineagePersonPageRef: v as BookLineagePersonPageRef,
        }),
    },
    chartMemberScope: {
      title: '收录范围',
      value: resolved.chartMemberScope,
      options: CHART_MEMBER_SCOPE_OPTIONS,
      onSelect: (v) =>
        onLayoutPatch({ chartMemberScope: v as BookChartMemberScope }),
    },
    eulerChartMode: {
      title: '图录形态',
      value: resolved.eulerChartMode,
      options: EULER_CHART_MODE_OPTIONS,
      onSelect: (v) =>
        onLayoutPatch({ eulerChartMode: v as BookEulerChartMode }),
    },
    registerStyle: {
      title: '世系表样式',
      value: resolved.registerStyle,
      options: REGISTER_STYLE_OPTIONS,
      onSelect: (v) =>
        onLayoutPatch({ registerStyle: v as BookRegisterStyle }),
    },
    registerDirection: {
      title: '排布方向',
      value: resolved.registerDirection,
      options: REGISTER_DIRECTION_OPTIONS,
      onSelect: (v) =>
        onLayoutPatch({ registerDirection: v as BookRegisterDirection }),
    },
    lineageEntryOrder: {
      title: '行传排序',
      value: resolved.lineageEntryOrder,
      options: LINEAGE_ENTRY_ORDER_OPTIONS,
      onSelect: (v) =>
        onLayoutPatch({ lineageEntryOrder: v as BookLineageEntryOrder }),
    },
    childrenOrderPolicy: {
      title: '同父排行',
      value: resolved.childrenOrderPolicy,
      options: CHILDREN_ORDER_POLICY_OPTIONS,
      onSelect: (v) =>
        onLayoutPatch({
          childrenOrderPolicy: v as BookChildrenOrderPolicy,
        }),
    },
    photoDisplayMode: {
      title: '显示照片',
      value: resolved.photoDisplayMode,
      options: [...PHOTO_DISPLAY_OPTIONS],
      onSelect: (v) =>
        onLayoutPatch({ photoDisplayMode: v as BookPhotoDisplayMode }),
    },
    manualBiography: {
      title: '手工传记',
      value: resolved.biographyTemplate.overrideManualBiography
        ? 'override'
        : 'keep',
      options: [
        {
          value: 'keep',
          label: '保留手工',
          description: '已手工编写传记的成员保留原文',
        },
        {
          value: 'override',
          label: '统一模板',
          description: '全员统一按行传自定义自动生成',
        },
      ],
      onSelect: (v) =>
        onLayoutPatch({
          biographyTemplate: {
            ...resolved.biographyTemplate,
            overrideManualBiography: v === 'override',
          },
        }),
    },
    biographyPunctuation: {
      title: '行传断句符号',
      value:
        resolved.biographyPunctuation === 'punctuation_ellipsis'
          ? 'punctuation'
          : resolved.biographyPunctuation,
      options: PUNCTUATION_OPTIONS,
      onSelect: (v) =>
        onLayoutPatch({
          biographyPunctuation: v as BookPunctuationStyle,
        }),
    },
    childrenPunctuation: {
      title: '生子断句符号',
      value:
        resolved.childrenPunctuation === 'punctuation_ellipsis'
          ? 'punctuation'
          : resolved.childrenPunctuation,
      options: PUNCTUATION_OPTIONS,
      onSelect: (v) =>
        onLayoutPatch({
          childrenPunctuation: v as BookPunctuationStyle,
        }),
    },
    indexTableStyle: {
      title: '检索表排向',
      value: resolved.indexTableStyle,
      options: [
        { value: 'vertical', label: '竖排' },
        { value: 'horizontal', label: '横排' },
      ],
      onSelect: (v) => {
        onIndexInteract?.();
        onLayoutPatch({ indexTableStyle: v as BookWritingDirection });
      },
    },
    indexTableColumns: {
      title: '显示列数',
      value: String(currentIndexCols),
      options: INDEX_COLUMN_OPTIONS.map((o) => ({
        value: String(o.value),
        label: o.label,
      })),
      onSelect: (v) => {
        onIndexInteract?.();
        onLayoutPatch({ indexTableColumns: Number(v) as 3 | 4 | 5 });
      },
    },
  });

  const openField = (dialog: NonNullable<ActiveLayoutDialog>) => {
    if (embedded && drill) {
      if (dialog.kind === 'volumeNo') {
        drill.openDrill({
          id: 'volumeNo',
          title: '卷号',
          render: (close) => (
            <BookInspectorInputSubView
              title="卷号"
              initialValue={effectiveVolumeNo ?? ''}
              maxLength={40}
              onSave={(val) => onVolumeNoChange?.(val.trim())}
              onClose={close}
            />
          ),
        });
        return;
      }
      if (dialog.kind === 'startPageNo') {
        drill.openDrill({
          id: 'startPageNo',
          title: '起始页码',
          render: (close) => (
            <BookInspectorInputSubView
              title="起始页码"
              helperText="成书内页起始编号（1 ~ 99999）"
              inputType="number"
              initialValue={String(effectiveStartPageNo)}
              min={1}
              max={99999}
              onSave={(val) => {
                const parsed = Number.parseInt(val, 10);
                if (
                  Number.isInteger(parsed) &&
                  parsed >= 1 &&
                  parsed <= 99999
                ) {
                  onLayoutPatch({ startPageNo: parsed });
                }
              }}
              onClose={close}
            />
          ),
        });
        return;
      }
      if (dialog.kind === 'proseLevel') {
        const level = dialog.level;
        const label = dialog.label;
        drill.openDrill({
          id: `prose-${level}`,
          title: `${label}样式`,
          render: () => (
            <BookInspectorProseStyleSubView
              title={label}
              initialFontFamily={proseTypo[level].fontFamily}
              initialFontSizePt={proseTypo[level].fontSizePt}
              fontOptions={PROSE_FONT_FAMILY_OPTIONS}
              sizeOptions={CHINESE_FONT_SIZE_OPTIONS}
              onChange={({ fontFamily, fontSizePt }) => {
                patchProseTypography(
                  { [level]: { fontFamily, fontSizePt } },
                  level === 'body' ? fontFamily : undefined,
                );
              }}
            />
          ),
        });
        return;
      }
      const desc = buildChoiceDescriptors()[dialog.kind];
      if (desc) {
        drill.openDrill({
          id: dialog.kind,
          title: desc.title,
          render: () => (
            <BookInspectorChoiceSubView
              title={desc.title}
              subtitle={desc.subtitle}
              initialValue={desc.value}
              options={desc.options}
              disabled={disabled}
              onSelect={desc.onSelect}
            />
          ),
        });
        return;
      }
    }
    setActiveDialog(dialog);
  };

  const renderChoiceDialog = () => {
    if (!activeDialog) return null;
    const desc = buildChoiceDescriptors()[activeDialog.kind];
    if (!desc) return null;
    return (
      <SettingsChoiceDialog
        open
        title={desc.title}
        subtitle={desc.subtitle}
        value={desc.value}
        options={desc.options}
        onSelect={desc.onSelect}
        onClose={() => setActiveDialog(null)}
      />
    );
  };

  const currentLineHeightLabel =
    LINE_HEIGHT_OPTIONS.find(
      (o) => Math.abs(Number(o.value) - proseTypo.lineHeight) < 0.01,
    )?.label ?? `${proseTypo.lineHeight} 倍`;

  const presetPatch = currentPreset.layoutPatch;
  const isPresetCustomized = Boolean(
    (presetPatch.bindingStyle !== undefined &&
      layout.bindingStyle !== presetPatch.bindingStyle) ||
      (presetPatch.paperSize !== undefined &&
        layout.paperSize !== presetPatch.paperSize) ||
      (presetPatch.borderStyle !== undefined &&
        layout.borderStyle !== presetPatch.borderStyle) ||
      (presetPatch.pageNumberStyle !== undefined &&
        layout.pageNumberStyle !== presetPatch.pageNumberStyle) ||
      (presetPatch.headerStyle !== undefined &&
        resolved.headerStyle !== presetPatch.headerStyle) ||
      (presetPatch.openDirection !== undefined &&
        resolved.openDirection !== presetPatch.openDirection) ||
      (presetPatch.tocStyle !== undefined &&
        resolved.tocStyle !== presetPatch.tocStyle) ||
      (presetPatch.articleDirection !== undefined &&
        resolved.articleDirection !== presetPatch.articleDirection) ||
      (presetPatch.lineageTreeStyle !== undefined &&
        currentDirection !== presetPatch.lineageTreeStyle) ||
      (presetPatch.lineageTreeVariant !== undefined &&
        currentVariant !== presetPatch.lineageTreeVariant) ||
      (presetPatch.registerStyle !== undefined &&
        resolved.registerStyle !== presetPatch.registerStyle) ||
      (presetPatch.registerDirection !== undefined &&
        resolved.registerDirection !== presetPatch.registerDirection) ||
      resolved.biographyTemplate.customized,
  );

  const contextValue: BookLayoutSettingsContextValue = {
    layout,
    resolved,
    styleCaps,
    proseTypo,
    currentPreset,
    isPresetCustomized,
    effectiveShowDiaoxian,
    effectiveShowShixi,
    effectiveStartPageNo,
    currentHeaderChoice,
    currentDirection,
    currentVariant,
    variantList,
    effectiveGenerations,
    effectiveLineColor,
    effectivePersonPageRef,
    currentGenBorderStyle,
    currentIndexCols,
    currentLineHeightLabel,
    enabledMemberCount,
    totalMemberCount,
    readOnly,
    disabled,
    sharedOnly,
    hideLineageOutputToggles,
    onLayoutPatch,
    onSelectPreset,
    onSectionInteract,
    onIndexInteract,
    openField,
    openBiographyModal: () => setBioModalOpen(true),
  };

  return (
    <BookLayoutSettingsContext.Provider value={contextValue}>
      {children}

      {renderChoiceDialog()}

      <SettingsInputDialog
        open={activeDialog?.kind === 'volumeNo'}
        title="卷号"
        value={effectiveVolumeNo ?? ''}
        maxLength={40}
        onSave={(val) => onVolumeNoChange?.(val.trim())}
        onClose={() => setActiveDialog(null)}
      />

      <SettingsInputDialog
        open={activeDialog?.kind === 'startPageNo'}
        title="起始页码"
        helperText="成书内页起始编号（1 ~ 99999）"
        inputType="number"
        value={String(effectiveStartPageNo)}
        min={1}
        max={99999}
        onSave={(val) => {
          const parsed = Number.parseInt(val, 10);
          if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 99999) {
            onLayoutPatch({ startPageNo: parsed });
          }
        }}
        onClose={() => setActiveDialog(null)}
      />

      {activeDialog?.kind === 'proseLevel' && (
        <SettingsProseStyleDialog
          open
          title={activeDialog.label}
          fontFamily={proseTypo[activeDialog.level].fontFamily}
          fontSizePt={proseTypo[activeDialog.level].fontSizePt}
          fontOptions={PROSE_FONT_FAMILY_OPTIONS}
          sizeOptions={CHINESE_FONT_SIZE_OPTIONS}
          onSave={({ fontFamily, fontSizePt }) => {
            patchProseTypography(
              {
                [activeDialog.level]: { fontFamily, fontSizePt },
              },
              activeDialog.level === 'body' ? fontFamily : undefined,
            );
          }}
          onClose={() => setActiveDialog(null)}
        />
      )}

      {bioModalOpen && (
        <BiographyTemplateModal
          open={bioModalOpen}
          onClose={() => setBioModalOpen(false)}
          lineageStyle={layout.lineageStyle}
          initialTemplate={resolved.biographyTemplate}
          biographyPunctuation={resolved.biographyPunctuation}
          childrenPunctuation={resolved.childrenPunctuation}
          onSave={(nextTemplate) =>
            onLayoutPatch({ biographyTemplate: nextTemplate })
          }
        />
      )}
    </BookLayoutSettingsContext.Provider>
  );
};
