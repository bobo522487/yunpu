import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';
import type { PersonDto } from '../api';
import { buildLineageGraphIndex } from '../domain/lineageGraphIndex';
import { PersonVitalsSection } from './PersonVitalsSection';

function makePerson(
  overrides: Partial<PersonDto> & { id: string },
): PersonDto {
  return {
    projectId: 'proj-1',
    lineageId: 'branch-1',
    displayName: overrides.displayName ?? '陈伯温',
    sex: 'male',
    surname: '陈',
    birthYear: null,
    deathYear: null,
    isLiving: true,
    generationWord: '伯',
    relationTitle: null,
    biography: null,
    notes: null,
    avatarKey: null,
    version: 1,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('PersonVitalsSection', () => {
  it('displays merged name by default, hides generationWord, and expands dual inputs on click', async () => {
    const person = makePerson({
      id: 'p1',
      surname: '陈',
      displayName: '伯温',
      generationWord: '伯',
    });
    const graphIndex = buildLineageGraphIndex({
      persons: [{ id: 'p1' }],
      relations: [],
      events: [],
    });

    const onSave = vi.fn().mockResolvedValue(true);
    const screen = await render(
      <PersonVitalsSection
        person={person}
        clanSurname="陈"
        graphIndex={graphIndex}
        onSaveVitalMutation={onSave}
        onEditBirth={() => {}}
        onEditDeath={() => {}}
        onEditBurial={() => {}}
      />,
    );

    const nameCell = screen.getByTestId('vital-cell-name');
    await expect.element(nameCell).toBeVisible();
    await expect.element(nameCell).toHaveTextContent('陈伯温');
    await expect
      .element(screen.getByTestId('vital-input-generation-word'))
      .not.toBeInTheDocument();
    await expect.element(screen.getByText('字辈')).not.toBeInTheDocument();

    await nameCell.click();

    const surnameInput = screen.getByTestId('vital-input-surname');
    const givenInput = screen.getByTestId('vital-input-name');
    await expect.element(surnameInput).toBeVisible();
    await expect.element(givenInput).toBeVisible();
    await expect.element(surnameInput).toHaveValue('陈');
    await expect.element(givenInput).toHaveValue('伯温');
    await expect.element(surnameInput).toHaveFocus();
  });

  it('keeps editor open while switching focus between surname and given name, then saves and collapses on blur outside', async () => {
    const person = makePerson({
      id: 'p2',
      surname: '陈',
      displayName: '伯温',
      generationWord: '伯',
    });
    const onSave = vi.fn().mockResolvedValue(true);

    const screen = await render(
      <div>
        <PersonVitalsSection
          person={person}
          clanSurname="陈"
          onSaveVitalMutation={onSave}
          onEditBirth={() => {}}
          onEditDeath={() => {}}
          onEditBurial={() => {}}
        />
        <button type="button" data-testid="outside-button">
          outside
        </button>
      </div>,
    );

    await screen.getByTestId('vital-cell-name').click();

    const surnameInput = screen.getByTestId('vital-input-surname');
    const givenInput = screen.getByTestId('vital-input-name');

    await surnameInput.fill('林');
    // Move focus to the second input — must NOT commit or collapse
    await givenInput.click();
    await expect.element(screen.getByTestId('vital-name-editor')).toBeVisible();
    expect(onSave).not.toHaveBeenCalled();

    await givenInput.fill('仲和');
    // Blur outside the two-input group — commits and collapses
    await screen.getByTestId('outside-button').click();

    await expect
      .element(screen.getByTestId('vital-name-editor'))
      .not.toBeInTheDocument();
    expect(onSave).toHaveBeenCalledTimes(1);
    const mutation = onSave.mock.calls[0][0];
    expect(mutation.person.surname).toBe('林');
    expect(mutation.person.generationWord).toBeUndefined();
    expect(mutation.names?.create?.[0]?.value).toBe('林仲和');
  });

  it('saves and collapses on Enter', async () => {
    const person = makePerson({
      id: 'p3',
      surname: '陈',
      displayName: '伯温',
    });
    const onSave = vi.fn().mockResolvedValue(true);

    const screen = await render(
      <PersonVitalsSection
        person={person}
        clanSurname="陈"
        onSaveVitalMutation={onSave}
        onEditBirth={() => {}}
        onEditDeath={() => {}}
        onEditBurial={() => {}}
      />,
    );

    await screen.getByTestId('vital-cell-name').click();
    const givenInput = screen.getByTestId('vital-input-name');
    await givenInput.fill('子敬');
    await userEvent.keyboard('{Enter}');

    await expect
      .element(screen.getByTestId('vital-name-editor'))
      .not.toBeInTheDocument();
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0].names?.create?.[0]?.value).toBe('陈子敬');
  });

  it('rolls back and collapses on Escape without saving', async () => {
    const person = makePerson({
      id: 'p4',
      surname: '陈',
      displayName: '伯温',
    });
    const onSave = vi.fn().mockResolvedValue(true);

    const screen = await render(
      <PersonVitalsSection
        person={person}
        clanSurname="陈"
        onSaveVitalMutation={onSave}
        onEditBirth={() => {}}
        onEditDeath={() => {}}
        onEditBurial={() => {}}
      />,
    );

    await screen.getByTestId('vital-cell-name').click();
    const givenInput = screen.getByTestId('vital-input-name');
    await givenInput.fill('临时修改');
    await userEvent.keyboard('{Escape}');

    await expect
      .element(screen.getByTestId('vital-name-editor'))
      .not.toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();

    // Re-open to verify rolled-back value
    await screen.getByTestId('vital-cell-name').click();
    await expect
      .element(screen.getByTestId('vital-input-name'))
      .toHaveValue('伯温');
  });

  it('shows only male/female gender options and leaves legacy unknown/other unselected', async () => {
    const person = makePerson({
      id: 'p5',
      sex: 'unknown',
    });
    const onSave = vi.fn().mockResolvedValue(true);

    const screen = await render(
      <PersonVitalsSection
        person={person}
        clanSurname="陈"
        onSaveVitalMutation={onSave}
        onEditBirth={() => {}}
        onEditDeath={() => {}}
        onEditBurial={() => {}}
      />,
    );

    const genderGroup = screen.getByTestId('vital-segment-gender');
    const radios = genderGroup.element().querySelectorAll('[role="radio"]');
    expect(radios.length).toBe(2);
    expect(radios[0].textContent).toBe('男');
    expect(radios[1].textContent).toBe('女');
    expect(radios[0].getAttribute('aria-checked')).toBe('false');
    expect(radios[1].getAttribute('aria-checked')).toBe('false');

    await screen.getByRole('radio', { name: '女' }).click();
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0]).toEqual({ person: { sex: 'female' } });
  });
});
