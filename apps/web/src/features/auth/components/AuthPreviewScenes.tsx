import React from 'react';
import { WorkspaceLogoIcon } from '@/components/common/YunpuIcons';

/**
 * 认证页左侧舞台的三套「迷你真实界面」静态示意（ADR-0222）：
 * 世系（细线网格）、谱文（卷目 + 列表 + 正文）、谱书（统计卡 + 图表）。
 * 仅作视觉复刻展示：整块 pointer-events-none / select-none / aria-hidden。
 */

const BORDER = '#e7e7e9';
const SURFACE_SUBTLE = '#fafafa';
const INK = '#1f2026';
const INK_MUTED = '#6b6d76';
const INK_SUBTLE = '#8a8c94';
const BRAND = '#3366ff';
const BRAND_SOFT = '#f0f3ff';

/** 16px 线性图标工厂（对齐 NocoDB 的 1.33 描边 16 视框）。 */
const miniIcon = (path: React.ReactNode) =>
  function MiniIcon({ size = 16, className }: { size?: number; className?: string }) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.33}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
      >
        {path}
      </svg>
    );
  };

const FieldIcon = miniIcon(
  <>
    <path d="M2 4h12M2 8h12M2 12h12M4 2v12M10 2v12" />
  </>,
);
const FilterIcon = miniIcon(<path d="M2.5 3h11l-4.2 5v4.2l-2.6 1.3V8z" />);
const GroupIcon = miniIcon(
  <>
    <rect x="2" y="2.5" width="5" height="4" rx="1" />
    <rect x="9" y="2.5" width="5" height="4" rx="1" />
    <rect x="2" y="9.5" width="5" height="4" rx="1" />
    <rect x="9" y="9.5" width="5" height="4" rx="1" />
  </>,
);
const SortIcon = miniIcon(
  <>
    <path d="M4.5 3v10M2.5 5l2-2 2 2" />
    <path d="M11.5 13V3M9.5 11l2 2 2-2" />
  </>,
);
const SearchIcon = miniIcon(
  <>
    <circle cx="7" cy="7" r="4" />
    <path d="m10.2 10.2 3 3" />
  </>,
);
const FolderIcon = miniIcon(
  <path d="M2 4.5A1.5 1.5 0 0 1 3.5 3h2.7l1.3 1.5h5A1.5 1.5 0 0 1 14 6v5.5A1.5 1.5 0 0 1 12.5 13h-9A1.5 1.5 0 0 1 2 11.5z" />,
);
const DocIcon = miniIcon(
  <>
    <path d="M4 2.5h5l3 3v8H4z" />
    <path d="M9 2.5v3h3M6 8h4M6 10.5h4" />
  </>,
);
const CalendarIcon = miniIcon(
  <>
    <rect x="2" y="3.5" width="12" height="10" rx="1.5" />
    <path d="M2 6.5h12M5.5 2v3M10.5 2v3" />
  </>,
);
const TextTypeIcon = miniIcon(<path d="M3.5 4h9M8 4v8.5M6 12.5h4" />);
const AvatarIcon = miniIcon(
  <>
    <circle cx="8" cy="5.5" r="2.5" />
    <path d="M3.5 13c.6-2.2 2.3-3.3 4.5-3.3s3.9 1.1 4.5 3.3" />
  </>,
);
const TagIcon = miniIcon(
  <>
    <path d="M2.5 8.2V3.5a1 1 0 0 1 1-1h4.7l5.3 5.3a1 1 0 0 1 0 1.4l-4.3 4.3a1 1 0 0 1-1.4 0z" />
    <circle cx="5.6" cy="5.6" r="0.8" />
  </>,
);
const BranchIcon = miniIcon(
  <>
    <circle cx="8" cy="3.2" r="1.7" />
    <circle cx="4" cy="12.2" r="1.7" />
    <circle cx="12" cy="12.2" r="1.7" />
    <path d="M8 4.9v2.4M4 10.4V9a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v1.4" />
  </>,
);

