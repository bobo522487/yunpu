import React, { useEffect, useId, useRef, useState } from 'react';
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
import { composeDisplayName } from '../utils/nameUtils';
import {
  getPersonGender,
  getPersonGivenName,
  resolvePersonDisplayName,
} from '../utils/personDisplay';
import {
  INSPECTOR_INPUT_CLASS,
  InspectorPropertyRow,
  InspectorSection,
  InspectorSegmentedControl,
} from './PersonInspectorPrimitives';

interface PersonVitalsSectionProps {
  person: PersonDto;
  clanSurname?: string;
  graphIndex?: LineageGraphIndex;
  onSaveVitalMutation: (
    mutation: PersonAggregateMutation,
  ) => Promise<boolean> | void;
  readOnly?: boolean;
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
 * NocoDB 风格「基本资料」扁平属性分组（ADR-0198 / ADR-0228）：
 * - 默认合并展示「姓名」，点击原地展开「姓氏 / 名字」两框，整体失焦或回车保存收起，Escape 回滚；
 * - 隐藏「字辈」字段（保留后端 schema、搜索、书稿与 GEDCOM 兼容）；
 * - 性别控件仅保留「男 / 女」（存量 unknown/other 呈未选中态，不改写 DB）；
 * - 生/卒/葬统一移入「生平事件」分组维护。
 */
export const PersonVitalsSection: React.FC<PersonVitalsSectionProps> = ({
  person,
  clanSurname = '',
  graphIndex,
  onSaveVitalMutation,
  readOnly = false,
}) => {
  const surnameId = useId();
  const givenNameId = useId();
  const nameGroupRef = useRef<HTMLDivElement>(null);
  const surnameInputRef = useRef<HTMLInputElement>(null);
  const skippingBlurRef = useRef(false);

  const resolvedInitialSurname =
    graphIndex && isAttachedSpouseNode(graphIndex, person.id)
      ? person.surname || ''
      : person.surname || clanSurname || '';
  const resolvedInitialGivenName = getPersonGivenName(person);
  const currentGender = getPersonGender(person);
  const currentLiving: LivingStatus = person.isLiving ? 'living' : 'deceased';

  const displayName =
    resolvePersonDisplayName(person, clanSurname, graphIndex) ||
    composeDisplayName(resolvedInitialSurname, resolvedInitialGivenName);

  const [editingName, setEditingName] = useState(false);
  const [surname, setSurname] = useState(resolvedInitialSurname);
  const [givenName, setGivenName] = useState(resolvedInitialGivenName);
  const [nameError, setNameError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSurname(resolvedInitialSurname);
    setGivenName(resolvedInitialGivenName);
    setNameError(null);
    setEditingName(false);
  }, [person.id, resolvedInitialSurname, resolvedInitialGivenName]);

  useEffect(() => {
    if (editingName) {
      surnameInputRef.current?.focus();
    }
  }, [editingName]);

  const commitNameFields = async (overrides?: {
    surname?: string;
    givenName?: string;
    collapseAfter?: boolean;
  }) => {
    const collapseAfter = overrides?.collapseAfter ?? true;
    if (readOnly || saving) return;

    const nextSurname = (overrides?.surname ?? surname).trim();
    const nextGivenName = (overrides?.givenName ?? givenName).trim();

    if (
      nextSurname === resolvedInitialSurname.trim() &&
      nextGivenName === resolvedInitialGivenName.trim()
    ) {
      setNameError(null);
      if (collapseAfter) setEditingName(false);
      return;
    }

    const built = buildVitalNameMutation(person, {
      surname: nextSurname,
      name: nextGivenName,
    });
    if (!built.ok) {
      setNameError(built.error);
      return;
    }

    setNameError(null);
    setSaving(true);
    try {
      await onSaveVitalMutation(built.mutation);
      if (collapseAfter) setEditingName(false);
    } finally {
      setSaving(false);
    }
  };

