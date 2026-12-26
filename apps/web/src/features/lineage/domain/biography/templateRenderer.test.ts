import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, test } from 'vitest';
import type { BookBiographyItemConfig, BookPunctuationStyle } from '@yunpu/shared';
import type { PersonDto } from '../../api';
import {
  getPresetBiographyTemplate,
  type ResolvedBiographyTemplate,
} from '../biographyTemplate';
import { buildLineageGraphIndex } from '../lineageGraphIndex';
import { generateTemplateBiographyRuns } from './templateRenderer';

const ALL_17_COMMON_ITEMS: BookBiographyItemConfig[] = [
  { key: 'zi', enabled: true, prefix: '字' },
  { key: 'hao', enabled: true, prefix: '号' },
  { key: 'title', enabled: true, prefix: '衔' },
  { key: 'common_name', enabled: true, prefix: '又名' },
  { key: 'other_names', enabled: true, prefix: '别称' },
  { key: 'birth_date', enabled: true, suffix: '生', format: { dateStyle: 'gregorian' } },
  { key: 'birth_place', enabled: true, prefix: '生于' },
  { key: 'education', enabled: true },
  { key: 'career', enabled: true },
  { key: 'residence', enabled: true },
  { key: 'other_facts', enabled: true },
  { key: 'death_date', enabled: true, suffix: '殁', format: { dateStyle: 'gregorian' } },
  { key: 'age', enabled: true, prefix: '享年', suffix: '岁' },
  { key: 'posthumous', enabled: true, prefix: '谥' },
  { key: 'burial_place', enabled: true, prefix: '葬于' },
  { key: 'cremation', enabled: true, prefix: '火葬于' },
  { key: 'reburial', enabled: true, prefix: '迁葬于' },
];

function makeSpouseRelation(
  id: string,
  fromPersonId: string,
  toPersonId: string,
) {
  return {
    id,
    projectId: 'proj-1',
    lineageId: 'lin-1',
    kind: 'spouse' as const,
    fromPersonId,
    toPersonId,
    sortOrder: 0,
  };
}

function makeFullPerson(
  id: string,
  displayName: string,
  surname: string,
  sex: 'male' | 'female',
): PersonDto {
  return {
    id,
    projectId: 'proj-1',
    lineageId: 'lin-1',
    displayName,
    surname,
    sex,
    isLiving: false,
    birthYear: 1920,
    deathYear: 1995,
    birthPlace: '桐梓毛台',
    burialPlace: '青山祖茔',
    names: [
      { id: `${id}-zi`, personId: id, projectId: 'proj-1', kind: 'zi', value: '子敬', label: '字', isPrimary: false, sortOrder: 0 },
      { id: `${id}-hao`, personId: id, projectId: 'proj-1', kind: 'hao', value: '松涛', label: '号', isPrimary: false, sortOrder: 1 },
      { id: `${id}-title`, personId: id, projectId: 'proj-1', kind: 'title', value: '研究员', label: '头衔', isPrimary: false, sortOrder: 2 },
      { id: `${id}-common`, personId: id, projectId: 'proj-1', kind: 'common', value: '安民', label: '常用名', isPrimary: false, sortOrder: 3 },
      { id: `${id}-aka`, personId: id, projectId: 'proj-1', kind: 'aka', value: '小安', label: '别名', isPrimary: false, sortOrder: 4 },
      { id: `${id}-post`, personId: id, projectId: 'proj-1', kind: 'posthumous', value: '文正', label: '谥号', isPrimary: false, sortOrder: 5 },
    ],
    events: [
      {
        id: `${id}-birth`,
        projectId: 'proj-1',
        personId: id,
        relationId: null,
        type: 'birth',
        subType: null,
        structuredDate: null,
        structuredPlace: null,
        place: '桐梓毛台',
        description: null,
        sortOrder: 0,
      },
      {
        id: `${id}-burial`,
        projectId: 'proj-1',
        personId: id,
        relationId: null,
        type: 'burial',
        subType: null,
        structuredDate: null,
        structuredPlace: null,
        place: '青山祖茔',
        description: null,
        sortOrder: 1,
      },
      {
        id: `${id}-edu`,
        projectId: 'proj-1',
        personId: id,
        relationId: null,
        type: 'education',
        subType: null,
        structuredDate: null,
        structuredPlace: null,
        place: null,
        agency: '县立中学',
        description: '毕业',
        sortOrder: 0,
      },
      {
        id: `${id}-career`,
        projectId: 'proj-1',
        personId: id,
        relationId: null,
        type: 'occupation',
        subType: null,
        structuredDate: null,
        structuredPlace: null,
        place: null,
        agency: '县中学',
        description: '教员',
        sortOrder: 1,
      },
      {
        id: `${id}-res`,
        projectId: 'proj-1',
        personId: id,
        relationId: null,
        type: 'residence',
        subType: null,
        structuredDate: null,
        structuredPlace: null,
        place: '贵阳市',
        description: null,
        sortOrder: 2,
      },
      {
        id: `${id}-other`,
        projectId: 'proj-1',
        personId: id,
        relationId: null,
        type: 'custom',
        subType: null,
        structuredDate: null,
        structuredPlace: null,
        place: null,
        description: '热心族务',
        sortOrder: 3,
      },
      {
        id: `${id}-cr`,
        projectId: 'proj-1',
        personId: id,
        relationId: null,
        type: 'cremation',
        subType: null,
        structuredDate: null,
        structuredPlace: null,
        place: '市殡仪馆',
        description: null,
        sortOrder: 4,
      },
      {
        id: `${id}-rb`,
        projectId: 'proj-1',
        personId: id,
        relationId: null,
        type: 'reburial',
        subType: null,
        structuredDate: null,
        structuredPlace: null,
        place: '新山公墓',
        description: null,
        sortOrder: 5,
      },
    ],
    attributes: [],
    version: 1,
  } as unknown as PersonDto;
}

