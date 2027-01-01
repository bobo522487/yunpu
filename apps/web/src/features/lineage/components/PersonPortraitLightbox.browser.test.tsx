import '@/styles/index.css';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';
import type { DerivedPersonAvatarDto, PersonDto } from '../api';
import type { LineageFocusedPersonDetail } from '../hooks/useLineageSession';
import { PersonDetailPanel } from './PersonDetailPanel';
import { PersonPortraitLightbox } from './PersonPortraitLightbox';

function makePortraitDataUrl(width = 590, height = 826): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#e2c5a8';
    ctx.beginPath();
    ctx.arc(width / 2, height * 0.38, width * 0.28, 0, Math.PI * 2);
    ctx.fill();
  }
  return canvas.toDataURL('image/png');
}

function makePanelPerson(overrides: Partial<PersonDto> = {}): PersonDto {
  return {
    id: 'p-1',
    projectId: 'proj-1',
    displayName: '陈伯温',
    surname: '陈',
    sex: 'male',
    isLiving: true,
    generationWord: '伯',
    relationTitle: null,
    birthYear: 1920,
    deathYear: 1998,
    biography: null,
    biographyManual: false,
    avatarKey: 'portraits/p-1.jpg',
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
    relations: [],
    ...overrides,
  } as PersonDto;
}

function makeFocusedDetail(person: PersonDto): LineageFocusedPersonDetail {
  return {
    personId: person.id,
    person,
    isDetailHydrated: true,
    detailStatus: 'ready',
    detailError: null,
    attributes: [],
    mediaItems: [],
    mediaStatus: 'ready',
    mediaError: null,
    actionError: null,
    clearActionError: vi.fn(),
    retryDetail: vi.fn().mockResolvedValue(person),
    retryMedia: vi.fn().mockResolvedValue([]),
    uploadGalleryImage: vi
      .fn()
      .mockResolvedValue({ item: null, error: 'not-used' }),
    uploadAndSetAvatar: vi.fn().mockResolvedValue(null),
    setGalleryItemAsAvatar: vi.fn().mockResolvedValue(null),
    deleteMediaLink: vi.fn().mockResolvedValue({ ok: true, avatar: null }),
    removeActiveAvatar: vi.fn().mockResolvedValue(null),
    resolveMediaUrl: vi.fn().mockReturnValue(undefined),
  };
}

describe('PersonPortraitLightbox', () => {
  it('renders full portrait, name, lifespan, and hides edit actions in readOnly mode', async () => {
    const onClose = vi.fn();
    const screen = await render(
      <PersonPortraitLightbox
        open
        avatarUrl={makePortraitDataUrl()}
        displayName="陈伯温"
        lifespanText="1920–1998"
        readOnly
        onClose={onClose}
      />,
    );

    await expect
      .element(screen.getByTestId('portrait-lightbox-dialog'))
      .toBeVisible();
    await expect
      .element(screen.getByTestId('portrait-lightbox-image'))
      .toBeVisible();
    await expect.element(screen.getByText('陈伯温')).toBeVisible();
    await expect.element(screen.getByText('1920–1998')).toBeVisible();
    await expect
      .element(screen.getByTestId('portrait-lightbox-edit-button'))
      .not.toBeInTheDocument();
    await expect
      .element(screen.getByTestId('portrait-lightbox-remove-button'))
      .not.toBeInTheDocument();

    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('switches cleanly from lightbox to edit/cropper modal in edit mode', async () => {
    const onClose = vi.fn();
    const onEdit = vi.fn();
    const screen = await render(
      <PersonPortraitLightbox
        open
        avatarUrl={makePortraitDataUrl()}
        displayName="陈伯温"
        readOnly={false}
        onClose={onClose}
        onEdit={onEdit}
      />,
    );

    await userEvent.click(screen.getByTestId('portrait-lightbox-edit-button'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it('removes avatar from lightbox and closes on success', async () => {
    const onClose = vi.fn();
    const onRemoveAvatar = vi.fn(
      async (): Promise<DerivedPersonAvatarDto | null> => ({
        avatarKey: null,
        avatarAssetId: null,
      }),
    );

    const screen = await render(
      <PersonPortraitLightbox
        open
        avatarUrl={makePortraitDataUrl()}
        displayName="陈伯温"
        readOnly={false}
        onClose={onClose}
        onRemoveAvatar={onRemoveAvatar}
      />,
    );

    await userEvent.click(
      screen.getByTestId('portrait-lightbox-remove-button'),
    );
    await vi.waitFor(() => {
      expect(onRemoveAvatar).toHaveBeenCalledTimes(1);
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('PersonDetailPanel 点击基本资料左侧长方形头像可直接弹出高清灯箱（编辑态与只读态均生效）', async () => {
    const person = makePanelPerson();
    const detail = makeFocusedDetail(person);
    const screen = await render(
      <div className="h-[640px] flex">
        <PersonDetailPanel
          projectId="proj-1"
          person={person}
          personDetail={detail}
          allPersons={[person]}
          clanSurname="陈"
          onUpdatePersonAggregate={vi.fn()}
          onDeletePerson={vi.fn()}
          width={320}
        />
      </div>,
    );

    // 未打开任何菜单时，直接点击头像即弹出灯箱，并可见编辑按钮
    await userEvent.click(screen.getByTestId('person-avatar-preview-trigger'));
    await expect
      .element(screen.getByTestId('portrait-lightbox-dialog'))
      .toBeVisible();
    await expect
      .element(screen.getByTestId('portrait-lightbox-edit-button'))
      .toBeVisible();

    await userEvent.keyboard('{Escape}');
    await expect
      .element(screen.getByTestId('portrait-lightbox-dialog'))
      .not.toBeInTheDocument();

    // 切换为只读态，点击头像同样可直接弹出灯箱，且隐藏编辑按钮
    await screen.rerender(
      <div className="h-[640px] flex">
        <PersonDetailPanel
          readOnly
          projectId="proj-1"
          person={person}
          personDetail={detail}
          allPersons={[person]}
          clanSurname="陈"
          onUpdatePersonAggregate={vi.fn()}
          onDeletePerson={vi.fn()}
          width={320}
        />
      </div>,
    );

    await userEvent.click(screen.getByTestId('person-avatar-preview-trigger'));
    await expect
      .element(screen.getByTestId('portrait-lightbox-dialog'))
      .toBeVisible();
    await expect
      .element(screen.getByTestId('portrait-lightbox-edit-button'))
      .not.toBeInTheDocument();
  });
});
