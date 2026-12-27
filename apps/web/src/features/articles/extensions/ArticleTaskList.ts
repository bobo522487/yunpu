import { mergeAttributes, Node } from '@tiptap/core';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    taskList: {
      toggleTaskList: () => ReturnType;
    };
  }
}

/**
 * 轻量原生 TipTap 任务列表容器节点（兼容官方 taskList schema）
 */
export const ArticleTaskList = Node.create({
  name: 'taskList',
  group: 'block list',
  content: 'taskItem+',

  parseHTML() {
    return [{ tag: 'ul[data-type="taskList"]', priority: 51 }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'ul',
      mergeAttributes(HTMLAttributes, { 'data-type': 'taskList' }),
      0,
    ];
  },

  addCommands() {
    return {
      toggleTaskList:
        () =>
        ({ commands }) =>
          commands.toggleList(this.name, 'taskItem'),
    };
  },

  addKeyboardShortcuts() {
    return {
      'Mod-Shift-9': () => this.editor.commands.toggleTaskList(),
    };
  },
});

/**
 * 轻量原生 TipTap 任务项节点（支持点击勾选与 Enter / Tab / Shift-Tab 列表操作）
 */
export const ArticleTaskItem = Node.create({
  name: 'taskItem',
  content: 'paragraph block*',
  defining: true,

  addAttributes() {
    return {
      checked: {
        default: false,
        keepOnSplit: false,
        parseHTML: (element) => element.getAttribute('data-checked') === 'true',
        renderHTML: (attributes) => ({
          'data-checked': attributes.checked ? 'true' : 'false',
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'li[data-type="taskItem"]', priority: 51 }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'li',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'taskItem',
        'data-checked': node.attrs.checked ? 'true' : 'false',
      }),
      [
        'label',
        { contenteditable: 'false' },
        [
          'input',
          {
            type: 'checkbox',
            ...(node.attrs.checked ? { checked: 'checked' } : {}),
          },
        ],
      ],
      ['div', 0],
    ];
  },

  addNodeView() {
    return ({ node, editor, getPos }) => {
      const listItem = document.createElement('li');
      listItem.dataset.type = 'taskItem';
      listItem.dataset.checked = node.attrs.checked ? 'true' : 'false';

      const checkboxWrapper = document.createElement('label');
      checkboxWrapper.contentEditable = 'false';

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = Boolean(node.attrs.checked);
      checkbox.setAttribute('aria-label', '完成任务项');

      checkbox.addEventListener('change', (event) => {
        if (!editor.isEditable) {
          checkbox.checked = Boolean(node.attrs.checked);
          return;
        }
        const checked = (event.target as HTMLInputElement).checked;
        if (typeof getPos === 'function') {
          const pos = getPos();
          if (typeof pos === 'number') {
            const tr = editor.state.tr.setNodeMarkup(pos, undefined, {
              ...node.attrs,
              checked,
            });
            editor.view.dispatch(tr);
          }
        }
      });

      checkboxWrapper.append(checkbox);

      const content = document.createElement('div');
      listItem.append(checkboxWrapper, content);

      return {
        dom: listItem,
        contentDOM: content,
        update: (updatedNode) => {
          if (updatedNode.type !== this.type) {
            return false;
          }
          node = updatedNode;
          listItem.dataset.checked = updatedNode.attrs.checked
            ? 'true'
            : 'false';
          checkbox.checked = Boolean(updatedNode.attrs.checked);
          return true;
        },
      };
    };
  },

  addKeyboardShortcuts() {
    return {
      Enter: () => this.editor.commands.splitListItem(this.name),
      'Shift-Tab': () => this.editor.commands.liftListItem(this.name),
      Tab: () => this.editor.commands.sinkListItem(this.name),
    };
  },
});
