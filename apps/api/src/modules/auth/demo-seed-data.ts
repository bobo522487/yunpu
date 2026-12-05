import type {
  ArticleContentJson,
  BookSectionsInput,
  CreateArticleInput,
  CreateBookInput,
  CreatePersonEventInput,
  CreatePersonInput,
  GenealogyDateInput,
  PersonNameKind,
  RelationKind,
} from "@yunpu/shared";

export const DEMO_PROJECT_NAME = "眉山苏氏族谱（范例）";
export const DEMO_LINEAGE_FOLDER_NAME = "总谱系与支系";
export const DEMO_LINEAGE_NAME = "眉山苏氏总谱系";
export const DEMO_PROGENITOR_NAME = "苏序";

type StructuredPlace = {
  schemaVersion: 1;
  kind: "structured";
  country: string;
  province?: string;
  city?: string;
  district?: string;
  originalText: string;
};

export const PLACES = {
  meishan: {
    schemaVersion: 1,
    kind: "structured",
    country: "中国",
    province: "四川省",
    city: "眉山市",
    district: "东坡区",
    originalText: "四川眉州眉山县纱縠行",
  },
  qingshen: {
    schemaVersion: 1,
    kind: "structured",
    country: "中国",
    province: "四川省",
    city: "眉山市",
    district: "青神县",
    originalText: "四川眉州青神县",
  },
  kaifeng: {
    schemaVersion: 1,
    kind: "structured",
    country: "中国",
    province: "河南省",
    city: "开封市",
    originalText: "北宋东京汴梁（开封）",
  },
  hangzhou: {
    schemaVersion: 1,
    kind: "structured",
    country: "中国",
    province: "浙江省",
    city: "杭州市",
    originalText: "浙江杭州钱塘",
  },
  huangzhou: {
    schemaVersion: 1,
    kind: "structured",
    country: "中国",
    province: "湖北省",
    city: "黄冈市",
    district: "黄州区",
    originalText: "湖北黄州（今黄冈）",
  },
  huizhou: {
    schemaVersion: 1,
    kind: "structured",
    country: "中国",
    province: "广东省",
    city: "惠州市",
    originalText: "广东惠州白鹤峰",
  },
  danzhou: {
    schemaVersion: 1,
    kind: "structured",
    country: "中国",
    province: "海南省",
    city: "儋州市",
    originalText: "海南儋州中和镇",
  },
  changzhou: {
    schemaVersion: 1,
    kind: "structured",
    country: "中国",
    province: "江苏省",
    city: "常州市",
    originalText: "江苏常州顾塘桥孙氏馆",
  },
  jiaxian: {
    schemaVersion: 1,
    kind: "structured",
    country: "中国",
    province: "河南省",
    city: "平顶山市",
    district: "郏县",
    originalText: "河南汝州郏城县小峨眉山（三苏坟）",
  },
  xuchang: {
    schemaVersion: 1,
    kind: "structured",
    country: "中国",
    province: "河南省",
    city: "许昌市",
    originalText: "河南颍昌府（许昌）",
  },
  jinhua: {
    schemaVersion: 1,
    kind: "structured",
    country: "中国",
    province: "浙江省",
    city: "金华市",
    originalText: "浙江婺州（今金华兰溪）",
  },
} satisfies Record<string, StructuredPlace>;

function gDate(
  year: number,
  month?: number,
  day?: number,
  options?: {
    qualifier?: "exact" | "about" | "before" | "after";
    originalText?: string;
  },
): GenealogyDateInput {
  const precision =
    day !== undefined ? "day" : month !== undefined ? "month" : "year";
  return {
    schemaVersion: 1,
    kind: "date",
    calendar: "gregorian",
    qualifier: options?.qualifier ?? "exact",
    precision,
    parts: {
      year,
      ...(month !== undefined ? { month } : {}),
      ...(day !== undefined ? { day } : {}),
    },
    ...(options?.originalText ? { originalText: options.originalText } : {}),
  };
}

export interface DemoPersonSeed {
  key: string;
  input: Omit<CreatePersonInput, "lineageId">;
  names?: Array<{ kind: PersonNameKind; value: string; label?: string }>;
}

export interface DemoRelationSeed {
  from: string;
  to: string;
  kind: RelationKind;
  isPrimary?: boolean;
  fromRoleLabel?: string;
  toRoleLabel?: string;
  sortOrder: number;
}

export interface DemoEventSeed {
  person: string;
  input: Omit<CreatePersonEventInput, "relationId"> & {
    spouseKey?: string;
  };
}

/**
 * 眉山苏氏五世真实历史范本（共 40 人，覆盖五世同堂、元配/继室/妾室多配偶、
 * 同父异母子女、过继立嗣、女性血脉、幼殇夭折、字/号/小名/谥号与公历/年号对照）。
 */
