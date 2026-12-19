import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  GripVertical,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  BookBiographyAgeConvention,
  BookBiographyDateStyle,
  BookBiographyItemConfig,
  BookBiographyItemFormat,
  BookBiographyItemKey,
  BookBiographyPlaceGranularity,
  BookBiographySeparator,
  BookBiographyTemplate,
  BookLineageStyle,
  BookPunctuationStyle,
} from '@yunpu/shared';
import {
  ModalFooter,
  ModalHeader,
  ModalShell,
} from '@/components/ui/modal';
import {
  BIOGRAPHY_ITEM_META,
  countEnabledTemplateItems,
  getBiographyPreviewSampleSet,
  getDefaultBiographyTemplate,
  getDefaultItemFormat,
  type BiographyProfileRole,
  type ResolvedBiographyTemplate,
} from '../../lineage/domain/biographyTemplate';
import { generatePersonBiographyRuns } from '../../lineage/domain/personBiographyGenerator';

export interface BiographyTemplateModalProps {
  open: boolean;
  onClose: () => void;
  lineageStyle: BookLineageStyle;
  initialTemplate: ResolvedBiographyTemplate;
  childrenPunctuation: BookPunctuationStyle;
  onSave: (next: BookBiographyTemplate) => void;
}

const TWO_ROLE_TABS: ReadonlyArray<{
  role: BiographyProfileRole;
  label: string;
}> = [
  { role: 'member', label: '人物行传设置' },
  { role: 'spouse', label: '配偶行传设置' },
];

const FOUR_ROLE_TABS: ReadonlyArray<{
  role: BiographyProfileRole;
  label: string;
}> = [
  { role: 'maleMember', label: '男性族人' },
  { role: 'femaleMember', label: '女性族人' },
  { role: 'maleSpouse', label: '男性配偶' },
  { role: 'femaleSpouse', label: '女性配偶' },
];

const SEPARATOR_OPTIONS: ReadonlyArray<{
  value: BookBiographySeparator;
  label: string;
}> = [
  { value: 'auto', label: '标点' },
  { value: 'space', label: '空格' },
  { value: 'newline', label: '换行' },
  { value: 'none', label: '无' },
];

const DATE_STYLE_OPTIONS: ReadonlyArray<{
  value: BookBiographyDateStyle;
  label: string;
}> = [
  { value: 'three_era', label: '三段纪年' },
  { value: 'gregorian', label: '纯公历' },
  { value: 'lunar', label: '农历' },
];

const MISSING_POLICY_OPTIONS: ReadonlyArray<{
  value: 'mark' | 'omit';
  label: string;
}> = [
  { value: 'mark', label: '写明失考' },
  { value: 'omit', label: '缺项省略' },
];

const AGE_CONVENTION_OPTIONS: ReadonlyArray<{
  value: BookBiographyAgeConvention;
  label: string;
}> = [
  { value: 'virtual', label: '虚岁' },
  { value: 'actual', label: '周岁' },
];

const PLACE_GRANULARITY_OPTIONS: ReadonlyArray<{
  value: BookBiographyPlaceGranularity;
  label: string;
}> = [
  { value: 'full', label: '区域+说明' },
  { value: 'detail_only', label: '仅说明' },
  { value: 'region_only', label: '仅区域' },
];

const CHILDREN_PUNCTUATION_OPTIONS: ReadonlyArray<{
  value: BookPunctuationStyle;
  label: string;
}> = [
  { value: 'punctuation', label: '顿号+句号' },
  { value: 'space', label: '空格' },
  { value: 'punctuation_no_period', label: '顿号无句号' },
  { value: 'none', label: '无标点' },
];

const QUICK_AFFIX_PRESETS: Record<'prefix' | 'suffix', readonly string[]> = {
  prefix: ['字', '号', '又名', '出生地', '生于', '殁于', '卒', '享年', '谥', '葬', '安葬于', '配', '适', '娶'],
  suffix: ['生', '殁', '卒', '岁', '，', '。', '；', '：'],
};

function hasTypeFormat(key: BookBiographyItemKey): boolean {
  return (
    key === 'birth_date' ||
    key === 'death_date' ||
    key === 'age' ||
    key === 'birth_place' ||
    key === 'burial_place' ||
    key === 'children'
  );
}

