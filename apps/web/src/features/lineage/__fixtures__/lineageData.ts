import type { TreeItem } from '../../../components/common/Tree/types';
import { collectTreeNodesByType } from '../../../lib/treeOps';
import type { GenealogyDate } from '../../date-input/date.types';
import type { GenealogyPlace } from '../../place-input/place.types';
import {
  buildLineageGraphIndex,
  type IndexPersonEvent,
  type IndexRelation,
  type LineageGraphIndex,
} from '../domain/lineageGraphIndex';
import { createStarterProgenitorForChart } from '../domain/starterProgenitor';
import { type PersonRecord } from '../types';

export const ROYAL_DEMO_LINEAGE_TREE: TreeItem[] = [
  {
    id: 'lineage-group-royal',
    type: 'folder',
    collapsed: false,
    data: { name: '【范例】皇族世系参考' },
    children: [
      { id: 'lineage-royal-1', type: 'chart', data: { name: '西汉天潢图系', surname: '刘' }, children: [] },
      { id: 'lineage-royal-2', type: 'chart', data: { name: '西汉楚元王交公世系图', surname: '刘' }, children: [] },
      { id: 'lineage-royal-3', type: 'chart', data: { name: '西汉梁孝王武之裔图系', surname: '刘' }, children: [] },
      { id: 'lineage-royal-4', type: 'chart', data: { name: '东汉天潢图系', surname: '刘' }, children: [] },
      { id: 'lineage-royal-5', type: 'chart', data: { name: '蜀汉天潢图系', surname: '刘' }, children: [] },
      { id: 'lineage-royal-6', type: 'chart', data: { name: '东汉广陵思王荆之裔图系', surname: '刘' }, children: [] },
      { id: 'lineage-royal-7', type: 'chart', data: { name: '南朝宋刘天潢图系', surname: '刘' }, children: [] },
    ],
  },
  {
    id: 'lineage-group-other',
    type: 'folder',
    collapsed: false,
    data: { name: '【范例】其他世系参考' },
    children: [
      { id: 'lineage-other-1', type: 'chart', data: { name: '小田幼房世派世系图', surname: '' }, children: [] },
      { id: 'lineage-other-2', type: 'chart', data: { name: '墨山王氏習静位下世系', surname: '' }, children: [] },
      { id: 'lineage-other-3', type: 'chart', data: { name: '小田幼房世派世系图', surname: '' }, children: [] },
    ],
  },
  {
    id: 'lineage-group-ancestors',
    type: 'folder',
    collapsed: false,
    data: { name: '【范例】远祖世系参考' },
    children: [
      { id: 'lineage-ancestor-1', type: 'chart', data: { name: '彭氏远祖世次', surname: '' }, children: [] },
    ],
  },
];

function phraseDate(text: string): GenealogyDate {
  return {
    schemaVersion: 1,
    kind: 'phrase',
    originalText: text,
  };
}

function phrasePlace(text: string): GenealogyPlace {
  return {
    schemaVersion: 1,
    kind: 'phrase',
    originalText: text,
  };
}

interface SeedPersonSpec extends Omit<PersonRecord, 'branchId'> {
  branchId?: string;
}

interface SeedRelationSpec {
  id: string;
  from: string;
  to: string;
  kind: IndexRelation['kind'];
  isPrimary: boolean;
  fromRoleLabel: string;
  toRoleLabel: string;
  sortOrder: number;
}

interface SeedEventSpec {
  id: string;
  personId: string;
  relationId: string;
  type: IndexPersonEvent['type'];
  description?: string;
}

function seedPersons(
  branchId: string,
  specs: readonly SeedPersonSpec[]
): PersonRecord[] {
  return specs.map((spec) => ({ ...spec, branchId }));
}

function withPrefixedIds<T extends { id: string; personId?: string }>(
  item: T,
  prefix: string
): T {
  if (!prefix) return structuredClone(item);
  const clone = structuredClone(item);
  clone.id = `${prefix}${item.id}`;
  if (item.personId) clone.personId = `${prefix}${item.personId}`;
  return clone;
}

