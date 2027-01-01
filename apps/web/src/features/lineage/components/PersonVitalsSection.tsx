import React, { useEffect, useId, useRef, useState } from 'react';
import { Camera, ZoomIn } from 'lucide-react';
import { cn } from '../../../lib/utils';
import type { PersonDto } from '../api';
import {
  isAttachedSpouseNode,
  type LineageGraphIndex,
} from '../domain/lineageGraphIndex';
import type { PersonAggregateMutation } from '../domain/lineageSession';
import {
  buildVitalGenderMutation,
  buildVitalNameMutation,
} from '../domain/personVitalMutations';
import type { PersonGender } from '../types';
import { getGenderAvatarToneClass } from '../utils/lineageTheme';
import { composeDisplayName } from '../utils/nameUtils';
import {
  getPersonGender,
  getPersonGivenName,
  resolvePersonDisplayName,
} from '../utils/personDisplay';
import {
  INSPECTOR_INPUT_CLASS,
  InspectorPropertyRow,
  InspectorReadOnlyField,
  InspectorSection,
  InspectorSegmentedControl,
} from './PersonInspectorPrimitives';

export interface PersonVitalsPortraitSlot {
  avatarUrl?: string;
  displayName: string;
  onPreview: () => void;
  onUpload: () => void;
}

interface PersonVitalsSectionProps {
  person: PersonDto;
  clanSurname?: string;
  graphIndex?: LineageGraphIndex;
  onSaveVitalMutation: (
    mutation: PersonAggregateMutation,
  ) => Promise<boolean> | void;
  readOnly?: boolean;
  /** 个人详情左侧 5:7（80×112px）竖版长方形肖像槽位（ADR-0237） */
  portrait?: PersonVitalsPortraitSlot;
}

const GENDER_OPTIONS: ReadonlyArray<{ value: PersonGender; label: string }> = [
  { value: 'male', label: '男' },
  { value: 'female', label: '女' },
];

type LivingStatus = 'living' | 'deceased';

const LIVING_OPTIONS: ReadonlyArray<{ value: LivingStatus; label: string }> = [
  { value: 'living', label: '在世' },
  { value: 'deceased', label: '已故' },
];

/**
 * NocoDB 风格「基本资料」扁平属性分组（ADR-0198 / ADR-0237）：
 * - 可选在左侧展示 80×112px（严格 5:7 一寸比例）长方形大肖像，与右侧三行（姓名/性别/状态，32×3 + 8×2 = 112px）齐平；
 * - 姓名默认合并展示，点击原地展开「姓氏」「名字」两框，失焦离开整体或回车保存收起，Escape 回滚；
 * - 个人详情隐藏「字辈」（后端/搜索/书稿/GEDCOM 字段保持兼容不清除）；
 * - 性别仅提供「男 / 女」两项，存量 unknown/other 呈未选中态。
 */
