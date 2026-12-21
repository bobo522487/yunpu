export type FamilyManagementSection =
  | 'info'
  | 'collaborators'
  | 'clan-requests'
  | 'clan-bindings'
  | 'announcements'
  | 'danger';

export interface FamilyManagementSearch {
  section?: FamilyManagementSection;
}

export const DEFAULT_FAMILY_MANAGEMENT_SECTION: FamilyManagementSection = 'info';

export function isClanManagementSection(
  section: FamilyManagementSection,
): boolean {
  return section === 'clan-requests' || section === 'clan-bindings';
}

export function parseFamilyManagementSection(
  raw: unknown,
): FamilyManagementSection {
  if (raw === 'clan') {
    return 'clan-requests';
  }
  if (
    raw === 'info' ||
    raw === 'collaborators' ||
    raw === 'clan-requests' ||
    raw === 'clan-bindings' ||
    raw === 'announcements' ||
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
  if ((section === 'danger' || section === 'announcements') && !canDeleteProject) {
    return DEFAULT_FAMILY_MANAGEMENT_SECTION;
  }
  return section;
}
