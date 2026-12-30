import React from 'react';
import { ChevronDown, Monitor, Moon, Sun } from 'lucide-react';
import { WorkspaceLogoIcon } from '../../../components/common/YunpuIcons';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../../../components/ui/dropdown-menu';
import { usePreferencesStore } from '../../../store/usePreferencesStore';
import { type ThemeMode } from '../../../types';
import AuthPreviewStage from '../components/AuthPreviewStage';

interface AuthLayoutProps {
  children: React.ReactNode;
  title: string;
  subtitle?: string;
}

const THEME_OPTIONS: {
  id: ThemeMode;
  label: string;
  icon: React.ElementType;
}[] = [
  { id: 'system', label: '跟随系统', icon: Monitor },
  { id: 'light', label: '浅色', icon: Sun },
  { id: 'dark', label: '深色', icon: Moon },
];

/** 右上角深浅模式切换（承接 NocoDB 认证页右上角语言切换位的视觉位置）。 */
const AuthThemeMenu: React.FC = () => {
  const themeMode = usePreferencesStore((s) => s.themeMode);
  const setThemeMode = usePreferencesStore((s) => s.setThemeMode);
  const current =
    THEME_OPTIONS.find((m) => m.id === themeMode) ?? THEME_OPTIONS[0];
  const CurrentIcon = current.icon;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`切换深浅模式：${current.label}`}
          className="yp-auth-utility-btn flex items-center gap-2 px-3 text-[13px] font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--auth-blue)]"
        >
          <CurrentIcon size={15} aria-hidden="true" />
          <span>{current.label}</span>
          <ChevronDown size={14} aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[140px]">
        {THEME_OPTIONS.map((m) => {
          const Icon = m.icon;
          const active = themeMode === m.id;
          return (
            <DropdownMenuItem
              key={m.id}
              onSelect={() => setThemeMode(m.id)}
              className="flex items-center gap-2 text-[13px]"
            >
              <Icon size={14} aria-hidden="true" />
              <span>{m.label}</span>
              {active && (
                <span
                  aria-hidden="true"
                  className="ml-auto h-1.5 w-1.5 rounded-full bg-[var(--auth-blue)]"
                />
              )}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

/**
 * NocoDB 认证页复刻骨架（ADR-0213）：
 * 左侧品牌蓝预览舞台（lg 以上显示）+ 右侧浅灰画布居中 380px 认证列。
 */
const AuthLayout: React.FC<AuthLayoutProps> = ({
  children,
  title,
  subtitle,
}) => {
  return (
    <div className="yp-auth-shell flex min-h-screen w-full overflow-x-hidden">
      <AuthPreviewStage />

      <main className="yp-auth-form-side relative flex min-h-screen min-w-0 flex-1 flex-col overflow-y-auto">
        {/* 右上角工具位 */}
        <div className="absolute right-6 top-6 z-10">
          <AuthThemeMenu />
        </div>

        <div className="flex min-h-full flex-1 flex-col items-center justify-center px-4 py-12">
          <div className="flex w-full max-w-[380px] flex-col">
            <div className="mb-8 flex flex-col items-center text-center lg:items-start lg:text-left">
              <span className="mb-6 inline-flex [--primary:#3366ff] [--primary-foreground:#ffffff] lg:hidden">
                <WorkspaceLogoIcon size={44} />
              </span>
              <h1 className="yp-auth-heading">{title}</h1>
              {subtitle && (
                <p
                  className="mb-0 mt-2 text-[14px] leading-[24px]"
                  style={{ color: 'var(--auth-ink-2)' }}
                >
                  {subtitle}
                </p>
              )}
            </div>

            {children}
          </div>
        </div>
      </main>
    </div>
  );
};

export default AuthLayout;