function resolveItemSeparator(item: BookBiographyItemConfig): BookBiographySeparator {
  if (item.separator) return item.separator;
  if (item.newline) return 'newline';
  if (item.space) return 'space';
  return 'auto';
}

function getEffectiveFormat(item: BookBiographyItemConfig): BookBiographyItemFormat {
  return {
    ...(getDefaultItemFormat(item.key) ?? {}),
    ...(item.format ?? {}),
  };
}

function getFormatSummaryBadge(item: BookBiographyItemConfig): string | null {
  if (!hasTypeFormat(item.key)) return null;
  const fmt = getEffectiveFormat(item);
  if (item.key === 'birth_date' || item.key === 'death_date') {
    const styleLabel =
      DATE_STYLE_OPTIONS.find((o) => o.value === (fmt.dateStyle ?? 'three_era'))
        ?.label ?? '三段纪年';
    const extras: string[] = [];
    if (fmt.includeTime === false) extras.push('无时辰');
    if (fmt.missingPolicy === 'omit') extras.push('缺项省');
    return extras.length > 0 ? `${styleLabel}·${extras.join('·')}` : styleLabel;
  }
  if (item.key === 'age') {
    return fmt.ageConvention === 'actual' ? '周岁' : '虚岁';
  }
  if (item.key === 'birth_place' || item.key === 'burial_place') {
    const fallback: BookBiographyPlaceGranularity =
      item.key === 'burial_place' ? 'detail_only' : 'full';
    return (
      PLACE_GRANULARITY_OPTIONS.find(
        (o) => o.value === (fmt.placeGranularity ?? fallback),
      )?.label ?? '区域+说明'
    );
  }
  if (item.key === 'children') {
    return (
      CHILDREN_PUNCTUATION_OPTIONS.find(
        (o) => o.value === (fmt.childrenPunctuation ?? 'punctuation'),
      )?.label ?? '顿号+句号'
    );
  }
  return null;
}

function isFormatCustomized(item: BookBiographyItemConfig): boolean {
  const def = getDefaultItemFormat(item.key);
  if (!def || !item.format) return false;
  const eff = getEffectiveFormat(item);
  return (Object.keys(def) as Array<keyof BookBiographyItemFormat>).some(
    (k) => eff[k] !== def[k],
  );
}

function cloneItem(item: BookBiographyItemConfig): BookBiographyItemConfig {
  return {
    ...item,
    format: item.format ? { ...item.format } : undefined,
  };
}

function cloneTemplate(tpl: ResolvedBiographyTemplate): ResolvedBiographyTemplate {
  return {
    splitByGender: tpl.splitByGender,
    overrideManualBiography: tpl.overrideManualBiography,
    customized: tpl.customized,
    member: tpl.member.map(cloneItem),
    spouse: tpl.spouse.map(cloneItem),
    maleMember: tpl.maleMember.map(cloneItem),
    femaleMember: tpl.femaleMember.map(cloneItem),
    maleSpouse: tpl.maleSpouse.map(cloneItem),
    femaleSpouse: tpl.femaleSpouse.map(cloneItem),
  };
}

const CompactToggle: React.FC<{
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}> = ({ label, checked, onChange }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="inline-flex items-center gap-1.5 text-[11.5px] text-muted-foreground hover:text-foreground cursor-pointer select-none shrink-0"
  >
    <span>{label}：</span>
    <span
      className={`relative inline-flex h-[18px] w-[34px] items-center rounded-full transition-colors ${
        checked ? 'bg-primary' : 'bg-muted-foreground/30'
      }`}
    >
      <span
        className={`text-[9.5px] font-medium leading-none select-none ${
          checked
            ? 'ml-1.5 text-primary-foreground'
            : 'ml-auto mr-1.5 text-white'
        }`}
      >
        {checked ? '是' : '否'}
      </span>
      <span
        className={`absolute top-[2px] h-[14px] w-[14px] rounded-full bg-white shadow-2xs transition-transform ${
          checked ? 'translate-x-[18px]' : 'translate-x-[2px]'
        }`}
      />
    </span>
  </button>
);

