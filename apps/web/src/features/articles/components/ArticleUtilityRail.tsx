import React, { useMemo, useRef, useState } from 'react';
import {
  ChevronRight,
  FilePlus2,
  Files,
  Image as ImageIcon,
  LayoutTemplate,
  Loader2,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { articleAssetUrl } from '../api';
import {
  ARTICLE_TEMPLATES,
  type ArticleTemplate,
} from '../domain/articleTemplates';
import type {
  ArticlePageSummary,
  ProjectAssetItem,
} from '../domain/articlePagination';

export type UtilityRailTab = 'pages' | 'templates' | 'assets';

export interface ArticleUtilityRailProps {
  projectId: string;
  articleTitle: string;
  pages: ArticlePageSummary[];
  activePage: number;
  assets: ProjectAssetItem[];
  isPreview: boolean;
  uploadingAsset: boolean;
  onSelectPage: (page: ArticlePageSummary) => void;
  onInsertPageBreak: () => void;
  onApplyTemplate: (template: ArticleTemplate) => void;
  onUploadAsset: (file: File) => void;
  onInsertAsset: (asset: ProjectAssetItem) => void;
  onRemoveAsset: (assetId: string) => void;
}

const RAIL_TABS: Array<{
  id: UtilityRailTab;
  label: string;
  icon: React.FC<{ size?: number; className?: string }>;
}> = [
  { id: 'pages', label: '页面', icon: Files },
  { id: 'templates', label: '模板', icon: LayoutTemplate },
  { id: 'assets', label: '素材', icon: ImageIcon },
];

export const ArticleUtilityRail: React.FC<ArticleUtilityRailProps> = ({
  projectId,
  articleTitle,
  pages,
  activePage,
  assets,
  isPreview,
  uploadingAsset,
  onSelectPage,
  onInsertPageBreak,
  onApplyTemplate,
  onUploadAsset,
  onInsertAsset,
  onRemoveAsset,
}) => {
  const [activeTab, setActiveTab] = useState<UtilityRailTab>('pages');
  const [drawerOpen, setDrawerOpen] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const templates = useMemo(
    () => ARTICLE_TEMPLATES.filter((t) => t.id !== 'blank'),
    [],
  );

  const handleRailClick = (tab: UtilityRailTab) => {
    if (drawerOpen && activeTab === tab) {
      setDrawerOpen(false);
      return;
    }
    setActiveTab(tab);
    setDrawerOpen(true);
  };

  return (
    <aside
      data-no-print="true"
      aria-label="谱文功能坞"
      className="flex shrink-0 border-l border-border bg-background select-none"
    >
      {/* Collapsible Content Drawer */}
      {drawerOpen && (
        <div className="w-[236px] flex flex-col min-h-0 border-r border-border bg-background">
          {/* Drawer Header */}
          <div className="h-10 px-3 border-b border-border flex items-center justify-between shrink-0">
            <span className="text-[12px] font-semibold text-foreground">
              {activeTab === 'pages' && `页面 (${pages.length})`}
              {activeTab === 'templates' && '谱文模板'}
              {activeTab === 'assets' && `图片素材 (${assets.length})`}
            </span>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              title="收起面板"
              aria-label="收起面板"
              className="w-6 h-6 rounded hover:bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronRight size={14} />
            </button>
          </div>

          {/* Tab 1: Pages */}
          {activeTab === 'pages' && (
            <div className="flex-1 min-h-0 flex flex-col">
              <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
                {pages.map((page) => {
                  const isActive = page.pageNumber === activePage;
                  return (
                    <button
                      key={page.pageNumber}
                      type="button"
                      onClick={() => onSelectPage(page)}
                      className={`w-full text-left group cursor-pointer rounded-lg p-2 transition-all border ${
                        isActive
                          ? 'border-primary bg-primary/[0.06] ring-1 ring-primary/20'
                          : 'border-border/80 bg-[var(--surface-subtle)]/50 hover:border-[var(--border-strong)] hover:bg-muted/50'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1.5 px-0.5">
                        <span
                          className={`text-[11px] font-medium tabular-nums ${
                            isActive ? 'text-primary' : 'text-muted-foreground'
                          }`}
                        >
                          第 {page.pageNumber} 页
                        </span>
                        <span className="text-[10px] text-muted-foreground tabular-nums">
                          {page.startsWithExplicitBreak
                            ? '手动分页'
                            : `${page.charCount} 字`}
                        </span>
                      </div>

                      {/* Mini A4 Page Thumbnail */}
                      <div className="w-full aspect-[210/270] rounded-[3px] bg-card border border-border/80 shadow-[0_1px_3px_rgba(0,0,0,0.06)] p-2.5 overflow-hidden flex flex-col">
                        {page.pageNumber === 1 && (
                          <div className="text-[9px] font-bold text-foreground/85 text-center truncate pb-1 mb-1 border-b border-border/50">
                            {articleTitle || '无标题谱文'}
                          </div>
                        )}
                        {page.previewLines.length > 0 ? (
                          <div className="space-y-1 text-[8px] leading-[1.45] text-muted-foreground/90 overflow-hidden">
                            {page.previewLines.map((line, i) => (
                              <p key={i} className="truncate">
                                {line}
                              </p>
                            ))}
                          </div>
                        ) : (
                          <div className="flex-1 flex items-center justify-center text-[9px] text-muted-foreground/45">
                            空白页
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {!isPreview && (
                <div className="p-2.5 border-t border-border shrink-0">
                  <button
                    type="button"
                    onClick={onInsertPageBreak}
                    className="w-full h-8 rounded-md border border-border bg-background hover:bg-muted text-[12px] font-medium text-foreground flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <FilePlus2 size={13} className="text-primary" />
                    <span>插入分页符</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Tab 2: Templates */}
          {activeTab === 'templates' && (
            <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2">
              <p className="text-[11px] text-muted-foreground leading-relaxed px-0.5 pb-1">
                点击一键套用传统谱文范文框架，自动填入当前谱文。
              </p>
              {templates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  disabled={isPreview}
                  onClick={() => onApplyTemplate(tpl)}
                  className="w-full text-left rounded-lg border border-border bg-card hover:border-primary/60 hover:bg-primary/[0.03] disabled:opacity-50 disabled:cursor-not-allowed p-2.5 transition-all cursor-pointer group"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold text-foreground group-hover:text-primary transition-colors truncate">
                      {tpl.name}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground shrink-0">
                      套用
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground line-clamp-2 leading-relaxed">
                    {tpl.description}
                  </p>
                </button>
              ))}
            </div>
          )}

          {/* Tab 3: Assets */}
          {activeTab === 'assets' && (
            <div className="flex-1 min-h-0 flex flex-col">
              <div className="p-2.5 border-b border-border shrink-0">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onUploadAsset(file);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={isPreview || uploadingAsset}
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full h-8 rounded-md bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-50 text-[12px] font-medium flex items-center justify-center gap-1.5 transition-opacity cursor-pointer"
                >
                  {uploadingAsset ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Upload size={13} />
                  )}
                  <span>{uploadingAsset ? '上传中…' : '上传图片素材'}</span>
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto p-2.5">
                {assets.length === 0 ? (
                  <div className="h-full min-h-[180px] flex flex-col items-center justify-center text-center px-3 text-muted-foreground">
                    <ImageIcon size={22} className="opacity-35 mb-2" />
                    <p className="text-[12px]">暂无图片素材</p>
                    <p className="text-[11px] opacity-75 mt-1">
                      上传祠堂、碑刻、老照片后可一键插入正文
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {assets.map((asset) => (
                      <div
                        key={asset.assetId}
                        className="group relative rounded-md border border-border bg-card overflow-hidden flex flex-col"
                      >
                        <button
                          type="button"
                          disabled={isPreview}
                          onClick={() => onInsertAsset(asset)}
                          title={`插入「${asset.name}」到光标处`}
                          className="relative aspect-square w-full bg-muted/40 overflow-hidden cursor-pointer disabled:cursor-not-allowed"
                        >
                          <img
                            src={articleAssetUrl(projectId, asset.assetId)}
                            alt={asset.name}
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform"
                            loading="lazy"
                          />
                          {!isPreview && (
                            <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-[11px] font-medium gap-1">
                              <Plus size={12} />
                              插入
                            </span>
                          )}
                        </button>
                        <div className="px-1.5 py-1 flex items-center justify-between gap-1 bg-card border-t border-border/60">
                          <span className="text-[10px] text-muted-foreground truncate">
                            {asset.name}
                          </span>
                          <button
                            type="button"
                            onClick={() => onRemoveAsset(asset.assetId)}
                            title="从素材库移除"
                            aria-label="从素材库移除"
                            className="text-muted-foreground/70 hover:text-destructive transition-colors cursor-pointer shrink-0"
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Rightmost Compact Vertical Icon Rail */}
      <div className="w-[52px] flex flex-col items-center py-2.5 gap-1.5 bg-[var(--surface-subtle)]/40 shrink-0">
        {RAIL_TABS.map(({ id, label, icon: Icon }) => {
          const isActive = drawerOpen && activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleRailClick(id)}
              aria-pressed={isActive}
              title={label}
              className={`w-10 py-2 rounded-lg flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                isActive
                  ? 'bg-primary/12 text-primary font-semibold'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted/70'
              }`}
            >
              <Icon size={17} />
              <span className="text-[10px] leading-none">{label}</span>
            </button>
          );
        })}
      </div>
    </aside>
  );
};
