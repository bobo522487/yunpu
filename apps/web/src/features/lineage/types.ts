import type { PersonEventType, VisibilityLevel } from '@yunpu/shared';

export type RelationKind =
  | '生子'
  | '抚子'
  | '养子'
  | '继子'
  | '赘子'
  | '义子'
  | '出继'
  | '出嗣'
  | '承嗣'
  | '出祧'
  | '兼祧'
  | '出绍'
  | '过继'
  | '承继'
  | '奉祀'
  | '无(断代)'
  | '生女'
  | '继女'
  | '养女'
  | string;

export interface PersonRomanizedName {
  surname?: string;
  name?: string;
  suffix?: string;
}

export type PersonAliasType =
  | '字'
  | '号'
  | '曾用名'
  | '乳名'
  | '谱名'
  | '谥号'
  | '其他';

export interface PersonAliasRecord {
  id: string;
  type?: PersonAliasType | string;
  surname?: string;
  name: string;
  romanizedName?: PersonRomanizedName;
}

export type { PersonEventType, VisibilityLevel };

export type PersonGender = 'male' | 'female' | 'unknown';

export type PersonStatus = 'living' | 'deceased';

export type LineageViewMode = 'tree' | 'biography' | 'grid' | 'table';

export type DrawerLayoutMode = 'narrow' | 'wide';

export interface BiographyPreviewPreferences {
  showBirth: boolean;
  showBirthDetail: boolean;
  showLife: boolean;
  showDeath: boolean;
  showDeathDetail: boolean;
  showBiography: boolean;
  showChildren: boolean;
  showRemarks: boolean;
  showPrivateInfo: boolean;
}