function makeTemplate(
  memberItems: BookBiographyItemConfig[],
  spouseItems: BookBiographyItemConfig[],
): ResolvedBiographyTemplate {
  return {
    splitByGender: true,
    overrideManualBiography: false,
    customized: true,
    member: memberItems,
    spouse: spouseItems,
    maleMember: memberItems,
    femaleMember: memberItems,
    maleSpouse: spouseItems,
    femaleSpouse: spouseItems,
  };
}

function joinRuns(runs: Array<{ text: string }>): string {
  return runs.map((r) => r.text).join('');
}

describe('templateRenderer', () => {
  test('renders all 17 common person fields identically for main person and spouse', () => {
    const member = makeFullPerson('p-main', '陈明', '陈', 'male');
    const spouse = makeFullPerson('p-spouse', '李秀兰', '李', 'female');
    const persons = [member, spouse];
    const graphIndex = buildLineageGraphIndex({
      persons,
      relations: [makeSpouseRelation('rel-sp', member.id, spouse.id) as never],
    });

    const memberOnlyTpl = makeTemplate(ALL_17_COMMON_ITEMS, []);
    const spouseOnlyTpl = makeTemplate(
      [{ key: 'spouses', enabled: true, prefix: '配' }],
      ALL_17_COMMON_ITEMS,
    );

    const mainText = joinRuns(
      generateTemplateBiographyRuns(
        member,
        persons,
        graphIndex,
        {
          clanSurname: '陈',
          format: {
            omitHeaderIdentity: true,
            biographyPunctuation: 'punctuation_no_period',
          },
        },
        memberOnlyTpl,
      ),
    );
    const withSpouseText = joinRuns(
      generateTemplateBiographyRuns(
        member,
        persons,
        graphIndex,
        {
          clanSurname: '陈',
          format: {
            omitHeaderIdentity: true,
            biographyPunctuation: 'punctuation_no_period',
          },
        },
        spouseOnlyTpl,
      ),
    );

    assert.ok(withSpouseText.startsWith('配李秀兰，'), withSpouseText);
    const spouseDetailText = withSpouseText.slice('配李秀兰，'.length);
    assert.equal(spouseDetailText, mainText);
    for (const token of [
      '字子敬',
      '号松涛',
      '衔研究员',
      '又名安民',
      '别称小安',
      '1920年生',
      '生于桐梓毛台',
      '县立中学',
      '教员',
      '贵阳市',
      '热心族务',
      '1995年殁',
      '享年76岁',
      '谥文正',
      '葬于青山祖茔',
      '火葬于市殡仪馆',
      '迁葬于新山公墓',
    ]) {
      assert.ok(spouseDetailText.includes(token), `missing ${token} in ${spouseDetailText}`);
    }
  });

  test('emits missingVitals fallbacks for main person but omits them for spouse', () => {
    const member = {
      id: 'p-empty-main',
      projectId: 'proj-1',
      lineageId: 'lin-1',
      displayName: '陈空',
      surname: '陈',
      sex: 'male',
      isLiving: false,
      names: [],
      events: [],
      attributes: [],
      version: 1,
    } as unknown as PersonDto;
    const spouse = {
      id: 'p-empty-spouse',
      projectId: 'proj-1',
      lineageId: 'lin-1',
      displayName: '王氏',
      surname: '王',
      sex: 'female',
      isLiving: false,
      names: [],
      events: [],
      attributes: [],
      version: 1,
    } as unknown as PersonDto;
    const persons = [member, spouse];
    const graphIndex = buildLineageGraphIndex({
      persons,
      relations: [
        makeSpouseRelation('rel-sp-empty', member.id, spouse.id) as never,
      ],
    });
    const tpl = getPresetBiographyTemplate('classical');

    const text = joinRuns(
      generateTemplateBiographyRuns(
        member,
        persons,
        graphIndex,
        {
          clanSurname: '陈',
          format: { biographyPunctuation: 'punctuation' },
        },
        tpl,
      ),
    );
    assert.ok(text.includes('生卒失考'), text);
    assert.ok(text.includes('配王氏。'), text);
    assert.ok(!text.includes('配王氏，生卒失考'), text);
  });

  test('supports all 4 biographyPunctuation modes for main person and spouse without inserting periods inside spouse details', () => {
    const member = makeFullPerson('p-punct-main', '陈明', '陈', 'male');
    const spouse = makeFullPerson('p-punct-sp', '李秀兰', '李', 'female');
    const persons = [member, spouse];
    const graphIndex = buildLineageGraphIndex({
      persons,
      relations: [
        makeSpouseRelation('rel-sp-punct', member.id, spouse.id) as never,
      ],
    });
    const tpl = makeTemplate(
      [
        { key: 'birth_date', enabled: true, suffix: '生', format: { dateStyle: 'gregorian' } },
        { key: 'spouses', enabled: true, prefix: '配' },
      ],
      [
        { key: 'birth_date', enabled: true, suffix: '生', format: { dateStyle: 'gregorian' } },
        { key: 'death_date', enabled: true, suffix: '殁', format: { dateStyle: 'gregorian' } },
      ],
    );

    const expectedByMode: Record<BookPunctuationStyle, string> = {
      punctuation: '1920年生。配李秀兰，1920年生，1995年殁。',
      punctuation_no_period: '1920年生，配李秀兰，1920年生，1995年殁',
      punctuation_ellipsis: '1920年生。配李秀兰，1920年生，1995年殁。',
      space: '1920年生 配李秀兰 1920年生 1995年殁',
      none: '1920年生配李秀兰1920年生1995年殁',
    };

    for (const mode of Object.keys(expectedByMode) as BookPunctuationStyle[]) {
      const actual = joinRuns(
        generateTemplateBiographyRuns(
          member,
          persons,
          graphIndex,
          {
            clanSurname: '陈',
            format: {
              omitHeaderIdentity: true,
              biographyPunctuation: mode,
            },
          },
          tpl,
        ),
      );
      assert.equal(actual, expectedByMode[mode], `mode=${mode}`);
    }
  });

  test('preserves leading newline on first spouse detail item right after spouse name', () => {
    const member = makeFullPerson('p-nl-main', '陈明', '陈', 'male');
    const spouse = makeFullPerson('p-nl-sp', '李秀兰', '李', 'female');
    const persons = [member, spouse];
    const graphIndex = buildLineageGraphIndex({
      persons,
      relations: [
        makeSpouseRelation('rel-sp-nl', member.id, spouse.id) as never,
      ],
    });
    const tpl = makeTemplate(
      [{ key: 'spouses', enabled: true, prefix: '配' }],
      [
        { key: 'birth_date', enabled: true, prefix: '\\n', suffix: '生', format: { dateStyle: 'gregorian' } },
        { key: 'death_date', enabled: true, suffix: '殁', format: { dateStyle: 'gregorian' } },
      ],
    );

    const actual = joinRuns(
      generateTemplateBiographyRuns(
        member,
        persons,
        graphIndex,
        {
          clanSurname: '陈',
          format: {
            omitHeaderIdentity: true,
            biographyPunctuation: 'punctuation',
          },
        },
        tpl,
      ),
    );
    assert.equal(actual, '配李秀兰\n1920年生，1995年殁。');
  });

  test('removes shallow biographyTemplateConfig.ts after inlining into BiographyTemplateModal.tsx', () => {
    const configFile = resolve(
      __dirname,
      '../../../books/components/biographyTemplateConfig.ts',
    );
    assert.equal(existsSync(configFile), false);
  });
});
