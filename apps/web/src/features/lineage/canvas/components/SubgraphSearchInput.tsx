import React, { useEffect, useId, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { cn } from '../../../../lib/utils';
import type { PersonDto } from '../../api';
import { getPersonGivenName } from '../../utils/personDisplay';

export interface SubgraphSearchInputProps {
  loadedPersonIds: Set<string>;
  onSearch: (query: string) => Promise<PersonDto[]>;
  onSelectResult: (person: PersonDto) => void;
  buttonClassName?: string;
}

const POPOVER_SURFACE_CLASS =
  'bg-card/95 backdrop-blur-md border border-border rounded-lg shadow-[var(--shadow-card-hover)] text-popover-foreground';

/**
 * 左下角画布工具栏内的「搜索族人」图标按钮与向上弹出检索面板（ADR-0081 §3.1）。
 * 全量模式与大谱系窗口模式常驻可用；命中窗口内族人直接定位，命中窗口外族人自动重定位窗口并聚焦。
 */
export const SubgraphSearchInput: React.FC<SubgraphSearchInputProps> = ({
  loadedPersonIds,
  onSearch,
  onSelectResult,
  buttonClassName,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PersonDto[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const onSearchRef = useRef(onSearch);
  const reqSeqRef = useRef(0);
  const popoverId = useId();

  useEffect(() => {
    onSearchRef.current = onSearch;
  }, [onSearch]);

  useEffect(() => {
    if (!isOpen) return;

    inputRef.current?.focus();

    const handlePointerDown = (event: PointerEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!isOpen || !trimmed) {
      return;
    }
    const seq = ++reqSeqRef.current;
    const timer = window.setTimeout(() => {
      void onSearchRef
        .current(trimmed)
        .then((items) => {
          if (reqSeqRef.current !== seq) return;
          setResults(items);
        })
        .catch(() => {
          if (reqSeqRef.current !== seq) return;
          setResults([]);
        })
        .finally(() => {
          if (reqSeqRef.current === seq) {
            setIsLoading(false);
          }
        });
    }, 220);
    return () => {
      window.clearTimeout(timer);
      reqSeqRef.current += 1;
    };
  }, [isOpen, query]);

  const handleToggleOpen = () => {
    setIsOpen((prev) => {
      const next = !prev;
      if (next && query.trim()) {
        setIsLoading(true);
      }
      return next;
    });
  };

  const handleQueryChange = (nextValue: string) => {
    setQuery(nextValue);
    if (!nextValue.trim()) {
      reqSeqRef.current += 1;
      setResults([]);
      setIsLoading(false);
    } else {
      setIsLoading(true);
    }
  };

  const handleClear = () => {
    reqSeqRef.current += 1;
    setQuery('');
    setResults([]);
    setIsLoading(false);
    inputRef.current?.focus();
  };

  const trimmedQuery = query.trim();

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        data-testid="search-lineage-person-button"
        aria-label="搜索族人"
        title="搜索族人"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls={isOpen ? popoverId : undefined}
        onClick={handleToggleOpen}
        className={cn(
          'h-10 w-10',
          buttonClassName,
          isOpen && 'bg-[var(--surface-active)] text-primary'
        )}
      >
        <Search size={16} strokeWidth={2} aria-hidden="true" />
      </button>

      {isOpen && (
        <div
          id={popoverId}
          role="dialog"
          aria-label="搜索族人"
          className={cn(
            POPOVER_SURFACE_CLASS,
            'absolute bottom-full left-0 mb-2 z-40 w-64 p-2'
          )}
        >
          <div className="flex items-center h-8 rounded-md border border-border bg-background px-2 gap-1.5 focus-within:ring-1 focus-within:ring-primary">
            <Search
              size={13}
              className="text-muted-foreground shrink-0"
              aria-hidden="true"
            />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => handleQueryChange(e.target.value)}
              placeholder="搜索族人..."
              aria-label="搜索族人"
              data-testid="subgraph-full-search-input"
              className="w-full bg-transparent text-[12px] text-foreground placeholder:text-muted-foreground outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={handleClear}
                aria-label="清空搜索"
                className="text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X size={13} aria-hidden="true" />
              </button>
            )}
          </div>

          {trimmedQuery &&
            (isLoading ? (
              <div
                role="status"
                aria-live="polite"
                className="mt-1.5 px-2 py-2 text-[12px] text-muted-foreground"
              >
                正在检索族人...
              </div>
            ) : results.length === 0 ? (
              <div
                role="status"
                aria-live="polite"
                className="mt-1.5 px-2 py-2 text-[12px] text-muted-foreground"
              >
                未找到匹配族人
              </div>
            ) : (
              <div
                role="listbox"
                aria-label="族人搜索结果"
                className="mt-1.5 max-h-60 overflow-y-auto divide-y divide-border/40"
              >
                {results.map((person) => {
                  const name =
                    person.displayName ||
                    `${person.surname ?? ''}${getPersonGivenName(person)}` ||
                    '未命名';
                  const inWindow = loadedPersonIds.has(person.id);
                  return (
                    <button
                      key={person.id}
                      type="button"
                      role="option"
                      aria-selected="false"
                      onClick={() => {
                        setIsOpen(false);
                        onSelectResult(person);
                      }}
                      className="w-full px-2 py-1.5 rounded-md text-left text-[12px] hover:bg-[var(--surface-hover)] flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="truncate font-medium text-foreground">
                        {name}
                        {person.generationWord
                          ? `（${person.generationWord}字辈）`
                          : ''}
                      </span>
                      <span className="shrink-0 text-[10.5px] text-muted-foreground">
                        {inWindow ? '定位' : '重定位'}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))}
        </div>
      )}
    </div>
  );
};
