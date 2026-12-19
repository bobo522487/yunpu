import { ImageNodeView, ImagePlus, type ImagePlusOptions } from 'tiptap-image-plus';
import { articleAssetUrl } from '../api';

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
        parseHTML: (element) =>
          element.getAttribute('data-caption') ||
          element.getAttribute('alt') ||
          '',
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
      return nodeView.initialize();
    };
  },
});