function SegmentedPills<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'sm',
}: {
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  size?: 'xs' | 'sm';
}) {
  const heightCls = size === 'xs' ? 'h-[22px] px-2 text-[11px]' : 'h-7 px-2.5 text-[11.5px]';
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className="inline-flex items-center rounded-md border border-border/80 bg-[var(--surface-subtle)]/70 p-[2px] shrink-0"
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
            className={`${heightCls} rounded-[4px] font-medium transition-colors cursor-pointer ${
              active
                ? 'bg-primary text-primary-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export const BiographyTemplateModal: React.FC<BiographyTemplateModalProps> = ({
  open,
  onClose,
  lineageStyle,
  initialTemplate,
  childrenPunctuation,
  onSave,
}) => {
  const [draft, setDraft] = useState<ResolvedBiographyTemplate>(() =>
    cloneTemplate(initialTemplate),
  );
  const [activeRole, setActiveRole] = useState<BiographyProfileRole>(() =>
    initialTemplate.splitByGender ? 'maleMember' : 'member',
  );
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [expandedKey, setExpandedKey] = useState<BookBiographyItemKey | null>(
    null,
  );

  const tabs = draft.splitByGender ? FOUR_ROLE_TABS : TWO_ROLE_TABS;
  const effectiveRole: BiographyProfileRole = tabs.some(
    (t) => t.role === activeRole,
  )
    ? activeRole
    : tabs[0].role;

  const activeItems = draft[effectiveRole];

  const updateActiveItems = (
    updater: (items: BookBiographyItemConfig[]) => BookBiographyItemConfig[],
  ) => {
    setDraft((prev) => {
      const nextItems = updater(prev[effectiveRole].map(cloneItem));
      if (!prev.splitByGender) {
        if (effectiveRole === 'member') {
          return {
            ...prev,
            customized: true,
            member: nextItems,
            maleMember: nextItems.map(cloneItem),
            femaleMember: nextItems.map(cloneItem),
          };
        }
        return {
          ...prev,
          customized: true,
          spouse: nextItems,
          maleSpouse: nextItems.map(cloneItem),
          femaleSpouse: nextItems.map(cloneItem),
        };
      }
      return {
        ...prev,
        customized: true,
        [effectiveRole]: nextItems,
      };
    });
  };

  const handleToggleSplitByGender = (nextSplit: boolean) => {
    setDraft((prev) => {
      if (nextSplit) {
        return {
          ...prev,
          splitByGender: true,
          customized: true,
          maleMember: prev.maleMember.length
            ? prev.maleMember.map(cloneItem)
            : prev.member.map(cloneItem),
          femaleMember: prev.femaleMember.length
            ? prev.femaleMember.map(cloneItem)
            : prev.member.map(cloneItem),
          maleSpouse: prev.maleSpouse.length
            ? prev.maleSpouse.map(cloneItem)
            : prev.spouse.map(cloneItem),
          femaleSpouse: prev.femaleSpouse.length
            ? prev.femaleSpouse.map(cloneItem)
            : prev.spouse.map(cloneItem),
        };
      }
      return {
        ...prev,
        splitByGender: false,
        customized: true,
        member: prev.maleMember.map(cloneItem),
        spouse: prev.maleSpouse.map(cloneItem),
      };
    });
    setActiveRole(nextSplit ? 'maleMember' : 'member');
    setExpandedKey(null);
  };

  const handleMove = (fromIdx: number, toIdx: number) => {
    if (
      fromIdx === toIdx ||
      fromIdx < 0 ||
      toIdx < 0 ||
      fromIdx >= activeItems.length ||
      toIdx >= activeItems.length
    ) {
      return;
    }
    updateActiveItems((items) => {
      const [moved] = items.splice(fromIdx, 1);
      items.splice(toIdx, 0, moved);
      return items;
    });
  };

  const handlePatchItem = (
    idx: number,
    patch: Partial<BookBiographyItemConfig>,
  ) => {
    updateActiveItems((items) =>
      items.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    );
  };

  const handlePatchFormat = (
    idx: number,
    formatPatch: Partial<BookBiographyItemFormat>,
  ) => {
    updateActiveItems((items) =>
      items.map((item, i) =>
        i === idx
          ? {
              ...item,
              format: {
                ...(getDefaultItemFormat(item.key) ?? {}),
                ...(item.format ?? {}),
                ...formatPatch,
              },
            }
          : item,
      ),
    );
  };

  const handleReset = () => {
    const fresh = getDefaultBiographyTemplate(lineageStyle);
    fresh.overrideManualBiography = draft.overrideManualBiography;
    setDraft(fresh);
    setActiveRole('member');
    setExpandedKey(null);
  };

  const sampleSet = useMemo(() => getBiographyPreviewSampleSet(), []);

  const previewTarget = useMemo(() => {
    const nameOf = (id: string) =>
      sampleSet.persons.find((p) => p.id === id)?.displayName ?? '';
    const maleName = nameOf(sampleSet.rolePersonIds.maleMember);
    const femaleName = nameOf(sampleSet.rolePersonIds.femaleMember);
    const femaleSpouseName = nameOf(sampleSet.rolePersonIds.femaleSpouse);
    const maleSpouseName = nameOf(sampleSet.rolePersonIds.maleSpouse);
    const idMap: Record<
      BiographyProfileRole,
      { personId: string; title: string }
    > = {
      member: {
        personId: sampleSet.rolePersonIds.maleMember,
        title: `人物行传实时预览（示范：${maleName}）`,
      },
      spouse: {
        personId: sampleSet.rolePersonIds.maleMember,
        title: `含配偶行传实时预览（示范：${maleName}及配偶${femaleSpouseName}）`,
      },
      maleMember: {
        personId: sampleSet.rolePersonIds.maleMember,
        title: `男性族人实时预览（示范：${maleName}）`,
      },
      femaleMember: {
        personId: sampleSet.rolePersonIds.femaleMember,
        title: `女性族人实时预览（示范：${femaleName}）`,
      },
      maleSpouse: {
        personId: sampleSet.rolePersonIds.femaleMember,
        title: `含男性配偶实时预览（示范：${femaleName}及配偶${maleSpouseName}）`,
      },
      femaleSpouse: {
        personId: sampleSet.rolePersonIds.maleMember,
        title: `含女性配偶实时预览（示范：${maleName}及配偶${femaleSpouseName}）`,
      },
    };
    return idMap[effectiveRole];
  }, [effectiveRole, sampleSet]);

  const previewRuns = useMemo(() => {
    const target = sampleSet.persons.find(
      (p) => p.id === previewTarget.personId,
    );
    if (!target) return [];
    return generatePersonBiographyRuns(
      target,
      sampleSet.persons,
      sampleSet.graphIndex,
      {
        clanSurname: sampleSet.clanSurname,
        format: {
          template: draft,
          lineageStyle,
          childrenPunctuation,
        },
      },
    );
  }, [
    sampleSet,
    previewTarget.personId,
    draft,
    lineageStyle,
    childrenPunctuation,
  ]);

  const handleConfirm = () => {
    onSave({
      splitByGender: draft.splitByGender,
      overrideManualBiography: draft.overrideManualBiography,
      customized: draft.customized,
      member: draft.member,
      spouse: draft.spouse,
      maleMember: draft.maleMember,
      femaleMember: draft.femaleMember,
      maleSpouse: draft.maleSpouse,
      femaleSpouse: draft.femaleSpouse,
    });
    onClose();
  };

  const enabledCount = countEnabledTemplateItems(activeItems);

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      size="lg"
      ariaLabel="行传设置"
      className="max-w-[920px]"
    >
      <ModalHeader
        title="行传设置"
        subtitle="按项调整顺序、后接分隔、加粗与隐藏，展开可配置专属格式与前/后拼接词（仅作用于当前谱书）"
        icon={<SlidersHorizontal size={18} className="text-primary" />}
        onClose={onClose}
      />

      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {/* 顶部 Tab 与可选按性别分栏开关 */}
        <div className="px-5 pt-3.5 pb-2.5 border-b border-border/70 flex flex-wrap items-center justify-between gap-2 bg-card shrink-0">
          <div className="inline-flex items-center gap-1.5" role="tablist">
            {tabs.map((tab) => {
              const active = tab.role === effectiveRole;
              return (
                <button
                  key={tab.role}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setActiveRole(tab.role);
                    setExpandedKey(null);
                  }}
                  className={`h-8 px-3.5 rounded-lg text-[12.5px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-primary text-primary-foreground shadow-2xs'
                      : 'border border-border bg-background text-muted-foreground hover:text-foreground hover:bg-muted/40'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3">
            <span className="text-[11.5px] text-muted-foreground tabular-nums">
              已显示 {enabledCount}/{activeItems.length} 项
            </span>
            <label className="inline-flex items-center gap-1.5 text-[11.5px] text-muted-foreground cursor-pointer select-none">
              <input
                type="checkbox"
                checked={draft.splitByGender}
                onChange={(e) => handleToggleSplitByGender(e.target.checked)}
                className="rounded border-border accent-primary cursor-pointer"
              />
              <span>按性别分别配置</span>
            </label>
          </div>
        </div>

        {/* 字段配置列表 */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-3 space-y-2 bg-[var(--surface-subtle)]/50">
          {activeItems.map((item, idx) => {
            const meta = BIOGRAPHY_ITEM_META[item.key];
            const isDragging = dragIndex === idx;
            const isDragOver = dragOverIndex === idx && dragIndex !== idx;
            const isHidden = !item.enabled;
            const hasPrefix = Boolean(item.prefix?.trim());
            const hasSuffix = Boolean(item.suffix?.trim());
            const itemHasFormat = hasTypeFormat(item.key);
            const formatBadge = getFormatSummaryBadge(item);
            const formatCustomized = isFormatCustomized(item);
            const isExpanded = expandedKey === item.key;
            const separator = resolveItemSeparator(item);
            const effFormat = getEffectiveFormat(item);

            return (
              <div
                key={item.key}
                draggable
                onDragStart={() => setDragIndex(idx)}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverIndex(idx);
                }}
                onDragLeave={() => {
                  if (dragOverIndex === idx) setDragOverIndex(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragIndex !== null) {
                    handleMove(dragIndex, idx);
                  }
                  setDragIndex(null);
                  setDragOverIndex(null);
                }}
                onDragEnd={() => {
                  setDragIndex(null);
                  setDragOverIndex(null);
                }}
                className={`rounded-lg border transition-colors ${
                  isDragOver
                    ? 'border-primary bg-primary/[0.06]'
                    : isHidden
                      ? 'border-border/50 bg-muted/30 opacity-65'
                      : 'border-border/75 bg-card'
                } ${isDragging ? 'opacity-40' : ''}`}
              >
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
                  {/* 拖拽手柄 + 上下箭头 */}
                  <div className="flex items-center gap-0.5 shrink-0">
                    <GripVertical
                      size={14}
                      className="text-muted-foreground/50 cursor-grab shrink-0 mr-0.5"
                    />
                    <button
                      type="button"
                      disabled={idx === 0}
                      aria-label={`上移${meta.label}`}
                      onClick={() => handleMove(idx, idx - 1)}
                      className="p-1 rounded text-primary/80 hover:text-primary hover:bg-primary/10 disabled:opacity-25 disabled:pointer-events-none cursor-pointer"
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      disabled={idx === activeItems.length - 1}
                      aria-label={`下移${meta.label}`}
                      onClick={() => handleMove(idx, idx + 1)}
                      className="p-1 rounded text-primary/80 hover:text-primary hover:bg-primary/10 disabled:opacity-25 disabled:pointer-events-none cursor-pointer"
                    >
                      <ArrowDown size={13} />
                    </button>
                  </div>

                  {/* 字段名 + 行内前后拼接词实时预览 + 格式摘要 */}
                  <div
                    className="min-w-[150px] flex-1 flex items-center gap-1.5 text-[13px] truncate"
                    title={meta.description}
                  >
                    <div className="flex items-center gap-1 truncate">
                      {hasPrefix && (
                        <span className="text-muted-foreground/80 font-normal shrink-0">
                          {item.prefix} +
                        </span>
                      )}
                      <span
                        className={`truncate ${
                          item.bold
                            ? 'font-bold text-foreground'
                            : 'font-semibold text-foreground'
                        }`}
                      >
                        {meta.label}
                      </span>
                      {hasSuffix && (
                        <span className="text-muted-foreground/80 font-normal shrink-0">
                          + {item.suffix}
                        </span>
                      )}
                    </div>
                    {formatBadge && (
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 text-[10.5px] leading-none ${
                          formatCustomized
                            ? 'bg-primary/12 text-primary font-medium'
                            : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        {formatBadge}
                      </span>
                    )}
                  </div>

                  {/* 高频行内控制：后接分隔 + 加粗 + 隐藏 */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <div className="inline-flex items-center gap-1.5 shrink-0">
                      <span className="text-[11.5px] text-muted-foreground select-none">
                        后接：
                      </span>
                      <SegmentedPills
                        options={SEPARATOR_OPTIONS}
                        value={separator}
                        ariaLabel={`${meta.label}后接分隔`}
                        size="xs"
                        onChange={(nextSep) =>
                          handlePatchItem(idx, {
                            separator: nextSep,
                            newline: false,
                            space: false,
                          })
                        }
                      />
                    </div>
                    <CompactToggle
                      label="加粗"
                      checked={Boolean(item.bold)}
                      onChange={(next) => handlePatchItem(idx, { bold: next })}
                    />
                    <CompactToggle
                      label="隐藏"
                      checked={isHidden}
                      onChange={(hide) =>
                        handlePatchItem(idx, { enabled: !hide })
                      }
                    />
                  </div>

                  {/* 展开按钮：格式与拼接 */}
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() =>
                      setExpandedKey((prev) =>
                        prev === item.key ? null : item.key,
                      )
                    }
                    className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-[11.5px] font-medium transition-colors cursor-pointer shrink-0 ${
                      isExpanded
                        ? 'bg-primary text-primary-foreground ring-2 ring-primary/25'
                        : hasPrefix || hasSuffix || formatCustomized
                          ? 'bg-primary/15 text-primary hover:bg-primary/22'
                          : 'border border-border bg-background text-muted-foreground hover:text-foreground hover:bg-muted/50'
                    }`}
                  >
                    <span>{itemHasFormat ? '格式与拼接' : '拼接词'}</span>
                    {isExpanded ? (
                      <ChevronUp size={13} />
                    ) : (
                      <ChevronDown size={13} />
                    )}
                  </button>
                </div>

                {/* 展开区：专属格式 + 前/后拼接词 */}
                {isExpanded && (
                  <div className="px-3.5 py-3 border-t border-border/60 bg-[var(--surface-subtle)]/75 rounded-b-lg space-y-3">
                    {itemHasFormat && (
                      <div className="space-y-2 pb-2.5 border-b border-border/50">
                        <div className="text-[11px] font-semibold text-muted-foreground">
                          数据格式（仅作用于「{meta.label}」）
                        </div>

                        {(item.key === 'birth_date' ||
                          item.key === 'death_date') && (
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                            <div className="inline-flex items-center gap-1.5">
                              <span className="text-[11.5px] text-muted-foreground">
                                纪年口径：
                              </span>
                              <SegmentedPills
                                options={DATE_STYLE_OPTIONS}
                                value={effFormat.dateStyle ?? 'three_era'}
                                ariaLabel={`${meta.label}纪年口径`}
                                onChange={(dateStyle) =>
                                  handlePatchFormat(idx, { dateStyle })
                                }
                              />
                            </div>
                            <label className="inline-flex items-center gap-1.5 text-[11.5px] text-foreground cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={effFormat.includeTime !== false}
                                onChange={(e) =>
                                  handlePatchFormat(idx, {
                                    includeTime: e.target.checked,
                                  })
                                }
                                className="rounded border-border accent-primary cursor-pointer"
                              />
                              <span>包含时辰</span>
                            </label>
                            <div className="inline-flex items-center gap-1.5">
                              <span className="text-[11.5px] text-muted-foreground">
                                缺项时：
                              </span>
                              <SegmentedPills
                                options={MISSING_POLICY_OPTIONS}
                                value={effFormat.missingPolicy ?? 'mark'}
                                ariaLabel={`${meta.label}缺项策略`}
                                onChange={(missingPolicy) =>
                                  handlePatchFormat(idx, { missingPolicy })
                                }
                              />
                            </div>
                          </div>
                        )}

                        {item.key === 'age' && (
                          <div className="inline-flex items-center gap-1.5">
                            <span className="text-[11.5px] text-muted-foreground">
                              寿数口径：
                            </span>
                            <SegmentedPills
                              options={AGE_CONVENTION_OPTIONS}
                              value={effFormat.ageConvention ?? 'virtual'}
                              ariaLabel="享年寿数口径"
                              onChange={(ageConvention) =>
                                handlePatchFormat(idx, { ageConvention })
                              }
                            />
                          </div>
                        )}

                        {(item.key === 'birth_place' ||
                          item.key === 'burial_place') && (
                          <div className="inline-flex items-center gap-1.5">
                            <span className="text-[11.5px] text-muted-foreground">
                              地点粒度：
                            </span>
                            <SegmentedPills
                              options={PLACE_GRANULARITY_OPTIONS}
                              value={
                                effFormat.placeGranularity ??
                                (item.key === 'burial_place'
                                  ? 'detail_only'
                                  : 'full')
                              }
                              ariaLabel={`${meta.label}地点粒度`}
                              onChange={(placeGranularity) =>
                                handlePatchFormat(idx, { placeGranularity })
                              }
                            />
                          </div>
                        )}

                        {item.key === 'children' && (
                          <div className="inline-flex items-center gap-1.5">
                            <span className="text-[11.5px] text-muted-foreground">
                              子女分隔：
                            </span>
                            <SegmentedPills
                              options={CHILDREN_PUNCTUATION_OPTIONS}
                              value={
                                effFormat.childrenPunctuation ?? 'punctuation'
                              }
                              ariaLabel="子女列表分隔样式"
                              onChange={(nextPunc) =>
                                handlePatchFormat(idx, {
                                  childrenPunctuation: nextPunc,
                                })
                              }
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {/* 语义前/后拼接词 */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {(['prefix', 'suffix'] as const).map((side) => (
                        <div key={side} className="space-y-1.5">
                          <div className="flex items-center gap-2">
                            <span className="text-[11.5px] font-medium text-foreground shrink-0">
                              {side === 'prefix' ? '前拼接词：' : '后拼接词：'}
                            </span>
                            <input
                              type="text"
                              maxLength={12}
                              value={item[side] ?? ''}
                              onChange={(e) =>
                                handlePatchItem(idx, {
                                  [side]: e.target.value.slice(0, 12),
                                })
                              }
                              placeholder={
                                side === 'prefix'
                                  ? '如：字、出生地、生于、享年'
                                  : '如：生、殁、岁、，、。'
                              }
                              className="h-7 flex-1 min-w-0 px-2 rounded-md border border-border bg-card text-[12px] text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                handlePatchItem(idx, { [side]: '' })
                              }
                              className="h-7 px-2 rounded text-[11px] text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer shrink-0"
                            >
                              清空
                            </button>
                          </div>
                          <div className="flex flex-wrap items-center gap-1">
                            {QUICK_AFFIX_PRESETS[side].map((chip) => (
                              <button
                                key={chip}
                                type="button"
                                onClick={() =>
                                  handlePatchItem(idx, { [side]: chip })
                                }
                                className="h-5 px-1.5 rounded border border-border/80 bg-card hover:bg-primary/10 hover:border-primary/40 text-[10.5px] text-foreground cursor-pointer"
                              >
                                {chip}
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* 底部实时富文本预览区 */}
        <div className="px-5 py-3 border-t border-border/80 bg-card shrink-0">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-[11.5px] font-semibold text-muted-foreground">
              {previewTarget.title}
            </span>
            <span className="text-[11px] text-muted-foreground/80">
              空字段自动跳过，不会残留多余标点
            </span>
          </div>
          <div className="rounded-lg border border-border/75 bg-[var(--surface-subtle)]/60 px-3.5 py-2.5 text-[13px] leading-[1.8] text-foreground whitespace-pre-line max-h-[112px] overflow-y-auto">
            {previewRuns.length > 0 ? (
              previewRuns.map((run, rIdx) =>
                run.bold ? (
                  <strong key={rIdx} className="font-bold text-foreground">
                    {run.text}
                  </strong>
                ) : (
                  <React.Fragment key={rIdx}>{run.text}</React.Fragment>
                ),
              )
            ) : (
              <span className="text-muted-foreground">
                （当前配置下无输出内容）
              </span>
            )}
          </div>
        </div>
      </div>

      <ModalFooter>
        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-border bg-background hover:bg-muted/60 text-[12.5px] font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer mr-auto"
        >
          <RotateCcw size={13} />
          <span>恢复默认规范序</span>
        </button>
        <button
          type="button"
          onClick={onClose}
          className="h-9 px-4 rounded-lg border border-border bg-background hover:bg-muted/60 text-[13px] font-medium text-foreground transition-colors cursor-pointer"
        >
          取消
        </button>
        <button
          type="button"
          onClick={handleConfirm}
          className="h-9 px-4 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground text-[13px] font-medium transition-colors cursor-pointer"
        >
          保存并应用
        </button>
      </ModalFooter>
    </ModalShell>
  );
};
