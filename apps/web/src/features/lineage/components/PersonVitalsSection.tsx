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
import { getPersonGender, getPersonGivenName } from '../utils/personDisplay';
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

export const GENDER_OPTIONS: ReadonlyArray<{
  value: PersonGender;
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
 * NocoDB 风格「基本资料」扁平属性分组（ADR-0198 / ADR-0228）：
 * - 姓名默认合并展示，点击原地展开「姓氏」「名字」双输入框，整体失焦/回车保存并收起，Escape 回滚；
 * - 隐藏「字辈」字段（后端 schema、搜索、书稿与 GEDCOM 保持兼容）；
 * - 性别分段控件仅保留「男 / 女」（存量 unknown/other 在 UI 中呈未选中状态，不强行改写 DB）；
 * - 生卒葬统一移入「生平事件」分组维护。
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
  const nameEditorRef = useRef<HTMLDivElement>(null);
  const surnameInputRef = useRef<HTMLInputElement>(null);
  const skipBlurCommitRef = useRef(false);

  const resolvedInitialSurname =
    graphIndex && isAttachedSpouseNode(graphIndex, person.id)
      ? person.surname || ''
      : person.surname || clanSurname || '';
  const resolvedInitialGivenName = getPersonGivenName(person);
  const currentGender = getPersonGender(person);
  const currentLiving: LivingStatus = person.isLiving ? 'living' : 'deceased';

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

  const mergedDisplayName = composeDisplayName(
    surname || resolvedInitialSurname,
    givenName || resolvedInitialGivenName,
  );

  const commitNameFields = async (overrides?: {
    surname?: string;
    givenName?: string;
  }): Promise<boolean> => {
    if (readOnly || saving) return true;
    const nextSurname = (overrides?.surname ?? surname).trim();
    const nextGivenName = (overrides?.givenName ?? givenName).trim();

    if (
      nextSurname === resolvedInitialSurname.trim() &&
      nextGivenName === resolvedInitialGivenName.trim()
    ) {
      setNameError(null);
      return true;
    }

    const built = buildVitalNameMutation(person, {
      surname: nextSurname,
      name: nextGivenName,
    });
    if (!built.ok) {
      setNameError(built.error);
      return false;
    }

    setNameError(null);
    setSaving(true);
    try {
      const ok = await onSaveVitalMutation(built.mutation);
      return ok !== false;
    } finally {
      setSaving(false);
    }
  };

  const handleNameEditorBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    if (skipBlurCommitRef.current) {
      skipBlurCommitRef.current = false;
      return;
    }
    const nextFocus = e.relatedTarget as Node | null;
    if (nextFocus && nameEditorRef.current?.contains(nextFocus)) {
      return;
    }
    void commitNameFields().then((ok) => {
      if (ok) {
        setEditingName(false);
      }
    });
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      skipBlurCommitRef.current = true;
      void commitNameFields().then((ok) => {
        if (ok) {
          setEditingName(false);
        } else {
          skipBlurCommitRef.current = false;
        }
      });
    } else if (e.key === 'Escape') {
      e.preventDefault();
      skipBlurCommitRef.current = true;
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
      <InspectorPropertyRow
        label="姓名"
        htmlFor={editingName ? surnameId : undefined}
        className={editingName ? 'items-start' : undefined}
        labelClassName={editingName ? 'pt-1.5' : undefined}
      >
        {editingName && !readOnly ? (
          <div
            ref={nameEditorRef}
            data-testid="vital-name-editor"
            onBlur={handleNameEditorBlur}
            className="flex flex-col gap-1.5"
          >
            <div className="flex items-center gap-1.5">
              <div className="w-[76px] shrink-0">
                <label htmlFor={surnameId} className="sr-only">
                  姓氏
                </label>
                <input
                  ref={surnameInputRef}
                  id={surnameId}
                  type="text"
                  data-testid="vital-input-surname"
                  aria-label="姓氏"
                  placeholder="姓氏"
                  value={surname}
                  disabled={saving}
                  maxLength={64}
                  onChange={(e) => setSurname(e.target.value)}
                  onKeyDown={handleInputKeyDown}
                  className={INSPECTOR_INPUT_CLASS}
                />
              </div>
              <div className="flex-1 min-w-0">
                <label htmlFor={givenNameId} className="sr-only">
                  名字
                </label>
                <input
                  id={givenNameId}
                  type="text"
                  data-testid="vital-input-name"
                  aria-label="名字"
                  placeholder="名字"
                  value={givenName}
                  disabled={saving}
                  maxLength={64}
                  onChange={(e) => setGivenName(e.target.value)}
                  onKeyDown={handleInputKeyDown}
                  className={INSPECTOR_INPUT_CLASS}
                />
              </div>
            </div>
          </div>
        ) : readOnly ? (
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
            disabled={saving}
            onClick={() => {
              skipBlurCommitRef.current = false;
              setEditingName(true);
            }}
            className="h-8 w-full rounded-[8px] border border-[#E7E7E9] dark:border-border bg-white dark:bg-card px-2.5 flex items-center text-left text-[13px] font-medium text-[#1F293A] dark:text-foreground truncate transition-colors cursor-pointer hover:border-[#D1D5DB] hover:bg-[#FAFAFB] dark:hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary/20 disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {mergedDisplayName}
          </button>
        )}
      </InspectorPropertyRow>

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
