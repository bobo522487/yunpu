import React from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { WorkspaceLogoIcon } from '../../../components/common/YunpuIcons';
import { usePreferencesStore } from '../../../store/usePreferencesStore';
import { type ThemeMode } from '../../../types';

interface AuthLayoutProps {
  children: React.ReactNode;
  title: string;
  subtitle?: string;
}

const AuthLayout: React.FC<AuthLayoutProps> = ({
  children,
  title,
  subtitle,
}) => {
  const themeMode = usePreferencesStore((s) => s.themeMode);
  const setThemeMode = usePreferencesStore((s) => s.setThemeMode);

  const modes: { id: ThemeMode; label: string; icon: React.ElementType }[] = [
    { id: 'system', label: '跟随系统', icon: Monitor },
    { id: 'light', label: '宣纸明韵', icon: Sun },
    { id: 'dark', label: '墨石夜览', icon: Moon },
  ];

  return (
    <div className="min-h-screen bg-background text-foreground grid lg:grid-cols-[minmax(380px,44%)_1fr] relative">
      {/* 左侧典籍品牌叙事栏（桌面端展示） */}
      <aside className="hidden lg:flex flex-col justify-between bg-[var(--surface-rail)] border-r border-border p-10 xl:p-14 relative overflow-hidden">
        <div
          aria-hidden="true"
          className="absolute inset-0 nc-dot-grid opacity-45 pointer-events-none"
        />

        {/* 顶部品牌印记 */}
        <div className="relative z-10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-card border border-border shadow-[var(--shadow-card)] flex items-center justify-center shrink-0">
            <WorkspaceLogoIcon size={28} className="w-7 h-7" />
          </div>
          <div className="leading-tight">
            <div className="text-[16px] font-semibold tracking-tight text-foreground">
              天天族谱
            </div>
            <div className="text-[12px] text-muted-foreground">
              家族世系与典籍协作台
            </div>
          </div>
        </div>

        {/* 中央极简世系脉络母题与宣言 */}
        <div className="relative z-10 max-w-[360px] space-y-8 my-auto py-8">
          <svg
            aria-hidden="true"
            viewBox="0 0 320 132"
            fill="none"
            className="w-full max-w-[300px] h-auto text-border"
          >
            {/* 世系连线 */}
            <path
              d="M44 26 H112 M112 26 V88 M112 56 H178 M112 88 H178 M236 56 H266"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            {/* 第一世始祖印记 */}
            <rect
              x="8"
              y="10"
              width="36"
              height="32"
              rx="8"
              className="fill-primary/12 stroke-primary"
              strokeWidth="1.5"
            />
            <circle cx="26" cy="26" r="4.5" className="fill-primary" />
            {/* 第二世长房 */}
            <rect
              x="178"
              y="40"
              width="58"
              height="32"
              rx="8"
              className="fill-card stroke-border"
              strokeWidth="1.25"
            />
            <line
              x1="190"
              y1="52"
              x2="224"
              y2="52"
              className="stroke-foreground/65"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <line
              x1="190"
              y1="61"
              x2="212"
              y2="61"
              className="stroke-muted-foreground/45"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            {/* 第二世次房 */}
            <rect
              x="178"
              y="72"
              width="58"
              height="32"
              rx="8"
              className="fill-card stroke-border"
              strokeWidth="1.25"
            />
            <line
              x1="190"
              y1="84"
              x2="220"
              y2="84"
              className="stroke-foreground/55"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <line
              x1="190"
              y1="93"
              x2="208"
              y2="93"
              className="stroke-muted-foreground/40"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            {/* 第三世延展节点 */}
            <circle
              cx="278"
              cy="56"
              r="11"
              className="fill-card stroke-primary/50"
              strokeWidth="1.5"
            />
            <circle cx="278" cy="56" r="3.5" className="fill-primary/70" />
          </svg>

          <div className="space-y-3">
            <h2 className="text-[28px] font-semibold leading-[1.28] tracking-tight text-foreground">
              修谱有据，脉络长存
            </h2>
            <p className="text-[14px] leading-relaxed text-muted-foreground">
              以结构化世系图、人物纪事与典籍编排，陪伴宗亲共同整理、考证与传承每一代家族记忆。
            </p>
          </div>
        </div>

        {/* 底部克制落款 */}
        <div className="relative z-10 flex items-center justify-between text-[12px] text-muted-foreground">
          <span>天天族谱</span>
          <span>GEDCOM 7.0 兼容</span>
        </div>
      </aside>

      {/* 右侧主认证工作区 */}
      <main className="relative flex flex-col min-h-screen px-5 py-6 sm:px-8">
        {/* 顶栏：移动端品牌 + 主题切换器 */}
        <header className="flex items-center justify-between lg:justify-end">
          <div className="flex items-center gap-2.5 lg:hidden">
            <div className="w-9 h-9 rounded-lg bg-card border border-border shadow-[var(--shadow-card)] flex items-center justify-center">
              <WorkspaceLogoIcon size={24} className="w-6 h-6" />
            </div>
            <span className="text-[15px] font-semibold tracking-tight">天天族谱</span>
          </div>

          <div
            role="group"
            aria-label="切换界面主题"
            className="flex items-center gap-1 rounded-lg border border-border bg-card p-1 shadow-[var(--shadow-card)]"
          >
            {modes.map((m) => {
              const Icon = m.icon;
              const active = themeMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setThemeMode(m.id)}
                  title={m.label}
                  aria-label={m.label}
                  aria-pressed={active}
                  className={`h-8 w-8 rounded-md flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    active
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:text-foreground hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  <Icon size={14} aria-hidden="true" />
                </button>
              );
            })}
          </div>
        </header>

        {/* 中央认证表单容器 */}
        <div className="flex-1 flex items-center justify-center py-8">
          <div className="w-full max-w-[404px] space-y-6">
            <div className="space-y-1.5">
              <h1 className="yp-h1 text-foreground">{title}</h1>
              {subtitle && (
                <p className="text-[14px] text-muted-foreground leading-relaxed">
                  {subtitle}
                </p>
              )}
            </div>

            <div className="bg-card text-card-foreground border border-border rounded-xl shadow-[var(--shadow-card)] p-6 sm:p-7">
              {children}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};

export default AuthLayout;