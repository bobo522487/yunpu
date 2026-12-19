import { regionData } from 'element-china-area-data';

export const MAX_PLACE_TEXT_LENGTH = 150;

export interface PlaceRegionDistrict {
  code: string;
  name: string;
  abolished?: boolean;
}

/** 常见已撤销历史区县（家谱常见老区划），按「省级名|市级名」挂载。 */
const HISTORICAL_ABOLISHED_DISTRICTS: Record<string, PlaceRegionDistrict[]> = {
  '北京市|': [
    { code: '110103', name: '崇文区', abolished: true },
    { code: '110104', name: '宣武区', abolished: true },
  ],
  '上海市|': [
    { code: '310103', name: '卢湾区', abolished: true },
    { code: '310108', name: '闸北区', abolished: true },
    { code: '310119', name: '南汇区', abolished: true },
  ],
  '浙江省|杭州市': [
    { code: '330103', name: '下城区', abolished: true },
    { code: '330104', name: '江干区', abolished: true },
  ],
  '广东省|广州市': [
    { code: '440102', name: '东山区', abolished: true },
    { code: '440107', name: '芳村区', abolished: true },
    { code: '440116', name: '萝岗区', abolished: true },
  ],
  '江苏省|南京市': [
    { code: '320103', name: '白下区', abolished: true },
    { code: '320107', name: '下关区', abolished: true },
  ],
  '江苏省|苏州市': [
    { code: '320502', name: '沧浪区', abolished: true },
    { code: '320503', name: '平江区', abolished: true },
    { code: '320504', name: '金阊区', abolished: true },
  ],
  '江苏省|无锡市': [
    { code: '320202', name: '崇安区', abolished: true },
    { code: '320203', name: '南长区', abolished: true },
    { code: '320204', name: '北塘区', abolished: true },
  ],
};

/** 轻量级常用省市拼音首字母映射（零外部依赖）。 */
export const PLACE_PINYIN_INITIALS: Record<string, string> = {
  北京市: 'bj', 天津市: 'tj', 上海市: 'sh', 重庆市: 'cq',
  河北省: 'hb', 山西省: 'sx', 辽宁省: 'ln', 吉林省: 'jl', 黑龙江省: 'hlj',
  江苏省: 'js', 浙江省: 'zj', 安徽省: 'ah', 福建省: 'fj', 江西省: 'jx',
  山东省: 'sd', 河南省: 'hn', 湖北省: 'hb', 湖南省: 'hn', 广东省: 'gd',
  海南省: 'hn', 四川省: 'sc', 贵州省: 'gz', 云南省: 'yn', 陕西省: 'sx',
  甘肃省: 'gs', 青海省: 'qh', 台湾省: 'tw', 内蒙古自治区: 'nmg',
  广西壮族自治区: 'gx', 西藏自治区: 'xz', 宁夏回族自治区: 'nx',
  新疆维吾尔自治区: 'xj', 香港特别行政区: 'hk', 澳门特别行政区: 'mo',
  杭州市: 'hz', 宁波市: 'nb', 温州市: 'wz', 嘉兴市: 'jx', 绍兴市: 'sx',
  金华市: 'jh', 台州市: 'tz', 南京市: 'nj', 苏州市: 'sz', 无锡市: 'wx',
  常州市: 'cz', 徐州市: 'xz', 扬州市: 'yz', 广州市: 'gz', 深圳市: 'sz',
  佛山市: 'fs', 东莞市: 'dg', 珠海市: 'zh', 福州市: 'fz', 厦门市: 'xm',
  泉州市: 'qz', 成都市: 'cd', 绵阳市: 'my', 南昌市: 'nc', 九江市: 'jj',
  吉安市: 'ja', 兰州市: 'lz', 济南市: 'jn', 青岛市: 'qd', 烟台市: 'yt',
  郑州市: 'zz', 洛阳市: 'ly', 武汉市: 'wh', 长沙市: 'cs', 沈阳市: 'sy',
  大连市: 'dl', 长春市: 'cc', 哈尔滨市: 'heb', 西安市: 'xa', 昆明市: 'km',
  贵阳市: 'gy', 遵义市: 'zy', 合肥市: 'hf', 石家庄市: 'sjz', 太原市: 'ty',
  南宁市: 'nn', 桂林市: 'gl', 呼和浩特市: 'hhht', 乌鲁木齐市: 'wlmq',
  拉萨市: 'ls', 西宁市: 'xn', 银川市: 'yc', 海口市: 'hk', 三亚市: 'sy',
  台北市: 'tb', 美国: 'us', 日本: 'jp', 英国: 'uk', 新加坡: 'sg', 加拿大: 'ca',
  澳大利亚: 'au', 马来西亚: 'my', 法国: 'fr', 德国: 'de', 韩国: 'kr',
};

