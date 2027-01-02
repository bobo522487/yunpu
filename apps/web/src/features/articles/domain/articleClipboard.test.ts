import { Schema } from '@tiptap/pm/model'
import { EditorState, TextSelection } from '@tiptap/pm/state'
import type { Editor } from '@tiptap/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import {
  buildClipboardDeniedMessage,
  clearInternalClipboard,
  copySelectionFromEditor,
  cutSelectionFromEditor,
  getInternalClipboard,
  pasteIntoEditor,
  primeClipboardReadPermission,
  queryClipboardReadPermission,
  setInternalClipboard,
} from './articleClipboard'

const testSchema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: {
      group: 'block',
      content: 'inline*',
      toDOM: () => ['p', 0],
      parseDOM: [{ tag: 'p' }],
    },
    text: { group: 'inline' },
  },
  marks: {
    bold: {
      toDOM: () => ['strong', 0],
      parseDOM: [{ tag: 'strong' }],
    },
  },
})

function createProseMirrorMockEditor(
  initialDoc: ReturnType<typeof testSchema.node>
) {
  let state = EditorState.create({ schema: testSchema, doc: initialDoc })

  const editor = {
    get state() {
      return state
    },
    schema: testSchema,
    commands: {
      focus: vi.fn(() => true),
    },
    view: {
      dispatch: (tr: typeof state.tr) => {
        state = state.apply(tr)
      },
    },
    chain: () => ({
      focus: () => ({
        deleteSelection: () => ({
          run: () => {
            state = state.apply(state.tr.deleteSelection())
            return true
          },
        }),
        insertContent: (content: string) => ({
          run: () => {
            state = state.apply(state.tr.insertText(content))
            return true
          },
        }),
      }),
    }),
    setSelection(from: number, to: number) {
      state = state.apply(
        state.tr.setSelection(TextSelection.create(state.doc, from, to))
      )
    },
  }

  return editor
}

describe('articleClipboard', () => {
  beforeEach(() => {
    clearInternalClipboard()
  })

  test('stores and clears internal clipboard payload', () => {
    expect(getInternalClipboard()).toBeNull()
    setInternalClipboard({
      text: '苏氏族谱',
      html: '<strong>苏氏族谱</strong>',
    })
    expect(getInternalClipboard()).toEqual({
      text: '苏氏族谱',
      html: '<strong>苏氏族谱</strong>',
    })
    clearInternalClipboard()
    expect(getInternalClipboard()).toBeNull()
  })

  test('copy and paste inline selection keeps text inline without splitting paragraphs', async () => {
    const doc = testSchema.node('doc', null, [
      testSchema.node('paragraph', null, [
        testSchema.text('清河'),
        testSchema.text('张氏', [testSchema.marks.bold.create()]),
        testSchema.text('，源自挥公。'),
      ]),
    ])
    const editor = createProseMirrorMockEditor(doc)
    // Select "张氏" (pos 3..5)
    editor.setSelection(3, 5)

    const copied = await copySelectionFromEditor(editor as unknown as Editor)
    expect(copied).toBe(true)
    const payload = getInternalClipboard()
    expect(payload?.text).toBe('张氏')
    expect(payload?.slice?.openStart).toBe(1)
    expect(payload?.slice?.openEnd).toBe(1)

    // Move caret after "挥公" (pos 10) and paste
    editor.setSelection(10, 10)
    const pasted = await pasteIntoEditor(editor as unknown as Editor, false)
    expect(pasted).toBe(true)

    // Must remain a single paragraph with zero extra newlines above or below
    expect(editor.state.doc.childCount).toBe(1)
    expect(editor.state.doc.firstChild?.textContent).toBe(
      '清河张氏，源自挥公张氏。'
    )
  })

  test('cut and paste inline selection removes original text and pastes inline without extra newlines', async () => {
    const doc = testSchema.node('doc', null, [
      testSchema.node('paragraph', null, [
        testSchema.text('清河张氏，源自挥公。'),
      ]),
    ])
    const editor = createProseMirrorMockEditor(doc)
    // Select "张氏" (pos 3..5)
    editor.setSelection(3, 5)

    const cut = await cutSelectionFromEditor(editor as unknown as Editor)
    expect(cut).toBe(true)
    expect(editor.state.doc.firstChild?.textContent).toBe('清河，源自挥公。')

    // Move caret before "。" (pos 8) and paste
    editor.setSelection(8, 8)
    const pasted = await pasteIntoEditor(editor as unknown as Editor, false)
    expect(pasted).toBe(true)

    expect(editor.state.doc.childCount).toBe(1)
    expect(editor.state.doc.firstChild?.textContent).toBe(
      '清河，源自挥公张氏。'
    )
  })

  test('copy and paste multi-paragraph selection preserves paragraph boundary', async () => {
    const doc = testSchema.node('doc', null, [
      testSchema.node('paragraph', null, [testSchema.text('第一段')]),
      testSchema.node('paragraph', null, [testSchema.text('第二段')]),
      testSchema.node('paragraph', null, [testSchema.text('目标：')]),
    ])
    const editor = createProseMirrorMockEditor(doc)
    // Select from "第一段" to "第二段" (pos 1..9)
    editor.setSelection(1, 9)

    await copySelectionFromEditor(editor as unknown as Editor)

    // Move caret to end of "目标：" (pos 14) and paste
    editor.setSelection(14, 14)
    await pasteIntoEditor(editor as unknown as Editor, false)

    expect(editor.state.doc.childCount).toBe(4)
    expect(editor.state.doc.child(2).textContent).toBe('目标：第一段')
    expect(editor.state.doc.child(3).textContent).toBe('第二段')
  })

  test('primeClipboardReadPermission calls readText only when permission state is prompt', async () => {
    const readTextPrompt = vi.fn().mockResolvedValue('hello')
    await primeClipboardReadPermission({
      clipboard: { readText: readTextPrompt } as unknown as Clipboard,
      permissions: {
        query: vi.fn().mockResolvedValue({ state: 'prompt' }),
      } as unknown as Permissions,
    })
    expect(readTextPrompt).toHaveBeenCalledTimes(1)

    const readTextGranted = vi.fn().mockResolvedValue('hello')
    await primeClipboardReadPermission({
      clipboard: { readText: readTextGranted } as unknown as Clipboard,
      permissions: {
        query: vi.fn().mockResolvedValue({ state: 'granted' }),
      } as unknown as Permissions,
    })
    expect(readTextGranted).not.toHaveBeenCalled()

    const readTextDenied = vi.fn().mockResolvedValue('hello')
    await primeClipboardReadPermission({
      clipboard: { readText: readTextDenied } as unknown as Clipboard,
      permissions: {
        query: vi.fn().mockResolvedValue({ state: 'denied' }),
      } as unknown as Permissions,
    })
    expect(readTextDenied).not.toHaveBeenCalled()
  })

  test('queryClipboardReadPermission and buildClipboardDeniedMessage produce actionable guidance', async () => {
    expect(await queryClipboardReadPermission(undefined)).toBe('unsupported')
    expect(
      buildClipboardDeniedMessage({
        isSecureContext: false,
        permissionState: 'unsupported',
      })
    ).toContain('HTTPS')
    expect(
      buildClipboardDeniedMessage({
        isSecureContext: true,
        permissionState: 'denied',
      })
    ).toContain('地址栏左侧图标')
  })
})
