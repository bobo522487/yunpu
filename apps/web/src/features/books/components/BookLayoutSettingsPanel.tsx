import React, { useState } from 'react';
import type {
  BookBiographyField,
  BookBirthDateFormat,
  BookDeathDateFormat,
  BookEmptyBioPolicy,
  BookIndexColumnCount,
  BookPhotoDisplayMode,
  BookPunctuationStyle,
} from '@yunpu/shared';
import { FormSelect } from '@/components/ui/form-select';
import { isImeComposingEvent } from '@/lib/ime';
import {
  BIOGRAPHY_FIELD_OPTIONS,
  DENSITY_OPTIONS,
  FONT_OPTIONS,
  PAGE_NUMBER_OPTIONS,
  BIRTH_DATE_FORMAT_OPTIONS,
  DEATH_DATE_FORMAT_OPTIONS,
  EMPTY_BIO_POLICY_OPTIONS,
  HEADER_STYLE_OPTIONS,
  PHOTO_DISPLAY_OPTIONS,
  PUNCTUATION_OPTIONS,
  resolveBookLayoutOptions,
} from '../domain/bookLayoutPresets';
import type { BookLayoutConfig, BookRecord } from '../types';

export type LayoutSettingsSectionId =
  | 'general'
  | 'toc'
  | 'header'
  | 'index'
  | 'tree'
  | 'table';

export const LAYOUT_SETTINGS_SECTIONS: ReadonlyArray<{
  id: LayoutSettingsSectionId;
  label: string;
}> = [
  { id: 'general', label: '通用' },
  { id: 'toc', label: '目录' },
  { id: 'header', label: '页眉' },
  { id: 'index', label: '检索表' },
  { id: 'tree', label: '谱系图' },
  { id: 'table', label: '谱系表' },
];

export interface BookLayoutSettingsPanelProps {
  book: BookRecord;
  activeSection: LayoutSettingsSectionId;
  onSelectSection: (section: LayoutSettingsSectionId) => void;
  onLayoutPatch: (patch: Partial<BookLayoutConfig>) => void;
  onUpdateHeaderName?: (headerName: string) => void;
}

