import React from 'react';
import { Check } from 'lucide-react';
import type {
  BookFrontMatterStyle,
  FrontMatterBgPageKey,
} from '@yunpu/shared';
import { FormSelect } from '@/components/ui/form-select';
import { Switch } from '@/components/ui/switch';
import {
  COVER_PATTERN_OPTIONS,
  COVER_TITLE_SLIP_OPTIONS,
  type CoverPatternId,
  type CoverTitleSlipStyle,
} from '../domain/bookCover';
import {
  COVER_TEMPLATE_CARDS,
  TITLE_TEMPLATE_CARDS,
} from '../components/frontMatterFields';
import { TITLE_PAGE_VISIBILITY_OPTIONS } from '../domain/bookFrontMatter';
import type {
  FrontMatterFormValues,
  UnifiedPreviewSpreadId,
} from './bookStyleWorkbenchModel';
import {
  AssetImageUploadRow,
  CustomBgUploadRow,
  MiniInputRow,
  type WorkbenchAssetUploader,
} from './WorkbenchFormRows';

export interface FrontMatterTextFieldPatch {
  bookName?: string;
  volumeNo?: string;
  volumeTitle?: string;
  coverYear?: string;
  editionRound?: string;
  compilationDate?: string;
  editor?: string;
  issueDate?: string;
  bookFormat?: string;
  printSheets?: string;
  printRun?: string;
  summary?: string;
  archiveCode?: string;
}

export interface FrontMatterStylePatch {
  coverStyle?: BookFrontMatterStyle;
  titleStyle?: BookFrontMatterStyle;
  coverPattern?: CoverPatternId;
  coverTitleSlipStyle?: CoverTitleSlipStyle;
  showCoverJunwang?: boolean;
  showCoverHallName?: boolean;
  showTitlePageBookName?: boolean;
  showTitlePageVolumeTitle?: boolean;
  showTitlePageVolumeNo?: boolean;
  showTitlePageJunwang?: boolean;
  showTitlePageHallName?: boolean;
  showCopyrightQr?: boolean;
  copyrightQrImageUrl?: string | undefined;
  showBackCoverJunwang?: boolean;
  showBackCoverHallName?: boolean;
  showBackCoverSeal?: boolean;
  showBackCoverCustodyNote?: boolean;
  resetBgModeToDefault?: FrontMatterBgPageKey;
}

export interface FrontMatterSettingsFormProps {
  idPrefix: 'family' | 'book';
  sectionTestId: string;
  sectionRef?: React.RefObject<HTMLElement | null>;
  disabled: boolean;
  values: FrontMatterFormValues;
  /** 仅渲染指定装帧单页（单册上下文工作台按页拆分复用；省略则渲染全部 6 页） */
  visiblePage?: FrontMatterBgPageKey;
  /** 仅渲染本册文案与字段显隐，隐藏颜色/底图/暗纹/题签框/模板等视觉母版控件（ADR-0193） */
  contentOnly?: boolean;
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
  onUploadFile: WorkbenchAssetUploader;
  onFocusSpread: (spreadId: UnifiedPreviewSpreadId) => void;
}

/**
 * 封面扉页 6 组（封一 / 封二 / 扉页 / 牌记 / 封三 / 封四）共享表单：
 * 家族默认版式与单册谱书设置共用同一套控件、布局与交互语义。
 */
