import { useCallback, useEffect, useRef, useState } from 'react';
import { validateImageFiles } from './image-upload-utils';

type UploadStatus = 'queued' | 'uploading' | 'success' | 'error';

export interface UploadQueueItem {
  id: string;
  file: File;
  previewUrl: string;
  status: UploadStatus;
  errorMessage?: string;
}

export interface RejectedFileNotice {
  id: string;
  fileName: string;
  reason: string;
}

let itemSeq = 0;
function nextId(prefix: string): string {
  itemSeq += 1;
  return `${prefix}-${Date.now()}-${itemSeq}`;
}

function extractErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message.trim();
  }
  if (typeof error === 'string' && error.trim()) {
    return error.trim();
  }
  return '上传失败，请重试';
}

export interface UseImageUploadQueueOptions {
  open: boolean;
  initialFiles?: File[];
  onUploadFile: (file: File) => Promise<unknown>;
  maxFileBytes: number;
  concurrency: number;
  acceptedTypes: readonly string[];
  onFilesAccepted?: () => void;
}

export function useImageUploadQueue({
  open,
  initialFiles,
  onUploadFile,
  maxFileBytes,
  concurrency,
  acceptedTypes,
  onFilesAccepted,
}: UseImageUploadQueueOptions) {
  const inFlightRef = useRef(0);
  const sessionRef = useRef(0);
  const cancelledRef = useRef(false);
  const previewUrlsRef = useRef<Set<string>>(new Set());
  const onUploadFileRef = useRef(onUploadFile);
  const onFilesAcceptedRef = useRef(onFilesAccepted);

  const [items, setItems] = useState<UploadQueueItem[]>([]);
  const [rejectedNotices, setRejectedNotices] = useState<RejectedFileNotice[]>(
    [],
  );

  useEffect(() => {
    onUploadFileRef.current = onUploadFile;
  }, [onUploadFile]);

  useEffect(() => {
    onFilesAcceptedRef.current = onFilesAccepted;
  }, [onFilesAccepted]);

  const revokePreview = useCallback((url: string) => {
    if (previewUrlsRef.current.has(url)) {
      previewUrlsRef.current.delete(url);
      URL.revokeObjectURL(url);
    }
  }, []);

  const revokeAllPreviews = useCallback(() => {
    for (const url of previewUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    previewUrlsRef.current.clear();
  }, []);

  // Cleanup all object URLs on unmount
  useEffect(() => {
    return () => {
      revokeAllPreviews();
    };
  }, [revokeAllPreviews]);

  const enqueueFiles = useCallback(
    (incoming: File[] | FileList | null) => {
      if (!incoming || incoming.length === 0) return;
      const { accepted, rejected } = validateImageFiles(Array.from(incoming), {
        acceptedTypes,
        maxFileBytes,
      });

      const notices: RejectedFileNotice[] = rejected.map((r) => ({
        id: nextId('rej'),
        fileName: r.fileName,
        reason: r.reason,
      }));
      const validItems: UploadQueueItem[] = accepted.map((file) => {
        const previewUrl = URL.createObjectURL(file);
        previewUrlsRef.current.add(previewUrl);
        return {
          id: nextId('img'),
          file,
          previewUrl,
          status: 'queued',
        };
      });

      if (notices.length > 0) {
        setRejectedNotices((prev) => [...notices, ...prev]);
      }
      if (validItems.length > 0) {
        cancelledRef.current = false;
        onFilesAcceptedRef.current?.();
        setItems((prev) => [...prev, ...validItems]);
      }
    },
    [acceptedTypes, maxFileBytes],
  );

  // Reset queue state whenever the modal opens or closes
  useEffect(() => {
    sessionRef.current += 1;
    cancelledRef.current = !open;
    inFlightRef.current = 0;
    setRejectedNotices([]);
    setItems([]);
    revokeAllPreviews();

    if (open && initialFiles && initialFiles.length > 0) {
      enqueueFiles(initialFiles);
    }
  }, [open, initialFiles, enqueueFiles, revokeAllPreviews]);

  // Clipboard paste support (Ctrl/Cmd + V) while modal is open
  useEffect(() => {
    if (!open) return;
    const handlePaste = (e: ClipboardEvent) => {
      const clipboardItems = e.clipboardData?.items;
      if (!clipboardItems || clipboardItems.length === 0) return;
      const files: File[] = [];
      for (const item of Array.from(clipboardItems)) {
        if (item.kind === 'file') {
          const file = item.getAsFile();
          if (file) files.push(file);
        }
      }
      if (files.length > 0) {
        e.preventDefault();
        enqueueFiles(files);
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [open, enqueueFiles]);

  // Concurrent upload scheduler (default 3 in-flight)
  useEffect(() => {
    if (!open || cancelledRef.current) return;
    const availableSlots = Math.max(0, concurrency - inFlightRef.current);
    if (availableSlots === 0) return;

    const nextBatch = items
      .filter((item) => item.status === 'queued')
      .slice(0, availableSlots);
    if (nextBatch.length === 0) return;

    const currentSession = sessionRef.current;
    const batchIds = new Set(nextBatch.map((item) => item.id));
    inFlightRef.current += nextBatch.length;

    setItems((prev) =>
      prev.map((item) =>
        batchIds.has(item.id)
          ? { ...item, status: 'uploading', errorMessage: undefined }
          : item,
      ),
    );

    for (const entry of nextBatch) {
      void (async () => {
        try {
          await onUploadFileRef.current(entry.file);
          if (sessionRef.current !== currentSession) return;
          inFlightRef.current = Math.max(0, inFlightRef.current - 1);
          setItems((prev) =>
            prev.map((item) =>
              item.id === entry.id
                ? { ...item, status: 'success', errorMessage: undefined }
                : item,
            ),
          );
        } catch (err) {
          if (sessionRef.current !== currentSession) return;
          inFlightRef.current = Math.max(0, inFlightRef.current - 1);
          const msg = extractErrorMessage(err);
          setItems((prev) =>
            prev.map((item) =>
              item.id === entry.id
                ? { ...item, status: 'error', errorMessage: msg }
                : item,
            ),
          );
        }
      })();
    }
  }, [open, items, concurrency]);

  const totalCount = items.length;
  const successCount = items.filter((i) => i.status === 'success').length;
  const errorCount = items.filter((i) => i.status === 'error').length;
  const activeCount = items.filter(
    (i) => i.status === 'queued' || i.status === 'uploading',
  ).length;
  const isUploading = activeCount > 0;
  const progressPercent =
    totalCount === 0
      ? 0
      : Math.round(((successCount + errorCount) / totalCount) * 100);
  const allSucceeded = totalCount > 0 && successCount === totalCount;

  const handleRetryOne = useCallback((id: string) => {
    cancelledRef.current = false;
    setItems((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, status: 'queued', errorMessage: undefined }
          : item,
      ),
    );
  }, []);

  const handleRetryAllFailed = useCallback(() => {
    cancelledRef.current = false;
    setItems((prev) =>
      prev.map((item) =>
        item.status === 'error'
          ? { ...item, status: 'queued', errorMessage: undefined }
          : item,
      ),
    );
  }, []);

  const handleRemoveOne = useCallback(
    (id: string) => {
      setItems((prev) => {
        const target = prev.find((item) => item.id === id);
        if (target) revokePreview(target.previewUrl);
        return prev.filter((item) => item.id !== id);
      });
    },
    [revokePreview],
  );

  const cancelQueue = useCallback(() => {
    cancelledRef.current = true;
  }, []);

  const clearRejectedNotices = useCallback(() => {
    setRejectedNotices([]);
  }, []);

  return {
    items,
    rejectedNotices,
    totalCount,
    successCount,
    errorCount,
    activeCount,
    isUploading,
    progressPercent,
    allSucceeded,
    enqueueFiles,
    handleRetryOne,
    handleRetryAllFailed,
    handleRemoveOne,
    cancelQueue,
    clearRejectedNotices,
  };
}
