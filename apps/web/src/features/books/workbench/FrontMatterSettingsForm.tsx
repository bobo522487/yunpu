import React from 'react';
import { Check } from 'lucide-react';
import type {
  BookFrontMatterStyle,
  BookWritingDirection,
  FrontMatterBgPageKey,
} from '@yunpu/shared';
import { FormSelect } from '@/components/ui/form-select';
import {
  InspectorPropertyRow,
  InspectorSection,
  InspectorSegmentedControl,
  InspectorSwitchRow,
} from '@/components/ui/inspector-primitives';
import {
  COVER_PATTERN_OPTIONS,
  COVER_TITLE_SLIP_OPTIONS,
  type CoverPatternId,
  type CoverTitleSlipStyle,
} from '../domain/bookCover';
import {
  COVER_BG_PRESETS,
  encodeCoverBgPresetToken,
  getCoverBgPresetDataUri,
  isCoverBgPresetToken,
  parseCoverBgPresetId,
} from '../domain/bookCoverBgPresets';
import {
  COVER_TEMPLATE_CARDS,
  TITLE_TEMPLATE_CARDS,
} from '../components/frontMatterFields';
import {
  BookPageCommonPropertySections,
  type PagePresetOption,
} from '../components/BookPageCommonPropertySections';
import { TITLE_PAGE_VISIBILITY_OPTIONS } from '../domain/bookFrontMatter';
import type {
  FrontMatterFormValues,
  FrontMatterStylePatch,
  FrontMatterTextFieldPatch,
  UnifiedPreviewSpreadId,
} from './bookStyleWorkbenchModel';
import {
  AssetImageUploadRow,
  CustomBgUploadRow,
  MiniInputRow,
  type WorkbenchAssetUploader,
} from './WorkbenchFormRows';

export type FrontMatterSurfaceMode = 'full' | 'page_visual' | 'book_content';

export type { FrontMatterStylePatch, FrontMatterTextFieldPatch };

export interface FrontMatterSettingsFormProps {
  idPrefix: 'family' | 'book';
  sectionTestId: string;
  sectionRef?: React.RefObject<HTMLElement | null>;
  disabled: boolean;
  values: FrontMatterFormValues;
  /** 仅渲染指定装帧单页（单册上下文工作台按页拆分复用；省略则渲染全部 6 页） */
  visiblePage?: FrontMatterBgPageKey;
  /** 表单可见面模式：full（完整）/ page_visual（仅非画布点击页面视觉属性）/ book_content（仅文案与显隐），消除互斥双布尔（ADR-0206） */
  surfaceMode?: FrontMatterSurfaceMode;
  showCopyrightQrToggle?: boolean;
  showCopyrightBookNameInput?: boolean;
  onChangeText: (patch: FrontMatterTextFieldPatch) => void;
  onFlushText: () => void;
  onChangeStyle: (patch: FrontMatterStylePatch, immediate?: boolean) => void;
  onChangeBgMode: (
    pageKey: FrontMatterBgPageKey,
    mode: 'default' | 'custom',
  ) => void;
  onChangeBgImage: (
    pageKey: FrontMatterBgPageKey,
    url: string | undefined,
  ) => void;
  onChangeBgColor?: (
    pageKey: FrontMatterBgPageKey,
    color: string | undefined,
  ) => void;
  onChangePageDirection?: (
    pageKey: FrontMatterBgPageKey,
    direction: BookWritingDirection | undefined,
  ) => void;
  onUploadFile: WorkbenchAssetUploader;
  onFocusSpread: (spreadId: UnifiedPreviewSpreadId) => void;
}

interface BgPresetPickerProps {
  pageKey: FrontMatterBgPageKey;
  switchIdPrefix: string;
  bgCustom: boolean;
  imageUrl?: string;
  disabled: boolean;
  onSelectPreset: (token: string) => void;
  onClearBgImage: () => void;
  onUploadFile: WorkbenchAssetUploader;
  onImageChange: (url: string | undefined) => void;
  onFocus: () => void;
}

