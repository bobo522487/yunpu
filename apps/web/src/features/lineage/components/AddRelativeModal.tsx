import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Maximize2, Minimize2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  ModalBody,
  ModalFooter,
  ModalShell,
} from '@/components/ui/modal';
import { cn } from '../../../lib/utils';
import {
  buildLineageGraphIndex,
  type LineageGraphIndex,
} from '../domain/lineageGraphIndex';
import type { PersonDto } from '../api';
import type { PersonGender, PersonStatus } from '../types';
import { resolvePersonDisplayName } from '../utils/personDisplay';
import {
  DateInput,
  type GenealogyDate,
} from '../../date-input';

import {
  type AddRelativeContext,
  type AddRelativeRelation,
  type AddRelativeSubmitPayload,
  buildAddRelativeSubmitPayload,
  buildMotherOptionsForFather,
  type ChildRelationCategory,
  getChildRelationSelectOptions,
  initAddRelativeDraft,
  type MotherOption,
} from '../domain/addRelativeForm';
import { AddRelativeParentsSection } from './AddRelativeParentsSection';
import { ClanPlaceInput } from './ClanPlaceInput';

export type {
  AddRelativeContext,
  AddRelativeRelation,
  AddRelativeSubmitPayload,
};

const EMPTY_GRAPH_INDEX = buildLineageGraphIndex({
  persons: [],
  relations: [],
});

interface AddRelativeModalProps {
  projectId?: string;
  context: AddRelativeContext | null;
  allPersons: PersonDto[];
  clanSurname?: string;
  graphIndex?: LineageGraphIndex;
  onClose: () => void;
  onSubmit: (
    context: AddRelativeContext,
    payload: AddRelativeSubmitPayload,
    options?: { keepOpen?: boolean },
  ) => void;
}

const RELATION_TITLES: Record<AddRelativeRelation, string> = {
  child: '加入儿女',
  spouse: '加入配偶',
  sibling: '加入兄妹',
  parent: '加入父母',
};

interface BlueThemeRadioProps {
  name: string;
  value: string;
  checked: boolean;
  label: string;
  onChange: () => void;
}

const BlueThemeRadio: React.FC<BlueThemeRadioProps> = ({
  name,
  value,
  checked,
  label,
  onChange,
}) => (
  <label
    className={cn(
      'inline-flex items-center gap-2 cursor-pointer select-none py-1 pr-2 text-[14px] transition-colors',
      checked
        ? 'text-foreground font-medium'
        : 'text-muted-foreground hover:text-foreground'
    )}
  >
    <input
      type="radio"
      name={name}
      value={value}
      checked={checked}
      onChange={onChange}
      className="peer sr-only"
    />
    <span
      aria-hidden="true"
      className={cn(
        'w-[18px] h-[18px] rounded-full border-2 flex items-center justify-center transition-[border-color,box-shadow] duration-150 shrink-0 bg-card peer-focus-visible:border-primary peer-focus-visible:shadow-[var(--shadow-field-focus)]',
        checked ? 'border-primary' : 'border-[var(--border-strong)]'
      )}
    >
      {checked && <span className="w-[9px] h-[9px] rounded-full bg-primary" />}
    </span>
    <span>{label}</span>
  </label>
);

