import assert from 'node:assert/strict';
import { describe, test } from 'vitest';
import type { PersonDto } from '../api';
import { buildLineageGraphIndex } from './lineageGraphIndex';
import {
  applyBiographyAffixes,
  applyBiographyPrefix,
  applyBiographySuffix,
  getBiographyPreviewSampleSet,
  getDefaultBiographyTemplate,
  getPresetBiographyTemplate,
  resolveBiographyTemplate,
  selectBiographyProfile,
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

  test('provides distinct default presets for classical (文言) vs vernacular (白话)', () => {
    const classical = getDefaultBiographyTemplate('euler');
    const vernacular = getDefaultBiographyTemplate('modern_double');
    assert.deepEqual(classical, getPresetBiographyTemplate('classical'));
    assert.deepEqual(vernacular, getPresetBiographyTemplate('vernacular'));

    // 文言版默认
    assert.equal(classical.member.find((i) => i.key === 'birth_date')?.suffix, '生');
    assert.equal(classical.member.find((i) => i.key === 'birth_date')?.format?.dateStyle, 'three_era');
    assert.equal(classical.member.find((i) => i.key === 'death_date')?.suffix, '殁');
    assert.equal(classical.member.find((i) => i.key === 'age')?.format?.ageConvention, 'virtual');
    assert.equal(classical.member.find((i) => i.key === 'birth_place')?.prefix, '生于');
    assert.equal(classical.member.find((i) => i.key === 'burial_place')?.prefix, '葬于');
    assert.equal(classical.member.find((i) => i.key === 'spouses')?.prefix, '配');
    assert.equal(classical.femaleMember.find((i) => i.key === 'spouses')?.prefix, '适');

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

    // other_facts 与 posthumous 默认关闭，且学历/职业/居地位于生卒之间
    assert.equal(classical.member.find((i) => i.key === 'other_facts')?.enabled, false);
    assert.equal(classical.member.find((i) => i.key === 'posthumous')?.enabled, false);
    assert.equal(classical.spouse.find((i) => i.key === 'other_facts')?.enabled, false);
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
    // 关闭「号」与「别称」，自定义「职业任职」前缀为「曾任」，并把「配偶」的「职业任职」打开
    template.member = template.member.map((item) => {
      if (item.key === 'hao' || item.key === 'other_names') {
        return { ...item, enabled: false };
      }
      if (item.key === 'career') {
        return { ...item, prefix: '曾任' };
      }
      return item;
    });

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
    assert.ok(bio.includes('毛台青山祖茔（与夫合葬）'));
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
    tpl.member = tpl.member.map((item) => {
      if (item.key === 'zi') {
        return { ...item, separator: 'space' };
      }
      if (item.key === 'hao') {
        return { ...item, separator: 'none' };
      }
      if (item.key === 'birth_date') {
        return { ...item, prefix: '生于', suffix: '', bold: true, separator: 'newline' };
      }
      if (item.key === 'career') {
        return { ...item, prefix: '曾任', suffix: '；', separator: 'newline' };
      }
      if (item.key === 'spouses') {
        return { ...item, bold: true, separator: 'newline' };
      }
      if (item.key === 'children') {
        // 末项后接换行不应在整段末尾留下悬空换行
        return { ...item, separator: 'newline' };
      }
      return item;
    });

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
    assert.ok(fullText.includes('号松涛又名陈安、小远'), fullText);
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
    tpl.member = tpl.member.map((item) => {
      if (item.key === 'birth_date') {
        return {
          ...item,
          prefix: '生于',
          suffix: '',
          format: { dateStyle: 'gregorian', includeTime: false, missingPolicy: 'omit' },
        };
      }
      if (item.key === 'age') {
        return {
          ...item,
          format: { ageConvention: 'actual' },
        };
      }
      if (item.key === 'birth_place') {
        return {
          ...item,
          format: { placeGranularity: 'region_only' },
        };
      }
      if (item.key === 'children') {
        return {
          ...item,
          format: { childrenPunctuation: 'space' },
        };
      }
      return item;
    });

    const bio = generatePersonBiography(
      maleMember,
      sample.persons,
      sample.graphIndex,
      {
        clanSurname: sample.clanSurname,
        format: { template: tpl, lineageStyle: 'euler' },
      },
    );

    assert.ok(bio.includes('生于1938年5月12日'), bio);
    assert.ok(!bio.includes('民国二十七年'), bio);
    assert.ok(bio.includes('贵州省遵义市桐梓县'), bio);
    assert.ok(bio.includes('享年78岁'), bio);
    assert.ok(bio.includes('二子志强 志明 一女静雅'), bio);
  });

  test('ADR-0121: migrates legacy birthDateFormat, deathDateFormat, punctuation, and boolean newline/space seamlessly', () => {
    const migrated = resolveBiographyTemplate(undefined, undefined, 'euler', {
      birthDateFormat: 'born_in',
      deathDateFormat: 'zu_date',
      biographyPunctuation: 'space',
      childrenPunctuation: 'space',
    });
    const birth = migrated.member.find((i) => i.key === 'birth_date');
    const death = migrated.member.find((i) => i.key === 'death_date');
    const zi = migrated.member.find((i) => i.key === 'zi');
    const children = migrated.member.find((i) => i.key === 'children');
    assert.equal(birth?.prefix, '生于');
    assert.equal(birth?.suffix, '');
    assert.equal(death?.prefix, '卒');
    assert.equal(death?.suffix, '');
    assert.equal(zi?.separator, 'space');
    assert.equal(children?.format?.childrenPunctuation, 'space');

    // 旧版模板里的前导 newline / space 布尔值应自动迁移到前一项的后接 separator
    const normalized = resolveBiographyTemplate(
      {
        customized: true,
        member: [
          { key: 'zi', enabled: true },
          { key: 'hao', enabled: true, space: true },
          { key: 'career', enabled: true, newline: true },
        ],
      },
      undefined,
      'euler',
    );
    assert.equal(normalized.member.find((i) => i.key === 'zi')?.separator, 'space');
    assert.equal(normalized.member.find((i) => i.key === 'hao')?.separator, 'newline');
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
    assert.ok(classicalBio.includes('又名陈安、小远'), classicalBio);
    assert.ok(classicalBio.includes('民国二十七年（1938）戊寅四月十三生'), classicalBio);
    assert.ok(classicalBio.includes('生于贵州省遵义市桐梓县毛台村祖宅'), classicalBio);
    assert.ok(classicalBio.includes('贵阳师范学院中文系'), classicalBio);
    assert.ok(classicalBio.includes('任桐梓中学教务主任'), classicalBio);
    assert.ok(classicalBio.includes('居住贵州省贵阳市南明区'), classicalBio);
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
    spaceSuffixTpl.member = spaceSuffixTpl.member.map((item) =>
      item.key === 'zi' ? { ...item, suffix: ' ' } : item,
    );
    const spaceBio = generatePersonBiography(maleMember, sample.persons, sample.graphIndex, {
      clanSurname: sample.clanSurname,
      format: { template: spaceSuffixTpl, lineageStyle: 'euler' },
    });
    assert.ok(spaceBio.includes('字子敬 号松涛'), spaceBio);

    // 修改 spouses.prefix 为「娶」后不再硬编码「配」
    classicalTpl.member = classicalTpl.member.map((item) =>
      item.key === 'spouses' ? { ...item, prefix: '娶' } : item,
    );
    const customSpouseBio = generatePersonBiography(maleMember, sample.persons, sample.graphIndex, {
      clanSurname: sample.clanSurname,
      format: { template: classicalTpl, lineageStyle: 'euler' },
    });
    assert.ok(customSpouseBio.includes('娶李秀兰'), customSpouseBio);
    assert.ok(!customSpouseBio.includes('配李秀兰'), customSpouseBio);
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
    tpl.member = tpl.member.map((item) =>
      item.key === 'posthumous' ? { ...item, enabled: true } : item,
    );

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
