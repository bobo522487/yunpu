import type { BookLineageStyle } from '../types';

export interface BookTemplateSample {
  id: string;
  title: string;
  caption: string;
  src: string;
}

/**
 * 步骤 2「设置版式」右侧静态模板示例样张（ADR-0110 / ADR-0112）。
 * 仅展示各体例预设的标准排版参考图，不实时编译当前谱书数据。
 */
export const BOOK_TEMPLATE_SAMPLES: Record<
  BookLineageStyle,
  readonly BookTemplateSample[]
> = {
  euler: [
    {
      id: 'euler-01',
      title: '欧式五世提行 · 样页一',
      caption: '双边黑鱼尾版心，十三至十七世分格竖排与页码转接标注',
      src: '/images/book-samples/euler-01.png',
    },
    {
      id: 'euler-02',
      title: '欧式五世提行 · 样页二',
      caption: '十六至十七世支系续页与学历标签排布示意',
      src: '/images/book-samples/euler-02.png',
    },
    {
      id: 'euler-03',
      title: '欧式五世提行 · 样页三',
      caption: '完整族人行传、配偶与子女转页编号排布示意',
      src: '/images/book-samples/euler-03.png',
    },
    {
      id: 'euler-04',
      title: '欧式五世提行 · 样页四',
      caption: '长篇行传自动折行与多子女竖列排布示意',
      src: '/images/book-samples/euler-04.png',
    },
    {
      id: 'euler-05',
      title: '欧式五世提行 · 样页五',
      caption: '跨页续行与兼祧嗣承行传排布示意',
      src: '/images/book-samples/euler-05.png',
    },
    {
      id: 'euler-06',
      title: '欧式五世提行 · 样页六',
      caption: '同世多名族人并列竖排效果示意',
      src: '/images/book-samples/euler-06.png',
    },
  ],
  su: [
    {
      id: 'su-01',
      title: '苏式垂丝谱系 · 样页一',
      caption: '双边白鱼尾版心，纵横垂丝谱系与五世分栏示意',
      src: '/images/book-samples/su-01.svg',
    },
  ],
  modern_double: [
    {
      id: 'modern-01',
      title: '现代书籍 · 索引与目录',
      caption: '四栏笔画拼音检索表、点线横排目录与古典一对称外书口版心',
      src: '/images/book-samples/modern-01.svg',
    },
    {
      id: 'modern-02',
      title: '现代书籍 · 横九世吊线图',
      caption: '横排一至九世八角黑框世次牌，红点族人节点配行传页码（图N）',
      src: '/images/book-samples/modern-02.svg',
    },
    {
      id: 'modern-03',
      title: '现代书籍 · 行传（不分栏）',
      caption: '通栏横排行传、居中黑框世次牌与父子跨页互见页码（PN）',
      src: '/images/book-samples/modern-03.svg',
    },
  ],
};

export function getTemplateSamplesForStyle(
  style: BookLineageStyle,
): readonly BookTemplateSample[] {
  return BOOK_TEMPLATE_SAMPLES[style] ?? BOOK_TEMPLATE_SAMPLES.euler;
}
