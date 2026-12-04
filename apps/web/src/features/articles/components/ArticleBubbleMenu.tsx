import React, { useState } from 'react';
import { BubbleMenu, type Editor } from '@tiptap/react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Italic,
  Palette,
  RemoveFormatting,
  Strikethrough,
  Underline,
} from 'lucide-react';
import {
  FONT_FAMILIES,
  FONT_SIZES,
  LINE_HEIGHT_OPTIONS,
  shouldShowSelectionBubbleMenu,
  TEXT_COLORS,
} from '../domain/articleFormatting';

export interface ArticleBubbleMenuProps {
  editor: Editor | null;
  isPreview: boolean;
}

const MiniBtn: React.FC<{
  active?: boolean;
  title: string;
  onClick: () => void;
  children: React.ReactNode;
}> = ({ active, title, onClick, children }) => (
  <button
    type="button"
    title={title}
    aria-label={title}
    aria-pressed={active}
    onMouseDown={(e) => e.preventDefault()}
    onClick={onClick}
    className={`h-7 w-7 rounded flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
      active
        ? 'bg-primary/12 text-primary'
        : 'text-foreground/80 hover:bg-muted hover:text-foreground'
    }`}
  >
    {children}
  </button>
);

export const ArticleBubbleMenu: React.FC<ArticleBubbleMenuProps> = ({
  editor,
  isPreview,
}) => {
  const [colorOpen, setColorOpen] = useState(false);

  if (!editor) return null;

  const currentFontFamily =
    (editor.getAttributes('textStyle')?.fontFamily as string) || '';
  const currentFontSize =
    (editor.getAttributes('textStyle')?.fontSize as string) || '16px';
  const currentColor =
    (editor.getAttributes('textStyle')?.color as string) || '';
  const activeBlockType = editor.isActive('heading') ? 'heading' : 'paragraph';
  const currentLineHeight =
    (editor.getAttributes(activeBlockType)?.lineHeight as string) || 'default';

  return (
    <BubbleMenu
      editor={editor}
      tippyOptions={{
        duration: 120,
        placement: 'top',
        maxWidth: 'none',
        interactive: true,
        onHide: () => setColorOpen(false),
      }}
      shouldShow={({ editor: ed, state }) => {
        const { from, to, empty } = state.selection;
        const selectedText = empty ? '' : state.doc.textBetween(from, to, ' ');
        return shouldShowSelectionBubbleMenu({
          isPreview,
          isComposing: Boolean(ed.view?.composing),
          selectionEmpty: empty,
          isImageSelected:
            ed.isActive('imagePlus') || ed.isActive('figureImage'),
          selectedText,
        });
      }}
    >
      <div
        data-no-print="true"
        className="rounded-xl border border-border bg-card text-foreground shadow-xl px-2 py-1.5 space-y-1 select-none"
      >
        {/* Row 1: Font Family, Font Size, Line Height, Text Color, Clear Formatting */}
        <div className="flex items-center gap-1">
          <select
            aria-label="字体"
            title="字体"
            value={currentFontFamily}
            onChange={(e) => {
              const val = e.target.value;
              if (!val) {
                editor.chain().focus().unsetFontFamily().run();
              } else {
                editor.chain().focus().setFontFamily(val).run();
              }
            }}
            className="h-7 max-w-[104px] rounded border border-border bg-background px-1.5 text-[12px] text-foreground focus:outline-none focus:border-primary cursor-pointer"
          >
            {FONT_FAMILIES.map((f) => (
              <option key={f.label} value={f.value}>
                {f.label.replace('（默认）', '')}
              </option>
            ))}
          </select>

          <select
            aria-label="字号"
            title="字号"
            value={currentFontSize}
            onChange={(e) => {
              const val = e.target.value;
              if (val === '16px') {
                editor.chain().focus().unsetFontSize().run();
              } else {
                editor.chain().focus().setFontSize(val).run();
              }
            }}
            className="h-7 w-[76px] rounded border border-border bg-background px-1.5 text-[12px] text-foreground focus:outline-none focus:border-primary cursor-pointer"
          >
            {FONT_SIZES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.value}
              </option>
            ))}
          </select>

          <select
            aria-label="行距"
            title="行距"
            value={currentLineHeight}
            onChange={(e) => {
              const val = e.target.value as 'default' | '1.5' | '1.8' | '2.0';
              editor
                .chain()
                .focus()
                .setLineHeight(val === 'default' ? null : val)
                .run();
            }}
            className="h-7 w-[76px] rounded border border-border bg-background px-1.5 text-[12px] text-foreground focus:outline-none focus:border-primary cursor-pointer"
          >
            {LINE_HEIGHT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          {/* Text Color Swatches */}
          <div className="relative">
            <button
              type="button"
              title="文字颜色"
              aria-label="文字颜色"
              aria-expanded={colorOpen}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setColorOpen((prev) => !prev)}
              className="h-7 w-7 rounded flex flex-col items-center justify-center text-foreground/80 hover:bg-muted hover:text-foreground cursor-pointer"
            >
              <Palette size={13} />
              <span
                className="w-3.5 h-[2px] rounded-full mt-0.5"
                style={{ backgroundColor: currentColor || 'currentColor' }}
              />
            </button>
            {colorOpen && (
              <div className="absolute top-full right-0 mt-1.5 p-2 rounded-lg border border-border bg-card shadow-lg grid grid-cols-4 gap-1.5 z-50 w-[112px]">
                {TEXT_COLORS.map((c) => (
                  <button
                    key={c.label}
                    type="button"
                    title={c.label}
                    aria-label={c.label}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (!c.value) {
                        editor.chain().focus().unsetColor().run();
                      } else {
                        editor.chain().focus().setColor(c.value).run();
                      }
                      setColorOpen(false);
                    }}
                    className={`w-5 h-5 rounded-full border transition-transform hover:scale-110 cursor-pointer ${
                      currentColor === c.value
                        ? 'ring-2 ring-primary ring-offset-1 ring-offset-card border-primary'
                        : 'border-border'
                    }`}
                    style={{ backgroundColor: c.value || '#111827' }}
                  />
                ))}
              </div>
            )}
          </div>

          <MiniBtn
            title="清除格式"
            onClick={() =>
              editor.chain().focus().unsetAllMarks().clearNodes().run()
            }
          >
            <RemoveFormatting size={13} />
          </MiniBtn>
        </div>

        {/* Row 2: Bold, Italic, Underline, Strike, Alignment */}
        <div className="flex items-center gap-0.5 pt-0.5 border-t border-border/60">
          <MiniBtn
            title="粗体 (Ctrl+B)"
            active={editor.isActive('bold')}
            onClick={() => editor.chain().focus().toggleBold().run()}
          >
            <Bold size={13} />
          </MiniBtn>
          <MiniBtn
            title="斜体 (Ctrl+I)"
            active={editor.isActive('italic')}
            onClick={() => editor.chain().focus().toggleItalic().run()}
          >
            <Italic size={13} />
          </MiniBtn>
          <MiniBtn
            title="下划线 (Ctrl+U)"
            active={editor.isActive('underline')}
            onClick={() => editor.chain().focus().toggleUnderline().run()}
          >
            <Underline size={13} />
          </MiniBtn>
          <MiniBtn
            title="删除线"
            active={editor.isActive('strike')}
            onClick={() => editor.chain().focus().toggleStrike().run()}
          >
            <Strikethrough size={13} />
          </MiniBtn>

          <span className="h-4 w-px bg-border mx-1" aria-hidden="true" />

          <MiniBtn
            title="左对齐"
            active={editor.isActive({ textAlign: 'left' })}
            onClick={() => editor.chain().focus().setTextAlign('left').run()}
          >
            <AlignLeft size={13} />
          </MiniBtn>
          <MiniBtn
            title="居中对齐"
            active={editor.isActive({ textAlign: 'center' })}
            onClick={() => editor.chain().focus().setTextAlign('center').run()}
          >
            <AlignCenter size={13} />
          </MiniBtn>
          <MiniBtn
            title="右对齐"
            active={editor.isActive({ textAlign: 'right' })}
            onClick={() => editor.chain().focus().setTextAlign('right').run()}
          >
            <AlignRight size={13} />
          </MiniBtn>
          <MiniBtn
            title="两端对齐"
            active={editor.isActive({ textAlign: 'justify' })}
            onClick={() => editor.chain().focus().setTextAlign('justify').run()}
          >
            <AlignJustify size={13} />
          </MiniBtn>
        </div>
      </div>
    </BubbleMenu>
  );
};
