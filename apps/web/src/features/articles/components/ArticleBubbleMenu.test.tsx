import { StrictMode, useEffect, useRef, useState } from 'react';
import { useEditor, type Editor } from '@tiptap/react';
import { describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { WordEditorStage } from './WordEditorStage';
import { WordToolbar } from './WordToolbar';
import {
  ArticleContextMenu,
  type ArticleContextMenuState,
} from './ArticleContextMenu';
import { createArticleExtensions } from '../extensions/createArticleExtensions';
import { FONT_FAMILIES } from '../domain/articleFormatting';
import '../styles/puwen-prose.css';
import '@/styles/index.css';

function BubbleMenuHarness({
  isPreview = false,
  withToolbar = false,
  onReady,
}: {
  isPreview?: boolean;
  withToolbar?: boolean;
  onReady: (editor: Editor) => void;
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [contextMenu, setContextMenu] = useState<ArticleContextMenuState | null>(
    null,
  );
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
      {withToolbar && <WordToolbar editor={editor} isPreview={isPreview} />}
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
        contextMenu={contextMenu}
        onDismissContextMenu={() => setContextMenu(null)}
        onOpenContextMenu={setContextMenu}
        onCanvasScroll={() => {}}
      />
      <ArticleContextMenu
        editor={editor}
        isPreview={isPreview}
        position={contextMenu}
        onClose={() => setContextMenu(null)}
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
    expect(editor.getAttributes('textStyle').fontSize).toBe('29px');

    // 3. A+ / A- steppers
    const incBtn = await waitForSelector<HTMLButtonElement>('button[aria-label="增大字号"]');
    await userEvent.click(incBtn);
    expect(editor.getAttributes('textStyle').fontSize).toBe('32px');

    const decBtn = await waitForSelector<HTMLButtonElement>('button[aria-label="减小字号"]');
    await userEvent.click(decBtn);
    expect(editor.getAttributes('textStyle').fontSize).toBe('29px');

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

    // 6. Line height (unified 1.2–2.0 presets)
    await userEvent.click(await waitForSelector<HTMLButtonElement>('button[aria-label="行距"]'));
    await waitForSelector<HTMLButtonElement>('button[aria-label="行距"][aria-expanded="true"]');
    const tippyRoot = document.querySelector('[data-tippy-root]')!;
    await clickButtonByText(tippyRoot, '1.75 倍');
    expect(editor.getAttributes('paragraph').lineHeight).toBe('1.75');

    // 7. Alignment
    await userEvent.click(await waitForSelector<HTMLButtonElement>('button[aria-label="对齐方式"]'));
    await waitForSelector<HTMLButtonElement>('button[aria-label="对齐方式"][aria-expanded="true"]');
    await clickButtonByText(tippyRoot, '居中对齐');
    expect(editor.isActive({ textAlign: 'center' })).toBe(true);

    // 8. Clear formatting (also removes first-line 2-char indent)
    editor.chain().focus().setTextIndent('2em').setTextSelection({ from: 1, to: 5 }).run();
    await userEvent.click(await waitForSelector<HTMLButtonElement>('button[aria-label="清除格式"]'));
    expect(editor.isActive('bold')).toBe(false);
    expect(editor.getAttributes('textStyle').fontFamily).toBeUndefined();
    expect(editor.getAttributes('textStyle').fontSize).toBeUndefined();
    expect(editor.getAttributes('paragraph').textIndent).toBe('0');
    const firstParagraph = document.querySelector('.article-word-prose p') as HTMLElement;
    expect(getComputedStyle(firstParagraph).textIndent).toBe('0px');

    // 9. Heading selection preserves explicit 16px (小四) instead of unsetting back to heading default
    editor.chain().focus().setHeading({ level: 1 }).setTextSelection({ from: 1, to: 5 }).run();
    const headingSizeBtn = await waitForSelector<HTMLButtonElement>('[data-tippy-root] button[aria-label="字号"]');
    expect(headingSizeBtn.textContent).toContain('二号');
    await userEvent.click(headingSizeBtn);
    const headingSizeDropdown = await waitForSelector<HTMLElement>('[data-tippy-root] .overflow-y-auto');
    await clickButtonByText(headingSizeDropdown, '小四');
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

  it('clears first-line 2-char indent from WordToolbar clear formatting and syncs indent selector', async () => {
    let editorRef: Editor | null = null;
    const { unmount } = await render(
      <StrictMode>
        <BubbleMenuHarness
          withToolbar
          onReady={(ed) => {
            editorRef = ed;
          }}
        />
      </StrictMode>,
    );

    await waitForSelector('.article-word-prose');
    const editor = editorRef!;

    // Default paragraph has 2em CSS indent; explicitly setting 2em also keeps 2em indent
    editor.chain().focus().setTextIndent('2em').setTextSelection({ from: 1, to: 5 }).run();
    const indentedP = document.querySelector('.article-word-prose p') as HTMLElement;
    expect(parseFloat(getComputedStyle(indentedP).textIndent)).toBeGreaterThan(0);

    const indentSelect = await waitForSelector<HTMLButtonElement>('button[aria-label="首行缩进"]');
    expect(indentSelect.textContent).toContain('首行 2 字');

    const toolbarClearBtn = await waitForSelector<HTMLButtonElement>(
      '[data-testid="word-editor-toolbar"] button[aria-label="清除格式"]',
    );
    await userEvent.click(toolbarClearBtn);

    expect(editor.getAttributes('paragraph').textIndent).toBe('0');
    const clearedP = document.querySelector('.article-word-prose p') as HTMLElement;
    expect(getComputedStyle(clearedP).textIndent).toBe('0px');
    expect(indentSelect.textContent).toContain('无缩进');

    unmount();
  });

  it('clears default CSS 2em paragraph indent via ArticleContextMenu clear formatting', async () => {
    let editorRef: Editor | null = null;
    const { unmount } = await render(
      <StrictMode>
        <BubbleMenuHarness
          withToolbar
          onReady={(ed) => {
            editorRef = ed;
          }}
        />
      </StrictMode>,
    );

    await waitForSelector('.article-word-prose');
    const editor = editorRef!;

    // Verify paragraph with textIndent=null still inherits 2em CSS indent and toolbar shows 首行 2 字
    editor.chain().focus().setTextSelection({ from: 1, to: 5 }).run();
    expect(editor.getAttributes('paragraph').textIndent).toBeNull();
    const defaultP = document.querySelector('.article-word-prose p') as HTMLElement;
    expect(parseFloat(getComputedStyle(defaultP).textIndent)).toBeGreaterThan(0);

    const indentSelect = await waitForSelector<HTMLButtonElement>('button[aria-label="首行缩进"]');
    expect(indentSelect.textContent).toContain('首行 2 字');

    // Open canvas context menu and click 清除格式
    const paper = document.querySelector('[data-article-paper="true"]') as HTMLElement;
    paper.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 200 }),
    );
    const ctxClearBtn = await waitForSelector<HTMLButtonElement>(
      '[role="menu"][aria-label="画布右键菜单"] button',
    );
    expect(ctxClearBtn).toBeDefined();
    const menuEl = document.querySelector('[role="menu"][aria-label="画布右键菜单"]')!;
    await clickButtonByText(menuEl, '清除格式');

    expect(editor.getAttributes('paragraph').textIndent).toBe('0');
    const clearedP = document.querySelector('.article-word-prose p') as HTMLElement;
    expect(getComputedStyle(clearedP).textIndent).toBe('0px');
    expect(indentSelect.textContent).toContain('无缩进');

    unmount();
  });

  it('applies standard GB/T lifted scale with Heiti headings, Songti body, and synced non-blank toolbar selectors', async () => {
    let editorRef: Editor | null = null;
    const { unmount } = await render(
      <StrictMode>
        <BubbleMenuHarness
          withToolbar
          onReady={(ed) => {
            editorRef = ed;
          }}
        />
      </StrictMode>,
    );

    await waitForSelector('.article-word-prose');
    const editor = editorRef!;

    const styleCardP = await waitForSelector<HTMLButtonElement>('[data-testid="word-style-card-p"]');
    const toolbarFont = await waitForSelector<HTMLButtonElement>('[data-testid="word-editor-toolbar"] button[aria-label="字体"]');
    const toolbarSize = await waitForSelector<HTMLButtonElement>('[data-testid="word-editor-toolbar"] button[aria-label="字号"]');

    // Default paragraph: Songti, 四号 (19px)
    const pEl = document.querySelector('.article-word-prose p') as HTMLElement;
    expect(getComputedStyle(pEl).fontFamily).toMatch(/Noto Serif SC|Source Han Serif SC|Songti SC/i);
    expect(getComputedStyle(pEl).fontSize).toBe('19px');
    expect(styleCardP.getAttribute('aria-checked')).toBe('true');
    expect(toolbarFont.textContent).toContain('思源宋体');
    expect(toolbarSize.textContent).toContain('四号');

    // Apply an explicit inline override first, then verify applying 标题 1-3 clears it and updates toolbar accurately
    editor.chain().focus().setTextSelection({ from: 1, to: 5 }).setFontSize('32px').setFontFamily(FONT_FAMILIES.find((f) => f.shortLabel === '朱雀仿宋')!.value).run();

    const expectedHeadings = [
      { label: '标题 1', tag: 'h1', sizeLabel: '二号', sizePx: '29px' },
      { label: '标题 2', tag: 'h2', sizeLabel: '三号', sizePx: '21px' },
      { label: '标题 3', tag: 'h3', sizeLabel: '小三', sizePx: '20px' },
    ] as const;

    for (const h of expectedHeadings) {
      const cardBtn = await waitForSelector<HTMLButtonElement>(`[data-testid="word-style-card-${h.tag}"]`);
      await userEvent.click(cardBtn);
      const hEl = document.querySelector(`.article-word-prose ${h.tag}`) as HTMLElement;
      expect(getComputedStyle(hEl).fontFamily).toMatch(/Noto Sans SC|Source Han Sans SC|PingFang SC/i);
      expect(getComputedStyle(hEl).fontSize).toBe(h.sizePx);
      expect(cardBtn.getAttribute('aria-checked')).toBe('true');
      expect(toolbarFont.textContent).toContain('思源黑体');
      expect(toolbarSize.textContent).toContain(h.sizeLabel);
    }

    // Switch back to 正文 -> clears heading style and restores Songti 四号
    await userEvent.click(styleCardP);
    const backP = document.querySelector('.article-word-prose p') as HTMLElement;
    expect(getComputedStyle(backP).fontFamily).toMatch(/Noto Serif SC|Source Han Serif SC|Songti SC/i);
    expect(getComputedStyle(backP).fontSize).toBe('19px');
    expect(styleCardP.getAttribute('aria-checked')).toBe('true');
    expect(toolbarFont.textContent).toContain('思源宋体');
    expect(toolbarSize.textContent).toContain('四号');

    // Legacy non-preset inline fontSize/fontFamily never render blank in WordToolbar
    editor.chain().focus().setTextSelection({ from: 1, to: 5 }).setFontSize('22px').setFontFamily("'FangSong', 'STFangsong', serif").run();
    await waitForSelector<HTMLButtonElement>('[data-testid="word-editor-toolbar"] button[aria-label="字号"]');
    await expect.poll(() => toolbarSize.textContent).toContain('22px');
    await expect.poll(() => toolbarFont.textContent).toContain('思源宋体');

    unmount();
  });

  it('syncs multi-block selection line height in WordToolbar and refreshes all selected headings and paragraphs', async () => {
    let editorRef: Editor | null = null;
    const { unmount } = await render(
      <StrictMode>
        <BubbleMenuHarness
          withToolbar
          onReady={(ed) => {
            editorRef = ed;
          }}
        />
      </StrictMode>,
    );

    await waitForSelector('.article-word-prose');
    const editor = editorRef!;

    // Populate a heading + two paragraphs with mixed line heights
    editor.commands.setContent(
      '<h2 style="line-height: 1.2">第一章</h2><p style="line-height: 1.75">第一段正文</p><p>第二段正文</p>',
    );

    const toolbarLineHeight = await waitForSelector<HTMLButtonElement>(
      '[data-testid="word-editor-toolbar"] button[aria-label="行距"]',
    );

    // Select across all three blocks -> mixed state displays 多行距
    editor.chain().focus().setTextSelection({ from: 1, to: editor.state.doc.content.size - 1 }).run();
    await expect.poll(() => toolbarLineHeight.textContent).toContain('多行距');

    // Open toolbar line-height selector and choose 1.35 -> updates heading AND both paragraphs
    await userEvent.click(toolbarLineHeight);
    const listbox = await waitForSelector<HTMLElement>('[role="listbox"][aria-label="行距"]');
    await clickButtonByText(listbox, '行距 1.35');

    const blockLineHeights: Array<string | null> = [];
    editor.state.doc.forEach((node) => {
      blockLineHeights.push((node.attrs.lineHeight as string | null) ?? null);
    });
    expect(blockLineHeights).toEqual(['1.35', '1.35', '1.35']);
    await expect.poll(() => toolbarLineHeight.textContent).toContain('行距 1.35');

    // Re-select across all blocks and click 跟随通用 -> clears inline lineHeight on all blocks
    editor.chain().focus().setTextSelection({ from: 1, to: editor.state.doc.content.size - 1 }).run();
    await userEvent.click(toolbarLineHeight);
    const listbox2 = await waitForSelector<HTMLElement>('[role="listbox"][aria-label="行距"]');
    await clickButtonByText(listbox2, '跟随通用');

    const clearedLineHeights: Array<string | null> = [];
    editor.state.doc.forEach((node) => {
      clearedLineHeights.push((node.attrs.lineHeight as string | null) ?? null);
    });
    expect(clearedLineHeights).toEqual([null, null, null]);
    await expect.poll(() => toolbarLineHeight.textContent).toContain('跟随通用 (1.5)');

    unmount();
  });
});
