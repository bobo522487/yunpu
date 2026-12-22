import { parentPort, workerData } from "node:worker_threads";
import type {
  FallbackGlyphAuditEntry,
  MissingImageAuditEntry,
} from "@yunpu/book-engine";
import {
  type PrintBookRenderInput,
  replayDisplayListToPrintPdf,
} from "./display-list-replay";

export interface PrintRenderWorkerPayload {
  input: Omit<PrintBookRenderInput, "resolveImageBytes">;
  preloadedImages: Record<string, Uint8Array>;
}

export interface PrintRenderWorkerSuccess {
  ok: true;
  pdfBytes: Uint8Array;
  pageCount: number;
  fallbackGlyphs: FallbackGlyphAuditEntry[];
  missingImages: MissingImageAuditEntry[];
}

export interface PrintRenderWorkerFailure {
  ok: false;
  message: string;
  stack?: string;
}

export type PrintRenderWorkerMessage =
  | PrintRenderWorkerSuccess
  | PrintRenderWorkerFailure;

async function run(): Promise<void> {
  const port = parentPort;
  if (!port) {
    throw new Error(
      "render-worker must run inside a Node worker_threads Worker",
    );
  }
  const payload = workerData as PrintRenderWorkerPayload;
  try {
    const images = payload.preloadedImages ?? {};
    const rendered = await replayDisplayListToPrintPdf({
      ...payload.input,
      resolveImageBytes: async (imageRef: string) => {
        const bytes = images[imageRef];
        return bytes ? Buffer.from(bytes) : null;
      },
    });
    const pdfBytes = new Uint8Array(
      rendered.pdfBuffer.buffer,
      rendered.pdfBuffer.byteOffset,
      rendered.pdfBuffer.byteLength,
    );
    const msg: PrintRenderWorkerSuccess = {
      ok: true,
      pdfBytes,
      pageCount: rendered.pageCount,
      fallbackGlyphs: rendered.fallbackGlyphs,
      missingImages: rendered.missingImages,
    };
    port.postMessage(msg);
  } catch (err) {
    const msg: PrintRenderWorkerFailure = {
      ok: false,
      message: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    };
    port.postMessage(msg);
  }
}

void run();
