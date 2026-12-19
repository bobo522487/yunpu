import React from 'react';
import { Input } from '@/components/ui/input';
import { sanitizeVolumeNo } from '../bookFormat';
import type { FrontMatterDraftState } from '../domain/frontMatterDraft';
import type {
  BookFrontMatterStyle,
  BookPublishingMeta,
  FrontMatterFieldTypography,
} from '../types';
import type { FrontMatterTabId } from './frontMatterFields';
import { TypographyFieldRow } from './FrontMatterTemplateSelectors';

export interface BookMetaFieldsSectionProps {
  mode: 'create' | 'edit';
  activeTab: FrontMatterTabId;
  activeStyle: BookFrontMatterStyle;
  draft: FrontMatterDraftState;
  subtitleValue: string;
  titleError?: string;
  titleInputRef: React.RefObject<HTMLInputElement | null>;
  expandedTypographyField: string | null;
  onToggleExpand: (fieldKey: string) => void;
  onUpdateTypography: (
    fieldKey: string,
    patch: Partial<FrontMatterFieldTypography>,
  ) => void;
  onFocusField: (fieldKey: string | null) => void;
  onPatchDraft: (patch: Partial<FrontMatterDraftState>) => void;
  onNormalizeStartPageNo: () => void;
  onPatchPublishingMeta: (patch: Partial<BookPublishingMeta>) => void;
  onClearTitleError: () => void;
}

