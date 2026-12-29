import {
  getBiographyPreviewSampleSet,
  selectBiographyProfile,
  unescapeBiographyAffix,
} from '../../lineage/domain/biographyTemplate';
import { generatePersonBiographyRuns } from '../../lineage/domain/personBiographyGenerator';
import type { BookLayoutConfig, BookRecord, CompiledPage } from '../types';
import { resolveBookLayoutOptions } from './bookLayoutPresets';
import { buildEulerRegisterPages } from './eulerRegisterLayout';
import { getLineageStyleStrategy } from './lineageStyleStrategy';
import {
  buildDiaoxianSpouseItems,
  formatBookSpousesText,
} from './bookSpouseFormat';

export type LivePreviewPageKind = 'toc_index' | 'lineage_tree' | 'lineage_table';

export interface LivePreviewSpread {
  id: LivePreviewPageKind;
  label: string;
  pages: [CompiledPage, CompiledPage];
}

interface SampleTreeSeed {
  id: string;
  name: string;
  sex: 'male' | 'female';
  generation: number;
  fatherId: string | null;
  rank?: string;
  briefBio?: string;
  spouses?: Array<{
    id: string;
    surname: string;
    displayName: string;
    roleLabel?: string;
  }>;
  shixiPageRef: number;
  continuationPageRef?: number;
}

/**
 * 内置 8 世富示例家族树，用于「版式设置」右栏实时渲染预览（ADR-0124）。
 * 覆盖多房、男女节点、排行、简要生平、单/多配偶与页码引用，随世数(5–8)自动裁切。
 */
