import type { PersonDto } from '../api';

/**
 * Create a canonical starter progenitor PersonDto for a newly created lineage chart.
 */
export function createStarterProgenitorForChart(
  chartId: string,
  chartName?: string,
  surname?: string,
  progenitor?: string,
): PersonDto[] {
  const cleanSurname = surname?.trim() || null;
  const cleanProgenitor = progenitor?.trim();

  // [世谱]系图 同时兼容存量「世系图」与统一后的「谱系图」命名
  const givenOrBase =
    cleanProgenitor ||
    (cleanSurname
      ? `${cleanSurname}始祖`
      : chartName?.replace(/[世谱]系图|图系|世次/g, '').trim() || '始祖');

  const displayName =
    cleanSurname && !givenOrBase.startsWith(cleanSurname)
      ? `${cleanSurname}${givenOrBase}`
      : givenOrBase;

  const now = new Date().toISOString();

  return [
    {
      id: `${chartId}-root-1`,
      projectId: 'local-preview',
      lineageId: chartId,
      displayName,
      sex: 'male',
      surname: cleanSurname,
      birthYear: null,
      deathYear: null,
      isLiving: false,
      generationWord: null,
      relationTitle: '始祖',
      biography: `「${chartName || '新建谱系图'}」开基始祖，可点击节点上方或右侧档案面板继续添录配偶、子嗣与生平传记。`,
      notes: null,
      avatarKey: null,
      avatarAssetId: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
    },
  ];
}
