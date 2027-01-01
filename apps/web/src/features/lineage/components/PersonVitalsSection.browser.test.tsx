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

const SAMPLE_PORTRAIT_DATA_URL =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="590" height="826"><rect width="590" height="826" fill="#334155"/></svg>',
  );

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

  it('左侧 5:7（80×112px）长方形肖像槽位支持有图放大预览、编辑态上传与只读态占位', async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    const onPreview = vi.fn();
    const onUpload = vi.fn();

    // 1) 已有头像：显示 80×112px 预览触发按钮，点击触发 onPreview
    const screen = await render(
      <div className="w-[296px]">
        <PersonVitalsSection
          person={makePerson()}
          clanSurname="陈"
          portrait={{
            avatarUrl: SAMPLE_PORTRAIT_DATA_URL,
            displayName: '陈伯温',
            onPreview,
            onUpload,
          }}
          onSaveVitalMutation={onSave}
        />
      </div>,
    );

    const previewBtn = screen.getByTestId('person-avatar-preview-trigger');
    await expect.element(previewBtn).toBeVisible();
    const rect = previewBtn.element().getBoundingClientRect();
    expect(Math.round(rect.width)).toBe(80);
    expect(Math.round(rect.height)).toBe(112);

    await userEvent.click(previewBtn);
    expect(onPreview).toHaveBeenCalledTimes(1);
    expect(onUpload).not.toHaveBeenCalled();

    // 2) 无头像 + 编辑态：显示 80×112px 虚线上传框，点击触发 onUpload
    await screen.rerender(
      <div className="w-[296px]">
        <PersonVitalsSection
          person={makePerson()}
          clanSurname="陈"
          portrait={{
            avatarUrl: undefined,
            displayName: '陈伯温',
            onPreview,
            onUpload,
          }}
          onSaveVitalMutation={onSave}
        />
      </div>,
    );

    const uploadBtn = screen.getByTestId('person-avatar-upload-trigger');
    await expect.element(uploadBtn).toBeVisible();
    await expect.element(uploadBtn).toHaveTextContent('上传头像');
    await userEvent.click(uploadBtn);
    expect(onUpload).toHaveBeenCalledTimes(1);

    // 3) 无头像 + 只读态：显示静态姓氏 5:7 占位框，不出现上传按钮
    await screen.rerender(
      <div className="w-[296px]">
        <PersonVitalsSection
          readOnly
          person={makePerson()}
          clanSurname="陈"
          portrait={{
            avatarUrl: undefined,
            displayName: '陈伯温',
            onPreview,
            onUpload,
          }}
          onSaveVitalMutation={onSave}
        />
      </div>,
    );

    const placeholder = screen.getByTestId('person-avatar-placeholder');
    await expect.element(placeholder).toBeVisible();
    await expect.element(placeholder).toHaveTextContent('陈');
    await expect
      .element(screen.getByTestId('person-avatar-upload-trigger'))
      .not.toBeInTheDocument();
  });
});
