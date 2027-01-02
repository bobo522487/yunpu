import { BOOK_STYLE_PRESET_IDS, type BookStylePresetId } from '@yunpu/shared';

export type FamilyManagementSection =
  | 'info'
  | 'style'
  | 'settings'
  | 'members'
  | 'requests'
  | 'announcements'
  | 'stats'
  | 'danger';

export type RequestsWorkbenchTab = 'pending' | 'invites' | 'bindings';

export type GenerationSettingsFocus =
  | 'general'
  | 'cover'
  | 'cover_inside'
  | 'title_page'
  | 'copyright'
  | 'toc'
  | 'index'
  | 'lineage_tree'
  | 'lineage_table'
  | 'back_cover_inside'
  | 'back_cover';

export const GENERATION_SETTINGS_FOCUS_LIST: readonly GenerationSettingsFocus[] =
  [
    'general',
    'cover',
    'cover_inside',
    'title_page',
    'copyright',
    'toc',
    'index',
    'lineage_tree',
    'lineage_table',
    'back_cover_inside',
    'back_cover',
  ] as const;

export const GENERATION_SETTINGS_FOCUS_ITEMS: ReadonlyArray<{
  key: GenerationSettingsFocus;
  label: string;
}> = [
  { key: 'general', label: '全局' },
  { key: 'cover', label: '封面-封一' },
  { key: 'cover_inside', label: '封面-封二' },
  { key: 'title_page', label: '扉页-正面' },
  { key: 'copyright', label: '扉页-反面' },
  { key: 'toc', label: '目录' },
  { key: 'index', label: '检索表' },
  { key: 'lineage_tree', label: '世系图' },
  { key: 'lineage_table', label: '世系表' },
  { key: 'back_cover_inside', label: '封底-封三' },
  { key: 'back_cover', label: '封底-封四' },
];

export interface FamilyManagementSearch {
  section?: FamilyManagementSection;
  preset?: BookStylePresetId;
  focus?: GenerationSettingsFocus;
  tab?: RequestsWorkbenchTab;
}

export const DEFAULT_FAMILY_MANAGEMENT_SECTION: FamilyManagementSection = 'info';
export const DEFAULT_REQUESTS_TAB: RequestsWorkbenchTab = 'pending';
export const DEFAULT_GENERATION_FOCUS: GenerationSettingsFocus = 'general';

export function isWideFamilyManagementSection(
  section: FamilyManagementSection,
): boolean {
  return section !== 'danger';
}

export function parseRequestsWorkbenchTab(raw: unknown): RequestsWorkbenchTab {
  if (raw === 'pending' || raw === 'invites' || raw === 'bindings') {
    return raw;
  }
  return DEFAULT_REQUESTS_TAB;
}

export function parseBookStylePresetId(
  raw: unknown,
): BookStylePresetId | undefined {
  if (
    typeof raw === 'string' &&
    (BOOK_STYLE_PRESET_IDS as readonly string[]).includes(raw)
  ) {
    return raw as BookStylePresetId;
  }
  return undefined;
}

export function parseGenerationSettingsFocus(
  raw: unknown,
): GenerationSettingsFocus | undefined {
  if (
    typeof raw === 'string' &&
    (GENERATION_SETTINGS_FOCUS_LIST as readonly string[]).includes(raw)
  ) {
    return raw as GenerationSettingsFocus;
  }
  if (raw === 'front_matter') {
    return 'cover';
  }
  if (raw === 'layout' || raw === 'style') {
    return 'general';
  }
  return undefined;
}

export function parseFamilyManagementSection(
  raw: unknown,
): FamilyManagementSection {
  if (raw === 'clan' || raw === 'clan-requests' || raw === 'clan-bindings' || raw === 'census') {
    return 'requests';
  }
  // 历史深链兼容：collaborators -> info；layout -> style（体例设置）；front_matter -> settings（生成设置）
  if (raw === 'collaborators') {
    return 'info';
  }
  if (raw === 'layout') {
    return 'style';
  }
  if (raw === 'front_matter') {
    return 'settings';
  }
  if (
    raw === 'info' ||
    raw === 'style' ||
    raw === 'settings' ||
    raw === 'members' ||
    raw === 'requests' ||
    raw === 'announcements' ||
    raw === 'stats' ||
    raw === 'danger'
  ) {
    return raw;
  }
  return DEFAULT_FAMILY_MANAGEMENT_SECTION;
}

export function parseFamilyManagementSearch(
  search: Record<string, unknown>,
): FamilyManagementSearch {
  const rawSection = search.section;
  const section = parseFamilyManagementSection(rawSection);
  const parsedFocus = parseGenerationSettingsFocus(search.focus);
  const parsedPreset = parseBookStylePresetId(search.preset);

  if (section === 'style') {
    return parsedPreset
      ? { section: 'style', preset: parsedPreset }
      : { section: 'style' };
  }

  if (section === 'settings') {
    const inferredFocus =
      rawSection === 'front_matter' ? 'cover' : parsedFocus;
    return inferredFocus
      ? { section: 'settings', focus: inferredFocus }
      : { section: 'settings' };
  }

  if (section === DEFAULT_FAMILY_MANAGEMENT_SECTION) {
    if (parsedFocus) {
      return { section: 'settings', focus: parsedFocus };
    }
    return {};
  }

  if (section === 'requests') {
    const inferredTab: RequestsWorkbenchTab =
      rawSection === 'clan-bindings'
        ? 'bindings'
        : rawSection === 'census'
          ? 'invites'
          : parseRequestsWorkbenchTab(search.tab);
    return inferredTab === DEFAULT_REQUESTS_TAB
      ? { section }
      : { section, tab: inferredTab };
  }
  return { section };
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
