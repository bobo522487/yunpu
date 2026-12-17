import React, { useEffect, useRef, useState } from 'react';
import { BookTemplate, ChevronDown, Plus } from 'lucide-react';
import {
  BOOK_VOLUME_PRESETS,
  type BookVolumePresetId,
} from '../domain/bookCatalog';

export interface CatalogVolumeBarProps {
  volumeCount: number;
  onAddVolume: () => void;
  onSelectPreset: (presetId: BookVolumePresetId) => void;
}

/**
 * 分卷目录工具栏（ADR-0106）：提供「套用模板」与「新增卷」操作。
 */
export const CatalogVolumeBar: React.FC<CatalogVolumeBarProps> = ({
  volumeCount,
  onAddVolume,
  onSelectPreset,
}) => {
  const [presetMenuOpen, setPresetMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!presetMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setPresetMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPresetMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [presetMenuOpen]);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
      <div className="flex items-center gap-2">
        <span className="text-[13px] font-semibold text-foreground">
          分卷目录
        </span>
        <span className="text-[12px] text-muted-foreground tabular-nums">
          {volumeCount} 卷
        </span>
      </div>

      <div className="flex items-center gap-2">
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setPresetMenuOpen((v) => !v)}
            aria-expanded={presetMenuOpen}
            className="yp-touch-target inline-flex items-center gap-1 h-7 px-2.5 rounded-md border border-border/80 bg-card text-[12px] font-medium text-foreground hover:border-primary/45 hover:text-primary transition-colors cursor-pointer"
          >
            <BookTemplate size={13} />
            <span>套用模板</span>
            <ChevronDown size={12} />
          </button>

          {presetMenuOpen && (
            <div className="absolute right-0 mt-1 w-52 rounded-lg border border-border bg-card shadow-md py-1 z-30">
              {BOOK_VOLUME_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setPresetMenuOpen(false);
                    onSelectPreset(preset.id);
                  }}
                  className="w-full px-3 py-2 text-left text-[12px] text-foreground hover:bg-[var(--surface-hover)] flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="font-medium">{preset.name}</span>
                  <span className="text-muted-foreground tabular-nums">
                    {preset.volumes.length} 卷
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onAddVolume}
          className="yp-touch-target inline-flex items-center gap-1 h-7 px-2.5 rounded-md border border-border/80 bg-card text-[12px] font-medium text-foreground hover:border-primary/45 hover:text-primary transition-colors cursor-pointer"
        >
          <Plus size={13} />
          <span>新增卷</span>
        </button>
      </div>
    </div>
  );
};
