import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';
import type { PersonDto } from '../api';
import { PersonEventSubView } from './PersonEventSubView';
import { PersonEventsSection } from './PersonEventsSection';
import { PersonVitalsSection } from './PersonVitalsSection';

function makePerson(overrides: Partial<PersonDto> = {}): PersonDto {
  return {
    id: 'p-1',
    projectId: 'proj-1',
    lineageId: 'lin-1',
    displayName: '陈明德',
    surname: '陈',
    sex: 'male',
    birthYear: null,
    deathYear: null,
    isLiving: true,
    generationWord: '明',
    relationTitle: null,
    biography: null,
    notes: null,
    avatarKey: null,
    version: 1,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    events: [],
    names: [],
    ...overrides,
  };
}

describe('PersonVitalsSection (ADR-0228)', () => {
  it('默认合并显示姓名、隐藏字辈与生卒葬，点击姓名原地展开双输入框且失焦切换不误收起', async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    const { getByTestId, container } = await render(
      <PersonVitalsSection
        person={makePerson()}
        clanSurname="陈"
        onSaveVitalMutation={onSave}
      />,
    );

    const display = getByTestId('vital-name-display');
    await expect.element(display).toHaveTextContent('陈明德');
    expect(container.querySelector('[data-testid="vital-input-generation-word"]')).toBeNull();
    expect(container.querySelector('[data-testid="vital-cell-birth"]')).toBeNull();
    expect(container.querySelector('[data-testid="vital-cell-death"]')).toBeNull();
    expect(container.querySelector('[data-testid="vital-cell-burial"]')).toBeNull();

    // 点击姓名展开姓氏 + 名字输入框
    await userEvent.click(display);
    const surnameInput = getByTestId('vital-input-surname');
    const nameInput = getByTestId('vital-input-name');
    await expect.element(surnameInput).toBeVisible();
    await expect.element(nameInput).toBeVisible();

    // 在两个框间切换焦点不误收起、不误提交
    await userEvent.click(nameInput);
    await expect.element(getByTestId('vital-name-editor')).toBeVisible();
    expect(onSave).not.toHaveBeenCalled();

    // Escape 回滚并收起
    await userEvent.fill(nameInput, '志远');
    await userEvent.keyboard('{Escape}');
    await expect.element(getByTestId('vital-name-display')).toHaveTextContent('陈明德');
    expect(onSave).not.toHaveBeenCalled();

    // 修改后回车保存且不带 generationWord
    await userEvent.click(getByTestId('vital-name-display'));
    const nextNameInput = getByTestId('vital-input-name');
    await userEvent.fill(nextNameInput, '志远');
    await userEvent.keyboard('{Enter}');
    expect(onSave).toHaveBeenCalledTimes(1);
    const savedMutation = onSave.mock.calls[0]?.[0];
    expect(savedMutation?.person?.generationWord).toBeUndefined();
    await expect.element(getByTestId('vital-name-display')).toBeVisible();
  });

  it('性别仅保留男/女，存量 unknown 人物呈未选中状态', async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    const { getByTestId } = await render(
      <PersonVitalsSection
        person={makePerson({ sex: 'unknown' })}
        onSaveVitalMutation={onSave}
      />,
    );

    const genderGroup = getByTestId('vital-segment-gender');
    const radios = Array.from(
      genderGroup.element().querySelectorAll('[role="radio"]'),
    );
    expect(radios.map((r) => r.textContent?.trim())).toEqual(['男', '女']);
    expect(radios.every((r) => r.getAttribute('aria-checked') === 'false')).toBe(
      true,
    );
  });
});

describe('PersonEventsSection (ADR-0228)', () => {
  it('标题改为「生平事件」，在世人物仅展示「出生」槽位', async () => {
    const onEditBirth = vi.fn();
    const onEditDeath = vi.fn();
    const onEditBurial = vi.fn();
    const { getByTestId, container } = await render(
      <PersonEventsSection
        person={makePerson({ isLiving: true, events: [] })}
        events={[]}
        onCreateEvent={vi.fn()}
        onEditBirth={onEditBirth}
        onEditDeath={onEditDeath}
        onEditBurial={onEditBurial}
        onEditPersonalEvent={vi.fn()}
        onEditCoupleEvent={vi.fn()}
      />,
    );

    await expect.element(getByTestId('section-events')).toHaveTextContent('生平事件');
    const birthSlot = getByTestId('vital-slot-birth');
    await expect.element(birthSlot).toBeVisible();
    await expect.element(birthSlot).toHaveTextContent('点击添加');
    expect(container.querySelector('[data-testid="vital-slot-death"]')).toBeNull();
    expect(container.querySelector('[data-testid="vital-slot-burial"]')).toBeNull();

    await userEvent.click(birthSlot);
    expect(onEditBirth).toHaveBeenCalledTimes(1);
  });

  it('已故人物置顶展示出生、逝世、安葬三个槽位', async () => {
    const { getByTestId } = await render(
      <PersonEventsSection
        person={makePerson({ isLiving: false, events: [] })}
        events={[]}
        onCreateEvent={vi.fn()}
        onEditBirth={vi.fn()}
        onEditDeath={vi.fn()}
        onEditBurial={vi.fn()}
        onEditPersonalEvent={vi.fn()}
        onEditCoupleEvent={vi.fn()}
      />,
    );

    await expect.element(getByTestId('vital-slot-birth')).toBeVisible();
    await expect.element(getByTestId('vital-slot-death')).toBeVisible();
    await expect.element(getByTestId('vital-slot-burial')).toBeVisible();
  });
});

describe('PersonEventSubView (ADR-0228)', () => {
  it('编辑态隐藏其他事件类别选择区，仅保留顶部只读事件类型', async () => {
    const { getByTestId, container } = await render(
      <PersonEventSubView
        context={{
          mode: 'edit',
          scope: 'personal',
          sourceKind: 'custom_event',
          sourceId: 'ev-1',
          targetPersonId: 'p-1',
          canDelete: true,
          initialEvent: {
            type: 'education',
            structuredDate: null,
            place: '北京',
            structuredPlace: null,
            description: '北京大学',
          },
        }}
        personDisplayName="陈明德"
        allPersons={[makePerson()]}
        isLiving={false}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );

    expect(container.querySelector('[data-testid="event-group-tiles"]')).toBeNull();
    await expect.element(getByTestId('event-type-readonly')).toHaveTextContent('教育');
  });

  it('新建态按在世状态与已有单例事件过滤类型选择器，保留迁葬', async () => {
    const { getByTestId } = await render(
      <PersonEventSubView
        context={{
          mode: 'create',
          scope: 'personal',
          sourceKind: 'custom_event',
          targetPersonId: 'p-1',
          canDelete: false,
          initialEvent: {
            type: '',
            structuredDate: null,
            place: null,
            structuredPlace: null,
            description: '',
          },
        }}
        personDisplayName="陈明德"
        allPersons={[makePerson({ isLiving: false })]}
        isLiving={false}
        existingVitalTypes={new Set(['birth', 'burial'])}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );

    const groupTiles = getByTestId('event-group-tiles');
    const labels = Array.from(
      groupTiles.element().querySelectorAll('[role="radio"]'),
    ).map((el) => el.textContent?.trim());

    expect(labels).not.toContain('出生');
    expect(labels).not.toContain('安葬');
    expect(labels).toContain('逝世');
    expect(labels).toContain('迁葬');
  });
});
