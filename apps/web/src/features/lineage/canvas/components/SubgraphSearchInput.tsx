import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { cn } from '../../../../lib/utils';
import { useImeInputProps } from '../../../../lib/ime';
import type { PersonDto } from '../../api';
import { getPersonGivenName } from '../../utils/personDisplay';

export interface SubgraphSearchInputProps {
  onSearch: (query: string) => PersonDto[];
  onAsyncSearch?: (query: string) => Promise<PersonDto[]>;
  onSelectResult: (person: PersonDto) => void;
  buttonClassName?: string;
}

const POPOVER_SURFACE_CLASS =
  'bg-card/95 backdrop-blur-md border border-border rounded-lg shadow-[var(--shadow-card-hover)] text-popover-foreground';

/**
 * 左下角画布工具栏内的「搜索族人」图标按钮与向上弹出检索面板（ADR-0084）。
 * 全量模式下直接本地检索当前谱系全部族人并高亮居中定位。
 */
export const SubgraphSearchInput: React.FC<SubgraphSearchInputProps> = ({
  onSearch,
  onAsyncSearch,
  onSelectResult,
  buttonClassName,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const searchImeProps = useImeInputProps<HTMLInputElement>({
    value: query,
    onChange: (e) => setQuery(e.target.value),
  });
  const [asyncState, setAsyncState] = useState<{
    query: string;
    searchFn: (query: string) => Promise<PersonDto[]>;
    items: PersonDto[] | null;
  } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const requestSeqRef = useRef(0);
  const popoverId = useId();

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

  const trimmedQuery = query.trim();

  useEffect(() => {
    if (!isOpen || !trimmedQuery || !onAsyncSearch) {
      requestSeqRef.current += 1;
      return;
    }
    const seq = ++requestSeqRef.current;
    const timer = window.setTimeout(() => {
      void onAsyncSearch(trimmedQuery)
        .then((items) => {
          if (requestSeqRef.current === seq) {
            setAsyncState({ query: trimmedQuery, searchFn: onAsyncSearch, items });
          }
        })
        .catch(() => {
          if (requestSeqRef.current === seq) {
            setAsyncState({
              query: trimmedQuery,
              searchFn: onAsyncSearch,
              items: null,
            });
          }
        });
    }, 220);
    return () => {
      window.clearTimeout(timer);
      requestSeqRef.current += 1;
    };
  }, [isOpen, trimmedQuery, onAsyncSearch]);

  const hasFreshAsyncState = Boolean(
    asyncState &&
      asyncState.query === trimmedQuery &&
      asyncState.searchFn === onAsyncSearch
  );
  const isSearching = Boolean(
    isOpen && trimmedQuery && onAsyncSearch && !hasFreshAsyncState
  );
  const asyncResults =
    isOpen && trimmedQuery && onAsyncSearch && hasFreshAsyncState
      ? asyncState?.items ?? null
      : null;

  const localResults = useMemo(
    () => (isOpen && trimmedQuery ? onSearch(trimmedQuery) : []),
    [isOpen, trimmedQuery, onSearch]
  );

  const results = useMemo(() => {
    if (!asyncResults) return localResults;
    const seen = new Set<string>();
    const merged: PersonDto[] = [];
    for (const item of localResults) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        merged.push(item);
      }
    }
    for (const item of asyncResults) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        merged.push(item);
      }
    }
    return merged;
  }, [localResults, asyncResults]);

  const handleClear = () => {
    setQuery('');
    inputRef.current?.focus();
  };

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
        onClick={() => setIsOpen((prev) => !prev)}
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
              {...searchImeProps}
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
            (results.length === 0 ? (
              <div
                role="status"
                aria-live="polite"
                className="mt-1.5 px-2 py-2 text-[12px] text-muted-foreground"
              >
                {isSearching ? '正在搜索全谱族人...' : '未找到匹配族人'}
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
                        定位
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
