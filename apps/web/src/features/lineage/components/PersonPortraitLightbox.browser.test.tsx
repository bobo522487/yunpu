import '@/styles/index.css';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';
import type { DerivedPersonAvatarDto } from '../api';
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
});
