import type { BookBiographyItemConfig } from '@yunpu/shared';
import type { ResolvedBiographyTemplate } from '../../lineage/domain/biographyTemplate';

export type BiographyColumnRole =
  | 'maleMember'
  | 'femaleMember'
  | 'maleSpouse'
  | 'femaleSpouse';

export const FOUR_ROLE_TABS: ReadonlyArray<{
  role: BiographyColumnRole;
  label: string;
}> = [
  { role: 'maleMember', label: '男性族人' },
  { role: 'femaleMember', label: '女性族人' },
  { role: 'maleSpouse', label: '男性配偶' },
  { role: 'femaleSpouse', label: '女性配偶' },
];

export function cloneItem(
  item: BookBiographyItemConfig,
): BookBiographyItemConfig {
  return {
    ...item,
    format: item.format ? { ...item.format } : undefined,
  };
}

/**
 * 将历史未分性别或已有四栏的模板规范化为四栏并排草稿。
 */
export function normalizeFourColumnDraft(
  tpl: ResolvedBiographyTemplate,
): ResolvedBiographyTemplate {
  const maleMember = (
    tpl.maleMember.length > 0 ? tpl.maleMember : tpl.member
  ).map(cloneItem);
  const femaleMember = (
    tpl.femaleMember.length > 0 ? tpl.femaleMember : tpl.member
  ).map(cloneItem);
  const maleSpouse = (
    tpl.maleSpouse.length > 0 ? tpl.maleSpouse : tpl.spouse
  ).map(cloneItem);
  const femaleSpouse = (
    tpl.femaleSpouse.length > 0 ? tpl.femaleSpouse : tpl.spouse
  ).map(cloneItem);

  return {
    splitByGender: true,
    overrideManualBiography: tpl.overrideManualBiography,
    customized: tpl.customized,
    member: maleMember.map(cloneItem),
    spouse: maleSpouse.map(cloneItem),
    maleMember,
    femaleMember,
    maleSpouse,
    femaleSpouse,
  };
}
