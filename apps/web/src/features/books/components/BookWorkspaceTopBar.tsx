import React from 'react';
import { Eye, ListTree, Pencil } from 'lucide-react';

export interface BookWorkspaceMobileBarProps {
  mobilePane: 'outline' | 'edit' | 'preview';
  totalPages: number;
  onSelectPane: (pane: 'outline' | 'edit' | 'preview') => void;
}

/**
 * 移动端（<1024px）谱书工作台三段切换条（目录 | 编辑 | 预览）。
 */
export const BookWorkspaceMobileBar: React.FC<BookWorkspaceMobileBarProps> = ({
  mobilePane,
  totalPages,
  onSelectPane,
}) => (
  <div className="lg:hidden flex items-center gap-1 px-2.5 py-1.5 border-b border-border/70 bg-[var(--surface-subtle)] shrink-0">
    {(
      [
        { id: 'outline', label: '目录', icon: ListTree },
        { id: 'edit', label: '编辑', icon: Pencil },
        { id: 'preview', label: `预览(${totalPages})`, icon: Eye },
      ] as const
    ).map((tab) => {
      const Icon = tab.icon;
      const active = mobilePane === tab.id;
      return (
        <button
          key={tab.id}
          type="button"
          onClick={() => onSelectPane(tab.id)}
          className={`yp-touch-target flex-1 h-8 rounded-md text-[12px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer ${
            active
              ? 'bg-card text-primary shadow-2xs border border-primary/25'
              : 'text-muted-foreground'
          }`}
        >
          <Icon size={13} aria-hidden />
          <span>{tab.label}</span>
        </button>
      );
    })}
  </div>
);
