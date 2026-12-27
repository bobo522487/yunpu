import type { TreeItem } from '../../../components/common/Tree/types';
import type { PersonDto } from '../../lineage/api';
import type { LineageGraphIndex } from '../../lineage/domain/lineageGraphIndex';
import type {
  BookWidgetInstance,
  CanvasLineageExcerptEntry,
  CanvasPersonRosterEntry,
  CanvasWidgetResolvedData,
} from '../types';

export interface ResolveCanvasWidgetsInput {
  widgets: readonly BookWidgetInstance[];
  lineageTree: readonly TreeItem[];
  personsByChart: Record<string, PersonDto[]>;
  graphIndexByChart: Record<string, LineageGraphIndex>;
  generationWords?: readonly string[];
}

function findChartLabel(
  lineageTree: readonly TreeItem[],
  chartId?: string,
): string | undefined {
  if (!chartId) return undefined;
  const stack: TreeItem[] = [...lineageTree];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node) continue;
    if (String(node.id) === chartId) return node.data?.name?.trim() || String(node.id);
    if (node.children?.length) {
      stack.push(...node.children);
    }
  }
  return undefined;
}

function formatLifespan(person: PersonDto): string | undefined {
  const birth = person.birthYear;
  const death = person.deathYear;
  if (birth != null && death != null) return `${birth}–${death}`;
  if (birth != null) return person.isLiving ? `${birth}年生` : `${birth}–?`;
  if (death != null) return `?–${death}`;
  return undefined;
}

function formatZiHao(person: PersonDto): string | undefined {
  const names = person.names ?? [];
  const parts: string[] = [];
  for (const n of names) {
    if (n.kind === 'courtesy' && n.value?.trim()) {
      parts.push(`字${n.value.trim()}`);
    } else if (n.kind === 'art' && n.value?.trim()) {
      parts.push(`号${n.value.trim()}`);
    }
  }
  if (parts.length > 0) return parts.join(' ');
  if (person.generationWord?.trim()) {
    return `${person.generationWord.trim()}字辈`;
  }
  return undefined;
}

function formatSpouseName(
  personId: string,
  personMap: ReadonlyMap<string, PersonDto>,
  graphIndex?: LineageGraphIndex,
): string | undefined {
  const spouses = graphIndex?.spousesByPerson.get(personId);
  if (!spouses || spouses.length === 0) return undefined;
  const names = spouses
    .map((edge) => personMap.get(edge.spouseId)?.displayName?.trim())
    .filter((n): n is string => Boolean(n));
  if (names.length === 0) return undefined;
  return names.slice(0, 2).join('、');
}

function trimBio(raw?: string | null): string | undefined {
  const text = raw?.replace(/\s+/g, ' ').trim();
  if (!text) return undefined;
  return text.length > 48 ? `${text.slice(0, 48)}…` : text;
}

function resolveLineageExcerpt(
  widget: BookWidgetInstance,
  input: ResolveCanvasWidgetsInput,
): CanvasWidgetResolvedData {
  const { lineageTree, personsByChart, graphIndexByChart } = input;
  const chartId = widget.chartId?.trim();
  if (!chartId) {
    return { emptyReason: '请在右侧检查器选择要展示的支系与起始先祖' };
  }
  const persons = personsByChart[chartId] ?? [];
  const chartName = findChartLabel(lineageTree, chartId);
  if (persons.length === 0) {
    return {
      chartName,
      emptyReason: '该支系暂无已入谱族人数据',
    };
  }
  const graphIndex = graphIndexByChart[chartId];
  const personMap = new Map<string, PersonDto>(persons.map((p) => [p.id, p]));
  const startId = widget.startMemberId?.trim() || persons[0]?.id;
  const startPerson = startId ? personMap.get(startId) : undefined;
  if (!startPerson) {
    return {
      chartName,
      emptyReason: '未找到指定的起始先祖，请重新选择',
    };
  }

  const maxGenSpan = Math.min(Math.max(widget.maxGenerations ?? 3, 1), 6);
  const startGen =
    graphIndex?.projectionByPerson.get(startPerson.id)?.generation ?? 1;
  const showLifespan = widget.showLifespan !== false;
  const showSpouse = widget.showSpouse !== false;

  const entries: CanvasLineageExcerptEntry[] = [];
  const visited = new Set<string>();
  const queue: Array<{ person: PersonDto; depth: number; fatherName?: string }> =
    [{ person: startPerson, depth: 0 }];

  while (queue.length > 0 && entries.length < 36) {
    const current = queue.shift();
    if (!current || visited.has(current.person.id)) continue;
    visited.add(current.person.id);

    const projGen =
      graphIndex?.projectionByPerson.get(current.person.id)?.generation ??
      startGen + current.depth;
    entries.push({
      id: current.person.id,
      name: current.person.displayName,
      generation: projGen,
      fatherName: current.fatherName,
      spouseName: showSpouse
        ? formatSpouseName(current.person.id, personMap, graphIndex)
        : undefined,
      ziHao: formatZiHao(current.person),
      lifespan: showLifespan ? formatLifespan(current.person) : undefined,
    });

    if (current.depth + 1 < maxGenSpan && graphIndex) {
      const children = graphIndex.childrenByParent.get(current.person.id) ?? [];
      for (const edge of children) {
        const child = personMap.get(edge.childId);
        if (child && !visited.has(child.id)) {
          queue.push({
            person: child,
            depth: current.depth + 1,
            fatherName: current.person.displayName,
          });
        }
      }
    }
  }

  return {
    chartName,
    startMemberName: startPerson.displayName,
    lineageEntries: entries,
  };
}