export const PersonVitalsSection: React.FC<PersonVitalsSectionProps> = ({
  person,
  clanSurname = '',
  graphIndex,
  onSaveVitalMutation,
  readOnly = false,
  portrait,
}) => {
  const surnameId = useId();
  const givenNameId = useId();
  const nameGroupRef = useRef<HTMLDivElement | null>(null);
  const surnameInputRef = useRef<HTMLInputElement | null>(null);
  const skipNextBlurCommitRef = useRef(false);

  const resolvedInitialSurname =
    graphIndex && isAttachedSpouseNode(graphIndex, person.id)
      ? person.surname || ''
      : person.surname || clanSurname || '';
  const resolvedInitialGivenName = getPersonGivenName(person);
  const currentGender = getPersonGender(person);
  const currentLiving: LivingStatus = person.isLiving ? 'living' : 'deceased';

  const mergedDisplayName = graphIndex
    ? resolvePersonDisplayName(person, clanSurname, graphIndex)
    : composeDisplayName(
        resolvedInitialSurname || undefined,
        resolvedInitialGivenName,
      ) || '未命名';

  const [isEditingName, setIsEditingName] = useState(false);
  const [surname, setSurname] = useState(resolvedInitialSurname);
  const [givenName, setGivenName] = useState(resolvedInitialGivenName);
  const [nameError, setNameError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSurname(resolvedInitialSurname);
    setGivenName(resolvedInitialGivenName);
    setNameError(null);
    setIsEditingName(false);
    skipNextBlurCommitRef.current = false;
  }, [person.id, resolvedInitialSurname, resolvedInitialGivenName]);

  useEffect(() => {
    if (isEditingName) {
      surnameInputRef.current?.focus();
    }
  }, [isEditingName]);

  const commitNameFields = async (overrides?: {
    surname?: string;
    givenName?: string;
  }): Promise<boolean> => {
    if (readOnly || saving) return false;
    const nextSurname = (overrides?.surname ?? surname).trim();
    const nextGivenName = (overrides?.givenName ?? givenName).trim();

    if (
      nextSurname === resolvedInitialSurname.trim() &&
      nextGivenName === resolvedInitialGivenName.trim()
    ) {
      setNameError(null);
      setIsEditingName(false);
      return true;
    }

    const built = buildVitalNameMutation(person, {
      surname: nextSurname,
      name: nextGivenName,
    });
    if (!built.ok) {
      setNameError(built.error);
      skipNextBlurCommitRef.current = false;
      return false;
    }

    setNameError(null);
    setSaving(true);
    try {
      const result = await onSaveVitalMutation(built.mutation);
      if (result === false) {
        skipNextBlurCommitRef.current = false;
        return false;
      }
      setIsEditingName(false);
      return true;
    } finally {
      setSaving(false);
    }
  };

  const handleEnterNameEdit = () => {
    if (readOnly || saving) return;
    skipNextBlurCommitRef.current = false;
    setSurname(resolvedInitialSurname);
    setGivenName(resolvedInitialGivenName);
    setNameError(null);
    setIsEditingName(true);
  };

  const handleNameGroupBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    const nextFocused = e.relatedTarget as Node | null;
    if (nextFocused && nameGroupRef.current?.contains(nextFocused)) {
      return;
    }
    if (skipNextBlurCommitRef.current) {
      skipNextBlurCommitRef.current = false;
      return;
    }
    void commitNameFields();
  };

  const handleGenderChange = async (nextGender: PersonGender) => {
    if (readOnly || saving || nextGender === currentGender) return;
    setSaving(true);
    try {
      await onSaveVitalMutation(buildVitalGenderMutation(nextGender));
    } finally {
      setSaving(false);
    }
  };

  const handleLivingChange = async (nextStatus: LivingStatus) => {
    if (readOnly || saving || nextStatus === currentLiving) return;
    setSaving(true);
    try {
      await onSaveVitalMutation({
        person: { isLiving: nextStatus === 'living' },
      });
    } finally {
      setSaving(false);
    }
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      skipNextBlurCommitRef.current = true;
      void commitNameFields();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      skipNextBlurCommitRef.current = true;
      setSurname(resolvedInitialSurname);
      setGivenName(resolvedInitialGivenName);
      setNameError(null);
      setIsEditingName(false);
    }
  };

  const hasPortraitSlot = Boolean(portrait);
  const rowClassName = hasPortraitSlot ? 'gap-2' : undefined;
  const labelClassName = hasPortraitSlot ? 'w-9' : undefined;

  const renderPortraitSlot = () => {
    if (!portrait) return null;
    const displayLabel = portrait.displayName || mergedDisplayName;

    if (portrait.avatarUrl) {
      return (
        <button
          type="button"
          aria-haspopup="dialog"
          data-testid="person-avatar-preview-trigger"
          onClick={portrait.onPreview}
          aria-label={`放大预览${displayLabel}的头像`}
          title="点击放大预览"
          className="group relative w-20 h-[112px] shrink-0 rounded-[8px] overflow-hidden border border-[#E7E7E9] dark:border-border bg-muted/40 cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <img
            src={portrait.avatarUrl}
            alt={displayLabel}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center"
          />
          <span
            aria-hidden="true"
            className="absolute inset-0 bg-black/0 group-hover:bg-black/30 flex items-center justify-center text-white opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity"
          >
            <ZoomIn size={18} />
          </span>
        </button>
      );
    }

    if (readOnly) {
      return (
        <div
          data-testid="person-avatar-placeholder"
          aria-label={`${displayLabel}暂无头像`}
          className={cn(
            'w-20 h-[112px] shrink-0 rounded-[8px] border flex items-center justify-center select-none',
            getGenderAvatarToneClass(currentGender),
          )}
        >
          <span className="text-[24px] font-bold leading-none">
            {displayLabel ? displayLabel.slice(0, 1) : '族'}
          </span>
        </div>
      );
    }

    return (
      <button
        type="button"
        aria-haspopup="dialog"
        data-testid="person-avatar-upload-trigger"
        onClick={portrait.onUpload}
        aria-label="上传头像"
        title="上传头像"
        className="group relative w-20 h-[112px] shrink-0 rounded-[8px] border border-dashed border-[#D1D5DB] dark:border-border bg-[#FAFAFB] dark:bg-muted/30 hover:border-primary/60 hover:bg-primary/5 flex flex-col items-center justify-center gap-1.5 text-[#6A7184] dark:text-muted-foreground hover:text-primary transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Camera size={18} aria-hidden="true" />
        <span className="text-[11px] font-medium leading-none">上传头像</span>
      </button>
    );
  };

  const fieldsContent = (
    <>
      {isEditingName ? (
        <div
          ref={nameGroupRef}
          data-testid="vital-name-editor"
          onBlur={handleNameGroupBlur}
          className="flex flex-col gap-2 min-w-0"
        >
          <InspectorPropertyRow
            label="姓氏"
            htmlFor={surnameId}
            className={rowClassName}
            labelClassName={labelClassName}
          >
            <input
              ref={surnameInputRef}
              id={surnameId}
              type="text"
              data-testid="vital-input-surname"
              value={surname}
              disabled={readOnly || saving}
              maxLength={64}
              onChange={(e) => setSurname(e.target.value)}
              onKeyDown={handleInputKeyDown}
              className={INSPECTOR_INPUT_CLASS}
            />
          </InspectorPropertyRow>

          <InspectorPropertyRow
            label="名字"
            htmlFor={givenNameId}
            className={rowClassName}
            labelClassName={labelClassName}
          >
            <input
              id={givenNameId}
              type="text"
              data-testid="vital-input-name"
              value={givenName}
              disabled={readOnly || saving}
              maxLength={64}
              onChange={(e) => setGivenName(e.target.value)}
              onKeyDown={handleInputKeyDown}
              className={INSPECTOR_INPUT_CLASS}
            />
          </InspectorPropertyRow>
        </div>
      ) : (
        <InspectorPropertyRow
          label="姓名"
          className={rowClassName}
          labelClassName={labelClassName}
        >
          {readOnly ? (
            <InspectorReadOnlyField
              testId="vital-name-display"
              ariaLabel="姓名"
              value={mergedDisplayName}
            />
          ) : (
            <button
              type="button"
              data-testid="vital-name-display"
              aria-label="编辑姓名"
              disabled={saving}
              onClick={handleEnterNameEdit}
              className="h-8 w-full rounded-[8px] border border-[#E7E7E9] dark:border-border bg-white dark:bg-card px-2.5 flex items-center min-w-0 text-[13px] font-medium text-[#1F293A] dark:text-foreground text-left transition-colors cursor-text hover:border-[#D1D5DB] hover:bg-[#FAFAFB] dark:hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary/20 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <span className="truncate">{mergedDisplayName}</span>
            </button>
          )}
        </InspectorPropertyRow>
      )}

      {nameError && (
        <p
          role="alert"
          className={cn(
            'text-[12px] text-destructive',
            hasPortraitSlot ? 'pl-[44px]' : 'pl-[80px]',
          )}
        >
          {nameError}
        </p>
      )}

      <InspectorPropertyRow
        label="性别"
        className={rowClassName}
        labelClassName={labelClassName}
      >
        <InspectorSegmentedControl
          testId="vital-segment-gender"
          ariaLabel="性别"
          value={currentGender}
          options={GENDER_OPTIONS}
          readOnly={readOnly}
          disabled={saving}
          onChange={(next) => void handleGenderChange(next)}
        />
      </InspectorPropertyRow>

      <InspectorPropertyRow
        label="状态"
        className={rowClassName}
        labelClassName={labelClassName}
      >
        <InspectorSegmentedControl
          testId="vital-segment-living"
          ariaLabel="在世状态"
          value={currentLiving}
          options={LIVING_OPTIONS}
          readOnly={readOnly}
          disabled={saving}
          onChange={(next) => void handleLivingChange(next)}
        />
      </InspectorPropertyRow>
    </>
  );

  return (
    <InspectorSection testId="section-vitals" title="基本资料">
      {hasPortraitSlot ? (
        <div
          data-testid="vitals-with-portrait"
          className="flex items-start gap-3 min-w-0"
        >
          {renderPortraitSlot()}
          <div className="flex-1 min-w-0 flex flex-col gap-2">
            {fieldsContent}
          </div>
        </div>
      ) : (
        fieldsContent
      )}
    </InspectorSection>
  );
};
