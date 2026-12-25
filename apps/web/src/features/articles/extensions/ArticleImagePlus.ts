import { ImageNodeView, ImagePlus, type ImagePlusOptions } from 'tiptap-image-plus';
import { articleAssetUrl } from '../api';

export const DEFAULT_VERTICAL_IMAGE_WIDTH_PCT = 70;
export const MIN_VERTICAL_IMAGE_WIDTH_PCT = 10;
export const MAX_VERTICAL_IMAGE_WIDTH_PCT = 90;

/**
 * Resolves the explicit CSS width expression for an image wrapper inside
 * `writing-mode: vertical-rl` prose so `.image-plus-wrapper` occupies only
 * its configured fraction of `--puwen-vertical-width` (10%–90%, default 70%)
 * rather than `tiptap-image-plus`'s default `width: 100%` (ADR-0185 Rev 2).
 */
export function resolveVerticalImageWidthCss(rawWidth: unknown): string {
  const raw = String(rawWidth ?? '').trim();
  if (!raw) {
    return `calc(var(--puwen-vertical-width, 497px) * ${DEFAULT_VERTICAL_IMAGE_WIDTH_PCT / 100})`;
  }
  const pctMatch = raw.match(/^(\d+(?:\.\d+)?)%$/);
  if (pctMatch) {
    const pct = Number(pctMatch[1]);
    if (Number.isFinite(pct) && pct > 0) {
      const clamped = Math.max(
        MIN_VERTICAL_IMAGE_WIDTH_PCT,
        Math.min(MAX_VERTICAL_IMAGE_WIDTH_PCT, pct),
      );
      return `calc(var(--puwen-vertical-width, 497px) * ${Number((clamped / 100).toFixed(4))})`;
    }
  }
  const pxMatch = raw.match(/^(\d+(?:\.\d+)?)(?:px)?$/i);
  if (pxMatch) {
    const px = Number(pxMatch[1]);
    if (Number.isFinite(px) && px > 0) {
      return `min(${Math.round(px)}px, calc(var(--puwen-vertical-width, 497px) * ${MAX_VERTICAL_IMAGE_WIDTH_PCT / 100}))`;
    }
  }
  return `calc(var(--puwen-vertical-width, 497px) * ${DEFAULT_VERTICAL_IMAGE_WIDTH_PCT / 100})`;
}

export interface ArticleImagePlusOptions extends ImagePlusOptions {
  /** Resolves the active projectId so `assetId` renders via authenticated project URL */
  getProjectId?: () => string;
}

/**
 * Extends `tiptap-image-plus` with authenticated `assetId` storage for Yunpu
 * genealogy articles (ADR-0064). Keeps ImagePlus drag-resize & alignment UX
 * while storing durable project asset keys for Word import/export & print.
 */
export const ArticleImagePlus = ImagePlus.extend<ArticleImagePlusOptions>({
  addOptions() {
    return {
      ...(this.parent?.() as ImagePlusOptions),
      getProjectId: () => '',
    };
  },

  addAttributes() {
    return {
      ...this.parent?.(),
      assetId: {
        default: '',
        parseHTML: (element) => {
          const explicit = element.getAttribute('data-asset-id');
          if (explicit) return explicit;
          const src = element.getAttribute('src') || '';
          if (src.startsWith('asset://')) return src.slice('asset://'.length);
          const match = src.match(/\/article-assets\/([^/?#]+)/);
          return match ? decodeURIComponent(match[1]) : '';
        },
        renderHTML: (attributes) =>
          attributes.assetId ? { 'data-asset-id': attributes.assetId } : {},
      },
      caption: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-caption') || '',
        renderHTML: (attributes) =>
          attributes.caption ? { 'data-caption': attributes.caption } : {},
      },
      width: {
        default: '',
        parseHTML: (element) => {
          const styleWidth = element.style?.width?.trim() || '';
          if (styleWidth) return styleWidth;
          const dataWidthPct = element.getAttribute('data-width-pct')?.trim() || '';
          if (dataWidthPct && /^\d+(?:\.\d+)?$/.test(dataWidthPct)) {
            return `${dataWidthPct}%`;
          }
          const attrWidth = element.getAttribute('width')?.trim() || '';
          if (attrWidth) {
            return /^\d+(?:\.\d+)?$/.test(attrWidth) ? `${attrWidth}px` : attrWidth;
          }
          return '';
        },
        renderHTML: (attributes) => {
          const raw = String(attributes.width ?? '').trim();
          if (!raw) return {};
          const cssWidth = /^\d+(?:\.\d+)?$/.test(raw) ? `${raw}px` : raw;
          const attrs: Record<string, string> = {
            width: raw,
            style: `width: ${cssWidth};`,
          };
          if (raw.endsWith('%')) {
            const n = Number(raw.slice(0, -1));
            if (Number.isFinite(n) && n > 0) {
              attrs['data-width-pct'] = String(Math.round(n));
            }
          }
          return attrs;
        },
      },
    };
  },

  addNodeView() {
    const getProjectId = this.options.getProjectId;
    return ({ node, editor, getPos }) => {
      const assetId = String(node.attrs.assetId ?? '').trim();
      const rawSrc = String(node.attrs.src ?? '').trim();
      const projectId = getProjectId?.() || '';

      const resolvedSrc =
        assetId && projectId
          ? articleAssetUrl(projectId, assetId)
          : rawSrc;

      const hydratedNode =
        resolvedSrc && resolvedSrc !== rawSrc
          ? node.type.create(
              { ...node.attrs, src: resolvedSrc },
              node.content,
              node.marks,
            )
          : node;

      const context = {
        node: hydratedNode,
        editor,
        options: this.options,
        view: editor.view,
        getPos: typeof getPos === 'function' ? getPos : () => undefined,
      };
      const nodeView = new ImageNodeView(context, this.options.inline);
      const initialized = nodeView.initialize();
      const syncVerticalWidthVar = (widthVal: unknown) => {
        if (initialized.dom instanceof HTMLElement) {
          initialized.dom.style.setProperty(
            '--puwen-img-width',
            resolveVerticalImageWidthCss(widthVal),
          );
        }
      };
      syncVerticalWidthVar(hydratedNode.attrs.width);
      const originalUpdate = initialized.update;
      return {
        ...initialized,
        update: (updatedNode, decorations, innerDecorations) => {
          const ok = originalUpdate
            ? originalUpdate.call(
                initialized,
                updatedNode,
                decorations,
                innerDecorations,
              )
            : true;
          if (ok) {
            syncVerticalWidthVar(updatedNode.attrs.width);
          }
          return ok;
        },
      };
    };
  },
});
