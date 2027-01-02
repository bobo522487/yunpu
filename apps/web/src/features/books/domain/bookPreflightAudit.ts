import type { TreeItem } from '../../../components/common/Tree/types';
import { makeArticleStorageKey } from '../../articles/articleData';
import type { ArticleDocument } from '../../articles/types';
import { extractGregorianYear } from '../../lineage/utils/dateRange';
import type { PersonDto } from '../../lineage/api';
import {
  buildLineageGraphIndex,
  getChildren,
  getParents,
  getSpouses,
  type LineageGraphIndex,
} from '../../lineage/domain/lineageGraphIndex';
import {
  getPersonGender,
  getPersonVitalEvent,
  resolvePersonDisplayName,
} from '../../lineage/utils/personDisplay';
import type { BookRecord } from '../types';
import {
  auditBookArticles,
  auditBookLineages,
  collectExistingChartIds,
} from './bookArticleAudit';
import { iterCatalogLeaves } from './bookCatalog';

export type BookPreflightSeverity = 'error' | 'warning';
export type BookPreflightCategory = 'structure' | 'lineage' | 'completeness';

export type BookPreflightIssueCode =
  | 'book_name_missing'
  | 'article_missing'
  | 'article_empty'
  | 'lineage_missing'
  | 'start_member_missing'
  | 'end_member_missing'
  | 'odd_page_count'
  | 'parent_child_birth_inversion'
  | 'birth_after_death'
  | 'living_with_death_year'
  | 'implausible_parent_age'
  | 'implausible_lifespan'
  | 'likely_deceased_living'
  | 'isolated_person'
  | 'disconnected_branch'
  | 'sibling_duplicate_name'
  | 'missing_gender'
  | 'missing_lifespan'
  | 'missing_portrait';

export type BookPreflightAction =
  | { kind: 'edit_book'; label: string }
  | { kind: 'open_article'; articleId: string; label: string }
  | { kind: 'open_person'; chartId: string; personId: string; label: string };

export interface BookPreflightSubItem {
  id: string;
  label: string;
  detail?: string;
  action: BookPreflightAction;
}

export interface BookPreflightIssue {
  id: string;
  severity: BookPreflightSeverity;
  category: BookPreflightCategory;
  code: BookPreflightIssueCode;
  title: string;
  detail: string;
  action?: BookPreflightAction;
  /** 聚合类完备度提示的明细列表（点击可展开直达单个人物） */
  items?: BookPreflightSubItem[];
  /** 聚合类总人数（当明细超过展示上限时用于提示“等 N 人”） */
  totalAffectedCount?: number;
}

export interface BookPreflightReport {
  errorCount: number;
  warningCount: number;
  totalCount: number;
  passed: boolean;
  scannedPersonCount: number;
  issues: BookPreflightIssue[];
}

export interface BookPreflightAuditInput {
  projectId: string;
  book: BookRecord;
  surname?: string;
  livePageCount: number;
  articlesByKey: Record<string, ArticleDocument>;
  lineageTree: readonly TreeItem[];
  personsByChart: Record<string, PersonDto[]>;
  graphIndexByChart?: Record<string, LineageGraphIndex>;
  /** 用于判断“在世超高龄”的基准年份，默认当前年份（测试可注入固定值）。 */
  nowYear?: number;
}

const MAX_AGGREGATED_SUB_ITEMS = 30;
const MIN_PLAUSIBLE_PARENT_AGE = 12;
const MAX_PLAUSIBLE_PARENT_AGE = 75;
const MAX_PLAUSIBLE_LIFESPAN = 120;
const MAX_PLAUSIBLE_LIVING_AGE = 115;

function extractArticlePlainText(doc: ArticleDocument): string {
  const json = doc.contentJson;
  if (!json) return '';
  const chunks: string[] = [];
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    const rec = node as Record<string, unknown>;
    if (typeof rec.text === 'string') {
      chunks.push(rec.text);
    }
    if (Array.isArray(rec.content)) {
      for (const child of rec.content) {
        walk(child);
      }
    }
  };
  walk(json);
  return chunks.join(' ').trim();
}

function resolveBirthYear(person: PersonDto): number | null {
  const birthEv = getPersonVitalEvent(person, 'birth');
  return (
    extractGregorianYear(birthEv?.structuredDate) ??
    (typeof person.birthYear === 'number' ? person.birthYear : null)
  );
}