export const DEMO_PERSONS: DemoPersonSeed[] = [
  // ---- 第一世（2人）----
  {
    key: "suXu",
    input: {
      displayName: "苏序",
      surname: "苏",
      sex: "male",
      birthYear: 973,
      deathYear: 1047,
      isLiving: false,
      relationTitle: "始祖",
      biography:
        "眉山苏氏近祖，为人疏财仗义、笃好作诗。灾年开仓济邻，斥资教子苏涣中进士，奠定三苏家风根基。",
    },
    names: [{ kind: "courtesy", value: "仲先", label: "字" }],
  },
  {
    key: "shiShi1",
    input: {
      displayName: "史氏",
      surname: "史",
      sex: "female",
      deathYear: 1033,
      isLiving: false,
      relationTitle: "始祖母",
      biography: "始祖苏序元配，眉山望族史氏女，生澹、涣、洵三子与二女。",
    },
  },

  // ---- 第二世（5人：三房并立）----
  {
    key: "suDan",
    input: {
      displayName: "苏澹",
      surname: "苏",
      sex: "male",
      isLiving: false,
      relationTitle: "二世长子",
      biography: "苏序长子，早卒。",
    },
  },
  {
    key: "suHuan",
    input: {
      displayName: "苏涣",
      surname: "苏",
      sex: "male",
      birthYear: 1001,
      deathYear: 1062,
      isLiving: false,
      relationTitle: "二世次子",
      biography:
        "天圣二年进士，眉山苏氏首位登科者，历官衡州、祥符知县及提点利州路刑狱，政声卓著。",
    },
    names: [{ kind: "courtesy", value: "文甫", label: "字" }],
  },
  {
    key: "yangShi",
    input: {
      displayName: "杨氏",
      surname: "杨",
      sex: "female",
      isLiving: false,
      relationTitle: "二世次媳",
      biography: "苏涣正室，育不欺、不疑、不危三子。",
    },
  },
  {
    key: "suXun",
    input: {
      displayName: "苏洵",
      surname: "苏",
      sex: "male",
      birthYear: 1009,
      deathYear: 1066,
      isLiving: false,
      relationTitle: "二世三子",
      biography:
        "唐宋八大家之一，二十七岁发愤苦读，嘉祐间携二子轼、辙入京受欧阳修激赏。亲撰《苏氏族谱引》《族谱亭记》，创立「苏式体」修谱体例。",
    },
    names: [
      { kind: "courtesy", value: "明允", label: "字" },
      { kind: "art", value: "老泉", label: "号" },
    ],
  },
  {
    key: "chengShi",
    input: {
      displayName: "程氏",
      surname: "程",
      sex: "female",
      birthYear: 1010,
      deathYear: 1057,
      isLiving: false,
      relationTitle: "二世三媳",
      biography:
        "眉山大理寺丞程文应之女，苏洵元配。罄嫁妆助夫治生，亲授苏轼、苏辙读《后汉书·范滂传》，以气节励子。",
    },
  },

  // ---- 第三世（11人：从兄弟、姊妹、早夭、苏轼三妻妾、苏辙夫妇）----
  {
    key: "suBuqi",
    input: {
      displayName: "苏不欺",
      surname: "苏",
      sex: "male",
      isLiving: false,
      generationWord: "不",
      relationTitle: "三世从兄",
      biography: "苏涣长子，举进士，任太常博士，五子皆登科。",
    },
    names: [{ kind: "courtesy", value: "子正", label: "字" }],
  },
  {
    key: "puShi",
    input: {
      displayName: "蒲氏",
      surname: "蒲",
      sex: "female",
      isLiving: false,
      relationTitle: "三世从嫂",
    },
  },
  {
    key: "suBuyi",
    input: {
      displayName: "苏不疑",
      surname: "苏",
      sex: "male",
      isLiving: false,
      generationWord: "不",
      relationTitle: "三世从兄",
      biography: "苏涣次子，笃学好义。",
    },
    names: [{ kind: "courtesy", value: "子明", label: "字" }],
  },
  {
    key: "suBuwei",
    input: {
      displayName: "苏不危",
      surname: "苏",
      sex: "male",
      isLiving: false,
      generationWord: "不",
      relationTitle: "三世从兄",
      biography: "苏涣三子。",
    },
  },
  {
    key: "suJingxian",
    input: {
      displayName: "苏景先",
      surname: "苏",
      sex: "male",
      isLiving: false,
      relationTitle: "三世长子",
      notes: "幼年早夭。",
      biography: "苏洵长子，早夭。",
    },
  },
  {
    key: "suBaniang",
    input: {
      displayName: "苏八娘",
      surname: "苏",
      sex: "female",
      birthYear: 1035,
      deathYear: 1052,
      isLiving: false,
      relationTitle: "三世女",
      biography: "苏洵之女、苏轼胞姐，适表兄程之才，聪慧能文，早逝。",
    },
  },
  {
    key: "suShi",
    input: {
      displayName: "苏轼",
      surname: "苏",
      sex: "male",
      birthYear: 1037,
      deathYear: 1101,
      isLiving: false,
      relationTitle: "三世次子",
      biography:
        "北宋文学巨擘，唐宋八大家之一，诗、词、文、书、画俱臻绝顶。历仕凤翔、杭州、密州、徐州、湖州、登州、颍州、扬州、定州，遭乌台诗案后迭谪黄州、惠州、儋州，豁达自适，留《赤壁赋》《东坡乐府》等传世名篇。",
    },
    names: [
      { kind: "courtesy", value: "子瞻", label: "字" },
      { kind: "art", value: "东坡居士", label: "号" },
      { kind: "posthumous", value: "文忠", label: "谥" },
    ],
  },
  {
    key: "wangFu",
    input: {
      displayName: "王弗",
      surname: "王",
      sex: "female",
      birthYear: 1039,
      deathYear: 1065,
      isLiving: false,
      relationTitle: "元配",
      biography:
        "眉州青神乡贡进士王方之女，年十六适苏轼，敏而静，尝幕后听客评人以佐苏轼，生长子苏迈。",
    },
  },
  {
    key: "wangRunzhi",
    input: {
      displayName: "王闰之",
      surname: "王",
      sex: "female",
      birthYear: 1048,
      deathYear: 1093,
      isLiving: false,
      relationTitle: "继室",
      biography:
        "王弗堂妹，治平间继室适苏轼，相伴二十五载，历乌台诗案与黄州贬谪而无怨，育苏迨、苏过，并抚养长子苏迈成人。",
    },
    names: [{ kind: "courtesy", value: "季章", label: "字" }],
  },
  {
    key: "wangChaoyun",
    input: {
      displayName: "王朝云",
      surname: "王",
      sex: "female",
      birthYear: 1062,
      deathYear: 1096,
      isLiving: false,
      relationTitle: "侍妾",
      biography:
        "浙江钱塘人，苏轼侍妾，敏悟知书，唯一随苏轼远谪岭南惠州之伴侣，生四子苏遁。",
    },
    names: [{ kind: "courtesy", value: "子霞", label: "字" }],
  },
  {
    key: "suZhe",
    input: {
      displayName: "苏辙",
      surname: "苏",
      sex: "male",
      birthYear: 1039,
      deathYear: 1112,
      isLiving: false,
      relationTitle: "三世三子",
      biography:
        "唐宋八大家之一，与兄苏轼同科进士，官至尚书右丞、门下侍郎。晚年退居许昌颍滨，著《栾城集》《诗集传》。",
    },
    names: [
      { kind: "courtesy", value: "子由", label: "字" },
      { kind: "art", value: "颍滨遗老", label: "号" },
      { kind: "posthumous", value: "文定", label: "谥" },
    ],
  },
  {
    key: "shiShi2",
    input: {
      displayName: "史氏",
      surname: "史",
      sex: "female",
      birthYear: 1039,
      deathYear: 1117,
      isLiving: false,
      relationTitle: "元配",
      biography: "苏辙元配，相伴六十载，育迟、适、远三子及诸女。",
    },
  },

  // ---- 第四世（14人：堂兄房、苏轼四子及多配偶、苏辙三子及多配偶）----
  {
    key: "suQiancheng",
    input: {
      displayName: "苏千乘",
      surname: "苏",
      sex: "male",
      isLiving: false,
      generationWord: "千",
      relationTitle: "四世从子",
      biography: "苏不欺长子，进士及第，门风清谨。",
    },
  },
  {
    key: "suMai",
    input: {
      displayName: "苏迈",
      surname: "苏",
      sex: "male",
      birthYear: 1059,
      deathYear: 1119,
      isLiving: false,
      relationTitle: "四世长子",
      biography:
        "苏轼与元配王弗所生长子。乌台诗案时日赴御史台送饭营救父亲；元丰四年登进士，任德兴县尉、嘉禾令，苏轼送其赴任同游石钟山成《石钟山记》。",
    },
    names: [
      { kind: "courtesy", value: "伯达", label: "字" },
      { kind: "other", value: "维康", label: "又字" },
    ],
  },
  {
    key: "lvShi",
    input: {
      displayName: "吕氏",
      surname: "吕",
      sex: "female",
      deathYear: 1082,
      isLiving: false,
      relationTitle: "元配",
      biography: "吕陶之女，苏迈元配，卒葬黄州。",
    },
  },
  {
    key: "shiShi3",
    input: {
      displayName: "石氏",
      surname: "石",
      sex: "female",
      isLiving: false,
      relationTitle: "继室",
      biography: "石康伯之女，元丰八年继室适苏迈。",
    },
  },
  {
    key: "suDai",
    input: {
      displayName: "苏迨",
      surname: "苏",
      sex: "male",
      birthYear: 1070,
      deathYear: 1126,
      isLiving: false,
      relationTitle: "四世次子",
      biography:
        "苏轼与继室王闰之所生次子，幼名竺僧，好学工文，绍圣间登科，历官太常博士、驾部员外郎。",
    },
    names: [
      { kind: "courtesy", value: "仲豫", label: "字" },
      { kind: "milk", value: "竺僧", label: "小名" },
    ],
  },
  {
    key: "ouyangShi",
    input: {
      displayName: "欧阳氏",
      surname: "欧阳",
      sex: "female",
      isLiving: false,
      relationTitle: "正室",
      biography: "欧阳修孙女、欧阳发之女，适苏迨，成欧苏两家通家世好。",
    },
  },
  {
    key: "suGuo",
    input: {
      displayName: "苏过",
      surname: "苏",
      sex: "male",
      birthYear: 1072,
      deathYear: 1123,
      isLiving: false,
      relationTitle: "四世三子",
      biography:
        "苏轼与王闰之所生三子，善诗文书画，人称「小坡」。终身侍奉苏轼最久，随父远谪惠州、儋州，著《斜川集》。",
    },
    names: [
      { kind: "courtesy", value: "叔党", label: "字" },
      { kind: "art", value: "斜川居士", label: "号" },
      { kind: "other", value: "小坡", label: "世称" },
    ],
  },
  {
    key: "fanShi",
    input: {
      displayName: "范氏",
      surname: "范",
      sex: "female",
      isLiving: false,
      relationTitle: "正室",
      biography: "苏过正室，育籥、籍、节、笈等七子。",
    },
  },
  {
    key: "suDun",
    input: {
      displayName: "苏遁",
      surname: "苏",
      sex: "male",
      birthYear: 1083,
      deathYear: 1084,
      isLiving: false,
      relationTitle: "四世四子",
      notes: "幼殇，侍妾王朝云所生。",
      biography: "苏轼与侍妾王朝云所生四子，未满周岁而殇。",
    },
  },
  {
    key: "suChi",
    input: {
      displayName: "苏迟",
      surname: "苏",
      sex: "male",
      birthYear: 1070,
      deathYear: 1155,
      isLiving: false,
      relationTitle: "四世长子",
      biography:
        "苏辙长子，南渡后知婺州（今浙江金华），奏减岁买罗帛惠民，父老立生祠祀之。",
    },
    names: [
      { kind: "courtesy", value: "伯充", label: "字" },
      { kind: "milk", value: "梁", label: "小名" },
    ],
  },
  {
    key: "kongShi",
    input: {
      displayName: "孔氏",
      surname: "孔",
      sex: "female",
      isLiving: false,
      relationTitle: "元配",
      biography: "苏迟前室。",
    },
  },
  {
    key: "liangShi",
    input: {
      displayName: "梁氏",
      surname: "梁",
      sex: "female",
      isLiving: false,
      relationTitle: "继室",
      biography: "北宋状元梁颢曾孙女、梁子美之女，苏迟继室。",
    },
  },
  {
    key: "suShi4",
    input: {
      displayName: "苏适",
      surname: "苏",
      sex: "male",
      birthYear: 1062,
      deathYear: 1122,
      isLiving: false,
      relationTitle: "四世次子",
      biography: "苏辙次子，承胞兄苏迟长子苏籀过继立嗣。",
    },
    names: [{ kind: "courtesy", value: "仲南", label: "字" }],
  },
  {
    key: "suYuan",
    input: {
      displayName: "苏远",
      surname: "苏",
      sex: "male",
      birthYear: 1068,
      isLiving: false,
      relationTitle: "四世三子",
      biography: "苏辙三子，谨守家学。",
    },
    names: [{ kind: "courtesy", value: "叔宽", label: "字" }],
  },

  // ---- 第五世（7人：竹字辈 + 过继立嗣 + 南渡名宦）----
  {
    key: "suDan5",
    input: {
      displayName: "苏箪",
      surname: "苏",
      sex: "male",
      birthYear: 1077,
      isLiving: false,
      generationWord: "竹",
      relationTitle: "五世长孙",
      biography: "苏迈长子，苏轼长孙，名从竹字辈。",
    },
  },
  {
    key: "suFu",
    input: {
      displayName: "苏符",
      surname: "苏",
      sex: "male",
      birthYear: 1086,
      deathYear: 1156,
      isLiving: false,
      generationWord: "竹",
      relationTitle: "五世次孙",
      biography: "苏迈次子，南宋官至礼部尚书、权尚书左丞，常州苏氏显宦。",
    },
    names: [{ kind: "courtesy", value: "仲虎", label: "字" }],
  },
  {
    key: "wangShi5",
    input: {
      displayName: "王氏",
      surname: "王",
      sex: "female",
      isLiving: false,
      relationTitle: "正室",
    },
  },
  {
    key: "suJi",
    input: {
      displayName: "苏籍",
      surname: "苏",
      sex: "male",
      isLiving: false,
      generationWord: "竹",
      relationTitle: "五世三孙",
      biography: "苏过三子，定居常州城内白云尖，为常州「东苏」一脉始祖。",
    },
  },
  {
    key: "suZhou",
    input: {
      displayName: "苏籀",
      surname: "苏",
      sex: "male",
      birthYear: 1091,
      deathYear: 1160,
      isLiving: false,
      generationWord: "竹",
      relationTitle: "五世嗣孙",
      notes: "本生父为苏迟，过继胞叔苏适为嗣。",
      biography:
        "苏迟长子，出继胞叔苏适为嗣。幼随祖父苏辙居颍昌九载，南渡随父居婺州，历官大宗正丞、台州通判，著《栾城先生遗言》《双溪集》。",
    },
    names: [{ kind: "courtesy", value: "仲滋", label: "字" }],
  },
  {
    key: "suJian",
    input: {
      displayName: "苏简",
      surname: "苏",
      sex: "male",
      deathYear: 1166,
      isLiving: false,
      generationWord: "竹",
      relationTitle: "五世次孙",
      biography:
        "苏迟次子，徙居婺州，历知严、广、洪诸州，官至直龙图阁，著《山堂文集》二十卷。",
    },
    names: [{ kind: "courtesy", value: "伯业", label: "字" }],
  },
  {
    key: "suCe",
    input: {
      displayName: "苏策",
      surname: "苏",
      sex: "male",
      isLiving: false,
      generationWord: "竹",
      relationTitle: "五世三孙",
      biography: "苏迟幼子，历知钱塘县、军器监丞，父丧去职守孝栖真寺。",
    },
    names: [{ kind: "courtesy", value: "伯行", label: "字" }],
  },
];

