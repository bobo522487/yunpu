import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AtSign,
  BookMarked,
  Code2,
  ListTodo,
  Heading1,
  Heading2,
  Heading3,
  ImagePlus,
  List,
  ListOrdered,
  MessageSquareQuote,
  Minus,
  Pilcrow,
  Quote,
  Table as TableIcon,
} from 'lucide-react';
import { isImeComposingKeyEvent } from '../domain/imeGuard';
import type { SlashCommandIconKey } from '../domain/slashCommands';

export interface SlashCommandMenuItem {
  id: string;
  title: string;
  group?: string;
  icon?: SlashCommandIconKey;
  shortcut?: string;
}

export interface SlashCommandMenuProps {
  items: SlashCommandMenuItem[];
  onSelect: (id: string) => void;
}

export interface SlashCommandMenuHandle {
  onKeyDown: (event: KeyboardEvent) => boolean;
}

function renderSlashIcon(icon?: SlashCommandIconKey) {
  const cls = 'h-3.5 w-3.5 shrink-0 text-muted-foreground';
  switch (icon) {
    case 'paragraph':
      return <Pilcrow className={cls} />;
    case 'h1':
      return <Heading1 className={cls} />;
    case 'h2':
      return <Heading2 className={cls} />;
    case 'h3':
      return <Heading3 className={cls} />;
    case 'bulletList':
      return <List className={cls} />;
    case 'orderedList':
      return <ListOrdered className={cls} />;
    case 'taskList':
      return <ListTodo className={cls} />;
    case 'codeBlock':
      return <Code2 className={cls} />;
    case 'blockquote':
      return <Quote className={cls} />;
    case 'table':
      return <TableIcon className={cls} />;
    case 'image':
      return <ImagePlus className={cls} />;
    case 'divider':
      return <Minus className={cls} />;
    case 'interlinear':
      return <MessageSquareQuote className={cls} />;
    case 'footnote':
      return <BookMarked className={cls} />;
    case 'mention':
      return <AtSign className={cls} />;
    default:
      return null;
  }
}

export const SlashCommandMenu = forwardRef<
  SlashCommandMenuHandle,
  SlashCommandMenuProps
>(function SlashCommandMenu({ items, onSelect }, ref) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [items]);

  useEffect(() => {
    const activeEl = itemRefs.current[selectedIndex];
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex]);

  useImperativeHandle(
    ref,
    () => ({
      onKeyDown(event: KeyboardEvent) {
        if (isImeComposingKeyEvent(event) || items.length === 0) {
          return false;
        }

        if (event.key === 'ArrowDown') {
          setSelectedIndex((index) => (index + 1) % items.length);
          return true;
        }

        if (event.key === 'ArrowUp') {
          setSelectedIndex(
            (index) => (index - 1 + items.length) % items.length,
          );
          return true;
        }

        if (event.key === 'Enter') {
          const item = items[selectedIndex];
          if (item) {
            onSelect(item.id);
          }
          return true;
        }

        return false;
      },
    }),
    [items, selectedIndex, onSelect],
  );

  const groupedSections = useMemo(() => {
    const sections: Array<{
      group: string;
      entries: Array<{ item: SlashCommandMenuItem; flatIndex: number }>;
    }> = [];
    const byGroup = new Map<
      string,
      Array<{ item: SlashCommandMenuItem; flatIndex: number }>
    >();

    items.forEach((item, flatIndex) => {
      const groupName = item.group ?? '';
      let list = byGroup.get(groupName);
      if (!list) {
        list = [];
        byGroup.set(groupName, list);
        sections.push({ group: groupName, entries: list });
      }
      list.push({ item, flatIndex });
    });

    return sections;
  }, [items]);

  if (items.length === 0) {
    return null;
  }

  return (
    <div
      data-testid="article-slash-menu"
      className="z-50 w-60 max-h-80 overflow-y-auto rounded-lg border border-border bg-popover p-1.5 shadow-[var(--shadow-popover)] select-none"
      role="listbox"
    >
      {groupedSections.map((section, sectionIdx) => (
        <div
          key={section.group || `section-${sectionIdx}`}
          className={sectionIdx > 0 ? 'mt-1.5 border-t border-border/60 pt-1.5' : ''}
        >
          {section.group && (
            <div className="px-2 pb-1 text-[11px] font-semibold text-muted-foreground">
              {section.group}
            </div>
          )}
          <div className="space-y-0.5">
            {section.entries.map(({ item, flatIndex }) => {
              const isSelected = flatIndex === selectedIndex;
              return (
                <button
                  key={item.id}
                  ref={(el) => {
                    itemRefs.current[flatIndex] = el;
                  }}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`flex h-7 w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 text-left text-[13px] transition-colors ${
                    isSelected
                      ? 'bg-[var(--surface-hover)] text-foreground font-medium'
                      : 'text-foreground/85 hover:bg-[var(--surface-hover)] hover:text-foreground'
                  }`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onSelect(item.id)}
                  onMouseEnter={() => setSelectedIndex(flatIndex)}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {renderSlashIcon(item.icon)}
                    <span className="truncate">{item.title}</span>
                  </span>
                  {item.shortcut && (
                    <span className="shrink-0 font-mono text-[11px] text-muted-foreground/75">
                      {item.shortcut}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
});