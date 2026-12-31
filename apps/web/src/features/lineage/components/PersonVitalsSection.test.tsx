import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import '@/styles/index.css';
import type { PersonDto } from '../api';
import { PersonVitalsSection } from './PersonVitalsSection';

function makePerson(overrides?: Partial<PersonDto>): PersonDto {
  return {
    id: 'p-1',
    projectId: 'proj-1',
    displayName: '三',
    surname: '陈',
    generationWord: '文',
    sex: 'male',
    isLiving: true,
    names: [{ id: 'n-1', surname: '陈', givenName: '三', isPrimary: true }],
    events: [],
    ...overrides,
  } as unknown as PersonDto;
}

describe('PersonVitalsSection name merge, hidden generation word & gender options', () => {
  it('shows merged full name by default, hides generation word, and restricts gender to 男/女', async () => {
    const { container, unmount } = await render(
      <div style={{ width: 360 }}>
        <PersonVitalsSection
          person={makePerson({ sex: 'unknown' })}
          onSaveVitalMutation={vi.fn()}
          onEditBirth={vi.fn()}
          onEditDeath={vi.fn()}
          onEditBurial={vi.fn()}
        />
      </div>,
    );

    const fullNameBtn = container.querySelector(
      '[data-testid="vital-display-fullname"]',
    ) as HTMLButtonElement | null;
    expect(fullNameBtn?.textContent?.trim()).toBe('陈三');
    expect(container.querySelector('[data-testid="vital-input-surname"]')).toBeNull();
    expect(container.querySelector('[data-testid="vital-input-name"]')).toBeNull();
    expect(
      container.querySelector('[data-testid="vital-input-generation-word"]'),
    ).toBeNull();

    const genderRadios = Array.from(
      container.querySelectorAll('[data-testid="vital-segment-gender"] [role="radio"]'),
    );
    expect(genderRadios.map((el) => el.textContent?.trim())).toEqual(['男', '女']);
    expect(genderRadios.every((el) => el.getAttribute('aria-checked') === 'false')).toBe(
      true,
    );
    await unmount();
  });

  it('expands surname & given name on click, keeps open when moving focus between them, saves on Enter, and preserves generationWord', async () => {
    const onSave = vi.fn(async () => true);
    const { container, unmount } = await render(
      <div style={{ width: 360 }}>
        <PersonVitalsSection
          person={makePerson()}
          onSaveVitalMutation={onSave}
          onEditBirth={vi.fn()}
          onEditDeath={vi.fn()}
          onEditBurial={vi.fn()}
        />
      </div>,
    );

    const fullNameBtn = container.querySelector(
      '[data-testid="vital-display-fullname"]',
    ) as HTMLButtonElement;
    fullNameBtn.click();
    await new Promise((r) => setTimeout(r, 20));

    const surnameInput = container.querySelector(
      '[data-testid="vital-input-surname"]',
    ) as HTMLInputElement;
    const givenInput = container.querySelector(
      '[data-testid="vital-input-name"]',
    ) as HTMLInputElement;
    expect(surnameInput).not.toBeNull();
    expect(givenInput).not.toBeNull();

    // Switching focus from surname -> givenName must not collapse or commit
    surnameInput.dispatchEvent(
      new FocusEvent('focusout', { bubbles: true, relatedTarget: givenInput }),
    );
    await new Promise((r) => setTimeout(r, 20));
    expect(onSave).not.toHaveBeenCalled();
    expect(container.querySelector('[data-testid="vital-name-editor-group"]')).not.toBeNull();

    // Edit givenName via native setter and press Enter
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      'value',
    )?.set;
    setter?.call(givenInput, '四');
    givenInput.dispatchEvent(new Event('input', { bubbles: true }));
    givenInput.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    await new Promise((r) => setTimeout(r, 30));

    expect(onSave).toHaveBeenCalledTimes(1);
    const callArg = onSave.mock.calls[0][0];
    expect(callArg.person.generationWord).toBe('文');
    expect(container.querySelector('[data-testid="vital-display-fullname"]')).not.toBeNull();
    await unmount();
  });
});
