import { buildSealText } from '@/features/books/domain/bookCover';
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

/**
 * 复用封面印章推导规则（buildSealText）：
 * 优先取家族堂号，其次取最新谱书封面堂号；无堂号时统一回退封面默认四字印章「宗谱珍藏」。
 */
export function resolveFamilySealText(
  project?: Pick<FamilyIconProject, 'hallName' | 'latestBookCover'> | null,
): string {
  const hallName =
    project?.hallName?.trim() ||
    project?.latestBookCover?.hallName?.trim() ||
    '';
  return buildSealText(hallName);
}