function resolveDeathYear(person: PersonDto): number | null {
  const deathEv = getPersonVitalEvent(person, 'death');
  return (
    extractGregorianYear(deathEv?.structuredDate) ??
    (typeof person.deathYear === 'number' ? person.deathYear : null)
  );
}

function resolveChartPersons(
  projectId: string,
  chartId: string,
  personsByChart: Record<string, PersonDto[]>,
): PersonDto[] {
  return (
    personsByChart[`${projectId}::${chartId}`] ??
    personsByChart[chartId] ??
    []
  );
}

function resolveChartGraphIndex(
  projectId: string,
  chartId: string,
  persons: PersonDto[],
  graphIndexByChart?: Record<string, LineageGraphIndex>,
): LineageGraphIndex {
  const existing =
    graphIndexByChart?.[`${projectId}::${chartId}`] ??
    graphIndexByChart?.[chartId];
  if (existing) return existing;
  return buildLineageGraphIndex({ persons, relations: [] });
}

/**
 * 谱书印前体检中心纯函数引擎（ADR-0238）：
 * 扫描谱书结构与谱文、入谱世系逻辑、人物完备度与印刷装订提醒，输出可一键跳转修复的问题清单。
 */
export function runBookPreflightAudit(
  input: BookPreflightAuditInput,
): BookPreflightReport {
  const {
    projectId,
    book,
    surname = '',
    livePageCount,
    articlesByKey,
    lineageTree,
    personsByChart,
    graphIndexByChart,
    nowYear = new Date().getFullYear(),
  } = input;

  const issues: BookPreflightIssue[] = [];

  // 1. 谱书结构与谱文维度
  if (!book.bookName.trim()) {
    issues.push({
      id: 'structure:book_name_missing',
      severity: 'error',
      category: 'structure',
      code: 'book_name_missing',
      title: '谱书名称为空',
      detail: '封面与书脊需要谱书名称，请在谱书基本信息中补充。',
      action: { kind: 'edit_book', label: '编辑谱书' },
    });
  }

  const missingArticles = auditBookArticles(projectId, book, articlesByKey);
  for (const item of missingArticles) {
    issues.push({
      id: `structure:article_missing:${item.sourceArticleId}`,
      severity: 'error',
      category: 'structure',
      code: 'article_missing',
      title: `谱文「${item.displayTitle || '未命名谱文'}」已失效`,
      detail: '目录引用的原谱文已被删除，生成时将跳过该章节。',
      action: { kind: 'edit_book', label: '整理目录' },
    });
  }

  const checkedEmptyArticleIds = new Set<string>();
  iterCatalogLeaves(book.sections, (leaf) => {
    if (leaf.nodeType !== 'article' || !leaf.sourceArticleId.trim()) return;
    if (checkedEmptyArticleIds.has(leaf.sourceArticleId)) return;
    checkedEmptyArticleIds.add(leaf.sourceArticleId);
    const doc =
      articlesByKey[makeArticleStorageKey(projectId, leaf.sourceArticleId)];
    if (!doc) return;
    if (!extractArticlePlainText(doc)) {
      issues.push({
        id: `structure:article_empty:${leaf.sourceArticleId}`,
        severity: 'warning',
        category: 'structure',
        code: 'article_empty',
        title: `谱文「${leaf.displayTitle || doc.title || '未命名谱文'}」正文为空`,
        detail: '当前章节没有任何正文内容，印出后将呈现为空白页。',
        action: {
          kind: 'open_article',
          articleId: leaf.sourceArticleId,
          label: '去补写',
        },
      });
    }
  });

  const existingChartIds = collectExistingChartIds(lineageTree);
  const lineageRefIssues = auditBookLineages(
    projectId,
    book,
    existingChartIds,
    personsByChart,
  );
  for (const item of lineageRefIssues) {
    const titleMap: Record<typeof item.reason, string> = {
      lineage_missing: `世系「${item.displayTitle}」已删除`,
      start_member_missing: `世系「${item.displayTitle}」起始族人已失效`,
      end_member_missing: `世系「${item.displayTitle}」终止族人已失效`,
    };
    const detailMap: Record<typeof item.reason, string> = {
      lineage_missing: '目录引用的世系已不存在，请在目录中移除或重新关联。',
      start_member_missing: '该世系章节指定的起始族人已被删除，请在编辑器重新选择起点。',
      end_member_missing: '该世系章节指定的终止族人已被删除，请在编辑器重新设置范围。',
    };
    issues.push({
      id: `structure:${item.reason}:${item.nodeId}`,
      severity: 'error',
      category: 'structure',
      code: item.reason,
      title: titleMap[item.reason],
      detail: detailMap[item.reason],
      action: { kind: 'edit_book', label: '去修复' },
    });
  }

  if (livePageCount > 0 && livePageCount % 2 === 1) {
    issues.push({
      id: 'structure:odd_page_count',
      severity: 'warning',
      category: 'structure',
      code: 'odd_page_count',
      title: `全书当前共 ${livePageCount} 页（奇数页）`,
      detail: '双面印刷装订成册通常为偶数页，印厂会在末页自动补 1 页空白；如需自主控制版面可增减一页。',
      action: { kind: 'edit_book', label: '调整版面' },
    });
  }

  // 2. 世系数据逻辑与人物完备度维度（仅扫描本书目录实际引用的世系）
  const referencedChartIds = new Set<string>();
  iterCatalogLeaves(book.sections, (leaf) => {
    if (leaf.nodeType === 'lineage' && leaf.chartId.trim()) {
      referencedChartIds.add(leaf.chartId);
    }
  });

  const missingGenderItems: BookPreflightSubItem[] = [];
  const missingLifespanItems: BookPreflightSubItem[] = [];
  const missingPortraitItems: BookPreflightSubItem[] = [];
  let scannedPersonCount = 0;

  for (const chartId of referencedChartIds) {
    const persons = resolveChartPersons(projectId, chartId, personsByChart);
    if (persons.length === 0) continue;

    const graphIndex = resolveChartGraphIndex(
      projectId,
      chartId,
      persons,
      graphIndexByChart,
    );
    const personById = new Map(persons.map((p) => [p.id, p]));
    const nameCache = new Map<string, string>();
    const getName = (p: PersonDto) => {
      let cached = nameCache.get(p.id);
      if (!cached) {
        cached = resolvePersonDisplayName(p, surname, graphIndex);
        nameCache.set(p.id, cached);
      }
      return cached;
    };

    const reportedInversionPairs = new Set<string>();
    const reportedParentAgePairs = new Set<string>();
    const reportedSiblingDuplicateKeys = new Set<string>();

    for (const person of persons) {
      scannedPersonCount += 1;
      const displayName = getName(person);
      const birthYear = resolveBirthYear(person);
      const deathYear = resolveDeathYear(person);
      const personAction: BookPreflightAction = {
        kind: 'open_person',
        chartId,
        personId: person.id,
        label: '去修复',
      };

      // 2.1 在世状态与卒年冲突
      if (person.isLiving && deathYear !== null) {
        issues.push({
          id: `lineage:living_with_death_year:${chartId}:${person.id}`,
          severity: 'error',
          category: 'lineage',
          code: 'living_with_death_year',
          title: `「${displayName}」状态与卒年冲突`,
          detail: `人物标为「在世」，但记录了卒年（${deathYear}），请核对在世状态或生平事件。`,
          action: personAction,
        });
      }

      // 2.2 出生晚于去世 & 超常寿命 / 疑似漏标已故（ADR-0240）
      if (birthYear !== null && deathYear !== null && birthYear > deathYear) {
        issues.push({
          id: `lineage:birth_after_death:${chartId}:${person.id}`,
          severity: 'error',
          category: 'lineage',
          code: 'birth_after_death',
          title: `「${displayName}」生卒年份倒挂`,
          detail: `生年（${birthYear}）晚于卒年（${deathYear}），请核对生平事件日期。`,
          action: personAction,
        });
      } else if (
        birthYear !== null &&
        deathYear !== null &&
        deathYear - birthYear > MAX_PLAUSIBLE_LIFESPAN
      ) {
        const span = deathYear - birthYear;
        issues.push({
          id: `lineage:implausible_lifespan:${chartId}:${person.id}`,
          severity: 'warning',
          category: 'lineage',
          code: 'implausible_lifespan',
          title: `「${displayName}」享年 ${span} 岁疑似录入笔误`,
          detail: `生年（${birthYear}）至卒年（${deathYear}）跨度超过 ${MAX_PLAUSIBLE_LIFESPAN} 年，请核对生卒年份。`,
          action: personAction,
        });
      } else if (
        person.isLiving &&
        deathYear === null &&
        birthYear !== null &&
        nowYear - birthYear > MAX_PLAUSIBLE_LIVING_AGE
      ) {
        const age = nowYear - birthYear;
        issues.push({
          id: `lineage:likely_deceased_living:${chartId}:${person.id}`,
          severity: 'warning',
          category: 'lineage',
          code: 'likely_deceased_living',
          title: `「${displayName}」标为在世但已 ${age} 岁`,
          detail: `生于 ${birthYear} 年且仍标为「在世」，请确认是否遗漏更新为已故或生年录入有误。`,
          action: personAction,
        });
      }

      // 2.3 父子生年倒挂 & 代际年龄差异常（ADR-0240）
      if (birthYear !== null) {
        const parentEdges = getParents(graphIndex, person.id);
        for (const edge of parentEdges) {
          const parent = personById.get(edge.parentId);
          if (!parent) continue;
          const parentBirth = resolveBirthYear(parent);
          if (parentBirth === null) continue;
          const pairKey = `${chartId}:${parent.id}->${person.id}`;
          if (parentBirth >= birthYear) {
            if (!reportedInversionPairs.has(pairKey)) {
              reportedInversionPairs.add(pairKey);
              issues.push({
                id: `lineage:parent_child_birth_inversion:${pairKey}`,
                severity: 'error',
                category: 'lineage',
                code: 'parent_child_birth_inversion',
                title: `父子生年倒挂：${getName(parent)} → ${displayName}`,
                detail: `父母「${getName(parent)}（${parentBirth}）」出生不早于子女「${displayName}（${birthYear}）」。`,
                action: personAction,
              });
            }
          } else {
            const ageGap = birthYear - parentBirth;
            if (
              (ageGap < MIN_PLAUSIBLE_PARENT_AGE ||
                ageGap > MAX_PLAUSIBLE_PARENT_AGE) &&
              !reportedParentAgePairs.has(pairKey)
            ) {
              reportedParentAgePairs.add(pairKey);
              issues.push({
                id: `lineage:implausible_parent_age:${pairKey}`,
                severity: 'warning',
                category: 'lineage',
                code: 'implausible_parent_age',
                title: `代际年龄差异常：${getName(parent)} → ${displayName}（相差 ${ageGap} 岁）`,
                detail: `父母「${getName(parent)}（${parentBirth}）」与子女「${displayName}（${birthYear}）」相差 ${ageGap} 岁，超出常规范围（${MIN_PLAUSIBLE_PARENT_AGE}–${MAX_PLAUSIBLE_PARENT_AGE} 岁），请核对出生年份或亲子连线。`,
                action: personAction,
              });
            }
          }
        }
      }

      // 2.4 孤立人物（世系内超过 1 人却无任何父母/子女/配偶关系）
      if (persons.length >= 2) {
        const hasAnyRelation =
          getParents(graphIndex, person.id).length > 0 ||
          getChildren(graphIndex, person.id).length > 0 ||
          getSpouses(graphIndex, person.id).length > 0;
        if (!hasAnyRelation) {
          issues.push({
            id: `lineage:isolated_person:${chartId}:${person.id}`,
            severity: 'warning',
            category: 'lineage',
            code: 'isolated_person',
            title: `孤立人物：「${displayName}」未挂接关系`,
            detail: '该人物没有父母、子女或配偶连接，可能无法正常排入世系树。',
            action: personAction,
          });
        }
      }

      // 2.5 同父子女重名检测
      const childEdges = getChildren(graphIndex, person.id);
      if (childEdges.length >= 2) {
        const childrenByName = new Map<string, PersonDto[]>();
        for (const edge of childEdges) {
          const child = personById.get(edge.childId);
          if (!child) continue;
          const childName = getName(child).trim();
          if (!childName || childName === '未命名') continue;
          const list = childrenByName.get(childName) ?? [];
          list.push(child);
          childrenByName.set(childName, list);
        }
        for (const [dupName, group] of childrenByName) {
          if (group.length < 2) continue;
          const sortedIds = group.map((c) => c.id).sort().join(',');
          const dupKey = `${chartId}:${sortedIds}`;
          if (reportedSiblingDuplicateKeys.has(dupKey)) continue;
          reportedSiblingDuplicateKeys.add(dupKey);
          issues.push({
            id: `lineage:sibling_duplicate_name:${dupKey}`,
            severity: 'warning',
            category: 'lineage',
            code: 'sibling_duplicate_name',
            title: `同父子女重名：「${dupName}」（${group.length} 人）`,
            detail: `「${displayName}」名下存在 ${group.length} 位同名子女「${dupName}」，请确认是否误录重复人物。`,
            action: {
              kind: 'open_person',
              chartId,
              personId: group[0]!.id,
              label: '去核对',
            },
          });
        }
      }

      // 3. 人物完备度聚合收集
      const gender = getPersonGender(person);
      if (gender === 'unknown') {
        missingGenderItems.push({
          id: `${chartId}:${person.id}:gender`,
          label: displayName,
          action: {
            kind: 'open_person',
            chartId,
            personId: person.id,
            label: '去完善',
          },
        });
      }
      if (birthYear === null && deathYear === null) {
        missingLifespanItems.push({
          id: `${chartId}:${person.id}:lifespan`,
          label: displayName,
          action: {
            kind: 'open_person',
            chartId,
            personId: person.id,
            label: '去完善',
          },
        });
      }
      if (!person.avatarKey) {
        missingPortraitItems.push({
          id: `${chartId}:${person.id}:portrait`,
          label: displayName,
          action: {
            kind: 'open_person',
            chartId,
            personId: person.id,
            label: '传肖像',
          },
        });
      }
    }

    // 2.6 多人断链分支检测（ADR-0240：按父母/子女/配偶无向图查找非主连通分量，单人已由 isolated_person 覆盖）
    if (persons.length >= 4) {
      const visited = new Set<string>();
      const components: PersonDto[][] = [];
      for (const seed of persons) {
        if (visited.has(seed.id)) continue;
        const queue: PersonDto[] = [seed];
        visited.add(seed.id);
        const component: PersonDto[] = [];
        while (queue.length > 0) {
          const current = queue.shift()!;
          component.push(current);
          const neighborIds: string[] = [];
          for (const e of getParents(graphIndex, current.id)) {
            neighborIds.push(e.parentId);
          }
          for (const e of getChildren(graphIndex, current.id)) {
            neighborIds.push(e.childId);
          }
          for (const e of getSpouses(graphIndex, current.id)) {
            neighborIds.push(e.spouseId);
          }
          for (const nid of neighborIds) {
            if (visited.has(nid)) continue;
            const neighbor = personById.get(nid);
            if (!neighbor) continue;
            visited.add(nid);
            queue.push(neighbor);
          }
        }
        components.push(component);
      }

      const multiPersonComponents = components
        .filter((comp) => comp.length >= 2)
        .sort((a, b) => b.length - a.length);

      if (multiPersonComponents.length >= 2) {
        for (let idx = 1; idx < multiPersonComponents.length; idx += 1) {
          const branch = multiPersonComponents[idx]!;
          const previewNames = branch
            .slice(0, 3)
            .map((p) => getName(p))
            .join('、');
          const suffix = branch.length > 3 ? `等 ${branch.length} 人` : `共 ${branch.length} 人`;
          issues.push({
            id: `lineage:disconnected_branch:${chartId}:${branch[0]!.id}`,
            severity: 'warning',
            category: 'lineage',
            code: 'disconnected_branch',
            title: `世系断链分支：${previewNames}（${suffix}）`,
            detail: `该 ${branch.length} 人彼此相连，但未挂接到本支系主世系树中，印谱时可能漏印或独立成段，请核对与主支的父母/配偶关系。`,
            totalAffectedCount: branch.length,
            items: branch.slice(0, MAX_AGGREGATED_SUB_ITEMS).map((p) => ({
              id: `${chartId}:${p.id}:disconnected`,
              label: getName(p),
              action: {
                kind: 'open_person',
                chartId,
                personId: p.id,
                label: '去挂接',
              },
            })),
          });
        }
      }
    }
  }

  if (missingGenderItems.length > 0) {
    issues.push({
      id: 'completeness:missing_gender',
      severity: 'warning',
      category: 'completeness',
      code: 'missing_gender',
      title: `缺少性别（${missingGenderItems.length} 人）`,
      detail: '未标注性别可能影响现代横表及亲属称谓排版。',
      items: missingGenderItems.slice(0, MAX_AGGREGATED_SUB_ITEMS),
      totalAffectedCount: missingGenderItems.length,
    });
  }

  if (missingLifespanItems.length > 0) {
    issues.push({
      id: 'completeness:missing_lifespan',
      severity: 'warning',
      category: 'completeness',
      code: 'missing_lifespan',
      title: `缺少生卒年份（${missingLifespanItems.length} 人）`,
      detail: '如已有家藏资料可补充生卒年，古人考据无载可忽略。',
      items: missingLifespanItems.slice(0, MAX_AGGREGATED_SUB_ITEMS),
      totalAffectedCount: missingLifespanItems.length,
    });
  }

  if (missingPortraitItems.length > 0) {
    issues.push({
      id: 'completeness:missing_portrait',
      severity: 'warning',
      category: 'completeness',
      code: 'missing_portrait',
      title: `缺少一寸肖像（${missingPortraitItems.length} 人）`,
      detail: '采用现代横表等含肖像体例时，未上传照片将留白或显示默认占位。',
      items: missingPortraitItems.slice(0, MAX_AGGREGATED_SUB_ITEMS),
      totalAffectedCount: missingPortraitItems.length,
    });
  }

  // 排序：error 优先于 warning，同级别按 structure -> lineage -> completeness
  const severityRank: Record<BookPreflightSeverity, number> = {
    error: 0,
    warning: 1,
  };
  const categoryRank: Record<BookPreflightCategory, number> = {
    structure: 0,
    lineage: 1,
    completeness: 2,
  };
  issues.sort(
    (a, b) =>
      severityRank[a.severity] - severityRank[b.severity] ||
      categoryRank[a.category] - categoryRank[b.category],
  );

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;

  return {
    errorCount,
    warningCount,
    totalCount: issues.length,
    passed: issues.length === 0,
    scannedPersonCount,
    issues,
  };
}

