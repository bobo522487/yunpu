/**
 * 中文 / CJK 输入法（IME）组合态判定与同步保护工具。
 */

export function isImeComposingKeyEvent(
  event: Pick<KeyboardEvent, 'isComposing' | 'keyCode'>,
): boolean {
  return Boolean(event.isComposing || event.keyCode === 229);
}

export function isEditorComposing(
  editor: { view?: { composing?: boolean } } | null | undefined,
  composingFlag = false,
): boolean {
  return Boolean(composingFlag || editor?.view?.composing);
}

export function shouldSyncExternalArticleContent(params: {
  hasPendingEdit: boolean;
  isComposing: boolean;
  editorJson: unknown;
  externalJson: unknown;
}): boolean {
  if (params.isComposing || params.hasPendingEdit) {
    return false;
  }
  return (
    JSON.stringify(params.editorJson) !== JSON.stringify(params.externalJson)
  );
}
