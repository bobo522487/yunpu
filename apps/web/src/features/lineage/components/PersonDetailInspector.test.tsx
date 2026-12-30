import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PersonDto } from '../api';
import { PersonEventSubView } from './PersonEventSubView';
import { PersonEventsSection } from './PersonEventsSection';
import { PersonVitalsSection } from './PersonVitalsSection';

function makePerson(overrides: Partial<PersonDto> = {}): PersonDto {
  return {
    id: 'p-1',
    projectId: 'proj-1',
    lineageId: 'lin-1',
    displayName: '陈明远',
    surname: '陈',
    sex: 'male',
    isLiving: true,
    birthYear: null,
    deathYear: null,
    generationWord: '文',
    version: 1,
    privacyLevel: 'clan',
    names: [{ id: 'n-1', kind: 'formal', value: '陈明远', surname: '陈', isPrimary: true, sortOrder: 0 }],
    events: [],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  } as PersonDto;
}

describe('PersonVitalsSection (ADR-0227)', () => {
  it('shows merged 姓名 by default, hides 字辈, and only offers 男/女 gender options', () => {
    render(
      <PersonVitalsSection
        person={makePerson({ sex: 'unknown' })}
        onSaveVitalMutation={vi.fn()}
      />,
    );

    expect(screen.getByTestId('vital-name-display').textContent).toBe('陈明远');
    expect(screen.queryByTestId('vital-input-surname')).toBeNull();
    expect(screen.queryByTestId('vital-input-name')).toBeNull();
    expect(screen.queryByTestId('vital-input-generation-word')).toBeNull();
    expect(screen.queryByText('字辈')).toBeNull();
    expect(screen.queryByTestId('vital-cell-birth')).toBeNull();
    expect(screen.queryByTestId('vital-cell-death')).toBeNull();
    expect(screen.queryByTestId('vital-cell-burial')).toBeNull();

    const radios = screen.getAllByRole('radio');
    expect(radios.map((r) => r.textContent)).toEqual(['男', '女', '在世', '已故']);
    expect(screen.queryByText('未知')).toBeNull();
    expect(radios[0]?.getAttribute('aria-checked')).toBe('false');
    expect(radios[1]?.getAttribute('aria-checked')).toBe('false');
  });

  it('expands dual inputs on click, keeps open when moving focus between inputs, and saves on Enter', async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    render(
      <PersonVitalsSection
        person={makePerson()}
        onSaveVitalMutation={onSave}
      />,
    );

    fireEvent.click(screen.getByTestId('vital-name-display'));
    const editor = screen.getByTestId('vital-name-editor');
    const surnameInput = screen.getByTestId('vital-input-surname') as HTMLInputElement;
    const nameInput = screen.getByTestId('vital-input-name') as HTMLInputElement;

    fireEvent.change(surnameInput, { target: { value: '林' } });
    fireEvent.blur(editor, { relatedTarget: nameInput });
    expect(screen.getByTestId('vital-name-editor')).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.change(nameInput, { target: { value: '志远' } });
    fireEvent.keyDown(nameInput, { key: 'Enter' });

    expect(onSave).toHaveBeenCalledTimes(1);
    const mutation = onSave.mock.calls[0]?.[0];
    expect(mutation?.person?.surname).toBe('林');
    expect(mutation?.person?.generationWord).toBeUndefined();
  });

  it('rolls back and collapses on Escape without saving', () => {
    const onSave = vi.fn();
    render(
      <PersonVitalsSection
        person={makePerson()}
        onSaveVitalMutation={onSave}
      />,
    );

    fireEvent.click(screen.getByTestId('vital-name-display'));
    const nameInput = screen.getByTestId('vital-input-name');
    fireEvent.change(nameInput, { target: { value: '改名' } });
    fireEvent.keyDown(nameInput, { key: 'Escape' });

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByTestId('vital-name-display').textContent).toBe('陈明远');
  });
});

describe('PersonEventsSection (ADR-0227)', () => {
  it('renders title 生平事件 and only shows 出生 slot when living', () => {
    render(
      <PersonEventsSection
        person={makePerson({ isLiving: true })}
        events={[]}
        onEditBirth={vi.fn()}
        onEditDeath={vi.fn()}
        onEditBurial={vi.fn()}
        onCreateEvent={vi.fn()}
        onEditPersonalEvent={vi.fn()}
        onEditCoupleEvent={vi.fn()}
      />,
    );

    expect(screen.getByText('生平事件')).toBeTruthy();
    expect(screen.getByTestId('vital-cell-birth')).toBeTruthy();
    expect(screen.queryByTestId('vital-cell-death')).toBeNull();
    expect(screen.queryByTestId('vital-cell-burial')).toBeNull();
  });

  it('shows 出生, 逝世, and 安葬 slots when deceased', () => {
    render(
      <PersonEventsSection
        person={makePerson({ isLiving: false })}
        events={[]}
        onEditBirth={vi.fn()}
        onEditDeath={vi.fn()}
        onEditBurial={vi.fn()}
        onCreateEvent={vi.fn()}
        onEditPersonalEvent={vi.fn()}
        onEditCoupleEvent={vi.fn()}
      />,
    );

    expect(screen.getByTestId('vital-cell-birth')).toBeTruthy();
    expect(screen.getByTestId('vital-cell-death')).toBeTruthy();
    expect(screen.getByTestId('vital-cell-burial')).toBeTruthy();
  });
});

describe('PersonEventSubView (ADR-0227)', () => {
  it('hides category picker and shows readonly type when editing an event', () => {
    render(
      <PersonEventSubView
        person={makePerson({ isLiving: false })}
        personDisplayName="陈明远"
        allPersons={[]}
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
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );

    expect(screen.queryByTestId('event-group-tiles')).toBeNull();
    expect(screen.getByTestId('event-readonly-type').textContent).toContain('教育');
  });

  it('filters out death/burial when living and existing birth in create mode', () => {
    render(
      <PersonEventSubView
        person={makePerson({
          isLiving: true,
          events: [
            {
              id: 'ev-birth',
              type: 'birth',
              sortOrder: 0,
            },
          ],
        })}
        personDisplayName="陈明远"
        allPersons={[]}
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
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );

    const group = screen.getByTestId('event-group-tiles');
    expect(group.textContent).not.toContain('出生');
    expect(group.textContent).not.toContain('去世');
    expect(group.textContent).not.toContain('安葬');
    expect(group.textContent).toContain('迁葬');
  });
});
