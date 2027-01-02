import { DOMSerializer, type Fragment, type Slice } from '@tiptap/pm/model'
import type { Editor } from '@tiptap/react'
import { toast } from 'sonner'

export interface InternalClipboardPayload {
  text: string
  html?: string
  slice?: Slice
}

export type ClipboardPermissionState =
  'granted' | 'prompt' | 'denied' | 'unsupported'

let internalClipboard: InternalClipboardPayload | null = null

export function getInternalClipboard(): InternalClipboardPayload | null {
  return internalClipboard
}

export function setInternalClipboard(
  payload: InternalClipboardPayload | null
): void {
  internalClipboard = payload
}

export function clearInternalClipboard(): void {
  internalClipboard = null
}

export async function queryClipboardReadPermission(
  nav: Pick<Navigator, 'permissions'> | undefined = typeof navigator !==
  'undefined'
    ? navigator
    : undefined
): Promise<ClipboardPermissionState> {
  if (!nav?.permissions?.query) return 'unsupported'
  try {
    const status = await nav.permissions.query({
      name: 'clipboard-read' as PermissionName,
    })
    if (
      status.state === 'granted' ||
      status.state === 'prompt' ||
      status.state === 'denied'
    ) {
      return status.state
    }
    return 'unsupported'
  } catch {
    return 'unsupported'
  }
}

/**
 * Triggers the browser's native "Allow / Block clipboard read" permission prompt
 * proactively during a copy/cut user gesture when permission is still in `prompt` state.
 */
export async function primeClipboardReadPermission(
  nav:
    | Partial<Pick<Navigator, 'clipboard' | 'permissions'>>
    | undefined = typeof navigator !== 'undefined' ? navigator : undefined
): Promise<void> {
  if (!nav?.clipboard?.readText) return
  const state = await queryClipboardReadPermission(
    nav as Pick<Navigator, 'permissions'>
  )
  if (state === 'prompt') {
    try {
      await nav.clipboard.readText()
    } catch {
      // User dismissed or blocked the prompt; paste flow will handle fallback cleanly
    }
  }
}

function unwrapSingleOpenTextblock(slice: Slice): Fragment {
  let fragment = slice.content
  let openDepth = Math.min(slice.openStart, slice.openEnd)

  while (openDepth > 0 && fragment.childCount === 1) {
    const onlyChild = fragment.firstChild
    if (!onlyChild) break
    fragment = onlyChild.content
    openDepth -= 1
    if (onlyChild.isTextblock) {
      break
    }
  }

  return fragment
}

export function serializeSliceHtml(
  editor: Editor,
  slice: Slice
): string | undefined {
  if (typeof document === 'undefined') return undefined
  try {
    const serializer = DOMSerializer.fromSchema(editor.schema)
    const fragment = serializer.serializeFragment(
      unwrapSingleOpenTextblock(slice)
    )
    const container = document.createElement('div')
    container.appendChild(fragment)
    return container.innerHTML || undefined
  } catch {
    return undefined
  }
}

async function writeSystemClipboard(text: string): Promise<void> {
  if (!text) return
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return
    }
  } catch {
    // fall through to execCommand
  }
  try {
    document.execCommand('copy')
  } catch {
    // ignore legacy fallback failure
  }
}

export async function copySelectionFromEditor(
  editor: Editor
): Promise<boolean> {
  const { from, to, empty } = editor.state.selection
  if (empty) return false
  const text = editor.state.doc.textBetween(from, to, '\n')
  if (!text) return false

  const slice = editor.state.selection.content()
  const html = serializeSliceHtml(editor, slice)
  setInternalClipboard({ text, html, slice })
  await writeSystemClipboard(text)
  void primeClipboardReadPermission()
  return true
}

export async function cutSelectionFromEditor(editor: Editor): Promise<boolean> {
  const { from, to, empty } = editor.state.selection
  if (empty) return false
  const text = editor.state.doc.textBetween(from, to, '\n')
  if (!text) return false

  const slice = editor.state.selection.content()
  const html = serializeSliceHtml(editor, slice)
  setInternalClipboard({ text, html, slice })
  await writeSystemClipboard(text)
  editor.chain().focus().deleteSelection().run()
  void primeClipboardReadPermission()
  return true
}

function insertPlainText(editor: Editor, text: string): void {
  const lines = text.split(/\r?\n/)
  if (lines.length === 1) {
    editor.chain().focus().insertContent(lines[0]).run()
    return
  }
  editor
    .chain()
    .focus()
    .insertContent(
      lines.map((line) => ({
        type: 'paragraph',
        content: line ? [{ type: 'text', text: line }] : [],
      }))
    )
    .run()
}

function insertInternalRichContent(
  editor: Editor,
  payload: InternalClipboardPayload
): void {
  if (payload.slice) {
    editor.commands.focus()
    const tr = editor.state.tr.replaceSelection(payload.slice).scrollIntoView()
    editor.view.dispatch(tr)
    return
  }
  editor
    .chain()
    .focus()
    .insertContent(payload.html || payload.text)
    .run()
}

export function buildClipboardDeniedMessage(params: {
  isSecureContext: boolean
  permissionState: ClipboardPermissionState
}): string {
  if (!params.isSecureContext) {
    return '当前非 HTTPS 安全环境，浏览器限制读取系统剪贴板，请直接使用 Ctrl/Cmd + V 粘贴'
  }
  if (params.permissionState === 'denied') {
    return '已屏蔽剪贴板读取权限，可点击浏览器地址栏左侧图标重新允许，或直接使用 Ctrl/Cmd + V 粘贴'
  }
  return '浏览器未授权剪贴板读取，请直接使用 Ctrl/Cmd + V 粘贴'
}

export async function pasteIntoEditor(
  editor: Editor,
  plainOnly: boolean
): Promise<boolean> {
  // 1. Prefer live system clipboard (also triggers native browser Allow/Block prompt on first use)
  if (typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
    try {
      const text = await navigator.clipboard.readText()
      if (text) {
        if (
          !plainOnly &&
          internalClipboard &&
          internalClipboard.text === text &&
          (internalClipboard.slice || internalClipboard.html)
        ) {
          insertInternalRichContent(editor, internalClipboard)
        } else {
          insertPlainText(editor, text)
        }
        return true
      }
      return false
    } catch {
      // Fall through to internal clipboard fallback
    }
  }

  // 2. Fallback to in-app clipboard cache (works even when clipboard-read is denied or HTTP)
  if (internalClipboard && internalClipboard.text) {
    if (plainOnly) {
      insertPlainText(editor, internalClipboard.text)
    } else {
      insertInternalRichContent(editor, internalClipboard)
    }
    return true
  }

  // 3. Actionable guidance when neither system nor internal clipboard is available
  const permissionState = await queryClipboardReadPermission()
  const isSecureContext =
    typeof window !== 'undefined' ? Boolean(window.isSecureContext) : true
  toast.info(
    buildClipboardDeniedMessage({
      isSecureContext,
      permissionState,
    })
  )
  return false
}