function MiniRail({ active }: { active: 'lineage' | 'article' | 'book' }) {
  const items = [
    { key: 'lineage' as const, icon: BranchIcon },
    { key: 'article' as const, icon: DocIcon },
    { key: 'book' as const, icon: FieldIcon },
  ];
  return (
    <div
      className="flex w-12 flex-none flex-col items-center gap-3 border-r pt-3"
      style={{ borderColor: BORDER, background: SURFACE_SUBTLE }}
    >
      <div className="[--primary:#3366ff] [--primary-foreground:#ffffff]">
        <WorkspaceLogoIcon size={26} />
      </div>
      {items.map(({ key, icon: Icon }) => (
        <span
          key={key}
          className="flex h-8 w-8 items-center justify-center rounded-lg"
          style={
            key === active
              ? { background: BRAND_SOFT, color: BRAND }
              : { color: '#9a9ca5' }
          }
        >
          <Icon />
        </span>
      ))}
      <span className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9a9ca5]">
        <FilterIcon />
      </span>
      <span className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9a9ca5]">
        <TagIcon />
      </span>
    </div>
  );
}

function Avatar({
  initials,
  bg,
  fg,
}: {
  initials: string;
  bg: string;
  fg: string;
}) {
  return (
    <span
      className="flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-semibold text-white ring-2 ring-white"
      style={{ backgroundColor: bg, color: fg }}
    >
      {initials}
    </span>
  );
}