export const DEMO_RELATIONS: DemoRelationSeed[] = [
  // 第一世配偶与二世子女
  {
    from: "suXu",
    to: "shiShi1",
    kind: "spouse",
    fromRoleLabel: "夫",
    toRoleLabel: "元配",
    sortOrder: 0,
  },
  {
    from: "suXu",
    to: "suDan",
    kind: "biological_parent",
    isPrimary: true,
    sortOrder: 0,
  },
  { from: "shiShi1", to: "suDan", kind: "biological_parent", sortOrder: 0 },
  {
    from: "suXu",
    to: "suHuan",
    kind: "biological_parent",
    isPrimary: true,
    sortOrder: 1,
  },
  { from: "shiShi1", to: "suHuan", kind: "biological_parent", sortOrder: 1 },
  {
    from: "suXu",
    to: "suXun",
    kind: "biological_parent",
    isPrimary: true,
    sortOrder: 2,
  },
  { from: "shiShi1", to: "suXun", kind: "biological_parent", sortOrder: 2 },

  // 第二世：苏涣一房
  {
    from: "suHuan",
    to: "yangShi",
    kind: "spouse",
    fromRoleLabel: "夫",
    toRoleLabel: "正室",
    sortOrder: 0,
  },
  {
    from: "suHuan",
    to: "suBuqi",
    kind: "biological_parent",
    isPrimary: true,
    sortOrder: 0,
  },
  { from: "yangShi", to: "suBuqi", kind: "biological_parent", sortOrder: 0 },
  {
    from: "suHuan",
    to: "suBuyi",
    kind: "biological_parent",
    isPrimary: true,
    sortOrder: 1,
  },
  { from: "yangShi", to: "suBuyi", kind: "biological_parent", sortOrder: 1 },
  {
    from: "suHuan",
    to: "suBuwei",
    kind: "biological_parent",
    isPrimary: true,
    sortOrder: 2,
  },
  { from: "yangShi", to: "suBuwei", kind: "biological_parent", sortOrder: 2 },

  // 第二世：苏洵一房
  {
    from: "suXun",
    to: "chengShi",
    kind: "spouse",
    fromRoleLabel: "夫",
    toRoleLabel: "元配",
    sortOrder: 0,
  },
  {
    from: "suXun",
    to: "suJingxian",
    kind: "biological_parent",
    isPrimary: true,
    sortOrder: 0,
  },
  {
    from: "chengShi",
    to: "suJingxian",
    kind: "biological_parent",
    sortOrder: 0,
  },
  {
    from: "suXun",
    to: "suBaniang",
    kind: "biological_parent",
    isPrimary: true,
    sortOrder: 1,
  },
  {
    from: "chengShi",
    to: "suBaniang",
    kind: "biological_parent",
    sortOrder: 1,
  },
  {
    from: "suXun",
    to: "suShi",
    kind: "biological_parent",
    isPrimary: true,
    sortOrder: 2,
  },
  { from: "chengShi", to: "suShi", kind: "biological_parent", sortOrder: 2 },
  {
    from: "suXun",
    to: "suZhe",
    kind: "biological_parent",
    isPrimary: true,
    sortOrder: 3,
  },
  { from: "chengShi", to: "suZhe", kind: "biological_parent", sortOrder: 3 },

  // 第三世：苏不欺一房
  {
    from: "suBuqi",
    to: "puShi",
    kind: "spouse",
    fromRoleLabel: "夫",
    toRoleLabel: "正室",
    sortOrder: 0,
  },
  {
    from: "suBuqi",
    to: "suQiancheng",
    kind: "biological_parent",
    isPrimary: true,
    sortOrder: 0,
  },
  { from: "puShi", to: "suQiancheng", kind: "biological_parent", sortOrder: 0 },

  // 第三世：苏轼三任妻妾 + 四子（不同生母）
  {
    from: "suShi",
    to: "wangFu",
    kind: "spouse",
    fromRoleLabel: "夫",
    toRoleLabel: "元配",
    sortOrder: 0,
  },
  {
    from: "suShi",
    to: "wangRunzhi",
    kind: "spouse",
    fromRoleLabel: "夫",
    toRoleLabel: "继室",
    sortOrder: 1,
  },
  {
    from: "suShi",
    to: "wangChaoyun",
    kind: "spouse",
    fromRoleLabel: "夫",
    toRoleLabel: "侍妾",
    sortOrder: 2,
  },
  {
    from: "suShi",
    to: "suMai",
    kind: "biological_parent",
    isPrimary: true,
    sortOrder: 0,
  },
  { from: "wangFu", to: "suMai", kind: "biological_parent", sortOrder: 0 },
  {
    from: "suShi",
    to: "suDai",
    kind: "biological_parent",
    isPrimary: true,
    sortOrder: 1,
  },
  { from: "wangRunzhi", to: "suDai", kind: "biological_parent", sortOrder: 1 },
  {
    from: "suShi",
    to: "suGuo",
    kind: "biological_parent",
    isPrimary: true,
    sortOrder: 2,
  },
  { from: "wangRunzhi", to: "suGuo", kind: "biological_parent", sortOrder: 2 },
  {
    from: "suShi",
    to: "suDun",
    kind: "biological_parent",
    isPrimary: true,
    sortOrder: 3,
  },
  { from: "wangChaoyun", to: "suDun", kind: "biological_parent", sortOrder: 3 },

  // 第三世：苏辙一房
  {
    from: "suZhe",
    to: "shiShi2",
    kind: "spouse",
    fromRoleLabel: "夫",
    toRoleLabel: "元配",
    sortOrder: 0,
  },
  {
    from: "suZhe",
    to: "suChi",
    kind: "biological_parent",
    isPrimary: true,
    sortOrder: 0,
  },
  { from: "shiShi2", to: "suChi", kind: "biological_parent", sortOrder: 0 },
  {
    from: "suZhe",
    to: "suShi4",
    kind: "biological_parent",
    isPrimary: true,
    sortOrder: 1,
  },
  { from: "shiShi2", to: "suShi4", kind: "biological_parent", sortOrder: 1 },
  {
    from: "suZhe",
    to: "suYuan",
    kind: "biological_parent",
    isPrimary: true,
    sortOrder: 2,
  },
  { from: "shiShi2", to: "suYuan", kind: "biological_parent", sortOrder: 2 },

  // 第四世：苏迈（双配偶）、苏迨、苏过
  {
    from: "suMai",
    to: "lvShi",
    kind: "spouse",
    fromRoleLabel: "夫",
    toRoleLabel: "元配",
    sortOrder: 0,
  },
  {
    from: "suMai",
    to: "shiShi3",
    kind: "spouse",
    fromRoleLabel: "夫",
    toRoleLabel: "继室",
    sortOrder: 1,
  },
  {
    from: "suMai",
    to: "suDan5",
    kind: "biological_parent",
    isPrimary: true,
    sortOrder: 0,
  },
  { from: "lvShi", to: "suDan5", kind: "biological_parent", sortOrder: 0 },
  {
    from: "suMai",
    to: "suFu",
    kind: "biological_parent",
    isPrimary: true,
    sortOrder: 1,
  },
  { from: "shiShi3", to: "suFu", kind: "biological_parent", sortOrder: 1 },

  {
    from: "suDai",
    to: "ouyangShi",
    kind: "spouse",
    fromRoleLabel: "夫",
    toRoleLabel: "正室",
    sortOrder: 0,
  },

  {
    from: "suGuo",
    to: "fanShi",
    kind: "spouse",
    fromRoleLabel: "夫",
    toRoleLabel: "正室",
    sortOrder: 0,
  },
  {
    from: "suGuo",
    to: "suJi",
    kind: "biological_parent",
    isPrimary: true,
    sortOrder: 0,
  },
  { from: "fanShi", to: "suJi", kind: "biological_parent", sortOrder: 0 },

  // 第四世：苏迟（双配偶）+ 苏适（承嗣苏籀）
  {
    from: "suChi",
    to: "kongShi",
    kind: "spouse",
    fromRoleLabel: "夫",
    toRoleLabel: "元配",
    sortOrder: 0,
  },
  {
    from: "suChi",
    to: "liangShi",
    kind: "spouse",
    fromRoleLabel: "夫",
    toRoleLabel: "继室",
    sortOrder: 1,
  },
  // 苏籀：本生父为苏迟，过继胞叔苏适为嗣（双线检验 biological_parent + ritual_heir）
  {
    from: "suChi",
    to: "suZhou",
    kind: "biological_parent",
    fromRoleLabel: "生父",
    toRoleLabel: "出继长子",
    sortOrder: 0,
  },
  {
    from: "suShi4",
    to: "suZhou",
    kind: "ritual_heir",
    isPrimary: true,
    fromRoleLabel: "嗣父",
    toRoleLabel: "嗣子",
    sortOrder: 0,
  },
  {
    from: "suChi",
    to: "suJian",
    kind: "biological_parent",
    isPrimary: true,
    sortOrder: 1,
  },
  { from: "liangShi", to: "suJian", kind: "biological_parent", sortOrder: 1 },
  {
    from: "suChi",
    to: "suCe",
    kind: "biological_parent",
    isPrimary: true,
    sortOrder: 2,
  },
  { from: "liangShi", to: "suCe", kind: "biological_parent", sortOrder: 2 },

  // 第五世：苏符配偶
  {
    from: "suFu",
    to: "wangShi5",
    kind: "spouse",
    fromRoleLabel: "夫",
    toRoleLabel: "正室",
    sortOrder: 0,
  },
];

