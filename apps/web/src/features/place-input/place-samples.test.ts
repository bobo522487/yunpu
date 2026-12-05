import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { PersonDto } from '../lineage/api';
import {
  extractClanPlaceStats,
  finalizeGenealogyPlace,
  formatGenealogyPlace,
  generatePlaceSuggestions,
  getChinaCityBrowseOptions,
  getChinaDistrictBrowseOptions,
  getChinaProvinceBrowseOptions,
  getDefaultPlaceSuggestions,
  getPlaceRefineChildren,
  isLosslessPlaceCarry,
  matchRegionFromText,
  parsePlaceText,
} from './index';

function runPlaceTests() {
  // 1. Traditional & Simplified search -> 贵州省贵阳市观山湖区
  const s1 = generatePlaceSuggestions('觀山湖');
  assert.ok(s1.length > 0, 'Expected suggestions for 觀山湖');
  assert.equal(s1[0].primaryLabel, '贵州省贵阳市观山湖区');
  assert.equal(s1[0].value.kind, 'structured');
  assert.equal(s1[0].value.province, '贵州省');
  assert.equal(s1[0].value.city, '贵阳市');
  assert.equal(s1[0].value.district, '观山湖区');

  const s1Full = generatePlaceSuggestions('中國貴州省貴陽市觀山湖區');
  assert.equal(s1Full[0].primaryLabel, '贵州省贵阳市观山湖区');

  // 2. Municipality flattening -> 北京市东城区 (no 市辖区)
  const s2 = generatePlaceSuggestions('东城');
  assert.ok(s2.some((item) => item.primaryLabel === '北京市东城区'));
  const dongcheng = s2.find((item) => item.primaryLabel === '北京市东城区')!;
  assert.equal(dongcheng.value.province, '北京市');
  assert.equal(dongcheng.value.city, undefined);
  assert.equal(dongcheng.value.district, '东城区');
  assert.equal(formatGenealogyPlace(dongcheng.value), '北京市东城区');

  // 3. Exact standardized region match vs non-standard phrase preservation
  const exactMatched = matchRegionFromText('贵州省贵阳市观山湖区');
  assert.ok(exactMatched);
  assert.equal(exactMatched.kind, 'structured');
  assert.equal(formatGenealogyPlace(exactMatched), '贵州省贵阳市观山湖区');

  const exactWithLeadingChina = matchRegionFromText('中国贵州省贵阳市观山湖区');
  assert.ok(exactWithLeadingChina);
  assert.equal(formatGenealogyPlace(exactWithLeadingChina), '贵州省贵阳市观山湖区');

  const phraseNotTruncated = matchRegionFromText('江西省吉安市泰和县澄江镇');
  assert.equal(phraseNotTruncated, null);

  // 4. Single-page finalizeGenealogyPlace: region empty -> phrase; region selected -> structured
  const finalizedPhrase = finalizeGenealogyPlace({
    schemaVersion: 1,
    kind: 'structured',
    province: '',
    city: '',
    district: '',
    originalText: '庐陵郡太和县南溪里',
  });
  assert.ok(finalizedPhrase);
  assert.equal(finalizedPhrase.kind, 'phrase');
  assert.equal(finalizedPhrase.originalText, '庐陵郡太和县南溪里');
  assert.equal(formatGenealogyPlace(finalizedPhrase), '庐陵郡太和县南溪里');

  const finalizedStructured = finalizeGenealogyPlace({
    schemaVersion: 1,
    kind: 'structured',
    province: '贵州省',
    city: '贵阳市',
    district: '观山湖区',
    originalText: '桐梓县狮子山金钗穴',
  });
  assert.ok(finalizedStructured);
  assert.equal(finalizedStructured.kind, 'structured');
  assert.equal(formatGenealogyPlace(finalizedStructured), '贵州省贵阳市观山湖区');
  assert.equal(finalizedStructured.originalText, '桐梓县狮子山金钗穴');

  // 5. Clan frequent places extraction & prioritization
  const taihePlace = matchRegionFromText('江西省吉安市泰和县')!;
  const guanshanhuPlace = matchRegionFromText('贵州省贵阳市观山湖区')!;
  const ts = '2026-01-01T00:00:00Z';
  const mockPersons: PersonDto[] = [
    {
      id: 'p1',
      projectId: 'proj-1',
      lineageId: 'b1',
      displayName: '始祖',
      sex: 'male',
      surname: '陈',
      birthYear: null,
      deathYear: null,
      isLiving: false,
      generationWord: null,
      relationTitle: null,
      biography: null,
      notes: null,
      avatarKey: null,
      version: 1,
      createdAt: ts,
      updatedAt: ts,
      events: [
        {
          id: 'ev-p1-birth',
          projectId: 'proj-1',
          personId: 'p1',
          relationId: null,
          type: 'birth',
          structuredDate: null,
          structuredPlace: taihePlace,
          description: null,
          metadata: null,
          sortOrder: 0,
          createdAt: ts,
          updatedAt: ts,
        },
        {
          id: 'ev-p1-burial',
          projectId: 'proj-1',
          personId: 'p1',
          relationId: null,
          type: 'burial',
          structuredDate: null,
          structuredPlace: {
            schemaVersion: 1,
            kind: 'phrase',
            originalText: '泰和县狮子山金钗穴，坐北朝南',
          },
          description: null,
          metadata: null,
          sortOrder: 1,
          createdAt: ts,
          updatedAt: ts,
        },
      ],
    },
    {
      id: 'p2',
      projectId: 'proj-1',
      lineageId: 'b1',
      displayName: '二世',
      sex: 'male',
      surname: '陈',
      birthYear: null,
      deathYear: null,
      isLiving: false,
      generationWord: null,
      relationTitle: null,
      biography: null,
      notes: null,
      avatarKey: null,
      version: 1,
      createdAt: ts,
      updatedAt: ts,
      events: [
        {
          id: 'ev-p2-birth',
          projectId: 'proj-1',
          personId: 'p2',
          relationId: null,
          type: 'birth',
          structuredDate: null,
          structuredPlace: taihePlace,
          description: null,
          metadata: null,
          sortOrder: 0,
          createdAt: ts,
          updatedAt: ts,
        },
        {
          id: 'ev-p2-burial',
          projectId: 'proj-1',
          personId: 'p2',
          relationId: null,
          type: 'burial',
          structuredDate: null,
          structuredPlace: guanshanhuPlace,
          description: null,
          metadata: null,
          sortOrder: 1,
          createdAt: ts,
          updatedAt: ts,
        },
      ],
    },
    {
      id: 'p3',
      projectId: 'proj-1',
      lineageId: 'b1',
      displayName: '三世',
      sex: 'male',
      surname: '陈',
      birthYear: null,
      deathYear: null,
      isLiving: true,
      generationWord: null,
      relationTitle: null,
      biography: null,
      notes: null,
      avatarKey: null,
      version: 1,
      createdAt: ts,
      updatedAt: ts,
      events: [
        {
          id: 'ev-p3-birth',
          projectId: 'proj-1',
          personId: 'p3',
          relationId: null,
          type: 'birth',
          structuredDate: null,
          structuredPlace: taihePlace,
          description: null,
          metadata: null,
          sortOrder: 0,
          createdAt: ts,
          updatedAt: ts,
        },
      ],
    },
  ];
  const clanStats = extractClanPlaceStats(mockPersons);
  assert.equal(clanStats[0].label, '江西省吉安市泰和县');
  assert.equal(clanStats[0].count, 3);

  const sClan = generatePlaceSuggestions('泰和', { clanPlaces: clanStats });
  assert.equal(sClan[0].kind, 'clan');
  assert.equal(sClan[0].primaryLabel, '江西省吉安市泰和县');
  assert.ok(sClan[0].metaLabel.includes('已用3次'));

  // 6. Lossless blur guard
  assert.equal(isLosslessPlaceCarry('观山湖', s1[0]), true);
  const arbitrarySuggestions = generatePlaceSuggestions('老家后山，坐北朝南');
  assert.equal(arbitrarySuggestions[arbitrarySuggestions.length - 1].kind, 'phrase');
  if (arbitrarySuggestions[0].kind !== 'phrase') {
    assert.equal(
      isLosslessPlaceCarry('老家后山，坐北朝南', arbitrarySuggestions[0]),
      false
    );
  }
  assert.equal(
    formatGenealogyPlace(finalizedStructured),
    '贵州省贵阳市观山湖区'
  );
  assert.equal(finalizedStructured.originalText, '桐梓县狮子山金钗穴');

  // 7. parsePlaceText handles legacy slash-delimited paths and non-standard phrases
  const legacySlash = parsePlaceText('江西省/九江市/德安县');
  assert.ok(legacySlash);
  assert.equal(legacySlash.kind, 'structured');
  assert.equal(formatGenealogyPlace(legacySlash), '江西省九江市德安县');

  const legacyMunicipality = parsePlaceText('北京市/市辖区/东城区');
  assert.ok(legacyMunicipality);
  assert.equal(legacyMunicipality.kind, 'structured');
  assert.equal(legacyMunicipality.city, undefined);
  assert.equal(formatGenealogyPlace(legacyMunicipality), '北京市东城区');

  const legacyShort = parsePlaceText('中国/北京/东城');
  assert.ok(legacyShort);
  assert.equal(legacyShort.kind, 'structured');
  assert.equal(formatGenealogyPlace(legacyShort), '北京市东城区');

  const overseasStructured = parsePlaceText('美国/加利福尼亚/旧金山');
  assert.ok(overseasStructured);
  assert.equal(overseasStructured.kind, 'structured');
  assert.equal(overseasStructured.countryCode, 'US');
  assert.equal(overseasStructured.provinceCode, 'US-CA');
  assert.equal(overseasStructured.cityCode, 'US-SFO');
  assert.equal(formatGenealogyPlace(overseasStructured), '美国加利福尼亚州旧金山');

  const unmappedOverseasPhrase = parsePlaceText('澳大利亚/昆士兰州/布里斯班');
  assert.ok(unmappedOverseasPhrase);
  assert.equal(unmappedOverseasPhrase.kind, 'phrase');
  assert.equal(unmappedOverseasPhrase.originalText, '澳大利亚/昆士兰州/布里斯班');

  const legacyPhrase = parsePlaceText('庐陵郡太和县南溪里');
  assert.ok(legacyPhrase);
  assert.equal(legacyPhrase.kind, 'phrase');
  assert.equal(legacyPhrase.originalText, '庐陵郡太和县南溪里');

  // 8. Historical abolished districts & pinyin initials search
  const sXuanwu = generatePlaceSuggestions('宣武');
  assert.ok(sXuanwu.some((item) => item.primaryLabel === '北京市宣武区' && item.abolished === true));

  const sHz = generatePlaceSuggestions('hz');
  assert.ok(sHz.some((item) => item.primaryLabel === '浙江省杭州市'));

  const sZj = generatePlaceSuggestions('zj');
  assert.ok(sZj.some((item) => item.primaryLabel === '浙江省'));

  // 9. In-popover refine children & default suggestions
  const zjPlace = matchRegionFromText('浙江省')!;
  const zjCities = getPlaceRefineChildren(zjPlace);
  assert.ok(zjCities.some((c) => c.displayName === '杭州市' && c.level === 'city'));

  const hzPlace = matchRegionFromText('浙江省杭州市')!;
  const hzDistricts = getPlaceRefineChildren(hzPlace);
  assert.ok(hzDistricts.some((d) => d.displayName === '西湖区'));
  assert.ok(hzDistricts.some((d) => d.displayName === '下城区' && d.abolished === true));

  const bjPlace = matchRegionFromText('北京市')!;
  const bjDistricts = getPlaceRefineChildren(bjPlace);
  assert.ok(bjDistricts.some((d) => d.displayName === '东城区'));
  assert.ok(bjDistricts.some((d) => d.displayName === '宣武区' && d.abolished === true));

  const defaults = getDefaultPlaceSuggestions(clanStats);
  assert.equal(defaults[0].kind, 'clan');
  assert.ok(defaults.some((d) => d.displayName === '杭州市'));

  // 10. Domestic China browse options (province -> city -> district, municipality skips city)
  const provinces = getChinaProvinceBrowseOptions();
  assert.ok(provinces.length >= 34);
  assert.ok(provinces.every((p) => p.value.kind === 'structured' && p.value.countryCode === 'CN'));

  const zjBrowseCities = getChinaCityBrowseOptions('浙江省');
  assert.ok(zjBrowseCities.some((c) => c.displayName === '杭州市'));
  assert.equal(getChinaCityBrowseOptions('北京市').length, 0);

  const bjBrowseDistricts = getChinaDistrictBrowseOptions('北京市');
  assert.ok(bjBrowseDistricts.some((d) => d.displayName === '东城区'));
  assert.ok(bjBrowseDistricts.some((d) => d.displayName === '宣武区' && d.abolished === true));

  const hzBrowseDistricts = getChinaDistrictBrowseOptions('浙江省', '杭州市');
  assert.ok(hzBrowseDistricts.some((d) => d.displayName === '西湖区'));

  // 11. Direct search for city/district disambiguation (贵阳市 / 白云区 / gy) & domestic-only search
  const sGuiyang = generatePlaceSuggestions('贵阳市');
  assert.equal(sGuiyang[0]?.primaryLabel, '贵州省贵阳市');
  assert.equal(sGuiyang[0]?.level, 'city');

  const sBaiyun = generatePlaceSuggestions('白云区');
  assert.ok(
    sBaiyun.some(
      (item) =>
        item.primaryLabel === '贵州省贵阳市白云区' &&
        item.parentPath === '贵州省 · 贵阳市'
    )
  );
  assert.ok(
    sBaiyun.some(
      (item) =>
        item.primaryLabel === '广东省广州市白云区' &&
        item.parentPath === '广东省 · 广州市'
    )
  );

  const sGy = generatePlaceSuggestions('gy');
  assert.ok(sGy.some((item) => item.primaryLabel === '贵州省贵阳市'));

  const sOverseas = generatePlaceSuggestions('美国');
  assert.ok(sOverseas.every((item) => item.kind !== 'region'));

  console.log('All 11 place-input tests PASSED.');
}

test('place-input samples', () => {
  runPlaceTests();
});