function BreadcrumbHeader({
  crumbs,
  current,
  avatars,
}: {
  crumbs: string[];
  current: string;
  avatars?: [string, string];
}) {
  return (
    <div
      className="flex h-[46px] flex-none items-center gap-2 border-b px-4 text-[13px] font-medium"
      style={{ borderColor: BORDER }}
    >
      <span
        className="h-4 w-4 rounded"
        style={{ background: '#36bfff' }}
      />
      {crumbs.map((c) => (
        <React.Fragment key={c}>
          <span style={{ color: INK_SUBTLE }}>{c}</span>
          <span style={{ color: INK_SUBTLE }}>/</span>
        </React.Fragment>
      ))}
      <span style={{ color: INK }}>{current}</span>
      {avatars && (
        <div className="ml-6 flex items-center -space-x-1.5">
          <Avatar initials={avatars[0]} bg="#10b981" fg="#fff" />
          <Avatar initials={avatars[1]} bg="#f59e0b" fg="#fff" />
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 场景一：世系（对应 NocoDB「表格」）                                   */
/* ------------------------------------------------------------------ */

const GEN_PILL: Record<string, { bg: string; fg: string }> = {
  一世: { bg: '#ebe4ff', fg: '#4c33b8' },
  二世: { bg: '#d6e4ff', fg: '#1d3fa8' },
  三世: { bg: '#d8f5e3', fg: '#15633b' },
  四世: { bg: '#fdf0c8', fg: '#7a4b08' },
  五世: { bg: '#ffe4d1', fg: '#9a3b08' },
  六世: { bg: '#d5f3f1', fg: '#0f5d5b' },
};

const STATE_PILL: Record<string, { bg: string; fg: string }> = {
  已入谱: { bg: '#dcfce7', fg: '#166534' },
  待考: { bg: '#fef3c7', fg: '#92400e' },
};

interface LineageRow {
  name: string;
  gen: string;
  courtesy: string;
  life: string;
  spouse: [string, string, string, string];
  state: string;
  branch: string;
}

const LINEAGE_ROWS: LineageRow[] = [
  { name: '张守礼', gen: '一世', courtesy: '字仁甫', life: '1382—1456', spouse: ['李氏', '李', '#c2f5e8', '#155746'], state: '已入谱', branch: '长房' },
  { name: '张文显', gen: '二世', courtesy: '字德彰', life: '1410—1478', spouse: ['王氏', '王', '#fde2c8', '#8a3b12'], state: '已入谱', branch: '长房' },
  { name: '张文焕', gen: '二世', courtesy: '字德明', life: '1414—1490', spouse: ['陈氏', '陈', '#dbe4ff', '#26418f'], state: '已入谱', branch: '二房' },
  { name: '张世昌', gen: '三世', courtesy: '字廷瑞', life: '1442—1511', spouse: ['赵氏', '赵', '#fbdce8', '#8f2450'], state: '已入谱', branch: '长房' },
  { name: '张世隆', gen: '三世', courtesy: '字廷玉', life: '1446—1508', spouse: ['周氏', '周', '#e6e0ff', '#4b36a8'], state: '已入谱', branch: '二房' },
  { name: '张世贤', gen: '三世', courtesy: '字廷璋', life: '1451—1523', spouse: ['吴氏', '吴', '#c2f5e8', '#155746'], state: '已入谱', branch: '三房' },
  { name: '张承宗', gen: '四世', courtesy: '字克敬', life: '1471—1544', spouse: ['孙氏', '孙', '#fde2c8', '#8a3b12'], state: '已入谱', branch: '长房' },
  { name: '张承祖', gen: '四世', courtesy: '字克孝', life: '1475—1538', spouse: ['郑氏', '郑', '#dbe4ff', '#26418f'], state: '待考', branch: '长房' },
  { name: '张承业', gen: '四世', courtesy: '字克勤', life: '1479—1552', spouse: ['冯氏', '冯', '#fbdce8', '#8f2450'], state: '已入谱', branch: '二房' },
  { name: '张承恩', gen: '四世', courtesy: '字克荣', life: '1483—1540', spouse: ['蒋氏', '蒋', '#e6e0ff', '#4b36a8'], state: '已入谱', branch: '三房' },
  { name: '张承志', gen: '四世', courtesy: '字克坚', life: '1488—1556', spouse: ['沈氏', '沈', '#c2f5e8', '#155746'], state: '已入谱', branch: '四房' },
  { name: '张永清', gen: '五世', courtesy: '字子澄', life: '1509—1577', spouse: ['何氏', '何', '#fde2c8', '#8a3b12'], state: '已入谱', branch: '长房' },
  { name: '张永源', gen: '五世', courtesy: '字子渊', life: '1513—1581', spouse: ['吕氏', '吕', '#dbe4ff', '#26418f'], state: '已入谱', branch: '长房' },
  { name: '张永淳', gen: '五世', courtesy: '字子厚', life: '1518—1589', spouse: ['施氏', '施', '#fbdce8', '#8f2450'], state: '已入谱', branch: '二房' },
  { name: '张永泰', gen: '五世', courtesy: '字子安', life: '1522—1594', spouse: ['胡氏', '胡', '#e6e0ff', '#4b36a8'], state: '已入谱', branch: '三房' },
  { name: '张永宁', gen: '五世', courtesy: '字子静', life: '1527—1598', spouse: ['许氏', '许', '#c2f5e8', '#155746'], state: '待考', branch: '四房' },
  { name: '张永康', gen: '五世', courtesy: '字子健', life: '1531—1602', spouse: ['曹氏', '曹', '#fde2c8', '#8a3b12'], state: '已入谱', branch: '四房' },
];

const HEADER_CELL_STYLE: React.CSSProperties = {
  borderRight: `1px solid ${BORDER}`,
  color: '#7b7d85',
};

export const LineagePreviewScene: React.FC = () => {
  return (
    <div className="yp-auth-scene flex h-full">
      <MiniRail active="lineage" />
      <div className="flex min-w-0 flex-1 flex-col">
      <BreadcrumbHeader
        crumbs={['清河张氏家族', '世系']}
        current="始祖支系"
        avatars={['长', '二']}
      />
      {/* 工具条 */}
      <div
        className="flex h-10 flex-none items-center gap-4 border-b px-4 text-[13px]"
        style={{ borderColor: BORDER, color: INK_MUTED }}
      >
        <span className="flex items-center gap-1.5"><FieldIcon />字段</span>
        <span className="flex items-center gap-1.5"><FilterIcon />筛选</span>
        <span className="flex items-center gap-1.5"><GroupIcon />分组</span>
        <span className="flex items-center gap-1.5"><SortIcon />排序</span>
      </div>
      {/* 细线网格 */}
      <div className="min-h-0 flex-1 overflow-hidden">
        <div style={{ width: 1052 }}>
          <div
            className="flex h-8 border-b"
            style={{ borderColor: BORDER, background: SURFACE_SUBTLE }}
          >
            <div
              className="flex w-14 flex-none items-center pl-3 text-[11px] font-bold"
              style={{ ...HEADER_CELL_STYLE, borderRight: 'none' }}
            >
              #
            </div>
            <div
              className="flex w-[190px] flex-none items-center gap-1.5 px-2 text-[11px] font-bold"
              style={{ ...HEADER_CELL_STYLE, borderRight: `2px solid ${BORDER}` }}
            >
              <TextTypeIcon size={13} />
              <span className="truncate">谱名</span>
            </div>
            {[
              { label: '世次', w: 96, icon: <TagIcon size={13} /> },
              { label: '字号', w: 116, icon: <TextTypeIcon size={13} /> },
              { label: '生卒', w: 140, icon: <CalendarIcon size={13} /> },
              { label: '配偶', w: 160, icon: <AvatarIcon size={13} /> },
              { label: '状态', w: 100, icon: <TagIcon size={13} /> },
              { label: '支系', w: 130, icon: <BranchIcon size={13} /> },
              { label: '备注', w: 180, icon: <TextTypeIcon size={13} /> },
            ].map((c) => (
              <div
                key={c.label}
                className="flex flex-none items-center gap-1.5 px-2 text-[11px] font-bold"
                style={{ ...HEADER_CELL_STYLE, width: c.w }}
              >
                {c.icon}
                <span className="truncate">{c.label}</span>
              </div>
            ))}
          </div>
          {LINEAGE_ROWS.map((row, idx) => {
            const genStyle = GEN_PILL[row.gen] ?? GEN_PILL['一世'];
            const stateStyle = STATE_PILL[row.state] ?? STATE_PILL['待考'];
            return (
              <div
                key={row.name}
                className="flex h-9 border-b text-[13px]"
                style={{ borderColor: BORDER }}
              >
                <div
                  className="flex w-14 flex-none items-center pl-3 text-[12px] tabular-nums"
                  style={{ color: '#7b7d85' }}
                >
                  {idx + 1}
                </div>
                <div
                  className="flex w-[190px] flex-none items-center truncate px-2.5"
                  style={{ borderRight: `2px solid ${BORDER}`, color: INK }}
                >
                  <span className="truncate">{row.name}</span>
                </div>
                <div
                  className="flex w-24 flex-none items-center px-2.5"
                  style={{ borderRight: `1px solid ${BORDER}` }}
                >
                  <span
                    className="flex h-[22px] items-center rounded-md px-2 text-[12px] font-medium leading-none"
                    style={{ background: genStyle.bg, color: genStyle.fg }}
                  >
                    {row.gen}
                  </span>
                </div>
                <div
                  className="flex w-[116px] flex-none items-center px-2.5"
                  style={{ borderRight: `1px solid ${BORDER}` }}
                >
                  <span
                    className="flex h-[22px] items-center truncate rounded-md border px-1.5 text-[12px]"
                    style={{
                      borderColor: BORDER,
                      background: SURFACE_SUBTLE,
                      color: '#3a3c44',
                    }}
                  >
                    {row.courtesy}
                  </span>
                </div>
                <div
                  className="flex w-[140px] flex-none items-center px-2.5 tabular-nums"
                  style={{ borderRight: `1px solid ${BORDER}`, color: '#5b5d66' }}
                >
                  {row.life}
                </div>
                <div
                  className="flex w-[160px] flex-none items-center px-2.5"
                  style={{ borderRight: `1px solid ${BORDER}` }}
                >
                  <span
                    className="inline-flex h-[22px] max-w-full items-center gap-1 rounded-xl pl-[3px] pr-2 text-[13px]"
                    style={{ background: '#f1f2f4', color: '#3a3c44' }}
                  >
                    <span
                      className="flex h-4 w-4 flex-none items-center justify-center rounded-full text-[8px] font-semibold"
                      style={{ background: row.spouse[2], color: row.spouse[3] }}
                    >
                      {row.spouse[1]}
                    </span>
                    <span className="truncate">{row.spouse[0]}</span>
                  </span>
                </div>
                <div
                  className="flex w-[100px] flex-none items-center px-2.5"
                  style={{ borderRight: `1px solid ${BORDER}` }}
                >
                  <span
                    className="flex h-[22px] items-center rounded-md px-2 text-[12px] font-medium leading-none"
                    style={{ background: stateStyle.bg, color: stateStyle.fg }}
                  >
                    {row.state}
                  </span>
                </div>
                <div
                  className="flex w-[130px] flex-none items-center px-2.5"
                  style={{ borderRight: `1px solid ${BORDER}` }}
                >
                  <span
                    className="flex h-[22px] items-center rounded-md border px-1.5 text-[12px]"
                    style={{
                      borderColor: BORDER,
                      background: SURFACE_SUBTLE,
                      color: '#3a3c44',
                    }}
                  >
                    {row.branch}
                  </span>
                </div>
                <div
                  className="flex w-[180px] flex-none items-center px-2.5"
                  style={{ borderRight: `1px solid ${BORDER}`, color: '#5b5d66' }}
                >
                  {idx === 0
                    ? '始祖，迁居清河'
                    : row.state === '待考'
                      ? '生卒待考'
                      : idx % 6 === 0
                        ? '已核'
                        : '—'}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* 场景二：谱文（对应 NocoDB「界面」）                                   */
/* ------------------------------------------------------------------ */

const ARTICLE_FOLDERS = [
  '全部谱文',
  '卷首·序跋',
  '祠堂记',
  '家训',
  '先贤传记',
  '艺文',
  '附录',
];

const ARTICLE_LIST = [
  {
    title: '重修族谱序',
    author: '张承宗',
    kind: '序跋',
    kindStyle: { bg: '#dbe4ff', fg: '#26418f' },
    words: '1,286 字',
  },
  {
    title: '清河张氏源流考',
    author: '张世昌',
    kind: '考略',
    kindStyle: { bg: '#d8f5e3', fg: '#15633b' },
    words: '2,140 字',
  },
  {
    title: '始迁祖守礼公传',
    author: '张永清',
    kind: '传记',
    kindStyle: { bg: '#fdf0c8', fg: '#7a4b08' },
    words: '1,720 字',
  },
  {
    title: '张氏家训十二则',
    author: '张文显',
    kind: '家训',
    kindStyle: { bg: '#ebe4ff', fg: '#4c33b8' },
    words: '3,052 字',
  },
  {
    title: '重建宗祠碑记',
    author: '张世隆',
    kind: '祠记',
    kindStyle: { bg: '#ffe4d1', fg: '#9a3b08' },
    words: '968 字',
  },
  {
    title: '祭始祖文',
    author: '张承业',
    kind: '艺文',
    kindStyle: { bg: '#d5f3f1', fg: '#0f5d5b' },
    words: '462 字',
  },
];

export const ArticlePreviewScene: React.FC = () => {
  return (
    <div className="yp-auth-scene flex h-full">
      <MiniRail active="article" />
      <div className="flex min-w-0 flex-1 flex-col">
        <BreadcrumbHeader
          crumbs={['清河张氏家族', '谱文']}
          current="重修族谱序"
          avatars={['长', '二']}
        />
        <div className="flex min-h-0 flex-1">
          {/* 卷目侧栏 */}
          <div
            className="flex w-[184px] flex-none flex-col gap-1 border-r p-3"
            style={{ borderColor: BORDER }}
          >
            <div className="mb-1 flex items-center gap-2 px-2 py-1.5 text-[13px] font-semibold" style={{ color: INK }}>
              <span
                className="flex h-5 w-5 items-center justify-center rounded"
                style={{ background: BRAND_SOFT, color: BRAND }}
              >
                <DocIcon size={13} />
              </span>
              谱文卷目
            </div>
            {ARTICLE_FOLDERS.map((f, i) => (
              <span
                key={f}
                className="flex h-8 items-center gap-2 rounded-lg px-2 text-[13px]"
                style={
                  i === 0
                    ? { background: BRAND_SOFT, color: '#2952cc', fontWeight: 600 }
                    : { color: '#4b4d55' }
                }
              >
                <FolderIcon size={14} className={i === 0 ? 'text-[#3366ff]' : 'text-[#9a9ca5]'} />
                {f}
                {i === 0 && (
                  <span className="ml-auto text-[11px] tabular-nums" style={{ color: '#6b7fd6' }}>
                    42
                  </span>
                )}
              </span>
            ))}
            <div
              className="mt-2 flex items-center gap-2 border-t px-2 pt-3 text-[12px]"
              style={{ borderColor: BORDER, color: INK_SUBTLE }}
            >
              <TagIcon size={13} />
              已归档 6 卷
            </div>
          </div>

          {/* 谱文列表 */}
          <div
            className="flex w-[264px] flex-none flex-col border-r"
            style={{ borderColor: BORDER }}
          >
            <div className="flex items-center justify-between px-4 pb-2 pt-3">
              <span className="text-[14px] font-semibold" style={{ color: INK }}>
                全部谱文
              </span>
              <span className="text-[12px] tabular-nums" style={{ color: INK_SUBTLE }}>
                共 42 篇
              </span>
            </div>
            <div className="px-4 pb-2">
              <div
                className="flex h-8 items-center gap-2 rounded-lg border px-2.5 text-[12px]"
                style={{ borderColor: BORDER, color: INK_SUBTLE }}
              >
                <SearchIcon size={13} />
                搜谱文
              </div>
            </div>
            <div className="flex flex-col gap-1 px-2">
              {ARTICLE_LIST.map((a, i) => (
                <div
                  key={a.title}
                  className="rounded-lg px-2.5 py-2"
                  style={i === 0 ? { background: BRAND_SOFT } : undefined}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="truncate text-[13px]"
                      style={
                        i === 0
                          ? { color: '#2952cc', fontWeight: 600 }
                          : { color: INK, fontWeight: 500 }
                      }
                    >
                      {a.title}
                    </span>
                    <span className="shrink-0 text-[11px] tabular-nums" style={{ color: INK_SUBTLE }}>
                      {a.words}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-1.5">
                    <span
                      className="flex h-[18px] items-center rounded-md px-1.5 text-[10px] font-medium leading-none"
                      style={{ background: a.kindStyle.bg, color: a.kindStyle.fg }}
                    >
                      {a.kind}
                    </span>
                    <span className="truncate text-[11px]" style={{ color: INK_SUBTLE }}>
                      {a.author}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 正文详情 */}
          <div className="min-w-0 flex-1 overflow-hidden px-6 py-5">
            <div className="flex items-center gap-2 text-[12px]" style={{ color: INK_SUBTLE }}>
              <span
                className="flex h-[18px] items-center rounded-md px-1.5 text-[10px] font-medium leading-none"
                style={{ background: '#dbe4ff', color: '#26418f' }}
              >
                序跋
              </span>
              <span>卷首</span>
              <span>·</span>
              <span>乾隆二十八年</span>
            </div>
            <h3
              className="mt-2.5 text-[24px] font-bold tracking-tight"
              style={{ color: INK, lineHeight: '32px' }}
            >
              重修族谱序
            </h3>
            <div
              className="mt-2 flex items-center gap-2 border-b pb-3 text-[12px]"
              style={{ borderColor: BORDER, color: INK_MUTED }}
            >
              <span
                className="flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-semibold text-white"
                style={{ background: '#10b981' }}
              >
                张
              </span>
              <span>十四世孙 张承宗 谨撰</span>
              <span>·</span>
              <span className="tabular-nums">1,286 字</span>
            </div>
            <div
              className="mt-4 space-y-3 text-[13px]"
              style={{ color: '#3a3c44', lineHeight: '26px' }}
            >
              <p className="indent-8">
                盖闻族有谱，犹国之有史。史以纪治乱兴衰，谱以序昭穆亲疏。我清河张氏，自始迁祖守礼公于明洪武年间卜居于此，迄今四百余载，传世二十有三。
              </p>
              <p className="indent-8">
                旧谱修于光绪初年，岁久板蠹，支派间有阙略。族中长老惧其久而愈湮，乃集各房支长，重加采辑，详考世次，补其遗佚，正其讹误。
              </p>
              <p className="indent-8">
                凡例一遵旧制，世系以五世为图，行传以谱名为纲。生卒葬所，必书其详；迁徙婚配，咸录其实。其有失考者，阙疑存信，不敢妄附。
              </p>
              <p className="indent-8">
                谱成，合族长幼咸在。因书数语于简端，以告来者：谱非一族之私书，乃百世之公器。愿我后人世世守之，无坠厥绪。
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* 场景三：谱书（对应 NocoDB「仪表板」）                                 */
/* ------------------------------------------------------------------ */

const BOOK_CARDS = [
  { label: '成书版本', value: '3 版', sub: '已发布 1 版', bg: '#f3f0ff', fg: '#5b46d6' },
  { label: '收录族人', value: '1,286 人', sub: '在世 742 人', bg: '#ecfdf3', fg: '#16803c' },
  { label: '全书页数', value: '216 页', sub: '世系图 48 页', bg: '#eff8ff', fg: '#175cd3' },
  { label: '谱文篇数', value: '42 篇', sub: '已收录入谱', bg: '#fff4ed', fg: '#c2410c' },
];

const BRANCH_BARS = [
  { label: '长房', value: 486, height: 86 },
  { label: '二房', value: 352, height: 66 },
  { label: '三房', value: 248, height: 48 },
  { label: '四房', value: 134, height: 30 },
  { label: '五房', value: 52, height: 16 },
  { label: '六房', value: 14, height: 8 },
];

const BOOK_STRUCTURE = [
  { label: '世系', pages: 86, color: '#3366ff' },
  { label: '正文', pages: 62, color: '#16a34a' },
  { label: '谱文', pages: 34, color: '#f59e0b' },
  { label: '索引', pages: 22, color: '#9333ea' },
  { label: '附录', pages: 12, color: '#e5e7eb' },
];

const DONUT_R = 52;
const DONUT_C = 2 * Math.PI * DONUT_R;

const DONUT_TOTAL = BOOK_STRUCTURE.reduce((sum, s) => sum + s.pages, 0);
const DONUT_SEGMENTS = (() => {
  let offset = 0;
  return BOOK_STRUCTURE.map((seg) => {
    const length = (seg.pages / DONUT_TOTAL) * DONUT_C;
    const dashOffset = -offset;
    offset += length;
    return {
      ...seg,
      dashArray: `${Math.max(length - 2, 0)} ${DONUT_C - Math.max(length - 2, 0)}`,
      dashOffset,
    };
  });
})();

function DonutChart() {
  const total = DONUT_TOTAL;
  return (
    <svg viewBox="0 0 140 140" className="h-[132px] w-[132px]">
      <circle cx="70" cy="70" r={DONUT_R} fill="none" stroke="#f1f2f4" strokeWidth="18" />
      {DONUT_SEGMENTS.map((seg) => (
        <circle
          key={seg.label}
          cx="70"
          cy="70"
          r={DONUT_R}
          fill="none"
          stroke={seg.color}
          strokeWidth="18"
          strokeDasharray={seg.dashArray}
          strokeDashoffset={seg.dashOffset}
          transform="rotate(-90 70 70)"
          strokeLinecap="butt"
        />
      ))}
      <text
        x="70"
        y="66"
        textAnchor="middle"
        fontSize="22"
        fontWeight="700"
        fill={INK}
      >
        {total}
      </text>
      <text x="70" y="84" textAnchor="middle" fontSize="11" fill={INK_SUBTLE}>
        页
      </text>
    </svg>
  );
}

export const BookPreviewScene: React.FC = () => {
  return (
    <div className="yp-auth-scene flex h-full">
      <MiniRail active="book" />
      <div className="flex min-w-0 flex-1 flex-col">
        <BreadcrumbHeader
          crumbs={['清河张氏家族', '谱书']}
          current="卷一·世系"
          avatars={['长', '二']}
        />
        <div className="min-h-0 flex-1 overflow-hidden p-5">
          {/* 四张统计卡 */}
          <div className="grid grid-cols-4 gap-3">
            {BOOK_CARDS.map((c) => (
              <div
                key={c.label}
                className="flex h-[104px] flex-col justify-center rounded-xl px-4"
                style={{ background: c.bg }}
              >
                <span className="text-[12px] font-medium" style={{ color: INK_MUTED }}>
                  {c.label}
                </span>
                <span
                  className="mt-1 text-[24px] font-bold leading-[30px] tracking-tight"
                  style={{ color: c.fg }}
                >
                  {c.value}
                </span>
                <span className="mt-0.5 text-[12px]" style={{ color: INK_SUBTLE }}>
                  {c.sub}
                </span>
              </div>
            ))}
          </div>

          {/* 图表区 */}
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div className="rounded-xl border p-4" style={{ borderColor: '#eceef1' }}>
              <div className="text-[13px] font-semibold" style={{ color: INK }}>
                各房入谱人数
              </div>
              <div className="mt-0.5 text-[11px]" style={{ color: INK_SUBTLE }}>
                按支系统计
              </div>
              <div className="mt-4 flex h-[176px] gap-2">
                <div
                  className="flex w-8 flex-none flex-col justify-between pb-5 text-right text-[10px] tabular-nums"
                  style={{ color: INK_SUBTLE }}
                >
                  <span>600</span>
                  <span>400</span>
                  <span>200</span>
                  <span>0</span>
                </div>
                <div className="relative flex min-w-0 flex-1 items-end justify-around border-b pb-0" style={{ borderColor: BORDER }}>
                  {[0, 1, 2].map((i) => (
                    <span
                      key={i}
                      className="pointer-events-none absolute left-0 right-0 border-t"
                      style={{
                        borderColor: '#f1f2f4',
                        top: `${i * 33.3}%`,
                      }}
                    />
                  ))}
                  {BRANCH_BARS.map((b, i) => (
                    <div key={b.label} className="relative flex h-full w-9 flex-col items-center justify-end">
                      <div
                        className="w-6 rounded-t-[4px]"
                        style={{
                          height: `${b.height}%`,
                          background: i === 0 ? BRAND : '#9db7ff',
                        }}
                      />
                      <span
                        className="absolute -bottom-5 text-[10px]"
                        style={{ color: INK_SUBTLE }}
                      >
                        {b.label}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="rounded-xl border p-4" style={{ borderColor: '#eceef1' }}>
              <div className="text-[13px] font-semibold" style={{ color: INK }}>
                全书结构
              </div>
              <div className="mt-0.5 text-[11px]" style={{ color: INK_SUBTLE }}>
                按九段骨架页数占比
              </div>
              <div className="mt-3 flex items-center gap-5">
                <DonutChart />
                <div className="flex flex-1 flex-col gap-2">
                  {BOOK_STRUCTURE.map((s) => (
                    <div key={s.label} className="flex items-center gap-2 text-[12px]">
                      <span
                        className="h-2.5 w-2.5 flex-none rounded-[3px]"
                        style={{ background: s.color }}
                      />
                      <span style={{ color: '#3a3c44' }}>{s.label}</span>
                      <span className="ml-auto tabular-nums" style={{ color: INK_SUBTLE }}>
                        {s.pages} 页
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