export interface PlaceRegionCity {
  code: string;
  name: string;
  isInternalHolder?: boolean;
  districts: PlaceRegionDistrict[];
}

export interface PlaceRegionProvince {
  code: string;
  name: string;
  cities: PlaceRegionCity[];
}

export interface PlaceRegionCountry {
  code: string;
  name: string;
  provinces: PlaceRegionProvince[];
}

const INTERNAL_CITY_HOLDERS = new Set([
  '市辖区',
  '省直辖县级行政区划',
  '自治区直辖县级行政区划',
  '县',
]);

export function isPlaceholderCityName(name?: string | null): boolean {
  if (!name) return false;
  return INTERNAL_CITY_HOLDERS.has(name.trim());
}

/**
 * Normalize element-china-area-data codes (2-digit province / 4-digit prefecture /
 * 6-digit county / 9-digit street) to standard GB/T 2260 6-digit codes where < 6 digits.
 */
function normalizeGbCode(code: string): string {
  const clean = code.trim();
  return clean.length < 6 ? clean.padEnd(6, '0') : clean;
}

/**
 * Taiwan, Hong Kong SAR, and Macau SAR provinces:
 * - Province codes follow GB/T 2260 ('710000', '810000', '820000')
 * - Subdivisions follow ISO 3166-2 / official municipal codes
 */
const SPECIAL_CHINA_PROVINCES: PlaceRegionProvince[] = [
  {
    code: '710000',
    name: '台湾省',
    cities: [
      { code: 'TW-TPE', name: '台北市', districts: [] },
      { code: 'TW-NWT', name: '新北市', districts: [] },
      { code: 'TW-TAO', name: '桃园市', districts: [] },
      { code: 'TW-TXG', name: '台中市', districts: [] },
      { code: 'TW-TNN', name: '台南市', districts: [] },
      { code: 'TW-KHH', name: '高雄市', districts: [] },
      { code: 'TW-KIN', name: '金门县', districts: [] },
    ],
  },
  {
    code: '810000',
    name: '香港特别行政区',
    cities: [
      {
        code: '810100',
        name: '市辖区',
        isInternalHolder: true,
        districts: [
          { code: 'HK-HCW', name: '中西区' },
          { code: 'HK-HWC', name: '湾仔区' },
          { code: 'HK-HEA', name: '东区' },
          { code: 'HK-HSO', name: '南区' },
          { code: 'HK-KYT', name: '油尖旺区' },
          { code: 'HK-KSS', name: '深水埗区' },
          { code: 'HK-KKC', name: '九龙城区' },
          { code: 'HK-KWT', name: '黄大仙区' },
          { code: 'HK-KKT', name: '观塘区' },
          { code: 'HK-NST', name: '沙田区' },
          { code: 'HK-NYL', name: '元朗区' },
        ],
      },
    ],
  },
  {
    code: '820000',
    name: '澳门特别行政区',
    cities: [
      {
        code: '820100',
        name: '市辖区',
        isInternalHolder: true,
        districts: [
          { code: 'MO-NSP', name: '花地玛堂区' },
          { code: 'MO-SA', name: '圣安多尼堂区' },
          { code: 'MO-SL', name: '大堂区' },
          { code: 'MO-SLZ', name: '望德堂区' },
          { code: 'MO-SLO', name: '风顺堂区' },
          { code: 'MO-T', name: '嘉模堂区' },
          { code: 'MO-C', name: '圣方济各堂区' },
        ],
      },
    ],
  },
];

/**
 * Overseas countries & regions using ISO 3166-1 alpha-2 country codes,
 * ISO 3166-2 subdivision codes, and UN/LOCODE city codes.
 */
