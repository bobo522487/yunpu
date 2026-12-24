export type FamilyHomeRouteTarget =
  | '/projects/$projectId/lineage'
  | '/projects/$projectId/articles'
  | '/projects/$projectId/books'
  | '/projects/$projectId/census';

export type FamilyProgressStage =
  | 'empty_family'
  | 'ready_for_book'
  | 'ready_to_publish'
  | 'viewer';

export interface FamilyProgressAction {
  label: string;
  to: FamilyHomeRouteTarget;
  hint?: string;
}

export interface FamilyProgressStep {
  id: 'lineage' | 'articles' | 'books';
  stepNo: 1 | 2 | 3;
  title: string;
  summary: string;
  done: boolean;
  to: FamilyHomeRouteTarget;
}

export interface FamilyProgressInput {
  personCount: number;
  lineageCount: number;
  articleCount: number;
  bookCount: number;
  pendingCensusCount?: number;
  canWrite: boolean;
}

export interface FamilyProgressModel {
  stage: FamilyProgressStage;
  steps: readonly FamilyProgressStep[];
  completedSteps: number;
  totalSteps: 3;
  percent: number;
  badgeText: string;
  headline: string;
  description: string;
  primaryAction: FamilyProgressAction;
  secondaryAction: FamilyProgressAction | null;
}

/**
 * 纯领域推导函数：将家族实时统计转化为普通人一看就懂的「3 步进度 + 唯一推荐下一步」（ADR-0174）。
 */
export function deriveFamilyProgress(
  input: FamilyProgressInput,
): FamilyProgressModel {
  const personCount = Math.max(0, input.personCount || 0);
  const lineageCount = Math.max(0, input.lineageCount || 0);
  const articleCount = Math.max(0, input.articleCount || 0);
  const bookCount = Math.max(0, input.bookCount || 0);
  const pendingCensusCount = Math.max(0, input.pendingCensusCount || 0);

  const hasPersons = personCount > 0;
  const hasArticles = articleCount > 0;
  const hasBooks = bookCount > 0;

  const steps: readonly FamilyProgressStep[] = [
    {
      id: 'lineage',
      stepNo: 1,
      title: '录族人',
      summary: hasPersons ? `已录 ${personCount} 位族人` : '先添始祖或发采丁码',
      done: hasPersons,
      to: '/projects/$projectId/lineage',
    },
    {
      id: 'articles',
      stepNo: 2,
      title: '写谱文',
      summary: hasArticles ? `已写 ${articleCount} 篇谱文` : '可选：序言、家训、源流',
      done: hasArticles,
      to: '/projects/$projectId/articles',
    },
    {
      id: 'books',
      stepNo: 3,
      title: '编成书',
      summary: hasBooks ? `已有 ${bookCount} 本谱书` : '一键排版并发布给族人',
      done: hasBooks,
      to: '/projects/$projectId/books',
    },
  ];

  const completedSteps = steps.filter((s) => s.done).length;
  const percent = Math.round((completedSteps / 3) * 100);

  if (!input.canWrite) {
    return {
      stage: 'viewer',
      steps,
      completedSteps,
      totalSteps: 3,
      percent,
      badgeText: hasBooks ? '可在线翻阅' : '族人阅览模式',
      headline: hasBooks
        ? '家族谱书已就绪，点击即可翻阅'
        : '欢迎来到家族空间，先看看家族世系',
      description: hasBooks
        ? `当前家族已收录 ${personCount} 位族人、${bookCount} 本谱书，可直接在线翻阅已发布版本。`
        : `当前家族已收录 ${personCount} 位族人、${lineageCount} 条支系，您可以先查看家族世系脉络。`,
      primaryAction: hasBooks
        ? {
            label: '翻阅家族谱书',
            to: '/projects/$projectId/books',
          }
        : {
            label: '查看家族世系',
            to: '/projects/$projectId/lineage',
          },
      secondaryAction: hasBooks
        ? {
            label: '查看家族世系',
            to: '/projects/$projectId/lineage',
          }
        : null,
    };
  }

  if (!hasPersons) {
    return {
      stage: 'empty_family',
      steps,
      completedSteps,
      totalSteps: 3,
      percent,
      badgeText: '第 1 步 · 起步录入',
      headline: '先录入第一位始祖，家族世系就立起来了',
      description:
        '不需要一次录完所有人：先填上始祖姓名，或者直接生成微信采丁码发到家族群，让族人自己填报信息。',
      primaryAction: {
        label: '录入第一位始祖',
        to: '/projects/$projectId/lineage',
      },
      secondaryAction: {
        label:
          pendingCensusCount > 0
            ? `审核 ${pendingCensusCount} 条采丁提交`
            : '发微信采丁码让族人自己填',
        to: '/projects/$projectId/census',
      },
    };
  }

  if (!hasBooks) {
    return {
      stage: 'ready_for_book',
      steps,
      completedSteps,
      totalSteps: 3,
      percent,
      badgeText: '第 2 步 · 准备成书',
      headline: `已有 ${personCount} 位族人，现在就能一键生成第一本谱书`,
      description: hasArticles
        ? `系统会自动把这 ${personCount} 位族人和 ${articleCount} 篇谱文排成古籍版式，几秒钟就能翻书预览。`
        : '不用等资料全部完美：现在建书会自动装入全部世系，随时可以再补写序言或家训。',
      primaryAction: {
        label: '一键生成第一本谱书',
        to: '/projects/$projectId/books',
      },
      secondaryAction: {
        label: hasArticles ? '继续补充谱文' : '写一篇序言 / 家训',
        to: '/projects/$projectId/articles',
      },
    };
  }

  return {
    stage: 'ready_to_publish',
    steps,
    completedSteps,
    totalSteps: 3,
    percent,
    badgeText: '第 3 步 · 预览与发布',
    headline: `已编撰 ${bookCount} 本谱书，随时预览或发给族人看`,
    description: `当前共收录 ${personCount} 位族人、${articleCount} 篇谱文。进入谱书工作台可一键同步最新内容、导出 PDF 或生成微信扫码版。`,
    primaryAction: {
      label: '预览并发布给族人',
      to: '/projects/$projectId/books',
    },
    secondaryAction:
      pendingCensusCount > 0
        ? {
            label: `处理 ${pendingCensusCount} 条待审采丁`,
            to: '/projects/$projectId/census',
          }
        : {
            label: '继续录入族人',
            to: '/projects/$projectId/lineage',
          },
  };
}

/**
 * 为家族卡片与顶部继续修谱栏生成简明进度摘要。
 */
export function formatFamilyProgressStats(counts: {
  personCount?: number;
  lineageCount?: number;
  articleCount?: number;
  bookCount?: number;
}): string {
  const personCount = Math.max(0, counts.personCount ?? 0);
  const articleCount = Math.max(0, counts.articleCount ?? 0);
  const bookCount = Math.max(0, counts.bookCount ?? 0);

  if (personCount === 0 && articleCount === 0 && bookCount === 0) {
    return '刚创建 · 待录入族人';
  }

  const parts: string[] = [];
  if (personCount > 0) parts.push(`${personCount} 位族人`);
  if (articleCount > 0) parts.push(`${articleCount} 篇谱文`);
  if (bookCount > 0) parts.push(`${bookCount} 本谱书`);
  return parts.join(' · ');
}
