import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isEditorComposing,
  isImeComposingKeyEvent,
  shouldSyncExternalArticleContent,
} from '../domain/imeGuard';
import { createSuggestionRender } from './suggestionRender';

describe('谱文编辑器中文输入法（IME）兼容回归测试', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('Suggestion 浮层在中文输入法组合态（isComposing / keyCode=229）下不得拦截 Enter/ArrowDown/Escape', () => {
    const onSelect = vi.fn();
    const renderFactory = createSuggestionRender<{ id: string; title: string }>(
      (props) => ({
        items: props.items,
        onSelect,
      }),
    );
    const lifecycle = renderFactory();

    const makeKeyEvent = (
      key: string,
      opts: { isComposing?: boolean; keyCode?: number } = {},
    ) =>
      ({
        key,
        isComposing: Boolean(opts.isComposing),
        keyCode: opts.keyCode ?? 0,
      }) as unknown as KeyboardEvent;

    expect(
      lifecycle.onKeyDown({
        event: makeKeyEvent('Escape', { isComposing: true }),
        view: {} as never,
        range: { from: 0, to: 1 },
      }),
    ).toBe(false);

    expect(
      lifecycle.onKeyDown({
        event: makeKeyEvent('Escape', { keyCode: 229 }),
        view: {} as never,
        range: { from: 0, to: 1 },
      }),
    ).toBe(false);

    expect(
      lifecycle.onKeyDown({
        event: makeKeyEvent('Enter', { isComposing: true }),
        view: {} as never,
        range: { from: 0, to: 1 },
      }),
    ).toBe(false);

    expect(
      lifecycle.onKeyDown({
        event: makeKeyEvent('Escape', { isComposing: false }),
        view: {} as never,
        range: { from: 0, to: 1 },
      }),
    ).toBe(true);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('IME 组合态期间严禁外部 setContent 覆盖正文，且正确识别 view.composing 与本地标志', () => {
    expect(isImeComposingKeyEvent({ isComposing: true, keyCode: 13 })).toBe(
      true,
    );
    expect(isImeComposingKeyEvent({ isComposing: false, keyCode: 229 })).toBe(
      true,
    );
    expect(isImeComposingKeyEvent({ isComposing: false, keyCode: 13 })).toBe(
      false,
    );

    expect(isEditorComposing({ view: { composing: true } }, false)).toBe(true);
    expect(isEditorComposing({ view: { composing: false } }, true)).toBe(true);
    expect(isEditorComposing({ view: { composing: false } }, false)).toBe(
      false,
    );

    // 组合态期间即使外部 contentJson 与当前不同，也必须阻止 setContent 打断中文拼写
    expect(
      shouldSyncExternalArticleContent({
        hasPendingEdit: false,
        isComposing: true,
        editorJson: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'ni' }] }] },
        externalJson: { type: 'doc', content: [{ type: 'paragraph' }] },
      }),
    ).toBe(false);

    // 组合态结束且无待保存编辑时，外部版本恢复仍正常触发同步
    expect(
      shouldSyncExternalArticleContent({
        hasPendingEdit: false,
        isComposing: false,
        editorJson: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '旧稿' }] }] },
        externalJson: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '恢复稿' }] }] },
      }),
    ).toBe(true);
  });
});
