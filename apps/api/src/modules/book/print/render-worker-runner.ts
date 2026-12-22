import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import type {
  PrintRenderWorkerMessage,
  PrintRenderWorkerPayload,
} from "./render-worker";
import type { PrintBookRenderInput } from "./vector-print-renderer";

const DEFAULT_WORKER_TIMEOUT_MS = 300_000;

function collectReferencedImageUrls(
  pages: PrintBookRenderInput["pages"],
): string[] {
  const urls = new Set<string>();
  for (const page of pages) {
    if (page.coverImageUrl?.trim()) {
      urls.add(page.coverImageUrl);
    }
    if (page.lineageEntries) {
      for (const entry of page.lineageEntries) {
        if (entry.avatarUrl?.trim()) {
          urls.add(entry.avatarUrl);
        }
      }
    }
  }
  return Array.from(urls);
}

async function preloadPageImages(
  input: PrintBookRenderInput,
): Promise<Record<string, Uint8Array>> {
  const out: Record<string, Uint8Array> = {};
  if (!input.resolveImageBytes) return out;
  const urls = collectReferencedImageUrls(input.pages);
  // Fetch in bounded batches of 4 so we don't spike memory or S3 connections
  for (let i = 0; i < urls.length; i += 4) {
    const batch = urls.slice(i, i + 4);
    await Promise.all(
      batch.map(async (url) => {
        try {
          const buf = await input.resolveImageBytes?.(url);
          if (buf && buf.byteLength > 0) {
            out[url] = new Uint8Array(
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
 * so CPU-intensive fontkit parsing (40+ MB CJK fonts) and PDFKit drawing never
 * block the HTTP server's main event loop (preventing polling/healthcheck timeouts)
 * and release all parsed font buffers as soon as the worker exits.
 */
export async function renderPrintReadyBookPdfInWorker(
  input: PrintBookRenderInput,
  options?: { timeoutMs?: number },
): Promise<{ pdfBuffer: Buffer; pageCount: number }> {
  const preloadedImages = await preloadPageImages(input);
  const { resolveImageBytes: _omit, ...serializableInput } = input;
  const payload: PrintRenderWorkerPayload = {
    input: serializableInput,
    preloadedImages,
  };

  const workerUrl = new URL("./render-worker.ts", import.meta.url);
  const timeoutMs = options?.timeoutMs ?? DEFAULT_WORKER_TIMEOUT_MS;

  return new Promise<{ pdfBuffer: Buffer; pageCount: number }>(
    (resolvePromise, rejectPromise) => {
      let settled = false;
      const worker = new Worker(workerUrl, {
        workerData: payload,
        execArgv: resolveWorkerExecArgv(),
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
    },
  );
}
