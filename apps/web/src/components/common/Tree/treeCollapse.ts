import { setProperty } from './utilities';
import type { TreeItem } from './types';

/**
 * 折叠派发：父组件传入 onCollapse 时由父拥有折叠真相源，
 * 不再经 onItemsChange 回写整棵树（避免派生树被 extract 污染）。
 */
export function applyTreeCollapse(
  id: string,
  options: {
    collapsible?: boolean;
    onCollapse?: (id: string) => void;
    items: TreeItem[];
    onItemsChange: (items: TreeItem[]) => void;
  },
): void {
  if (!options.collapsible) return;
  if (options.onCollapse) {
    options.onCollapse(String(id));
    return;
  }
  options.onItemsChange(
    setProperty(options.items, id, 'collapsed', (value) => !value),
  );
}
