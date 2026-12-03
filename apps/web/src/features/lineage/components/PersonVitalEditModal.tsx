import React, { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalShell,
} from '@/components/ui/modal';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '../../../lib/utils';
import { DateInput, type GenealogyDate } from '../../date-input';
import { type GenealogyPlace, PlaceInput } from '../../place-input';
import type { PersonDto } from '../api';
import { isAttachedSpouseNode, type LineageGraphIndex } from '../domain/lineageGraphIndex';
import type { PersonGender } from '../types';
import { toGivenNamePinyin, toSurnamePinyin } from '../utils/nameUtils';
import {
  getPersonGender,
  getPersonGivenName,
  getPersonVitalEvent,
  getPrimaryName,
} from '../utils/personDisplay';

import {
  buildVitalBirthMutation,
  buildVitalDeathMutation,
  buildVitalGenderMutation,
  buildVitalNameMutation,
  type PersonAggregateMutation,
  type VitalQuickEditField,
} from '../domain/personVitalMutations';

export type { VitalQuickEditField };

interface PersonVitalEditModalProps {
  field: VitalQuickEditField;
  person: PersonDto | null;
  allPersons?: PersonDto[];
  clanSurname?: string;
  graphIndex?: LineageGraphIndex;
  onClose: () => void;
  onSave: (mutation: PersonAggregateMutation) => void;
}

interface VitalRadioOptionProps {
  name: string;
  value: string;
  checked: boolean;
  label: string;
  onChange: () => void;
}

