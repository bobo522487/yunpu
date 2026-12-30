import React, { useEffect, useId, useRef, useState } from 'react';
import { composeDisplayName } from '@yunpu/genealogy-core';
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
import {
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

const GENDER_OPTIONS: ReadonlyArray<{
  value: 'male' | 'female';
  label: string;
}> = [
  { value: 'male', label: '男' },
  { value: 'female', label: '女' },
];

type LivingStatus = 'living' | 'deceased';

const LIVING_OPTIONS: ReadonlyArray<{ value: LivingStatus; label: string }> = [
  { value: 'living', label: '在世' },
  { value: 'deceased', label: '已故' },
];

/**
 * NocoDB 风格「基本资料」扁平属性分组（ADR-0198 / ADR-0227）：
 * - 默认仅展示合并的「姓名」，点击后原地展开「姓氏」「名字」双输入框，失焦离开双框或回车保存并收起，Escape 回滚；
 * - 隐藏「字辈」字段（保留后端 schema、搜索、书稿与 GEDCOM 兼容）；
 * - 性别仅提供「男 / 女」选项，存量 unknown/other 呈未选中态不强行改写 DB；
 * - 出生 / 逝世 / 安葬已统一移入「生平事件」区。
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
  const givenNameInputRef = useRef<HTMLInputElement>(null);
  const surnameInputRef = useRef<HTMLInputElement>(null);

  const isAttachedSpouse = Boolean(
    graphIndex && isAttachedSpouseNode(graphIndex, person.id),
  );
  const resolvedInitialSurname = isAttachedSpouse
    ? person.surname || ''
    : person.surname || clanSurname || '';
  const resolvedInitialGivenName = getPersonGivenName(person);
  const mergedDisplayName = graphIndex
    ? resolvePersonDisplayName(person, clanSurname, graphIndex)
    : composeDisplayName(resolvedInitialSurname, resolvedInitialGivenName);

  const currentGender: 'male' | 'female' | '' =
    person.sex === 'male' ? 'male' : person.sex === 'female' ? 'female' : '';
  const currentLiving: LivingStatus = person.isLiving ? 'living' : 'deceased';

  const [editingName, setEditingName] = useState(false);
  const [surname, setSurname] = useState(resolvedInitialSurname);
  const [givenName, setGivenName] = useState(resolvedInitialGivenName);
  const [nameError, setNameError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setEditingName(false);
    setSurname(resolvedInitialSurname);
    setGivenName(resolvedInitialGivenName);
    setNameError(null);
  }, [person.id, resolvedInitialSurname, resolvedInitialGivenName]);

  useEffect(() => {
    if (!editingName) return;
    const timer = window.requestAnimationFrame(() => {
      if (resolvedInitialSurname.trim()) {
        givenNameInputRef.current?.focus();
      } else {
        surnameInputRef.current?.focus();
      }
    });
    return () => window.cancelAnimationFrame(timer);
  }, [editingName, resolvedInitialSurname]);

  const commitNameFields = async (overrides?: {
    surname?: string;
    givenName?: string;
  }) => {
    if (readOnly || saving) return;
    const nextSurname = (overrides?.surname ?? surname).trim();
    const nextGivenName = (overrides?.givenName ?? givenName).trim();

    if (
      nextSurname === resolvedInitialSurname.trim() &&
      nextGivenName === resolvedInitialGivenName.trim()
    ) {
      setNameError(null);
      setEditingName(false);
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
      const ok = await onSaveVitalMutation(built.mutation);
      if (ok !== false) {
        setEditingName(false);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleNameContainerBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    const nextFocused = e.relatedTarget as Node | null;
    if (nextFocused && e.currentTarget.contains(nextFocused)) {
      return;
    }
    void commitNameFields();
  };

  const handleGenderChange = async (nextGender: 'male' | 'female') => {
    if (readOnly || saving || nextGender === currentGender) return;
    setSaving(true);
    try {
      await onSaveVitalMutation(buildVitalGenderMutation(nextGender as PersonGender));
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
      void commitNameFields();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setSurname(resolvedInitialSurname);
      setGivenName(resolvedInitialGivenName);
      setNameError(null);
      setEditingName(false);
    }
  };

  return (
    <InspectorSection testId="section-vitals" title="基本资料">
      {!editingName || readOnly ? (
        <InspectorPropertyRow label="姓名">
          {readOnly ? (
            <div
              data-testid="vital-name-display"
              className="h-8 w-full rounded-[8px] border border-[#E7E7E9]/70 dark:border-border/70 bg-[#FAFAFB] dark:bg-muted/30 px-2.5 flex items-center text-[13px] font-medium text-[#1F293A] dark:text-foreground truncate"
            >
              {mergedDisplayName}
            </div>
          ) : (
            <button
              type="button"
              data-testid="vital-name-display"
              aria-label={`编辑姓名：${mergedDisplayName}`}
              onClick={() => setEditingName(true)}
              className="h-8 w-full rounded-[8px] border border-[#E7E7E9] dark:border-border bg-white dark:bg-card px-2.5 flex items-center text-left text-[13px] font-medium text-[#1F293A] dark:text-foreground truncate hover:border-[#D1D5DB] hover:bg-[#FAFAFB] dark:hover:bg-[var(--surface-hover)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary/20"
            >
              {mergedDisplayName}
            </button>
          )}
        </InspectorPropertyRow>
      ) : (
        <div
          data-testid="vital-name-editor"
          onBlur={handleNameContainerBlur}
          className="flex flex-col gap-2"
        >
          <InspectorPropertyRow label="姓氏" htmlFor={surnameId}>
            <input
              ref={surnameInputRef}
              id={surnameId}
              type="text"
              data-testid="vital-input-surname"
              value={surname}
              disabled={saving}
              maxLength={64}
              onChange={(e) => setSurname(e.target.value)}
              onKeyDown={handleInputKeyDown}
              className={INSPECTOR_INPUT_CLASS}
            />
          </InspectorPropertyRow>

          <InspectorPropertyRow label="名字" htmlFor={givenNameId}>
            <input
              ref={givenNameInputRef}
              id={givenNameId}
              type="text"
              data-testid="vital-input-name"
              value={givenName}
              disabled={saving}
              maxLength={64}
              onChange={(e) => setGivenName(e.target.value)}
              onKeyDown={handleInputKeyDown}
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
        <InspectorSegmentedControl<'male' | 'female' | ''>
          testId="vital-segment-gender"
          ariaLabel="性别"
          value={currentGender}
          options={GENDER_OPTIONS}
          disabled={readOnly || saving}
          onChange={(next) => {
            if (next === 'male' || next === 'female') {
              void handleGenderChange(next);
            }
          }}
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
