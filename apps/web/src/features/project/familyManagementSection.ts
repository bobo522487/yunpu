export type FamilyManagementSection =
  | 'info'
  | 'collaborators'
  | 'clan'
  | 'danger';

export interface FamilyManagementSearch {
  section?: FamilyManagementSection;
}

export const DEFAULT_FAMILY_MANAGEMENT_SECTION: FamilyManagementSection = 'info';

export function parseFamilyManagementSection(
  raw: unknown,
): FamilyManagementSection {
  if (
    raw === 'info' ||
    raw === 'collaborators' ||
    raw === 'clan' ||
    raw === 'danger'
  ) {
    return raw;
  }
  return DEFAULT_FAMILY_MANAGEMENT_SECTION;
}

export function parseFamilyManagementSearch(
  search: Record<string, unknown>,
): FamilyManagementSearch {
  const section = parseFamilyManagementSection(search.section);
  return section === DEFAULT_FAMILY_MANAGEMENT_SECTION ? {} : { section };
}

export function resolveVisibleFamilyManagementSection(
  section: FamilyManagementSection,
  canDeleteProject: boolean,
): FamilyManagementSection {
  if (section === 'danger' && !canDeleteProject) {
    return DEFAULT_FAMILY_MANAGEMENT_SECTION;
  }
  return section;
}