const SAMPLE_TREE_SEEDS: readonly SampleTreeSeed[] = [
  // 一世
  {
    id: 'g1-1',
    name: '永昭',
    sex: 'male',
    generation: 1,
    fatherId: null,
    rank: '始迁',
    briefBio: '1782-1851 | 70',
    spouses: [{ id: 's1', surname: '李', displayName: '李氏' }],
    shixiPageRef: 12,
  },
  // 二世
  {
    id: 'g2-1',
    name: '得英',
    sex: 'male',
    generation: 2,
    fatherId: 'g1-1',
    rank: '长子',
    briefBio: '1806-1872 | 67',
    spouses: [
      { id: 's2', surname: '周', displayName: '周氏' },
      { id: 's3', surname: '王', displayName: '王氏' },
    ],
    shixiPageRef: 13,
  },
  {
    id: 'g2-2',
    name: '得禄',
    sex: 'male',
    generation: 2,
    fatherId: 'g1-1',
    rank: '次子',
    briefBio: '1810-1878 | 69',
    spouses: [{ id: 's4', surname: '朱', displayName: '朱氏' }],
    shixiPageRef: 14,
  },
  // 三世
  {
    id: 'g3-1',
    name: '怀济',
    sex: 'male',
    generation: 3,
    fatherId: 'g2-1',
    rank: '长子',
    briefBio: '1832-1898 | 67',
    spouses: [{ id: 's5', surname: '徐', displayName: '徐氏' }],
    shixiPageRef: 15,
  },
  {
    id: 'g3-2',
    name: '怀浦',
    sex: 'male',
    generation: 3,
    fatherId: 'g2-1',
    rank: '次子',
    briefBio: '1836-1895 | 60',
    spouses: [{ id: 's6', surname: '张', displayName: '张氏' }],
    shixiPageRef: 16,
  },
  {
    id: 'g3-3',
    name: '怀睿',
    sex: 'male',
    generation: 3,
    fatherId: 'g2-2',
    rank: '长子',
    briefBio: '1838-1902 | 65',
    spouses: [{ id: 's7', surname: '石', displayName: '石氏' }],
    shixiPageRef: 17,
  },
  // 四世
  {
    id: 'g4-1',
    name: '希衡',
    sex: 'male',
    generation: 4,
    fatherId: 'g3-1',
    rank: '长子',
    briefBio: '1858-1925 | 68',
    spouses: [{ id: 's8', surname: '彭', displayName: '彭氏' }],
    shixiPageRef: 18,
  },
  {
    id: 'g4-2',
    name: '希兰',
    sex: 'female',
    generation: 4,
    fatherId: 'g3-1',
    rank: '长女',
    briefBio: '1861-1930 | 70',
    spouses: [{ id: 's9', surname: '赵', displayName: '赵明德' }],
    shixiPageRef: 18,
  },
  {
    id: 'g4-3',
    name: '希伟',
    sex: 'male',
    generation: 4,
    fatherId: 'g3-2',
    rank: '长子',
    briefBio: '1864-1932 | 69',
    spouses: [{ id: 's10', surname: '高', displayName: '高氏' }],
    shixiPageRef: 19,
  },
  {
    id: 'g4-4',
    name: '希律',
    sex: 'male',
    generation: 4,
    fatherId: 'g3-3',
    rank: '长子',
    briefBio: '1867-1936 | 70',
    spouses: [
      { id: 's11', surname: '阮', displayName: '阮氏' },
      { id: 's12', surname: '明', displayName: '明氏' },
    ],
    shixiPageRef: 20,
  },
  // 五世
  {
    id: 'g5-1',
    name: '子卿',
    sex: 'male',
    generation: 5,
    fatherId: 'g4-1',
    rank: '长子',
    briefBio: '1885-1956 | 72',
    spouses: [{ id: 's13', surname: '刘', displayName: '刘氏' }],
    shixiPageRef: 21,
  },
  {
    id: 'g5-2',
    name: '子陵',
    sex: 'male',
    generation: 5,
    fatherId: 'g4-1',
    rank: '次子',
    briefBio: '1889-1960 | 72',
    spouses: [{ id: 's14', surname: '胡', displayName: '胡氏' }],
    shixiPageRef: 22,
  },
  {
    id: 'g5-3',
    name: '子颜',
    sex: 'male',
    generation: 5,
    fatherId: 'g4-3',
    rank: '长子',
    briefBio: '1892-1962 | 71',
    spouses: [{ id: 's15', surname: '艾', displayName: '艾氏' }],
    shixiPageRef: 23,
  },
  {
    id: 'g5-4',
    name: '子阡',
    sex: 'male',
    generation: 5,
    fatherId: 'g4-4',
    rank: '长子',
    briefBio: '1894-1965 | 72',
    spouses: [{ id: 's16', surname: '倪', displayName: '倪氏' }],
    shixiPageRef: 24,
  },
  // 六世
  {
    id: 'g6-1',
    name: '鲁球',
    sex: 'male',
    generation: 6,
    fatherId: 'g5-1',
    rank: '长子',
    briefBio: '1912-1988 | 77',
    spouses: [{ id: 's17', surname: '陈', displayName: '陈秀英' }],
    shixiPageRef: 25,
  },
  {
    id: 'g6-2',
    name: '鲁庆',
    sex: 'male',
    generation: 6,
    fatherId: 'g5-2',
    rank: '长子',
    briefBio: '1916-1991 | 76',
    shixiPageRef: 26,
  },
  {
    id: 'g6-3',
    name: '鲁常',
    sex: 'male',
    generation: 6,
    fatherId: 'g5-3',
    rank: '长子',
    briefBio: '1918-1995 | 78',
    shixiPageRef: 27,
  },
  {
    id: 'g6-4',
    name: '鲁川',
    sex: 'male',
    generation: 6,
    fatherId: 'g5-4',
    rank: '长子',
    briefBio: '1920-1998 | 79',
    shixiPageRef: 28,
  },
  // 七世
  {
    id: 'g7-1',
    name: '国安',
    sex: 'male',
    generation: 7,
    fatherId: 'g6-1',
    rank: '长子',
    briefBio: '1938-2016 | 79',
    spouses: [{ id: 's18', surname: '李', displayName: '李秀兰' }],
    shixiPageRef: 29,
  },
  {
    id: 'g7-2',
    name: '国宁',
    sex: 'male',
    generation: 7,
    fatherId: 'g6-2',
    rank: '长子',
    briefBio: '1942-2019 | 78',
    shixiPageRef: 30,
  },
  {
    id: 'g7-3',
    name: '国富',
    sex: 'male',
    generation: 7,
    fatherId: 'g6-4',
    rank: '长子',
    briefBio: '1946 | 80',
    shixiPageRef: 31,
  },
  // 八世
  {
    id: 'g8-1',
    name: '耀赞',
    sex: 'male',
    generation: 8,
    fatherId: 'g7-1',
    rank: '长子',
    briefBio: '1965 | 61',
    shixiPageRef: 32,
    continuationPageRef: 3,
  },
  {
    id: 'g8-2',
    name: '耀明',
    sex: 'male',
    generation: 8,
    fatherId: 'g7-1',
    rank: '次子',
    briefBio: '1968 | 58',
    shixiPageRef: 33,
  },
  {
    id: 'g8-3',
    name: '耀进',
    sex: 'male',
    generation: 8,
    fatherId: 'g7-2',
    rank: '长子',
    briefBio: '1970 | 56',
    shixiPageRef: 34,
  },
];

