import { beforeEach, describe, expect, test } from 'vitest';
import {
  buildDefaultStoredTemplates,
  useArticleTemplateStore,
} from './useArticleTemplateStore';

describe('useArticleTemplateStore', () => {
  beforeEach(() => {
    useArticleTemplateStore.getState().resetDefaults();
  });

  test('loads grouped default templates excluding blank', () => {
    const { templates, hasCustomized } = useArticleTemplateStore.getState();
    expect(hasCustomized).toBe(false);
    expect(templates.length).toBeGreaterThanOrEqual(6);
    expect(templates.some((t) => t.id === 'blank')).toBe(false);
    expect(new Set(templates.map((t) => t.category))).toEqual(
      new Set(['卷首体例', '宗族文化', '传记附录']),
    );
  });

  test('supports add, rename, update, delete, and resetDefaults', () => {
    const store = useArticleTemplateStore.getState();
    const created = store.addTemplate({
      name: '详细世系表',
      category: '传记附录',
      description: '包含生卒年月及简介',
      customHtml: '<h2>世系图</h2><p>正文</p>',
    });

    expect(
      useArticleTemplateStore.getState().templates.some((t) => t.id === created.id),
    ).toBe(true);
    expect(useArticleTemplateStore.getState().hasCustomized).toBe(true);

    useArticleTemplateStore.getState().renameTemplate(created.id, '苏氏世系表');
    expect(
      useArticleTemplateStore.getState().templates.find((t) => t.id === created.id)?.name,
    ).toBe('苏氏世系表');

    useArticleTemplateStore.getState().updateTemplate(created.id, {
      description: '新版简介',
      customHtml: '<p>新内容</p>',
    });
    expect(
      useArticleTemplateStore.getState().templates.find((t) => t.id === created.id)
        ?.description,
    ).toBe('新版简介');

    useArticleTemplateStore.getState().deleteTemplate(created.id);
    expect(
      useArticleTemplateStore.getState().templates.some((t) => t.id === created.id),
    ).toBe(false);

    useArticleTemplateStore.getState().resetDefaults();
    expect(useArticleTemplateStore.getState().templates).toEqual(
      buildDefaultStoredTemplates(),
    );
    expect(useArticleTemplateStore.getState().hasCustomized).toBe(false);
  });
});