function seedRelations(
  prefix: string,
  specs: readonly SeedRelationSpec[]
): IndexRelation[] {
  return specs.map((spec) => ({
    id: `${prefix}${spec.id}`,
    fromPersonId: `${prefix}${spec.from}`,
    toPersonId: `${prefix}${spec.to}`,
    kind: spec.kind,
    isPrimary: spec.isPrimary,
    fromRoleLabel: spec.fromRoleLabel,
    toRoleLabel: spec.toRoleLabel,
    sortOrder: spec.sortOrder,
  }));
}

function seedEvents(
  prefix: string,
  specs: readonly SeedEventSpec[]
): IndexPersonEvent[] {
  return specs.map((spec) => ({
    id: `${prefix}${spec.id}`,
    personId: `${prefix}${spec.personId}`,
    relationId: `${prefix}${spec.relationId}`,
    type: spec.type,
    description: spec.description,
  }));
}

const INITIAL_PERSON_SPECS: readonly SeedPersonSpec[] = [
  {
    id: 'p-1',
    name: '元英',
    aliases: ['伯宣'],
    childhoodName: '英哥',
    generation: 1,
    generationWord: '元',
    gender: 'male',
    status: 'deceased',
    siblingOrder: 1,
    biographyOrder: 1,
    relationTitle: '始祖',
    birth: { structuredDate: phraseDate('明洪武十八年乙丑三月初六日亥时') },
    death: {
      structuredDate: phraseDate('明永乐二十一年癸卯九月十二日未时'),
      structuredBurialPlace: phrasePlace('桐梓县狮子山金钗穴，坐北朝南兼子午三分，有碑刻华表'),
    },
    events: [{ id: 'p-1-ev-career', type: 'career', description: '乡饮宾，授奉议大夫' }],
    biography: '公学识博洽，敦厚仁恕，避乱迁居，躬耕课读，积善余庆。',
    notes: '族谱首录人物，德配二妣',
    sequenceMeta: { originalPage: 1 },
  },
  {
    id: 'p-1-sp-1',
    name: '李氏',
    generation: 1,
    gender: 'female',
    status: 'deceased',
    siblingOrder: 1,
    notes: '系出清河郡，封宜人',
  },
  {
    id: 'p-1-sp-2',
    name: '赵氏',
    generation: 1,
    gender: 'female',
    status: 'deceased',
    siblingOrder: 2,
  },
  {
    id: 'p-2',
    name: '长子',
    generation: 2,
    gender: 'male',
    status: 'deceased',
    siblingOrder: 1,
  },
  {
    id: 'p-2-sp-1',
    name: '长媳',
    generation: 2,
    gender: 'female',
    status: 'deceased',
    siblingOrder: 1,
  },
  {
    id: 'p-3',
    name: '次子',
    generation: 2,
    gender: 'male',
    status: 'deceased',
    siblingOrder: 2,
  },
  {
    id: 'p-4',
    name: '三子',
    generation: 2,
    gender: 'male',
    status: 'deceased',
    siblingOrder: 3,
  },
  {
    id: 'p-5',
    name: '长孙',
    generation: 3,
    gender: 'male',
    status: 'living',
    siblingOrder: 1,
  },
  {
    id: 'p-6',
    name: '次孙',
    generation: 3,
    gender: 'male',
    status: 'living',
    siblingOrder: 2,
  },
];

const INITIAL_RELATION_SPECS: readonly SeedRelationSpec[] = [
  { id: 'rel-p1-w1', from: 'p-1', to: 'p-1-sp-1', kind: 'spouse', isPrimary: false, fromRoleLabel: '夫', toRoleLabel: '原配', sortOrder: 0 },
  { id: 'rel-p1-w2', from: 'p-1', to: 'p-1-sp-2', kind: 'spouse', isPrimary: false, fromRoleLabel: '夫', toRoleLabel: '继室', sortOrder: 1 },
  { id: 'rel-p1-p2', from: 'p-1', to: 'p-2', kind: 'biological_parent', isPrimary: true, fromRoleLabel: '父', toRoleLabel: '长子', sortOrder: 0 },
  { id: 'rel-p1-p3', from: 'p-1', to: 'p-3', kind: 'biological_parent', isPrimary: true, fromRoleLabel: '父', toRoleLabel: '次子', sortOrder: 1 },
  { id: 'rel-p1-p4', from: 'p-1', to: 'p-4', kind: 'biological_parent', isPrimary: true, fromRoleLabel: '父', toRoleLabel: '三子', sortOrder: 2 },
  { id: 'rel-p1sp1-p2', from: 'p-1-sp-1', to: 'p-2', kind: 'biological_parent', isPrimary: false, fromRoleLabel: '母', toRoleLabel: '长子', sortOrder: 0 },
  { id: 'rel-p1sp1-p3', from: 'p-1-sp-1', to: 'p-3', kind: 'biological_parent', isPrimary: false, fromRoleLabel: '母', toRoleLabel: '次子', sortOrder: 1 },
  { id: 'rel-p2-w1', from: 'p-2', to: 'p-2-sp-1', kind: 'spouse', isPrimary: false, fromRoleLabel: '夫', toRoleLabel: '妻', sortOrder: 0 },
  { id: 'rel-p2-p5', from: 'p-2', to: 'p-5', kind: 'biological_parent', isPrimary: true, fromRoleLabel: '父', toRoleLabel: '长孙', sortOrder: 0 },
  { id: 'rel-p2sp1-p6', from: 'p-2-sp-1', to: 'p-6', kind: 'biological_parent', isPrimary: false, fromRoleLabel: '母', toRoleLabel: '次孙', sortOrder: 0 },
];

