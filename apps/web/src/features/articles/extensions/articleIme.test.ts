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

  it('PostgreSQL jsonb 自动保存回写导致对象键顺序重排时，不得误判为外部变更而触发 setContent 清空选区', () => {
    // 模拟用户选中文本并修改字体后，TipTap editor.getJSON() 的原始键序
    const editorJson = {
      type: 'doc',
      attrs: { writingMode: 'horizontal' },
      content: [
        {
          type: 'paragraph',
          attrs: { textAlign: 'left' },
          content: [
            {
              type: 'text',
              marks: [
                {
                  type: 'textStyle',
                  attrs: {
                    fontFamily: "'Kaiti SC', 'KaiTi', serif",
                    fontSize: null,
                    color: null,
                  },
                },
              ],
              text: '苏氏族谱引',
            },
          ],
        },
      ],
    };

    // 模拟 PostgreSQL jsonb 存储并返回后的重排键序（按 key 长度升序 + 字典序）
    const serverJsonbReordered = {
      type: 'doc',
      attrs: { writingMode: 'horizontal' },
      content: [
        {
          type: 'paragraph',
          attrs: { textAlign: 'left' },
          content: [
            {
              text: '苏氏族谱引',
              type: 'text',
              marks: [
                {
                  type: 'textStyle',
                  attrs: {
                    color: null,
                    fontSize: null,
                    fontFamily: "'Kaiti SC', 'KaiTi', serif",
                  },
                },
              ],
            },
          ],
        },
      ],
    };

    expect(
      shouldSyncExternalArticleContent({
        hasPendingEdit: false,
        isComposing: false,
        editorJson,
        externalJson: serverJsonbReordered,
      }),
    ).toBe(false);
  });
});
