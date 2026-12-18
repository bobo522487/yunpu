import assert from 'node:assert/strict';
import { describe, test } from 'vitest';
import {
  applyBiographyAffixes,
  applyBiographyPrefix,
  applyBiographySuffix,
  getBiographyPreviewSampleSet,
  getDefaultBiographyTemplate,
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

  test('provides distinct default prefixes for classical vs modern presets', () => {
    const euler = getDefaultBiographyTemplate('euler');
    const modern = getDefaultBiographyTemplate('modern_double');

    const eulerBurial = euler.member.find((i) => i.key === 'burial_place');
    const modernBurial = modern.member.find((i) => i.key === 'burial_place');
    assert.equal(eulerBurial?.prefix, '葬');
    assert.equal(modernBurial?.prefix, '安葬于');

    const modernEdu = modern.member.find((i) => i.key === 'education');
    assert.equal(modernEdu?.prefix, '学历：');

    // other_facts 默认关闭，且学历/职业/居地位于生卒之间
    assert.equal(euler.member.find((i) => i.key === 'other_facts')?.enabled, false);
    assert.equal(euler.spouse.find((i) => i.key === 'other_facts')?.enabled, false);
    const keys = euler.member.map((i) => i.key);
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
    assert.ok(bio.includes('配李秀兰'));
    assert.ok(bio.includes('与夫合葬'));
    assert.ok(bio.includes('任职：卫生院医师'));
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
    assert.ok(fullText.includes('号松涛曾用名陈安'), fullText);
    assert.ok(fullText.includes('生于'), fullText);
    assert.ok(fullText.includes('曾任县中学高级教师；\n'), fullText);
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
    assert.ok(bio.includes('一子：志强 一女：静雅'), bio);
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
});