const INITIAL_EVENT_SPECS: readonly SeedEventSpec[] = [
  { id: 'ev-m-p1-w1', personId: 'p-1', relationId: 'rel-p1-w1', type: 'marriage', description: '元配李氏' },
  { id: 'ev-m-p1-w2', personId: 'p-1', relationId: 'rel-p1-w2', type: 'marriage', description: '继室赵氏' },
  { id: 'ev-m-p2-w1', personId: 'p-2', relationId: 'rel-p2-w1', type: 'marriage', description: '长子成婚' },
];

const HAN_PERSON_SPECS: readonly SeedPersonSpec[] = [
  { id: 'han-1', name: '刘邦', generation: 1, gender: 'male', status: 'deceased', relationTitle: '汉高祖' },
  { id: 'han-1-sp-1', name: '吕雉', generation: 1, gender: 'female', status: 'deceased' },
  { id: 'han-2', name: '刘盈', generation: 2, gender: 'male', status: 'deceased', relationTitle: '汉惠帝' },
  { id: 'han-2-sp-1', name: '张氏', generation: 2, gender: 'female', status: 'deceased' },
  { id: 'han-3', name: '刘恒', generation: 2, gender: 'male', status: 'deceased', relationTitle: '汉文帝' },
  { id: 'han-3-sp-1', name: '窦氏', generation: 2, gender: 'female', status: 'deceased' },
  { id: 'han-4', name: '刘启', generation: 3, gender: 'male', status: 'deceased', relationTitle: '汉景帝' },
  { id: 'han-5', name: '刘彻', generation: 4, gender: 'male', status: 'deceased', relationTitle: '汉武帝' },
  { id: 'han-5-sp-1', name: '陈阿娇', generation: 4, gender: 'female', status: 'deceased' },
];

const HAN_RELATION_SPECS: readonly SeedRelationSpec[] = [
  { id: 'rel-han1-w1', from: 'han-1', to: 'han-1-sp-1', kind: 'spouse', isPrimary: false, fromRoleLabel: '夫', toRoleLabel: '妻', sortOrder: 0 },
  { id: 'rel-han1-han2', from: 'han-1', to: 'han-2', kind: 'biological_parent', isPrimary: true, fromRoleLabel: '父', toRoleLabel: '子', sortOrder: 0 },
  { id: 'rel-han1sp1-han3', from: 'han-1-sp-1', to: 'han-3', kind: 'biological_parent', isPrimary: false, fromRoleLabel: '母', toRoleLabel: '子', sortOrder: 0 },
  { id: 'rel-han2-w1', from: 'han-2', to: 'han-2-sp-1', kind: 'spouse', isPrimary: false, fromRoleLabel: '夫', toRoleLabel: '妻', sortOrder: 0 },
  { id: 'rel-han3-w1', from: 'han-3', to: 'han-3-sp-1', kind: 'spouse', isPrimary: false, fromRoleLabel: '夫', toRoleLabel: '妻', sortOrder: 0 },
  { id: 'rel-han3-han4', from: 'han-3', to: 'han-4', kind: 'biological_parent', isPrimary: true, fromRoleLabel: '父', toRoleLabel: '子', sortOrder: 0 },
  { id: 'rel-han4-han5', from: 'han-4', to: 'han-5', kind: 'biological_parent', isPrimary: true, fromRoleLabel: '父', toRoleLabel: '子', sortOrder: 0 },
  { id: 'rel-han5-w1', from: 'han-5', to: 'han-5-sp-1', kind: 'spouse', isPrimary: false, fromRoleLabel: '夫', toRoleLabel: '妻', sortOrder: 0 },
];

