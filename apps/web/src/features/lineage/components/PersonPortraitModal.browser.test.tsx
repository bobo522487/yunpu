import '@/styles/index.css';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';
import type { DerivedPersonAvatarDto, PersonDto } from '../api';
import {
  PORTRAIT_ASPECT_RATIO,
  PORTRAIT_CIRCLE_VERTICAL_POSITION,
  PORTRAIT_EXPORT_HEIGHT,
  PORTRAIT_EXPORT_WIDTH,
} from '../utils/portraitCropMath';
import { PersonPortraitModal } from './PersonPortraitModal';

async function makeTestImageFile(
  width = 600,
  height = 400,
  name = 'portrait.png',
): Promise<File> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#2d4a3e';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#d9b99b';
    ctx.beginPath();
    ctx.arc(width / 2, height * 0.42, height * 0.22, 0, Math.PI * 2);
    ctx.fill();
  }
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => (result ? resolve(result) : reject(new Error('toBlob failed'))),
      'image/png',
    );
  });
  return new File([blob], name, { type: 'image/png' });
}

function makePerson(overrides: Partial<PersonDto> = {}): PersonDto {
  return {
    id: 'p-1',
    projectId: 'proj-1',
    lineageId: 'branch-1',
    displayName: '陈伯温',
    surname: '陈',
    sex: 'male',
    isLiving: true,
    generationWord: null,
    relationTitle: null,
    birthYear: null,
    deathYear: null,
    biography: null,
    notes: null,
    avatarKey: null,
    version: 1,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    events: [],
    ...overrides,
  };
}

function decodeBlobSize(blob: Blob): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

describe('PersonPortraitModal (5:7 dual-mask direct upload modal)', () => {
  it('opens directly to the upload dropzone when person has no avatar (no overview step)', async () => {
    const onClose = vi.fn();
    const screen = await render(
      <PersonPortraitModal
        isOpen
        projectId="proj-1"
        person={makePerson({ avatarKey: null })}
        displayName="陈伯温"
        onClose={onClose}
      />,
    );

    await expect.element(screen.getByText('上传头像')).toBeVisible();
    await expect
      .element(screen.getByTestId('portrait-upload-dropzone'))
      .toBeVisible();
    await expect
      .element(screen.getByTestId('portrait-crop-caption'))
      .toHaveTextContent('圆形头像用于网站，长方形头像用于谱书印刷');
    await expect
      .element(screen.getByTestId('portrait-save-button'))
      .toBeDisabled();
    await expect
      .element(screen.getByTestId('portrait-remove-button'))
      .not.toBeInTheDocument();
  });

  it('crops uploaded photo with 5:7 box + upper-aligned circular mask and exports 590×826 JPEG', async () => {
    const file = await makeTestImageFile(600, 400);
    const uploadedBlobs: Array<{ blob: Blob; contentType: string }> = [];
    const onUploadAvatar = vi.fn(
      async (
        blob: Blob,
        contentType: string,
      ): Promise<DerivedPersonAvatarDto | null> => {
        uploadedBlobs.push({ blob, contentType });
        return { avatarKey: 'avatar-new.jpg', avatarAssetId: 'asset-1' };
      },
    );
    const onClose = vi.fn();

    const screen = await render(
      <PersonPortraitModal
        isOpen
        projectId="proj-1"
        person={makePerson({ avatarKey: null })}
        displayName="陈伯温"
        onClose={onClose}
        onUploadAvatar={onUploadAvatar}
      />,
    );

    await userEvent.upload(screen.getByTestId('portrait-file-input'), file);

    const stage = screen.getByTestId('portrait-crop-stage');
    await expect.element(stage).toBeVisible();

    const cropBox = screen.getByTestId('portrait-crop-box');
    await expect.element(cropBox).toBeVisible();
    const boxRect = cropBox.element().getBoundingClientRect();
    expect(boxRect.width / boxRect.height).toBeCloseTo(PORTRAIT_ASPECT_RATIO, 2);

    // Verify all 4 corner handles exist
    for (const handle of ['nw', 'ne', 'sw', 'se'] as const) {
      await expect
        .element(screen.getByTestId(`portrait-crop-handle-${handle}`))
        .toBeVisible();
    }

    // Verify upper-aligned inscribed circular mask geometry
    const circleEl = screen.getByTestId('portrait-circle-mask').element();
    const cx = Number(circleEl.getAttribute('cx'));
    const cy = Number(circleEl.getAttribute('cy'));
    const r = Number(circleEl.getAttribute('r'));
    expect(r).toBeCloseTo(boxRect.width / 2, 1);
    expect(cx).toBeGreaterThan(r);
    const boxStyleTop = parseFloat((cropBox.element() as HTMLElement).style.top);
    const expectedCy =
      boxStyleTop +
      (boxRect.height - boxRect.width) * PORTRAIT_CIRCLE_VERTICAL_POSITION +
      r;
    expect(cy).toBeCloseTo(expectedCy, 1);

    // Keyboard nudge updates position cleanly
    (cropBox.element() as HTMLElement).focus();
    const beforeLeft = parseFloat((cropBox.element() as HTMLElement).style.left);
    await userEvent.keyboard('{ArrowRight}');
    const afterLeft = parseFloat((cropBox.element() as HTMLElement).style.left);
    expect(afterLeft).toBeGreaterThan(beforeLeft);

    // Save exports exact 590×826 (25×35mm @ 2× 300 DPI) JPEG
    await userEvent.click(screen.getByTestId('portrait-save-button'));
    await vi.waitFor(() => {
      expect(onUploadAvatar).toHaveBeenCalledTimes(1);
    });
    expect(uploadedBlobs[0].contentType).toBe('image/jpeg');
    const decoded = await decodeBlobSize(uploadedBlobs[0].blob);
    expect(decoded).toEqual({
      width: PORTRAIT_EXPORT_WIDTH,
      height: PORTRAIT_EXPORT_HEIGHT,
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('allows removing an existing avatar directly from the modal footer', async () => {
    const onRemoveAvatar = vi.fn(
      async (): Promise<DerivedPersonAvatarDto | null> => ({
        avatarKey: null,
        avatarAssetId: null,
      }),
    );
    const onClose = vi.fn();

    const screen = await render(
      <PersonPortraitModal
        isOpen
        projectId="proj-1"
        person={makePerson({ avatarKey: 'existing-avatar.jpg' })}
        displayName="陈伯温"
        onClose={onClose}
        onRemoveAvatar={onRemoveAvatar}
      />,
    );

    const removeBtn = screen.getByTestId('portrait-remove-button');
    await expect.element(removeBtn).toBeVisible();
    await userEvent.click(removeBtn);

    await vi.waitFor(() => {
      expect(onRemoveAvatar).toHaveBeenCalledTimes(1);
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
