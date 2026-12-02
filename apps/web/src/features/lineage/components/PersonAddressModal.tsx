import React, { useEffect, useId, useState } from 'react';
import { ChevronDown, ChevronUp, Trash2 } from 'lucide-react';
import type { PersonAddressKind } from '@yunpu/shared';
import { Button } from '@/components/ui/button';
import {
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalShell,
} from '@/components/ui/modal';
import { NativeSelect as Select } from '@/components/ui/native-select';
import { DateInput, type GenealogyDate } from '../../date-input';
import { PlaceInput, type GenealogyPlace } from '../../place-input';
import type {
  CreatePersonAddressInput,
  PersonAddressDto,
  UpdatePersonAddressInput,
} from '../api';

export const ADDRESS_KIND_LABELS: Record<PersonAddressKind, string> = {
  ancestral: '祖籍地',
  current: '现居地',
  hukou: '户籍地',
  mailing: '通讯地址',
  work: '工作地址',
  other: '其他地址',
};

const ADDRESS_KIND_OPTIONS = Object.entries(ADDRESS_KIND_LABELS) as Array<
  [PersonAddressKind, string]
>;

export type AddressModalContext =
  | { mode: 'create' }
  | { mode: 'edit'; address: PersonAddressDto };

interface PersonAddressModalProps {
  context: AddressModalContext | null;
  onClose: () => void;
  onCreate: (payload: CreatePersonAddressInput) => Promise<unknown>;
  onUpdate: (
    addressId: string,
    payload: UpdatePersonAddressInput,
  ) => Promise<unknown>;
  onDelete: (addressId: string) => Promise<unknown>;
}

export const PersonAddressModal: React.FC<PersonAddressModalProps> = ({
  context,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
}) => {
  const titleId = useId();
  const kindId = useId();
  const placeId = useId();
  const streetId = useId();
  const postalId = useId();

  const [kind, setKind] = useState<PersonAddressKind>('current');
  const [place, setPlace] = useState<GenealogyPlace | null>(null);
  const [streetLine, setStreetLine] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [isPrimary, setIsPrimary] = useState(false);
  const [validFrom, setValidFrom] = useState<GenealogyDate | null>(null);
  const [validTo, setValidTo] = useState<GenealogyDate | null>(null);
  const [periodOpen, setPeriodOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!context) return;
    setSaving(false);
    setConfirmDelete(false);
    if (context.mode === 'create') {
      setKind('current');
      setPlace(null);
      setStreetLine('');
      setPostalCode('');
      setIsPrimary(false);
      setValidFrom(null);
      setValidTo(null);
      setPeriodOpen(false);
    } else {
      const a = context.address;
      setKind(a.kind);
      setPlace(a.place ?? null);
      setStreetLine(a.streetLine ?? '');
      setPostalCode(a.postalCode ?? '');
      setIsPrimary(a.isPrimary);
      setValidFrom((a.validFrom as GenealogyDate | null) ?? null);
      setValidTo((a.validTo as GenealogyDate | null) ?? null);
      setPeriodOpen(Boolean(a.validFrom || a.validTo));
    }
  }, [context]);

  if (!context) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!place && !streetLine.trim()) return;
    setSaving(true);
    try {
      if (context.mode === 'create') {
        await onCreate({
          kind,
          place,
          streetLine: streetLine.trim() || undefined,
          postalCode: postalCode.trim() || undefined,
          isPrimary,
          validFrom: validFrom as CreatePersonAddressInput['validFrom'],
          validTo: validTo as CreatePersonAddressInput['validTo'],
        });
      } else {
        await onUpdate(context.address.id, {
          kind,
          place,
          streetLine: streetLine.trim() || null,
          postalCode: postalCode.trim() || null,
          isPrimary,
          validFrom: validFrom as UpdatePersonAddressInput['validFrom'],
          validTo: validTo as UpdatePersonAddressInput['validTo'],
        });
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (context.mode !== 'edit') return;
    setSaving(true);
    try {
      await onDelete(context.address.id);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const labelClass = 'block text-[12.5px] font-medium text-muted-foreground mb-1';
  const inputClass =
    'w-full h-9 rounded-md border border-border bg-card px-3 text-[13px] text-foreground placeholder:text-placeholder focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

  return (
    <ModalShell
      open={Boolean(context)}
      onClose={onClose}
      size="lg"
      zIndexClass="z-[96]"
      ariaLabelledBy={titleId}
    >
      <ModalHeader
        titleId={titleId}
        title={context.mode === 'create' ? '新增地址' : '编辑地址'}
        onClose={onClose}
      />

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="flex flex-col flex-1 min-h-0"
      >
        <ModalBody className="space-y-3.5">
          <div>
            <label htmlFor={kindId} className={labelClass}>
              类型
            </label>
            <Select
              id={kindId}
              value={kind}
              onChange={(e) => setKind(e.target.value as PersonAddressKind)}
            >
              {ADDRESS_KIND_OPTIONS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <label htmlFor={placeId} className={labelClass}>
              地区
            </label>
            <PlaceInput id={placeId} value={place} onChange={setPlace} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor={streetId} className={labelClass}>
                详细地址
              </label>
              <input
                id={streetId}
                type="text"
                maxLength={300}
                value={streetLine}
                onChange={(e) => setStreetLine(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor={postalId} className={labelClass}>
                邮编
              </label>
              <input
                id={postalId}
                type="text"
                maxLength={32}
                value={postalCode}
                onChange={(e) => setPostalCode(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-[13px] text-foreground cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isPrimary}
              onChange={(e) => setIsPrimary(e.target.checked)}
              className="rounded border-border"
            />
            <span>设为主地址</span>
          </label>

          <div className="pt-1">
            <button
              type="button"
              aria-expanded={periodOpen}
              onClick={() => setPeriodOpen((v) => !v)}
              className="inline-flex items-center gap-1 text-[12px] text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <span>起止时间</span>
              {periodOpen ? (
                <ChevronUp size={13} aria-hidden="true" />
              ) : (
                <ChevronDown size={13} aria-hidden="true" />
              )}
            </button>

            {periodOpen && (
              <div className="mt-2.5 space-y-2.5">
                <div>
                  <span className="block text-[12px] text-muted-foreground mb-1">
                    起始
                  </span>
                  <DateInput value={validFrom} onChange={setValidFrom} />
                </div>
                <div>
                  <span className="block text-[12px] text-muted-foreground mb-1">
                    结束
                  </span>
                  <DateInput value={validTo} onChange={setValidTo} />
                </div>
              </div>
            )}
          </div>
        </ModalBody>

        <ModalFooter className="justify-between">
          <div>
            {context.mode === 'edit' && (
              confirmDelete ? (
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    disabled={saving}
                    onClick={() => void handleDelete()}
                  >
                    确认删除
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setConfirmDelete(false)}
                  >
                    取消
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirmDelete(true)}
                  className="text-destructive hover:text-destructive hover:bg-destructive/10"
                >
                  <Trash2 size={14} aria-hidden="true" />
                  <span>删除</span>
                </Button>
              )
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              取消
            </Button>
            <Button
              type="submit"
              disabled={saving || (!place && !streetLine.trim())}
            >
              保存
            </Button>
          </div>
        </ModalFooter>
      </form>
    </ModalShell>
  );
};
