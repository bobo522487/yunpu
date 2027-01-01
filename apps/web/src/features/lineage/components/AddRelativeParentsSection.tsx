import React from 'react';
import { User } from 'lucide-react';
import { FormSelect } from '@/components/ui/form-select';
import { cn } from '../../../lib/utils';
import type { PersonDto } from '../api';
import {
  type AddRelativeContext,
  type ChildRelationCategory,
  type MotherOption,
  UNKNOWN_MOTHER_KEY,
} from '../domain/addRelativeForm';
import {
  getGenderAvatarToneClass,
  getGenderCardSurfaceClass,
} from '../utils/lineageTheme';
import { PORTRAIT_AVATAR_IMG_CLASS } from '../utils/portraitCropMath';
import {
  formatPersonLifespan,
  getPersonAvatarUrl,
} from '../utils/personDisplay';

interface AddRelativeParentsSectionProps {
  projectId?: string;
  context: AddRelativeContext;
  allPersons: PersonDto[];
  labelClass: string;
  fatherFieldId: string;
  motherFieldId: string;
  fatherRelationFieldId: string;
  motherRelationFieldId: string;
  fatherDisplayName: string;
  fatherRelationCategory: ChildRelationCategory;
  motherRelationCategory: ChildRelationCategory;
  motherOptions: MotherOption[];
  selectedMotherOption?: MotherOption;
  hasSpouseOptions: boolean;
  isMotherLocked: boolean;
  activeMotherDisplayName: string;
  childRelationOptions: Array<{ value: string; label: string }>;
  onChangeFatherRelation: (category: ChildRelationCategory) => void;
  onChangeMotherRelation: (category: ChildRelationCategory) => void;
  onSelectMotherKey: (key: string) => void;
}