export interface LiveLayoutPreviewBundle {
  tocPage: CompiledPage;
  indexPage: CompiledPage;
  treePage: CompiledPage;
  treePage2: CompiledPage;
  tablePage: CompiledPage;
  tablePage2: CompiledPage;
  allPages: CompiledPage[];
  spreads: LivePreviewSpread[];
}

export function buildLiveLayoutPreviewPages(
  book: BookRecord,
  layout: BookLayoutConfig,
): LiveLayoutPreviewBundle {
  const resolved = resolveBookLayoutOptions(layout);
  const headerTitle = book.headerName || book.bookName || '陈氏宗谱';
  const hallName = book.hallName || '聚兴堂';
  const maxGen = Math.min(8, Math.max(5, resolved.lineageTreeGenerations || 5));

  const treePersons = SAMPLE_TREE_SEEDS.filter(
    (seed) => seed.generation <= maxGen,
  ).map((seed) => {
    const profile = selectBiographyProfile(
      resolved.biographyTemplate,
      false,
      seed.sex,
    );
    const spousePrefixCfg = profile.find((it) => it.key === 'spouses')?.prefix;
    const spouseList = seed.spouses ?? [];
    const spouseItems = buildDiaoxianSpouseItems(spouseList, {
      configuredPrefix: spousePrefixCfg,
      subjectSex: seed.sex,
      getRoleLabel: (id) => spouseList.find((s) => s.id === id)?.roleLabel,
    });
    return {
      id: seed.id,
      name: seed.name,
      sex: seed.sex,
      generation: seed.generation,
      fatherId: seed.fatherId,
      rank: seed.rank,
      briefBio: seed.briefBio,
      spousesText: formatBookSpousesText(spouseList),
      spouses: spouseItems.length > 0 ? spouseItems : undefined,
      shixiPageRef: seed.shixiPageRef,
      continuationPageRef:
        seed.generation === maxGen ? seed.continuationPageRef : undefined,
    };
  });

  const tocPage: CompiledPage = {
    pageNo: 1,
    type: 'toc',
    sectionCode: 'toc',
    headerTitle,
    eyebrowTitle: '',
    hallName,
    volumeTitle: '卷首',
    chapterTitle: '',
    banxinTitle: '',
    title: '目录',
    tocEntries: [
      { title: '卷首', sectionLabel: '卷首', level: 1, pageNo: 1 },
      { title: '凡例与修谱纪要', sectionLabel: '卷首', level: 2, pageNo: 1 },
      { title: '世系', sectionLabel: '世系', level: 1, pageNo: 2 },
      { title: '族丁笔画检索表', sectionLabel: '世系', level: 2, pageNo: 2 },
      { title: '世系吊线图（一至六世）', sectionLabel: '世系', level: 2, pageNo: 3 },
      { title: '世系吊线图（续页）', sectionLabel: '世系', level: 3, pageNo: 4 },
      { title: '世系行传（十八世）', sectionLabel: '世系', level: 2, pageNo: 5 },
      { title: '世系行传（十九世）', sectionLabel: '世系', level: 3, pageNo: 6 },
      { title: '附录', sectionLabel: '附录', level: 1, pageNo: 12 },
      { title: '家训族规与字辈派语', sectionLabel: '附录', level: 2, pageNo: 12 },
    ],
  };

  const seedById = new Map(SAMPLE_TREE_SEEDS.map((s) => [s.id, s]));
  const indexRows = SAMPLE_TREE_SEEDS.map((seed, idx) => ({
    name: `${book.bookName.slice(0, 1) || '陈'}${seed.name}`,
    generation: seed.generation,
    fatherName: seed.fatherId ? (seedById.get(seed.fatherId)?.name ?? '—') : '始祖',
    pageRef: seed.shixiPageRef || 5 + (idx % 4),
  }));

  const indexPage: CompiledPage = {
    pageNo: 2,
    type: 'lineage_index',
    sectionCode: 'lineage',
    headerTitle,
    eyebrowTitle: '索引',
    hallName,
    volumeTitle: '卷一',
    chapterTitle: '检索表',
    banxinTitle: '检索表',
    title: '检索表',
    lineageStyle: layout.lineageStyle,
    indexRows,
  };

  const treePage: CompiledPage = {
    pageNo: 3,
    type: 'lineage_tree',
    sectionCode: 'lineage',
    headerTitle,
    eyebrowTitle: '世系吊线图',
    hallName,
    volumeTitle: '卷一',
    chapterTitle: '世系吊线图',
    banxinTitle: '世系吊线图',
    title: '世系吊线图',
    lineageStyle: layout.lineageStyle,
    treePersons,
  };

  const shiftGen = Math.max(2, maxGen - 2);
  const treePersonsPage2 = treePersons.map((p, idx) => ({
    ...p,
    id: `p2-${p.id}`,
    fatherId: p.fatherId ? `p2-${p.fatherId}` : null,
    generation: p.generation + shiftGen,
    continuationFromPageRef: idx === 0 ? 3 : undefined,
    continuationPageRef: undefined,
  }));

  const treePage2: CompiledPage = {
    pageNo: 4,
    type: 'lineage_tree',
    sectionCode: 'lineage',
    headerTitle,
    eyebrowTitle: '世系吊线图',
    hallName,
    volumeTitle: '卷一',
    chapterTitle: '世系吊线图（续）',
    banxinTitle: '世系吊线图',
    title: '世系吊线图（续）',
    lineageStyle: layout.lineageStyle,
    treePersons: treePersonsPage2,
  };

  // 使用与「行传设置」弹窗同源的富示例数据，确保任何行传模板改动立即同步呈现
  const sampleSet = getBiographyPreviewSampleSet();
  const maleTarget = sampleSet.persons.find(
    (p) => p.id === sampleSet.rolePersonIds.maleMember,
  );
  const femaleTarget = sampleSet.persons.find(
    (p) => p.id === sampleSet.rolePersonIds.femaleMember,
  );
  const previewRegisterVariant = getLineageStyleStrategy(
    layout.lineageStyle,
  ).resolveRegisterLayout(
    resolved.registerDirection,
    resolved.headerStyle,
    resolved.registerStyle,
  );
  const isEulerPreview = previewRegisterVariant === 'euler_vertical_grid';
  const isEulerGridPreview =
    previewRegisterVariant === 'euler_vertical_grid' ||
    previewRegisterVariant === 'euler_horizontal_grid';

  const maleChildrenCfg = selectBiographyProfile(
    resolved.biographyTemplate,
    false,
    'male',
  ).find((i) => i.key === 'children');
  const femaleChildrenCfg = selectBiographyProfile(
    resolved.biographyTemplate,
    false,
    'female',
  ).find((i) => i.key === 'children');
  const extractEulerChildCfg = (cfg?: { prefix?: string; suffix?: string }) => ({
    leadPrefix:
      unescapeBiographyAffix(cfg?.prefix).replace(/^\n+|\n+$/g, '').trim() ||
      '生',
    suffixTemplate: unescapeBiographyAffix(cfg?.suffix)
      .replace(/^\n+|\n+$/g, '')
      .trim(),
  });
  const previewChildPageMap = new Map<string, number>([
    ['sample-son', 5],
    ['sample-son-2', 6],
    ['sample-female-member', 5],
  ]);

  const memberRuns = maleTarget
    ? generatePersonBiographyRuns(
        maleTarget,
        sampleSet.persons,
        sampleSet.graphIndex,
        {
          clanSurname: sampleSet.clanSurname,
          format: {
            template: resolved.biographyTemplate,
            lineageStyle: layout.lineageStyle,
            biographyPunctuation: resolved.biographyPunctuation,
            childrenPunctuation: resolved.childrenPunctuation,
            omitHeaderIdentity: true,
            ...(isEulerPreview
              ? { eulerStructuredChildren: true }
              : { childPageById: previewChildPageMap }),
          },
        },
      )
    : [];
  const femaleRuns = femaleTarget
    ? generatePersonBiographyRuns(
        femaleTarget,
        sampleSet.persons,
        sampleSet.graphIndex,
        {
          clanSurname: sampleSet.clanSurname,
          format: {
            template: resolved.biographyTemplate,
            lineageStyle: layout.lineageStyle,
            biographyPunctuation: resolved.biographyPunctuation,
            childrenPunctuation: resolved.childrenPunctuation,
            omitHeaderIdentity: true,
            ...(isEulerPreview
              ? { eulerStructuredChildren: true }
              : { childPageById: previewChildPageMap }),
          },
        },
      )
    : [];

  const memberSummary = memberRuns.map((r) => r.text).join('');
  const femaleSummary = femaleRuns.map((r) => r.text).join('');

  let tablePage: CompiledPage = {
    pageNo: 5,
    type: 'lineage_table',
    sectionCode: 'lineage',
    headerTitle,
    eyebrowTitle: '世系行传',
    hallName,
    chapterTitle: '世系行传',
    banxinTitle: '世系行传',
    title: '世系行传',
    lineageStyle: layout.lineageStyle,
    lineageEntries: [
      {
        id: 'sample-m-1',
        name: '明远',
        surname: '陈',
        aliasesText: '字敬之，号松溪',
        generation: 18,
        rank: '长子',
        fatherName: '世松',
        fatherPageRef: 1,
        spousesText: '李秀兰、王桂芬',
        spouseFallbackPrefix: '配',
        summaryText: memberSummary,
        summaryRuns: memberRuns,
        childrenNames: ['建国', '建华', '秀梅'],
        childrenRefs: [
          { name: '建国', sex: 'male', pageRef: 5 },
          { name: '建华', sex: 'male', pageRef: 6 },
          { name: '秀梅', sex: 'female', pageRef: 7 },
        ],
      },
      {
        id: 'sample-f-1',
        name: '秀英',
        surname: '陈',
        generation: 18,
        rank: '长女',
        fatherName: '世松',
        fatherPageRef: 1,
        spousesText: '张志强',
        spouseFallbackPrefix: '适',
        summaryText: femaleSummary,
        summaryRuns: femaleRuns,
        childrenNames: ['志远'],
        childrenRefs: [{ name: '志远', sex: 'male', pageRef: 8 }],
      },
    ],
  };

  let tablePage2: CompiledPage = {
    pageNo: 6,
    type: 'lineage_table',
    sectionCode: 'lineage',
    headerTitle,
    eyebrowTitle: '世系行传',
    hallName,
    volumeTitle: '卷一',
    chapterTitle: '世系行传',
    banxinTitle: '世系行传',
    title: '世系行传',
    lineageStyle: layout.lineageStyle,
    lineageEntries: [
      {
        id: 'sample-m-2',
        name: '建国',
        surname: '陈',
        aliasesText: '字振邦',
        generation: 19,
        rank: '长子',
        fatherName: '明远',
        fatherPageRef: 5,
        spousesText: '周敏',
        spouseFallbackPrefix: '配',
        summaryText: '明远长子，生于一九六四年甲辰岁仲春，大学本科，任职省城建筑设计院高级工程师。配周敏，生一子文博、一女思涵。',
        childrenNames: ['文博', '思涵'],
        childrenRefs: [
          { name: '文博', sex: 'male', pageRef: 9 },
          { name: '思涵', sex: 'female', pageRef: 9 },
        ],
      },
      {
        id: 'sample-m-3',
        name: '建华',
        surname: '陈',
        aliasesText: '字景行',
        generation: 19,
        rank: '次子',
        fatherName: '明远',
        fatherPageRef: 5,
        spousesText: '林芳',
        spouseFallbackPrefix: '配',
        summaryText: '明远次子，生于一九六七年丁未岁季秋，师范毕业，执教乡里三十余载，热心宗族修谱事务。配林芳，生一子文杰。',
        childrenNames: ['文杰'],
        childrenRefs: [{ name: '文杰', sex: 'male', pageRef: 10 }],
      },
    ],
  };

  if (isEulerGridPreview) {
    const eulerSampleEntries = [
      {
        id: 'sample-m-1',
        name: '明远',
        surname: '陈',
        aliasesText: '字敬之，号松溪',
        generation: 18,
        rank: '长子',
        fatherName: '世松',
        fatherPageRef: 1,
        spousesText: '李秀兰、王桂芬',
        spouseFallbackPrefix: '配',
        summaryText: memberSummary,
        summaryRuns: memberRuns,
        childrenNames: ['建国', '建华', '秀英'],
        childrenRefs: [
          { id: 'sample-m-2', name: '建国', sex: 'male' as const, pageRef: 5 },
          { id: 'sample-m-3', name: '建华', sex: 'male' as const, pageRef: 6 },
          { id: 'sample-f-1', name: '秀英', sex: 'female' as const, pageRef: 5 },
        ],
        eulerChildrenConfig: extractEulerChildCfg(maleChildrenCfg),
      },
      {
        id: 'sample-m-2',
        name: '建国',
        surname: '陈',
        aliasesText: '字振邦',
        generation: 19,
        rank: '长子',
        fatherName: '明远',
        fatherPageRef: 5,
        spousesText: '周敏',
        spouseFallbackPrefix: '配',
        summaryText:
          '明远长子，生于一九六四年甲辰岁仲春，大学本科毕业，任职省城建筑设计院高级工程师，历任总工程师兼规划所所长，主持多项重点工程并多次获省部级奖励，热心宗族修谱公益事业。配周敏，生一子文博、一女思涵。',
        childrenNames: ['文博', '思涵'],
        childrenRefs: [
          { name: '文博', sex: 'male' as const, pageRef: 5 },
          { name: '思涵', sex: 'female' as const, pageRef: 5 },
        ],
      },
      {
        id: 'sample-m-4',
        name: '文博',
        surname: '陈',
        generation: 20,
        rank: '长子',
        fatherName: '建国',
        fatherPageRef: 5,
        summaryText: '建国长子，生于一九九一年辛未岁冬月，硕士研究生毕业，现居北京从事信息技术研发工作。',
        childrenNames: [],
      },
      {
        id: 'sample-m-5',
        name: '思涵',
        surname: '陈',
        generation: 20,
        rank: '长女',
        fatherName: '建国',
        fatherPageRef: 5,
        summaryText: '建国长女，生于一九九四年甲戌岁孟夏，大学毕业后供职于公立医院儿科。',
        childrenNames: [],
      },
      {
        id: 'sample-m-3',
        name: '建华',
        surname: '陈',
        aliasesText: '字景行',
        generation: 19,
        rank: '次子',
        fatherName: '明远',
        fatherPageRef: 5,
        spousesText: '林芳',
        spouseFallbackPrefix: '配',
        summaryText:
          '明远次子，生于一九六七年丁未岁季秋，师范毕业，执教乡里三十余载，桃李满门，晚年协助整理家族旧谱与碑铭史料，颇有功绩。配林芳，生一子文杰。',
        childrenNames: ['文杰'],
        childrenRefs: [{ name: '文杰', sex: 'male' as const, pageRef: 6 }],
      },
      {
        id: 'sample-m-6',
        name: '文杰',
        surname: '陈',
        generation: 20,
        rank: '长子',
        fatherName: '建华',
        fatherPageRef: 6,
        summaryText: '建华长子，生于一九九五年乙亥岁仲秋，大学本科，现供职于市水利设计院。',
        childrenNames: [],
      },
      {
        id: 'sample-f-1',
        name: '秀英',
        surname: '陈',
        generation: 19,
        rank: '长女',
        fatherName: '明远',
        fatherPageRef: 5,
        spousesText: '张志强',
        spouseFallbackPrefix: '适',
        summaryText: femaleSummary,
        summaryRuns: femaleRuns,
        childrenNames: ['志远'],
        childrenRefs: [{ name: '志远', sex: 'male' as const, pageRef: 6 }],
        eulerChildrenConfig: extractEulerChildCfg(femaleChildrenCfg),
      },
    ];
    const eulerParents = new Map<string, string | null>([
      ['sample-m-1', null],
      ['sample-m-2', 'sample-m-1'],
      ['sample-m-4', 'sample-m-2'],
      ['sample-m-5', 'sample-m-2'],
      ['sample-m-3', 'sample-m-1'],
      ['sample-m-6', 'sample-m-3'],
      ['sample-f-1', 'sample-m-1'],
    ]);
    const eulerRes = buildEulerRegisterPages({
      entries: eulerSampleEntries,
      parentByPersonId: eulerParents,
      layout,
      showBiography: resolved.showBiography,
      photoDisplayMode: resolved.photoDisplayMode,
      firstPageNo: 5,
      firstPageIndex: 1,
      startsWithCover: true,
      hasPageTitle: resolved.headerStyle === 'none',
      rootAncestorName: '明远',
      baseTitle: '世系行传',
      direction:
        previewRegisterVariant === 'euler_horizontal_grid'
          ? 'horizontal'
          : 'vertical',
    });
    if (eulerRes.pages[0]) {
      tablePage = {
        ...tablePage,
        lineageEntries: eulerRes.pages[0].entries,
        eulerGridPage: eulerRes.pages[0].eulerGridPage,
      };
    }
    if (eulerRes.pages[1]) {
      tablePage2 = {
        ...tablePage2,
        lineageEntries: eulerRes.pages[1].entries,
        eulerGridPage: eulerRes.pages[1].eulerGridPage,
      };
    }
  }

  const allPages: CompiledPage[] = [
    tocPage,
    indexPage,
    treePage,
    treePage2,
    tablePage,
    tablePage2,
  ];
  const spreads: LivePreviewSpread[] = [
    { id: 'toc_index', label: '目录 · 检索表', pages: [tocPage, indexPage] },
    { id: 'lineage_tree', label: '吊线图双页', pages: [treePage, treePage2] },
    { id: 'lineage_table', label: '世系表双页', pages: [tablePage, tablePage2] },
  ];

  return {
    tocPage,
    indexPage,
    treePage,
    treePage2,
    tablePage,
    tablePage2,
    allPages,
    spreads,
  };
}