export const BookMetaFieldsSection: React.FC<BookMetaFieldsSectionProps> = ({
  mode,
  activeTab,
  activeStyle,
  draft,
  subtitleValue,
  titleError,
  titleInputRef,
  expandedTypographyField,
  onToggleExpand,
  onUpdateTypography,
  onFocusField,
  onPatchDraft,
  onNormalizeStartPageNo,
  onPatchPublishingMeta,
  onClearTitleError,
}) => {
  const pub = draft.publishingMeta;
  const fieldPrefix = activeTab === 'cover' ? 'cover' : 'title';

  return (
    <div className="space-y-3">
      <TypographyFieldRow
        label="标题"
        required
        htmlFor={`fm-${fieldPrefix}-title`}
        fieldKey={`${fieldPrefix}.title`}
        style={activeStyle}
        fieldStyles={pub.fieldStyles}
        expanded={expandedTypographyField === `${fieldPrefix}.title`}
        onToggleExpand={() => onToggleExpand(`${fieldPrefix}.title`)}
        onUpdateTypography={(patch) =>
          onUpdateTypography(`${fieldPrefix}.title`, patch)
        }
        error={titleError}
      >
        <Input
          ref={titleInputRef}
          id={`fm-${fieldPrefix}-title`}
          data-modal-autofocus={mode === 'create' ? 'true' : undefined}
          value={draft.bookName}
          maxLength={40}
          onFocus={() => onFocusField(`${fieldPrefix}.title`)}
          onBlur={() => onFocusField(null)}
          onChange={(e) => {
            onPatchDraft({ bookName: e.target.value });
            if (titleError) onClearTitleError();
          }}
          className={`h-8 text-[13px] ${
            titleError
              ? 'border-destructive focus-visible:border-destructive'
              : ''
          }`}
        />
      </TypographyFieldRow>

      <TypographyFieldRow
        label="副标题"
        htmlFor={`fm-${fieldPrefix}-subtitle`}
        fieldKey={`${fieldPrefix}.subtitle`}
        style={activeStyle}
        fieldStyles={pub.fieldStyles}
        expanded={expandedTypographyField === `${fieldPrefix}.subtitle`}
        onToggleExpand={() => onToggleExpand(`${fieldPrefix}.subtitle`)}
        onUpdateTypography={(patch) =>
          onUpdateTypography(`${fieldPrefix}.subtitle`, patch)
        }
      >
        <Input
          id={`fm-${fieldPrefix}-subtitle`}
          value={subtitleValue}
          maxLength={80}
          onFocus={() => onFocusField(`${fieldPrefix}.subtitle`)}
          onBlur={() => onFocusField(null)}
          onChange={(e) =>
            onPatchPublishingMeta({ coverSubtitle: e.target.value })
          }
          className="h-8 text-[13px]"
        />
      </TypographyFieldRow>

      <TypographyFieldRow
        label="郡望"
        htmlFor={`fm-${fieldPrefix}-junwang`}
        fieldKey={`${fieldPrefix}.junwang`}
        style={activeStyle}
        fieldStyles={pub.fieldStyles}
        expanded={expandedTypographyField === `${fieldPrefix}.junwang`}
        onToggleExpand={() => onToggleExpand(`${fieldPrefix}.junwang`)}
        onUpdateTypography={(patch) =>
          onUpdateTypography(`${fieldPrefix}.junwang`, patch)
        }
      >
        <Input
          id={`fm-${fieldPrefix}-junwang`}
          value={pub.junwang ?? ''}
          maxLength={60}
          onFocus={() => onFocusField(`${fieldPrefix}.junwang`)}
          onBlur={() => onFocusField(null)}
          onChange={(e) => onPatchPublishingMeta({ junwang: e.target.value })}
          className="h-8 text-[13px]"
        />
      </TypographyFieldRow>

      <TypographyFieldRow
        label="堂号"
        htmlFor={`fm-${fieldPrefix}-hall`}
        fieldKey={`${fieldPrefix}.hall`}
        style={activeStyle}
        fieldStyles={pub.fieldStyles}
        expanded={expandedTypographyField === `${fieldPrefix}.hall`}
        onToggleExpand={() => onToggleExpand(`${fieldPrefix}.hall`)}
        onUpdateTypography={(patch) =>
          onUpdateTypography(`${fieldPrefix}.hall`, patch)
        }
      >
        <Input
          id={`fm-${fieldPrefix}-hall`}
          value={draft.hallName}
          maxLength={40}
          onFocus={() => onFocusField(`${fieldPrefix}.hall`)}
          onBlur={() => onFocusField(null)}
          onChange={(e) => onPatchDraft({ hallName: e.target.value })}
          className="h-8 text-[13px]"
        />
      </TypographyFieldRow>

      <TypographyFieldRow
        label="卷号"
        htmlFor={`fm-${fieldPrefix}-volume`}
        fieldKey={`${fieldPrefix}.volume`}
        style={activeStyle}
        fieldStyles={pub.fieldStyles}
        expanded={expandedTypographyField === `${fieldPrefix}.volume`}
        onToggleExpand={() => onToggleExpand(`${fieldPrefix}.volume`)}
        onUpdateTypography={(patch) =>
          onUpdateTypography(`${fieldPrefix}.volume`, patch)
        }
      >
        <Input
          id={`fm-${fieldPrefix}-volume`}
          value={draft.volumeNo}
          maxLength={20}
          onFocus={() => onFocusField(`${fieldPrefix}.volume`)}
          onBlur={() => onFocusField(null)}
          onChange={(e) =>
            onPatchDraft({ volumeNo: sanitizeVolumeNo(e.target.value) })
          }
          className="h-8 text-[13px]"
        />
      </TypographyFieldRow>

      <div className="space-y-1">
        <label
          htmlFor={`fm-${fieldPrefix}-start-page`}
          className="block text-[12px] font-medium text-muted-foreground"
        >
          起始页
        </label>
        <Input
          id={`fm-${fieldPrefix}-start-page`}
          type="number"
          inputMode="numeric"
          min={1}
          max={99999}
          step={1}
          value={draft.startPageNo}
          onChange={(e) => {
            const raw = e.target.value;
            if (raw === '') {
              onPatchDraft({ startPageNo: 1 });
              return;
            }
            const parsed = Number(raw);
            if (Number.isFinite(parsed) && parsed >= 1) {
              onPatchDraft({
                startPageNo: Math.min(99999, Math.floor(parsed)),
              });
            }
          }}
          onBlur={onNormalizeStartPageNo}
          className="h-8 text-[13px]"
        />
      </div>

      {activeTab === 'title' && (
        <div className="pt-3 border-t border-border/70 space-y-3">
          <TypographyFieldRow
            label="主编"
            htmlFor="fm-title-editor"
            fieldKey="title.editor"
            style={activeStyle}
            fieldStyles={pub.fieldStyles}
            expanded={expandedTypographyField === 'title.editor'}
            onToggleExpand={() => onToggleExpand('title.editor')}
            onUpdateTypography={(patch) =>
              onUpdateTypography('title.editor', patch)
            }
          >
            <Input
              id="fm-title-editor"
              value={draft.editor}
              maxLength={60}
              onFocus={() => onFocusField('title.editor')}
              onBlur={() => onFocusField(null)}
              onChange={(e) => onPatchDraft({ editor: e.target.value })}
              className="h-8 text-[13px]"
            />
          </TypographyFieldRow>

          <TypographyFieldRow
            label="责任编辑"
            htmlFor="fm-title-responsible-editor"
            fieldKey="title.responsibleEditor"
            style={activeStyle}
            fieldStyles={pub.fieldStyles}
            expanded={expandedTypographyField === 'title.responsibleEditor'}
            onToggleExpand={() => onToggleExpand('title.responsibleEditor')}
            onUpdateTypography={(patch) =>
              onUpdateTypography('title.responsibleEditor', patch)
            }
          >
            <Input
              id="fm-title-responsible-editor"
              value={pub.responsibleEditor ?? ''}
              maxLength={60}
              onFocus={() => onFocusField('title.responsibleEditor')}
              onBlur={() => onFocusField(null)}
              onChange={(e) =>
                onPatchPublishingMeta({ responsibleEditor: e.target.value })
              }
              className="h-8 text-[13px]"
            />
          </TypographyFieldRow>

          <TypographyFieldRow
            label="编修日期"
            htmlFor="fm-title-date"
            fieldKey="title.compilationDate"
            style={activeStyle}
            fieldStyles={pub.fieldStyles}
            expanded={expandedTypographyField === 'title.compilationDate'}
            onToggleExpand={() => onToggleExpand('title.compilationDate')}
            onUpdateTypography={(patch) =>
              onUpdateTypography('title.compilationDate', patch)
            }
          >
            <Input
              id="fm-title-date"
              value={draft.compilationDate}
              maxLength={40}
              onFocus={() => onFocusField('title.compilationDate')}
              onBlur={() => onFocusField(null)}
              onChange={(e) =>
                onPatchDraft({ compilationDate: e.target.value })
              }
              className="h-8 text-[13px]"
            />
          </TypographyFieldRow>
        </div>
      )}
    </div>
  );
};