const VitalRadioOption: React.FC<VitalRadioOptionProps> = ({
  name,
  value,
  checked,
  label,
  onChange,
}) => (
  <label
    className={cn(
      'inline-flex items-center gap-2.5 cursor-pointer select-none py-1.5 pr-4 text-[14px] transition-colors',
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

const MODAL_TITLES: Record<Exclude<VitalQuickEditField, null>, string> = {
  name: '编辑姓名',
  gender: '编辑性别',
  birth: '编辑出生信息',
  death: '编辑状态与死亡信息',
};

export const PersonVitalEditModal: React.FC<PersonVitalEditModalProps> = ({
  field,
  person,
  allPersons = [],
  clanSurname = '',
  graphIndex,
  onClose,
  onSave,
}) => {
  const titleId = useId();
  const surnameInputId = useId();
  const givenNameInputId = useId();
  const surnamePinyinInputId = useId();
  const givenNamePinyinInputId = useId();
  const dateInputId = useId();
  const placeInputId = useId();
  const summaryInputId = useId();

  const isSurnameComposingRef = useRef(false);
  const isGivenNameComposingRef = useRef(false);

  const [surname, setSurname] = useState('');
  const [name, setName] = useState('');
  const [romSurname, setRomSurname] = useState('');
  const [romName, setRomName] = useState('');
  const [gender, setGender] = useState<PersonGender>('male');
  const [nameError, setNameError] = useState<string | null>(null);

  // 出生与状态/死亡字段（ADR-0038：选「殁」仅展示死亡日期与死亡地点）
  const [status, setStatus] = useState<'living' | 'deceased'>('living');
  const [structuredDate, setStructuredDate] = useState<GenealogyDate | null>(
    null
  );
  const [structuredPlace, setStructuredPlace] = useState<GenealogyPlace | null>(
    null
  );
  const [summary, setSummary] = useState('');

  const isOpen = Boolean(field && person);

  useEffect(() => {
    if (!field || !person) return;
    isSurnameComposingRef.current = false;
    isGivenNameComposingRef.current = false;
    const primary = getPrimaryName(person);
    const birthEv = getPersonVitalEvent(person, 'birth');
    const deathEv = getPersonVitalEvent(person, 'death');

    setSurname(
      graphIndex && isAttachedSpouseNode(graphIndex, person.id)
        ? person.surname || ''
        : person.surname || clanSurname || ''
    );
    setName(getPersonGivenName(person));
    setRomSurname(primary?.romanizedSurname || '');
    setRomName(primary?.romanizedName || '');
    setGender(getPersonGender(person));
    setNameError(null);

    if (field === 'birth') {
      setStructuredDate(birthEv?.structuredDate ?? null);
      setStructuredPlace(birthEv?.structuredPlace ?? null);
      setSummary(birthEv?.description || '');
    } else if (field === 'death') {
      setStatus(person.isLiving ? 'living' : 'deceased');
      setStructuredDate(deathEv?.structuredDate ?? null);
      setStructuredPlace(deathEv?.structuredPlace ?? null);
    }
  }, [field, person, clanSurname, graphIndex]);

  if (!isOpen || !person || !field) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (field === 'name') {
      const result = buildVitalNameMutation(person, {
        surname,
        name,
        romSurname,
        romName,
        existingSuffix: getPrimaryName(person)?.romanizedSuffix ?? undefined,
      });
      if (!result.ok) {
        setNameError(result.error);
        return;
      }
      onSave(result.mutation);
      onClose();
      return;
    }

    if (field === 'gender') {
      onSave(buildVitalGenderMutation(gender));
      onClose();
      return;
    }

    if (field === 'birth') {
      const mutation = buildVitalBirthMutation(person, {
        structuredDate,
        structuredPlace,
        summary,
      });
      if (mutation) onSave(mutation);
      onClose();
      return;
    }

    if (field === 'death') {
      const mutation = buildVitalDeathMutation(person, {
        status,
        structuredDate,
        structuredPlace,
      });
      if (mutation) onSave(mutation);
      onClose();
    }
  };

  const labelClass = 'block text-[13px] font-medium text-foreground/90 mb-1.5';
  const modalSize = field === 'birth' || field === 'death' ? 'xl' : 'lg';

  return (
    <ModalShell
      open={isOpen}
      onClose={onClose}
      size={modalSize}
      zIndexClass="z-[96]"
      ariaLabelledBy={titleId}
    >
      <ModalHeader
        titleId={titleId}
        title={MODAL_TITLES[field]}
        onClose={onClose}
      />

      <form
        onSubmit={handleSubmit}
        className="flex-1 flex flex-col min-h-0 overflow-hidden"
        noValidate
      >
        <ModalBody className="space-y-5">
          {field === 'name' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="min-w-0">
                  <label htmlFor={surnameInputId} className={labelClass}>
                    姓氏
                  </label>
                  <Input
                    id={surnameInputId}
                    data-lang="zh"
                    autoComplete="off"
                    maxLength={256}
                    value={surname}
                    onCompositionStart={() => {
                      isSurnameComposingRef.current = true;
                    }}
                    onCompositionEnd={(e) => {
                      isSurnameComposingRef.current = false;
                      const nextValue = e.currentTarget.value;
                      setSurname(nextValue);
                      setRomSurname(toSurnamePinyin(nextValue));
                    }}
                    onChange={(e) => {
                      const nextValue = e.target.value;
                      setSurname(nextValue);
                      if (!isSurnameComposingRef.current) {
                        setRomSurname(toSurnamePinyin(nextValue));
                      }
                      if (nameError) setNameError(null);
                    }}
                  />
                </div>
                <div className="min-w-0">
                  <label htmlFor={givenNameInputId} className={labelClass}>
                    名字 <span aria-hidden="true" className="text-destructive ml-0.5">*</span>
                  </label>
                  <Input
                    id={givenNameInputId}
                    data-lang="zh"
                    autoComplete="off"
                    maxLength={256}
                    value={name}
                    onCompositionStart={() => {
                      isGivenNameComposingRef.current = true;
                    }}
                    onCompositionEnd={(e) => {
                      isGivenNameComposingRef.current = false;
                      const nextValue = e.currentTarget.value;
                      setName(nextValue);
                      setRomName(toGivenNamePinyin(nextValue));
                    }}
                    onChange={(e) => {
                      const nextValue = e.target.value;
                      setName(nextValue);
                      if (!isGivenNameComposingRef.current) {
                        setRomName(toGivenNamePinyin(nextValue));
                      }
                      if (nameError) setNameError(null);
                    }}
                  />
                </div>
              </div>

              {nameError && (
                <p className="-mt-2 text-[12px] text-destructive font-medium">
                  {nameError}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="min-w-0">
                  <label htmlFor={surnamePinyinInputId} className={labelClass}>
                    姓氏拼音
                  </label>
                  <Input
                    id={surnamePinyinInputId}
                    data-lang="zh-Latn"
                    autoComplete="off"
                    maxLength={256}
                    value={romSurname}
                    onChange={(e) => setRomSurname(e.target.value)}
                  />
                </div>
                <div className="min-w-0">
                  <label htmlFor={givenNamePinyinInputId} className={labelClass}>
                    名字拼音
                  </label>
                  <Input
                    id={givenNamePinyinInputId}
                    data-lang="zh-Latn"
                    autoComplete="off"
                    maxLength={256}
                    value={romName}
                    onChange={(e) => setRomName(e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}

          {field === 'gender' && (
            <div>
              <div className={labelClass}>性别</div>
              <div
                role="radiogroup"
                aria-label="性别"
                className="flex flex-wrap items-center gap-4 pt-1"
              >
                <VitalRadioOption
                  name="vital-edit-gender"
                  value="male"
                  checked={gender === 'male'}
                  label="男"
                  onChange={() => setGender('male')}
                />
                <VitalRadioOption
                  name="vital-edit-gender"
                  value="female"
                  checked={gender === 'female'}
                  label="女"
                  onChange={() => setGender('female')}
                />
                <VitalRadioOption
                  name="vital-edit-gender"
                  value="unknown"
                  checked={gender === 'unknown'}
                  label="未知"
                  onChange={() => setGender('unknown')}
                />
              </div>
            </div>
          )}

          {field === 'birth' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                <div className="sm:col-span-5">
                  <label htmlFor={dateInputId} className={labelClass}>
                    出生日期
                  </label>
                  <DateInput
                    id={dateInputId}
                    label="出生日期"
                    value={structuredDate}
                    onChange={setStructuredDate}
                    enableTime
                    enableOriginal
                  />
                </div>
                <div className="sm:col-span-7">
                  <label htmlFor={placeInputId} className={labelClass}>
                    出生地点
                  </label>
                  <PlaceInput
                    id={placeInputId}
                    label="出生地点"
                    value={structuredPlace}
                    onChange={setStructuredPlace}
                    clanPersons={allPersons}
                  />
                </div>
              </div>
              <div>
                <label htmlFor={summaryInputId} className={labelClass}>
                  备注说明
                </label>
                <Textarea
                  id={summaryInputId}
                  rows={3}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  className="min-h-[84px] leading-relaxed"
                />
              </div>
            </>
          )}

          {field === 'death' && (
            <>
              <div>
                <div className={labelClass}>状态</div>
                <div
                  role="radiogroup"
                  aria-label="状态"
                  className="flex flex-wrap items-center gap-7 pt-0.5"
                >
                  <VitalRadioOption
                    name="vital-edit-status"
                    value="living"
                    checked={status === 'living'}
                    label="存"
                    onChange={() => setStatus('living')}
                  />
                  <VitalRadioOption
                    name="vital-edit-status"
                    value="deceased"
                    checked={status === 'deceased'}
                    label="殁"
                    onChange={() => setStatus('deceased')}
                  />
                </div>
              </div>

              {status === 'deceased' && (
                <div className="pt-1 border-t border-border">
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 pt-3">
                    <div className="sm:col-span-5">
                      <label htmlFor={dateInputId} className={labelClass}>
                        死亡日期
                      </label>
                      <DateInput
                        id={dateInputId}
                        label="死亡日期"
                        value={structuredDate}
                        onChange={setStructuredDate}
                        enableTime
                        enableOriginal
                      />
                    </div>
                    <div className="sm:col-span-7">
                      <label htmlFor={placeInputId} className={labelClass}>
                        死亡地点
                      </label>
                      <PlaceInput
                        id={placeInputId}
                        label="死亡地点"
                        value={structuredPlace}
                        onChange={setStructuredPlace}
                        clanPersons={allPersons}
                      />
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </ModalBody>

        <ModalFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            取消
          </Button>
          <Button type="submit">保存</Button>
        </ModalFooter>
      </form>
    </ModalShell>
  );
};