  const handleNameGroupBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    if (skippingBlurRef.current) {
      skippingBlurRef.current = false;
      return;
    }
    const nextFocused = e.relatedTarget as Node | null;
    if (nextFocused && nameGroupRef.current?.contains(nextFocused)) {
      return;
    }
    void commitNameFields({ collapseAfter: true });
  };

  const handleNameInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      skippingBlurRef.current = true;
      void commitNameFields({ collapseAfter: true });
    } else if (e.key === 'Escape') {
      e.preventDefault();
      skippingBlurRef.current = true;
      setSurname(resolvedInitialSurname);
      setGivenName(resolvedInitialGivenName);
      setNameError(null);
      setEditingName(false);
    }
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

  return (
    <InspectorSection testId="section-vitals" title="基本资料">
      {!editingName ? (
        <InspectorPropertyRow label="姓名">
          {readOnly ? (
            <div
              data-testid="vital-name-display"
              className="h-8 w-full rounded-[8px] border border-[#E7E7E9]/70 dark:border-border/70 bg-[#FAFAFB] dark:bg-muted/30 px-2.5 flex items-center min-w-0 text-[13px] font-medium text-[#1F293A] dark:text-foreground"
            >
              <span className="truncate">{displayName || '未填写'}</span>
            </div>
          ) : (
            <button
              type="button"
              data-testid="vital-name-display"
              aria-label="编辑姓名"
              disabled={saving}
              onClick={() => {
                skippingBlurRef.current = false;
                setNameError(null);
                setEditingName(true);
              }}
              className="h-8 w-full rounded-[8px] border border-[#E7E7E9] dark:border-border bg-white dark:bg-card px-2.5 flex items-center min-w-0 text-[13px] text-left transition-colors cursor-pointer hover:border-[#D1D5DB] hover:bg-[#FAFAFB] dark:hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary/20 disabled:opacity-60"
            >
              <span
                className={
                  displayName
                    ? 'truncate font-medium text-[#1F293A] dark:text-foreground'
                    : 'truncate font-normal text-[#9CA3AF]'
                }
              >
                {displayName || '未填写'}
              </span>
            </button>
          )}
        </InspectorPropertyRow>
      ) : (
        <div
          ref={nameGroupRef}
          data-testid="vital-name-editor"
          className="flex flex-col gap-2"
        >
          <InspectorPropertyRow label="姓氏" htmlFor={surnameId}>
            <input
              ref={surnameInputRef}
              id={surnameId}
              type="text"
              data-testid="vital-input-surname"
              value={surname}
              disabled={readOnly || saving}
              maxLength={64}
              onChange={(e) => setSurname(e.target.value)}
              onBlur={handleNameGroupBlur}
              onKeyDown={handleNameInputKeyDown}
              className={INSPECTOR_INPUT_CLASS}
            />
          </InspectorPropertyRow>

          <InspectorPropertyRow label="名字" htmlFor={givenNameId}>
            <input
              id={givenNameId}
              type="text"
              data-testid="vital-input-name"
              value={givenName}
              disabled={readOnly || saving}
              maxLength={64}
              onChange={(e) => setGivenName(e.target.value)}
              onBlur={handleNameGroupBlur}
              onKeyDown={handleNameInputKeyDown}
              className={INSPECTOR_INPUT_CLASS}
            />
          </InspectorPropertyRow>
        </div>
      )}

      {nameError && (
        <p role="alert" className="text-[12px] text-destructive pl-[80px]">
          {nameError}
        </p>
      )}

      <InspectorPropertyRow label="性别">
        <InspectorSegmentedControl
          testId="vital-segment-gender"
          ariaLabel="性别"
          value={currentGender}
          options={GENDER_OPTIONS}
          disabled={readOnly || saving}
          onChange={(next) => void handleGenderChange(next)}
        />
      </InspectorPropertyRow>

      <InspectorPropertyRow label="状态">
        <InspectorSegmentedControl
          testId="vital-segment-living"
          ariaLabel="在世状态"
          value={currentLiving}
          options={LIVING_OPTIONS}
          disabled={readOnly || saving}
          onChange={(next) => void handleLivingChange(next)}
        />
      </InspectorPropertyRow>
    </InspectorSection>
  );
};
