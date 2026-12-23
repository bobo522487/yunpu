import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";

const { buildPath, cleanQuery, createMiniProgramApi, urls } =
  require("../../apps/miniprogram/lib/generated/api-client.js") as {
    buildPath: (template: string, params?: Record<string, unknown>) => string;
    cleanQuery: (
      query?: Record<string, unknown>,
    ) => Record<string, unknown> | undefined;
    createMiniProgramApi: (transport: {
      get: ReturnType<typeof vi.fn>;
      optionalGet: ReturnType<typeof vi.fn>;
      mutate: ReturnType<typeof vi.fn>;
      isFresh?: ReturnType<typeof vi.fn>;
    }) => Record<string, unknown> & {
      isFresh: Record<string, (...args: unknown[]) => boolean>;
      urls: Record<string, (...args: unknown[]) => string>;
    };
    urls: {
      bookEditionPdf: (
        base: string,
        params: { projectId: string; bookId: string; editionId: string },
      ) => string;
      projectMediaBase: (base: string, params: { projectId: string }) => string;
    };
  };

const { ALLOWED_API_ROUTE_SPECS, isAllowedMiniProgramApiPath } =
  require("../../apps/miniprogram/lib/routes.js") as {
    ALLOWED_API_ROUTE_SPECS: Array<{ method: string; template: string }>;
    isAllowedMiniProgramApiPath: (method: string, path: string) => boolean;
  };

const { createMiniProgramSession } =
  require("../../apps/miniprogram/lib/session.js") as {
    createMiniProgramSession: (options: {
      config: { API_BASE_URL: string };
      wxApi: Record<string, unknown>;
    }) => {
      saveSession: (
        token: string,
        expiresAt: string,
        user: Record<string, unknown>,
      ) => void;
      optionalGet: (
        path: string,
        query?: Record<string, unknown>,
        opts?: { token?: string },
      ) => Promise<unknown>;
    };
  };

const REPO_ROOT = resolve(__dirname, "../..");
const MP_ROOT = join(REPO_ROOT, "apps/miniprogram");
const PID = "11111111-1111-4111-8111-111111111111";
const LID = "22222222-2222-4222-8222-222222222222";
const BID = "33333333-3333-4333-8333-333333333333";
const EID = "44444444-4444-4444-8444-444444444444";

function collectJsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      if (entry === "generated" || entry === "node_modules") continue;
      results.push(...collectJsFiles(full));
    } else if (entry.endsWith(".js")) {
      results.push(full);
    }
  }
  return results;
}

function stripJsComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
}