function resolvePersonRoster(
  widget: BookWidgetInstance,
  input: ResolveCanvasWidgetsInput,
): CanvasWidgetResolvedData {
  const { lineageTree, personsByChart, graphIndexByChart } = input;
  const chartId = widget.chartId?.trim();
  const chartName = findChartLabel(lineageTree, chartId);

  const selectedIds = (widget.personIds ?? []).filter(Boolean);
  const showLifespan = widget.showLifespan !== false;
  const showSpouse = widget.showSpouse !== false;

  let pool: Array<{
    person: PersonDto;
    graphIndex?: LineageGraphIndex;
    personMap: ReadonlyMap<string, PersonDto>;
  }> = [];

  if (chartId) {
    const persons = personsByChart[chartId] ?? [];
    const personMap = new Map<string, PersonDto>(persons.map((p) => [p.id, p]));
    const graphIndex = graphIndexByChart[chartId];
    pool = persons.map((person) => ({ person, graphIndex, personMap }));
  } else {
    for (const [cid, persons] of Object.entries(personsByChart)) {
      const personMap = new Map<string, PersonDto>(
        (persons ?? []).map((p) => [p.id, p]),
      );
      const graphIndex = graphIndexByChart[cid];
      for (const person of persons ?? []) {
        pool.push({ person, graphIndex, personMap });
      }
    }
  }

  if (pool.length === 0) {
    return {
      chartName,
      emptyReason: '暂无可展示的族人数据，请先录入或选择支系',
    };
  }

  let filtered = pool;
  if (selectedIds.length > 0) {
    const idSet = new Set(selectedIds);
    const byId = new Map(pool.map((item) => [item.person.id, item]));
    filtered = selectedIds
      .map((id) => byId.get(id))
      .filter((item): item is NonNullable<typeof item> => Boolean(item));
    if (filtered.length === 0) {
      filtered = pool.filter((item) => idSet.has(item.person.id));
    }
  } else {
    const genStart = widget.generationStart;
    const genEnd = widget.generationEnd;
    if (genStart != null || genEnd != null) {
      filtered = pool.filter(({ person, graphIndex }) => {
        const gen = graphIndex?.projectionByPerson.get(person.id)?.generation;
        if (gen == null) return false;
        if (genStart != null && gen < genStart) return false;
        if (genEnd != null && gen > genEnd) return false;
        return true;
      });
    }
    filtered = [...filtered].sort((a, b) => {
      const ga =
        a.graphIndex?.projectionByPerson.get(a.person.id)?.generation ?? 999;
      const gb =
        b.graphIndex?.projectionByPerson.get(b.person.id)?.generation ?? 999;
      if (ga !== gb) return ga - gb;
      return a.person.displayName.localeCompare(b.person.displayName, 'zh-CN');
    });
  }

  const sliced = filtered.slice(0, 12);
  if (sliced.length === 0) {
    return {
      chartName,
      emptyReason: '当前筛选条件下暂无匹配族人，可调整世代区间或勾选族人',
    };
  }

  const rosterEntries: CanvasPersonRosterEntry[] = sliced.map(
    ({ person, graphIndex, personMap }) => ({
      id: person.id,
      name: person.displayName,
      generation: graphIndex?.projectionByPerson.get(person.id)?.generation,
      ziHao: formatZiHao(person),
      lifespan: showLifespan ? formatLifespan(person) : undefined,
      spouseName: showSpouse
        ? formatSpouseName(person.id, personMap, graphIndex)
        : undefined,
      bio: trimBio(person.biography),
    }),
  );

  return {
    chartName,
    rosterEntries,
  };
}

function resolveGenerationPoem(
  input: ResolveCanvasWidgetsInput,
): CanvasWidgetResolvedData {
  const words = (input.generationWords ?? [])
    .map((w) => w.trim())
    .filter(Boolean);
  if (words.length === 0) {
    return {
      generationWords: [],
      emptyReason: '当前家族尚未设置字辈派语，请前往「家族设置 → 字辈」维护',
    };
  }
  return {
    generationWords: words,
  };
}

export function resolveCanvasPageWidgets(
  input: ResolveCanvasWidgetsInput,
): Record<string, CanvasWidgetResolvedData> {
  const resolved: Record<string, CanvasWidgetResolvedData> = {};
  for (const widget of input.widgets) {
    if (widget.hidden) continue;
    if (widget.type === 'lineage_excerpt') {
      resolved[widget.id] = resolveLineageExcerpt(widget, input);
    } else if (widget.type === 'person_roster') {
      resolved[widget.id] = resolvePersonRoster(widget, input);
    } else if (widget.type === 'generation_poem') {
      resolved[widget.id] = resolveGenerationPoem(input);
    }
  }
  return resolved;
}