const BgPresetPicker: React.FC<BgPresetPickerProps> = ({
  pageKey,
  switchIdPrefix,
  bgCustom,
  imageUrl,
  disabled,
  onSelectPreset,
  onClearBgImage,
  onUploadFile,
  onImageChange,
  onFocus,
}) => {
  const activePresetId = bgCustom ? parseCoverBgPresetId(imageUrl) : null;
  const customUploadedUrl =
    bgCustom && imageUrl && !isCoverBgPresetToken(imageUrl)
      ? imageUrl
      : undefined;

  return (
    <div
      data-testid={`${switchIdPrefix}-bg-presets-${pageKey}`}
      className="flex flex-col gap-2 pt-1"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-medium leading-[18px] text-[#374151] dark:text-muted-foreground select-none">
          背景图片
        </span>
        {bgCustom && (
          <button
            type="button"
            disabled={disabled}
            data-testid={`${switchIdPrefix}-bg-clear-${pageKey}`}
            onClick={() => {
              onFocus();
              onClearBgImage();
            }}
            className="text-xs text-muted-foreground hover:text-foreground cursor-pointer disabled:opacity-50"
          >
            恢复默认底色
          </button>
        )}
      </div>
      <div
        role="radiogroup"
        aria-label="预设背景图片"
        className="grid grid-cols-3 gap-1.5"
      >
        {COVER_BG_PRESETS.map((preset) => {
          const active = activePresetId === preset.id;
          const previewUri = getCoverBgPresetDataUri(preset.id);
          return (
            <button
              key={preset.id}
              type="button"
              role="radio"
              aria-checked={active}
              title={preset.description}
              disabled={disabled}
              data-testid={`bg-preset-${pageKey}-${preset.id}`}
              onClick={() => {
                onFocus();
                onSelectPreset(encodeCoverBgPresetToken(preset.id));
              }}
              className={`group flex flex-col items-stretch overflow-hidden rounded-[7px] border text-left transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                active
                  ? 'border-primary ring-1 ring-primary/30 bg-primary/[0.04]'
                  : 'border-[#E7E7E9] dark:border-border bg-white dark:bg-card hover:border-[#D1D5DB]'
              }`}
            >
              <span
                aria-hidden="true"
                className="relative h-9 w-full block border-b border-black/10 bg-cover bg-center"
                style={{
                  backgroundColor: preset.swatchColor,
                  backgroundImage: `url("${previewUri}")`,
                }}
              >
                {active && (
                  <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xs">
                    <Check size={10} />
                  </span>
                )}
              </span>
              <span className="px-1.5 py-1 text-xs font-medium truncate text-[#374151] dark:text-foreground">
                {preset.label}
              </span>
            </button>
          );
        })}
      </div>
      <CustomBgUploadRow
        pageKey={pageKey}
        testId={`${switchIdPrefix}-bg-upload-${pageKey}`}
        imageUrl={customUploadedUrl}
        disabled={disabled}
        onUploadFile={onUploadFile}
        onImageChange={(u) => {
          onFocus();
          if (u) {
            onSelectPreset(u);
          } else {
            onImageChange(undefined);
          }
        }}
        onFocus={onFocus}
      />
    </div>
  );
};

/**
 * 封面扉页 6 组（封一 / 封二 / 扉页 / 牌记 / 封三 / 封四）共享表单（ADR-0199 扁平 NocoDB 规范）：
 * 家族默认版式与单册谱书设置共用同一套控件、布局与交互语义。
 */
export const FrontMatterSettingsForm: React.FC<FrontMatterSettingsFormProps> = ({
  idPrefix,
  sectionTestId,
  sectionRef,
  disabled,
  values,
  visiblePage,
  surfaceMode = 'full',
  showCopyrightQrToggle = false,
  showCopyrightBookNameInput = false,
  onChangeText,
  onFlushText,
  onChangeStyle,
  onChangeBgMode,
  onChangeBgImage,
  onChangeBgColor,
  onChangePageDirection,
  onUploadFile,
  onFocusSpread,
}) => {
  const showPage = (key: FrontMatterBgPageKey) => !visiblePage || visiblePage === key;
  const coverBgCustom = values.customPageBgModes.cover === 'custom';
  const coverInsideBgCustom = values.customPageBgModes.cover_inside === 'custom';
  const titleBgCustom = values.customPageBgModes.title_page === 'custom';
  const copyrightBgCustom = values.customPageBgModes.copyright === 'custom';
  const backCoverInsideBgCustom =
    values.customPageBgModes.back_cover_inside === 'custom';
  const backCoverBgCustom = values.customPageBgModes.back_cover === 'custom';

  const showVisuals = surfaceMode !== 'book_content';
  const showContentFields = surfaceMode !== 'page_visual';
  const switchIdPrefix = idPrefix === 'family' ? 'fm' : 'book-fm';

  const renderBgPresetPicker = (
    pageKey: FrontMatterBgPageKey,
    spreadId: UnifiedPreviewSpreadId,
  ) => (
    <BgPresetPicker
      pageKey={pageKey}
      switchIdPrefix={switchIdPrefix}
      bgCustom={values.customPageBgModes[pageKey] === 'custom'}
      imageUrl={values.customPageImages[pageKey]}
      disabled={disabled}
      onSelectPreset={(val) => {
        onChangeBgMode(pageKey, 'custom');
        onChangeBgImage(pageKey, val);
      }}
      onClearBgImage={() => {
        onChangeBgMode(pageKey, 'default');
        onChangeBgImage(pageKey, undefined);
      }}
      onUploadFile={onUploadFile}
      onImageChange={(u) => onChangeBgImage(pageKey, u)}
      onFocus={() => onFocusSpread(spreadId)}
    />
  );

  if (surfaceMode === 'page_visual' && visiblePage) {
    const spreadByPage: Record<FrontMatterBgPageKey, UnifiedPreviewSpreadId> = {
      cover: 'cover',
      cover_inside: 'cover_inside_title',
      title_page: 'cover_inside_title',
      copyright: 'copyright_toc',
      back_cover_inside: 'back_cover_inside',
      back_cover: 'back_cover',
    };
    const spreadId = spreadByPage[visiblePage];
    const coverPresetOptions: readonly PagePresetOption[] = [
      { value: 'none', label: '无' },
      ...COVER_TEMPLATE_CARDS.map((c) => ({ value: c.style, label: c.name })),
    ];
    const titlePresetOptions: readonly PagePresetOption[] = [
      { value: 'none', label: '无' },
      ...TITLE_TEMPLATE_CARDS.map((c) => ({ value: c.style, label: c.name })),
    ];
    const isCoverGroup = visiblePage === 'cover' || visiblePage === 'back_cover';
    const isTitleGroup =
      visiblePage === 'title_page' || visiblePage === 'copyright';
    const presetOptions: readonly PagePresetOption[] = isCoverGroup
      ? coverPresetOptions
      : isTitleGroup
        ? titlePresetOptions
        : visiblePage === 'cover_inside'
          ? [
              { value: 'none', label: '无' },
              { value: 'cover_inside', label: '封面封二（内衬）' },
            ]
          : [
              { value: 'none', label: '无' },
              { value: 'back_cover_inside', label: '封底封三（内衬）' },
            ];
    const presetValue = isCoverGroup
      ? values.coverStyle
      : isTitleGroup
        ? values.titleStyle
        : visiblePage;
    const defaultTitleByPage: Record<FrontMatterBgPageKey, string> = {
      cover: values.bookName || '封面封一',
      cover_inside: '封面封二',
      title_page: values.bookName || '扉页正面',
      copyright: '扉页反面（牌记）',
      back_cover_inside: '封底封三',
      back_cover: '封底封四',
    };
    const isTitleEditable =
      visiblePage === 'cover' || visiblePage === 'title_page';
    const defaultDirection: BookWritingDirection =
      visiblePage === 'cover' || visiblePage === 'title_page'
        ? values.coverStyle === 'modern' || values.titleStyle === 'modern'
          ? 'horizontal'
          : 'vertical'
        : 'horizontal';
    const currentBgImage =
      values.customPageBgModes[visiblePage] === 'custom'
        ? values.customPageImages[visiblePage]
        : undefined;

    return (
      <section
        ref={sectionRef}
        role="tabpanel"
        aria-label="封面扉页"
        data-testid={sectionTestId}
        className="flex flex-col gap-5 pb-16 min-w-0"
        onPointerDown={() => onFocusSpread(spreadId)}
      >
        <BookPageCommonPropertySections
          pageId={visiblePage}
          disabled={disabled}
          presetOptions={presetOptions}
          presetValue={presetValue}
          onChangePreset={(nextPreset) => {
            onFocusSpread(spreadId);
            if (isCoverGroup) {
              onChangeStyle({ coverStyle: nextPreset as BookFrontMatterStyle }, true);
            } else if (isTitleGroup) {
              onChangeStyle({ titleStyle: nextPreset as BookFrontMatterStyle }, true);
            }
          }}
          titleValue={defaultTitleByPage[visiblePage]}
          titleReadOnly={!isTitleEditable}
          onChangeTitle={
            isTitleEditable
              ? (next) => onChangeText({ bookName: next })
              : undefined
          }
          onBlurTitle={isTitleEditable ? onFlushText : undefined}
          extraPageRows={
            visiblePage === 'cover' ? (
              <>
                <InspectorPropertyRow label="纹样">
                  <FormSelect
                    aria-label="封面纹样"
                    disabled={disabled}
                    value={values.coverPattern}
                    options={COVER_PATTERN_OPTIONS.map((opt) => ({
                      value: opt.id,
                      label: opt.label,
                    }))}
                    onValueChange={(v) => {
                      onFocusSpread('cover');
                      onChangeStyle({ coverPattern: v as CoverPatternId }, true);
                    }}
                  />
                </InspectorPropertyRow>
                <InspectorPropertyRow label="题签">
                  <InspectorSegmentedControl
                    ariaLabel="封面题签样式"
                    value={values.coverTitleSlipStyle}
                    disabled={disabled}
                    options={COVER_TITLE_SLIP_OPTIONS.map((opt) => ({
                      value: opt.id as CoverTitleSlipStyle,
                      label: opt.label,
                    }))}
                    onChange={(next) => {
                      onFocusSpread('cover');
                      onChangeStyle(
                        { coverTitleSlipStyle: next as CoverTitleSlipStyle },
                        true,
                      );
                    }}
                  />
                </InspectorPropertyRow>
              </>
            ) : visiblePage === 'back_cover' ? (
              <InspectorPropertyRow label="纹样">
                <FormSelect
                  aria-label="封底纹样"
                  disabled={disabled}
                  value={values.coverPattern}
                  options={COVER_PATTERN_OPTIONS.map((opt) => ({
                    value: opt.id,
                    label: opt.label,
                  }))}
                  onValueChange={(v) => {
                    onFocusSpread('back_cover');
                    onChangeStyle({ coverPattern: v as CoverPatternId }, true);
                  }}
                />
              </InspectorPropertyRow>
            ) : undefined
          }
          directionValue={
            values.customPageDirections?.[visiblePage] ?? defaultDirection
          }
          onChangeDirection={(dir) => {
            onFocusSpread(spreadId);
            onChangePageDirection?.(visiblePage, dir);
          }}
          backgroundColor={values.customPageBackgroundColors?.[visiblePage]}
          onChangeBackgroundColor={(color) => {
            onFocusSpread(spreadId);
            onChangeBgColor?.(visiblePage, color);
          }}
          backgroundImage={currentBgImage}
          onChangeBackgroundImage={(url) => {
            onFocusSpread(spreadId);
            if (url) {
              onChangeBgMode(visiblePage, 'custom');
              onChangeBgImage(visiblePage, url);
            } else {
              onChangeBgMode(visiblePage, 'default');
              onChangeBgImage(visiblePage, undefined);
            }
          }}
          onUploadFile={(file) => onUploadFile(file, `${visiblePage}-bg`)}
        />
      </section>
    );
  }

  return (
    <section
      ref={sectionRef}
      role="tabpanel"
      aria-label="封面扉页"
      data-testid={sectionTestId}
      className="flex flex-col gap-5 pb-16 min-w-0"
    >
      {/* 分组 1：封一 */}
      {showPage('cover') && (
        <InspectorSection
          title={!visiblePage ? '封一' : undefined}
          onPointerDown={() => onFocusSpread('cover')}
        >
          {showContentFields && (
            <>
          <MiniInputRow
            id={`${idPrefix}-fm-book-name`}
            label="谱名"
            disabled={disabled}
            maxLength={200}
            value={values.bookName}
            onChange={(v) => onChangeText({ bookName: v })}
            onFocus={() => onFocusSpread('cover')}
            onBlur={onFlushText}
          />
          <MiniInputRow
            id={`${idPrefix}-fm-volume-no`}
            label="卷号"
            disabled={disabled}
            maxLength={40}
            value={values.volumeNo}
            onChange={(v) => onChangeText({ volumeNo: v })}
            onFocus={() => onFocusSpread('cover')}
            onBlur={onFlushText}
          />
          <MiniInputRow
            id={`${idPrefix}-fm-volume-title`}
            label="卷名"
            disabled={disabled}
            maxLength={80}
            value={values.volumeTitle}
            onChange={(v) => onChangeText({ volumeTitle: v })}
            onFocus={() => onFocusSpread('cover')}
            onBlur={onFlushText}
          />
          <MiniInputRow
            id={`${idPrefix}-fm-cover-year`}
            label="年份"
            disabled={disabled}
            maxLength={40}
            value={values.coverYear}
            onChange={(v) => onChangeText({ coverYear: v })}
            onFocus={() => onFocusSpread('cover')}
            onBlur={onFlushText}
          />
          <MiniInputRow
            id={`${idPrefix}-fm-edition-round`}
            label="修次"
            disabled={disabled}
            maxLength={60}
            value={values.editionRound}
            onChange={(v) => onChangeText({ editionRound: v })}
            onFocus={() => onFocusSpread('cover')}
            onBlur={onFlushText}
          />
            </>
          )}

          {showVisuals && (
            <>
              <div className="flex flex-col gap-1.5 pt-1">
                <span className="text-[13px] font-medium leading-[18px] text-[#374151] dark:text-muted-foreground select-none">
                  颜色
                </span>
                <div
                  role="radiogroup"
                  aria-label="封一颜色"
                  className="flex flex-wrap items-center gap-1.5"
                >
                  {COVER_TEMPLATE_CARDS.map((card) => {
                    const active = !coverBgCustom && values.coverStyle === card.style;
                    return (
                      <button
                        key={card.style}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        title={card.name}
                        disabled={disabled}
                        data-testid={`cover-tpl-${card.style}`}
                        onClick={() => {
                          onFocusSpread('cover');
                          onChangeStyle(
                            {
                              coverStyle: card.style as BookFrontMatterStyle,
                              resetBgModeToDefault: 'cover',
                            },
                            true,
                          );
                        }}
                        className={`shrink-0 inline-flex items-center gap-1.5 h-7 pl-1.5 pr-2 rounded-[7px] border text-[12px] transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                          active
                            ? 'border-primary bg-primary/[0.06] text-primary font-semibold'
                            : 'border-[#E7E7E9] dark:border-border bg-white dark:bg-card text-[#374151] dark:text-foreground hover:border-[#D1D5DB]'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="w-2.5 h-3.5 rounded-[2px] border border-black/15 shrink-0 inline-flex items-center justify-center"
                          style={{ backgroundColor: card.clothBg }}
                        >
                          {active && (
                            <Check size={8} style={{ color: card.slipBg }} />
                          )}
                        </span>
                        <span className="whitespace-nowrap">{card.name}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    role="radio"
                    aria-checked={coverBgCustom}
                    disabled={disabled}
                    data-testid={`${switchIdPrefix}-bg-cover-custom`}
                    onClick={() => {
                      onFocusSpread('cover');
                      onChangeBgMode('cover', 'custom');
                    }}
                    className={`shrink-0 inline-flex items-center h-7 px-2 rounded-[7px] border text-[12px] whitespace-nowrap transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                      coverBgCustom
                        ? 'border-primary bg-primary/[0.06] text-primary font-semibold'
                        : 'border-[#E7E7E9] dark:border-border bg-white dark:bg-card text-[#374151] dark:text-foreground hover:border-[#D1D5DB]'
                    }`}
                  >
                    自定义
                  </button>
                </div>
              </div>

          {renderBgPresetPicker('cover', 'cover')}

              {!coverBgCustom && (
                <InspectorPropertyRow label="暗纹">
                  <FormSelect
                    size="sm"
                    aria-label="暗纹"
                    disabled={disabled}
                    value={values.coverPattern}
                    onValueChange={(v) => {
                      onFocusSpread('cover');
                      onChangeStyle({ coverPattern: v as CoverPatternId });
                    }}
                    className="w-full h-8 rounded-[8px] border-[#E7E7E9] bg-white dark:bg-card"
                    options={COVER_PATTERN_OPTIONS.map((opt) => ({
                      value: opt.id,
                      label: opt.label,
                    }))}
                  />
                </InspectorPropertyRow>
              )}

              <InspectorPropertyRow label="题签框">
                <InspectorSegmentedControl
                  ariaLabel="题签框"
                  disabled={disabled}
                  value={values.coverTitleSlipStyle}
                  options={COVER_TITLE_SLIP_OPTIONS.map((opt) => ({
                    value: opt.id as CoverTitleSlipStyle,
                    label: opt.label,
                    testId: `cover-slip-${opt.id}`,
                  }))}
                  onChange={(next) => {
                    onFocusSpread('cover');
                    onChangeStyle({ coverTitleSlipStyle: next });
                  }}
                />
              </InspectorPropertyRow>
            </>
          )}

          {showContentFields && (
            [
              {
                key: 'showCoverJunwang',
                label: '郡望',
                checked: values.showCoverJunwang,
              },
              {
                key: 'showCoverHallName',
                label: '堂号',
                checked: values.showCoverHallName,
              },
            ] as const
          ).map((item) => (
            <InspectorSwitchRow
              key={item.key}
              id={`${switchIdPrefix}-${item.key}`}
              label={item.label}
              disabled={disabled}
              checked={item.checked}
              onCheckedChange={(checked) => {
                onFocusSpread('cover');
                onChangeStyle({ [item.key]: checked });
              }}
            />
          ))}
        </InspectorSection>
      )}

      {/* 分组 2：封二 */}
      {showPage('cover_inside') && (
        <InspectorSection
          title={!visiblePage ? '封二' : undefined}
          onPointerDown={() => onFocusSpread('cover_inside_title')}
        >
          <InspectorPropertyRow label="背景">
            <InspectorSegmentedControl
              ariaLabel="封二背景"
              disabled={disabled}
              value={coverInsideBgCustom ? 'custom' : 'default'}
              options={[
                {
                  value: 'default',
                  label: '白色',
                  testId: `${switchIdPrefix}-bg-cover_inside-default`,
                },
                {
                  value: 'custom',
                  label: '自定义',
                  testId: `${switchIdPrefix}-bg-cover_inside-custom`,
                },
              ]}
              onChange={(mode) => {
                onFocusSpread('cover_inside_title');
                onChangeBgMode('cover_inside', mode);
              }}
            />
          </InspectorPropertyRow>
          {renderBgPresetPicker('cover_inside', 'cover_inside_title')}
        </InspectorSection>
      )}

      {/* 分组 3：扉页 */}
      {showPage('title_page') && (
        <InspectorSection
          title={!visiblePage ? '扉页' : undefined}
          onPointerDown={() => onFocusSpread('cover_inside_title')}
        >
          {showVisuals && (
            <>
              <div className="flex flex-col gap-1.5">
                <span className="text-[13px] font-medium leading-[18px] text-[#374151] dark:text-muted-foreground select-none">
                  扉页内容
                </span>
                <div
                  role="radiogroup"
                  aria-label="扉页内容"
                  className="flex flex-wrap items-center gap-1.5"
                >
                  {TITLE_TEMPLATE_CARDS.map((card) => {
                    const active = !titleBgCustom && values.titleStyle === card.style;
                    return (
                      <button
                        key={card.style}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        disabled={disabled}
                        data-testid={`title-tpl-${card.style}`}
                        onClick={() => {
                          onFocusSpread('cover_inside_title');
                          onChangeStyle(
                            {
                              titleStyle: card.style as BookFrontMatterStyle,
                              resetBgModeToDefault: 'title_page',
                            },
                            true,
                          );
                        }}
                        className={`inline-flex items-center justify-center gap-1.5 h-7 px-2 rounded-[7px] border text-[12px] whitespace-nowrap transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                          active
                            ? 'border-primary bg-primary/[0.06] text-primary font-semibold'
                            : 'border-[#E7E7E9] dark:border-border bg-white dark:bg-card text-[#374151] dark:text-foreground hover:border-[#D1D5DB]'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="w-2.5 h-3.5 rounded-[2px] border border-black/15 shrink-0"
                          style={{ backgroundColor: card.surfaceBg }}
                        />
                        <span>{card.name}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    role="radio"
                    aria-checked={titleBgCustom}
                    disabled={disabled}
                    data-testid={`${switchIdPrefix}-bg-title_page-custom`}
                    onClick={() => {
                      onFocusSpread('cover_inside_title');
                      onChangeBgMode('title_page', 'custom');
                    }}
                    className={`inline-flex items-center h-7 px-2 rounded-[7px] border text-[12px] whitespace-nowrap transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                      titleBgCustom
                        ? 'border-primary bg-primary/[0.06] text-primary font-semibold'
                        : 'border-[#E7E7E9] dark:border-border bg-white dark:bg-card text-[#374151] dark:text-foreground hover:border-[#D1D5DB]'
                    }`}
                  >
                    自定义
                  </button>
                </div>
              </div>
          {renderBgPresetPicker('title_page', 'cover_inside_title')}
            </>
          )}
          {showContentFields && (
            <>
              {TITLE_PAGE_VISIBILITY_OPTIONS.map((item) => (
                <InspectorSwitchRow
                  key={item.key}
                  id={`${idPrefix}-fm-${item.key}`}
                  label={item.label}
                  disabled={disabled}
                  checked={values[item.key]}
                  onCheckedChange={(checked) => {
                    onFocusSpread('cover_inside_title');
                    onChangeStyle({ [item.key]: checked }, true);
                  }}
                />
              ))}
              <MiniInputRow
                id={`${idPrefix}-fm-compilation-date`}
                label="编撰日期"
                disabled={disabled}
                maxLength={40}
                value={values.compilationDate}
                onChange={(v) => onChangeText({ compilationDate: v })}
                onFocus={() => onFocusSpread('cover_inside_title')}
                onBlur={onFlushText}
              />
            </>
          )}
        </InspectorSection>
      )}

      {/* 分组 4：牌记 */}
      {showPage('copyright') && (
        <InspectorSection
          title={!visiblePage ? '牌记' : undefined}
          onPointerDown={() => onFocusSpread('copyright_toc')}
        >
          {showVisuals && (
            <>
              <InspectorPropertyRow label="背景">
                <InspectorSegmentedControl
                  ariaLabel="牌记背景"
                  disabled={disabled}
                  value={copyrightBgCustom ? 'custom' : 'default'}
                  options={[
                    {
                      value: 'default',
                      label: '白色',
                      testId: `${switchIdPrefix}-bg-copyright-default`,
                    },
                    {
                      value: 'custom',
                      label: '自定义',
                      testId: `${switchIdPrefix}-bg-copyright-custom`,
                    },
                  ]}
                  onChange={(mode) => {
                    onFocusSpread('copyright_toc');
                    onChangeBgMode('copyright', mode);
                  }}
                />
              </InspectorPropertyRow>
          {renderBgPresetPicker('copyright', 'copyright_toc')}
            </>
          )}
          {showContentFields && (
            <>
          {showCopyrightBookNameInput && (
            <MiniInputRow
              id={`${idPrefix}-fm-cp-book-name`}
              label="谱名"
              disabled={disabled}
              maxLength={200}
              value={values.bookName}
              onChange={(v) => onChangeText({ bookName: v })}
              onFocus={() => onFocusSpread('copyright_toc')}
              onBlur={onFlushText}
            />
          )}
          <MiniInputRow
            id={`${idPrefix}-fm-editor`}
            label="编者"
            disabled={disabled}
            maxLength={120}
            value={values.editor}
            onChange={(v) => onChangeText({ editor: v })}
            onFocus={() => onFocusSpread('copyright_toc')}
            onBlur={onFlushText}
          />
          <MiniInputRow
            id={`${idPrefix}-fm-issue-date`}
            label="出版时间"
            placeholder="如：2020年"
            disabled={disabled}
            maxLength={60}
            value={values.issueDate}
            onChange={(v) => onChangeText({ issueDate: v })}
            onFocus={() => onFocusSpread('copyright_toc')}
            onBlur={onFlushText}
          />
          <MiniInputRow
            id={`${idPrefix}-fm-book-format`}
            label="开本"
            disabled={disabled}
            maxLength={60}
            value={values.bookFormat}
            onChange={(v) => onChangeText({ bookFormat: v })}
            onFocus={() => onFocusSpread('copyright_toc')}
            onBlur={onFlushText}
          />
          <MiniInputRow
            id={`${idPrefix}-fm-print-sheets`}
            label="页码"
            placeholder="如：162页"
            disabled={disabled}
            maxLength={40}
            value={values.printSheets}
            onChange={(v) => onChangeText({ printSheets: v })}
            onFocus={() => onFocusSpread('copyright_toc')}
            onBlur={onFlushText}
          />
          <MiniInputRow
            id={`${idPrefix}-fm-print-run`}
            label="印数"
            placeholder="如：100本"
            disabled={disabled}
            maxLength={40}
            value={values.printRun}
            onChange={(v) => onChangeText({ printRun: v })}
            onFocus={() => onFocusSpread('copyright_toc')}
            onBlur={onFlushText}
          />
            </>
          )}
          {showCopyrightQrToggle && (
            <InspectorSwitchRow
              id={`${switchIdPrefix}-showCopyrightQr`}
              label="显示小程序码"
              disabled={disabled}
              checked={values.showCopyrightQr}
              onCheckedChange={(checked) => {
                onFocusSpread('copyright_toc');
                onChangeStyle({ showCopyrightQr: checked }, true);
              }}
            />
          )}
          {(!showCopyrightQrToggle || values.showCopyrightQr) && (
            <AssetImageUploadRow
              assetTitle="front-matter-copyright-qr"
              label="小程序码"
              uploadedText="已上传小程序码"
              removeAriaLabel="移除小程序码"
              thumbnailClassName="h-8 w-8 rounded-[4px] border border-[#E7E7E9] object-contain bg-white p-0.5 shrink-0"
              testId={`${switchIdPrefix}-copyright-qr-upload`}
              imageUrl={values.copyrightQrImageUrl}
              disabled={disabled}
              onUploadFile={onUploadFile}
              onImageChange={(u) => {
                onFocusSpread('copyright_toc');
                onChangeStyle(
                  {
                    copyrightQrImageUrl: u,
                    ...(showCopyrightQrToggle
                      ? {}
                      : { showCopyrightQr: Boolean(u) }),
                  },
                  true,
                );
              }}
              onFocus={() => onFocusSpread('copyright_toc')}
            />
          )}
        </InspectorSection>
      )}

      {/* 分组 5：封三 */}
      {showPage('back_cover_inside') && (
        <InspectorSection
          title={!visiblePage ? '封三' : undefined}
          onPointerDown={() => onFocusSpread('back_cover_inside')}
        >
          <InspectorPropertyRow label="背景">
            <InspectorSegmentedControl
              ariaLabel="封三背景"
              disabled={disabled}
              value={backCoverInsideBgCustom ? 'custom' : 'default'}
              options={[
                {
                  value: 'default',
                  label: '白色',
                  testId: `${switchIdPrefix}-bg-back_cover_inside-default`,
                },
                {
                  value: 'custom',
                  label: '自定义',
                  testId: `${switchIdPrefix}-bg-back_cover_inside-custom`,
                },
              ]}
              onChange={(mode) => {
                onFocusSpread('back_cover_inside');
                onChangeBgMode('back_cover_inside', mode);
              }}
            />
          </InspectorPropertyRow>
          {renderBgPresetPicker('back_cover_inside', 'back_cover_inside')}
        </InspectorSection>
      )}

      {/* 分组 6：封四 */}
      {showPage('back_cover') && (
        <InspectorSection
          title={!visiblePage ? '封四' : undefined}
          onPointerDown={() => onFocusSpread('back_cover')}
        >
          {showVisuals && (
            <>
              <div className="flex flex-col gap-1.5">
                <span className="text-[13px] font-medium leading-[18px] text-[#374151] dark:text-muted-foreground select-none">
                  颜色
                </span>
                <div
                  role="radiogroup"
                  aria-label="封四颜色"
                  className="flex flex-wrap items-center gap-1.5"
                >
                  {COVER_TEMPLATE_CARDS.map((card) => {
                    const active =
                      !backCoverBgCustom && values.coverStyle === card.style;
                    return (
                      <button
                        key={card.style}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        title={card.name}
                        disabled={disabled}
                        onClick={() => {
                          onFocusSpread('back_cover');
                          onChangeStyle(
                            {
                              coverStyle: card.style as BookFrontMatterStyle,
                              resetBgModeToDefault: 'back_cover',
                            },
                            true,
                          );
                        }}
                        className={`shrink-0 inline-flex items-center gap-1.5 h-7 pl-1.5 pr-2 rounded-[7px] border text-[12px] transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                          active
                            ? 'border-primary bg-primary/[0.06] text-primary font-semibold'
                            : 'border-[#E7E7E9] dark:border-border bg-white dark:bg-card text-[#374151] dark:text-foreground hover:border-[#D1D5DB]'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="w-2.5 h-3.5 rounded-[2px] border border-black/15 shrink-0 inline-flex items-center justify-center"
                          style={{ backgroundColor: card.clothBg }}
                        >
                          {active && (
                            <Check size={8} style={{ color: card.slipBg }} />
                          )}
                        </span>
                        <span className="whitespace-nowrap">{card.name}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    role="radio"
                    aria-checked={backCoverBgCustom}
                    disabled={disabled}
                    data-testid={`${switchIdPrefix}-bg-back_cover-custom`}
                    onClick={() => {
                      onFocusSpread('back_cover');
                      onChangeBgMode('back_cover', 'custom');
                    }}
                    className={`shrink-0 inline-flex items-center h-7 px-2 rounded-[7px] border text-[12px] whitespace-nowrap transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                      backCoverBgCustom
                        ? 'border-primary bg-primary/[0.06] text-primary font-semibold'
                        : 'border-[#E7E7E9] dark:border-border bg-white dark:bg-card text-[#374151] dark:text-foreground hover:border-[#D1D5DB]'
                    }`}
                  >
                    自定义
                  </button>
                </div>
              </div>
          {renderBgPresetPicker('back_cover', 'back_cover')}
            </>
          )}
          {showContentFields && (
            <>
          <InspectorSwitchRow
            id={`${switchIdPrefix}-showBackCoverJunwang`}
            label="郡望"
            disabled={disabled}
            checked={values.showBackCoverJunwang}
            onCheckedChange={(checked) => {
              onFocusSpread('back_cover');
              onChangeStyle({ showBackCoverJunwang: checked });
            }}
          />
          <InspectorSwitchRow
            id={`${switchIdPrefix}-showBackCoverHallName`}
            label="堂号"
            disabled={disabled}
            checked={values.showBackCoverHallName}
            onCheckedChange={(checked) => {
              onFocusSpread('back_cover');
              onChangeStyle({ showBackCoverHallName: checked });
            }}
          />
          <InspectorSwitchRow
            id={`${switchIdPrefix}-showBackCoverSeal`}
            label="堂号印章"
            disabled={disabled}
            checked={values.showBackCoverSeal}
            onCheckedChange={(checked) => {
              onFocusSpread('back_cover');
              onChangeStyle({ showBackCoverSeal: checked });
            }}
          />
          <InspectorSwitchRow
            id={`${switchIdPrefix}-showBackCoverCustodyNote`}
            label="保管语"
            disabled={disabled}
            checked={values.showBackCoverCustodyNote}
            onCheckedChange={(checked) => {
              onFocusSpread('back_cover');
              onChangeStyle({ showBackCoverCustodyNote: checked });
            }}
          />
          {values.showBackCoverCustodyNote && (
            <MiniInputRow
              id={`${idPrefix}-fm-summary`}
              label="保管语"
              disabled={disabled}
              maxLength={120}
              value={values.summary}
              onChange={(v) => onChangeText({ summary: v })}
              onFocus={() => onFocusSpread('back_cover')}
              onBlur={onFlushText}
            />
          )}
            </>
          )}
        </InspectorSection>
      )}
    </section>
  );
};
