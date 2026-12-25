import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { resolveBookLayoutOptions } from '../domain/bookLayoutPresets';
import type {
  BookLayoutConfig,
  CatalogLineageNode,
  LineageSubTableConfig,
} from '../types';

export interface LineageSettingsModalProps {
  open: boolean;
  node: CatalogLineageNode | null;
  layoutConfig?: BookLayoutConfig;
  onClose: () => void;
  onSave: (
    updates: Pick<
      CatalogLineageNode,
      'indexConfig' | 'diaoxianConfig' | 'shixiConfig'
    >,
  ) => void;
}

export const LineageSettingsModal: React.FC<LineageSettingsModalProps> = ({
  open,
  node,
  layoutConfig,
  onClose,
  onSave,
}) => {
  const [indexCfg, setIndexCfg] = useState<LineageSubTableConfig>({
    enabled: true,
    inToc: true,
    tocTitle: '检索表',
  });
  const [diaoxianCfg, setDiaoxianCfg] = useState<LineageSubTableConfig>({
    enabled: true,
    inToc: true,
    tocTitle: '世系图',
  });
  const [shixiCfg, setShixiCfg] = useState<LineageSubTableConfig>({
    enabled: true,
    inToc: true,
    tocTitle: '世系表',
  });

  useEffect(() => {
    if (!open || !node) return;
    setIndexCfg({ ...node.indexConfig });
    setDiaoxianCfg({ ...node.diaoxianConfig });
    setShixiCfg({ ...node.shixiConfig });
  }, [open, node]);

  if (!open || !node) return null;

  const resolvedLayout = layoutConfig
    ? resolveBookLayoutOptions(layoutConfig)
    : null;
  const styleHasChart = resolvedLayout
    ? resolvedLayout.styleCapabilities.hasChart
    : true;
  const globalDiaoxianEnabled = resolvedLayout
    ? resolvedLayout.showDiaoxian
    : true;
  const globalShixiEnabled = resolvedLayout ? resolvedLayout.showShixi : true;

  const diaoxianBlockedReason = !styleHasChart
    ? `当前体例（${resolvedLayout?.styleCapabilities.label ?? '当前体例'}）不含世系图，仅输出世系表。`
    : !globalDiaoxianEnabled
      ? '当前版式已关闭「显示世系图」，请先在「版式设置 → 世系设置」中开启。'
      : null;

  const shixiBlockedReason = !globalShixiEnabled
    ? '当前版式已关闭「显示世系表」，请先在「版式设置 → 世系设置」中开启。'
    : null;

  const rows: Array<{
    key: 'diaoxian' | 'shixi';
    label: string;
    desc: string;
    cfg: LineageSubTableConfig;
    setCfg: React.Dispatch<React.SetStateAction<LineageSubTableConfig>>;
    blockedReason: string | null;
  }> = [
    {
      key: 'diaoxian',
      label: '世系图',
      desc: '以树状连线展示先祖与后裔的直系承传脉络。',
      cfg: diaoxianCfg,
      setCfg: setDiaoxianCfg,
      blockedReason: diaoxianBlockedReason,
    },
    {
      key: 'shixi',
      label: '世系表',
      desc: '按所选欧式/苏式/现代式版式排版输出完整世系与传记。',
      cfg: shixiCfg,
      setCfg: setShixiCfg,
      blockedReason: shixiBlockedReason,
    },
  ];

  return createPortal(
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div
        className="fixed inset-0 bg-black/45 backdrop-blur-xs"
        onClick={onClose}
      />
      <div className="relative z-10 w-full max-w-[540px] rounded-xl border border-border bg-card shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-border">
          <div className="min-w-0">
            <h3 className="text-[15px] font-semibold text-foreground truncate">
              世系详细设置 · {node.eyebrowTitle}
            </h3>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7 rounded-full"
            onClick={onClose}
          >
            <X size={15} />
          </Button>
        </div>

        <div className="p-5 space-y-3">
          <p className="text-[12px] text-muted-foreground leading-relaxed">
            检索表已统一归入整书「索引」段，可在左侧「索引 → 改样式」中统一设置；目录与左侧导航自动采用标准名称「世系图 / 世系表」。
          </p>
          {rows.map((r) => {
            const isBlocked = Boolean(r.blockedReason);
            return (
              <div
                key={r.key}
                className={`rounded-xl border border-border bg-background p-3.5 space-y-2 ${
                  isBlocked ? 'opacity-80' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <label
                    className={`flex items-center gap-2 text-[13px] font-semibold text-foreground ${
                      isBlocked ? 'cursor-not-allowed' : 'cursor-pointer'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={isBlocked}
                      checked={isBlocked ? false : r.cfg.enabled}
                      onChange={(e) =>
                        r.setCfg((prev) => ({
                          ...prev,
                          enabled: e.target.checked,
                        }))
                      }
                      className="accent-[var(--primary)]"
                    />
                    <span>生成 {r.label}</span>
                  </label>
                </div>
                <p className="text-[12px] text-muted-foreground">{r.desc}</p>
                {r.blockedReason && (
                  <p
                    role="status"
                    className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11.5px] text-amber-700 dark:text-amber-300"
                  >
                    {r.blockedReason}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        <div className="px-5 py-3 border-t border-border bg-[var(--surface-subtle)] flex justify-end gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            取消
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() =>
              onSave({
                indexConfig: { ...indexCfg, inToc: true, tocTitle: '检索表' },
                diaoxianConfig: {
                  ...diaoxianCfg,
                  inToc: true,
                  tocTitle: '世系图',
                },
                shixiConfig: { ...shixiCfg, inToc: true, tocTitle: '世系表' },
              })
            }
          >
            保存设置
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
};
