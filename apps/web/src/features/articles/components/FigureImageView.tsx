import type { CSSProperties } from 'react';
import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import {
  DEFAULT_VERTICAL_IMAGE_WIDTH_PCT,
  MAX_VERTICAL_IMAGE_WIDTH_PCT,
  MIN_VERTICAL_IMAGE_WIDTH_PCT,
} from '../extensions/ArticleImagePlus';
import { useProjectId } from '../../../hooks/useProjectId';
import { articleAssetUrl } from '../api';

export function FigureImageView({ node }: NodeViewProps) {
  const projectId = useProjectId();
  const assetId = String(node.attrs.assetId ?? '');
  const caption = String(node.attrs.caption ?? '');
  const widthPct = Number(node.attrs.widthPct ?? 80);
  const align = String(node.attrs.align ?? 'center');

  const src = assetId ? articleAssetUrl(projectId ?? '', assetId) : null;

  const justify =
    align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center';

  return (
    <NodeViewWrapper
      as="figure"
      className="puwen-figure"
      data-asset-id={assetId || undefined}
      data-caption={caption || undefined}
      data-width-pct={String(widthPct)}
      data-align={align}
      style={
        {
          display: 'flex',
          flexDirection: 'column',
          alignItems: justify,
          '--puwen-img-width': `calc(var(--puwen-vertical-width, 497px) * ${
            Math.max(
              MIN_VERTICAL_IMAGE_WIDTH_PCT,
              Math.min(
                MAX_VERTICAL_IMAGE_WIDTH_PCT,
                Number.isFinite(widthPct) && widthPct > 0
                  ? widthPct
                  : DEFAULT_VERTICAL_IMAGE_WIDTH_PCT,
              ),
            ) / 100
          })`,
        } as CSSProperties
      }
    >
      {src ? (
        <img
          src={src}
          alt={caption}
          data-asset-id={assetId}
          style={{ width: `${widthPct}%`, maxWidth: '100%' }}
        />
      ) : (
        <div
          aria-hidden
          className="puwen-figure-placeholder"
          style={{
            width: `${widthPct}%`,
            maxWidth: '100%',
            minHeight: 120,
            background: 'var(--muted)',
          }}
        />
      )}
      {caption ? <figcaption>{caption}</figcaption> : null}
    </NodeViewWrapper>
  );
}
