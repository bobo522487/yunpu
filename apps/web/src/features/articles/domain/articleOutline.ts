import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

export interface ArticleOutlineItem {
  id: string;
  index: number;
  pos: number;
  level: 1 | 2 | 3;
  text: string;
}

/**
 * Extracts H1–H3 headings with their exact ProseMirror document positions
 * for the standalone article editor's left Document Outline sidebar.
 */
export function extractEditorOutline(
  doc: ProseMirrorNode | null | undefined,
): ArticleOutlineItem[] {
  if (!doc) return [];
  const items: ArticleOutlineItem[] = [];
  let index = 0;

  doc.descendants((node, pos) => {
    if (node.type.name !== 'heading') return true;
    const rawLevel = Number(node.attrs?.level);
    if (rawLevel !== 1 && rawLevel !== 2 && rawLevel !== 3) return false;
    const text = node.textContent.replace(/\s+/g, ' ').trim();
    items.push({
      id: `heading-${index}-${pos}`,
      index,
      pos,
      level: rawLevel,
      text: text || '无标题',
    });
    index += 1;
    return false;
  });

  return items;
}
