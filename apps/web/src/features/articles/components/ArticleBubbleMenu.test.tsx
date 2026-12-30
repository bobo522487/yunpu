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
    const btn = document.querySelector<HTMLElement>('button[aria-label="粗体 (Ctrl+B)"]');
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
  it('replicates NocoDB bubble menu: inline marks, boxed A color, code block, H1-H3 toggle, quote/lists, no 正文, and reserved comment & AI slots', async () => {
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

    // 1. Bold / Italic / Underline / Strike
    await userEvent.click(await waitForSelector<HTMLButtonElement>('button[aria-label="粗体 (Ctrl+B)"]'));
    expect(editor.isActive('bold')).toBe(true);

    await userEvent.click(await waitForSelector<HTMLButtonElement>('button[aria-label="斜体 (Ctrl+I)"]'));
    expect(editor.isActive('italic')).toBe(true);

    await userEvent.click(await waitForSelector<HTMLButtonElement>('button[aria-label="下划线 (Ctrl+U)"]'));
    expect(editor.isActive('underline')).toBe(true);

    await userEvent.click(await waitForSelector<HTMLButtonElement>('button[aria-label="删除线"]'));
    expect(editor.isActive('strike')).toBe(true);

    // 2. Text color (boxed A trigger)
    await userEvent.click(await waitForSelector<HTMLButtonElement>('button[aria-label="文字颜色"]'));
    const redBtn = await waitForSelector<HTMLButtonElement>('button[aria-label="朱砂红"]');
    await userEvent.click(redBtn);
    expect(editor.getAttributes('textStyle').color).toBe('#991B1B');

    // 3. Block transforms: H2 toggle ON and toggle OFF back to paragraph (no 正文 button)
    expect(document.querySelector('[data-testid="article-bubble-menu"] button[aria-label="正文"]')).toBeNull();
    await userEvent.click(await waitForSelector<HTMLButtonElement>('button[aria-label="标题 2"]'));
    expect(editor.isActive('heading', { level: 2 })).toBe(true);

    await userEvent.click(await waitForSelector<HTMLButtonElement>('button[aria-label="标题 2"]'));
    expect(editor.isActive('heading')).toBe(false);
    expect(editor.isActive('paragraph')).toBe(true);

    // 4. Quote & Bullet List
    await userEvent.click(await waitForSelector<HTMLButtonElement>('button[aria-label="引用块"]'));
    expect(editor.isActive('blockquote')).toBe(true);

    await userEvent.click(await waitForSelector<HTMLButtonElement>('button[aria-label="引用块"]'));
    expect(editor.isActive('blockquote')).toBe(false);

    await userEvent.click(await waitForSelector<HTMLButtonElement>('button[aria-label="无序列表"]'));
    expect(editor.isActive('bulletList')).toBe(true);

    await userEvent.click(await waitForSelector<HTMLButtonElement>('button[aria-label="无序列表"]'));
    expect(editor.isActive('bulletList')).toBe(false);

    // 5. Task List (toggle + interactive checkbox)
    const taskBtn = await waitForSelector<HTMLButtonElement>('[data-testid="bubble-task-list-btn"]');
    expect(taskBtn.disabled).toBe(false);
    await userEvent.click(taskBtn);
    expect(editor.isActive('taskList')).toBe(true);
    const checkbox = await waitForSelector<HTMLInputElement>('ul[data-type="taskList"] input[type="checkbox"]');
    await userEvent.click(checkbox);
    expect(editor.getAttributes('taskItem').checked).toBe(true);
    // Toggle off back to paragraph
    editor.chain().focus().setTextSelection({ from: 3, to: 7 }).run();
    await userEvent.click(await waitForSelector<HTMLButtonElement>('[data-testid="bubble-task-list-btn"]'));
    expect(editor.isActive('taskList')).toBe(false);

    // 6. Insert Link popover (apply + unset)
    editor.chain().focus().setTextSelection({ from: 1, to: 5 }).run();
    const linkBtn = await waitForSelector<HTMLButtonElement>('[data-testid="bubble-link-btn"]');
    expect(linkBtn.disabled).toBe(false);
    await userEvent.click(linkBtn);
    const linkInput = await waitForSelector<HTMLInputElement>('[data-testid="bubble-link-popover"] input[aria-label="链接地址"]');
    await userEvent.fill(linkInput, 'yunpu.example.com/genealogy');
    await userEvent.click(await waitForSelector<HTMLButtonElement>('[data-testid="bubble-link-popover"] button[aria-label="应用链接"]'));
    expect(editor.isActive('link')).toBe(true);
    expect(editor.getAttributes('link').href).toBe('https://yunpu.example.com/genealogy');

    // Remove link via popover
    editor.chain().focus().setTextSelection({ from: 1, to: 5 }).run();
    await userEvent.click(await waitForSelector<HTMLButtonElement>('[data-testid="bubble-link-btn"]'));
    await userEvent.click(await waitForSelector<HTMLButtonElement>('[data-testid="bubble-link-popover"] button[aria-label="移除链接"]'));
    expect(editor.isActive('link')).toBe(false);

    // 7. Code Block
    editor.chain().focus().setTextSelection({ from: 1, to: 5 }).run();
    await userEvent.click(await waitForSelector<HTMLButtonElement>('button[aria-label="代码块"]'));
    expect(editor.isActive('codeBlock')).toBe(true);

    await userEvent.click(await waitForSelector<HTMLButtonElement>('button[aria-label="代码块"]'));
    expect(editor.isActive('codeBlock')).toBe(false);

    // 8. Reserved Comment & AI writing slots remain disabled
    const commentBtn = await waitForSelector<HTMLButtonElement>('[data-testid="bubble-comment-btn"]');
    expect(commentBtn.disabled).toBe(true);
    const aiBtn = await waitForSelector<HTMLButtonElement>('[data-testid="bubble-ai-writing-btn"]');
    expect(aiBtn.disabled).toBe(true);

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
    await waitForSelector<HTMLButtonElement>('button[aria-label="粗体 (Ctrl+B)"]');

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

    const toolbarMoreBtn = await waitForSelector<HTMLButtonElement>(
      '[data-testid="word-toolbar-more-btn"]',
    );
    await userEvent.click(toolbarMoreBtn);

    const indentSelect = await waitForSelector<HTMLButtonElement>(
      '[data-testid="word-toolbar-more-popover"] button[aria-label="首行缩进"]',
    );
    expect(indentSelect.textContent).toContain('首行 2 字');

    const toolbarClearBtn = await waitForSelector<HTMLButtonElement>(
      '[data-testid="word-toolbar-more-popover"] button[aria-label="清除格式"]',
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

    const toolbarMoreBtn = await waitForSelector<HTMLButtonElement>(
      '[data-testid="word-toolbar-more-btn"]',
    );
    await userEvent.click(toolbarMoreBtn);
    const indentSelect = await waitForSelector<HTMLButtonElement>(
      '[data-testid="word-toolbar-more-popover"] button[aria-label="首行缩进"]',
    );
    expect(indentSelect.textContent).toContain('首行 2 字');
    await userEvent.click(toolbarMoreBtn);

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
    await userEvent.click(toolbarMoreBtn);
    const indentSelectAfter = await waitForSelector<HTMLButtonElement>(
      '[data-testid="word-toolbar-more-popover"] button[aria-label="首行缩进"]',
    );
    expect(indentSelectAfter.textContent).toContain('无缩进');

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

    // Select across all three blocks BEFORE opening `···` overflow popover (matches real user flow)
    editor.chain().focus().setTextSelection({ from: 1, to: editor.state.doc.content.size - 1 }).run();

    const toolbarMoreBtn = await waitForSelector<HTMLButtonElement>(
      '[data-testid="word-toolbar-more-btn"]',
    );
    await userEvent.click(toolbarMoreBtn);
    const toolbarLineHeight = await waitForSelector<HTMLButtonElement>(
      '[data-testid="word-toolbar-more-popover"] button[aria-label="行距"]',
    );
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

    // Close `···`, re-select across all blocks, wait a frame for focus settle, then reopen `···` cleanly
    if (document.querySelector('[data-testid="word-toolbar-more-popover"]')) {
      await userEvent.click(toolbarMoreBtn);
    }
    editor.chain().focus().setTextSelection({ from: 1, to: editor.state.doc.content.size - 1 }).run();
    await new Promise((r) => requestAnimationFrame(r));
    await userEvent.click(toolbarMoreBtn);
    const toolbarLineHeight2 = await waitForSelector<HTMLButtonElement>(
      '[data-testid="word-toolbar-more-popover"] button[aria-label="行距"]',
    );
    await userEvent.click(toolbarLineHeight2);
    const listbox2 = await waitForSelector<HTMLElement>('[role="listbox"][aria-label="行距"]');
    await clickButtonByText(listbox2, '跟随通用');

    const clearedLineHeights: Array<string | null> = [];
    editor.state.doc.forEach((node) => {
      clearedLineHeights.push((node.attrs.lineHeight as string | null) ?? null);
    });
    expect(clearedLineHeights).toEqual([null, null, null]);
    await expect.poll(() => toolbarLineHeight2.textContent).toContain('跟随通用 (1.5)');

    unmount();
  });
});