describe("Mini Program contract-driven api-client (ADR-0169)", () => {
  it("forbids raw /api/v1/ literals outside adapter/generated layers", () => {
    const allowedFiles = new Set(["lib/routes.js", "lib/session.js"]);
    const offenders: string[] = [];
    for (const filePath of collectJsFiles(MP_ROOT)) {
      const rel = relative(MP_ROOT, filePath).replaceAll("\\", "/");
      if (allowedFiles.has(rel)) continue;
      const code = stripJsComments(readFileSync(filePath, "utf8"));
      if (code.includes("/api/v1/")) {
        offenders.push(rel);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("forbids importing or calling authedGet/authedMutate/optionalGet in business layers", () => {
    const allowedFiles = new Set(["lib/session.js", "lib/api-client.js"]);
    const offenders: string[] = [];
    for (const filePath of collectJsFiles(MP_ROOT)) {
      const rel = relative(MP_ROOT, filePath).replaceAll("\\", "/");
      if (allowedFiles.has(rel)) continue;
      const code = stripJsComments(readFileSync(filePath, "utf8"));
      if (/\b(authedGet|authedMutate|optionalGet)\b/.test(code)) {
        offenders.push(rel);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("encodes path params, strips empty query fields, and routes GET/optionalGet/mutate/isFresh", async () => {
    const transport = {
      get: vi.fn().mockResolvedValue({ ok: true }),
      optionalGet: vi.fn().mockResolvedValue({ projectName: "张氏" }),
      mutate: vi.fn().mockResolvedValue({ revoked: true }),
      isFresh: vi.fn().mockReturnValue(true),
    };
    const api = createMiniProgramApi(transport);

    expect(() => buildPath("/api/v1/projects/{projectId}", {})).toThrow(
      /缺少路径参数/,
    );
    expect(
      cleanQuery({ windowDays: 15, empty: "", nil: null, undef: undefined }),
    ).toEqual({ windowDays: 15 });
    expect(cleanQuery({ empty: "", nil: null })).toBeUndefined();

    await (
      api.listReminders as (
        params: Record<string, unknown>,
        query: Record<string, unknown>,
        opts: Record<string, unknown>,
      ) => Promise<unknown>
    )(
      { projectId: "a/b c" },
      { windowDays: 15, ignored: undefined },
      { fresh: true },
    );
    expect(transport.get).toHaveBeenCalledWith(
      "/api/v1/projects/a%2Fb%20c/reminders",
      { windowDays: 15 },
      { fresh: true },
    );

    await (
      api.previewInvite as (
        query: Record<string, unknown>,
        opts: Record<string, unknown>,
      ) => Promise<unknown>
    )({ token: "inv-tok" }, { token: "bearer-1" });
    expect(transport.optionalGet).toHaveBeenCalledWith(
      "/api/v1/invites/preview",
      { token: "inv-tok" },
      { token: "bearer-1" },
    );

    await (
      api.revokeInvite as (params: Record<string, unknown>) => Promise<unknown>
    )({
      projectId: PID,
      inviteId: BID,
    });
    expect(transport.mutate).toHaveBeenCalledWith(
      "DELETE",
      `/api/v1/projects/${PID}/invites/${BID}`,
    );

    expect(
      api.isFresh.getLineageGraph({ projectId: PID, lineageId: LID }),
    ).toBe(true);
    expect(transport.isFresh).toHaveBeenCalledWith(
      `/api/v1/projects/${PID}/lineages/${LID}/graph`,
      undefined,
    );

    const noFreshApi = createMiniProgramApi({
      get: vi.fn(),
      optionalGet: vi.fn(),
      mutate: vi.fn(),
    });
    expect(noFreshApi.isFresh.listLineages({ projectId: PID })).toBe(false);
  });

  it("builds non-JSON media and PDF URLs from the same OpenAPI manifest", () => {
    expect(
      urls.bookEditionPdf("https://yunpu.example.com///", {
        projectId: "p/1",
        bookId: "b 2",
        editionId: "e#3",
      }),
    ).toBe(
      "https://yunpu.example.com/api/v1/projects/p%2F1/books/b%202/editions/e%233/pdf",
    );
    expect(
      urls.projectMediaBase("https://yunpu.example.com/", {
        projectId: PID,
      }),
    ).toBe(`https://yunpu.example.com/api/v1/projects/${PID}/media`);
  });

  it("keeps all 53 routes allowed while continuing to block person deletion and book/article writes", () => {
    expect(ALLOWED_API_ROUTE_SPECS).toHaveLength(53);

    expect(
      isAllowedMiniProgramApiPath("GET", `/api/v1/projects/${PID}/reminders`),
    ).toBe(true);
    expect(
      isAllowedMiniProgramApiPath(
        "GET",
        `/api/v1/projects/${PID}/reminders?windowDays=15`,
      ),
    ).toBe(false);
    expect(
      isAllowedMiniProgramApiPath(
        "PUT",
        `/api/v1/projects/${PID}/layout-config`,
      ),
    ).toBe(true);
    expect(
      isAllowedMiniProgramApiPath("DELETE", `/api/v1/projects/${PID}`),
    ).toBe(true);

    // Strictly forbidden operations remain blocked
    expect(
      isAllowedMiniProgramApiPath(
        "DELETE",
        `/api/v1/projects/${PID}/persons/${LID}`,
      ),
    ).toBe(false);
    expect(
      isAllowedMiniProgramApiPath("POST", `/api/v1/projects/${PID}/articles`),
    ).toBe(false);
    expect(
      isAllowedMiniProgramApiPath("POST", `/api/v1/projects/${PID}/books`),
    ).toBe(false);
    expect(
      isAllowedMiniProgramApiPath(
        "POST",
        `/api/v1/projects/${PID}/books/${BID}/editions/${EID}/print-jobs`,
      ),
    ).toBe(false);
  });

  it("session.optionalGet sends stored token when present, explicit override, or anonymous", async () => {
    const seenAuth: Array<string | undefined> = [];
    const storage = new Map<string, string>();
    const wxApi = {
      getStorageSync: (key: string) => storage.get(key) ?? "",
      setStorageSync: (key: string, val: string) => {
        storage.set(key, String(val));
      },
      removeStorageSync: (key: string) => {
        storage.delete(key);
      },
      request: ({
        header,
        success,
      }: {
        header: Record<string, string>;
        success: (r: unknown) => void;
      }) => {
        seenAuth.push(header.Authorization);
        success({
          statusCode: 200,
          header: {},
          data: { ok: true, data: { projectName: "清河张氏" } },
        });
      },
    };
    const session = createMiniProgramSession({
      config: { API_BASE_URL: "https://yunpu.t-plus.com.cn" },
      wxApi,
    });

    await expect(
      session.optionalGet("/api/v1/invites/preview", { token: "t1" }),
    ).resolves.toEqual({ projectName: "清河张氏" });
    session.saveSession(
      "stored-tok",
      new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      { id: "u1", name: "测试" },
    );
    await session.optionalGet("/api/v1/invites/preview", { token: "t1" });
    await session.optionalGet(
      "/api/v1/invites/preview",
      { token: "t1" },
      { token: "override-tok" },
    );

    expect(seenAuth).toEqual([
      undefined,
      "Bearer stored-tok",
      "Bearer override-tok",
    ]);
  });

  it("keeps fixed response envelope unwrapping in me/index and family-manage/collaborators", () => {
    const meSrc = readFileSync(join(MP_ROOT, "pages/me/index.js"), "utf8");
    expect(meSrc).not.toContain("jr.requests");
    expect(meSrc).toContain("jr.items");

    const collabSrc = readFileSync(
      join(MP_ROOT, "subpackages/family-manage/collaborators.js"),
      "utf8",
    );
    expect(collabSrc).not.toContain("memRes.members");
    expect(collabSrc).toContain("memRes.items");
  });
});
