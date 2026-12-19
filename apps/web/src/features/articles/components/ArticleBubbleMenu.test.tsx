import { StrictMode, useEffect, useRef, useState } from 'react';
import { useEditor, type Editor } from '@tiptap/react';
import { describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { WordEditorStage } from './WordEditorStage';
import { createArticleExtensions } from '../extensions/createArticleExtensions';
import { FONT_FAMILIES } from '../domain/articleFormatting';
import '../styles/puwen-prose.css';
import '@/styles/index.css';

function BubbleMenuHarness({
  isPreview = false,
  onReady,
}: {
  isPreview?: boolean;
  onReady: (editor: Editor) => void;
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [, setTick] = useState(0);

  const editor = useEditor({
    extensions: createArticleExtensions({ withPagination: false }),
    content: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: '清河张氏世系源流考略' }],
        },
      ],
    },
    editable: !isPreview,
    editorProps: {
      attributes: {
        class: 'article-word-prose min-h-[240px]',
      },
    },
    onSelectionUpdate: () => setTick((t) => t + 1),
    onTransaction: () => setTick((t) => t + 1),
  });

  useEffect(() => {
    if (!editor) return;
    editor.setEditable(!isPreview);
  }, [editor, isPreview]);

  useEffect(() => {
    if (editor) {
      onReady(editor);
    }
  }, [editor, onReady]);

  return (
    <div style={{ width: 960, height: 700, display: 'flex', flexDirection: 'column' }}>
      <WordEditorStage
        editor={editor}
        scrollContainerRef={scrollRef}
        stageRef={stageRef}
        zoom={1}
        writingMode="horizontal"
        paginatedPageCount={1}
        isPreview={isPreview}
        readOnly={false}
        bookName="清河张氏族谱"
        hallName="百忍堂"
        articleTitle="序言"
        contextMenu={null}
        onDismissContextMenu={() => {}}
        onOpenContextMenu={() => {}}
        onCanvasScroll={() => {}}
      />
    </div>
  );
}

async function waitForSelector<T extends Element>(
  selector: string,
  timeoutMs = 2000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const el = document.querySelector<T>(selector);
    if (el) {
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      if (style.visibility !== 'hidden' && style.display !== 'none' && rect.width > 0) {
        return el;
      }
    }
    await new Promise((r) => setTimeout(r, 30));
  }
  throw new Error(`Timed out waiting for visible selector: ${selector}`);
}

async function waitForBubbleMenuHidden(timeoutMs = 1500): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const tippyBox = document.querySelector<HTMLElement>('[data-tippy-root] .tippy-box');
    const btn = document.querySelector<HTMLElement>('button[aria-label="字体"]');
    const visible =
      tippyBox &&
      btn &&
      getComputedStyle(tippyBox).visibility !== 'hidden' &&
      getComputedStyle(btn).visibility !== 'hidden' &&
      btn.getBoundingClientRect().width > 0;
    if (!visible) return;
    await new Promise((r) => setTimeout(r, 30));
  }
  throw new Error('Timed out waiting for bubble menu to hide');
}

async function clickButtonByText(root: ParentNode, text: string): Promise<void> {
  const btn = Array.from(root.querySelectorAll('button')).find((b) =>
    b.textContent?.includes(text),
  );
  if (!btn) {
    throw new Error(`Button containing "${text}" not found`);
  }
  await userEvent.click(btn);
}

