/**
 * Chinese stroke-count & pinyin-initial grouper for Modern Book 4-column index (ADR-0112).
 * Uses Intl.Collator('zh-Hans-CN-u-co-pinyin') for broad CJK pinyin initial coverage
 * and a curated stroke-count table for common Chinese genealogy characters.
 */

export interface IndexableRow {
  name: string;
  generation: number;
  fatherName: string;
  pageRef: number;
}

export interface PinyinInitialGroup<T extends IndexableRow = IndexableRow> {
  initial: string;
  rows: T[];
}

export interface StrokeIndexGroup<T extends IndexableRow = IndexableRow> {
  strokeCount: number;
  strokeLabel: string;
  initialGroups: PinyinInitialGroup<T>[];
}

// Compact stroke-count dictionary covering common Chinese genealogy surname & given-name characters
const STROKE_GROUPS: ReadonlyArray<readonly [number, string]> = [
  [1, '一乙'],
  [2, '二丁七九了人入八几刀力乃十卜厂又'],
  [3, '三干于士土工才寸下大丈万上小口山巾千乞川亿个凡久么广亡门义之尸己已弓子卫也女飞习马乡'],
  [4, '王开天夫太友尤车比切支木五不瓦牙屯戈互少日中贝内水见午牛手毛气升长仁什片仆化仇仍仅斤爪反介父从今凶分乏公仓月氏勿风丹凤匀勾文方火为斗户心尺引丑巴孔队办以允予劝双书幻玉'],
  [5, '玉正功去甘世古节本术可丙左厉石右布龙平灭轧东卡北占业旧帅归目旦且叮叶甲申电田由只央史兄叼叫另叹四生失禾丘付仗代仙们仪白仔他斥瓜乎丛令用甩印乐句匆册犯外处冬鸟务包饥主市立闪兰半汁汇头汉宁穴它讨写让礼训必议讯记永司尼民出辽奶奴加召皮边孕发圣对台矛纠母幼丝'],
  [6, '动老考耳共亚芝朽朴机权过臣再协西压厌在百有存而页匠夸夺灰达列死成夹轨邪划迈毕至此贞师尘尖劣光当早吐吓虫曲团同吊吃因吸吗屿帆岁回岂刚则肉网年朱先丢舌竹迁乔伟传乒乓休伍伏优伐延件任伤价份华仰仿伙伪自血向似后行舟全会杀合兆企众爷伞创肌朵杂危旬旨负各名多争色壮冲冰庄庆亦刘齐交次衣产决充妄闭问闯羊并关米灯州汗污江池汤忙兴宇守宅字安讲军许论农讽设访寻那迅尽导异孙阵阳收阶阴防奸如妇好她妈戏羽观欢买红纤级约纪驰巡'],
  [7, '寿弄麦形进戒吞远违运扶抚坛技坏扰拒找批扯址走抄坝贡攻赤折抓扮抢孝均抛投坟抗坑坊抖护壳志扭块声把报却劫芽花芹芬苍芳严芦劳克苏杆杠杜材村杏极李杨求更束豆两丽医辰励否还歼来连步坚旱盯呈时吴助县里呆园旷围呀吨足邮男困吵串员听吩吹呜吧吼别岗帐财针钉告我乱利秃秀私每兵估体何但伸作伯伶佣低你住位伴身皂佛近彻役返余希坐谷妥含邻岔肝肚肠龟免狂犹角删条卵岛迎饭饮系言冻状亩况床库疗应冷这序辛弃冶忘闲间闷判灶灿弟汪沙汽沃泛沟没沈沉怀忧快完宋宏牢究穷灾良证启评补初社识诉诊词译君灵即层尿尾迟局改张忌际陆阿陈阻附妙妖妨努忍劲鸡驱纯纱纳纲驳纵纷纸纹纺驴纽'],
  [8, '奉玩环武青责现表规抹拢拔拣担坦押抽拐拖拍者顶拆拥抵拘势抱垃拉拦拌幸招坡披拨择抬其取苦若茂苹苗英范直茄茎茅林枝杯柜析板松枪构杰述枕丧或画卧事刺枣雨卖矿码厕奔奇奋态欧妻轰顷转斩轮软到非叔肯齿些虎虏肾贤尚旺具果味昆国昌畅明易昂典固忠咐呼鸣咏呢岸岩帖罗帜岭凯败账贩购图钓制知垂牧物乖刮秆和季委佳侍供使例版侄侦侧凭侨佩货依的迫质欣征往爬彼径所舍金命斧爸采受乳贪念贫肤肺肢肿胀朋股肥服胁周昏鱼兔狐忽狗备饰饱饲变京享店夜庙府底剂郊废净盲放刻育闸闹郑券卷单炒炊炕炎炉沫浅法泄河沾泪油泊沿泡注泻泳泥沸波泼泽治怖性怕怜怪学宝宗定宜审宙官空帘实试郎诗肩房诚衬衫视话诞询该详建肃录隶居届刷屈弦承孟孤陕降限妹姑姐姓始驾参艰线练组细驶织终驻驼绍经贯'],
  [9, '奏春帮珍玻毒型挂封持项垮挎城挠政赴赵挡挺括拴拾挑指垫挣挤拼挖按挥挪某甚革荐巷带草茧茶荒茫荡荣故胡南药标枯柄栋相查柏柳柱柿栏树要咸威歪研砖厘厚砌砍面耐耍牵残殃轻鸦皆背战点临览竖省削尝是盼眨哄显哑冒映星昨畏趴胃贵界虹虾蚁思蚂虽品咽骂哗咱响哈咬咳哪炭峡罚贱贴骨钞钟钢钥钩卸缸拜看矩怎牲选适秒香种秋科重复竿段便俩贷顺修保促侮俭俗俘信皇泉鬼侵追俊盾待律很须叙剑逃食盆胆胜胞胖脉勉狭狮独狡狱狠贸怨急饶蚀饺饼弯将奖哀亭亮度迹庭疮疯疫疤姿亲音帝施闻阀阁差养美姜叛送类迷前首逆总炼炸炮烂剃洁洪洒浇浊洞测洗活派洽染济洋洲浑浓津恒恢恰恼恨举觉宣室宫宪突穿窃客冠语扁袄祖神祝误诱说诵垦退既屋昼费陡眉孩除险院娃姥姨姻娇姚怒架贺盈勇怠柔垒绑绒结绕骄绘给络骆绝绞统'],
  [10, '耕耗艳泰珠班素蚕顽盏匪捞栽捕振载赶起盐捎捏埋捉捆捐损都哲逝捡换挽热恐壶挨耻耽恭莲莫荷获晋恶真框桂档桐株桥桃格校核样根索哥速逗栗配翅辱唇夏砸破原套逐烈殊顾轿较顿毙致柴桌虑监紧党晒眠晓鸭晃晌晕蚊哨哭恩唤啊唉罢峰圆贼贿钱钳钻铁铃铅缺氧特牺造乘敌秤租积秧秩称秘透笔笑笋债借值倚倾倒倘俱倡候俯倍倦健臭射躬息徒徐舰舱般航途拿爹爱颂翁脆脂胸胳脏胶脑狸狼逢留皱饿恋桨浆衰高席准座脊症病疾疼疲效离唐资凉站剖竞部旁旅畜阅羞瓶拳粉料益兼烤烘烦烧烛烟递涛浙涝酒涉消浩海涂浴浮流润浪浸涨烫涌悟悄悔悦害宽家宵宴宾窄容宰案请朗诸读扇袜袖袍被祥课谁调冤谅谈谊剥恳展剧屑弱陵陶陷陪娱娘通能难预桑绢绣验继'],
  [11, '球理捧堵描域掩捷排掉堆推掀授教掏掠培接控探据掘职基著勒黄萌萝菌菜菠菲营械梦梢梅检梳梯桶救副票戚爽聋袭盛雪辅辆虚雀堂常匙晨睁眯眼悬野啦晚啄距跃略蛇累唱患唯崖崭崇圈铜铲银甜梨犁移笨笼笛符第敏做袋悠偿偶偷您售停偏假得衔盘船斜盒鸽悉欲彩领脚脖脸脱象够猜猪猎猫猛馅馆凑减毫麻痒痕廊康庸鹿盗章竟商族旋望率着盖粘粗粒断剪兽清添淋淹渠渐混渔淘液淡深婆梁渗情惜惭悼惧惕惊惨惯寇寄宿窑密谋谎祸谜敢屠弹随蛋隆隐婚婶颈绩绪续骑绳维绵绸绿'],
  [12, '琴斑替款堪搭塔越趁趋超提堤博揭喜插揪搜煮援裁搁搂搅握揉斯期欺联散惹葬葛董葡敬葱落朝辜葵棒棋植森椅椒棵棍棉棚棕惠惑逼厨厦硬确雁殖裂雄暂雅辈悲紫辉敞赏掌晴暑最量喷晶喇遇喊景践跌跑遗蛙蛛蜓喝喂喘喉幅帽赌赔黑铸铺链销锁锄锅锈锋锐短智毯鹅剩稍程稀税筐等筑策筛筒答筋筝傲傅牌堡集焦傍储奥街惩御循艇舒番释禽腊脾腔鲁猾猴然装蛮就痛童阔善羡普粪尊道曾焰港湖渣湿温渴滑湾渡游滋溉愤慌惰愧愉慨割寒富窜窝窗遍裕裤裙谢谣谦属屡强粥疏隔隙絮嫂登缎缓编骗缘'],
  [13, '瑞魂肆摄摸填搏塌鼓摆携搬摇搞塘摊蒜勤鹊蓝墓幕蓬蓄蒙蒸献禁楚想槐榆楼概赖酬感碍碑碎碰碗碌雷零雾雹输督龄鉴睛睡睬鄙愚暖盟歇暗照跨跳跪路跟遣蛾蜂嗓置罪罩错锡锣锤锦键锯矮辞稠愁筹签简毁舅鼠催傻像躲微愈遥腰腥腹腾腿触解酱痰廉新韵意粮数煎塑慈煤煌满漠源滤滥滔溪溜滚滨粱滩慎誉塞谨福群殿辟障嫌嫁叠缝缠'],
  [14, '静碧璃墙撇嘉摧截誓境摘摔聚蔽慕暮蔑模榴榜榨歌遭酷酿酸磁愿需弊裳颗嗽蜻蜡蝇蜘赚锹锻舞稳算箩管僚鼻魄貌膜膊膀鲜疑馒裹敲豪膏遮腐瘦辣竭端旗精歉熄熔漆漂漫滴演漏慢寨赛察蜜谱嫩翠熊凳骡缩'],
  [15, '慧撕撒趣趟撑播撞撤增聪鞋蕉蔬横槽樱橡飘醋醉震霉瞒题瞎影踢踏踩踪蝶蝴嘱墨镇靠稻黎稿稼箱箭篇僵躺僻德艘膝膛熟摩颜毅糊遵潜潮懂额慰劈'],
  [16, '操燕薯薪薄颠橘整融醒餐蹄器赠默镜赞篮邀衡膨雕磨凝辨辩糖糕燃澡激懒壁避缴'],
  [17, '戴擦鞠藏霜霞瞧蹈螺穗繁辫赢糟糠燥臂翼骤'],
  [18, '鞭覆蹦镰翻鹰'],
  [19, '警攀蹲颤瓣爆疆'],
  [20, '壤耀嚼嚷籍魔灌'],
  [21, '蠢霸露'],
  [22, '囊'],
  [23, '罐'],
];

