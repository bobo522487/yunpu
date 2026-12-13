import React, { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { PersonDto } from '../../api';
import { getPersonGivenName } from '../../utils/personDisplay';

interface SubgraphSearchInputProps {
  loadedPersonIds: Set<string>;
  onSearch: (query: string) => Promise<PersonDto[]>;
  onSelectResult: (person: PersonDto) => void;
}

export const SubgraphSearchInput: React.FC<SubgraphSearchInputProps> = ({
  loadedPersonIds,
  onSearch,
  onSelectResult,
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PersonDto[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const reqSeqRef = useRef(0);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setIsLoading(false);
      return;
    }
    const seq = ++reqSeqRef.current;
    setIsLoading(true);
    const timer = window.setTimeout(() => {
      void onSearch(trimmed)
        .then((items) => {
          if (reqSeqRef.current !== seq) return;
          setResults(items);
          setIsOpen(true);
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
    return () => window.clearTimeout(timer);
  }, [query, onSearch]);

  return (
    <div ref={containerRef} className="relative">
      <div className="flex items-center h-7 w-48 rounded border border-border bg-background px-2 gap-1.5 focus-within:ring-1 focus-within:ring-primary">
        <Search size={12} className="text-muted-foreground shrink-0" />
        <input
          type="text"
          value={query}
          onFocus={() => {
            if (query.trim()) setIsOpen(true);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setIsOpen(true);
          }}
          placeholder="搜索全谱人物..."
          aria-label="搜索全谱人物"
          data-testid="subgraph-full-search-input"
          className="w-full bg-transparent text-[12px] text-foreground placeholder:text-muted-foreground outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setResults([]);
              setIsOpen(false);
            }}
            aria-label="清空搜索"
            className="text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <X size={12} />
          </button>
        )}
      </div>

      {isOpen && query.trim() && (
        <div
          role="listbox"
          className="absolute right-0 top-8 z-50 w-64 max-h-64 overflow-y-auto rounded-md border border-border bg-popover text-popover-foreground shadow-md py-1"
        >
          {isLoading ? (
            <div className="px-3 py-2 text-[12px] text-muted-foreground">
              检索全谱中...
            </div>
          ) : results.length === 0 ? (
            <div className="px-3 py-2 text-[12px] text-muted-foreground">
              未找到匹配人物
            </div>
          ) : (
            results.map((person) => {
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
                  onClick={() => {
                    setIsOpen(false);
                    onSelectResult(person);
                  }}
                  className="w-full px-3 py-1.5 text-left text-[12px] hover:bg-accent flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="truncate font-medium text-foreground">
                    {name}
                    {person.generationWord ? `（${person.generationWord}字辈）` : ''}
                  </span>
                  <span className="shrink-0 text-[10.5px] text-muted-foreground">
                    {inWindow ? '定位' : '重定位'}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
