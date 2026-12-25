import assert from 'node:assert/strict';
import { describe, test } from 'vitest';
import type { PersonDto } from '../api';
import { buildLineageGraphIndex } from './lineageGraphIndex';
import {
  applyBiographyAffixes,
  applyBiographyPrefix,
  applyBiographySuffix,
  formatChildPageSuffix,
  getBiographyPreviewSampleSet,
  getDefaultBiographyTemplate,
  getPresetBiographyTemplate,
  resolveBiographyTemplate,
  selectBiographyProfile,
  unescapeBiographyAffix,
} from './biographyTemplate';
import { generatePersonBiography, generatePersonBiographyRuns } from './personBiographyGenerator';

describe('biographyTemplate', () => {
  test('applies idempotent prefixes without duplication', () => {
    assert.equal(applyBiographyPrefix('子敬', '字'), '字子敬');
    assert.equal(applyBiographyPrefix('字子敬', '字'), '字子敬');
    assert.equal(applyBiographyPrefix('青山祖茔', '葬'), '葬青山祖茔');
    assert.equal(applyBiographyPrefix('葬青山祖茔', '葬'), '葬青山祖茔');
    assert.equal(applyBiographyPrefix('文正', '谥号：'), '谥号：文正');
    assert.equal(applyBiographyPrefix('谥号文正', '谥号：'), '谥号文正');
    assert.equal(applyBiographyPrefix('本科', ''), '本科');
  });

  test('provides distinct default presets for euler, classical (苏式文言), and vernacular (白话)', () => {
    const euler = getDefaultBiographyTemplate('euler');
    const classical = getDefaultBiographyTemplate('su');
    const vernacular = getDefaultBiographyTemplate('modern_double');
    assert.deepEqual(euler, getPresetBiographyTemplate('euler'));
    assert.deepEqual(classical, getPresetBiographyTemplate('classical'));
    assert.deepEqual(vernacular, getPresetBiographyTemplate('vernacular'));

    // 欧式默认：带 \n 换行与 [页$page] 子女页码后缀
    assert.equal(euler.maleMember.find((i) => i.key === 'spouses')?.prefix, '\\n配');
    assert.equal(euler.femaleMember.find((i) => i.key === 'spouses')?.prefix, '\\n适');
    assert.equal(euler.maleMember.find((i) => i.key === 'children')?.prefix, '\\n');
    assert.equal(euler.maleMember.find((i) => i.key === 'children')?.suffix, '[页$page]');
    assert.equal(euler.maleSpouse.find((i) => i.key === 'birth_date')?.prefix, '\\n');
    assert.equal(euler.femaleSpouse.find((i) => i.key === 'birth_date')?.prefix, '\\n');

    // 苏式文言版默认：不带 \n / [页$page]
    assert.equal(classical.member.find((i) => i.key === 'birth_date')?.suffix, '生');
    assert.equal(classical.member.find((i) => i.key === 'birth_date')?.format?.dateStyle, 'three_era');
    assert.equal(classical.member.find((i) => i.key === 'death_date')?.suffix, '殁');
    assert.equal(classical.member.find((i) => i.key === 'age')?.format?.ageConvention, 'virtual');
    assert.equal(classical.member.find((i) => i.key === 'birth_place')?.prefix, '生于');
    assert.equal(classical.member.find((i) => i.key === 'burial_place')?.prefix, '葬于');
    assert.equal(classical.member.find((i) => i.key === 'spouses')?.prefix, '配');
    assert.equal(classical.femaleMember.find((i) => i.key === 'spouses')?.prefix, '适');
    assert.equal(classical.maleMember.find((i) => i.key === 'children')?.suffix, '');

    // 白话版默认
    assert.equal(vernacular.member.find((i) => i.key === 'birth_date')?.suffix, '出生');
    assert.equal(vernacular.member.find((i) => i.key === 'birth_date')?.format?.dateStyle, 'gregorian');
    assert.equal(vernacular.member.find((i) => i.key === 'death_date')?.suffix, '去世');
    assert.equal(vernacular.member.find((i) => i.key === 'age')?.format?.ageConvention, 'actual');
    assert.equal(vernacular.member.find((i) => i.key === 'birth_place')?.prefix, '出生地：');
    assert.equal(vernacular.member.find((i) => i.key === 'burial_place')?.prefix, '安葬于');
    assert.equal(vernacular.member.find((i) => i.key === 'spouses')?.prefix, '配偶：');
    assert.equal(vernacular.femaleMember.find((i) => i.key === 'spouses')?.prefix, '配偶：');
    assert.equal(vernacular.member.find((i) => i.key === 'education')?.prefix, '');

    // 20 项族人 / 16 项配偶清单、默认禁用项及顺序校验
    assert.equal(classical.maleMember.length, 20);
    assert.equal(classical.femaleMember.length, 20);
    assert.equal(classical.maleSpouse.length, 16);
    assert.equal(classical.femaleSpouse.length, 16);
    assert.equal(classical.splitByGender, true);
    assert.equal(classical.maleMember.find((i) => i.key === 'generation_word')?.enabled, false);
    assert.equal(classical.maleMember.find((i) => i.key === 'generation_word')?.suffix, '字辈');
    assert.equal(classical.maleMember.find((i) => i.key === 'posthumous')?.enabled, false);
    assert.equal(classical.maleMember.find((i) => i.key === 'common_name')?.prefix, '又名');
    assert.equal(classical.maleMember.find((i) => i.key === 'other_names')?.prefix, '');
    assert.equal(classical.maleMember.find((i) => i.key === 'cremation')?.prefix, '火葬于');
    assert.equal(classical.maleMember.find((i) => i.key === 'reburial')?.prefix, '迁葬于');
    assert.equal(classical.maleMember.find((i) => i.key === 'other_facts'), undefined);
    assert.equal(classical.maleSpouse.find((i) => i.key === 'other_facts'), undefined);
    assert.deepEqual(
      classical.maleMember.map((i) => i.key),
      [
        'rank',
        'zi',
        'hao',
        'generation_word',
        'title',
        'common_name',
        'other_names',
        'birth_date',
        'birth_place',
        'education',
        'career',
        'residence',
        'death_date',
        'age',
        'posthumous',
        'burial_place',
        'cremation',
        'reburial',
        'spouses',
        'children',
      ],
    );
    const keys = classical.member.map((i) => i.key);
    assert.ok(keys.indexOf('birth_place') < keys.indexOf('education'));
    assert.ok(keys.indexOf('residence') < keys.indexOf('death_date'));
  });

  test('falls back cleanly from legacy biographyFields when biographyTemplate is absent', () => {
    const resolved = resolveBiographyTemplate(
      undefined,
      ['birth_date', 'children'],
      'euler',
    );
    const enabledKeys = resolved.member
      .filter((i) => i.enabled)
      .map((i) => i.key);
    assert.deepEqual(enabledKeys, ['birth_date', 'children']);
  });

  test('reorders items, toggles visibility, and recursively applies spouse template', () => {
    const sample = getBiographyPreviewSampleSet();
    const maleMember = sample.persons.find(
      (p) => p.id === sample.rolePersonIds.maleMember,
    )!;

    const template = getDefaultBiographyTemplate('modern_double');
    // 关闭「号」「常用名」「别名」，自定义「职业任职」前缀为「曾任」，并把「配偶」的「职业任职」打开
    const nextItems = template.maleMember.map((item) => {
      if (item.key === 'hao' || item.key === 'common_name' || item.key === 'other_names') {
        return { ...item, enabled: false };
      }
      if (item.key === 'career') {
        return { ...item, prefix: '曾任' };
      }
      return item;
    });
    template.member = nextItems;
    template.maleMember = nextItems;

    const bio = generatePersonBiography(
      maleMember,
      sample.persons,
      sample.graphIndex,
      {
        clanSurname: sample.clanSurname,
        format: {
          template,
          lineageStyle: 'modern_double',
          biographyPunctuation: 'punctuation',
          childrenPunctuation: 'punctuation',
          birthDateFormat: 'born_in',
          deathDateFormat: 'died_in',
        },
      },
    );

    assert.ok(bio.includes('字子敬'));
    assert.ok(!bio.includes('松涛'));
    assert.ok(!bio.includes('陈安'));
    assert.ok(bio.includes('曾任县中学高级教师'));
    assert.ok(bio.includes('配偶：李秀兰'));
    assert.ok(bio.includes('王桂芬'));
    assert.ok(bio.includes('毛台青山祖茔'));
    assert.ok(!bio.includes('与夫合葬'));
    assert.ok(bio.includes('卫生院医师'));
  });

  test('supports gender-specific profiles when splitByGender is enabled', () => {
    const tpl = getDefaultBiographyTemplate('euler');
    tpl.splitByGender = true;
    tpl.femaleMember = tpl.femaleMember.map((item) =>
      item.key === 'education' ? { ...item, prefix: '学业：' } : item,
    );
    const pickedFemale = selectBiographyProfile(tpl, false, 'female');
    const pickedMale = selectBiographyProfile(tpl, false, 'male');
    assert.equal(
      pickedFemale.find((i) => i.key === 'education')?.prefix,
      '学业：',
    );
    assert.equal(pickedMale.find((i) => i.key === 'education')?.prefix, '');
  });

  test('ADR-0121: supports item-level prefix, suffix, separator, bold, and rich runs', () => {
    assert.equal(applyBiographySuffix('1950年', '生'), '1950年生');
    assert.equal(applyBiographySuffix('1950年生', '生'), '1950年生');
    assert.equal(applyBiographyAffixes('76', '享年', '岁'), '享年76岁');

    const sample = getBiographyPreviewSampleSet();
    const maleMember = sample.persons.find(
      (p) => p.id === sample.rolePersonIds.maleMember,
    )!;
    const tpl = getDefaultBiographyTemplate('euler');
    const mutated = tpl.maleMember.map((item) => {
      if (item.key === 'zi') {
        return { ...item, separator: 'space' as const };
      }
      if (item.key === 'hao') {
        return { ...item, separator: 'none' as const };
      }
      if (item.key === 'birth_date') {
        return { ...item, prefix: '生于', suffix: '', bold: true, separator: 'newline' as const };
      }
      if (item.key === 'career') {
        return { ...item, prefix: '曾任', suffix: '；', separator: 'newline' as const };
      }
      if (item.key === 'spouses') {
        return { ...item, bold: true, separator: 'newline' as const };
      }
      if (item.key === 'children') {
        // 末项后接换行不应在整段末尾留下悬空换行
        return { ...item, separator: 'newline' as const };
      }
      return item;
    });
    tpl.member = mutated;
    tpl.maleMember = mutated;

    const runs = generatePersonBiographyRuns(
      maleMember,
      sample.persons,
      sample.graphIndex,
      {
        clanSurname: sample.clanSurname,
        format: { template: tpl, lineageStyle: 'euler' },
      },
    );
    const fullText = runs.map((r) => r.text).join('');
    assert.ok(fullText.includes('字子敬 号松涛'), fullText);
    assert.ok(fullText.includes('号松涛高级教师，又名陈安，小远'), fullText);
    assert.ok(fullText.includes('生于'), fullText);
    assert.ok(fullText.includes('曾任县中学高级教师；1961年贵州省遵义市桐梓县任桐梓中学教务主任；\n'), fullText);
    assert.ok(!fullText.includes('；，') && !fullText.includes('；。'), fullText);
    assert.ok(!fullText.endsWith('\n'), 'final item separator should not emit trailing newline');
    assert.ok(runs.some((r) => r.bold && r.text.includes('生于')), 'birth_date run should be bold');
    assert.ok(runs.some((r) => r.bold && r.text.includes('配李秀兰')), 'spouses run should be bold');
  });

  test('ADR-0121 v2: supports type-aware per-item format (dateStyle, ageConvention, placeGranularity, childrenPunctuation)', () => {
    const sample = getBiographyPreviewSampleSet();
    const maleMember = sample.persons.find(
      (p) => p.id === sample.rolePersonIds.maleMember,
    )!;

    const tpl = getDefaultBiographyTemplate('euler');
    const mutated = tpl.maleMember.map((item) => {
      if (item.key === 'birth_date') {
        return {
          ...item,
          prefix: '生于',
          suffix: '',
          format: { dateStyle: 'gregorian' as const, includeTime: false, missingPolicy: 'omit' as const },
        };
      }
      if (item.key === 'age') {
        return {
          ...item,
          format: { ageConvention: 'actual' as const },
        };
      }
      if (item.key === 'birth_place') {
        return {
          ...item,
          format: { placeGranularity: 'region_only' as const },
        };
      }
      return item;
    });
    tpl.member = mutated;
    tpl.maleMember = mutated;

    const bio = generatePersonBiography(
      maleMember,
      sample.persons,
      sample.graphIndex,
      {
        clanSurname: sample.clanSurname,
        format: { template: tpl, lineageStyle: 'euler', childrenPunctuation: 'space' },
      },
    );

    assert.ok(bio.includes('生于1938年5月12日'), bio);
    assert.ok(!bio.includes('民国二十七年'), bio);
    assert.ok(bio.includes('贵州省遵义市桐梓县'), bio);
    assert.ok(bio.includes('享年78岁'), bio);
    assert.ok(bio.includes('二子志强 志明 一女静雅'), bio);
  });

  test('ADR-0191: migrates legacy birthDateFormat, deathDateFormat, splitByGender=false, other_facts, and boolean newline/space seamlessly', () => {
    const migrated = resolveBiographyTemplate(undefined, undefined, 'euler', {
      birthDateFormat: 'born_in',
      deathDateFormat: 'zu_date',
      biographyPunctuation: 'space',
      childrenPunctuation: 'space',
    });
    const birth = migrated.maleMember.find((i) => i.key === 'birth_date');
    const death = migrated.maleMember.find((i) => i.key === 'death_date');
    const zi = migrated.maleMember.find((i) => i.key === 'zi');
    const children = migrated.maleMember.find((i) => i.key === 'children');
    assert.equal(birth?.prefix, '生于');
    assert.equal(birth?.suffix, '');
    assert.equal(death?.prefix, '卒');
    assert.equal(death?.suffix, '');
    // 外层断句符号不再固化进条目 separator / format.childrenPunctuation
    assert.equal(zi?.separator, 'auto');
    assert.equal(children?.format?.childrenPunctuation, undefined);

    // 旧版模板里的前导 newline / space 布尔值、splitByGender=false 与 other_facts 均应无损兼容
    const normalized = resolveBiographyTemplate(
      {
        splitByGender: false,
        customized: true,
        member: [
          { key: 'zi', enabled: true },
          { key: 'hao', enabled: true, space: true },
          { key: 'other_facts', enabled: true },
          { key: 'career', enabled: true, newline: true },
        ],
      },
      undefined,
      'su',
    );
    assert.equal(normalized.maleMember.find((i) => i.key === 'zi')?.separator, 'space');
    assert.equal(normalized.maleMember.find((i) => i.key === 'hao')?.separator, 'newline');
    assert.equal(normalized.maleMember.find((i) => i.key === 'other_facts'), undefined);
    // 已自定义且未分性别的旧存档保留 member 的 spouses 前缀，不被默认「适」覆盖
    assert.equal(normalized.femaleMember.find((i) => i.key === 'spouses')?.prefix, '配');
    // 未自定义且未分性别的旧存档展开时女性族人自动默认「适」
    const uncustomized = resolveBiographyTemplate(
      {
        splitByGender: false,
        customized: false,
        member: [{ key: 'spouses', enabled: true, prefix: '配' }],
        femaleMember: [{ key: 'spouses', enabled: true, prefix: '陈旧' }],
      },
      undefined,
      'euler',
    );
    assert.equal(uncustomized.femaleMember.find((i) => i.key === 'spouses')?.prefix, '适');
  });

  test('supports \\n in affixes (ignoring leading \\n on first item & suppressing dangling punctuation) and $page in children suffix', () => {
    assert.equal(unescapeBiographyAffix('\\n配'), '\n配');
    assert.equal(applyBiographyPrefix('李氏', '\\n配'), '\n配李氏');
    assert.equal(applyBiographySuffix('1950年', '生\\n'), '1950年生\n');
    assert.deepEqual(formatChildPageSuffix('[页$page]', 6), {
      text: '[页6]',
      boxedBadgeText: '页6',
    });
    assert.deepEqual(formatChildPageSuffix('（见$page页）', 12), {
      text: '（见12页）',
    });
    assert.deepEqual(formatChildPageSuffix('[a][b]$page', 6), {
      text: '[a][b]6',
    });
    assert.equal(formatChildPageSuffix('[页$page]', undefined), null);
    assert.equal(
      applyBiographyPrefix('李氏', '1234567890123456789\\n'),
      '1234567890123456789李氏',
    );

    const sample = getBiographyPreviewSampleSet();
    const maleMember = sample.persons.find(
      (p) => p.id === sample.rolePersonIds.maleMember,
    )!;
    const eulerTpl = getPresetBiographyTemplate('euler');
    const childPageById = new Map<string, number>([
      ['sample-son', 6],
      ['sample-son-2', 7],
    ]);
    const bio = generatePersonBiography(maleMember, sample.persons, sample.graphIndex, {
      clanSurname: sample.clanSurname,
      format: {
        template: eulerTpl,
        lineageStyle: 'euler',
        omitHeaderIdentity: true,
        childPageById,
      },
    });
    assert.ok(bio.includes('\n配李秀兰\n民国二十九年'), bio);
    assert.ok(!bio.includes('，\n配李秀兰') && !bio.includes('。\n配李秀兰'), bio);
    assert.ok(!bio.includes('配李秀兰，\n'), bio);
    assert.ok(bio.includes('\n二子志强[页6]、志明[页7]，一女静雅'), bio);
    assert.ok(!bio.includes('$page'), 'missing pageRef must omit raw $page token');

    // 首个输出项带前导 \n 时自动忽略，避免首行留白
    const firstItemNlTpl = getPresetBiographyTemplate('classical');
    firstItemNlTpl.maleMember = firstItemNlTpl.maleMember.map((i) =>
      i.key === 'rank' ? { ...i, prefix: '\\n' } : i,
    );
    const firstBio = generatePersonBiography(maleMember, sample.persons, sample.graphIndex, {
      clanSurname: sample.clanSurname,
      format: { template: firstItemNlTpl, lineageStyle: 'su', omitHeaderIdentity: true },
    });
    assert.ok(!firstBio.startsWith('\n'), firstBio);
  });

  test('preview sample covers multi-spouse & multi-event under both classical and vernacular presets, plus space suffix', () => {
    const sample = getBiographyPreviewSampleSet();
    const maleMember = sample.persons.find(
      (p) => p.id === sample.rolePersonIds.maleMember,
    )!;

    // 文言版预设
    const classicalTpl = getPresetBiographyTemplate('classical');
    const classicalBio = generatePersonBiography(maleMember, sample.persons, sample.graphIndex, {
      clanSurname: sample.clanSurname,
      format: { template: classicalTpl, lineageStyle: 'euler' },
    });
    assert.ok(classicalBio.includes('第十八世 德明长子 文远'), classicalBio);
    assert.ok(!classicalBio.includes('德明父'), classicalBio);
    assert.ok(classicalBio.includes('又名陈安，小远'), classicalBio);
    assert.ok(classicalBio.includes('民国二十七年（1938）戊寅四月十三生'), classicalBio);
    assert.ok(classicalBio.includes('生于贵州省遵义市桐梓县毛台村祖宅'), classicalBio);
    assert.ok(classicalBio.includes('贵阳师范学院中文系'), classicalBio);
    assert.ok(!classicalBio.includes('本科；'), classicalBio);
    assert.ok(classicalBio.includes('迁葬于2020年贵州省遵义市桐梓县凤凰山新茔'), classicalBio);
    assert.ok(classicalBio.includes('任桐梓中学教务主任'), classicalBio);
    assert.ok(classicalBio.includes('迁居贵州省贵阳市南明区'), classicalBio);
    assert.ok(classicalBio.includes('2016年10月8日殁'), classicalBio);
    assert.ok(!classicalBio.includes('谥端敏'), 'posthumous should be hidden by default');
    assert.ok(classicalBio.includes('配李秀兰'), classicalBio);
    assert.ok(classicalBio.includes('王桂芬'), classicalBio);
    assert.ok(classicalBio.includes('二子志强、志明，一女静雅'), classicalBio);

    // 白话版预设
    const vernacularTpl = getPresetBiographyTemplate('vernacular');
    const vernacularBio = generatePersonBiography(maleMember, sample.persons, sample.graphIndex, {
      clanSurname: sample.clanSurname,
      format: { template: vernacularTpl, lineageStyle: 'modern_double' },
    });
    assert.ok(vernacularBio.includes('1938年5月12日出生'), vernacularBio);
    assert.ok(vernacularBio.includes('出生地：贵州省遵义市桐梓县毛台村祖宅'), vernacularBio);
    assert.ok(vernacularBio.includes('2016年10月8日去世'), vernacularBio);
    assert.ok(vernacularBio.includes('安葬于毛台青山祖茔'), vernacularBio);
    assert.ok(vernacularBio.includes('配偶：李秀兰'), vernacularBio);
    assert.ok(vernacularBio.includes('王桂芬'), vernacularBio);

    // 后拼接词支持空格分隔（不再需要独立「后接：空格」控件）
    assert.equal(applyBiographySuffix('子敬', ' '), '子敬 ');
    assert.equal(applyBiographySuffix('1938年', '生 '), '1938年生 ');
    const spaceSuffixTpl = getPresetBiographyTemplate('classical');
    const spaceMutated = spaceSuffixTpl.maleMember.map((item) =>
      item.key === 'zi' ? { ...item, suffix: ' ' } : item,
    );
    spaceSuffixTpl.member = spaceMutated;
    spaceSuffixTpl.maleMember = spaceMutated;
    const spaceBio = generatePersonBiography(maleMember, sample.persons, sample.graphIndex, {
      clanSurname: sample.clanSurname,
      format: { template: spaceSuffixTpl, lineageStyle: 'euler' },
    });
    assert.ok(spaceBio.includes('字子敬 号松涛'), spaceBio);

    // 修改 spouses.prefix 为「娶」后不再硬编码「配」
    const spouseMutated = classicalTpl.maleMember.map((item) =>
      item.key === 'spouses' ? { ...item, prefix: '娶' } : item,
    );
    classicalTpl.member = spouseMutated;
    classicalTpl.maleMember = spouseMutated;
    const customSpouseBio = generatePersonBiography(maleMember, sample.persons, sample.graphIndex, {
      clanSurname: sample.clanSurname,
      format: { template: classicalTpl, lineageStyle: 'euler' },
    });
    assert.ok(customSpouseBio.includes('娶李秀兰'), customSpouseBio);
    assert.ok(!customSpouseBio.includes('配李秀兰'), customSpouseBio);
  });

  test('ADR-0191: common_name/other_names prefix inheritance, excludes milk, generation_word, title isolation, and disposition events', () => {
    const basePerson: PersonDto = {
      id: 'p-alias',
      projectId: 'proj-1',
      lineageId: 'lin-1',
      displayName: '陈明',
      surname: '陈',
      generationWord: '明',
      sex: 'male',
      isLiving: false,
      birthYear: 1920,
      deathYear: 1995,
      names: [
        { id: 'n-milk', personId: 'p-alias', projectId: 'proj-1', kind: 'milk', value: '阿狗', label: '乳名', isPrimary: false, sortOrder: 0 },
        { id: 'n-aka', personId: 'p-alias', projectId: 'proj-1', kind: 'aka', value: '小明', label: '别名', isPrimary: false, sortOrder: 1 },
        { id: 'n-title', personId: 'p-alias', projectId: 'proj-1', kind: 'title', value: '研究员', label: '头衔', isPrimary: false, sortOrder: 2 },
      ],
      events: [
        {
          id: 'ev-cr',
          projectId: 'proj-1',
          personId: 'p-alias',
          relationId: null,
          type: 'cremation',
          subType: null,
          structuredDate: null,
          structuredPlace: null,
          place: '市殡仪馆',
          description: null,
          sortOrder: 0,
        },
        {
          id: 'ev-rb',
          projectId: 'proj-1',
          personId: 'p-alias',
          relationId: null,
          type: 'reburial',
          subType: null,
          structuredDate: null,
          structuredPlace: null,
          place: '青山公墓',
          description: null,
          sortOrder: 1,
        },
      ],
      attributes: [],
      version: 1,
    } as unknown as PersonDto;
    const g = buildLineageGraphIndex({ persons: [basePerson], relations: [] });
    const tpl = getPresetBiographyTemplate('classical');

    // 1) 仅别名有值且无自填前缀：沿用 common_name 前缀「又名」；排除乳名；不触发葬所失考
    const bioAliasOnly = generatePersonBiography(basePerson, [basePerson], g, {
      clanSurname: '陈',
      format: { template: tpl, lineageStyle: 'euler', biographyPunctuation: 'punctuation' },
    });
    assert.ok(bioAliasOnly.includes('又名小明'), bioAliasOnly);
    assert.ok(!bioAliasOnly.includes('阿狗'), 'milk name must be excluded');
    assert.ok(!bioAliasOnly.includes('明字辈'), 'generation_word disabled by default');
    assert.ok(bioAliasOnly.includes('研究员'), bioAliasOnly);
    assert.ok(bioAliasOnly.includes('火葬于市殡仪馆'), bioAliasOnly);
    assert.ok(bioAliasOnly.includes('迁葬于青山公墓'), bioAliasOnly);
    assert.ok(!bioAliasOnly.includes('葬所失考'), bioAliasOnly);

    // 2) 开启字辈 + 禁用 career 后头衔依然输出；清空 common_name 前缀后不再硬编码「又名」
    const tplCustom = getPresetBiographyTemplate('classical');
    tplCustom.maleMember = tplCustom.maleMember.map((i) => {
      if (i.key === 'generation_word') return { ...i, enabled: true };
      if (i.key === 'career') return { ...i, enabled: false };
      if (i.key === 'common_name') return { ...i, prefix: '' };
      return i;
    });
    const bioCustom = generatePersonBiography(basePerson, [basePerson], g, {
      clanSurname: '陈',
      format: { template: tplCustom, lineageStyle: 'euler', biographyPunctuation: 'space' },
    });
    assert.ok(bioCustom.includes('明字辈'), bioCustom);
    assert.ok(bioCustom.includes('研究员'), bioCustom);
    assert.ok(!bioCustom.includes('又名'), bioCustom);
    assert.ok(!bioCustom.includes('。'), bioCustom);
  });

  test('ADR-0191: supports all 4 biographyPunctuation and childrenPunctuation modes end-to-end', () => {
    const sample = getBiographyPreviewSampleSet();
    const maleMember = sample.persons.find(
      (p) => p.id === sample.rolePersonIds.maleMember,
    )!;
    const tpl = getPresetBiographyTemplate('classical');

    const bioPunc = generatePersonBiography(maleMember, sample.persons, sample.graphIndex, {
      clanSurname: sample.clanSurname,
      format: { template: tpl, lineageStyle: 'euler', biographyPunctuation: 'punctuation', childrenPunctuation: 'punctuation' },
    });
    assert.ok(bioPunc.includes('又名陈安，小远'), bioPunc);
    assert.ok(bioPunc.includes('；'), bioPunc);
    assert.ok(bioPunc.includes('。配李秀兰'), bioPunc);
    assert.ok(bioPunc.endsWith('二子志强、志明，一女静雅。'), bioPunc);

    const bioNoPeriod = generatePersonBiography(maleMember, sample.persons, sample.graphIndex, {
      clanSurname: sample.clanSurname,
      format: { template: tpl, lineageStyle: 'euler', biographyPunctuation: 'punctuation_no_period', childrenPunctuation: 'punctuation' },
    });
    assert.ok(!bioNoPeriod.includes('。'), bioNoPeriod);
    assert.ok(bioNoPeriod.includes('，配李秀兰'), bioNoPeriod);

    const bioChildNoPeriod = generatePersonBiography(maleMember, sample.persons, sample.graphIndex, {
      clanSurname: sample.clanSurname,
      format: { template: tpl, lineageStyle: 'euler', biographyPunctuation: 'punctuation', childrenPunctuation: 'punctuation_no_period' },
    });
    assert.ok(bioChildNoPeriod.endsWith('二子志强、志明，一女静雅'), bioChildNoPeriod);

    const bioSpace = generatePersonBiography(maleMember, sample.persons, sample.graphIndex, {
      clanSurname: sample.clanSurname,
      format: { template: tpl, lineageStyle: 'euler', biographyPunctuation: 'space', childrenPunctuation: 'space' },
    });
    assert.ok(bioSpace.includes('又名陈安 小远'), bioSpace);
    assert.ok(
      bioSpace.includes('配李秀兰 民国二十九年（1940）庚辰七月十七生'),
      bioSpace,
    );
    assert.ok(bioSpace.includes('卫生院医师 1982年4月3日殁'), bioSpace);
    assert.ok(bioSpace.endsWith('二子志强 志明 一女静雅'), bioSpace);
    assert.ok(!bioSpace.includes('。'), bioSpace);
    assert.ok(!bioSpace.includes('；'), bioSpace);

    const bioNone = generatePersonBiography(maleMember, sample.persons, sample.graphIndex, {
      clanSurname: sample.clanSurname,
      format: { template: tpl, lineageStyle: 'euler', biographyPunctuation: 'none', childrenPunctuation: 'none' },
    });
    assert.ok(bioNone.includes('又名陈安小远'), bioNone);
    assert.ok(bioNone.endsWith('二子志强志明一女静雅'), bioNone);
    assert.ok(!bioNone.includes('。'), bioNone);
    assert.ok(!bioNone.includes('，'), bioNone);
    assert.ok(!bioNone.includes('；'), bioNone);
  });

  test('education and career events omit hardcoded 求学/任职 labels and legacy templates insert new keys before children', () => {
    const sample = getBiographyPreviewSampleSet();
    const person: PersonDto = {
      id: 'p-edu-career',
      projectId: 'proj-1',
      lineageId: 'lin-1',
      displayName: '陈明华',
      surname: '陈',
      sex: 'male',
      isLiving: true,
      birthYear: 1982,
      names: [
        { id: 'n-c', personId: 'p-edu-career', projectId: 'proj-1', kind: 'common', value: '明华', label: '常用名', isPrimary: false, sortOrder: 0 },
        { id: 'n-a', personId: 'p-edu-career', projectId: 'proj-1', kind: 'aka', value: '小华', label: '别名', isPrimary: false, sortOrder: 1 },
        { id: 'n-t', personId: 'p-edu-career', projectId: 'proj-1', kind: 'title', value: '工程师', label: '头衔', isPrimary: false, sortOrder: 2 },
      ],
      events: [
        {
          id: 'ev-edu',
          projectId: 'proj-1',
          personId: 'p-edu-career',
          relationId: null,
          type: 'education',
          subType: null,
          structuredDate: {
            schemaVersion: 2,
            kind: 'date',
            calendar: 'gregorian',
            qualifier: 'exact',
            precision: 'month',
            date: '2004-07',
          },
          structuredPlace: null,
          place: '贵州省贵阳市',
          agency: '贵州财经学院',
          description: '毕业',
          sortOrder: 0,
        },
        {
          id: 'ev-career',
          projectId: 'proj-1',
          personId: 'p-edu-career',
          relationId: null,
          type: 'career',
          subType: null,
          structuredDate: {
            schemaVersion: 2,
            kind: 'date',
            calendar: 'gregorian',
            qualifier: 'exact',
            precision: 'month',
            date: '2004-09',
          },
          structuredPlace: null,
          place: '北京市',
          agency: '北京联盈数码公司',
          description: 'IT从业人员',
          sortOrder: 1,
        },
      ],
      attributes: [],
      version: 1,
    } as unknown as PersonDto;

    const g = buildLineageGraphIndex({ persons: [person], relations: [] });
    const tpl = getPresetBiographyTemplate('classical');
    const bio = generatePersonBiography(person, [person], g, {
      clanSurname: '陈',
      format: { template: tpl, lineageStyle: 'euler', omitHeaderIdentity: true },
    });
    assert.ok(bio.includes('2004年7月贵州省贵阳市贵州财经学院毕业'), bio);
    assert.ok(!bio.includes('求学'), bio);
    assert.ok(bio.includes('2004年9月北京市北京联盈数码公司IT从业人员'), bio);
    assert.ok(!bio.includes('任职'), bio);

    // 旧版存档缺失 generation_word/title/common_name/cremation/reburial 时按相对位置插回，且不重复输出「又名」
    const legacyResolved = resolveBiographyTemplate(
      {
        splitByGender: false,
        customized: true,
        member: [
          { key: 'rank', enabled: true, prefix: '' },
          { key: 'zi', enabled: true, prefix: '字' },
          { key: 'hao', enabled: true, prefix: '号' },
          { key: 'other_names', enabled: true, prefix: '又名' },
          { key: 'birth_date', enabled: true, suffix: '生' },
          { key: 'birth_place', enabled: true, prefix: '生于' },
          { key: 'education', enabled: true, prefix: '' },
          { key: 'career', enabled: true, prefix: '' },
          { key: 'residence', enabled: true, prefix: '' },
          { key: 'death_date', enabled: true, suffix: '殁' },
          { key: 'age', enabled: true, prefix: '享年', suffix: '岁' },
          { key: 'posthumous', enabled: false, prefix: '谥' },
          { key: 'burial_place', enabled: true, prefix: '葬于' },
          { key: 'spouses', enabled: true, prefix: '配' },
          { key: 'children', enabled: true, prefix: '' },
        ],
      },
      undefined,
      'euler',
    );
    const keys = legacyResolved.maleMember.map((i) => i.key);
    assert.ok(keys.indexOf('title') > keys.indexOf('hao'));
    assert.ok(keys.indexOf('title') < keys.indexOf('other_names'));
    assert.ok(keys.indexOf('common_name') < keys.indexOf('other_names'));
    assert.equal(keys[keys.length - 1], 'children');
    assert.equal(legacyResolved.maleMember.find((i) => i.key === 'common_name')?.prefix, '又名');
    assert.equal(legacyResolved.maleMember.find((i) => i.key === 'other_names')?.prefix, '');

    const maleMember = sample.persons.find(
      (p) => p.id === sample.rolePersonIds.maleMember,
    )!;
    const legacyBio = generatePersonBiography(maleMember, sample.persons, sample.graphIndex, {
      clanSurname: sample.clanSurname,
      format: { template: legacyResolved, lineageStyle: 'euler', omitHeaderIdentity: true },
    });
    assert.ok(!legacyBio.includes('第十八世'), legacyBio);
    assert.ok(!legacyBio.includes('与夫合葬'), legacyBio);
    assert.ok(legacyBio.includes('又名陈安，小远'), legacyBio);
    assert.ok(!legacyBio.includes('又名小远'), legacyBio);
    assert.ok(legacyBio.endsWith('二子志强、志明，一女静雅。'), legacyBio);
  });

  test('ADR-0160: supports 封号 (title) and 庙号/尊号 custom labels in classical biography without forcing 封 prefix', () => {
    const emperor: PersonDto = {
      id: 'p-chenxu',
      projectId: 'proj-1',
      lineageId: 'lin-1',
      displayName: '陈顼',
      surname: '陈',
      sex: 'male',
      isLiving: false,
      birthYear: 530,
      deathYear: 582,
      names: [
        { id: 'n1', personId: 'p-chenxu', projectId: 'proj-1', kind: 'formal', value: '陈顼', isPrimary: true, sortOrder: 0 },
        { id: 'n2', personId: 'p-chenxu', projectId: 'proj-1', kind: 'courtesy', value: '绍世', label: '字', isPrimary: false, sortOrder: 1 },
        { id: 'n3', personId: 'p-chenxu', projectId: 'proj-1', kind: 'title', value: '南陈第四代皇帝', label: '封号', isPrimary: false, sortOrder: 2 },
        { id: 'n4', personId: 'p-chenxu', projectId: 'proj-1', kind: 'other', value: '高宗', label: '庙号', isPrimary: false, sortOrder: 3 },
        { id: 'n5', personId: 'p-chenxu', projectId: 'proj-1', kind: 'posthumous', value: '孝宣皇帝', label: '谥号', isPrimary: false, sortOrder: 4 },
      ],
      events: [],
      attributes: [],
      version: 1,
    } as unknown as PersonDto;

    const duke: PersonDto = {
      id: 'p-chenshuda',
      projectId: 'proj-1',
      lineageId: 'lin-1',
      displayName: '陈叔达',
      surname: '陈',
      sex: 'male',
      isLiving: false,
      names: [
        { id: 'd1', personId: 'p-chenshuda', projectId: 'proj-1', kind: 'formal', value: '陈叔达', isPrimary: true, sortOrder: 0 },
        { id: 'd2', personId: 'p-chenshuda', projectId: 'proj-1', kind: 'title', value: '江国公', label: '封号', isPrimary: false, sortOrder: 1 },
        { id: 'd3', personId: 'p-chenshuda', projectId: 'proj-1', kind: 'posthumous', value: '忠', label: '谥号', isPrimary: false, sortOrder: 2 },
      ],
      events: [
        {
          id: 'e1',
          projectId: 'proj-1',
          personId: 'p-chenshuda',
          relationId: null,
          type: 'career',
          subType: null,
          structuredDate: null,
          sortDate: null,
          place: null,
          structuredPlace: null,
          cause: null,
          agency: '唐初',
          source: null,
          description: '侍中、礼部尚书',
          sortOrder: 0,
        },
      ],
      attributes: [],
      version: 1,
    } as unknown as PersonDto;

    const persons = [emperor, duke];
    const graphIndex = buildLineageGraphIndex({ persons, relations: [] });
    const tpl = getPresetBiographyTemplate('classical');
    const mutated = tpl.maleMember.map((item) =>
      item.key === 'posthumous' ? { ...item, enabled: true } : item,
    );
    tpl.member = mutated;
    tpl.maleMember = mutated;

    const empBio = generatePersonBiography(emperor, persons, graphIndex, {
      clanSurname: '陈',
      format: { template: tpl, lineageStyle: 'euler' },
    });
    assert.ok(empBio.includes('字绍世'), empBio);
    assert.ok(empBio.includes('南陈第四代皇帝'), empBio);
    assert.ok(!empBio.includes('封南陈第四代皇帝'), empBio);
    assert.ok(empBio.includes('庙号高宗'), empBio);
    assert.ok(empBio.includes('谥孝宣皇帝'), empBio);
    assert.ok(empBio.indexOf('庙号高宗') < empBio.indexOf('谥孝宣皇帝'), empBio);

    const dukeBio = generatePersonBiography(duke, persons, graphIndex, {
      clanSurname: '陈',
      format: { template: tpl, lineageStyle: 'euler' },
    });
    assert.ok(dukeBio.includes('唐初侍中、礼部尚书'), dukeBio);
    assert.ok(dukeBio.includes('江国公'), dukeBio);
    assert.ok(dukeBio.includes('谥忠'), dukeBio);
  });
});
