import React, { useEffect, useId, useState } from 'react';
import { ChevronDown, ChevronUp, Trash2 } from 'lucide-react';
import type { PersonAddressKind, VisibilityLevel } from '@yunpu/shared';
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
import { ADDRESS_KIND_LABELS } from './PersonAddressesSection';
import { VisibilityPicker } from './VisibilityControls';

const ADDRESS_KIND_OPTIONS = Object.entries(ADDRESS_KIND_LABELS) as Array<
  [PersonAddressKind, string]
>;

export type AddressModalContext =
  | { mode: 'create' }
  | { mode: 'edit'; address: PersonAddressDto };

interface PersonAddressModalProps {
  context: AddressModalContext | null;
  personDisplayName: string;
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
  personDisplayName,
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
  const [visibility, setVisibility] = useState<VisibilityLevel>('editors_only');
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
      setVisibility('editors_only');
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
      setVisibility(a.visibility);
      setValidFrom((a.validFrom as GenealogyDate | null) ?? null);
      setValidTo((a.validTo as GenealogyDate | null) ?? null);
      setPeriodOpen(Boolean(a.validFrom || a.validTo));
    }
  }, [context]);

  if (!context) return null;

  const handleKindChange = (nextKind: PersonAddressKind) => {
    setKind(nextKind);
    if (context.mode === 'create') {
      setVisibility(nextKind === 'ancestral' ? 'clan' : 'editors_only');
    }
  };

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
          visibility,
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
          visibility,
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

  const labelClass = 'block text-[13px] font-medium text-foreground/90 mb-1.5';
  const inputClass =
    'w-full h-9 rounded-md border border-border bg-card px-3 text-[13.5px] text-foreground placeholder:text-placeholder focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

  return (
    <ModalShell
      open={Boolean(context)}
      onClose={onClose}
      size="xl"
      zIndexClass="z-[96]"
      ariaLabelledBy={titleId}
    >
      <ModalHeader
        titleId={titleId}
        title={context.mode === 'create' ? '添加地址记录' : '编辑地址记录'}
        subtitle={`人物：${personDisplayName}`}
        onClose={onClose}
      />

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="flex flex-col flex-1 min-h-0"
      >
        <ModalBody className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor={kindId} className={labelClass}>
                地址类型
              </label>
              <Select
                id={kindId}
                value={kind}
                onChange={(e) =>
                  handleKindChange(e.target.value as PersonAddressKind)
                }
              >
                {ADDRESS_KIND_OPTIONS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <span className={labelClass}>可见范围</span>
              <VisibilityPicker value={visibility} onChange={setVisibility} />
            </div>
          </div>

          <div>
            <label htmlFor={placeId} className={labelClass}>
              省市区 / 历史地名
            </label>
            <PlaceInput id={placeId} value={place} onChange={setPlace} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor={streetId} className={labelClass}>
                详细街道 / 村落门牌
              </label>
              <input
                id={streetId}
                type="text"
                maxLength={300}
                placeholder="如：东坡镇纱縠行 12 号"
                value={streetLine}
                onChange={(e) => setStreetLine(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor={postalId} className={labelClass}>
                邮政编码
              </label>
              <input
                id={postalId}
                type="text"
                maxLength={32}
                placeholder="可选"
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
            <span>设为该类型的默认主地址</span>
          </label>

          {/* 居住起止时间折叠区 */}
          <div className="border-t border-border/70 pt-3">
            <button
              type="button"
              aria-expanded={periodOpen}
              onClick={() => setPeriodOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            >
              <span>起止时间（可选）</span>
              {periodOpen ? (
                <ChevronUp size={14} aria-hidden="true" />
              ) : (
                <ChevronDown size={14} aria-hidden="true" />
              )}
            </button>

            {periodOpen && (
              <div className="mt-3 space-y-3">
                <div>
                  <span className="block text-[12px] text-muted-foreground mb-1">
                    起始时间
                  </span>
                  <DateInput value={validFrom} onChange={setValidFrom} />
                </div>
                <div>
                  <span className="block text-[12px] text-muted-foreground mb-1">
                    结束时间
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
                  <span>删除地址</span>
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
              {saving ? '保存中...' : '保存地址'}
            </Button>
          </div>
        </ModalFooter>
      </form>
    </ModalShell>
  );
};
