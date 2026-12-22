import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FamilyIcon } from './FamilyIcon';
import {
  hasFamilyCoverThumbnail,
  resolveFamilySealChar,
} from './familyIconUtils';

describe('FamilyIcon 辅助函数与缩略图渲染 (ADR-0156)', () => {
  it('resolveFamilySealChar 优先取姓氏首字并支持空白回退', () => {
    expect(resolveFamilySealChar({ surname: '欧阳', name: '清河张氏' })).toBe(
      '欧',
    );
    expect(resolveFamilySealChar({ surname: '   ', name: ' 清河张氏 ' })).toBe(
      '清',
    );
    expect(resolveFamilySealChar({ surname: '', name: '' })).toBe('谱');
    expect(resolveFamilySealChar(null)).toBe('谱');
  });

  it('hasFamilyCoverThumbnail 在存在家族时返回 true，无家族时返回 false', () => {
    expect(hasFamilyCoverThumbnail(null)).toBe(false);
    expect(hasFamilyCoverThumbnail(undefined)).toBe(false);
    expect(hasFamilyCoverThumbnail({ id: '', name: '   ' })).toBe(false);
    expect(hasFamilyCoverThumbnail({ id: 'proj-1', name: '清河张氏' })).toBe(
      true,
    );
    expect(hasFamilyCoverThumbnail({ name: '新建陈氏' })).toBe(true);
  });

  it('有家族时渲染古籍封面微缩图（cover），无家族时回退默认朱砂印章图标（seal）', () => {
    const withFamily = renderToStaticMarkup(
      React.createElement(FamilyIcon, {
        project: {
          id: 'proj-1',
          name: '桐梓毛台陈氏',
          surname: '陈',
          hallName: '聚兴堂',
          defaultLayoutConfig: {
            publishingMeta: {
              pageTemplates: { cover: 'indigo_gold' },
            },
          },
        },
        size: 'md',
      }),
    );
    expect(withFamily).toContain('data-testid="family-icon"');
    expect(withFamily).toContain('data-icon-kind="cover"');
    expect(withFamily).toContain('桐梓毛台陈氏');

    const withoutFamily = renderToStaticMarkup(
      React.createElement(FamilyIcon, {
        project: null,
        size: 'md',
      }),
    );
    expect(withoutFamily).toContain('data-testid="family-icon"');
    expect(withoutFamily).toContain('data-icon-kind="seal"');
    expect(withoutFamily).toContain('谱');
  });
});
