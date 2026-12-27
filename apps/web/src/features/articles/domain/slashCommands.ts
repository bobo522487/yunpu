import type { Editor } from '@tiptap/core';
import { applyBlockStyle } from './articleFormatting';

export type SlashCommandGroup = '标题' | '列表' | '谱文块';

export type SlashCommandIconKey =
  | 'paragraph'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'bulletList'
  | 'orderedList'
  | 'taskList'
  | 'codeBlock'
  | 'blockquote'
  | 'table'
  | 'image'
  | 'divider'
  | 'interlinear'
  | 'footnote'
  | 'mention';

export interface SlashCommandContext {
  onOpenImageLibrary?: () => void;
}

export interface SlashCommandItem {
  id: string;
  group: SlashCommandGroup;
  title: string;
  icon: SlashCommandIconKey;
  shortcut?: string;
  keywords: string[];
  run: (editor: Editor, ctx?: SlashCommandContext) => void;
}

export const SLASH_COMMANDS: SlashCommandItem[] = [
  {
    id: 'paragraph',
    group: '标题',
    title: '正文',
    icon: 'paragraph',
    keywords: ['正文', '段落', 'p', 'text', 'paragraph'],
    run: (editor) => {
      applyBlockStyle(editor, 'p');
    },
  },
  {
    id: 'heading1',
    group: '标题',
    title: '一级标题',
    icon: 'h1',
    shortcut: 'Ctrl+Alt+1',
    keywords: ['标题', '一级', 'h1', 'heading1'],
    run: (editor) => {
      applyBlockStyle(editor, 'h1');
    },
  },
  {
    id: 'heading',
    group: '标题',
    title: '二级标题',
    icon: 'h2',
    shortcut: 'Ctrl+Alt+2',
    keywords: ['标题', '二级', 'h2', 'heading'],
    run: (editor) => {
      applyBlockStyle(editor, 'h2');
    },
  },
  {
    id: 'heading3',
    group: '标题',
    title: '三级标题',
    icon: 'h3',
    shortcut: 'Ctrl+Alt+3',
    keywords: ['标题', '三级', 'h3', 'heading3'],
    run: (editor) => {
      applyBlockStyle(editor, 'h3');
    },
  },
  {
    id: 'bulletList',
    group: '列表',
    title: '无序列表',
    icon: 'bulletList',
    shortcut: 'Ctrl+Shift+8',
    keywords: ['无序', '列表', 'bullet', 'ul', 'list'],
    run: (editor) => {
      editor.chain().focus().toggleBulletList().run();
    },
  },
  {
    id: 'orderedList',
    group: '列表',
    title: '有序列表',
    icon: 'orderedList',
    shortcut: 'Ctrl+Shift+7',
    keywords: ['有序', '编号', '列表', 'ordered', 'ol', 'number'],
    run: (editor) => {
      editor.chain().focus().toggleOrderedList().run();
    },
  },
  {
    id: 'taskList',
    group: '列表',
    title: '任务列表',
    icon: 'taskList',
    shortcut: 'Ctrl+Shift+9',
    keywords: ['任务', '清单', '待办', 'todo', 'task', 'check'],
    run: (editor) => {
      editor.chain().focus().toggleTaskList().run();
    },
  },
  {
    id: 'codeBlock',
    group: '谱文块',
    title: '代码块',
    icon: 'codeBlock',
    shortcut: 'Ctrl+Alt+C',
    keywords: ['代码', '代码块', 'code', 'pre'],
    run: (editor) => {
      editor.chain().focus().toggleCodeBlock().run();
    },
  },
  {
    id: 'blockquote',
    group: '谱文块',
    title: '引用块',
    icon: 'blockquote',
    shortcut: 'Ctrl+Shift+B',
    keywords: ['引言', '引用', 'quote', 'blockquote'],
    run: (editor) => {
      editor.chain().focus().toggleBlockquote().run();
    },
  },
  {
    id: 'table',
    group: '谱文块',
    title: '表格',
    icon: 'table',
    keywords: ['表', 'table'],
    run: (editor) => {
      editor
        .chain()
        .focus()
        .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
        .run();
    },
  },
  {
    id: 'imageLibrary',
    group: '谱文块',
    title: '谱文图片库',
    icon: 'image',
    keywords: ['图片', '插图', '照片', 'image', 'photo'],
    run: (_editor, ctx) => {
      ctx?.onOpenImageLibrary?.();
    },
  },
  {
    id: 'divider',
    group: '谱文块',
    title: '分割线',
    icon: 'divider',
    keywords: ['分割', '横线', 'hr', 'divider'],
    run: (editor) => {
      editor.chain().focus().setHorizontalRule().run();
    },
  },
  {
    id: 'interlinear',
    group: '谱文块',
    title: '双行夹注',
    icon: 'interlinear',
    keywords: ['夹注', '待考', '编按', 'annotation'],
    run: (editor) => {
      editor
        .chain()
        .focus()
        .insertContent({
          type: 'inlineAnnotation',
          attrs: { mode: 'interlinear', noteText: '待考' },
        })
        .run();
    },
  },
  {
    id: 'footnote',
    group: '谱文块',
    title: '脚注',
    icon: 'footnote',
    keywords: ['注', '考注', 'footnote'],
    run: (editor) => {
      editor
        .chain()
        .focus()
        .insertContent({
          type: 'inlineAnnotation',
          attrs: { mode: 'footnote', noteText: '' },
        })
        .run();
    },
  },
  {
    id: 'personMention',
    group: '谱文块',
    title: '提及族人',
    icon: 'mention',
    shortcut: '@',
    keywords: ['族人', '人物', '提及', 'mention', '@'],
    run: (editor) => {
      editor.chain().focus().insertContent('@').run();
    },
  },
];

export function filterSlashCommands(query: string): SlashCommandItem[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return SLASH_COMMANDS;
  return SLASH_COMMANDS.filter(
    (item) =>
      item.title.toLowerCase().includes(needle) ||
      item.group.toLowerCase().includes(needle) ||
      item.keywords.some((word) => word.toLowerCase().includes(needle)),
  );
}