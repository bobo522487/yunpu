import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_BLOB_REVOKE_DELAY_MS,
  DEFAULT_PRINT_CLEANUP_TIMEOUT_MS,
  downloadBlob,
  downloadUrl,
  printPdfBlob,
} from './browserFileActions';

interface MockAnchorElement {
  href: string;
  download: string;
  click: ReturnType<typeof vi.fn>;
  remove: ReturnType<typeof vi.fn>;
}

interface MockIframeWindow {
  focus: ReturnType<typeof vi.fn>;
  print: ReturnType<typeof vi.fn>;
  addEventListener: ReturnType<typeof vi.fn>;
  removeEventListener: ReturnType<typeof vi.fn>;
  dispatchAfterPrint: () => void;
}

interface MockIframeElement {
  style: Record<string, string>;
  src: string;
  onload: (() => void) | null;
  onerror: (() => void) | null;
  contentWindow: MockIframeWindow;
  remove: ReturnType<typeof vi.fn>;
}

describe('browserFileActions', () => {
  let anchors: MockAnchorElement[];
  let iframes: MockIframeElement[];
  let appended: unknown[];
  let createObjectURL: ReturnType<typeof vi.fn>;
  let revokeObjectURL: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    anchors = [];
    iframes = [];
    appended = [];

    createObjectURL = vi.fn(() => 'blob:mock-url-1');
    revokeObjectURL = vi.fn();

    vi.stubGlobal('URL', {
      createObjectURL,
      revokeObjectURL,
    });

    vi.stubGlobal('document', {
      createElement: vi.fn((tag: string) => {
        if (tag === 'a') {
          const anchor: MockAnchorElement = {
            href: '',
            download: '',
            click: vi.fn(),
            remove: vi.fn(),
          };
          anchors.push(anchor);
          return anchor;
        }
        if (tag === 'iframe') {
          const listeners = new Map<string, Set<() => void>>();
          const contentWindow: MockIframeWindow = {
            focus: vi.fn(),
            print: vi.fn(),
            addEventListener: vi.fn((event: string, cb: () => void) => {
              const set = listeners.get(event) ?? new Set<() => void>();
              set.add(cb);
              listeners.set(event, set);
            }),
            removeEventListener: vi.fn((event: string, cb: () => void) => {
              listeners.get(event)?.delete(cb);
            }),
            dispatchAfterPrint: () => {
              for (const cb of Array.from(listeners.get('afterprint') ?? [])) {
                cb();
              }
            },
          };
          const iframe: MockIframeElement = {
            style: {},
            src: '',
            onload: null,
            onerror: null,
            contentWindow,
            remove: vi.fn(),
          };
          iframes.push(iframe);
          return iframe;
        }
        throw new Error(`Unexpected tag: ${tag}`);
      }),
      body: {
        appendChild: vi.fn((node: unknown) => {
          appended.push(node);
          return node;
        }),
      },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('downloads a URL via a temporary anchor and always removes it from the DOM', () => {
    downloadUrl('data:image/png;base64,abc', 'poster.png');

    expect(anchors).toHaveLength(1);
    expect(anchors[0].href).toBe('data:image/png;base64,abc');
    expect(anchors[0].download).toBe('poster.png');
    expect(appended).toContain(anchors[0]);
    expect(anchors[0].click).toHaveBeenCalledTimes(1);
    expect(anchors[0].remove).toHaveBeenCalledTimes(1);
  });

  it('downloads a Blob and delays ObjectURL revocation by DEFAULT_BLOB_REVOKE_DELAY_MS', () => {
    const blob = new Blob(['%PDF-1.7'], { type: 'application/pdf' });
    downloadBlob(blob, 'book.pdf');

    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(anchors[0].href).toBe('blob:mock-url-1');
    expect(anchors[0].download).toBe('book.pdf');
    expect(revokeObjectURL).not.toHaveBeenCalled();

    vi.advanceTimersByTime(DEFAULT_BLOB_REVOKE_DELAY_MS - 1);
    expect(revokeObjectURL).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(revokeObjectURL).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-url-1');
  });

  it('prints a PDF Blob via hidden iframe and cleans up idempotently on afterprint', () => {
    const blob = new Blob(['%PDF-1.7'], { type: 'application/pdf' });
    const cleanup = printPdfBlob(blob);

    expect(iframes).toHaveLength(1);
    const iframe = iframes[0];
    expect(iframe.src).toBe('blob:mock-url-1');
    expect(iframe.style.width).toBe('0');
    expect(iframe.style.height).toBe('0');

    iframe.onload?.();
    expect(iframe.contentWindow.focus).toHaveBeenCalledTimes(1);
    expect(iframe.contentWindow.print).toHaveBeenCalledTimes(1);
    expect(iframe.remove).not.toHaveBeenCalled();

    iframe.contentWindow.dispatchAfterPrint();
    expect(iframe.remove).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledTimes(1);

    // Subsequent manual cleanup or fallback timeout is a no-op
    cleanup();
    vi.advanceTimersByTime(DEFAULT_PRINT_CLEANUP_TIMEOUT_MS);
    expect(iframe.remove).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledTimes(1);
  });

  it('cleans up immediately when hidden print iframe fails to load', () => {
    const blob = new Blob(['%PDF-1.7'], { type: 'application/pdf' });
    printPdfBlob(blob);

    const iframe = iframes[0];
    iframe.onerror?.();
    expect(iframe.remove).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledTimes(1);
  });

  it('cleans up after fallback timeout if neither onload nor onerror fires', () => {
    const blob = new Blob(['%PDF-1.7'], { type: 'application/pdf' });
    printPdfBlob(blob);

    const iframe = iframes[0];
    vi.advanceTimersByTime(DEFAULT_PRINT_CLEANUP_TIMEOUT_MS - 1);
    expect(iframe.remove).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(iframe.remove).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledTimes(1);
  });
});
