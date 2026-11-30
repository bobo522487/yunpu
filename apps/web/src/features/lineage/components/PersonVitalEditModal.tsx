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
import {
  DateInput,
  type GenealogyDate,
  readGenealogyDate,
} from '../../date-input';
import {
  type GenealogyPlace,
  PlaceInput,
  readGenealogyPlace,
} from '../../place-input';
import { type LineageGraphIndex } from '../domain/lineageGraphIndex';
import { type PersonRecord } from '../types';
import { toGivenNamePinyin, toSurnamePinyin } from '../utils/nameUtils';
import { isAttachedSpouseNode } from '../utils/personHelpers';

export type VitalQuickEditField =
  | 'name'
  | 'gender'
  | 'birth'
  | 'death'
  | 'burial'
  | null;

interface PersonVitalEditModalProps {
  field: VitalQuickEditField;
  person: PersonRecord | null;
  allPersons?: PersonRecord[];
  clanSurname?: string;
  graphIndex?: LineageGraphIndex;
  onClose: () => void;
  onSave: (updates: Partial<PersonRecord>) => void;
}

interface BlueRadioOptionProps {
  name: string;
  value: string;
  checked: boolean;
  label: string;
  onChange: () => void;
}

const BlueRadioOption: React.FC<BlueRadioOptionProps> = ({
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
      className="sr-only"
    />
    <span
      aria-hidden="true"
      className={cn(
        'w-[18px] h-[18px] rounded-full border-2 flex items-center justify-center transition-colors shrink-0 bg-card',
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
  death: '编辑去世与葬事信息',
  burial: '编辑葬事信息',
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
  const causeInputId = useId();
  const manualAgeInputId = useId();
  const summaryInputId = useId();
  const burialDateInputId = useId();
  const burialPlaceInputId = useId();

  const isSurnameComposingRef = useRef(false);
  const isGivenNameComposingRef = useRef(false);

  const [surname, setSurname] = useState('');
  const [name, setName] = useState('');
  const [romSurname, setRomSurname] = useState('');
  const [romName, setRomName] = useState('');
  const [gender, setGender] = useState<'male' | 'female' | 'unknown'>('male');
  const [nameError, setNameError] = useState<string | null>(null);

  // 生卒葬字段
  const [status, setStatus] = useState<'living' | 'deceased'>('living');
  const [structuredDate, setStructuredDate] = useState<GenealogyDate | null>(
    null
  );
  const [structuredPlace, setStructuredPlace] = useState<GenealogyPlace | null>(
    null
  );
  const [cause, setCause] = useState('');
  const [manualAgeText, setManualAgeText] = useState('');
  const [summary, setSummary] = useState('');
  const [burialDate, setBurialDate] = useState<GenealogyDate | null>(null);
  const [burialPlace, setBurialPlace] = useState<GenealogyPlace | null>(null);

  const isOpen = Boolean(field && person);

  useEffect(() => {
    if (!field || !person) return;
    isSurnameComposingRef.current = false;
    isGivenNameComposingRef.current = false;
    setSurname(
      graphIndex && isAttachedSpouseNode(graphIndex, person.id)
        ? person.surname || ''
        : person.surname || clanSurname || ''
    );
    setName(person.name || '');
    setRomSurname(person.romanizedName?.surname || '');
    setRomName(person.romanizedName?.name || '');
    setGender(person.gender || 'unknown');
    setNameError(null);

    if (field === 'birth') {
      setStructuredDate(readGenealogyDate(person, 'birth'));
      setStructuredPlace(readGenealogyPlace(person, 'birth'));
      setSummary(person.birth?.summary || '');
    } else if (field === 'death') {
      setStatus(person.status);
      setStructuredDate(readGenealogyDate(person, 'death'));
      setStructuredPlace(readGenealogyPlace(person, 'death'));
      setCause(person.death?.cause || '');
      setManualAgeText(
        typeof person.death?.manualAge === 'number'
          ? String(person.death.manualAge)
          : ''
      );
      setSummary(person.death?.summary || '');
      setBurialDate(readGenealogyDate(person, 'burial'));
      setBurialPlace(readGenealogyPlace(person, 'burial'));
    } else if (field === 'burial') {
      setBurialDate(readGenealogyDate(person, 'burial'));
      setBurialPlace(readGenealogyPlace(person, 'burial'));
    }
  }, [field, person, clanSurname, graphIndex]);

  if (!isOpen || !person || !field) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (field === 'name') {
      const cleanName = name.trim();
      const cleanSurname = surname.trim();
      if (!cleanName && !cleanSurname) {
        setNameError('请填写姓氏或名字');
        return;
      }
      const rSur = romSurname.trim();
      const rNam = romName.trim();
      const rSuffix = person.romanizedName?.suffix?.trim();
      onSave({
        surname: cleanSurname || undefined,
        name: cleanName || cleanSurname,
        romanizedName:
          rSur || rNam || rSuffix
            ? {
                ...(rSur ? { surname: rSur } : {}),
                ...(rNam ? { name: rNam } : {}),
                ...(rSuffix ? { suffix: rSuffix } : {}),
              }
            : undefined,
      });
      onClose();
      return;
    }

    if (field === 'gender') {
      onSave({ gender });
      onClose();
      return;
    }

    if (field === 'birth') {
      const cleanSummary = summary.trim();
      const nextBirth =
        structuredDate || structuredPlace || cleanSummary
          ? {
              ...(structuredDate ? { structuredDate } : {}),
              ...(structuredPlace ? { structuredPlace } : {}),
              ...(cleanSummary ? { summary: cleanSummary } : {}),
            }
          : undefined;
      onSave({ birth: nextBirth });
      onClose();
      return;
    }

    if (field === 'death') {
      if (status === 'living') {
        onSave({ status: 'living', death: undefined });
        onClose();
        return;
      }
      const cleanCause = cause.trim();
      const cleanSummary = summary.trim();
      const parsedAge = manualAgeText.trim()
        ? Number.parseInt(manualAgeText.trim(), 10)
        : Number.NaN;
      const validAge =
        Number.isFinite(parsedAge) && parsedAge >= 0 && parsedAge <= 200
          ? parsedAge
          : undefined;

      const nextDeath =
        structuredDate ||
        structuredPlace ||
        cleanCause ||
        cleanSummary ||
        validAge !== undefined ||
        burialDate ||
        burialPlace
          ? {
              ...(structuredDate ? { structuredDate } : {}),
              ...(structuredPlace ? { structuredPlace } : {}),
              ...(cleanCause ? { cause: cleanCause } : {}),
              ...(cleanSummary ? { summary: cleanSummary } : {}),
              ...(validAge !== undefined ? { manualAge: validAge } : {}),
              ...(burialDate ? { structuredBurialDate: burialDate } : {}),
              ...(burialPlace ? { structuredBurialPlace: burialPlace } : {}),
            }
          : undefined;

      // 清空去世日期/地点时保持已故状态，不自动翻回在世（ADR-0035）
      onSave({ status: 'deceased', death: nextDeath });
      onClose();
      return;
    }

    if (field === 'burial') {
      const prevDeath = person.death ?? {};
      const nextDeath =
        prevDeath.structuredDate ||
        prevDeath.structuredPlace ||
        prevDeath.cause ||
        prevDeath.summary ||
        typeof prevDeath.manualAge === 'number' ||
        burialDate ||
        burialPlace
          ? {
              ...prevDeath,
              structuredBurialDate: burialDate ?? undefined,
              structuredBurialPlace: burialPlace ?? undefined,
            }
          : undefined;
      onSave({ status: 'deceased', death: nextDeath });
      onClose();
    }
  };

  const labelClass = 'block text-[13px] font-medium text-foreground mb-1.5';
  const modalSize =
    field === 'birth' || field === 'death' || field === 'burial' ? 'xl' : 'lg';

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
                    placeholder="如：陈"
                  />
                </div>
                <div className="min-w-0">
                  <label htmlFor={givenNameInputId} className={labelClass}>
                    名字 <span className="text-destructive ml-0.5">*</span>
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
                    placeholder="请输入名字"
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
                    placeholder="如：Chen"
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
                    placeholder="如：Wenzhao"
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
                <BlueRadioOption
                  name="vital-edit-gender"
                  value="male"
                  checked={gender === 'male'}
                  label="男"
                  onChange={() => setGender('male')}
                />
                <BlueRadioOption
                  name="vital-edit-gender"
                  value="female"
                  checked={gender === 'female'}
                  label="女"
                  onChange={() => setGender('female')}
                />
                <BlueRadioOption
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
                    placeholder="如 1890-05-12，或点右侧选择"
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
                    placeholder="输入省市区县或原始地名，或点右侧选择"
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
                  placeholder="补充生辰八字、旧谱记述等（留空可清空）"
                  className="min-h-[84px] leading-relaxed"
                />
              </div>
            </>
          )}

          {field === 'death' && (
            <>
              <div>
                <div className={labelClass}>在世状态</div>
                <div
                  role="radiogroup"
                  aria-label="在世状态"
                  className="flex flex-wrap items-center gap-4 pt-0.5"
                >
                  <BlueRadioOption
                    name="vital-edit-status"
                    value="living"
                    checked={status === 'living'}
                    label="在世"
                    onChange={() => setStatus('living')}
                  />
                  <BlueRadioOption
                    name="vital-edit-status"
                    value="deceased"
                    checked={status === 'deceased'}
                    label="已故"
                    onChange={() => setStatus('deceased')}
                  />
                </div>
              </div>

              {status === 'deceased' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                    <div className="sm:col-span-5">
                      <label htmlFor={dateInputId} className={labelClass}>
                        去世日期
                      </label>
                      <DateInput
                        id={dateInputId}
                        label="去世日期"
                        value={structuredDate}
                        onChange={setStructuredDate}
                        enableTime
                        enableOriginal
                        placeholder="如 1962-08-15，或点右侧选择"
                      />
                    </div>
                    <div className="sm:col-span-7">
                      <label htmlFor={placeInputId} className={labelClass}>
                        去世地点
                      </label>
                      <PlaceInput
                        id={placeInputId}
                        label="去世地点"
                        value={structuredPlace}
                        onChange={setStructuredPlace}
                        clanPersons={allPersons}
                        placeholder="输入省市区县或原始地名，或点右侧选择"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                    <div className="sm:col-span-8">
                      <label htmlFor={causeInputId} className={labelClass}>
                        死因
                      </label>
                      <Input
                        id={causeInputId}
                        value={cause}
                        onChange={(e) => setCause(e.target.value)}
                        maxLength={500}
                        placeholder="如：寿终、病逝（选填）"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label htmlFor={manualAgeInputId} className={labelClass}>
                        手填享年（岁）
                      </label>
                      <Input
                        id={manualAgeInputId}
                        type="number"
                        min={0}
                        max={200}
                        value={manualAgeText}
                        onChange={(e) => setManualAgeText(e.target.value)}
                        placeholder="自动计算或手填"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 pt-1 border-t border-border/60">
                    <div className="sm:col-span-5">
                      <label htmlFor={burialDateInputId} className={labelClass}>
                        安葬日期
                      </label>
                      <DateInput
                        id={burialDateInputId}
                        label="安葬日期"
                        value={burialDate}
                        onChange={setBurialDate}
                        enableTime
                        enableOriginal
                        placeholder="选填安葬日期"
                      />
                    </div>
                    <div className="sm:col-span-7">
                      <label htmlFor={burialPlaceInputId} className={labelClass}>
                        安葬地点（墓葬/山向）
                      </label>
                      <PlaceInput
                        id={burialPlaceInputId}
                        label="安葬地点"
                        value={burialPlace}
                        onChange={setBurialPlace}
                        clanPersons={allPersons}
                        placeholder="输入安葬地、山向或墓园"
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
                      placeholder="补充卒葬记述（清空日期/地点不会自动改回在世）"
                      className="min-h-[84px] leading-relaxed"
                    />
                  </div>
                </>
              )}
            </>
          )}

          {field === 'burial' && (
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-5">
                <label htmlFor={burialDateInputId} className={labelClass}>
                  安葬日期
                </label>
                <DateInput
                  id={burialDateInputId}
                  label="安葬日期"
                  value={burialDate}
                  onChange={setBurialDate}
                  enableTime
                  enableOriginal
                  placeholder="选填安葬日期"
                />
              </div>
              <div className="sm:col-span-7">
                <label htmlFor={burialPlaceInputId} className={labelClass}>
                  安葬地点（墓葬/山向）
                </label>
                <PlaceInput
                  id={burialPlaceInputId}
                  label="安葬地点"
                  value={burialPlace}
                  onChange={setBurialPlace}
                  clanPersons={allPersons}
                  placeholder="输入安葬地、山向或墓园"
                />
              </div>
            </div>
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
