import { useRef, useState } from 'react'
import '@/styles/index.css'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { userEvent } from 'vitest/browser'
import {
  clearInternalClipboard,
  copySelectionFromEditor,
  cutSelectionFromEditor,
  getInternalClipboard,
  pasteIntoEditor,
} from '../domain/articleClipboard'
import { DEFAULT_ARTICLE_PAGE_SETUP } from '../domain/articlePageSetup'
import { createArticleExtensions } from '../extensions/createArticleExtensions'
import '../styles/puwen-prose.css'
import type { ArticleDocument } from '../types'
import { ArticleOutlineSidebar } from './ArticleOutlineSidebar'
import { ArticlePageSetupDialog } from './ArticlePageSetupDialog'
import { WordArticleEditor } from './WordArticleEditor'
import { WordToolbar } from './WordToolbar'

const EMPTY_LINEAGE_SNAPSHOT = {
  personsByChart: {},
  graphIndexByChart: {},
}

const EMPTY_MEMBERS_DATA = { data: { items: [] } }

vi.mock('../../../hooks/useProjectId', () => ({
  useProjectId: () => 'proj-gdocs-test',
}))

vi.mock('../../lineage/queries', () => ({
  useProjectLineageSnapshot: () => EMPTY_LINEAGE_SNAPSHOT,
}))

vi.mock('../../dashboard/queries', () => ({
  useProjectMembersQuery: () => EMPTY_MEMBERS_DATA,
}))

vi.mock('../../auth/useAuthStore', () => ({
  useAuthStore: (selector: (s: { user: null }) => unknown) =>
    selector({ user: null }),
}))

vi.mock('../queries', () => ({
  useArticleActions: () => ({
    noteArticleEdit: vi.fn(),
    flushArticleEdit: vi.fn(),
    hasPendingArticleEdit: () => false,
  }),
}))

const SAMPLE_ARTICLE: ArticleDocument = {
  id: 'art-gdocs-1',
  projectId: 'proj-gdocs-test',
  title: '谱序草稿',
  subtitle: '',
  author: '编委会',
  docType: 'preface',
  status: 'approved',
  privacy: 'clan',
  linkedPersonIds: [],
  linkedChartIds: [],
  wordCount: 40,
  version: 1,
  contentJson: {
    type: 'doc',
    content: [
      {
        type: 'heading',
        attrs: { level: 1 },
        content: [{ type: 'text', text: '第一章 源流' }],
      },
      {
        type: 'paragraph',
        content: [{ type: 'text', text: '清河张氏，源自挥公。' }],
      },
      {
        type: 'heading',
        attrs: { level: 2 },
        content: [{ type: 'text', text: '第一节 迁徙' }],
      },
      {
        type: 'paragraph',
        content: [{ type: 'text', text: '自北而南，播迁四海。' }],
      },
    ],
  },
  citations: [],
  createdAt: '2026-12-30T00:00:00.000Z',
  updatedAt: '2026-12-30T00:00:00.000Z',
}

const LONG_ARTICLE_CONTENT = {
  type: 'doc',
  content: [
    {
      type: 'heading',
      attrs: { level: 1 },
      content: [{ type: 'text', text: '第一章 源流' }],
    },
    ...Array.from({ length: 18 }, (_, i) => ({
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: `源流正文段落 ${i + 1}：清河张氏，源自挥公，世系绵延。`,
        },
      ],
    })),
    {
      type: 'heading',
      attrs: { level: 2 },
      content: [{ type: 'text', text: '第一节 迁徙' }],
    },
    ...Array.from({ length: 24 }, (_, i) => ({
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: `迁徙正文段落 ${i + 1}：自北而南，播迁四海，枝繁叶茂。`,
        },
      ],
    })),
  ],
}

