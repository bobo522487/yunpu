export type FamilyIconProject = {
  id?: string | null;
  name?: string | null;
  surname?: string | null;
  iconKey?: string | null;
};

export function resolveFamilySealChar(
  project?: Pick<FamilyIconProject, 'surname' | 'name'> | null,
): string {
  const candidate = project?.surname?.trim() || project?.name?.trim() || '';
  return Array.from(candidate)[0] || '谱';
}

export function resolveFamilyIconUrl(
  projectId?: string | null,
  iconKey?: string | null,
): string | null {
  const trimmedKey = iconKey?.trim();
  if (!trimmedKey) return null;
  if (
    trimmedKey.startsWith('/api/') ||
    trimmedKey.startsWith('blob:') ||
    trimmedKey.startsWith('data:')
  ) {
    return trimmedKey;
  }
  const trimmedProjectId = projectId?.trim();
  if (!trimmedProjectId) return null;
  return `/api/v1/projects/${trimmedProjectId}/media/${encodeURIComponent(trimmedKey)}`;
}