/**
 * 将印前体检结果格式化为便于微信群/文档分发校对的 Markdown 清单（ADR-0240）。
 */
export function formatBookPreflightReportMarkdown(
  bookName: string,
  report: BookPreflightReport,
  exportedAt: Date = new Date(),
): string {
  const dateStr = exportedAt.toISOString().slice(0, 10);
  const safeBookName = bookName.trim() || '未命名谱书';
  const lines: string[] = [
    `# 《${safeBookName}》印前体检校对清单`,
    '',
    `- 导出日期：${dateStr}`,
    `- 扫描人物：${report.scannedPersonCount} 人`,
    `- 体检结果：${report.errorCount} 项严重问题 · ${report.warningCount} 项建议完善`,
    '',
  ];

  const errors = report.issues.filter((i) => i.severity === 'error');
  const warnings = report.issues.filter((i) => i.severity === 'warning');

  if (errors.length > 0) {
    lines.push('## 一、严重问题（建议印前务必修复）', '');
    errors.forEach((issue, idx) => {
      lines.push(`${idx + 1}. **${issue.title}**`);
      lines.push(`   - ${issue.detail}`);
    });
    lines.push('');
  }

  if (warnings.length > 0) {
    lines.push('## 二、建议完善项', '');
    warnings.forEach((issue, idx) => {
      lines.push(`${idx + 1}. **${issue.title}**`);
      lines.push(`   - ${issue.detail}`);
      if (issue.items && issue.items.length > 0) {
        const names = issue.items.map((item) => item.label).join('、');
        const extra =
          typeof issue.totalAffectedCount === 'number' &&
          issue.totalAffectedCount > issue.items.length
            ? `（等共 ${issue.totalAffectedCount} 人）`
            : '';
        lines.push(`   - 涉及名单：${names}${extra}`);
      }
    });
    lines.push('');
  }

  if (report.passed) {
    lines.push('所有印前体检项均已通过，可放心生成高清印刷版。', '');
  }

  return lines.join('\n');
}
