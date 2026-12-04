import { beforeEach, describe, expect, test, vi } from 'vitest';
import {
  buildClipboardDeniedMessage,
  clearInternalClipboard,
  getInternalClipboard,
  primeClipboardReadPermission,
  queryClipboardReadPermission,
  setInternalClipboard,
} from './articleClipboard';

describe('articleClipboard', () => {
  beforeEach(() => {
    clearInternalClipboard();
  });

  test('stores and clears internal clipboard payload', () => {
    expect(getInternalClipboard()).toBeNull();
    setInternalClipboard({ text: '苏氏族谱', html: '<strong>苏氏族谱</strong>' });
    expect(getInternalClipboard()).toEqual({
      text: '苏氏族谱',
      html: '<strong>苏氏族谱</strong>',
    });
    clearInternalClipboard();
    expect(getInternalClipboard()).toBeNull();
  });

  test('primeClipboardReadPermission calls readText only when permission state is prompt', async () => {
    const readTextPrompt = vi.fn().mockResolvedValue('hello');
    await primeClipboardReadPermission({
      clipboard: { readText: readTextPrompt } as unknown as Clipboard,
      permissions: {
        query: vi.fn().mockResolvedValue({ state: 'prompt' }),
      } as unknown as Permissions,
    });
    expect(readTextPrompt).toHaveBeenCalledTimes(1);

    const readTextGranted = vi.fn().mockResolvedValue('hello');
    await primeClipboardReadPermission({
      clipboard: { readText: readTextGranted } as unknown as Clipboard,
      permissions: {
        query: vi.fn().mockResolvedValue({ state: 'granted' }),
      } as unknown as Permissions,
    });
    expect(readTextGranted).not.toHaveBeenCalled();

    const readTextDenied = vi.fn().mockResolvedValue('hello');
    await primeClipboardReadPermission({
      clipboard: { readText: readTextDenied } as unknown as Clipboard,
      permissions: {
        query: vi.fn().mockResolvedValue({ state: 'denied' }),
      } as unknown as Permissions,
    });
    expect(readTextDenied).not.toHaveBeenCalled();
  });

  test('queryClipboardReadPermission and buildClipboardDeniedMessage produce actionable guidance', async () => {
    expect(await queryClipboardReadPermission(undefined)).toBe('unsupported');
    expect(
      buildClipboardDeniedMessage({
        isSecureContext: false,
        permissionState: 'unsupported',
      }),
    ).toContain('HTTPS');
    expect(
      buildClipboardDeniedMessage({
        isSecureContext: true,
        permissionState: 'denied',
      }),
    ).toContain('地址栏左侧图标');
  });
});