export const FrontMatterSettingsForm: React.FC<FrontMatterSettingsFormProps> = ({
  idPrefix,
  sectionTestId,
  sectionRef,
  disabled,
  values,
  visiblePage,
  contentOnly = false,
  showCopyrightQrToggle = false,
  showCopyrightBookNameInput = false,
  onChangeText,
  onFlushText,
  onChangeStyle,
  onChangeBgMode,
  onChangeBgImage,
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

  const switchIdPrefix = idPrefix === 'family' ? 'fm' : 'book-fm';

  return (
    <section
      ref={sectionRef}
      role="tabpanel"
      aria-label="封面扉页"
      data-testid={sectionTestId}
      className="space-y-4 pb-6"
    >
      {/* 分组 1：封一 */}
      {showPage('cover') && (
      <div
        className="space-y-1.5"
        onPointerDown={() => onFocusSpread('cover')}
      >
        {!visiblePage && (
          <div className="px-1 text-[12px] font-medium text-muted-foreground">
            封一
          </div>
        )}
        <div className="rounded-xl border border-border/70 bg-card divide-y divide-border/55 overflow-hidden">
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

          {!contentOnly && (
          <>
          <div className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-2">
            <span className="w-[56px] shrink-0 text-[13px] text-foreground select-none">
              颜色
            </span>
            <div
              role="radiogroup"
              aria-label="封一颜色"
              className="flex flex-1 flex-wrap items-center justify-end gap-1"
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
                    className={`shrink-0 inline-flex items-center gap-1 h-7 pl-1 pr-1.5 rounded-md border text-[12px] transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                      active
                        ? 'border-primary bg-primary/[0.08] text-primary font-medium'
                        : 'border-border/75 bg-background text-foreground hover:border-primary/40'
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
                className={`shrink-0 inline-flex items-center h-7 px-2 rounded-md border text-[12px] whitespace-nowrap transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                  coverBgCustom
                    ? 'border-primary bg-primary/[0.08] text-primary font-medium'
                    : 'border-border/75 bg-background text-foreground hover:border-primary/40'
                }`}
              >
                自定义
              </button>
            </div>
          </div>

          {coverBgCustom ? (
            <CustomBgUploadRow
              pageKey="cover"
              testId={`${switchIdPrefix}-bg-upload-cover`}
              imageUrl={values.customPageImages.cover}
              disabled={disabled}
              onUploadFile={onUploadFile}
              onImageChange={(u) => onChangeBgImage('cover', u)}
              onFocus={() => onFocusSpread('cover')}
            />
          ) : (
            <div className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-3">
              <span className="w-[76px] shrink-0 text-[13px] text-foreground select-none">
                暗纹
              </span>
              <div className="w-[120px]">
                <FormSelect
                  size="sm"
                  aria-label="暗纹"
                  disabled={disabled}
                  value={values.coverPattern}
                  onValueChange={(v) => {
                    onFocusSpread('cover');
                    onChangeStyle({ coverPattern: v as CoverPatternId });
                  }}
                  className="w-full bg-background"
                  options={COVER_PATTERN_OPTIONS.map((opt) => ({
                    value: opt.id,
                    label: opt.label,
                  }))}
                />
              </div>
            </div>
          )}

          <div className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-3">
            <span className="w-[76px] shrink-0 text-[13px] text-foreground select-none">
              题签框
            </span>
            <div
              role="radiogroup"
              aria-label="题签框"
              className="flex items-center gap-1.5"
            >
              {COVER_TITLE_SLIP_OPTIONS.map((opt) => {
                const active = values.coverTitleSlipStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    disabled={disabled}
                    data-testid={`cover-slip-${opt.id}`}
                    onClick={() => {
                      onFocusSpread('cover');
                      onChangeStyle({
                        coverTitleSlipStyle: opt.id as CoverTitleSlipStyle,
                      });
                    }}
                    className={`inline-flex items-center gap-1.5 h-7 pl-1.5 pr-2.5 rounded-md border text-[12px] transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                      active
                        ? 'border-primary bg-primary/[0.08] text-primary font-medium'
                        : 'border-border/75 bg-background text-foreground hover:border-primary/40'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="w-3 h-4 rounded-[2px] border shrink-0"
                      style={{
                        backgroundColor:
                          opt.id === 'gold' ? '#F4DA6B' : '#FDFBF7',
                        borderColor:
                          opt.id === 'gold' ? '#161412' : '#8C7B65',
                      }}
                    />
                    <span className="whitespace-nowrap">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
          </>
          )}

          {(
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
            <div
              key={item.key}
              className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-3"
            >
              <label
                htmlFor={`${switchIdPrefix}-${item.key}`}
                className="text-[13px] text-foreground cursor-pointer select-none"
              >
                {item.label}
              </label>
              <Switch
                id={`${switchIdPrefix}-${item.key}`}
                disabled={disabled}
                checked={item.checked}
                onCheckedChange={(checked) => {
                  onFocusSpread('cover');
                  onChangeStyle({ [item.key]: checked });
                }}
              />
            </div>
          ))}
        </div>
      </div>
      )}

      {/* 分组 2：封二 */}
      {showPage('cover_inside') && (
      <div
        className="space-y-1.5"
        onPointerDown={() => onFocusSpread('cover_inside_title')}
      >
        {!visiblePage && (
          <div className="px-1 text-[12px] font-medium text-muted-foreground">
            封二
          </div>
        )}
        <div className="rounded-xl border border-border/70 bg-card divide-y divide-border/55 overflow-hidden">
          <div className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-3">
            <span className="w-[76px] shrink-0 text-[13px] text-foreground select-none">
              背景
            </span>
            <div
              role="radiogroup"
              aria-label="封二背景"
              className="flex items-center gap-1.5"
            >
              {(
                [
                  { id: 'default', label: '白色' },
                  { id: 'custom', label: '自定义' },
                ] as const
              ).map((opt) => {
                const active =
                  (coverInsideBgCustom ? 'custom' : 'default') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    disabled={disabled}
                    data-testid={`${switchIdPrefix}-bg-cover_inside-${opt.id}`}
                    onClick={() => {
                      onFocusSpread('cover_inside_title');
                      onChangeBgMode('cover_inside', opt.id);
                    }}
                    className={`inline-flex items-center h-7 px-2.5 rounded-md border text-[12px] whitespace-nowrap transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                      active
                        ? 'border-primary bg-primary/[0.08] text-primary font-medium'
                        : 'border-border/75 bg-background text-foreground hover:border-primary/40'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
          {coverInsideBgCustom && (
            <CustomBgUploadRow
              pageKey="cover_inside"
              testId={`${switchIdPrefix}-bg-upload-cover_inside`}
              imageUrl={values.customPageImages.cover_inside}
              disabled={disabled}
              onUploadFile={onUploadFile}
              onImageChange={(u) => onChangeBgImage('cover_inside', u)}
              onFocus={() => onFocusSpread('cover_inside_title')}
            />
          )}
        </div>
      </div>
      )}

      {/* 分组 3：扉页 */}
      {showPage('title_page') && (
      <div
        className="space-y-1.5"
        onPointerDown={() => onFocusSpread('cover_inside_title')}
      >
        {!visiblePage && (
          <div className="px-1 text-[12px] font-medium text-muted-foreground">
            扉页
          </div>
        )}
        <div className="rounded-xl border border-border/70 bg-card divide-y divide-border/55 overflow-hidden">
          {!contentOnly && (
          <>
          <div className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-2">
            <span className="w-[62px] shrink-0 text-[13px] text-foreground select-none">
              扉页内容
            </span>
            <div
              role="radiogroup"
              aria-label="扉页内容"
              className="flex flex-1 flex-wrap items-center justify-end gap-1 min-w-0"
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
                    className={`inline-flex items-center justify-center gap-1 h-7 px-2 rounded-md border text-[12px] whitespace-nowrap transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                      active
                        ? 'border-primary bg-primary/[0.08] text-primary font-medium'
                        : 'border-border/75 bg-background text-foreground hover:border-primary/40'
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
                className={`inline-flex items-center h-7 px-2 rounded-md border text-[12px] whitespace-nowrap transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                  titleBgCustom
                    ? 'border-primary bg-primary/[0.08] text-primary font-medium'
                    : 'border-border/75 bg-background text-foreground hover:border-primary/40'
                }`}
              >
                自定义
              </button>
            </div>
          </div>
          {titleBgCustom && (
            <CustomBgUploadRow
              pageKey="title_page"
              testId={`${switchIdPrefix}-bg-upload-title_page`}
              imageUrl={values.customPageImages.title_page}
              disabled={disabled}
              onUploadFile={onUploadFile}
              onImageChange={(u) => onChangeBgImage('title_page', u)}
              onFocus={() => onFocusSpread('cover_inside_title')}
            />
          )}
          </>
          )}
          {TITLE_PAGE_VISIBILITY_OPTIONS.map((item) => (
            <div
              key={item.key}
              className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-3"
            >
              <label
                htmlFor={`${idPrefix}-fm-${item.key}`}
                className="text-[13px] text-foreground cursor-pointer select-none"
              >
                {item.label}
              </label>
              <Switch
                id={`${idPrefix}-fm-${item.key}`}
                disabled={disabled}
                checked={values[item.key]}
                onCheckedChange={(checked) => {
                  onFocusSpread('cover_inside_title');
                  onChangeStyle({ [item.key]: checked }, true);
                }}
              />
            </div>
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
        </div>
      </div>
      )}

      {/* 分组 4：牌记 */}
      {showPage('copyright') && (
      <div
        className="space-y-1.5"
        onPointerDown={() => onFocusSpread('copyright_toc')}
      >
        {!visiblePage && (
          <div className="px-1 text-[12px] font-medium text-muted-foreground">
            牌记
          </div>
        )}
        <div className="rounded-xl border border-border/70 bg-card divide-y divide-border/55 overflow-hidden">
          {!contentOnly && (
          <>
          <div className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-3">
            <span className="w-[76px] shrink-0 text-[13px] text-foreground select-none">
              背景
            </span>
            <div
              role="radiogroup"
              aria-label="牌记背景"
              className="flex items-center gap-1.5"
            >
              {(
                [
                  { id: 'default', label: '白色' },
                  { id: 'custom', label: '自定义' },
                ] as const
              ).map((opt) => {
                const active =
                  (copyrightBgCustom ? 'custom' : 'default') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    disabled={disabled}
                    data-testid={`${switchIdPrefix}-bg-copyright-${opt.id}`}
                    onClick={() => {
                      onFocusSpread('copyright_toc');
                      onChangeBgMode('copyright', opt.id);
                    }}
                    className={`inline-flex items-center h-7 px-2.5 rounded-md border text-[12px] whitespace-nowrap transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                      active
                        ? 'border-primary bg-primary/[0.08] text-primary font-medium'
                        : 'border-border/75 bg-background text-foreground hover:border-primary/40'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
          {copyrightBgCustom && (
            <CustomBgUploadRow
              pageKey="copyright"
              testId={`${switchIdPrefix}-bg-upload-copyright`}
              imageUrl={values.customPageImages.copyright}
              disabled={disabled}
              onUploadFile={onUploadFile}
              onImageChange={(u) => onChangeBgImage('copyright', u)}
              onFocus={() => onFocusSpread('copyright_toc')}
            />
          )}
          </>
          )}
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
          {showCopyrightQrToggle && (
            <div className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-3">
              <label
                htmlFor={`${switchIdPrefix}-showCopyrightQr`}
                className="text-[13px] text-foreground cursor-pointer select-none"
              >
                显示小程序码
              </label>
              <Switch
                id={`${switchIdPrefix}-showCopyrightQr`}
                disabled={disabled}
                checked={values.showCopyrightQr}
                onCheckedChange={(checked) => {
                  onFocusSpread('copyright_toc');
                  onChangeStyle({ showCopyrightQr: checked }, true);
                }}
              />
            </div>
          )}
          {(!showCopyrightQrToggle || values.showCopyrightQr) && (
            <AssetImageUploadRow
              assetTitle="front-matter-copyright-qr"
              label="小程序码"
              uploadedText="已上传小程序码"
              removeAriaLabel="移除小程序码"
              thumbnailClassName="h-9 w-9 rounded-[4px] border border-border object-contain bg-white p-0.5 shrink-0"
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
        </div>
      </div>
      )}

      {/* 分组 5：封三 */}
      {showPage('back_cover_inside') && (
      <div
        className="space-y-1.5"
        onPointerDown={() => onFocusSpread('back_cover_inside')}
      >
        {!visiblePage && (
          <div className="px-1 text-[12px] font-medium text-muted-foreground">
            封三
          </div>
        )}
        <div className="rounded-xl border border-border/70 bg-card divide-y divide-border/55 overflow-hidden">
          <div className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-3">
            <span className="w-[76px] shrink-0 text-[13px] text-foreground select-none">
              背景
            </span>
            <div
              role="radiogroup"
              aria-label="封三背景"
              className="flex items-center gap-1.5"
            >
              {(
                [
                  { id: 'default', label: '白色' },
                  { id: 'custom', label: '自定义' },
                ] as const
              ).map((opt) => {
                const active =
                  (backCoverInsideBgCustom ? 'custom' : 'default') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    disabled={disabled}
                    data-testid={`${switchIdPrefix}-bg-back_cover_inside-${opt.id}`}
                    onClick={() => {
                      onFocusSpread('back_cover_inside');
                      onChangeBgMode('back_cover_inside', opt.id);
                    }}
                    className={`inline-flex items-center h-7 px-2.5 rounded-md border text-[12px] whitespace-nowrap transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                      active
                        ? 'border-primary bg-primary/[0.08] text-primary font-medium'
                        : 'border-border/75 bg-background text-foreground hover:border-primary/40'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
          {backCoverInsideBgCustom && (
            <CustomBgUploadRow
              pageKey="back_cover_inside"
              testId={`${switchIdPrefix}-bg-upload-back_cover_inside`}
              imageUrl={values.customPageImages.back_cover_inside}
              disabled={disabled}
              onUploadFile={onUploadFile}
              onImageChange={(u) => onChangeBgImage('back_cover_inside', u)}
              onFocus={() => onFocusSpread('back_cover_inside')}
            />
          )}
        </div>
      </div>
      )}

      {/* 分组 6：封四 */}
      {showPage('back_cover') && (
      <div
        className="space-y-1.5"
        onPointerDown={() => onFocusSpread('back_cover')}
      >
        {!visiblePage && (
          <div className="px-1 text-[12px] font-medium text-muted-foreground">
            封四
          </div>
        )}
        <div className="rounded-xl border border-border/70 bg-card divide-y divide-border/55 overflow-hidden">
          {!contentOnly && (
          <>
          <div className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-2">
            <span className="w-[56px] shrink-0 text-[13px] text-foreground select-none">
              颜色
            </span>
            <div
              role="radiogroup"
              aria-label="封四颜色"
              className="flex flex-1 flex-wrap items-center justify-end gap-1"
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
                    className={`shrink-0 inline-flex items-center gap-1 h-7 pl-1 pr-1.5 rounded-md border text-[12px] transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                      active
                        ? 'border-primary bg-primary/[0.08] text-primary font-medium'
                        : 'border-border/75 bg-background text-foreground hover:border-primary/40'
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
                className={`shrink-0 inline-flex items-center h-7 px-2 rounded-md border text-[12px] whitespace-nowrap transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                  backCoverBgCustom
                    ? 'border-primary bg-primary/[0.08] text-primary font-medium'
                    : 'border-border/75 bg-background text-foreground hover:border-primary/40'
                }`}
              >
                自定义
              </button>
            </div>
          </div>
          {backCoverBgCustom && (
            <CustomBgUploadRow
              pageKey="back_cover"
              testId={`${switchIdPrefix}-bg-upload-back_cover`}
              imageUrl={values.customPageImages.back_cover}
              disabled={disabled}
              onUploadFile={onUploadFile}
              onImageChange={(u) => onChangeBgImage('back_cover', u)}
              onFocus={() => onFocusSpread('back_cover')}
            />
          )}
          </>
          )}
          <div className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-3">
            <label
              htmlFor={`${switchIdPrefix}-showBackCoverJunwang`}
              className="text-[13px] text-foreground cursor-pointer select-none"
            >
              郡望
            </label>
            <Switch
              id={`${switchIdPrefix}-showBackCoverJunwang`}
              disabled={disabled}
              checked={values.showBackCoverJunwang}
              onCheckedChange={(checked) => {
                onFocusSpread('back_cover');
                onChangeStyle({ showBackCoverJunwang: checked });
              }}
            />
          </div>
          <div className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-3">
            <label
              htmlFor={`${switchIdPrefix}-showBackCoverHallName`}
              className="text-[13px] text-foreground cursor-pointer select-none"
            >
              堂号
            </label>
            <Switch
              id={`${switchIdPrefix}-showBackCoverHallName`}
              disabled={disabled}
              checked={values.showBackCoverHallName}
              onCheckedChange={(checked) => {
                onFocusSpread('back_cover');
                onChangeStyle({ showBackCoverHallName: checked });
              }}
            />
          </div>
          <div className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-3">
            <label
              htmlFor={`${switchIdPrefix}-showBackCoverSeal`}
              className="text-[13px] text-foreground cursor-pointer select-none"
            >
              堂号印章
            </label>
            <Switch
              id={`${switchIdPrefix}-showBackCoverSeal`}
              disabled={disabled}
              checked={values.showBackCoverSeal}
              onCheckedChange={(checked) => {
                onFocusSpread('back_cover');
                onChangeStyle({ showBackCoverSeal: checked });
              }}
            />
          </div>
          <div className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-3">
            <label
              htmlFor={`${switchIdPrefix}-showBackCoverCustodyNote`}
              className="text-[13px] text-foreground cursor-pointer select-none"
            >
              保管语
            </label>
            <Switch
              id={`${switchIdPrefix}-showBackCoverCustodyNote`}
              disabled={disabled}
              checked={values.showBackCoverCustodyNote}
              onCheckedChange={(checked) => {
                onFocusSpread('back_cover');
                onChangeStyle({ showBackCoverCustodyNote: checked });
              }}
            />
          </div>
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
        </div>
      </div>
      )}
    </section>
  );
};
