import { Hono } from "hono";
import { createContractBinder } from "../../lib/contract";
import type { ApiEnv } from "../../types";
import {
  createBookEditionForProject,
  createBookForProject,
  deleteBookEditionForProject,
  deleteBookForProject,
  downloadBookEditionPdfForProject,
  duplicateBookForProject,
  getBookEditionForProject,
  getBookForProject,
  getBookQrCodeForProject,
  listBookEditionsForProject,
  listBooksForProject,
  MAX_BOOK_PDF_BYTES,
  reorderBooksForProject,
  updateBookEditionForProject,
  updateBookForProject,
  uploadBookEditionPdfForProject,
} from "./service";

export const bookRouter = new Hono<ApiEnv>();
const route = createContractBinder(
  bookRouter,
  "apps/api/src/modules/book/router.ts",
);

function isPublishedOnlyQuery(value: string | undefined): boolean {
  return value === "true" || value === "1";
}

route(
  "get",
  "/projects/:projectId/books",
  async (c, { user, params, query }) => {
    const { books, folders } = await listBooksForProject(
      user.id,
      params.projectId,
      { publishedOnly: isPublishedOnlyQuery(query.publishedOnly) },
    );
    return c.json({ ok: true, data: { books, folders } });
  },
);

route(
  "post",
  "/projects/:projectId/books",
  async (c, { user, params, body }) => {
    const book = await createBookForProject(user.id, params.projectId, body);
    return c.json({ ok: true, data: { book } }, 201);
  },
);

route(
  "put",
  "/projects/:projectId/books/reorder",
  async (c, { user, params, body }) => {
    const books = await reorderBooksForProject(
      user.id,
      params.projectId,
      body.bookIds,
    );
    return c.json({ ok: true, data: { books } });
  },
);

route(
  "get",
  "/projects/:projectId/books/:bookId",
  async (c, { user, params }) => {
    const book = await getBookForProject(
      user.id,
      params.projectId,
      params.bookId,
    );
    return c.json({ ok: true, data: { book } });
  },
);

route(
  "get",
  "/projects/:projectId/books/:bookId/qrcode",
  async (c, { user, params }) => {
    const qrcode = await getBookQrCodeForProject(
      user.id,
      params.projectId,
      params.bookId,
      c.get("requestId"),
    );
    return c.json({ ok: true, data: qrcode });
  },
);

route(
  "patch",
  "/projects/:projectId/books/:bookId",
  async (c, { user, params, body }) => {
    const book = await updateBookForProject(
      user.id,
      params.projectId,
      params.bookId,
      body,
    );
    return c.json({ ok: true, data: { book } });
  },
);

route(
  "post",
  "/projects/:projectId/books/:bookId/duplicate",
  async (c, { user, params }) => {
    const book = await duplicateBookForProject(
      user.id,
      params.projectId,
      params.bookId,
    );
    return c.json({ ok: true, data: { book } }, 201);
  },
);

route(
  "delete",
  "/projects/:projectId/books/:bookId",
  async (c, { user, params }) => {
    await deleteBookForProject(user.id, params.projectId, params.bookId);
    return c.json({ ok: true, data: { deleted: true } });
  },
);

route(
  "get",
  "/projects/:projectId/books/:bookId/editions",
  async (c, { user, params, query }) => {
    const editions = await listBookEditionsForProject(
      user.id,
      params.projectId,
      params.bookId,
      { publishedOnly: isPublishedOnlyQuery(query.publishedOnly) },
    );
    return c.json({ ok: true, data: { editions } });
  },
);

route(
  "get",
  "/projects/:projectId/books/:bookId/editions/:editionId",
  async (c, { user, params }) => {
    const edition = await getBookEditionForProject(
      user.id,
      params.projectId,
      params.bookId,
      params.editionId,
    );
    return c.json({ ok: true, data: { edition } });
  },
);

route(
  "post",
  "/projects/:projectId/books/:bookId/editions",
  async (c, { user, params, body }) => {
    const edition = await createBookEditionForProject(
      user.id,
      params.projectId,
      params.bookId,
      body,
    );
    return c.json({ ok: true, data: { edition } }, 201);
  },
);

route(
  "patch",
  "/projects/:projectId/books/:bookId/editions/:editionId",
  async (c, { user, params, body }) => {
    const edition = await updateBookEditionForProject(
      user.id,
      params.projectId,
      params.bookId,
      params.editionId,
      body,
    );
    return c.json({ ok: true, data: { edition } });
  },
);

route(
  "delete",
  "/projects/:projectId/books/:bookId/editions/:editionId",
  async (c, { user, params }) => {
    await deleteBookEditionForProject(
      user.id,
      params.projectId,
      params.bookId,
      params.editionId,
    );
    return c.json({ ok: true, data: { deleted: true } });
  },
);

route(
  "put",
  "/projects/:projectId/books/:bookId/editions/:editionId/pdf",
  async (c, { user, params }) => {
    const contentLengthHeader = c.req.header("content-length");
    if (contentLengthHeader) {
      const declared = Number(contentLengthHeader);
      if (Number.isFinite(declared) && declared > MAX_BOOK_PDF_BYTES) {
        return c.json(
          {
            ok: false,
            code: "VALIDATION",
            message: "谱书 PDF 大小不能超过 50MB",
          },
          413,
        );
      }
    }
    const rawBuf = await c.req.raw.arrayBuffer();
    const edition = await uploadBookEditionPdfForProject({
      userId: user.id,
      projectId: params.projectId,
      bookId: params.bookId,
      editionId: params.editionId,
      body: new Uint8Array(rawBuf),
      contentType: c.req.header("content-type"),
    });
    return c.json({ ok: true, data: { edition } });
  },
);

route(
  "get",
  "/projects/:projectId/books/:bookId/editions/:editionId/pdf",
  async (_c, { user, params }) => {
    const { bytes, fileName } = await downloadBookEditionPdfForProject({
      userId: user.id,
      projectId: params.projectId,
      bookId: params.bookId,
      editionId: params.editionId,
    });
    const encodedName = encodeURIComponent(fileName);
    const body = new Uint8Array(bytes.byteLength);
    body.set(bytes);
    return new Response(body.buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Length": String(bytes.byteLength),
        "Cache-Control": "private, max-age=3600",
        "Content-Disposition": `inline; filename="book.pdf"; filename*=UTF-8''${encodedName}`,
      },
    });
  },
);

export default bookRouter;