const HAN_EVENT_SPECS: readonly SeedEventSpec[] = [
  { id: 'ev-m-han1-w1', personId: 'han-1', relationId: 'rel-han1-w1', type: 'marriage', description: '吕后' },
  { id: 'ev-m-han2-w1', personId: 'han-2', relationId: 'rel-han2-w1', type: 'marriage', description: '惠帝婚' },
  { id: 'ev-m-han3-w1', personId: 'han-3', relationId: 'rel-han3-w1', type: 'marriage', description: '文帝婚' },
  { id: 'ev-m-han5-w1', personId: 'han-5', relationId: 'rel-han5-w1', type: 'marriage', description: '汉武帝婚' },
];

export const INITIAL_PERSONS: PersonRecord[] = seedPersons('default', INITIAL_PERSON_SPECS);

export interface SeedLineageData {
  persons: PersonRecord[];
  relations: IndexRelation[];
  events: IndexPersonEvent[];
  graphIndex: LineageGraphIndex;
}

function buildSeedLineageData(
  prefix: string,
  branchId: string,
  personSpecs: readonly SeedPersonSpec[],
  relationSpecs: readonly SeedRelationSpec[],
  eventSpecs: readonly SeedEventSpec[]
): SeedLineageData {
  const persons = seedPersons(branchId, personSpecs).map((p) =>
    withPrefixedIds(p, prefix)
  );
  const relations = seedRelations(prefix, relationSpecs);
  const events = seedEvents(prefix, eventSpecs);
  const indexPersons = persons.map(({ id }) => ({ id }));
  return {
    persons,
    relations,
    events,
    graphIndex: buildLineageGraphIndex({ persons: indexPersons, relations, events }),
  };
}

export function createSeedLineageDataForChart(
  chartId: string,
  chartName?: string,
  surname?: string,
  progenitor?: string
): SeedLineageData {
  if (chartId === 'lineage-royal-1') {
    return buildSeedLineageData('', chartId, HAN_PERSON_SPECS, HAN_RELATION_SPECS, HAN_EVENT_SPECS);
  }

  if (
    chartId.startsWith('lineage-royal-') ||
    chartId.startsWith('lineage-other-') ||
    chartId.startsWith('lineage-ancestor-')
  ) {
    return buildSeedLineageData(
      `${chartId}-`,
      chartId,
      INITIAL_PERSON_SPECS,
      INITIAL_RELATION_SPECS,
      INITIAL_EVENT_SPECS
    );
  }

  const persons = createStarterProgenitorForChart(
    chartId,
    chartName,
    surname,
    progenitor
  );
  return {
    persons,
    relations: [],
    events: [],
    graphIndex: buildLineageGraphIndex({
      persons: persons.map(({ id }) => ({ id })),
      relations: [],
      events: [],
    }),
  };
}

function createSeedPersonsForChart(
  chartId: string,
  chartName?: string,
  surname?: string,
  progenitor?: string
): PersonRecord[] {
  return createSeedLineageDataForChart(chartId, chartName, surname, progenitor).persons;
}

export function createDemoLineagePayload(projectId: string): {
  tree: TreeItem[];
  personsByChart: Record<string, PersonRecord[]>;
  selectedNodeId: string;
} {
  const tree = structuredClone(ROYAL_DEMO_LINEAGE_TREE);
  const charts = collectTreeNodesByType(tree, 'chart');
  const personsByChart: Record<string, PersonRecord[]> = {};
  for (const chart of charts) {
    const chartId = String(chart.id);
    personsByChart[`${projectId}::${chartId}`] = createSeedPersonsForChart(
      chartId,
      chart.data?.name,
      chart.data?.surname,
    );
  }
  const selectedNodeId = charts[0]
    ? String(charts[0].id)
    : String(tree[0]?.id ?? '');
  return { tree, personsByChart, selectedNodeId };
}