const STROKE_MAP = new Map<string, number>();
for (const [count, chars] of STROKE_GROUPS) {
  for (const ch of Array.from(chars)) {
    if (!STROKE_MAP.has(ch)) {
      STROKE_MAP.set(ch, count);
    }
  }
}

// Common extra genealogy characters (including 箕/弼/祥/启/肖/振/法/瑞/茂/仁/德/荣/陈/谢/金 etc.)
const EXTRA_STROKES: Record<string, number> = {
  箕: 14,
  弼: 12,
  祥: 10,
  启: 7,
  肖: 7,
  振: 10,
  刚: 6,
  法: 8,
  清: 11,
  瑞: 13,
  茂: 8,
  文: 4,
  仁: 4,
  德: 15,
  荣: 9,
  良: 7,
  陈: 7,
  谢: 12,
  金: 8,
  张: 7,
  李: 7,
  王: 4,
  刘: 6,
  杨: 7,
  黄: 11,
  赵: 9,
  吴: 7,
  周: 8,
  徐: 10,
  孙: 6,
  马: 3,
  朱: 6,
  胡: 9,
  郭: 10,
  何: 7,
  林: 8,
  罗: 8,
  高: 10,
  郑: 8,
  梁: 11,
  宋: 7,
  唐: 10,
  许: 6,
  邓: 4,
  冯: 5,
  韩: 12,
  曹: 11,
  曾: 12,
  彭: 12,
  萧: 11,
  蔡: 14,
  潘: 15,
  田: 5,
  董: 12,
  袁: 10,
  于: 3,
  余: 7,
  叶: 5,
  蒋: 12,
  杜: 7,
  苏: 7,
  魏: 17,
  程: 12,
  吕: 6,
  丁: 2,
  沈: 7,
  任: 6,
  姚: 9,
  卢: 5,
  傅: 12,
  钟: 9,
  姜: 9,
  崔: 11,
  谭: 14,
  廖: 14,
  范: 8,
  汪: 7,
  陆: 7,
  石: 5,
  戴: 17,
  贾: 10,
  韦: 4,
  夏: 10,
  邱: 7,
  方: 4,
  侯: 9,
  邹: 7,
  熊: 14,
  孟: 8,
  秦: 10,
  白: 5,
  江: 6,
  阎: 11,
  薛: 16,
  尹: 4,
  段: 9,
  雷: 13,
  黎: 15,
  史: 5,
  龙: 5,
  陶: 10,
  贺: 9,
  顾: 10,
  毛: 4,
  郝: 9,
  龚: 11,
  邵: 7,
  万: 3,
  钱: 10,
  严: 7,
  覃: 12,
  武: 8,
  戚: 11,
  莫: 10,
  孔: 4,
  向: 6,
  汤: 6,
  元: 4,
  云: 4,
  宗: 8,
  祖: 9,
  世: 5,
  光: 6,
  明: 8,
  国: 8,
  华: 6,
  家: 10,
  庭: 9,
  永: 5,
  昌: 8,
  盛: 11,
  兴: 6,
  旺: 8,
  福: 13,
  禄: 12,
  寿: 7,
  喜: 12,
  亿: 3,
  丰: 4,
  正: 5,
  大: 3,
  中: 4,
  和: 8,
  平: 5,
  安: 6,
  康: 11,
  宁: 5,
  志: 7,
  远: 7,
  成: 6,
  立: 5,
  业: 5,
  建: 8,
  功: 5,
  忠: 8,
  孝: 7,
  礼: 5,
  义: 3,
  智: 12,
  信: 9,
  贤: 8,
  能: 10,
  俊: 9,
  杰: 8,
  英: 8,
  豪: 14,
  雄: 12,
  伟: 6,
  强: 12,
  勇: 9,
  毅: 15,
  恒: 9,
  新: 13,
  春: 9,
  秋: 9,
  冬: 5,
  梅: 11,
  兰: 5,
  竹: 6,
  菊: 11,
  松: 8,
  柏: 9,
  桂: 10,
  芳: 7,
  芬: 7,
  秀: 7,
  丽: 7,
  美: 9,
  珍: 9,
  玉: 5,
  凤: 4,
  燕: 16,
  霞: 17,
  红: 6,
  青: 8,
  翠: 14,
  莲: 10,
  花: 7,
  萍: 11,
  静: 14,
  雅: 12,
  淑: 11,
  惠: 12,
  敏: 11,
  慧: 15,
  颖: 13,
  君: 7,
  琴: 12,
  书: 4,
  香: 9,
};
for (const [ch, count] of Object.entries(EXTRA_STROKES)) {
  STROKE_MAP.set(ch, count);
}