export const AddRelativeModal: React.FC<AddRelativeModalProps> = ({
  projectId,
  context,
  allPersons,
  clanSurname = '',
  graphIndex,
  onClose,
  onSubmit,
}) => {
  const effectiveGraphIndex = graphIndex ?? EMPTY_GRAPH_INDEX;
  const titleId = useId();
  const fatherFieldId = useId();
  const motherFieldId = useId();
  const fatherRelationFieldId = useId();
  const motherRelationFieldId = useId();
  const surnameInputId = useId();
  const givenNameInputId = useId();
  const birthDateId = useId();
  const birthPlaceId = useId();
  const deathDateId = useId();
  const deathPlaceId = useId();
  const marriageDateId = useId();
  const marriagePlaceId = useId();

  const surnameRef = useRef<HTMLInputElement | null>(null);
  const givenNameRef = useRef<HTMLInputElement | null>(null);

  const [surname, setSurname] = useState('');
  const [givenName, setGivenName] = useState('');
  const [gender, setGender] = useState<PersonGender>('male');
  const [status, setStatus] = useState<PersonStatus>('living');
  const [fatherRelationCategory, setFatherRelationCategory] =
    useState<ChildRelationCategory>('biological');
  const [motherRelationCategory, setMotherRelationCategory] =
    useState<ChildRelationCategory>('biological');
  const [selectedMotherKey, setSelectedMotherKey] = useState('');
  const [birthDate, setBirthDate] = useState<GenealogyDate | null>(null);
  const [birthPlace, setBirthPlace] = useState('');
  const [deathDate, setDeathDate] = useState<GenealogyDate | null>(null);
  const [deathPlace, setDeathPlace] = useState('');
  const [marriageDate, setMarriageDate] = useState<GenealogyDate | null>(null);
  const [marriagePlace, setMarriagePlace] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [isMaximized, setIsMaximized] = useState(false);
  const [showMoreDetails, setShowMoreDetails] = useState(false);

  const motherOptions = useMemo<MotherOption[]>(() => {
    if (!context || context.relation !== 'child') return [];
    return buildMotherOptionsForFather(
      context.targetPerson,
      allPersons,
      clanSurname,
      effectiveGraphIndex,
      projectId,
    );
  }, [context, allPersons, clanSurname, effectiveGraphIndex, projectId]);

  const isMotherLocked =
    context?.relation === 'child' && context.initiatedFrom === 'mother';

  const allPersonsRef = useRef(allPersons);
  useEffect(() => {
    allPersonsRef.current = allPersons;
  }, [allPersons]);

  useEffect(() => {
    if (!context) return;

    const initialDraft = initAddRelativeDraft(
      context,
      allPersonsRef.current,
      clanSurname,
      effectiveGraphIndex,
      projectId,
    );

    setSurname(initialDraft.surname);
    setGivenName('');
    setGender(initialDraft.gender);
    setStatus(initialDraft.status);
    setFatherRelationCategory('biological');
    setMotherRelationCategory('biological');
    setSelectedMotherKey(initialDraft.selectedMotherKey);

    setBirthDate(null);
    setBirthPlace('');
    setDeathDate(null);
    setDeathPlace('');
    setMarriageDate(null);
    setMarriagePlace('');
    setNameError(null);
    setIsMaximized(false);
    setShowMoreDetails(false);

    const timer = window.setTimeout(() => {
      if (initialDraft.surname) {
        givenNameRef.current?.focus();
      } else {
        surnameRef.current?.focus();
      }
    }, 20);

    return () => window.clearTimeout(timer);
    // Reset only when modal context opens/switches, not on unrelated allPersons updates
  }, [context, clanSurname, effectiveGraphIndex, projectId]);

  const fatherDisplayName = useMemo(() => {
    if (!context) return '';
    return resolvePersonDisplayName(context.targetPerson, clanSurname, effectiveGraphIndex);
  }, [context, clanSurname, effectiveGraphIndex]);

  const selectedMotherOption = useMemo(() => {
    if (!context || context.relation !== 'child') return undefined;
    return (
      motherOptions.find((m) => m.key === selectedMotherKey) || motherOptions[0]
    );
  }, [context, motherOptions, selectedMotherKey]);

  const hasSpouseOptions = useMemo(
    () => motherOptions.some((opt) => Boolean(opt.id)),
    [motherOptions],
  );

  const activeMotherDisplayName = useMemo(() => {
    if (!context || context.relation !== 'child') return '';
    if (isMotherLocked) {
      return (
        context.motherInfo?.motherName?.trim() ||
        selectedMotherOption?.name ||
        ''
      );
    }
    return selectedMotherOption?.name || '';
  }, [context, isMotherLocked, selectedMotherOption]);

  if (!context) return null;

  const isChildMode = context.relation === 'child';
  const isSpouseMode = context.relation === 'spouse';
  const titleText = RELATION_TITLES[context.relation];
  const isDeceased = status === 'deceased';
  const childRelationOptions = getChildRelationSelectOptions(gender);

  const submitWithOptions = (keepOpen: boolean) => {
    const result = buildAddRelativeSubmitPayload({
      context,
      surname,
      givenName,
      gender,
      status,
      fatherRelationCategory,
      motherRelationCategory,
      selectedMotherOption,
      activeMotherDisplayName,
      birthDate,
      birthPlace,
      deathDate,
      deathPlace,
      marriageDate,
      marriagePlace,
    });
    if (!result.ok) {
      setNameError(result.error);
      givenNameRef.current?.focus();
      return;
    }
    onSubmit(context, result.payload, { keepOpen });
    if (keepOpen) {
      setGivenName('');
      setBirthDate(null);
      setBirthPlace('');
      setDeathDate(null);
      setDeathPlace('');
      setMarriageDate(null);
      setMarriagePlace('');
      setNameError(null);
      requestAnimationFrame(() => givenNameRef.current?.focus());
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitWithOptions(false);
  };

  const labelClass = 'block text-[13px] font-medium text-foreground/90 mb-1.5';

  return (
    <ModalShell
      open={Boolean(context)}
      onClose={onClose}
      zIndexClass="z-[95]"
      closeOnBackdrop={false}
      closeOnEsc={context.relation !== 'child'}
      ariaLabelledBy={titleId}
      className={cn(
        'transition-[border-radius,max-width,height] duration-150',
        isMaximized
          ? 'h-[95vh] max-w-none max-h-[95vh]'
          : 'max-w-[900px]'
      )}
    >
      {/* Header */}
      <div className="shrink-0 bg-card border-b border-border px-6 py-4 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2
            id={titleId}
            className="text-[18px] leading-6 font-semibold tracking-[-0.01em] text-foreground truncate"
          >
            {titleText}
          </h2>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            aria-label={isMaximized ? '还原窗口' : '最大化窗口'}
            title={isMaximized ? '还原窗口' : '最大化窗口'}
            onClick={() => setIsMaximized((prev) => !prev)}
            className="w-8 h-8 rounded-md flex items-center justify-center text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {isMaximized ? (
              <Minimize2 size={16} aria-hidden="true" />
            ) : (
              <Maximize2 size={16} aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            aria-label="关闭"
            title="关闭"
            onClick={onClose}
            className="w-8 h-8 rounded-md flex items-center justify-center text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Form Body */}
      <form
        id="add-relative-modal-form"
        onSubmit={handleSubmit}
        className="flex-1 flex flex-col min-h-0 overflow-hidden"
        noValidate
      >
        <ModalBody className="space-y-5">
          {/* Row 1: 姓名区块（汉字 + 拼音，均 50% / 50% 两栏） */}
          <div id="nameform-block" className="space-y-4">
            <div data-testid="nameform:zh">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="min-w-0">
                  <label htmlFor={surnameInputId} className={labelClass}>
                    姓氏
                  </label>
                  <Input
                    ref={surnameRef}
                    id={surnameInputId}
                    name="nameTemplate.zh.lastName"
                    data-testid="zh-last-name"
                    data-lang="zh"
                    autoComplete="off"
                    maxLength={256}
                    value={surname}
                    onChange={(e) => {
                      setSurname(e.target.value);
                      if (nameError) setNameError(null);
                    }}
                  />
                </div>
                <div className="min-w-0">
                  <label htmlFor={givenNameInputId} className={labelClass}>
                    谱名 <span aria-hidden="true" className="text-destructive ml-0.5">*</span>
                  </label>
                  <Input
                    ref={givenNameRef}
                    id={givenNameInputId}
                    name="nameTemplate.zh.firstName"
                    data-testid="zh-first-name"
                    data-lang="zh"
                    autoComplete="off"
                    maxLength={256}
                    value={givenName}
                    onChange={(e) => {
                      setGivenName(e.target.value);
                      if (nameError) setNameError(null);
                    }}
                    className={cn(
                      nameError
                        ? 'border-destructive focus-visible:border-destructive focus-visible:ring-destructive/20'
                        : ''
                    )}
                  />
                </div>
              </div>

              {nameError && (
                <p className="mt-1.5 text-[12px] text-destructive font-medium">
                  {nameError}
                </p>
              )}
            </div>

          </div>

          {/* Row 2: 性别 */}
          <div>
            <div className={labelClass}>性别</div>
            <div
              role="radiogroup"
              aria-label="性别"
              className="flex flex-wrap items-center gap-6 pt-0.5"
            >
              <BlueThemeRadio
                name="add-relative-gender"
                value="male"
                checked={gender === 'male'}
                label="男"
                onChange={() => setGender('male')}
              />
              <BlueThemeRadio
                name="add-relative-gender"
                value="female"
                checked={gender === 'female'}
                label="女"
                onChange={() => setGender('female')}
              />
              <BlueThemeRadio
                name="add-relative-gender"
                value="unknown"
                checked={gender === 'unknown'}
                label="未知"
                onChange={() => setGender('unknown')}
              />
            </div>
          </div>

          {/* Row 3: 状态 (在世 / 已故) */}
          <div>
            <div className={labelClass}>状态</div>
            <div
              role="radiogroup"
              aria-label="状态"
              className="flex flex-wrap items-center gap-7 pt-0.5"
            >
              <BlueThemeRadio
                name="add-relative-status"
                value="living"
                checked={status === 'living'}
                label="在世"
                onChange={() => setStatus('living')}
              />
              <BlueThemeRadio
                name="add-relative-status"
                value="deceased"
                checked={status === 'deceased'}
                label="已故"
                onChange={() => setStatus('deceased')}
              />
            </div>
          </div>

          {/* 渐进式披露：生卒、婚配与父母细节默认折叠（ADR-0175） */}
          <div className="pt-2 border-t border-border/80">
            <button
              type="button"
              data-testid="add-relative-more-toggle"
              aria-expanded={showMoreDetails}
              onClick={() => setShowMoreDetails((v) => !v)}
              className="w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-[13px] font-medium text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors cursor-pointer"
            >
              <span>补充生卒、婚配与亲属细节（选填）</span>
              {showMoreDetails ? (
                <ChevronDown size={15} aria-hidden="true" />
              ) : (
                <ChevronRight size={15} aria-hidden="true" />
              )}
            </button>

            {showMoreDetails && (
              <div
                data-testid="add-relative-more-fields"
                className="mt-3 space-y-4 pt-1"
              >
                {/* 出生日期 + 出生地点 */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="min-w-0">
                    <label htmlFor={birthDateId} className={labelClass}>
                      出生日期
                    </label>
                    <DateInput
                      id={birthDateId}
                      label="出生日期"
                      value={birthDate}
                      onChange={setBirthDate}
                      enableTime
                      enableOriginal
                    />
                  </div>
                  <div className="min-w-0">
                    <label htmlFor={birthPlaceId} className={labelClass}>
                      出生地点
                    </label>
                    <ClanPlaceInput
                      id={birthPlaceId}
                      value={birthPlace}
                      onChange={setBirthPlace}
                      clanPersons={allPersons}
                    />
                  </div>
                </div>

                {/* 逝世信息（仅状态为已故时显示） */}
                {isDeceased && (
                  <div className="pt-1 border-t border-border">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3">
                      <div className="min-w-0">
                        <label htmlFor={deathDateId} className={labelClass}>
                          逝世日期
                        </label>
                        <DateInput
                          id={deathDateId}
                          label="逝世日期"
                          value={deathDate}
                          onChange={setDeathDate}
                          enableTime
                          enableOriginal
                        />
                      </div>
                      <div className="min-w-0">
                        <label htmlFor={deathPlaceId} className={labelClass}>
                          逝世地点
                        </label>
                        <ClanPlaceInput
                          id={deathPlaceId}
                          value={deathPlace}
                          onChange={setDeathPlace}
                          clanPersons={allPersons}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {isSpouseMode && (
                  <div className="pt-4 border-t border-border">
                    <div className="text-[13px] font-medium text-foreground mb-3">
                      结婚事件
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="min-w-0">
                        <label htmlFor={marriageDateId} className={labelClass}>
                          结婚时间
                        </label>
                        <DateInput
                          id={marriageDateId}
                          label="结婚时间"
                          value={marriageDate}
                          onChange={setMarriageDate}
                          enableTime
                          enableOriginal
                        />
                      </div>
                      <div className="min-w-0">
                        <label htmlFor={marriagePlaceId} className={labelClass}>
                          结婚地点
                        </label>
                        <ClanPlaceInput
                          id={marriagePlaceId}
                          value={marriagePlace}
                          onChange={setMarriagePlace}
                          clanPersons={allPersons}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {isChildMode && (
                  <AddRelativeParentsSection
                    projectId={projectId}
                    context={context}
                    allPersons={allPersons}
                    labelClass={labelClass}
                    fatherFieldId={fatherFieldId}
                    motherFieldId={motherFieldId}
                    fatherRelationFieldId={fatherRelationFieldId}
                    motherRelationFieldId={motherRelationFieldId}
                    fatherDisplayName={fatherDisplayName}
                    fatherRelationCategory={fatherRelationCategory}
                    motherRelationCategory={motherRelationCategory}
                    motherOptions={motherOptions}
                    selectedMotherOption={selectedMotherOption}
                    hasSpouseOptions={hasSpouseOptions}
                    isMotherLocked={isMotherLocked}
                    activeMotherDisplayName={activeMotherDisplayName}
                    childRelationOptions={childRelationOptions}
                    onChangeFatherRelation={setFatherRelationCategory}
                    onChangeMotherRelation={setMotherRelationCategory}
                    onSelectMotherKey={setSelectedMotherKey}
                  />
                )}
              </div>
            )}
          </div>
        </ModalBody>

        <ModalFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            取消
          </Button>
          {(context.relation === 'child' || context.relation === 'sibling') && (
            <Button
              type="button"
              variant="secondary"
              data-testid="add-relative-save-and-continue"
              onClick={() => submitWithOptions(true)}
            >
              保存并继续添加
            </Button>
          )}
          <Button type="submit">保存并加入</Button>
        </ModalFooter>
      </form>
    </ModalShell>
  );
};