export const AddRelativeParentsSection: React.FC<AddRelativeParentsSectionProps> = ({
  projectId,
  context,
  allPersons,
  labelClass,
  fatherFieldId,
  motherFieldId,
  fatherRelationFieldId,
  motherRelationFieldId,
  fatherDisplayName,
  fatherRelationCategory,
  motherRelationCategory,
  motherOptions,
  selectedMotherOption,
  hasSpouseOptions,
  isMotherLocked,
  activeMotherDisplayName,
  childRelationOptions,
  onChangeFatherRelation,
  onChangeMotherRelation,
  onSelectMotherKey,
}) => {
  const targetAvatarUrl = getPersonAvatarUrl(projectId, context.targetPerson);
  const isUnspecifiedSelected =
    !isMotherLocked &&
    (!selectedMotherOption?.id || Boolean(selectedMotherOption?.isUnspecified));
  const lockedMotherRecord =
    isMotherLocked && context.motherInfo?.motherId
      ? allPersons.find((p) => p.id === context.motherInfo?.motherId)
      : undefined;
  const motherAvatarUrl = isMotherLocked
    ? getPersonAvatarUrl(projectId, lockedMotherRecord)
    : selectedMotherOption?.avatarUrl;
  const motherLifespan = isMotherLocked
    ? lockedMotherRecord
      ? formatPersonLifespan(lockedMotherRecord)
      : ''
    : selectedMotherOption?.lifespan || '';

  return (
    <div className="pt-4 border-t border-border">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-stretch">
        {/* 左栏：父亲卡片 + 与父亲的关系 */}
        <div className="min-w-0 flex flex-col gap-3">
          <div>
            <span id={fatherFieldId} className={labelClass}>
              父亲
            </span>

            <div
              aria-labelledby={fatherFieldId}
              className={cn(
                'flex items-center gap-3 rounded-lg border px-3.5 py-2.5 min-h-[70px]',
                getGenderCardSurfaceClass('male'),
              )}
            >
              <div
                aria-hidden="true"
                className={cn(
                  'w-10 h-10 rounded-full overflow-hidden border flex items-center justify-center shrink-0 text-[13px] font-semibold',
                  getGenderAvatarToneClass('male'),
                )}
              >
                {targetAvatarUrl ? (
                  <img
                    src={targetAvatarUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    className={PORTRAIT_AVATAR_IMG_CLASS}
                  />
                ) : (
                  <span>{fatherDisplayName.slice(0, 1)}</span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-semibold text-foreground truncate">
                  {fatherDisplayName}
                </div>
                <div className="text-[12px] text-muted-foreground truncate font-mono tabular-nums mt-0.5">
                  {formatPersonLifespan(context.targetPerson)}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-auto">
            <label htmlFor={fatherRelationFieldId} className={labelClass}>
              与父亲的关系
            </label>
            <FormSelect
              id={fatherRelationFieldId}
              value={fatherRelationCategory}
              onValueChange={(val) =>
                onChangeFatherRelation(val as ChildRelationCategory)
              }
              options={childRelationOptions}
            />
          </div>
        </div>

        {/* 右栏：母亲卡片 + 与母亲的关系（未添加配偶或暂不指定时直接挂父亲，不自动创建不详母亲） */}
        <div className="min-w-0 flex flex-col gap-3">
          <div>
            {isMotherLocked || !hasSpouseOptions ? (
              <span id={motherFieldId} className={labelClass}>
                母亲
              </span>
            ) : (
              <label htmlFor={motherFieldId} className={labelClass}>
                母亲
              </label>
            )}

            <div
              aria-labelledby={
                isMotherLocked || !hasSpouseOptions ? motherFieldId : undefined
              }
              className={cn(
                'flex items-center gap-3 rounded-lg border px-3.5 py-2.5 min-h-[70px]',
                getGenderCardSurfaceClass(
                  isUnspecifiedSelected ? 'unknown' : 'female',
                ),
              )}
            >
              <div
                aria-hidden="true"
                className={cn(
                  'w-10 h-10 rounded-full overflow-hidden border flex items-center justify-center shrink-0 text-[13px] font-semibold',
                  isUnspecifiedSelected
                    ? 'border-border bg-card text-muted-foreground'
                    : getGenderAvatarToneClass('female'),
                )}
              >
                {motherAvatarUrl ? (
                  <img
                    src={motherAvatarUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    className={PORTRAIT_AVATAR_IMG_CLASS}
                  />
                ) : isUnspecifiedSelected ? (
                  <User size={16} strokeWidth={2} />
                ) : (
                  <span>{activeMotherDisplayName.slice(0, 1)}</span>
                )}
              </div>

              <div className="min-w-0 flex-1">
                {isMotherLocked ? (
                  <>
                    <div className="text-[14px] font-semibold text-foreground truncate">
                      {activeMotherDisplayName}
                    </div>
                    {motherLifespan && (
                      <div className="text-[12px] text-muted-foreground truncate font-mono tabular-nums mt-0.5">
                        {motherLifespan}
                      </div>
                    )}
                  </>
                ) : !hasSpouseOptions ? (
                  <>
                    <div className="text-[14px] font-semibold text-foreground truncate">
                      暂未添加配偶
                    </div>
                    <div className="text-[12px] text-muted-foreground mt-0.5">
                      将直接关联至父亲节点
                    </div>
                  </>
                ) : (
                  <>
                    <FormSelect
                      id={motherFieldId}
                      size="sm"
                      layout="list"
                      value={selectedMotherOption?.key || UNKNOWN_MOTHER_KEY}
                      onValueChange={onSelectMotherKey}
                      className={cn(
                        '-mx-1.5 px-1.5 border-transparent bg-transparent shadow-none text-[14px] font-semibold text-foreground',
                        isUnspecifiedSelected
                          ? 'hover:bg-[var(--surface-hover)/0.65]'
                          : 'hover:bg-lineage-female/[0.09] dark:hover:bg-lineage-female/[0.15]',
                      )}
                      options={motherOptions.map((opt) => ({
                        value: opt.key,
                        label: opt.name,
                      }))}
                    />
                    {motherLifespan && (
                      <div className="text-[12px] text-muted-foreground truncate font-mono tabular-nums mt-1">
                        {motherLifespan}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>

          {!isUnspecifiedSelected ? (
            <div className="mt-auto">
              <label htmlFor={motherRelationFieldId} className={labelClass}>
                与母亲的关系
              </label>
              <FormSelect
                id={motherRelationFieldId}
                value={motherRelationCategory}
                onValueChange={(val) =>
                  onChangeMotherRelation(val as ChildRelationCategory)
                }
                options={childRelationOptions}
              />
            </div>
          ) : (
            <div className="mt-auto rounded-md border border-dashed border-border/80 bg-[var(--surface-subtle)] px-3 py-2 text-[12px] text-muted-foreground">
              仅关联父亲节点，不会自动创建母亲节点
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
