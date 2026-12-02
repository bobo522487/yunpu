import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MAX_IMAGE_BYTES,
  formatFileSize,
  formatMaxMbLabel,
  validateImageFiles,
} from './image-upload-utils';

describe('image-upload-utils', () => {
  it('formats file sizes cleanly in B, KB, and MB', () => {
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(2048)).toBe('2 KB');
    expect(formatFileSize(1.5 * 1024 * 1024)).toBe('1.5 MB');
    expect(formatMaxMbLabel(DEFAULT_MAX_IMAGE_BYTES)).toBe('5MB');
    expect(formatMaxMbLabel(2.5 * 1024 * 1024)).toBe('2.5MB');
  });

  it('accepts supported MIME types and uppercase extension fallback when MIME is empty', () => {
    const { accepted, rejected } = validateImageFiles([
      { name: 'a.png', size: 1024, type: 'image/png' },
      { name: 'b.jpg', size: 2048, type: 'image/jpeg' },
      { name: 'c.webp', size: 4096, type: 'image/webp' },
      { name: 'd.gif', size: 8192, type: 'image/gif' },
      { name: 'LEGACY.JPG', size: 1024, type: '' },
    ]);

    expect(accepted).toHaveLength(5);
    expect(rejected).toHaveLength(0);
  });

  it('rejects unsupported formats, empty files, and oversized files without blocking valid ones', () => {
    const { accepted, rejected } = validateImageFiles([
      { name: 'valid.png', size: 100 * 1024, type: 'image/png' },
      { name: 'video.mp4', size: 200 * 1024, type: 'video/mp4' },
      { name: 'vector.svg', size: 1024, type: 'image/svg+xml' },
      { name: 'empty.jpg', size: 0, type: 'image/jpeg' },
      {
        name: 'huge.jpg',
        size: DEFAULT_MAX_IMAGE_BYTES + 1024 * 1024,
        type: 'image/jpeg',
      },
    ]);

    expect(accepted.map((f) => f.name)).toEqual(['valid.png']);
    expect(rejected).toHaveLength(4);
    expect(rejected[0]).toMatchObject({
      fileName: 'video.mp4',
      reason: expect.stringContaining('格式不支持'),
    });
    expect(rejected[1]).toMatchObject({
      fileName: 'vector.svg',
      reason: expect.stringContaining('格式不支持'),
    });
    expect(rejected[2]).toMatchObject({
      fileName: 'empty.jpg',
      reason: '文件内容为空',
    });
    expect(rejected[3]).toMatchObject({
      fileName: 'huge.jpg',
      reason: expect.stringContaining('超过 5MB 上限'),
    });
  });
});