const PINYIN_BOUNDARIES: ReadonlyArray<readonly [string, string]> = [
  ['A', '阿'],
  ['B', '八'],
  ['C', '擦'],
  ['D', '搭'],
  ['E', '蛾'],
  ['F', '发'],
  ['G', '噶'],
  ['H', '哈'],
  ['J', '击'],
  ['K', '喀'],
  ['L', '拉'],
  ['M', '妈'],
  ['N', '拿'],
  ['O', '哦'],
  ['P', '啪'],
  ['Q', '期'],
  ['R', '然'],
  ['S', '撒'],
  ['T', '塌'],
  ['W', '挖'],
  ['X', '昔'],
  ['Y', '压'],
  ['Z', '匝'],
];

let cachedPinyinCollator: Intl.Collator | null = null;
function getPinyinCollator(): Intl.Collator | null {
  if (cachedPinyinCollator) return cachedPinyinCollator;
  try {
    cachedPinyinCollator = new Intl.Collator('zh-Hans-CN-u-co-pinyin');
    return cachedPinyinCollator;
  } catch {
    return null;
  }
}

export function getChineseStrokeCount(ch: string): number {
  const first = Array.from(ch.trim())[0];
  if (!first) return 0;
  return STROKE_MAP.get(first) ?? 0;
}

