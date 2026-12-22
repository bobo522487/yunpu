import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import type {
  FallbackGlyphAuditEntry,
  MissingImageAuditEntry,
} from "@yunpu/book-engine";
import type { PrintBookRenderInput } from "./display-list-replay";
import type {
  PrintRenderAssetResponseMessage,
  PrintRenderWorkerPayload,
  PrintRenderWorkerToHostMessage,
} from "./render-worker";

const DEFAULT_WORKER_TIMEOUT_MS = 300_000;

/** 2C1G container RSS ceiling for the isolated print worker (ADR-0152 §7). */
const PRINT_WORKER_RESOURCE_LIMITS = {
  maxOldGenerationSizeMb: 192,
  maxYoungGenerationSizeMb: 32,
} as const;

function resolveWorkerExecArgv(): string[] {
  const currentDir = fileURLToPath(new URL(".", import.meta.url));
  const candidate = resolve(
    currentDir,
    "../../../../../../scripts/ts-ext-register.mjs",
  );
  if (existsSync(candidate)) {
    return ["--import", candidate];
  }
  const idx = process.execArgv.findIndex((arg) =>
    arg.includes("ts-ext-register.mjs"),
  );
  if (idx >= 0) {
    return ["--import", process.execArgv[idx]];
  }
  return [];
}

/**
 * Runs `replayDisplayListToPrintPdf` inside an isolated `node:worker_threads` Worker
 * with explicit `resourceLimits` (ADR-0152 §7) and lazy host-backed image resolution
 * so large books never spike main-thread RSS via eager image preloading.
 */
export async function renderPrintReadyBookPdfInWorker(
  input: PrintBookRenderInput,
  options?: { timeoutMs?: number },
): Promise<{
  pdfBuffer: Buffer;
  pageCount: number;
  fallbackGlyphs: FallbackGlyphAuditEntry[];
  missingImages: MissingImageAuditEntry[];
}> {
  const { resolveImageBytes, ...serializableInput } = input;
  const payload: PrintRenderWorkerPayload = {
    input: serializableInput,
  };

  const workerUrl = new URL("./render-worker.ts", import.meta.url);
  const timeoutMs = options?.timeoutMs ?? DEFAULT_WORKER_TIMEOUT_MS;

  return new Promise<{
    pdfBuffer: Buffer;
    pageCount: number;
    fallbackGlyphs: FallbackGlyphAuditEntry[];
    missingImages: MissingImageAuditEntry[];
  }>((resolvePromise, rejectPromise) => {
    let settled = false;
    const worker = new Worker(workerUrl, {
      workerData: payload,
      execArgv: resolveWorkerExecArgv(),
      resourceLimits: PRINT_WORKER_RESOURCE_LIMITS,
    });

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      void worker.terminate();
      rejectPromise(
        new Error(
          `印刷级 PDF 渲染超时（超过 ${Math.round(timeoutMs / 1000)} 秒）`,
        ),
      );
    }, timeoutMs);

    const cleanup = (): void => {
      clearTimeout(timer);
    };

    const handleAssetRequest = async (
      requestId: number,
      imageRef: string,
    ): Promise<void> => {
      if (!resolveImageBytes) {
        const reply: PrintRenderAssetResponseMessage = {
          type: "asset-response",
          requestId,
          bytes: null,
          reason: "no_image_resolver",
        };
        if (!settled) worker.postMessage(reply);
        return;
      }
      try {
        const buf = await resolveImageBytes(imageRef);
        const bytes =
          buf && buf.byteLength > 0
            ? new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
            : null;
        const reply: PrintRenderAssetResponseMessage = {
          type: "asset-response",
          requestId,
          bytes,
        };
        if (!settled) worker.postMessage(reply);
      } catch (err) {
        const reply: PrintRenderAssetResponseMessage = {
          type: "asset-response",
          requestId,
          bytes: null,
          reason: err instanceof Error ? err.message : String(err),
        };
        if (!settled) worker.postMessage(reply);
      }
    };

    worker.on("message", (msg: PrintRenderWorkerToHostMessage) => {
      if (settled) return;
      if (msg.type === "asset-request") {
        void handleAssetRequest(msg.requestId, msg.imageRef);
        return;
      }
      if (msg.type === "result") {
        settled = true;
        cleanup();
        void worker.terminate();
        const result = msg.payload;
        if (result.ok) {
          resolvePromise({
            pdfBuffer: Buffer.from(result.pdfBytes),
            pageCount: result.pageCount,
            fallbackGlyphs: result.fallbackGlyphs ?? [],
            missingImages: result.missingImages ?? [],
          });
        } else {
          rejectPromise(new Error(result.message || "印刷级 PDF 渲染失败"));
        }
      }
    });

    worker.once("error", (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      void worker.terminate();
      rejectPromise(err instanceof Error ? err : new Error(String(err)));
    });

    worker.once("exit", (code) => {
      if (settled) return;
      settled = true;
      cleanup();
      rejectPromise(
        new Error(`印刷级 PDF 渲染工作线程异常退出（code=${code}）`),
      );
    });
  });
}