export const DEMO_EVENTS: DemoEventSeed[] = [
  // ---- 生卒规范事件（由 person_event 单一真源承载）----
  {
    person: "suXu",
    input: {
      type: "birth",
      structuredDate: gDate(973, 1, 19, {
        originalText: "北宋开宝五年十二月十三日",
      }),
      structuredPlace: PLACES.meishan,
      sortOrder: 0,
    },
  },
  {
    person: "suXu",
    input: {
      type: "death",
      structuredDate: gDate(1047, 5, 11, {
        originalText: "庆历七年四月十四日",
      }),
      structuredPlace: PLACES.meishan,
      description: "享年七十五岁，葬眉山老翁泉畔，累赠大理评事、太子太保。",
      sortOrder: 0,
    },
  },
  {
    person: "shiShi1",
    input: {
      type: "death",
      structuredDate: gDate(1033, 5, 11, { originalText: "明道二年四月" }),
      structuredPlace: PLACES.meishan,
      sortOrder: 0,
    },
  },
  {
    person: "suHuan",
    input: {
      type: "birth",
      structuredDate: gDate(1001),
      structuredPlace: PLACES.meishan,
      sortOrder: 0,
    },
  },
  {
    person: "suHuan",
    input: {
      type: "death",
      structuredDate: gDate(1062),
      structuredPlace: PLACES.meishan,
      sortOrder: 0,
    },
  },
  {
    person: "suXun",
    input: {
      type: "birth",
      structuredDate: gDate(1009, 5, 22, {
        originalText: "大中祥符二年四月二十五日",
      }),
      structuredPlace: PLACES.meishan,
      sortOrder: 0,
    },
  },
  {
    person: "suXun",
    input: {
      type: "death",
      structuredDate: gDate(1066, 5, 21, {
        originalText: "治平三年四月二十五日",
      }),
      structuredPlace: PLACES.kaifeng,
      description: "卒于京师汴梁，扶柩归葬眉山，赠光禄寺丞。",
      sortOrder: 0,
    },
  },
  {
    person: "chengShi",
    input: {
      type: "birth",
      structuredDate: gDate(1010),
      structuredPlace: PLACES.meishan,
      sortOrder: 0,
    },
  },
  {
    person: "chengShi",
    input: {
      type: "death",
      structuredDate: gDate(1057, 5, 13, {
        originalText: "嘉祐二年四月八日",
      }),
      structuredPlace: PLACES.meishan,
      description: "卒于眉山，司马光撰墓志铭，赠成国太夫人。",
      sortOrder: 0,
    },
  },
  {
    person: "suBaniang",
    input: {
      type: "birth",
      structuredDate: gDate(1035),
      structuredPlace: PLACES.meishan,
      sortOrder: 0,
    },
  },
  {
    person: "suBaniang",
    input: {
      type: "death",
      structuredDate: gDate(1052),
      structuredPlace: PLACES.meishan,
      description: "年十八卒于夫家程氏。",
      sortOrder: 0,
    },
  },
  {
    person: "suShi",
    input: {
      type: "birth",
      structuredDate: gDate(1037, 1, 8, {
        originalText: "宋仁宗景祐三年十二月十九日乙卯时",
      }),
      structuredPlace: PLACES.meishan,
      sortOrder: 0,
    },
  },
  {
    person: "suShi",
    input: {
      type: "death",
      structuredDate: gDate(1101, 8, 24, {
        originalText: "建中靖国元年七月二十八日",
      }),
      structuredPlace: PLACES.changzhou,
      description: "病逝于常州顾塘桥孙氏馆，次年归葬河南汝州郏城县小峨眉山。",
      sortOrder: 0,
    },
  },
  {
    person: "wangFu",
    input: {
      type: "birth",
      structuredDate: gDate(1039),
      structuredPlace: PLACES.qingshen,
      sortOrder: 0,
    },
  },
  {
    person: "wangFu",
    input: {
      type: "death",
      structuredDate: gDate(1065, 7, 3, {
        originalText: "治平二年五月二十八日",
      }),
      structuredPlace: PLACES.kaifeng,
      description:
        "年二十七卒于京师，归葬眉山短松冈；十年后苏轼赋《江城子》悼之。",
      sortOrder: 0,
    },
  },
  {
    person: "wangRunzhi",
    input: {
      type: "birth",
      structuredDate: gDate(1048),
      structuredPlace: PLACES.qingshen,
      sortOrder: 0,
    },
  },
  {
    person: "wangRunzhi",
    input: {
      type: "death",
      structuredDate: gDate(1093, 9, 1, { originalText: "元祐八年八月一日" }),
      structuredPlace: PLACES.kaifeng,
      description: "卒于京师，后与苏轼合葬郏县小峨眉山。",
      sortOrder: 0,
    },
  },
  {
    person: "wangChaoyun",
    input: {
      type: "birth",
      structuredDate: gDate(1062),
      structuredPlace: PLACES.hangzhou,
      sortOrder: 0,
    },
  },
  {
    person: "wangChaoyun",
    input: {
      type: "death",
      structuredDate: gDate(1096, 8, 13, {
        originalText: "绍圣三年七月五日",
      }),
      structuredPlace: PLACES.huizhou,
      description: "染瘟疫卒于惠州，葬惠州西湖栖禅寺松林，苏轼建六如亭悼之。",
      sortOrder: 0,
    },
  },
  {
    person: "suZhe",
    input: {
      type: "birth",
      structuredDate: gDate(1039, 3, 18, {
        originalText: "宝元二年二月二十日",
      }),
      structuredPlace: PLACES.meishan,
      sortOrder: 0,
    },
  },
  {
    person: "suZhe",
    input: {
      type: "death",
      structuredDate: gDate(1112, 10, 25, {
        originalText: "政和二年十月三日",
      }),
      structuredPlace: PLACES.xuchang,
      description: "卒于颍昌，与兄苏轼同葬河南郏县小峨眉山。",
      sortOrder: 0,
    },
  },
  {
    person: "shiShi2",
    input: {
      type: "birth",
      structuredDate: gDate(1039),
      structuredPlace: PLACES.meishan,
      sortOrder: 0,
    },
  },
  {
    person: "shiShi2",
    input: {
      type: "death",
      structuredDate: gDate(1117, 3, 25, { originalText: "政和七年二月" }),
      structuredPlace: PLACES.xuchang,
      sortOrder: 0,
    },
  },
  {
    person: "suMai",
    input: {
      type: "birth",
      structuredDate: gDate(1059),
      structuredPlace: PLACES.meishan,
      sortOrder: 0,
    },
  },
  {
    person: "suMai",
    input: {
      type: "death",
      structuredDate: gDate(1119, 3, 15, { originalText: "宣和元年二月" }),
      structuredPlace: PLACES.changzhou,
      description: "终年六十一岁。",
      sortOrder: 0,
    },
  },
  {
    person: "lvShi",
    input: {
      type: "death",
      structuredDate: gDate(1082),
      structuredPlace: PLACES.huangzhou,
      sortOrder: 0,
    },
  },
  {
    person: "suDai",
    input: {
      type: "birth",
      structuredDate: gDate(1070),
      structuredPlace: PLACES.kaifeng,
      sortOrder: 0,
    },
  },
  {
    person: "suDai",
    input: {
      type: "death",
      structuredDate: gDate(1126, undefined, undefined, {
        originalText: "靖康元年",
      }),
      structuredPlace: PLACES.changzhou,
      sortOrder: 0,
    },
  },
  {
    person: "suGuo",
    input: {
      type: "birth",
      structuredDate: gDate(1072),
      structuredPlace: PLACES.hangzhou,
      sortOrder: 0,
    },
  },
  {
    person: "suGuo",
    input: {
      type: "death",
      structuredDate: gDate(1123, undefined, undefined, {
        originalText: "宣和五年",
      }),
      structuredPlace: PLACES.jiaxian,
      description: "卒年五十二，祔葬郏县三苏坟侧。",
      sortOrder: 0,
    },
  },
  {
    person: "suDun",
    input: {
      type: "birth",
      structuredDate: gDate(1083, 11, 9, {
        originalText: "元丰六年九月二十七日",
      }),
      structuredPlace: PLACES.huangzhou,
      sortOrder: 0,
    },
  },
  {
    person: "suDun",
    input: {
      type: "death",
      structuredDate: gDate(1084, 8, 29, {
        originalText: "元丰七年七月二十六日",
      }),
      structuredPlace: PLACES.changzhou,
      description: "未满周岁夭折于金陵舟次，苏轼作《洗儿诗》《哭子遁》。",
      sortOrder: 0,
    },
  },
  {
    person: "suChi",
    input: {
      type: "birth",
      structuredDate: gDate(1070, undefined, undefined, {
        qualifier: "about",
      }),
      structuredPlace: PLACES.kaifeng,
      sortOrder: 0,
    },
  },
  {
    person: "suChi",
    input: {
      type: "death",
      structuredDate: gDate(1155, undefined, undefined, {
        originalText: "绍兴二十五年",
      }),
      structuredPlace: PLACES.jinhua,
      description: "葬兰溪灵洞栖真院侧，开启婺州金华苏氏一脉。",
      sortOrder: 0,
    },
  },
  {
    person: "suShi4",
    input: {
      type: "birth",
      structuredDate: gDate(1062),
      structuredPlace: PLACES.meishan,
      sortOrder: 0,
    },
  },
  {
    person: "suShi4",
    input: {
      type: "death",
      structuredDate: gDate(1122),
      structuredPlace: PLACES.xuchang,
      sortOrder: 0,
    },
  },
  {
    person: "suYuan",
    input: {
      type: "birth",
      structuredDate: gDate(1068),
      structuredPlace: PLACES.kaifeng,
      sortOrder: 0,
    },
  },
  {
    person: "suDan5",
    input: {
      type: "birth",
      structuredDate: gDate(1077, 8, 12),
      structuredPlace: PLACES.huangzhou,
      sortOrder: 0,
    },
  },
  {
    person: "suFu",
    input: {
      type: "birth",
      structuredDate: gDate(1086),
      structuredPlace: PLACES.changzhou,
      sortOrder: 0,
    },
  },
  {
    person: "suFu",
    input: {
      type: "death",
      structuredDate: gDate(1156),
      structuredPlace: PLACES.changzhou,
      sortOrder: 0,
    },
  },
  {
    person: "suZhou",
    input: {
      type: "birth",
      structuredDate: gDate(1091, undefined, undefined, {
        qualifier: "about",
        originalText: "元祐年间",
      }),
      structuredPlace: PLACES.kaifeng,
      sortOrder: 0,
    },
  },
  {
    person: "suZhou",
    input: {
      type: "death",
      structuredDate: gDate(1160, undefined, undefined, {
        qualifier: "after",
        originalText: "绍兴三十年后",
      }),
      structuredPlace: PLACES.jinhua,
      sortOrder: 0,
    },
  },
  {
    person: "suJian",
    input: {
      type: "death",
      structuredDate: gDate(1166, undefined, undefined, {
        originalText: "乾道二年",
      }),
      structuredPlace: PLACES.jinhua,
      description: "赠少保，葬金华赤松乡。",
      sortOrder: 0,
    },
  },

  // ---- 生平与夫妻历史事件 ----
  {
    person: "suXu",
    input: {
      type: "residence",
      structuredDate: gDate(1024, undefined, undefined, { qualifier: "about" }),
      structuredPlace: PLACES.meishan,
      description: "眉州大饥，开仓取粟先济乡里，复斥资兴学课子。",
      sortOrder: 0,
    },
  },
  {
    person: "suXun",
    input: {
      type: "education",
      structuredDate: gDate(1055, undefined, undefined, {
        originalText: "至和二年",
      }),
      structuredPlace: PLACES.meishan,
      description:
        "闭户著书并亲修《眉山苏氏族谱》，作《族谱引》与《族谱亭记》，创立苏式谱例。",
      sortOrder: 0,
    },
  },
  {
    person: "suXun",
    input: {
      type: "career",
      structuredDate: gDate(1056, undefined, undefined, {
        originalText: "嘉祐元年",
      }),
      structuredPlace: PLACES.kaifeng,
      description: "携子苏轼、苏辙自眉山入京师，献文于欧阳修，名动京师。",
      sortOrder: 1,
    },
  },
  {
    person: "suShi",
    input: {
      type: "marriage",
      spouseKey: "wangFu",
      structuredDate: gDate(1054, undefined, undefined, {
        originalText: "至和元年",
      }),
      structuredPlace: PLACES.qingshen,
      description: "年十九娶青神王方之女王弗为元配。",
      sortOrder: 0,
    },
  },
  {
    person: "suShi",
    input: {
      type: "education",
      structuredDate: gDate(1057, undefined, undefined, {
        originalText: "嘉祐二年",
      }),
      structuredPlace: PLACES.kaifeng,
      description:
        "与弟苏辙同科进士及第，主考欧阳修读《刑赏忠厚之至论》大为赞赏。",
      sortOrder: 1,
    },
  },
  {
    person: "suShi",
    input: {
      type: "marriage",
      spouseKey: "wangRunzhi",
      structuredDate: gDate(1068, undefined, undefined, {
        originalText: "熙宁元年",
      }),
      structuredPlace: PLACES.meishan,
      description: "服父丧毕，继娶王弗堂妹王闰之为室。",
      sortOrder: 2,
    },
  },
  {
    person: "suShi",
    input: {
      type: "career",
      structuredDate: gDate(1080, undefined, undefined, {
        originalText: "元丰三年",
      }),
      structuredPlace: PLACES.huangzhou,
      description:
        "乌台诗案后贬黄州团练副使，躬耕东坡，自号「东坡居士」，作前后《赤壁赋》。",
      sortOrder: 3,
    },
  },
  {
    person: "suShi",
    input: {
      type: "residence",
      structuredDate: gDate(1097, undefined, undefined, {
        originalText: "绍圣四年",
      }),
      structuredPlace: PLACES.danzhou,
      description:
        "由惠州再贬琼州别驾、昌化军安置，携三子苏过渡海居儋州，讲学传道。",
      sortOrder: 4,
    },
  },
  {
    person: "suZhe",
    input: {
      type: "career",
      structuredDate: gDate(1091, undefined, undefined, {
        originalText: "元祐六年",
      }),
      structuredPlace: PLACES.kaifeng,
      description: "拜尚书右丞，次年进门下侍郎，位居执政。",
      sortOrder: 0,
    },
  },
  {
    person: "suMai",
    input: {
      type: "career",
      structuredDate: gDate(1084, undefined, undefined, {
        originalText: "元丰七年",
      }),
      structuredPlace: PLACES.huangzhou,
      description:
        "授饶州德兴县尉，苏轼送行至湖口夜游石钟山，作《石钟山记》并赐砚铭。",
      sortOrder: 0,
    },
  },
  {
    person: "suGuo",
    input: {
      type: "residence",
      structuredDate: gDate(1097, undefined, undefined, {
        originalText: "绍圣四年",
      }),
      structuredPlace: PLACES.danzhou,
      description: "留家眷于惠州，独侍父亲苏轼渡海谪居儋州，朝夕吟咏唱和。",
      sortOrder: 0,
    },
  },
  {
    person: "suChi",
    input: {
      type: "career",
      structuredDate: gDate(1131, undefined, undefined, {
        originalText: "绍兴年间",
      }),
      structuredPlace: PLACES.jinhua,
      description:
        "南渡知婺州（今浙江金华），奏减岁买罗帛，子孙遂定居婺州成兰溪苏氏。",
      sortOrder: 0,
    },
  },
  {
    person: "suZhou",
    input: {
      type: "education",
      structuredDate: gDate(1112, undefined, undefined, {
        originalText: "政和二年",
      }),
      structuredPlace: PLACES.xuchang,
      description:
        "随侍祖父苏辙居颍昌九载，录其平生论学言行成《栾城先生遗言》一卷。",
      sortOrder: 0,
    },
  },
];

