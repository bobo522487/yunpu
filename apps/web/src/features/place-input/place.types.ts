import type { GenealogyPlaceInput } from '@yunpu/shared';

export type GenealogyPlace = GenealogyPlaceInput;

export type PlaceAdminLevel = 'country' | 'province' | 'city' | 'district';

export interface ClanPlaceStat {
  label: string;
  count: number;
  structuredPlace?: GenealogyPlace | null;
}

export interface PlaceSuggestionItem {
  id: string;
  kind: 'clan' | 'region' | 'phrase';
  primaryLabel: string;
  displayName?: string;
  parentPath?: string;
  level?: PlaceAdminLevel;
  abolished?: boolean;
  metaLabel: string;
  value: GenealogyPlace;
}