const OVERSEAS_COUNTRIES: PlaceRegionCountry[] = [
  {
    code: 'US',
    name: '美国',
    provinces: [
      {
        code: 'US-CA',
        name: '加利福尼亚州',
        cities: [
          { code: 'US-SFO', name: '旧金山', districts: [] },
          { code: 'US-LAX', name: '洛杉矶', districts: [] },
          { code: 'US-SJC', name: '圣何塞', districts: [] },
        ],
      },
      {
        code: 'US-NY',
        name: '纽约州',
        cities: [{ code: 'US-NYC', name: '纽约市', districts: [] }],
      },
      {
        code: 'US-WA',
        name: '华盛顿州',
        cities: [{ code: 'US-SEA', name: '西雅图', districts: [] }],
      },
      {
        code: 'US-MA',
        name: '马萨诸塞州',
        cities: [{ code: 'US-BOS', name: '波士顿', districts: [] }],
      },
    ],
  },
  {
    code: 'CA',
    name: '加拿大',
    provinces: [
      {
        code: 'CA-ON',
        name: '安大略省',
        cities: [
          { code: 'CA-TOR', name: '多伦多', districts: [] },
          { code: 'CA-OTT', name: '渥太华', districts: [] },
        ],
      },
      {
        code: 'CA-BC',
        name: '不列颠哥伦比亚省',
        cities: [{ code: 'CA-VAN', name: '温哥华', districts: [] }],
      },
    ],
  },
  {
    code: 'JP',
    name: '日本',
    provinces: [
      {
        code: 'JP-13',
        name: '东京都',
        cities: [{ code: 'JP-TYO', name: '东京', districts: [] }],
      },
      {
        code: 'JP-27',
        name: '大阪府',
        cities: [{ code: 'JP-OSA', name: '大阪', districts: [] }],
      },
      {
        code: 'JP-26',
        name: '京都府',
        cities: [{ code: 'JP-UKY', name: '京都', districts: [] }],
      },
    ],
  },
  {
    code: 'SG',
    name: '新加坡',
    provinces: [
      {
        code: 'SG-01',
        name: '新加坡',
        cities: [{ code: 'SG-SIN', name: '新加坡市', districts: [] }],
      },
    ],
  },
  {
    code: 'MY',
    name: '马来西亚',
    provinces: [
      {
        code: 'MY-14',
        name: '吉隆坡',
        cities: [{ code: 'MY-KUL', name: '吉隆坡市', districts: [] }],
      },
      {
        code: 'MY-07',
        name: '槟城州',
        cities: [{ code: 'MY-PEN', name: '乔治市', districts: [] }],
      },
      {
        code: 'MY-01',
        name: '柔佛州',
        cities: [{ code: 'MY-JHB', name: '新山', districts: [] }],
      },
    ],
  },
  {
    code: 'AU',
    name: '澳大利亚',
    provinces: [
      {
        code: 'AU-NSW',
        name: '新南威尔士州',
        cities: [{ code: 'AU-SYD', name: '悉尼', districts: [] }],
      },
      {
        code: 'AU-VIC',
        name: '维多利亚州',
        cities: [{ code: 'AU-MEL', name: '墨尔本', districts: [] }],
      },
    ],
  },
  {
    code: 'GB',
    name: '英国',
    provinces: [
      {
        code: 'GB-ENG',
        name: '英格兰',
        cities: [
          { code: 'GB-LON', name: '伦敦', districts: [] },
          { code: 'GB-MAN', name: '曼彻斯特', districts: [] },
        ],
      },
    ],
  },
  {
    code: 'FR',
    name: '法国',
    provinces: [
      {
        code: 'FR-IDF',
        name: '法兰西岛',
        cities: [{ code: 'FR-PAR', name: '巴黎', districts: [] }],
      },
    ],
  },
  {
    code: 'DE',
    name: '德国',
    provinces: [
      {
        code: 'DE-BE',
        name: '柏林州',
        cities: [{ code: 'DE-BER', name: '柏林', districts: [] }],
      },
      {
        code: 'DE-BY',
        name: '巴伐利亚州',
        cities: [{ code: 'DE-MUC', name: '慕尼黑', districts: [] }],
      },
    ],
  },
  {
    code: 'KR',
    name: '韩国',
    provinces: [
      {
        code: 'KR-11',
        name: '首尔特别市',
        cities: [{ code: 'KR-SEL', name: '首尔', districts: [] }],
      },
    ],
  },
];

let cachedCountries: PlaceRegionCountry[] | null = null;

export function getAllPlaceCountries(): PlaceRegionCountry[] {
  if (cachedCountries) return cachedCountries;

  const mainlandProvinces: PlaceRegionProvince[] = regionData.map((prov) => ({
    code: normalizeGbCode(prov.value),
    name: prov.label,
    cities: (prov.children ?? []).map((city) => {
      const isHolder = INTERNAL_CITY_HOLDERS.has(city.label);
      const histKey = `${prov.label}|${isHolder ? '' : city.label}`;
      const baseDistricts: PlaceRegionDistrict[] = (city.children ?? []).map((dist) => ({
        code: normalizeGbCode(dist.value),
        name: dist.label,
      }));
      const histDistricts = HISTORICAL_ABOLISHED_DISTRICTS[histKey] ?? [];
      const existingNames = new Set(baseDistricts.map((d) => d.name));
      const mergedDistricts = [
        ...baseDistricts,
        ...histDistricts.filter((d) => !existingNames.has(d.name)),
      ];
      return {
        code: normalizeGbCode(city.value),
        name: city.label,
        isInternalHolder: isHolder,
        districts: mergedDistricts,
      };
    }),
  }));

  const china: PlaceRegionCountry = {
    code: 'CN',
    name: '中国',
    provinces: [...mainlandProvinces, ...SPECIAL_CHINA_PROVINCES],
  };

  cachedCountries = [china, ...OVERSEAS_COUNTRIES];
  return cachedCountries;
}

export function getChinaProvinces(): PlaceRegionProvince[] {
  return getAllPlaceCountries()[0]?.provinces ?? [];
}
