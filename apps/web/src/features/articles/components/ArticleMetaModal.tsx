import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronUp, Pencil, ScrollText, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ARTICLE_TEMPLATES } from '../domain/articleTemplates';
import type { ArticleMetaInput } from '../types';

const PRIMARY_TEMPLATE_IDS = [
  'preface',
  'rules',
  'origin',
  'motto',
  'biography',
  'blank',
] as const;

export interface ArticleMetaModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialValue?: Partial<ArticleMetaInput>;
  onClose: () => void;
  onSubmit: (values: ArticleMetaInput) => void;
}

export const ArticleMetaModal: React.FC<ArticleMetaModalProps> = ({
  open,
  mode,
  initialValue,
  onClose,
  onSubmit,
}) => {
  const [title, setTitle] = useState('');
  const [titleError, setTitleError] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('preface');
  const [autoFilledTitle, setAutoFilledTitle] = useState<string>('');
  const [showMoreTemplates, setShowMoreTemplates] = useState(false);

  const primaryTemplates = useMemo(() => {
    const map = new Map(ARTICLE_TEMPLATES.map((t) => [t.id, t]));
    return PRIMARY_TEMPLATE_IDS.map((id) => map.get(id)).filter(
      (t): t is (typeof ARTICLE_TEMPLATES)[number] => Boolean(t),
    );
  }, []);

  const moreTemplates = useMemo(() => {
    const primarySet = new Set<string>(PRIMARY_TEMPLATE_IDS);
    return ARTICLE_TEMPLATES.filter((t) => !primarySet.has(t.id));
  }, []);

  const selectedTemplate = useMemo(
    () =>
      ARTICLE_TEMPLATES.find((t) => t.id === selectedTemplateId) ??
      ARTICLE_TEMPLATES[0],
    [selectedTemplateId],
  );

  useEffect(() => {
    if (!open) return;
    setTitleError('');
    setShowMoreTemplates(false);
    const defaultTplId = initialValue?.templateId ?? 'preface';
    setSelectedTemplateId(defaultTplId);
    const initialTitle = initialValue?.title ?? '';
    setTitle(initialTitle);
    setAutoFilledTitle('');
  }, [open, initialValue]);

  useEffect(() => {
    if (!open) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [open, onClose]);

  if (!open) return null;

  const handleSelectTemplate = (templateId: string) => {
    setSelectedTemplateId(templateId);
    const tpl = ARTICLE_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    const shouldAutoFill =
      !title.trim() || (autoFilledTitle !== '' && title === autoFilledTitle);
    if (shouldAutoFill) {
      if (tpl.id === 'blank') {
        setTitle('');
        setAutoFilledTitle('');
      } else {
        setTitle(tpl.name);
        setAutoFilledTitle(tpl.name);
      }
      if (titleError) setTitleError('');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setTitleError('请输入谱文标题');
      return;
    }
    onSubmit({
      title: trimmed,
      ...(mode === 'create'
        ? {
            templateId: selectedTemplate?.id ?? 'blank',
            docType: selectedTemplate?.docType ?? 'custom',
            subtitle:
              selectedTemplate?.defaultSubtitle || initialValue?.subtitle || '',
          }
        : {}),
    });
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="articleMetaModalTitle"
    >
      <div
        className="fixed inset-0 bg-black/45 backdrop-blur-xs"
        onClick={onClose}
      />
      <div
        className={`relative z-10 w-full ${
          mode === 'create' ? 'max-w-[520px]' : 'max-w-[420px]'
        } rounded-xl border border-border bg-card shadow-xl overflow-hidden`}
      >
        <div className="px-5 py-4 border-b border-border flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
              {mode === 'create' ? (
                <ScrollText size={16} />
              ) : (
                <Pencil size={15} />
              )}
            </div>
            <h2
              id="articleMetaModalTitle"
              className="text-[15px] font-semibold text-foreground"
            >
              {mode === 'create' ? '新建谱文' : '重命名谱文'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭弹窗"
            className="w-7 h-7 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted flex items-center justify-center transition-colors cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {mode === 'create' && (
            <div className="space-y-2" data-testid="article-template-picker">
              <Label className="text-[13px]">选择起稿模板</Label>
              <div className="grid grid-cols-2 gap-2">
                {primaryTemplates.map((tpl) => {
                  const active = selectedTemplateId === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      data-testid={`article-template-option-${tpl.id}`}
                      onClick={() => handleSelectTemplate(tpl.id)}
                      className={`text-left rounded-lg border px-3 py-2 transition-colors cursor-pointer ${
                        active
                          ? 'border-primary bg-primary/5 text-foreground'
                          : 'border-border bg-background hover:bg-muted/60 text-foreground'
                      }`}
                    >
                      <div className="text-[13px] font-medium truncate">
                        {tpl.name}
                      </div>
                      <div className="text-[12px] text-muted-foreground line-clamp-1 mt-0.5">
                        {tpl.description}
                      </div>
                    </button>
                  );
                })}
              </div>

              {moreTemplates.length > 0 && (
                <div className="space-y-2">
                  <button
                    type="button"
                    data-testid="article-more-templates-toggle"
                    onClick={() => setShowMoreTemplates((prev) => !prev)}
                    className="inline-flex items-center gap-1 text-[12px] text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                  >
                    {showMoreTemplates ? (
                      <ChevronUp size={13} />
                    ) : (
                      <ChevronDown size={13} />
                    )}
                    {showMoreTemplates
                      ? '收起更多专业模板'
                      : `更多专业模板（${moreTemplates.length} 套）`}
                  </button>

                  {showMoreTemplates && (
                    <div className="grid grid-cols-2 gap-2 max-h-44 overflow-y-auto pr-0.5">
                      {moreTemplates.map((tpl) => {
                        const active = selectedTemplateId === tpl.id;
                        return (
                          <button
                            key={tpl.id}
                            type="button"
                            data-testid={`article-template-option-${tpl.id}`}
                            onClick={() => handleSelectTemplate(tpl.id)}
                            className={`text-left rounded-lg border px-3 py-2 transition-colors cursor-pointer ${
                              active
                                ? 'border-primary bg-primary/5 text-foreground'
                                : 'border-border bg-background hover:bg-muted/60 text-foreground'
                            }`}
                          >
                            <div className="text-[13px] font-medium truncate">
                              {tpl.name}
                            </div>
                            <div className="text-[12px] text-muted-foreground line-clamp-1 mt-0.5">
                              {tpl.description}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="articleTitleInput" className="text-[13px]">
              谱文标题
            </Label>
            <Input
              id="articleTitleInput"
              value={title}
              placeholder={
                mode === 'create' ? '例如：重修谱序、修谱凡例' : undefined
              }
              onChange={(e) => {
                setTitle(e.target.value);
                if (autoFilledTitle) setAutoFilledTitle('');
                if (titleError) setTitleError('');
              }}
              autoFocus={mode === 'edit'}
              maxLength={100}
            />
            {titleError && (
              <p className="text-[12px] text-destructive">{titleError}</p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              取消
            </Button>
            <Button type="submit" size="sm">
              {mode === 'create' ? '创建' : '保存'}
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
};
