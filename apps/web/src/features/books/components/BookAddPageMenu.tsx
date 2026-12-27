import React from 'react';
import {
  BookMarked,
  BookOpen,
  Check,
  FilePlus,
  FolderPlus,
  GitFork,
  LayoutGrid,
  ListOrdered,
  Plus,
  Search,
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  ALL_FIXED_BOOK_PAGE_KEYS,
  FIXED_BOOK_PAGE_META,
} from '../domain/bookCatalog';
import type { FixedBookPageKey } from '../types';

export interface BookAddPageMenuProps {
  enabledFixedPages: readonly FixedBookPageKey[];
  onAddFixedPage: (pageKey: FixedBookPageKey) => void;
  onAddArticle: () => void;
  onAddLineage: () => void;
  onAddCanvasPage?: () => void;
  onAddFolder?: () => void;
  triggerLabel?: string;
  triggerTestId?: string;
  triggerClassName?: string;
  align?: 'start' | 'center' | 'end';
  side?: 'top' | 'bottom' | 'left' | 'right';
}

const FIXED_PAGE_ICONS: Record<FixedBookPageKey, React.ReactNode> = {
  cover: <BookOpen size={13} aria-hidden="true" />,
  title_page: <BookMarked size={13} aria-hidden="true" />,
  toc: <ListOrdered size={13} aria-hidden="true" />,
  index: <Search size={13} aria-hidden="true" />,
  back_cover: <BookOpen size={13} aria-hidden="true" />,
};

/**
 * 统一的「+ 添加页面」分类菜单（ADR-0204）：
 * 收口固定页（封面/扉页/总目/检索表/封底）、谱文页、世系页、组件页与章节文件夹入口。
 */
export const BookAddPageMenu: React.FC<BookAddPageMenuProps> = ({
  enabledFixedPages,
  onAddFixedPage,
  onAddArticle,
  onAddLineage,
  onAddCanvasPage,
  onAddFolder,
  triggerLabel = '添加页面',
  triggerTestId = 'book-add-page-menu-btn',
  triggerClassName,
  align = 'start',
  side = 'bottom',
}) => {
  const enabledSet = new Set(enabledFixedPages);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          data-testid={triggerTestId}
          className={
            triggerClassName ??
            'yp-touch-target flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-dashed border-primary/40 bg-primary/[0.04] px-2.5 text-[12px] font-medium text-primary transition-colors hover:border-primary/65 hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
          }
        >
          <Plus size={13} aria-hidden="true" />
          <span>{triggerLabel}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align} side={side} className="w-56">
        <DropdownMenuLabel className="text-[11px] font-semibold text-muted-foreground">
          固定页（系统页）
        </DropdownMenuLabel>
        <DropdownMenuGroup>
          {ALL_FIXED_BOOK_PAGE_KEYS.map((key) => {
            const meta = FIXED_BOOK_PAGE_META[key];
            const isAdded = enabledSet.has(key);
            return (
              <DropdownMenuItem
                key={key}
                data-testid={`book-add-fixed-page-${key}`}
                disabled={isAdded}
                onSelect={() => onAddFixedPage(key)}
                className="flex items-center justify-between gap-2 text-[12px]"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span className="text-muted-foreground">
                    {FIXED_PAGE_ICONS[key]}
                  </span>
                  <span className="truncate">{meta.label}</span>
                </span>
                {isAdded ? (
                  <span className="inline-flex items-center gap-0.5 text-[11px] text-emerald-600 dark:text-emerald-400 shrink-0">
                    <Check size={11} aria-hidden="true" />
                    已添加
                  </span>
                ) : null}
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuGroup>

        <DropdownMenuSeparator />

        <DropdownMenuLabel className="text-[11px] font-semibold text-muted-foreground">
          内容页面
        </DropdownMenuLabel>
        <DropdownMenuGroup>
          <DropdownMenuItem
            data-testid="book-add-article-page-item"
            onSelect={onAddArticle}
            className="gap-2 text-[12px]"
          >
            <FilePlus size={13} className="text-muted-foreground" aria-hidden="true" />
            <span>选择谱文页…</span>
          </DropdownMenuItem>
          <DropdownMenuItem
            data-testid="book-add-lineage-page-item"
            onSelect={onAddLineage}
            className="gap-2 text-[12px]"
          >
            <GitFork size={13} className="text-muted-foreground" aria-hidden="true" />
            <span>选择世系页…</span>
          </DropdownMenuItem>
          {onAddCanvasPage && (
            <DropdownMenuItem
              data-testid="book-add-canvas-page-item"
              onSelect={onAddCanvasPage}
              className="gap-2 text-[12px]"
            >
              <LayoutGrid
                size={13}
                className="text-muted-foreground"
                aria-hidden="true"
              />
              <span>新建自由组件页…</span>
            </DropdownMenuItem>
          )}
          {onAddFolder && (
            <DropdownMenuItem
              data-testid="book-add-folder-item"
              onSelect={onAddFolder}
              className="gap-2 text-[12px]"
            >
              <FolderPlus
                size={13}
                className="text-muted-foreground"
                aria-hidden="true"
              />
              <span>新建章节文件夹</span>
            </DropdownMenuItem>
          )}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
