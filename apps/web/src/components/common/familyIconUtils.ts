import type { BookLayoutConfig } from '@/features/books/types';
import type { ProjectRecord } from '@/features/dashboard/api';

export type FamilyIconProject = {
  id?: string | null;
  name?: string | null;
  surname?: string | null;
  hallName?: string | null;
  junwang?: string | null;
  ancestor?: string | null;
  iconKey?: string | null;
  defaultLayoutConfig?: Partial<BookLayoutConfig> | null;
  latestBookCover?: ProjectRecord['latestBookCover'];
};

export function resolveFamilySealChar(
  project?: Pick<FamilyIconProject, 'surname' | 'name'> | null,
): string {
  const candidate = project?.surname?.trim() || project?.name?.trim() || '';
  return Array.from(candidate)[0] || '谱';
}

/**
 * 判断是否应渲染家族封面微缩图（存在有效家族名称或家族 ID 时展示封面缩略图，
 * 无家族时回退默认朱砂印章图标，ADR-0156）。
 */
export function hasFamilyCoverThumbnail(
  project?: FamilyIconProject | null,
): project is FamilyIconProject & { name: string } {
  return Boolean(project && (project.id?.trim() || project.name?.trim()));
}
