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
