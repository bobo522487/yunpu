import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { Editor } from '@tiptap/react';
import { toast } from 'sonner';
import {
  CheckSquare,
  Clipboard,
  ClipboardType,
  Columns3,
  Copy,
  RemoveFormatting,
  Rows3,
  Scissors,
  Trash2,
} from 'lucide-react';
import { clampContextMenuPosition } from '../domain/articleFormatting';

export interface ArticleContextMenuState {
  x: number;
  y: number;
}

export interface ArticleContextMenuProps {
  editor: Editor | null;
  isPreview: boolean;
  position: ArticleContextMenuState | null;
  onClose: () => void;
}

const MenuItem: React.FC<{
  icon: React.ReactNode;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  destructive?: boolean;
  onClick: () => void;
}> = ({ icon, label, shortcut, disabled, destructive, onClick }) => (
  <button
    type="button"
    disabled={disabled}
    onMouseDown={(e) => e.preventDefault()}
    onClick={onClick}
    className={`w-full px-3 py-1.5 text-[12px] flex items-center justify-between gap-4 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
      destructive
        ? 'text-destructive hover:bg-destructive/10'
        : 'text-foreground hover:bg-muted'
    }`}
  >
    <span className="flex items-center gap-2 min-w-0">
      <span className="w-3.5 h-3.5 flex items-center justify-center shrink-0 opacity-80">
        {icon}
      </span>
      <span className="truncate">{label}</span>
    </span>
    {shortcut && (
      <span className="text-[10px] font-mono text-muted-foreground shrink-0">
        {shortcut}
      </span>
    )}
  </button>
);

export const ArticleContextMenu: React.FC<ArticleContextMenuProps> = ({
  editor,
  isPreview,
  position,
  onClose,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!position) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const handleScroll = () => onClose();

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [position, onClose]);

  if (!position || !editor) return null;

  const { from, to, empty } = editor.state.selection;
  const selectedText = empty ? '' : editor.state.doc.textBetween(from, to, '\n');
  const isInTable = !isPreview && editor.isActive('table');

  const estimatedHeight = isPreview ? 84 : isInTable ? 410 : 220;
  const clamped = clampContextMenuPosition({
    x: position.x,
    y: position.y,
    menuWidth: 204,
    menuHeight: estimatedHeight,
    viewportWidth: typeof window !== 'undefined' ? window.innerWidth : 1280,
    viewportHeight: typeof window !== 'undefined' ? window.innerHeight : 800,
  });

  const writeClipboard = async (text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      document.execCommand('copy');
    }
  };

  const handleCopy = async () => {
    await writeClipboard(selectedText);
    onClose();
  };

  const handleCut = async () => {
    if (empty || isPreview) return;
    await writeClipboard(selectedText);
    editor.chain().focus().deleteSelection().run();
    onClose();
  };

  const handlePaste = async (plainOnly: boolean) => {
    if (isPreview) return;
    onClose();
    try {
      const text = await navigator.clipboard.readText();
      if (!text) return;
      if (plainOnly) {
        const lines = text.split(/\r?\n/);
        if (lines.length === 1) {
          editor.chain().focus().insertContent(lines[0]).run();
        } else {
          editor
            .chain()
            .focus()
            .insertContent(
              lines.map((line) => ({
                type: 'paragraph',
                content: line ? [{ type: 'text', text: line }] : [],
              })),
            )
            .run();
        }
      } else {
        editor.chain().focus().insertContent(text).run();
      }
    } catch {
      toast.info('浏览器未授权剪贴板读取，请直接使用 Ctrl/Cmd + V 粘贴');
    }
  };

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label="画布右键菜单"
      data-no-print="true"
      style={{ left: `${clamped.left}px`, top: `${clamped.top}px` }}
      className="fixed z-[96] w-[204px] rounded-lg border border-border bg-card text-foreground shadow-xl py-1 select-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      {!isPreview && (
        <MenuItem
          icon={<Scissors size={13} />}
          label="剪切"
          shortcut="Ctrl+X"
          disabled={empty}
          onClick={() => void handleCut()}
        />
      )}
      <MenuItem
        icon={<Copy size={13} />}
        label="复制"
        shortcut="Ctrl+C"
        disabled={empty}
        onClick={() => void handleCopy()}
      />
      {!isPreview && (
        <>
          <MenuItem
            icon={<Clipboard size={13} />}
            label="粘贴"
            shortcut="Ctrl+V"
            onClick={() => void handlePaste(false)}
          />
          <MenuItem
            icon={<ClipboardType size={13} />}
            label="粘贴为纯文本"
            shortcut="Ctrl+Shift+V"
            onClick={() => void handlePaste(true)}
          />
        </>
      )}

      <div className="my-1 h-px bg-border/70" />

      <MenuItem
        icon={<CheckSquare size={13} />}
        label="全选"
        shortcut="Ctrl+A"
        onClick={() => {
          editor.chain().focus().selectAll().run();
          onClose();
        }}
      />

      {!isPreview && (
        <MenuItem
          icon={<RemoveFormatting size={13} />}
          label="清除格式"
          disabled={empty}
          onClick={() => {
            editor.chain().focus().unsetAllMarks().clearNodes().run();
            onClose();
          }}
        />
      )}

      {isInTable && (
        <>
          <div className="my-1 h-px bg-border/70" />
          <div className="px-3 py-1 text-[10px] font-semibold text-muted-foreground">
            表格操作
          </div>
          <MenuItem
            icon={<Rows3 size={13} />}
            label="上方插入行"
            onClick={() => {
              editor.chain().focus().addRowBefore().run();
              onClose();
            }}
          />
          <MenuItem
            icon={<Rows3 size={13} />}
            label="下方插入行"
            onClick={() => {
              editor.chain().focus().addRowAfter().run();
              onClose();
            }}
          />
          <MenuItem
            icon={<Rows3 size={13} />}
            label="复制当前行"
            onClick={() => {
              editor.chain().focus().duplicateRow().run();
              onClose();
            }}
          />
          <MenuItem
            icon={<Columns3 size={13} />}
            label="左侧插入列"
            onClick={() => {
              editor.chain().focus().addColumnBefore().run();
              onClose();
            }}
          />
          <MenuItem
            icon={<Columns3 size={13} />}
            label="右侧插入列"
            onClick={() => {
              editor.chain().focus().addColumnAfter().run();
              onClose();
            }}
          />
          <MenuItem
            icon={<Columns3 size={13} />}
            label="复制当前列"
            onClick={() => {
              editor.chain().focus().duplicateColumn().run();
              onClose();
            }}
          />
          <MenuItem
            icon={<Trash2 size={13} />}
            label="删除当前行"
            destructive
            onClick={() => {
              editor.chain().focus().deleteRow().run();
              onClose();
            }}
          />
          <MenuItem
            icon={<Trash2 size={13} />}
            label="删除当前列"
            destructive
            onClick={() => {
              editor.chain().focus().deleteColumn().run();
              onClose();
            }}
          />
          <MenuItem
            icon={<Trash2 size={13} />}
            label="删除整个表格"
            destructive
            onClick={() => {
              editor.chain().focus().deleteTable().run();
              onClose();
            }}
          />
        </>
      )}
    </div>,
    document.body,
  );
};
