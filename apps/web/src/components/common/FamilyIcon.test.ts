import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FamilyIcon } from './FamilyIcon';
import { resolveFamilySealText } from './familyIconUtils';

describe('FamilyIcon 堂号印章 LOGO 渲染', () => {
  it('resolveFamilySealText 优先取家族堂号，其次最新谱书封面堂号，无堂号回退「宗谱珍藏」', () => {
    expect(resolveFamilySealText({ hallName: '聚兴堂' })).toBe('聚兴堂印');
    expect(resolveFamilySealText({ hallName: '百忍' })).toBe('百忍之印');
    expect(resolveFamilySealText({ hallName: '颍川聚兴堂' })).toBe('颍川聚兴');
    expect(resolveFamilySealText({ hallName: '聚' })).toBe('聚氏珍藏');
    expect(
      resolveFamilySealText({
        hallName: '   ',
        latestBookCover: {
          bookName: '文祥宗谱',
          hallName: '文祥堂',
          compilationDate: '',
          layoutConfig: {},
        },
      }),
    ).toBe('文祥堂印');
    expect(resolveFamilySealText({ hallName: '' })).toBe('宗谱珍藏');
    expect(resolveFamilySealText(null)).toBe('宗谱珍藏');
  });

  it('有堂号时渲染封面同源朱文方印（如「聚兴堂印」），无堂号时回退默认「宗谱珍藏」方印', () => {
    const withHall = renderToStaticMarkup(
      React.createElement(FamilyIcon, {
        project: {
          id: 'proj-1',
          name: '桐梓毛台陈氏',
          surname: '陈',
          hallName: '聚兴堂',
        },
        size: 'md',
      }),
    );
    expect(withHall).toContain('data-testid="family-icon"');
    expect(withHall).toContain('data-icon-kind="seal"');
    expect(withHall).toContain('data-seal-text="聚兴堂印"');
    expect(withHall).toContain('aria-label="聚兴堂印"');
    expect(withHall).toContain('<svg');
    expect(withHall).toContain('width="34"');

    const withoutHall = renderToStaticMarkup(
      React.createElement(FamilyIcon, {
        project: {
          id: 'proj-2',
          name: '新建陈氏',
          surname: '陈',
          hallName: '',
        },
        size: 'lg',
      }),
    );
    expect(withoutHall).toContain('data-testid="family-icon"');
    expect(withoutHall).toContain('data-icon-kind="seal"');
    expect(withoutHall).toContain('data-seal-text="宗谱珍藏"');
    expect(withoutHall).toContain('aria-label="宗谱珍藏"');
    expect(withoutHall).toContain('width="48"');

    const emptyProject = renderToStaticMarkup(
      React.createElement(FamilyIcon, {
        project: null,
        size: 'md',
      }),
    );
    expect(emptyProject).toContain('data-seal-text="宗谱珍藏"');
  });
});