describe('ArticleBubbleMenu interactive formatting', () => {
  it('applies font family, font size, steppers, marks, color, line height, align, and clear format via real pointer clicks in StrictMode', async () => {
    let editorRef: Editor | null = null;
    const { unmount } = await render(
      <StrictMode>
        <BubbleMenuHarness
          onReady={(ed) => {
            editorRef = ed;
          }}
        />
      </StrictMode>,
    );

    await waitForSelector('.article-word-prose');
    expect(editorRef).not.toBeNull();
    const editor = editorRef!;

    editor.chain().focus().setTextSelection({ from: 1, to: 5 }).run();
    const fontBtn = await waitForSelector<HTMLButtonElement>('button[aria-label="字体"]');

    // 1. Font family dropdown
    await userEvent.click(fontBtn);
    const fontDropdown = await waitForSelector<HTMLElement>('[data-tippy-root] .overflow-y-auto');
    await clickButtonByText(fontDropdown, '霞鹜文楷');
    const lxgw = FONT_FAMILIES.find((f) => f.shortLabel === '霞鹜文楷')!;
    expect(editor.getAttributes('textStyle').fontFamily).toBe(lxgw.value);

    // 2. Font size dropdown
    const sizeBtn = await waitForSelector<HTMLButtonElement>('button[aria-label="字号"]');
    await userEvent.click(sizeBtn);
    const sizeDropdown = await waitForSelector<HTMLElement>('[data-tippy-root] .overflow-y-auto');
    await clickButtonByText(sizeDropdown, '二号');
    expect(editor.getAttributes('textStyle').fontSize).toBe('24px');

    // 3. A+ / A- steppers
    const incBtn = await waitForSelector<HTMLButtonElement>('button[aria-label="增大字号"]');
    await userEvent.click(incBtn);
    expect(editor.getAttributes('textStyle').fontSize).toBe('26px');

    const decBtn = await waitForSelector<HTMLButtonElement>('button[aria-label="减小字号"]');
    await userEvent.click(decBtn);
    expect(editor.getAttributes('textStyle').fontSize).toBe('24px');

    // 4. Bold / Italic / Underline
    await userEvent.click(await waitForSelector<HTMLButtonElement>('button[aria-label="粗体 (Ctrl+B)"]'));
    expect(editor.isActive('bold')).toBe(true);

    await userEvent.click(await waitForSelector<HTMLButtonElement>('button[aria-label="斜体 (Ctrl+I)"]'));
    expect(editor.isActive('italic')).toBe(true);

    await userEvent.click(await waitForSelector<HTMLButtonElement>('button[aria-label="下划线 (Ctrl+U)"]'));
    expect(editor.isActive('underline')).toBe(true);

    // 5. Text color
    await userEvent.click(await waitForSelector<HTMLButtonElement>('button[aria-label="文字颜色"]'));
    const redBtn = await waitForSelector<HTMLButtonElement>('button[aria-label="朱砂红"]');
    await userEvent.click(redBtn);
    expect(editor.getAttributes('textStyle').color).toBe('#991B1B');

    // 6. Line height
    await userEvent.click(await waitForSelector<HTMLButtonElement>('button[aria-label="行距"]'));
    await waitForSelector<HTMLButtonElement>('button[aria-label="行距"][aria-expanded="true"]');
    const tippyRoot = document.querySelector('[data-tippy-root]')!;
    await clickButtonByText(tippyRoot, '1.8 倍');
    expect(editor.getAttributes('paragraph').lineHeight).toBe('1.8');

    // 7. Alignment
    await userEvent.click(await waitForSelector<HTMLButtonElement>('button[aria-label="对齐方式"]'));
    await waitForSelector<HTMLButtonElement>('button[aria-label="对齐方式"][aria-expanded="true"]');
    await clickButtonByText(tippyRoot, '居中对齐');
    expect(editor.isActive({ textAlign: 'center' })).toBe(true);

    // 8. Clear formatting
    await userEvent.click(await waitForSelector<HTMLButtonElement>('button[aria-label="清除格式"]'));
    expect(editor.isActive('bold')).toBe(false);
    expect(editor.getAttributes('textStyle').fontFamily).toBeUndefined();
    expect(editor.getAttributes('textStyle').fontSize).toBeUndefined();

    // 9. Heading selection preserves explicit 16px instead of unsetting back to heading default
    editor.chain().focus().setHeading({ level: 1 }).setTextSelection({ from: 1, to: 5 }).run();
    const headingSizeBtn = await waitForSelector<HTMLButtonElement>('button[aria-label="字号"]');
    expect(headingSizeBtn.textContent).toContain('21px');
    await userEvent.click(headingSizeBtn);
    const headingSizeDropdown = await waitForSelector<HTMLElement>('[data-tippy-root] .overflow-y-auto');
    await clickButtonByText(headingSizeDropdown, '四号');
    expect(editor.getAttributes('textStyle').fontSize).toBe('16px');

    unmount();
  });

  it('hides bubble menu when switching into preview mode and restores it in edit mode', async () => {
    let editorRef: Editor | null = null;
    const screen = await render(
      <StrictMode>
        <BubbleMenuHarness
          isPreview={false}
          onReady={(ed) => {
            editorRef = ed;
          }}
        />
      </StrictMode>,
    );

    await waitForSelector('.article-word-prose');
    const editor = editorRef!;

    editor.chain().focus().setTextSelection({ from: 1, to: 5 }).run();
    await waitForSelector<HTMLButtonElement>('button[aria-label="字体"]');

    await screen.rerender(
      <StrictMode>
        <BubbleMenuHarness
          isPreview={true}
          onReady={(ed) => {
            editorRef = ed;
          }}
        />
      </StrictMode>,
    );

    editor.commands.setTextSelection({ from: 2, to: 6 });
    await waitForBubbleMenuHidden();

    // Return to edit mode and verify bubble menu works again
    await screen.rerender(
      <StrictMode>
        <BubbleMenuHarness
          isPreview={false}
          onReady={(ed) => {
            editorRef = ed;
          }}
        />
      </StrictMode>,
    );

    editor.chain().focus().setTextSelection({ from: 1, to: 5 }).run();
    const boldBtn = await waitForSelector<HTMLButtonElement>('button[aria-label="粗体 (Ctrl+B)"]');
    await userEvent.click(boldBtn);
    expect(editor.isActive('bold')).toBe(true);

    screen.unmount();
  });
});