function mentionNode(
  personMap: Map<string, { id: string; displayName: string }>,
  key: string,
  lineageId: string,
) {
  const target = personMap.get(key);
  if (!target) {
    throw new Error(`Demo seed mention target not found: ${key}`);
  }
  return {
    type: "personMention",
    attrs: {
      personId: target.id,
      label: target.displayName,
      chartId: lineageId,
    },
  };
}

function paragraph(
  ...parts: Array<string | Record<string, unknown>>
): Record<string, unknown> {
  return {
    type: "paragraph",
    content: parts.map((part) =>
      typeof part === "string" ? { type: "text", text: part } : part,
    ),
  };
}

function heading(level: 1 | 2 | 3, text: string): Record<string, unknown> {
  return {
    type: "heading",
    attrs: { level },
    content: [{ type: "text", text }],
  };
}

function estimateWordCount(doc: ArticleContentJson): number {
  let count = 0;
  const visit = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    const rec = node as Record<string, unknown>;
    if (typeof rec.text === "string") {
      count += rec.text.replace(/\s+/g, "").length;
    }
    if (Array.isArray(rec.content)) {
      for (const child of rec.content) visit(child);
    }
  };
  visit(doc);
  return count;
}

export function buildDemoArticles(
  personMap: Map<string, { id: string; displayName: string }>,
  lineageId: string,
  folderId: string,
): CreateArticleInput[] {
  const m = (key: string) => mentionNode(personMap, key, lineageId);

  const prefaceContent: ArticleContentJson = {
    type: "doc",
    content: [
      heading(2, "苏氏族谱引（节选）"),
      paragraph(
        "苏氏族谱，谱苏氏之族也。苏氏出于高阳，而蔓延于天下。唐神龙初，长史味道刺眉州，卒于官，一子留于眉，眉之有苏氏自是始。而谱不及者，亲尽也。亲尽则曷为不及？谱为亲作也。",
      ),
      paragraph(
        "凡人情见乎亲，亲见乎服，服始于衰而至于缌麻，而至于无服。无服则亲尽，亲尽则情尽，情尽则喜不庆、忧不吊，则涂人也。吾所与相视如涂人者，其初兄弟也；兄弟其初，一人之身也。悲夫！一人之身分而至于涂人，此吾谱之所以作也。",
      ),
      paragraph(
        "本谱自始祖 ",
        m("suXu"),
        " 公起录，由 ",
        m("suXun"),
        " 公亲定「五世一图」之苏式体例，上承先德，下启来昆，愿后世观吾谱者，孝悌之心油然而生。",
      ),
    ],
  };

  const pavilionContent: ArticleContentJson = {
    type: "doc",
    content: [
      heading(2, "苏氏族谱亭记（节选）"),
      paragraph(
        "匹夫而化乡人者，吾闻其语矣，国有人焉。吾先君 ",
        m("suXu"),
        " 公居眉山，疏财好义，岁饥则出粟济乡里。今吾作族谱亭于高祖墓茔之西南，刻《族谱》于石，盖欲使宗人岁时祭扫，俯仰斯亭，思先人之遗泽，敦宗睦族而不相忘也。",
      ),
      paragraph(
        "亭既成，",
        m("suXun"),
        " 率子 ",
        m("suShi"),
        "、",
        m("suZhe"),
        " 敬告宗人：凡入斯亭者，勿以贵凌贱，勿以富骄贫，患难相恤，过失相规，庶几无愧眉山三苏家风。",
      ),
    ],
  };

  const rulesContent: ArticleContentJson = {
    type: "doc",
    content: [
      heading(2, "一、体例说明（苏式五世图）"),
      paragraph(
        "本范例取材北宋眉山苏氏真实五世谱系，采用苏洵首创之「苏式体」编排：自第一世 ",
        m("suXu"),
        " 起，历第二世 ",
        m("suDan"),
        "、",
        m("suHuan"),
        "、",
        m("suXun"),
        " 三房，至第五世止，共录史料可考宗亲四十人。",
      ),
      heading(2, "二、配偶、出继与女系凡例"),
      paragraph(
        "1. 多配偶与生母归属：如 ",
        m("suShi"),
        " 历娶元配 ",
        m("wangFu"),
        "、继室 ",
        m("wangRunzhi"),
        " 与侍妾 ",
        m("wangChaoyun"),
        "，诸子 ",
        m("suMai"),
        "、",
        m("suDai"),
        "、",
        m("suGuo"),
        "、",
        m("suDun"),
        " 各按真实生母立系。",
      ),
      paragraph(
        "2. 过继立嗣：凡出继他房者，本生父与嗣父并记。如四世 ",
        m("suChi"),
        " 长子 ",
        m("suZhou"),
        " 出继胞叔 ",
        m("suShi4"),
        " 为嗣，谱系中以「本生父 / 嗣父」双线明晰标注。",
      ),
      paragraph(
        "3. 女系与幼殇：女儿如 ",
        m("suBaniang"),
        "、幼殇如 ",
        m("suDun"),
        " 皆依实入谱，不隐不漏。",
      ),
      heading(2, "三、第五世「竹字辈」考"),
      paragraph(
        "苏门第五世孙多以竹头命名，如 ",
        m("suDan5"),
        "、",
        m("suFu"),
        "、",
        m("suJi"),
        "、",
        m("suZhou"),
        "、",
        m("suJian"),
        "、",
        m("suCe"),
        "，寓「宁可食无肉，不可居无竹」之清节家风。",
      ),
    ],
  };

  const biographyContent: ArticleContentJson = {
    type: "doc",
    content: [
      heading(2, "东坡居士小传"),
      paragraph(
        m("suShi"),
        "（1037—1101），字子瞻，号东坡居士，谥文忠，四川眉山人。",
        m("suXun"),
        " 次子，母 ",
        m("chengShi"),
        " 亲授诗书，与弟 ",
        m("suZhe"),
        " 同登嘉祐二年进士第。",
      ),
      paragraph(
        "元配 ",
        m("wangFu"),
        " 生长子 ",
        m("suMai"),
        "；继室 ",
        m("wangRunzhi"),
        " 生次子 ",
        m("suDai"),
        "、三子 ",
        m("suGuo"),
        "；侍妾 ",
        m("wangChaoyun"),
        " 随侍岭南，生四子 ",
        m("suDun"),
        "。",
      ),
      paragraph(
        "平生三起三落，贬黄州、惠州、儋州而襟怀愈阔。建中靖国元年北归病逝常州，葬河南郏县小峨眉山。子孙散居常州、许昌、婺州等地，文脉绵延至今。",
      ),
    ],
  };

  return [
    {
      folderId,
      seq: 0,
      title: "苏氏族谱引",
      subtitle: "眉山苏氏总谱卷首原序",
      author: "苏洵",
      docType: "preface",
      status: "approved",
      privacy: "clan",
      contentJson: prefaceContent,
      citations: [
        {
          id: "cite-su-preface",
          label: "《嘉祐集》卷十三《苏氏族谱引》",
          sourceType: "old_genealogy",
          detail: "北宋苏洵原撰，欧苏体修谱代表作",
        },
      ],
      wordCount: estimateWordCount(prefaceContent),
    },
    {
      folderId,
      seq: 1,
      title: "眉山苏氏修谱凡例与字辈考",
      subtitle: "五世谱系体例、多配偶、过继立嗣与竹字辈说明",
      author: "眉山苏氏编委会",
      docType: "rules",
      status: "approved",
      privacy: "clan",
      contentJson: rulesContent,
      citations: [
        {
          id: "cite-su-rules",
          label: "《宋史·苏轼传》《苏辙传》及《栾城先生遗言》",
          sourceType: "archive",
        },
      ],
      wordCount: estimateWordCount(rulesContent),
    },
    {
      folderId,
      seq: 2,
      title: "苏氏族谱亭记",
      subtitle: "记眉山立亭刻石明孝悌之本意",
      author: "苏洵",
      docType: "inscription",
      status: "approved",
      privacy: "clan",
      contentJson: pavilionContent,
      citations: [
        {
          id: "cite-su-pavilion",
          label: "《嘉祐集》卷十四《苏氏族谱亭记》",
          sourceType: "stele",
        },
      ],
      wordCount: estimateWordCount(pavilionContent),
    },
    {
      folderId,
      seq: 3,
      title: "东坡居士小传",
      subtitle: "三世苏轼生平、妻室与子孙传略",
      author: "眉山苏氏编委会",
      docType: "biography",
      status: "review",
      privacy: "clan",
      contentJson: biographyContent,
      citations: [
        {
          id: "cite-su-bio",
          label: "苏辙《亡兄子瞻端明墓志铭》",
          sourceType: "stele",
        },
      ],
      wordCount: estimateWordCount(biographyContent),
    },
  ];
}