export function getPinyinInitial(text: string): string {
  const first = Array.from(text.trim())[0];
  if (!first) return '#';
  if (/[A-Za-z]/.test(first)) return first.toUpperCase();
  const collator = getPinyinCollator();
  if (!collator) return '#';
  if (collator.compare(first, PINYIN_BOUNDARIES[0][1]) < 0) {
    return '#';
  }
  for (let i = PINYIN_BOUNDARIES.length - 1; i >= 0; i--) {
    if (collator.compare(first, PINYIN_BOUNDARIES[i][1]) >= 0) {
      return PINYIN_BOUNDARIES[i][0];
    }
  }
  return '#';
}

const CN_NUM = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

export function formatStrokeGroupLabel(strokes: number): string {
  if (!Number.isFinite(strokes) || strokes <= 0) return '其他';
  if (strokes < 10) return `${CN_NUM[strokes]}画`;
  if (strokes === 10) return '十画';
  if (strokes < 20) return `十${CN_NUM[strokes % 10]}画`;
  const tens = Math.floor(strokes / 10);
  const ones = strokes % 10;
  return `${CN_NUM[tens]}十${ones > 0 ? CN_NUM[ones] : ''}画`;
}

export function groupIndexRowsByStrokeAndPinyin<T extends IndexableRow>(
  rows: readonly T[],
): StrokeIndexGroup<T>[] {
  const byStroke = new Map<number, Map<string, T[]>>();

  for (const row of rows) {
    const strokes = getChineseStrokeCount(row.name);
    const initial = getPinyinInitial(row.name);
    let initialMap = byStroke.get(strokes);
    if (!initialMap) {
      initialMap = new Map<string, T[]>();
      byStroke.set(strokes, initialMap);
    }
    let list = initialMap.get(initial);
    if (!list) {
      list = [];
      initialMap.set(initial, list);
    }
    list.push(row);
  }

  const sortedStrokes = Array.from(byStroke.keys()).sort((a, b) => {
    if (a === 0) return 1;
    if (b === 0) return -1;
    return a - b;
  });

  return sortedStrokes.map((strokeCount) => {
    const initialMap = byStroke.get(strokeCount)!;
    const sortedInitials = Array.from(initialMap.keys()).sort((a, b) => {
      if (a === '#') return 1;
      if (b === '#') return -1;
      return a.localeCompare(b);
    });
    return {
      strokeCount,
      strokeLabel: formatStrokeGroupLabel(strokeCount),
      initialGroups: sortedInitials.map((initial) => ({
        initial,
        rows: [...(initialMap.get(initial) ?? [])].sort(
          (a, b) =>
            (a.generation ?? 0) - (b.generation ?? 0) ||
            a.name.localeCompare(b.name, 'zh-CN') ||
            a.pageRef - b.pageRef,
        ),
      })),
    };
  });
}

/**
 * Globally sorts index rows by ascending stroke count (non-CJK last),
 * A–Z pinyin initial ('#' last), ascending generation, Chinese name, and pageRef
 * so multi-page book indexes stay strictly monotonic across pages (ADR-0188).
 */
export function sortIndexRowsGlobally<T extends IndexableRow>(
  rows: readonly T[],
): T[] {
  return [...rows].sort((a, b) => {
    const sa = getChineseStrokeCount(a.name);
    const sb = getChineseStrokeCount(b.name);
    if (sa !== sb) {
      if (sa === 0) return 1;
      if (sb === 0) return -1;
      return sa - sb;
    }
    const ia = getPinyinInitial(a.name);
    const ib = getPinyinInitial(b.name);
    if (ia !== ib) {
      if (ia === '#') return 1;
      if (ib === '#') return -1;
      return ia.localeCompare(ib);
    }
    const ga = a.generation ?? 0;
    const gb = b.generation ?? 0;
    if (ga !== gb) return ga - gb;
    const cmp = a.name.localeCompare(b.name, 'zh-CN');
    if (cmp !== 0) return cmp;
    return a.pageRef - b.pageRef;
  });
}
