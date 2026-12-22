import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import {
  collectDisplayListImageRefs,
  type FallbackGlyphAuditEntry,
  type MissingImageAuditEntry,
} from "@yunpu/book-engine";
import type {
  PrintRenderWorkerMessage,
  PrintRenderWorkerPayload,
} from "./render-worker";
import type { PrintBookRenderInput } from "./vector-print-renderer";

const DEFAULT_WORKER_TIMEOUT_MS = 300_000;

/** 2C1G container RSS ceiling for the isolated print worker (ADR-0152 §7). */
const PRINT_WORKER_RESOURCE_LIMITS = {
  maxOldGenerationSizeMb: 192,
  maxYoungGenerationSizeMb: 32,
} as const;

async function preloadDisplayListImages(
  input: PrintBookRenderInput,
): Promise<Record<string, Uint8Array>> {
  const out: Record<string, Uint8Array> = {};
  if (!input.resolveImageBytes) return out;
  const refs = collectDisplayListImageRefs(input.displayList).filter(
    (ref) => !ref.startsWith("data:image/"),
  );
  // Fetch in bounded batches of 4 so we don't spike memory or S3 connections
  for (let i = 0; i < refs.length; i += 4) {
    const batch = refs.slice(i, i + 4);
    await Promise.all(
      batch.map(async (ref) => {
        try {
          const buf = await input.resolveImageBytes?.(ref);
          if (buf && buf.byteLength > 0) {
            out[ref] = new Uint8Array(
              buf.buffer,
              buf.byteOffset,
              buf.byteLength,
            );
          }
        } catch {
          // Non-fatal: missing/corrupt image is skipped during render
        }
      }),
    );
  }
  return out;
}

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
 * Runs `renderPrintReadyBookPdf` inside an isolated `node:worker_threads` Worker
 * with explicit `resourceLimits` (ADR-0152 §7) so CJK fontkit parsing and PDFKit
 * CMYK replay never block the main event loop or OOM a 2C1G production container.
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
  const preloadedImages = await preloadDisplayListImages(input);
  const { resolveImageBytes: _omit, ...serializableInput } = input;
  const payload: PrintRenderWorkerPayload = {
    input: serializableInput,
    preloadedImages,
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

    worker.once("message", (msg: PrintRenderWorkerMessage) => {
      if (settled) return;
      settled = true;
      cleanup();
      void worker.terminate();
      if (msg.ok) {
        resolvePromise({
          pdfBuffer: Buffer.from(msg.pdfBytes),
          pageCount: msg.pageCount,
          fallbackGlyphs: msg.fallbackGlyphs ?? [],
          missingImages: msg.missingImages ?? [],
        });
      } else {
        rejectPromise(new Error(msg.message || "印刷级 PDF 渲染失败"));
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