const SegmentedChoice: React.FC<{
  value: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  onChange: (next: string) => void;
  ariaLabel: string;
}> = ({ value, options, onChange, ariaLabel }) => (
  <div
    role="radiogroup"
    aria-label={ariaLabel}
    className="inline-flex flex-wrap items-center gap-1 p-0.5 rounded-lg border border-border bg-[var(--surface-subtle)]"
  >
    {options.map((opt) => {
      const active = opt.value === value;
      return (
        <button
          key={opt.value}
          type="button"
          role="radio"
          aria-checked={active}
          onClick={() => onChange(opt.value)}
          className={`yp-touch-target h-7 px-3 rounded-md text-[12px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            active
              ? 'bg-card text-primary shadow-2xs border border-primary/30'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          {opt.label}
        </button>
      );
    })}
  </div>
);

const SettingRow: React.FC<{
  label: string;
  hint?: string;
  children: React.ReactNode;
}> = ({ label, hint, children }) => (
  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-2.5 border-b border-border/50 last:border-b-0">
    <div className="min-w-0">
      <div className="text-[13px] font-medium text-foreground">{label}</div>
      {hint && (
        <div className="text-[12px] text-muted-foreground mt-0.5">{hint}</div>
      )}
    </div>
    <div className="shrink-0">{children}</div>
  </div>
);

const GENERATION_OPTIONS = [5, 6, 7, 8, 9, 10].map((n) => ({
  value: String(n),
  label: `${['五', '六', '七', '八', '九', '十'][n - 5]}世`,
}));

export const BookLayoutSettingsPanel: React.FC<
  BookLayoutSettingsPanelProps
> = ({
  book,
  activeSection,
  onSelectSection,
  onLayoutPatch,
  onUpdateHeaderName,
}) => {
  const layout = book.layoutConfig;
  const resolved = resolveBookLayoutOptions(layout);
  const [headerNameDraft, setHeaderNameDraft] = useState<string | null>(null);

  const normalizedPaperSize =
    layout.paperSize === 'a4_210x297' ? 'a4_210x297' : 'k16_185x260';

  const toggleBioField = (field: BookBiographyField) => {
    const current = new Set(resolved.biographyFields);
    if (current.has(field)) current.delete(field);
    else current.add(field);
    onLayoutPatch({ biographyFields: Array.from(current) });
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <div className="px-4 py-2 border-b border-border bg-card flex items-center gap-1 overflow-x-auto shrink-0">
        {LAYOUT_SETTINGS_SECTIONS.map((sec) => {
          const active = sec.id === activeSection;
          return (
            <button
              key={sec.id}
              type="button"
              onClick={() => onSelectSection(sec.id)}
              className={`yp-touch-target h-8 px-3 rounded-md text-[12px] font-medium transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                active
                  ? 'bg-primary/10 text-primary'
                  : 'text-muted-foreground hover:text-foreground hover:bg-[var(--surface-hover)]'
              }`}
            >
              {sec.label}
            </button>
          );
        })}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-5">
        {activeSection === 'general' && (
          <section className="rounded-xl border border-border/80 bg-card px-4 py-2">
            <SettingRow label="装订方式">
              <SegmentedChoice
                ariaLabel="装订方式"
                value={layout.bindingStyle}
                options={[
                  { value: 'thread', label: '仿古线装' },
                  { value: 'hardcover', label: '硬壳精装' },
                ]}
                onChange={(v) =>
                  onLayoutPatch({
                    bindingStyle: v as BookLayoutConfig['bindingStyle'],
                    openDirection: v === 'thread' ? 'right' : 'left',
                  })
                }
              />
            </SettingRow>
            <SettingRow label="开本方向">
              <SegmentedChoice
                ariaLabel="开本方向"
                value={resolved.openDirection}
                options={[
                  { value: 'right', label: '右开' },
                  { value: 'left', label: '左开' },
                ]}
                onChange={(v) =>
                  onLayoutPatch({
                    openDirection: v as 'right' | 'left',
                  })
                }
              />
            </SettingRow>
            <SettingRow label="装订尺寸">
              <SegmentedChoice
                ariaLabel="装订尺寸"
                value={normalizedPaperSize}
                options={[
                  { value: 'k16_185x260', label: '正度16开 (185×260mm)' },
                  { value: 'a4_210x297', label: '大度16开 (210×285mm)' },
                ]}
                onChange={(v) =>
                  onLayoutPatch({
                    paperSize: v as BookLayoutConfig['paperSize'],
                  })
                }
              />
            </SettingRow>
            <SettingRow label="正文字体">
              <FormSelect
                size="sm"
                value={layout.fontFamily}
                onValueChange={(v) =>
                  onLayoutPatch({
                    fontFamily: v as BookLayoutConfig['fontFamily'],
                  })
                }
                className="w-[180px] bg-background"
                options={[...FONT_OPTIONS]}
              />
            </SettingRow>
            <SettingRow label="排版密度">
              <SegmentedChoice
                ariaLabel="排版密度"
                value={layout.density}
                options={DENSITY_OPTIONS.map((d) => ({
                  value: d.value,
                  label: d.label,
                }))}
                onChange={(v) =>
                  onLayoutPatch({ density: v as BookLayoutConfig['density'] })
                }
              />
            </SettingRow>
          </section>
        )}

        {activeSection === 'toc' && (
          <section className="rounded-xl border border-border/80 bg-card px-4 py-2">
            <SettingRow label="目录样式">
              <SegmentedChoice
                ariaLabel="目录样式"
                value={resolved.tocStyle}
                options={[
                  { value: 'vertical', label: '竖排' },
                  { value: 'horizontal', label: '横排' },
                ]}
                onChange={(v) =>
                  onLayoutPatch({ tocStyle: v as 'vertical' | 'horizontal' })
                }
              />
            </SettingRow>
            <SettingRow label="页码样式">
              <SegmentedChoice
                ariaLabel="页码样式"
                value={layout.pageNumberStyle}
                options={PAGE_NUMBER_OPTIONS.map((o) => ({
                  value: o.value,
                  label: o.label,
                }))}
                onChange={(v) =>
                  onLayoutPatch({
                    pageNumberStyle: v as BookLayoutConfig['pageNumberStyle'],
                  })
                }
              />
            </SettingRow>
          </section>
        )}

        {activeSection === 'header' && (
          <section className="rounded-xl border border-border/80 bg-card px-4 py-3 space-y-3">
            <div>
              <div className="text-[13px] font-medium text-foreground mb-2">
                页眉样式
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {HEADER_STYLE_OPTIONS.map((opt) => {
                  const active = resolved.headerStyle === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() =>
                        onLayoutPatch({
                          headerStyle: opt.value,
                          fishtailStyle: opt.fishtailStyle,
                          borderStyle: opt.borderStyle,
                        })
                      }
                      className={`yp-touch-target text-left p-3 rounded-lg border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        active
                          ? 'border-primary bg-primary/[0.06]'
                          : 'border-border bg-background hover:border-primary/40'
                      }`}
                    >
                      <div className="text-[12px] font-semibold text-foreground">
                        {opt.label}
                      </div>
                      <div className="text-[12px] text-muted-foreground mt-1">
                        {opt.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <SettingRow label="显示谱眉名称">
              <SegmentedChoice
                ariaLabel="显示谱眉名称"
                value={layout.showHeaderName ? 'show' : 'hide'}
                options={[
                  { value: 'show', label: '显示' },
                  { value: 'hide', label: '不显示' },
                ]}
                onChange={(v) =>
                  onLayoutPatch({ showHeaderName: v === 'show' })
                }
              />
            </SettingRow>

            {layout.showHeaderName && onUpdateHeaderName && (
              <SettingRow label="谱眉简称" hint="留空则使用谱书名称">
                <input
                  type="text"
                  maxLength={24}
                  value={headerNameDraft ?? book.headerName}
                  onFocus={() => setHeaderNameDraft(book.headerName)}
                  onChange={(e) => setHeaderNameDraft(e.target.value)}
                  onBlur={() => {
                    if (headerNameDraft !== null) {
                      onUpdateHeaderName(headerNameDraft.trim());
                      setHeaderNameDraft(null);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (isImeComposingEvent(e)) return;
                    if (e.key === 'Enter') e.currentTarget.blur();
                  }}
                  placeholder={book.bookName}
                  className="yp-touch-target w-[220px] h-8 px-2.5 rounded-md border border-border bg-background text-[12px] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </SettingRow>
            )}

            <SettingRow label="显示堂号">
              <SegmentedChoice
                ariaLabel="显示堂号"
                value={layout.showHallName ? 'show' : 'hide'}
                options={[
                  { value: 'show', label: '显示' },
                  { value: 'hide', label: '不显示' },
                ]}
                onChange={(v) => onLayoutPatch({ showHallName: v === 'show' })}
              />
            </SettingRow>
          </section>
        )}

        {activeSection === 'index' && (
          <section className="rounded-xl border border-border/80 bg-card px-4 py-2">
            <SettingRow
              label="显示检索表"
              hint="关闭后全书所有谱系均不输出族丁检索表"
            >
              <SegmentedChoice
                ariaLabel="显示检索表"
                value={resolved.showIndexTable ? 'show' : 'hide'}
                options={[
                  { value: 'show', label: '显示' },
                  { value: 'hide', label: '不显示' },
                ]}
                onChange={(v) =>
                  onLayoutPatch({ showIndexTable: v === 'show' })
                }
              />
            </SettingRow>
            {resolved.showIndexTable && (
              <>
                <SettingRow label="检索表样式">
                  <SegmentedChoice
                    ariaLabel="检索表样式"
                    value={resolved.indexTableStyle}
                    options={[
                      { value: 'vertical', label: '竖排' },
                      { value: 'horizontal', label: '横排' },
                    ]}
                    onChange={(v) =>
                      onLayoutPatch({
                        indexTableStyle: v as 'vertical' | 'horizontal',
                      })
                    }
                  />
                </SettingRow>
                <SettingRow label="显示列数">
                  <SegmentedChoice
                    ariaLabel="显示列数"
                    value={String(resolved.indexTableColumns)}
                    options={[
                      { value: '3', label: '三列' },
                      { value: '4', label: '四列' },
                      { value: '6', label: '六列' },
                    ]}
                    onChange={(v) =>
                      onLayoutPatch({
                        indexTableColumns: Number(v) as BookIndexColumnCount,
                      })
                    }
                  />
                </SettingRow>
              </>
            )}
          </section>
        )}

        {activeSection === 'tree' && (
          <section className="rounded-xl border border-border/80 bg-card px-4 py-2">
            <SettingRow label="谱系图样式">
              <SegmentedChoice
                ariaLabel="谱系图样式"
                value={resolved.lineageTreeStyle}
                options={[
                  { value: 'vertical', label: '竖排' },
                  { value: 'horizontal', label: '横排' },
                ]}
                onChange={(v) =>
                  onLayoutPatch({
                    lineageTreeStyle: v as 'vertical' | 'horizontal',
                  })
                }
              />
            </SettingRow>
            <SettingRow label="谱系图世数" hint="每页吊线图最多展示的连续世数">
              <FormSelect
                size="sm"
                value={String(resolved.lineageTreeGenerations)}
                onValueChange={(v) =>
                  onLayoutPatch({ lineageTreeGenerations: Number(v) })
                }
                className="w-[140px] bg-background"
                options={GENERATION_OPTIONS}
              />
            </SettingRow>
          </section>
        )}

        {activeSection === 'table' && (
          <section className="rounded-xl border border-border/80 bg-card px-4 py-2">
            <SettingRow label="显示传记">
              <SegmentedChoice
                ariaLabel="显示传记"
                value={resolved.showBiography ? 'show' : 'hide'}
                options={[
                  { value: 'show', label: '显示' },
                  { value: 'hide', label: '不显示' },
                ]}
                onChange={(v) => onLayoutPatch({ showBiography: v === 'show' })}
              />
            </SettingRow>

            {resolved.showBiography && (
              <>
                <div className="py-3 border-b border-border/50 space-y-2">
                  <div className="text-[13px] font-medium text-foreground">
                    族人行传输出内容
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                    {BIOGRAPHY_FIELD_OPTIONS.map((f) => {
                      const checked = resolved.biographyFields.includes(
                        f.value,
                      );
                      return (
                        <label
                          key={f.value}
                          className="yp-touch-target inline-flex items-center gap-1.5 text-[12px] text-foreground cursor-pointer select-none"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleBioField(f.value)}
                            className="h-3.5 w-3.5 accent-primary cursor-pointer"
                          />
                          <span>{f.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <SettingRow label="传记断句符号">
                  <FormSelect
                    size="sm"
                    value={resolved.biographyPunctuation}
                    onValueChange={(v) =>
                      onLayoutPatch({
                        biographyPunctuation: v as BookPunctuationStyle,
                      })
                    }
                    className="w-[180px] bg-background"
                    options={[...PUNCTUATION_OPTIONS]}
                  />
                </SettingRow>

                <SettingRow label="生子断句符号">
                  <FormSelect
                    size="sm"
                    value={resolved.childrenPunctuation}
                    onValueChange={(v) =>
                      onLayoutPatch({
                        childrenPunctuation: v as BookPunctuationStyle,
                      })
                    }
                    className="w-[180px] bg-background"
                    options={[...PUNCTUATION_OPTIONS]}
                  />
                </SettingRow>

                <SettingRow label="无传记内容成员">
                  <FormSelect
                    size="sm"
                    value={resolved.emptyBiographyPolicy}
                    onValueChange={(v) =>
                      onLayoutPatch({
                        emptyBiographyPolicy: v as BookEmptyBioPolicy,
                      })
                    }
                    className="w-[180px] bg-background"
                    options={[...EMPTY_BIO_POLICY_OPTIONS]}
                  />
                </SettingRow>

                <SettingRow label="出生日期描述">
                  <FormSelect
                    size="sm"
                    value={resolved.birthDateFormat}
                    onValueChange={(v) =>
                      onLayoutPatch({
                        birthDateFormat: v as BookBirthDateFormat,
                      })
                    }
                    className="w-[240px] bg-background"
                    options={BIRTH_DATE_FORMAT_OPTIONS.map((o) => ({
                      value: o.value,
                      label: `${o.label}（${o.example}）`,
                    }))}
                  />
                </SettingRow>

                <SettingRow label="去世日期描述">
                  <FormSelect
                    size="sm"
                    value={resolved.deathDateFormat}
                    onValueChange={(v) =>
                      onLayoutPatch({
                        deathDateFormat: v as BookDeathDateFormat,
                      })
                    }
                    className="w-[240px] bg-background"
                    options={DEATH_DATE_FORMAT_OPTIONS.map((o) => ({
                      value: o.value,
                      label: `${o.label}（${o.example}）`,
                    }))}
                  />
                </SettingRow>
              </>
            )}

            <SettingRow label="显示照片">
              <FormSelect
                size="sm"
                value={resolved.photoDisplayMode}
                onValueChange={(v) =>
                  onLayoutPatch({
                    photoDisplayMode: v as BookPhotoDisplayMode,
                  })
                }
                className="w-[210px] bg-background"
                options={[...PHOTO_DISPLAY_OPTIONS]}
              />
            </SettingRow>
          </section>
        )}
      </div>
    </div>
  );
};
