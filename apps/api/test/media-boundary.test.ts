import { afterEach, beforeEach, expect, test, vi } from "vitest";
import app from "../src/app";
import { config } from "../src/config";
import { isAllowedMediaKey } from "../src/media";
import { auth } from "../src/modules/auth";
import {
  createInMemoryObjectStorageAdapter,
  type InMemoryObjectStorageAdapter,
  setActiveObjectStorage,
} from "../src/storage";

const bearer = { authorization: `Bearer ${config().YUNPU_CAPABILITY_TOKEN}` };
const validKey = `media/20261115T1023/${"a".repeat(32)}`;

let memoryStorage: InMemoryObjectStorageAdapter;

beforeEach(() => {
  memoryStorage = createInMemoryObjectStorageAdapter();
  setActiveObjectStorage(memoryStorage);
});

afterEach(() => {
  setActiveObjectStorage(undefined);
});

test("only randomKey-shaped keys are accepted", () => {
  expect(isAllowedMediaKey(validKey)).toBe(true);
  for (const bad of [
    "../etc/passwd",
    "media/../../secret",
    "media/x/y",
    `media/20261115T1023/${"A".repeat(32)}`,
    "..%2f..%2fsecret",
  ]) {
    expect(isAllowedMediaKey(bad)).toBe(false);
  }
});

test("path traversal never reaches storage", async () => {
  const r = await app.request("/api/media/..%2f..%2fsecret", {
    headers: bearer,
  });
  expect(r.status).toBe(400);
});

test("oversize content-length is rejected before arrayBuffer", async () => {
  const r = await app.request("/api/media", {
    method: "POST",
    headers: { ...bearer, "content-length": "2000000" },
    body: "x",
  });
  expect(r.status).toBe(413);
  expect(memoryStorage.objects.size).toBe(0);
});

test("media capability-token auth survives the shared middleware chain", async () => {
  const noToken = await app.request(`/api/media/${validKey}`);
  expect(noToken.status).toBe(401);
  const withToken = await app.request(`/api/media/${validKey}`, {
    headers: bearer,
  });
  expect(withToken.status).toBe(404);
  expect(((await withToken.json()) as { reason?: string }).reason).toBe(
    "object not found",
  );
});

test("a valid capability token still works when the session store is down", async () => {
  const session = vi
    .spyOn(auth.api, "getSession")
    .mockRejectedValue(new Error("AUTH_DB_DOWN"));
  try {
    const r = await app.request(`/api/media/${validKey}`, { headers: bearer });
    expect(r.status).toBe(404);
    expect(((await r.json()) as { reason?: string }).reason).toBe(
      "object not found",
    );
  } finally {
    session.mockRestore();
  }
});

test("a session cookie cannot replace the capability token on media", async () => {
  const session = vi.spyOn(auth.api, "getSession").mockResolvedValue({
    user: { id: "forged", email: "forged@example.com", name: "forged" },
  } as never);
  try {
    const r = await app.request(`/api/media/${validKey}`, {
      headers: { cookie: "better-auth.session_token=forged" },
    });
    expect(r.status).toBe(401);
  } finally {
    session.mockRestore();
  }
});

test("an oversize chunked body is rejected before the whole stream is buffered", async () => {
  let produced = 0;
  const chunked = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (produced >= 64) {
        controller.close();
        return;
      }
      produced += 1;
      controller.enqueue(new Uint8Array(64 * 1024));
    },
  });
  const r = await app.request("/api/media", {
    method: "POST",
    headers: bearer,
    body: chunked,
    duplex: "half",
  } as unknown as RequestInit);
  expect(r.status).toBe(413);
  expect(memoryStorage.objects.size).toBe(0);
  expect(produced).toBeLessThan(64);
});

test("an invalid content-length cannot bypass the body limit", async () => {
  let produced = 0;
  const chunked = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (produced >= 64) {
        controller.close();
        return;
      }
      produced += 1;
      controller.enqueue(new Uint8Array(64 * 1024));
    },
  });
  const r = await app.request("/api/media", {
    method: "POST",
    headers: { ...bearer, "content-length": "not-a-number" },
    body: chunked,
    duplex: "half",
  } as unknown as RequestInit);
  expect(r.status).toBe(413);
  expect(memoryStorage.objects.size).toBe(0);
  expect(produced).toBeLessThan(64);
});

test("round-trips upload and download through the in-memory ObjectStorageAdapter", async () => {
  const upload = await app.request("/api/media", {
    method: "POST",
    headers: bearer,
    body: new Uint8Array([1, 2, 3, 4]),
  });
  expect(upload.status).toBe(201);
  const { key } = (await upload.json()) as { ok: boolean; key: string };
  expect(memoryStorage.objects.has(key)).toBe(true);

  const download = await app.request(`/api/media/${key}`, { headers: bearer });
  expect(download.status).toBe(200);
  expect(new Uint8Array(await download.arrayBuffer())).toEqual(
    new Uint8Array([1, 2, 3, 4]),
  );
});
