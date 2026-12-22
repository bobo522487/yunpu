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

export interface PrintRenderAssetRequestMessage {
  type: "asset-request";
  requestId: number;
  imageRef: string;
}

export interface PrintRenderResultMessage {
  type: "result";
  payload: PrintRenderWorkerSuccess | PrintRenderWorkerFailure;
}

export interface PrintRenderAssetResponseMessage {
  type: "asset-response";
  requestId: number;
  bytes: Uint8Array | null;
  reason?: string;
}

export type PrintRenderWorkerToHostMessage =
  | PrintRenderAssetRequestMessage
  | PrintRenderResultMessage;

export type PrintRenderHostToWorkerMessage = PrintRenderAssetResponseMessage;

function createHostAssetResolver(
  port: NonNullable<typeof parentPort>,
): (imageRef: string) => Promise<Buffer | null> {
  let nextRequestId = 1;
  const pending = new Map<
    number,
    {
      resolve: (value: Buffer | null) => void;
      reject: (reason: Error) => void;
    }
  >();

  port.on("message", (msg: PrintRenderHostToWorkerMessage) => {
    if (msg?.type !== "asset-response") return;
    const entry = pending.get(msg.requestId);
    if (!entry) return;
    pending.delete(msg.requestId);
    if (msg.reason) {
      entry.reject(new Error(msg.reason));
      return;
    }
    entry.resolve(msg.bytes ? Buffer.from(msg.bytes) : null);
  });

  return (imageRef: string) =>
    new Promise<Buffer | null>((resolve, reject) => {
      const requestId = nextRequestId++;
      pending.set(requestId, { resolve, reject });
      const request: PrintRenderAssetRequestMessage = {
        type: "asset-request",
        requestId,
        imageRef,
      };
      port.postMessage(request);
    });
}

async function run(): Promise<void> {
  const port = parentPort;
  if (!port) {
    throw new Error(
      "render-worker must run inside a Node worker_threads Worker",
    );
  }
  const payload = workerData as PrintRenderWorkerPayload;
  const resolveImageBytes = createHostAssetResolver(port);

  try {
    const rendered = await replayDisplayListToPrintPdf({
      ...payload.input,
      resolveImageBytes,
    });
    const pdfBytes = new Uint8Array(
      rendered.pdfBuffer.buffer,
      rendered.pdfBuffer.byteOffset,
      rendered.pdfBuffer.byteLength,
    );
    const msg: PrintRenderResultMessage = {
      type: "result",
      payload: {
        ok: true,
        pdfBytes,
        pageCount: rendered.pageCount,
        fallbackGlyphs: rendered.fallbackGlyphs,
        missingImages: rendered.missingImages,
      },
    };
    port.postMessage(msg);
  } catch (err) {
    const msg: PrintRenderResultMessage = {
      type: "result",
      payload: {
        ok: false,
        message: err instanceof Error ? err.message : String(err),
        stack: err instanceof Error ? err.stack : undefined,
      },
    };
    port.postMessage(msg);
  }
}

void run();