function ToolbarAndOutlineHarness({
  content = SAMPLE_ARTICLE.contentJson,
  onReady,
}: {
  content?: Record<string, unknown>
  onReady: (ed: Editor) => void
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const [outlineOpen, setOutlineOpen] = useState(true)
  const [tick, setTick] = useState(0)
  const editor = useEditor({
    extensions: createArticleExtensions({ withPagination: false }),
    content,
    onCreate: ({ editor: ed }) => onReady(ed),
    onSelectionUpdate: () => setTick((t) => t + 1),
    onTransaction: () => setTick((t) => t + 1),
  })

  return (
    <div
      style={{
        width: 1200,
        height: 500,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <WordToolbar
        editor={editor}
        isPreview={false}
        showOutlineToggle
        outlineOpen={outlineOpen}
        onToggleOutline={() => setOutlineOpen((v) => !v)}
        onOpenImageLibrary={() => {}}
      />
      <div
        style={{ position: 'relative', flex: 1, display: 'flex', minHeight: 0 }}
      >
        <div
          ref={scrollRef}
          data-testid='harness-scroll-container'
          style={{ flex: 1, overflowY: 'auto', padding: '16px 32px' }}
        >
          <EditorContent editor={editor} />
        </div>
        {outlineOpen && (
          <ArticleOutlineSidebar
            editor={editor}
            revisionTick={tick}
            scrollContainerRef={scrollRef}
            onClose={() => setOutlineOpen(false)}
          />
        )}
      </div>
    </div>
  )
}

async function waitForPaint(ms = 250) {
  await new Promise((r) => setTimeout(r, ms))
  await new Promise((r) =>
    requestAnimationFrame(() => requestAnimationFrame(r))
  )
}

describe('Google Docs single-row toolbar, page setup & right-drawer outline (ADR-0220)', () => {
  it('renders white single-row toolbar with code block & clear formatting, right drawer outline, and top-aligned jump', async () => {
    let editorRef: Editor | null = null
    const { container, unmount } = await render(
      <ToolbarAndOutlineHarness
        content={LONG_ARTICLE_CONTENT}
        onReady={(ed) => (editorRef = ed)}
      />
    )
    await waitForPaint()

    // White toolbar background & single-row height
    const toolbar = container.querySelector(
      '[data-testid="word-editor-toolbar"]'
    ) as HTMLElement
    expect(getComputedStyle(toolbar).backgroundColor).toBe('rgb(255, 255, 255)')
    const mainRow = container.querySelector(
      '[data-testid="word-toolbar-main-row"]'
    ) as HTMLElement
    expect(mainRow).not.toBeNull()
    expect(
      Math.round(mainRow.getBoundingClientRect().height)
    ).toBeLessThanOrEqual(48)

    // Outline is rendered as a right-side floating drawer
    const outlineAside = container.querySelector(
      '[data-testid="article-outline-sidebar"]'
    ) as HTMLElement
    expect(outlineAside).not.toBeNull()
    expect(outlineAside.getAttribute('data-drawer-side')).toBe('right')
    const scrollEl = container.querySelector(
      '[data-testid="harness-scroll-container"]'
    ) as HTMLElement
    expect(Math.round(outlineAside.getBoundingClientRect().right)).toBe(
      Math.round(scrollEl.getBoundingClientRect().right)
    )

    // Outline lists H1 and H2
    const outlineItems = container.querySelectorAll(
      '[data-testid^="article-outline-item-"]'
    )
    expect(outlineItems.length).toBe(2)
    expect(outlineItems[0].textContent).toContain('第一章 源流')
    expect(outlineItems[1].textContent).toContain('第一节 迁徙')

    // Clicking second outline item scrolls that heading to the TOP of the scroll container (~16px), not middle
    await userEvent.click(outlineItems[1] as HTMLElement)
    await waitForPaint(500)
    expect(editorRef!.isActive('heading', { level: 2 })).toBe(true)
    const h2 = container.querySelector('h2') as HTMLElement
    const offsetFromTop =
      h2.getBoundingClientRect().top - scrollEl.getBoundingClientRect().top
    expect(offsetFromTop).toBeGreaterThanOrEqual(0)
    expect(offsetFromTop).toBeLessThanOrEqual(48)

    // Code block & clear formatting buttons live directly on the single-row toolbar
    const codeBlockBtn = container.querySelector(
      '[data-testid="word-toolbar-code-block-btn"]'
    ) as HTMLElement
    const clearFmtBtn = container.querySelector(
      '[data-testid="word-toolbar-clear-format-btn"]'
    ) as HTMLElement
    expect(codeBlockBtn).not.toBeNull()
    expect(clearFmtBtn).not.toBeNull()
    await userEvent.click(codeBlockBtn)
    expect(editorRef!.isActive('codeBlock')).toBe(true)
    await userEvent.click(codeBlockBtn)
    expect(editorRef!.isActive('codeBlock')).toBe(false)

    // Toggle task list
    const taskBtn = container.querySelector(
      '[data-testid="word-toolbar-task-list-btn"]'
    ) as HTMLElement
    await userEvent.click(taskBtn)
    expect(editorRef!.isActive('taskList')).toBe(true)

    // Step font size + inside H1 (default 29px -> 32px)
    const incBtn = container.querySelector(
      '[data-testid="word-toolbar-font-size-inc"]'
    ) as HTMLElement
    editorRef!.chain().focus().setTextSelection({ from: 1, to: 4 }).run()
    await userEvent.click(incBtn)
    expect(editorRef!.getAttributes('textStyle')?.fontSize).toBe('32px')

    // Clear formatting clears fontSize mark
    await userEvent.click(clearFmtBtn)
    expect(editorRef!.getAttributes('textStyle')?.fontSize).toBeUndefined()

    // Format painter captures bold+color from source and applies on mouseup over target selection
    editorRef!
      .chain()
      .focus()
      .setTextSelection({ from: 1, to: 4 })
      .setBold()
      .setColor('#991B1B')
      .run()
    const painterBtn = container.querySelector(
      '[data-testid="word-toolbar-format-painter-btn"]'
    ) as HTMLElement
    await userEvent.click(painterBtn)
    expect(painterBtn.getAttribute('data-painter-mode')).toBe('once')

    // Simulate user dragging/selecting a target range inside the editor (mousedown -> drag select -> mouseup)
    editorRef!.view.dom.dispatchEvent(
      new MouseEvent('mousedown', { bubbles: true })
    )
    editorRef!.chain().focus().setTextSelection({ from: 10, to: 14 }).run()
    window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))

    await expect.poll(() => editorRef!.isActive('bold')).toBe(true)
    expect(editorRef!.getAttributes('textStyle')?.color).toBe('#991B1B')
    await expect
      .poll(() => painterBtn.getAttribute('data-painter-mode'))
      .toBe('off')

    await unmount()
  })

  it('switches WordArticleEditor from pageless to standalone landscape pages mode with preview-matched background', async () => {
    window.localStorage.clear()
    const { container, unmount } = await render(
      <div
        style={{
          width: 1280,
          height: 860,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <WordArticleEditor article={SAMPLE_ARTICLE} />
      </div>
    )
    await waitForPaint()

    const editorRoot = container.querySelector(
      '[data-testid="word-article-editor"]'
    ) as HTMLElement
    expect(editorRoot.getAttribute('data-page-mode')).toBe('pageless')
    expect(
      container.querySelector('[data-testid="word-toolbar-expand-btn"]')
    ).toBeNull()
    expect(
      container.querySelector('[data-testid="article-typography-popover-btn"]')
    ).toBeNull()

    // Open Page Setup dialog
    const pageSetupBtn = container.querySelector(
      '[data-testid="article-page-setup-btn"]'
    ) as HTMLElement
    await userEvent.click(pageSetupBtn)
    await waitForPaint()

    // Switch to 页面 tab, select 横向, pick 暖宣 (#FBF8F1), set left margin 30mm, confirm
    const pagesTab = document.querySelector(
      '[data-testid="page-setup-tab-pages"]'
    ) as HTMLElement
    await userEvent.click(pagesTab)
    const landscapeRadio = document.querySelector(
      '[data-testid="page-setup-orientation-landscape"]'
    ) as HTMLElement
    await userEvent.click(landscapeRadio)

    const colorTrigger = document.querySelector(
      '[data-testid="page-setup-color-trigger"]'
    ) as HTMLElement
    await userEvent.click(colorTrigger)
    const riceSwatch = document.querySelector(
      '[data-testid="page-setup-color-fbf8f1"]'
    ) as HTMLElement
    await userEvent.click(riceSwatch)

    const marginLeft = document.querySelector(
      '[data-testid="page-setup-margin-left"]'
    ) as HTMLInputElement
    await userEvent.fill(marginLeft, '30')

    const confirmBtn = document.querySelector(
      '[data-testid="page-setup-confirm-btn"]'
    ) as HTMLElement
    await userEvent.click(confirmBtn)
    await waitForPaint()

    expect(editorRoot.getAttribute('data-page-mode')).toBe('pages')
    const paper = container.querySelector(
      '[data-article-paper="true"]'
    ) as HTMLElement
    expect(paper).not.toBeNull()
    expect(paper.getAttribute('data-standalone-paper')).toBe('true')
    // No book Banxin overlay in standalone article editor
    expect(container.querySelector('[data-banxin-page]')).toBeNull()

    // Outer pages stage background matches preview canvas var(--lineage-canvas-bg)
    const stageScrollEl = paper.parentElement!.parentElement as HTMLElement
    const probe = document.createElement('div')
    probe.style.backgroundColor = 'var(--lineage-canvas-bg)'
    document.body.appendChild(probe)
    const previewBg = getComputedStyle(probe).backgroundColor
    probe.remove()
    expect(getComputedStyle(stageScrollEl).backgroundColor).toBe(previewBg)

    const prose = container.querySelector('.ProseMirror') as HTMLElement
    expect(prose.classList.contains('article-word-prose')).toBe(true)
    expect(prose.classList.contains('rm-with-pagination')).toBe(true)
    expect(getComputedStyle(prose).backgroundColor).toBe('rgb(251, 248, 241)')

    const paperRect = paper.getBoundingClientRect()
    expect(paperRect.width).toBeGreaterThan(
      DEFAULT_ARTICLE_PAGE_SETUP.paperSize === 'a4' ? 950 : 700
    )
    expect(
      container.querySelector('[data-testid="article-pages-zoom-pill"]')
    ).not.toBeNull()

    await unmount()
  })

  it('persists pageless custom background color and width from ArticlePageSetupDialog', async () => {
    const onConfirm = vi.fn()
    const { unmount } = await render(
      <ArticlePageSetupDialog
        open
        value={DEFAULT_ARTICLE_PAGE_SETUP}
        onOpenChange={() => {}}
        onConfirm={onConfirm}
        onSetDefault={() => {}}
      />
    )
    await waitForPaint()

    const bgTrigger = document.querySelector(
      '[data-testid="pageless-bg-trigger"]'
    ) as HTMLElement
    await userEvent.click(bgTrigger)
    const bambooSwatch = document.querySelector(
      '[data-testid="pageless-bg-e6f0ea"]'
    ) as HTMLElement
    await userEvent.click(bambooSwatch)

    const wideBtn = document.querySelector(
      '[data-testid="pageless-width-wide"]'
    ) as HTMLElement
    await userEvent.click(wideBtn)

    const confirmBtn = document.querySelector(
      '[data-testid="page-setup-confirm-btn"]'
    ) as HTMLElement
    await userEvent.click(confirmBtn)

    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(onConfirm.mock.calls[0][0]).toMatchObject({
      mode: 'pageless',
      pagelessBackgroundColor: '#E6F0EA',
      pagelessWidth: 'wide',
    })

    await unmount()
  })

  it('renders crisp black single-line tables with square corners, transparent cells, and hover-only resize bars', async () => {
    let editorRef: Editor | null = null
    const { container, unmount } = await render(
      <ToolbarAndOutlineHarness
        onReady={(ed) => {
          editorRef = ed
        }}
      />
    )
    await waitForPaint()
    expect(editorRef).not.toBeNull()

    editorRef!
      .chain()
      .focus()
      .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
      .run()
    await waitForPaint()

    const table = container.querySelector(
      'table.table-plus'
    ) as HTMLElement | null
    expect(table).not.toBeNull()

    const handles = Array.from(
      container.querySelectorAll('.handle')
    ) as HTMLElement[]
    expect(handles.length).toBeGreaterThanOrEqual(3)
    // Inner column handles are transparent hover-only vertical bars (not 12px #353535 circles)
    const firstHandleStyle = getComputedStyle(handles[0])
    expect(firstHandleStyle.borderRadius).toBe('0px')
    expect(firstHandleStyle.backgroundColor).toBe('rgba(0, 0, 0, 0)')
    expect(firstHandleStyle.opacity).toBe('0')
    // Trailing 100% right-edge handle is hidden
    expect(getComputedStyle(handles[handles.length - 1]).display).toBe('none')

    // Square corners, crisp 1.5px single-line black borders, no background fill or shadow (Google Docs style)
    const tableStyle = getComputedStyle(table!)
    expect(tableStyle.borderRadius).toBe('0px')
    expect(tableStyle.boxShadow).toBe('none')

    // tiptap-pagination-plus sets `display: contents` on `.rm-with-pagination table`,
    // so outer top & left borders must be painted on first-row / first-column cells.
    const rows = Array.from(table!.querySelectorAll('tr')) as HTMLElement[]
    expect(rows.length).toBeGreaterThanOrEqual(3)
    const firstRowCells = Array.from(rows[0].children) as HTMLElement[]
    const secondRowCells = Array.from(rows[1].children) as HTMLElement[]
    const expectCrispBorder = (width: string, color: string) => {
      // Chromium snaps 1.5px borders to 1px on DPR=1 headless runners while keeping 1.5px on HiDPI displays
      expect(['1px', '1.5px']).toContain(width)
      expect(color).toBe('rgb(0, 0, 0)')
    }

    const topLeftStyle = getComputedStyle(firstRowCells[0])
    expect(topLeftStyle.backgroundColor).toBe('rgba(0, 0, 0, 0)')
    expect(topLeftStyle.boxShadow).toBe('none')
    expectCrispBorder(topLeftStyle.borderTopWidth, topLeftStyle.borderTopColor)
    expectCrispBorder(
      topLeftStyle.borderLeftWidth,
      topLeftStyle.borderLeftColor
    )
    expectCrispBorder(
      topLeftStyle.borderRightWidth,
      topLeftStyle.borderRightColor
    )
    expectCrispBorder(
      topLeftStyle.borderBottomWidth,
      topLeftStyle.borderBottomColor
    )

    const topInnerStyle = getComputedStyle(firstRowCells[1])
    expectCrispBorder(
      topInnerStyle.borderTopWidth,
      topInnerStyle.borderTopColor
    )
    expect(topInnerStyle.borderLeftWidth).toBe('0px')
    expectCrispBorder(
      topInnerStyle.borderRightWidth,
      topInnerStyle.borderRightColor
    )
    expectCrispBorder(
      topInnerStyle.borderBottomWidth,
      topInnerStyle.borderBottomColor
    )

    const row2LeftStyle = getComputedStyle(secondRowCells[0])
    expect(row2LeftStyle.backgroundColor).toBe('rgba(0, 0, 0, 0)')
    expect(row2LeftStyle.borderTopWidth).toBe('0px')
    expectCrispBorder(
      row2LeftStyle.borderLeftWidth,
      row2LeftStyle.borderLeftColor
    )
    expectCrispBorder(
      row2LeftStyle.borderRightWidth,
      row2LeftStyle.borderRightColor
    )
    expectCrispBorder(
      row2LeftStyle.borderBottomWidth,
      row2LeftStyle.borderBottomColor
    )

    const row2InnerStyle = getComputedStyle(secondRowCells[1])
    expect(row2InnerStyle.borderTopWidth).toBe('0px')
    expect(row2InnerStyle.borderLeftWidth).toBe('0px')
    expectCrispBorder(
      row2InnerStyle.borderRightWidth,
      row2InnerStyle.borderRightColor
    )
    expectCrispBorder(
      row2InnerStyle.borderBottomWidth,
      row2InnerStyle.borderBottomColor
    )
    expect(row2InnerStyle.backgroundColor).toBe('rgba(0, 0, 0, 0)')

    await unmount()
  })

  it('supports in-place native read-only preview, minimal preview header, dynamic @page print, and removes book PDF export (ADR-0223)', async () => {
    window.localStorage.clear()
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {})
    const { container, unmount } = await render(
      <div
        style={{
          width: 1280,
          height: 860,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <WordArticleEditor article={SAMPLE_ARTICLE} />
      </div>
    )
    await waitForPaint()

    // Edit mode header exposes Preview & Print buttons (no old slice preview/PDF buttons)
    const previewBtn = container.querySelector(
      '[data-testid="article-preview-btn"]'
    ) as HTMLElement
    const printBtn = container.querySelector(
      '[data-testid="article-print-btn"]'
    ) as HTMLElement
    expect(previewBtn).not.toBeNull()
    expect(printBtn).not.toBeNull()
    expect(printBtn.textContent?.trim()).toBe('打印')
    expect(
      container.querySelector('[data-testid="article-slice-preview-btn"]')
    ).toBeNull()
    expect(
      container.querySelector('[data-testid="article-slice-pdf-btn"]')
    ).toBeNull()

    // Dynamic @page style tag reflects article's own default setup (A4 portrait, 25mm margins)
    const pageStyle = document.getElementById(
      'yunpu-article-print-page-style'
    ) as HTMLStyleElement
    expect(pageStyle).not.toBeNull()
    expect(pageStyle.textContent).toContain('size: 210mm 297mm;')
    expect(pageStyle.textContent).toContain('margin: 25mm 25mm 25mm 25mm;')

    // More -> Export submenu keeps Markdown/HTML and omits book PDF item
    const moreBtn = container.querySelector(
      '[data-testid="article-header-more-btn"]'
    ) as HTMLElement
    await userEvent.click(moreBtn)
    await waitForPaint(150)
    const exportSub = Array.from(
      document.querySelectorAll('[role="menuitem"]')
    ).find((el) => el.textContent?.includes('导出为')) as HTMLElement
    expect(exportSub).toBeDefined()
    await userEvent.hover(exportSub)
    await waitForPaint(150)
    const menuText = document.body.textContent ?? ''
    expect(menuText).toContain('Markdown (.md)')
    expect(menuText).toContain('HTML (.html)')
    expect(menuText).not.toContain('PDF 排版稿 (.pdf)')
    await userEvent.keyboard('{Escape}')
    await waitForPaint(100)

    // Enter native read-only preview in-place
    await userEvent.click(previewBtn)
    await waitForPaint(200)

    const editorRoot = container.querySelector(
      '[data-testid="word-article-editor"]'
    ) as HTMLElement
    expect(editorRoot.getAttribute('data-preview-mode')).toBe('true')
    const prose = container.querySelector('.ProseMirror') as HTMLElement
    expect(prose.getAttribute('contenteditable')).toBe('false')
    expect(
      container.querySelector('[data-testid="word-editor-toolbar"]')
    ).toBeNull()
    expect(
      container.querySelector('[data-testid="article-page-setup-btn"]')
    ).toBeNull()
    expect(
      container.querySelector('[data-testid="article-header-more-btn"]')
    ).toBeNull()

    // Preview header keeps only "返回编辑" and "打印"
    const exitPreviewBtn = container.querySelector(
      '[data-testid="article-exit-preview-btn"]'
    ) as HTMLElement
    const previewPrintBtn = container.querySelector(
      '[data-testid="article-print-btn"]'
    ) as HTMLElement
    expect(exitPreviewBtn).not.toBeNull()
    expect(previewPrintBtn).not.toBeNull()
    expect(container.querySelector('[data-banxin-page]')).toBeNull()

    // Print triggers native window.print()
    await userEvent.click(previewPrintBtn)
    expect(printSpy).toHaveBeenCalledTimes(1)

    // Exit preview restores editable state and toolbar
    await userEvent.click(exitPreviewBtn)
    await waitForPaint(200)
    expect(editorRoot.getAttribute('data-preview-mode')).toBe('false')
    expect(prose.getAttribute('contenteditable')).toBe('true')
    expect(
      container.querySelector('[data-testid="word-editor-toolbar"]')
    ).not.toBeNull()

    printSpy.mockRestore()
    await unmount()
  })

  it('defaults writing direction to horizontal, removes 随版式, and allows vertical mode strictly when pageSetup is pages', async () => {
    window.localStorage.removeItem('yunpu:article:page-setup-default:v1')

    const { container, unmount } = await render(
      <div
        style={{
          width: 1200,
          height: 760,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <WordArticleEditor
          article={{ ...SAMPLE_ARTICLE, id: 'art-writing-dir-1' }}
          bookName='测试族谱'
          volumeNo='卷一'
        />
      </div>
    )
    await waitForPaint()

    // 1. Default pageless mode: opens toolbar More menu -> no 随版式, vertical button disabled
    const moreBtn = container.querySelector(
      '[data-testid="word-toolbar-more-btn"]'
    ) as HTMLElement
    await userEvent.click(moreBtn)
    await waitForPaint(150)

    const popoverText = document.body.textContent ?? ''
    expect(popoverText).not.toContain('随版式')
    expect(popoverText).toContain('仅页面设置为「分页」时支持竖排')

    const horizBtn = document.querySelector(
      '[data-testid="article-writing-mode-horizontal"]'
    ) as HTMLButtonElement
    const vertBtn = document.querySelector(
      '[data-testid="article-writing-mode-vertical"]'
    ) as HTMLButtonElement
    expect(horizBtn).not.toBeNull()
    expect(vertBtn).not.toBeNull()
    expect(horizBtn.disabled).toBe(false)
    expect(vertBtn.disabled).toBe(true)

    // Close popover
    await userEvent.keyboard('{Escape}')
    await waitForPaint(100)

    // 2. Switch pageSetup to 分页 (pages)
    const pageSetupBtn = container.querySelector(
      '[data-testid="article-page-setup-btn"]'
    ) as HTMLElement
    await userEvent.click(pageSetupBtn)
    await waitForPaint(150)
    await userEvent.click(
      document.querySelector(
        '[data-testid="page-setup-tab-pages"]'
      ) as HTMLElement
    )
    await userEvent.click(
      document.querySelector(
        '[data-testid="page-setup-confirm-btn"]'
      ) as HTMLElement
    )
    await waitForPaint()

    // Still defaults to horizontal even though bookLayout.articleDirection is vertical
    const paper = container.querySelector(
      '[data-article-paper="true"]'
    ) as HTMLElement
    expect(paper).not.toBeNull()
    expect(paper.getAttribute('data-writing-mode')).toBe('horizontal')

    // Open toolbar More menu -> vertical button is now enabled
    await userEvent.click(
      container.querySelector(
        '[data-testid="word-toolbar-more-btn"]'
      ) as HTMLElement
    )
    await waitForPaint(150)
    const vertBtnPages = document.querySelector(
      '[data-testid="article-writing-mode-vertical"]'
    ) as HTMLButtonElement
    expect(vertBtnPages.disabled).toBe(false)
    await userEvent.click(vertBtnPages)
    await waitForPaint()

    expect(
      (
        container.querySelector('[data-article-paper="true"]') as HTMLElement
      ).getAttribute('data-writing-mode')
    ).toBe('vertical')

    // Close popover and switch back to 不分页 (pageless) -> resets to horizontal and disables vertical again
    await userEvent.keyboard('{Escape}')
    await waitForPaint(100)
    await userEvent.click(
      container.querySelector(
        '[data-testid="article-page-setup-btn"]'
      ) as HTMLElement
    )
    await waitForPaint(150)
    await userEvent.click(
      document.querySelector(
        '[data-testid="page-setup-tab-pageless"]'
      ) as HTMLElement
    )
    await userEvent.click(
      document.querySelector(
        '[data-testid="page-setup-confirm-btn"]'
      ) as HTMLElement
    )
    await waitForPaint()

    await userEvent.click(
      container.querySelector(
        '[data-testid="word-toolbar-more-btn"]'
      ) as HTMLElement
    )
    await waitForPaint(150)
    const vertBtnPageless = document.querySelector(
      '[data-testid="article-writing-mode-vertical"]'
    ) as HTMLButtonElement
    expect(vertBtnPageless.disabled).toBe(true)

    await unmount()
  })

  it('does not render contextual table subbar in WordToolbar when cursor is inside a table', async () => {
    const TABLE_ARTICLE: ArticleDocument = {
      ...SAMPLE_ARTICLE,
      id: 'art-gdocs-table-1',
      contentJson: {
        type: 'doc',
        content: [
          {
            type: 'table',
            content: [
              {
                type: 'tableRow',
                content: [
                  {
                    type: 'tableHeader',
                    content: [
                      {
                        type: 'paragraph',
                        content: [{ type: 'text', text: '列一' }],
                      },
                    ],
                  },
                  {
                    type: 'tableHeader',
                    content: [
                      {
                        type: 'paragraph',
                        content: [{ type: 'text', text: '列二' }],
                      },
                    ],
                  },
                ],
              },
              {
                type: 'tableRow',
                content: [
                  {
                    type: 'tableCell',
                    content: [
                      {
                        type: 'paragraph',
                        content: [{ type: 'text', text: '内容A' }],
                      },
                    ],
                  },
                  {
                    type: 'tableCell',
                    content: [
                      {
                        type: 'paragraph',
                        content: [{ type: 'text', text: '内容B' }],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    }

    const { container, unmount } = await render(
      <div
        style={{
          width: 1200,
          height: 760,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <WordArticleEditor
          article={TABLE_ARTICLE}
          bookName='测试族谱'
          volumeNo='卷一'
        />
      </div>
    )
    await waitForPaint(150)

    const firstCell = container.querySelector('td') as HTMLElement | null
    expect(firstCell).not.toBeNull()
    if (firstCell) {
      await userEvent.click(firstCell)
    }
    await waitForPaint(150)

    expect(
      container.querySelector('[data-testid="word-table-subbar"]')
    ).toBeNull()
    const toolbarEl = container.querySelector(
      '[data-testid="word-editor-toolbar"]'
    ) as HTMLElement | null
    expect(toolbarEl).not.toBeNull()
    expect(toolbarEl?.textContent ?? '').not.toContain('表格操作')
    expect(toolbarEl?.textContent ?? '').not.toContain('+行')

    await unmount()
  })

  it('copies and cuts inline text then pastes inline without inserting extra paragraph breaks above or below', async () => {
    clearInternalClipboard()
    let editorRef: Editor | null = null
    const { unmount } = await render(
      <ToolbarAndOutlineHarness
        content={{
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [
                { type: 'text', text: '清河' },
                { type: 'text', text: '张氏', marks: [{ type: 'bold' }] },
                { type: 'text', text: '，源自挥公。' },
              ],
            },
          ],
        }}
        onReady={(ed) => {
          editorRef = ed
        }}
      />
    )
    await waitForPaint()
    expect(editorRef).not.toBeNull()

    // 1. Copy inline bold text "张氏" (pos 3..5) and paste before "。" (pos 10)
    editorRef!.chain().focus().setTextSelection({ from: 3, to: 5 }).run()
    const copied = await copySelectionFromEditor(editorRef!)
    expect(copied).toBe(true)
    expect(getInternalClipboard()?.html).toBe('<strong>张氏</strong>')

    editorRef!.chain().focus().setTextSelection(10).run()
    const pastedAfterCopy = await pasteIntoEditor(editorRef!, false)
    expect(pastedAfterCopy).toBe(true)
    await waitForPaint(100)

    expect(editorRef!.state.doc.childCount).toBe(1)
    expect(editorRef!.state.doc.firstChild?.textContent).toBe(
      '清河张氏，源自挥公张氏。'
    )
    expect(editorRef!.getHTML()).not.toContain('</p><p>')

    // 2. Cut inline text "源自" (pos 6..8) and paste at the end before "。"
    editorRef!.chain().focus().setTextSelection({ from: 6, to: 8 }).run()
    const cut = await cutSelectionFromEditor(editorRef!)
    expect(cut).toBe(true)
    expect(editorRef!.state.doc.firstChild?.textContent).toBe(
      '清河张氏，挥公张氏。'
    )

    const beforePeriodPos = editorRef!.state.doc.content.size - 2
    editorRef!.chain().focus().setTextSelection(beforePeriodPos).run()
    const pastedAfterCut = await pasteIntoEditor(editorRef!, false)
    expect(pastedAfterCut).toBe(true)
    await waitForPaint(100)

    expect(editorRef!.state.doc.childCount).toBe(1)
    expect(editorRef!.state.doc.firstChild?.textContent).toBe(
      '清河张氏，挥公张氏源自。'
    )

    clearInternalClipboard()
    await unmount()
  })
})
