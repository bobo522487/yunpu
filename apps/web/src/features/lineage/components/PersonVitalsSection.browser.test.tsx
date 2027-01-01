import '@/styles/index.css';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';
import type { PersonDto } from '../api';
import { PersonVitalsSection } from './PersonVitalsSection';

function makePerson(overrides: Partial<PersonDto> = {}): PersonDto {
  return {
    id: 'p-1',
    projectId: 'proj-1',
    displayName: '陈伯温',
    surname: '陈',
    sex: 'male',
    isLiving: true,
    generationWord: '伯',
    relationTitle: null,
    birthYear: null,
    deathYear: null,
    biography: null,
    biographyManual: false,
    avatarKey: null,
    version: 1,
    names: [
      {
        id: 'n-1',
        personId: 'p-1',
        type: 'primary',
        displayName: '陈伯温',
        surname: '陈',
        isPrimary: true,
      },
    ],
    events: [],
    attributes: [],
    ...overrides,
  } as PersonDto;
}

describe('PersonVitalsSection', () => {
  it('默认仅显示合并姓名、隐藏字辈且不包含生卒葬行，点击展开姓氏/名字，框间切换不触发保存，回车保存并收起', async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    const screen = await render(
      <PersonVitalsSection
        person={makePerson({ isLiving: false })}
        clanSurname="陈"
        onSaveVitalMutation={onSave}
      />,
    );

    const display = screen.getByTestId('vital-name-display');
    await expect.element(display).toBeVisible();
    await expect.element(display).toHaveTextContent('陈伯温');
    await expect
      .element(screen.getByTestId('vital-input-surname'))
      .not.toBeInTheDocument();
    await expect
      .element(screen.getByTestId('vital-input-generation-word'))
      .not.toBeInTheDocument();
    await expect
      .element(screen.getByTestId('vital-cell-birth'))
      .not.toBeInTheDocument();
    await expect
      .element(screen.getByTestId('vital-cell-death'))
      .not.toBeInTheDocument();
    await expect
      .element(screen.getByTestId('vital-cell-burial'))
      .not.toBeInTheDocument();

    await userEvent.click(display);
    const surnameInput = screen.getByTestId('vital-input-surname');
    const givenInput = screen.getByTestId('vital-input-name');
    await expect.element(surnameInput).toBeVisible();
    await expect.element(givenInput).toBeVisible();
    await expect.element(surnameInput).toHaveValue('陈');
    await expect.element(givenInput).toHaveValue('伯温');

    // 从姓氏切到名字不触发保存或收起
    await userEvent.click(givenInput);
    expect(onSave).not.toHaveBeenCalled();
    await expect.element(surnameInput).toBeVisible();

    await userEvent.clear(givenInput);
    await userEvent.type(givenInput, '仲温');
    await userEvent.keyboard('{Enter}');

    expect(onSave).toHaveBeenCalledTimes(1);
    const payload = onSave.mock.calls[0]?.[0];
    expect(payload.person.surname).toBe('陈');
    expect(payload.person.generationWord).toBeUndefined();
    expect(payload.names?.update?.[0]?.value).toBe('陈仲温');
    await expect
      .element(screen.getByTestId('vital-name-display'))
      .toBeVisible();
  });

  it('展开后失焦离开整体自动保存并收起，Escape 回滚且不保存', async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    const screen = await render(
      <div>
        <PersonVitalsSection
          person={makePerson()}
          clanSurname="陈"
          onSaveVitalMutation={onSave}
        />
        <button type="button" data-testid="outside-focus-target">
          outside
        </button>
      </div>,
    );

    // 1) Escape 回滚
    await userEvent.click(screen.getByTestId('vital-name-display'));
    const givenInput = screen.getByTestId('vital-input-name');
    await userEvent.clear(givenInput);
    await userEvent.type(givenInput, '误改名');
    await userEvent.keyboard('{Escape}');

    expect(onSave).not.toHaveBeenCalled();
    await expect
      .element(screen.getByTestId('vital-name-display'))
      .toBeVisible();

    // 2) 再次展开，确认已回滚为「伯温」，修改后失焦离开整体自动保存
    await userEvent.click(screen.getByTestId('vital-name-display'));
    const givenInput2 = screen.getByTestId('vital-input-name');
    await expect.element(givenInput2).toHaveValue('伯温');
    await userEvent.clear(givenInput2);
    await userEvent.type(givenInput2, '叔温');
    await userEvent.click(screen.getByTestId('outside-focus-target'));

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0]?.[0].names?.update?.[0]?.value).toBe('陈叔温');
    await expect
      .element(screen.getByTestId('vital-name-display'))
      .toBeVisible();
  });

  it('性别分段控件仅保留男/女，存量 unknown/other 呈未选中态且点击可保存', async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    const screen = await render(
      <PersonVitalsSection
        person={makePerson({ sex: 'unknown' })}
        clanSurname="陈"
        onSaveVitalMutation={onSave}
      />,
    );

    const genderGroup = screen.getByTestId('vital-segment-gender');
    const maleBtn = genderGroup.getByRole('radio', { name: '男' });
    const femaleBtn = genderGroup.getByRole('radio', { name: '女' });
    await expect.element(maleBtn).toHaveAttribute('aria-checked', 'false');
    await expect.element(femaleBtn).toHaveAttribute('aria-checked', 'false');
    await expect
      .element(genderGroup.getByRole('radio', { name: '未知' }))
      .not.toBeInTheDocument();

    await userEvent.click(femaleBtn);
    expect(onSave).toHaveBeenCalledWith({ person: { sex: 'female' } });
  });

  it('查看者只读态下姓名/性别/状态均收敛为单值只读输入框，不显示未选项且未知性别留空', async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    const screen = await render(
      <PersonVitalsSection
        readOnly
        person={makePerson({ sex: 'male', isLiving: true })}
        clanSurname="陈"
        onSaveVitalMutation={onSave}
      />,
    );

    const genderField = screen.getByTestId('vital-segment-gender');
    const livingField = screen.getByTestId('vital-segment-living');
    await expect.element(genderField).toHaveAttribute('data-readonly', 'true');
    await expect.element(genderField).toHaveTextContent('男');
    await expect.element(genderField).not.toHaveTextContent('女');
    await expect.element(livingField).toHaveAttribute('data-readonly', 'true');
    await expect.element(livingField).toHaveTextContent('在世');
    await expect.element(livingField).not.toHaveTextContent('已故');

    await screen.rerender(
      <PersonVitalsSection
        readOnly
        person={makePerson({ sex: 'unknown', isLiving: false })}
        clanSurname="陈"
        onSaveVitalMutation={onSave}
      />,
    );
    await expect.element(screen.getByTestId('vital-segment-gender')).toHaveTextContent('');
    await expect.element(screen.getByTestId('vital-segment-living')).toHaveTextContent('已故');
  });
});