export function buildDemoBookInput(params: {
  lineageId: string;
  progenitorId: string;
  prefaceArticleId: string;
  rulesArticleId: string;
  pavilionArticleId: string;
  biographyArticleId: string;
}): CreateBookInput {
  const sections: BookSectionsInput = {
    preface: {
      code: "preface",
      label: "卷首",
      hint: "(显示在目录之前的内容)",
      collapsed: false,
      items: [
        {
          id: "cat-art-preface",
          nodeType: "article",
          sourceArticleId: params.prefaceArticleId,
          sourceTitle: "苏氏族谱引",
          displayTitle: "苏氏族谱引",
        },
        {
          id: "cat-art-rules",
          nodeType: "article",
          sourceArticleId: params.rulesArticleId,
          sourceTitle: "眉山苏氏修谱凡例与字辈考",
          displayTitle: "修谱凡例与字辈考",
        },
      ],
    },
    body: {
      code: "body",
      label: "正文",
      hint: "(建议放源流、字辈、碑文等)",
      collapsed: false,
      items: [
        {
          id: "cat-art-pavilion",
          nodeType: "article",
          sourceArticleId: params.pavilionArticleId,
          sourceTitle: "苏氏族谱亭记",
          displayTitle: "苏氏族谱亭记",
        },
        {
          id: "cat-art-bio",
          nodeType: "article",
          sourceArticleId: params.biographyArticleId,
          sourceTitle: "东坡居士小传",
          displayTitle: "东坡居士小传",
        },
      ],
    },
    lineage: {
      code: "lineage",
      label: "谱系",
      hint: "(族丁检索表、吊线图、谱系表)",
      collapsed: false,
      items: [
        {
          id: "cat-lineage-main",
          nodeType: "lineage",
          totalTitle: "眉山苏氏五世总谱系",
          eyebrowTitle: "眉山苏氏族谱",
          chartId: params.lineageId,
          chartName: DEMO_LINEAGE_NAME,
          startMemberId: params.progenitorId,
          startMemberName: DEMO_PROGENITOR_NAME,
          descendantScope: "all",
          indexConfig: { enabled: true, inToc: true, tocTitle: "族丁检索表" },
          diaoxianConfig: {
            enabled: true,
            inToc: true,
            tocTitle: "五世吊线图",
          },
          shixiConfig: { enabled: true, inToc: true, tocTitle: "苏式谱系表" },
        },
      ],
    },
    appendix: {
      code: "appendix",
      label: "附录",
      hint: "",
      collapsed: false,
      items: [],
    },
  };

  return {
    bookName: "眉山苏氏族谱（示范本）",
    headerName: "眉山苏氏族谱",
    hallName: "三苏堂",
    volumeNo: "卷一",
    editor: "眉山苏氏修谱编委会",
    compilationDate: "丙午年冬月",
    seq: 0,
    layoutConfig: {
      bindingStyle: "thread",
      lineageStyle: "su",
      paperSize: "thread_185x290",
      borderStyle: "double",
      fontFamily: "song",
      density: "standard",
      fishtailStyle: "black",
      showHallName: true,
      showHeaderName: true,
      pageNumberStyle: "chinese",
    },
    sections,
  };
}
