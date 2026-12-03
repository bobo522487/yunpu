// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { Editor } from '@tiptap/core';
import { createArticleExtensions } from '../extensions/createArticleExtensions';
import {
  convertChineseScript,
  convertEditorChineseScript,
} from './chineseScript';

describe('chineseScript', () => {
  it('converts simplified Chinese phrases to traditional and back accurately', async () => {
    const simplified = '清河张氏重修家谱，记录家族历史与后代源流。';
    const traditional = await convertChineseScript(simplified, 'traditional');
    expect(traditional).toBe('清河張氏重修家譜，記錄家族歷史與後代源流。');

    const roundTrip = await convertChineseScript(traditional, 'simplified');
    expect(roundTrip).toBe(simplified);
  });

  it('converts TipTap editor text nodes in one undoable transaction while preserving marks and mentions', async () => {
    const editor = new Editor({
      extensions: createArticleExtensions(),
      content: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: '重修', marks: [{ type: 'bold' }] },
              {
                type: 'personMention',
                attrs: { personId: 'p1', chartId: 'c1', fallbackName: '张公' },
              },
              { type: 'text', text: '家谱历史' },
            ],
          },
        ],
      },
    });

    const changed = await convertEditorChineseScript(editor, 'traditional');
    expect(changed).toBe(1);

    const json = editor.getJSON();
    const children = json.content?.[0]?.content ?? [];
    expect(children[0]).toMatchObject({
      type: 'text',
      text: '重修',
      marks: [{ type: 'bold' }],
    });
    expect(children[1]).toMatchObject({
      type: 'personMention',
      attrs: { personId: 'p1', chartId: 'c1' },
    });
    expect(children[2]).toMatchObject({
      type: 'text',
      text: '家譜歷史',
    });

    editor.commands.undo();
    expect(editor.getJSON().content?.[0]?.content?.[2]).toMatchObject({
      type: 'text',
      text: '家谱历史',
    });

    editor.destroy();
  });
});
