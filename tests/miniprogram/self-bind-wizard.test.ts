import { describe, expect, it } from "vitest";
import wizard from "../../apps/miniprogram/lib/self-bind-wizard.js";

describe("miniprogram self-bind-wizard helpers (ADR-0094)", () => {
  it("validates 4-digit birth years within 1850..2100", () => {
    expect(wizard.parseOptionalBirthYear("1992")).toBe(1992);
    expect(wizard.parseOptionalBirthYear(" 1988 ")).toBe(1988);
    expect(wizard.parseOptionalBirthYear("")).toBeNull();
    expect(wizard.parseOptionalBirthYear("92")).toBeNull();
    expect(wizard.parseOptionalBirthYear("1700")).toBeNull();
    expect(wizard.parseOptionalBirthYear("2200")).toBeNull();
  });

  it("builds URL query string safely without undefined/empty params", () => {
    expect(
      wizard.buildCandidatesQueryString({
        q: "陈明",
        sex: "male",
        birthYear: 1990,
        fatherName: "陈建国",
        lineageId: "",
        limit: 20,
      }),
    ).toBe(
      `?q=${encodeURIComponent("陈明")}&sex=male&birthYear=1990&fatherName=${encodeURIComponent("陈建国")}&limit=20`,
    );

    expect(wizard.buildCandidatesQueryString({ parentId: "p-123" })).toBe(
      "?parentId=p-123",
    );
  });

  it("persists local draft, skip flag per project, and pending open trigger", () => {
    const store = new Map<string, string>();
    const read = (k: string) => store.get(k) || "";
    const write = (k: string, v: string) => {
      if (!v) store.delete(k);
      else store.set(k, v);
    };

    expect(wizard.loadSelfBindDraft(read)).toEqual({
      name: "",
      sex: "",
      birthYear: "",
      fatherName: "",
    });
    wizard.saveSelfBindDraft(write, {
      name: "陈明",
      sex: "male",
      birthYear: "1990",
      fatherName: "陈建国",
    });
    expect(wizard.loadSelfBindDraft(read)).toEqual({
      name: "陈明",
      sex: "male",
      birthYear: "1990",
      fatherName: "陈建国",
    });

    expect(wizard.hasSkippedSelfBindWizard(read, "proj-1")).toBe(false);
    wizard.markSkippedSelfBindWizard(write, "proj-1");
    expect(wizard.hasSkippedSelfBindWizard(read, "proj-1")).toBe(true);
    expect(wizard.hasSkippedSelfBindWizard(read, "proj-2")).toBe(false);

    wizard.requestOpenSelfBindWizard(write, "proj-1");
    expect(wizard.consumePendingOpenSelfBindWizard(read, write, "proj-2")).toBe(
      false,
    );
    expect(wizard.consumePendingOpenSelfBindWizard(read, write, "proj-1")).toBe(
      true,
    );
    // Consumed once
    expect(wizard.consumePendingOpenSelfBindWizard(read, write, "proj-1")).toBe(
      false,
    );
  });

  it("decorates candidate view model and formats admin copy texts", () => {
    const decorated = wizard.decorateCandidateForView({
      personId: "p-1",
      lineageId: "l-1",
      lineageName: "大房支谱",
      displayName: "陈明",
      secondaryNames: ["字子明"],
      sex: "male",
      isLiving: true,
      birthYear: 1990,
      deathYear: null,
      generationWord: "明",
      generation: 18,
      fatherName: "陈建国",
      motherName: "李秀英",
      spouseNames: ["王芳"],
      childrenCount: 2,
      isBound: false,
      score: 185,
      matchReasons: ["姓名精确匹配", "父名匹配"],
    });

    expect(decorated.metaLine).toBe("男 · 1990年生 · 健在 · 第 18 世 · 明字辈");
    expect(decorated.relationsLine).toBe("父：陈建国 · 母：李秀英 · 配偶：王芳");
    expect(decorated.canExpandChildren).toBe(true);
    expect(decorated.statusBadge).toBe("");

    const adminCopy = wizard.buildAdminContactCopyText(decorated, "13800138000");
    expect(adminCopy).toContain("大房支谱");
    expect(adminCopy).toContain("第 18 世");
    expect(adminCopy).toContain("父：陈建国");
    expect(adminCopy).toContain("13800138000");

    const unlistedCopy = wizard.buildUnlistedProfileCopyText({
      name: "陈明",
      sex: "male",
      birthYear: "1990",
      fatherName: "陈建国",
    });
    expect(unlistedCopy).toContain("陈明");
    expect(unlistedCopy).toContain("陈建国");
  });
});

import lineageSession from "../../apps/miniprogram/lib/lineage-session.js";

describe("lineage-session ADR-0094 self-bind wizard integration", () => {
  function createMockSession(opts: {
    myRole?: string;
    boundPerson?: Record<string, unknown> | null;
    suggestedBindPerson?: Record<string, unknown> | null;
    candidatesResponse?: Record<string, unknown>;
    childrenResponse?: Record<string, unknown>;
    smsSendError?: { code?: string; message: string } | null;
  }) {
    const store = new Map<string, string>();
    const mutates: Array<{ method: string; path: string; body: unknown }> = [];
    const gets: string[] = [];
    const toasts: Array<{ title: string; icon?: string }> = [];

    const session = lineageSession.createMiniProgramLineageSession({
      transport: {
        ensureSession: async () => ({
          authenticated: true,
          user: { phone: "13800138000" },
        }),
        get: async (path: string) => {
          gets.push(path);
          if (path === "/api/v1/projects") {
            return {
              items: [
                {
                  id: "proj-1",
                  name: "陈氏宗谱",
                  surname: "陈",
                  myRole: opts.myRole || "viewer",
                },
              ],
            };
          }
          if (path === "/api/v1/projects/proj-1/lineages") {
            return {
              lineages: [
                { id: "lin-1", name: "大房支谱", startGeneration: 1 },
                { id: "lin-2", name: "二房支谱", startGeneration: 1 },
              ],
            };
          }
          if (path === "/api/v1/projects/proj-1/person-binding") {
            return {
              boundPerson: opts.boundPerson ?? null,
              suggestedBindPerson: opts.suggestedBindPerson ?? null,
            };
          }
          if (path.startsWith("/api/v1/projects/proj-1/person-binding/candidates")) {
            if (path.includes("parentId=")) {
              return opts.childrenResponse || { items: [], totalMatched: 0, lineageFacets: [] };
            }
            return opts.candidatesResponse || { items: [], totalMatched: 0, lineageFacets: [] };
          }
          if (path.includes("/subtree")) {
            return { persons: [], relations: [], generations: {} };
          }
          return {};
        },
        mutate: async (method: string, path: string, body: unknown) => {
          mutates.push({ method, path, body });
          if (path.endsWith("/sms/send") && opts.smsSendError) {
            throw opts.smsSendError;
          }
          if (path.endsWith("/person-binding")) {
            return {
              boundPerson: {
                personId: (body as { personId: string }).personId,
                lineageId: "lin-2",
                displayName: "陈明",
              },
            };
          }
          return { ok: true };
        },
      },
      storage: {
        getActiveProjectId: () => store.get("active_project") || "",
        setActiveProjectId: (v: string) => store.set("active_project", v),
        getActiveLineageId: () => store.get("active_lineage") || "",
        setActiveLineageId: (v: string) => store.set("active_lineage", v),
        readKey: (k: string) => store.get(k) || "",
        writeKey: (k: string, v: string) => {
          if (!v) store.delete(k);
          else store.set(k, v);
        },
      },
      onToast: (t: { title: string; icon?: string }) => toasts.push(t),
    });

    return { session, store, gets, mutates, toasts };
  }

  it("auto-opens at step 1 when unbound, and skip collapses to top banner", async () => {
    const { session, store } = createMockSession({ myRole: "viewer" });
    await session.bootstrap();

    expect(session.getState().selfBindWizardVisible).toBe(true);
    expect(session.getState().selfBindWizardStep).toBe("profile");
    expect(session.getState().showUnboundFindBanner).toBe(false);

    session.skipSelfBindWizard();
    expect(session.getState().selfBindWizardVisible).toBe(false);
    expect(session.getState().showUnboundFindBanner).toBe(true);
    expect(store.get(`${wizard.SELF_BIND_SKIP_PREFIX}proj-1`)).toBe("1");
  });

  it("lands directly on step 3 confirm when suggestedBindPerson exists", async () => {
    const { session } = createMockSession({
      myRole: "editor",
      suggestedBindPerson: {
        personId: "p-99",
        lineageId: "lin-2",
        displayName: "陈明",
      },
    });
    await session.bootstrap();

    expect(session.getState().selfBindWizardVisible).toBe(true);
    expect(session.getState().selfBindWizardStep).toBe("confirm");
    expect(session.getState().selfBindSelected?.personId).toBe("p-99");
    expect(session.getState().selfBindSelected?.lineageName).toBe("二房支谱");
  });

  it("supports elder drill-down and cross-lineage direct bind for editor", async () => {
    const { session, mutates } = createMockSession({
      myRole: "editor",
      candidatesResponse: {
        items: [
          {
            personId: "p-father",
            lineageId: "lin-2",
            lineageName: "二房支谱",
            displayName: "陈建国",
            secondaryNames: [],
            sex: "male",
            isLiving: true,
            birthYear: 1962,
            deathYear: null,
            generationWord: "建",
            generation: 17,
            fatherName: null,
            motherName: null,
            spouseNames: [],
            childrenCount: 1,
            isBound: false,
            score: 120,
            matchReasons: ["姓名精确匹配"],
          },
        ],
        totalMatched: 1,
        lineageFacets: [{ lineageId: "lin-2", lineageName: "二房支谱", count: 1 }],
      },
      childrenResponse: {
        items: [
          {
            personId: "p-me",
            lineageId: "lin-2",
            lineageName: "二房支谱",
            displayName: "陈明",
            secondaryNames: [],
            sex: "male",
            isLiving: true,
            birthYear: 1990,
            deathYear: null,
            generationWord: "明",
            generation: 18,
            fatherName: "陈建国",
            motherName: null,
            spouseNames: [],
            childrenCount: 0,
            isBound: false,
            score: 100,
            matchReasons: ["子女直查"],
          },
        ],
        totalMatched: 1,
        lineageFacets: [{ lineageId: "lin-2", lineageName: "二房支谱", count: 1 }],
      },
    });

    await session.bootstrap();
    session.updateSelfBindDraft("name", "陈建国");
    await session.searchSelfBindCandidates({ mode: "self" });
    expect(session.getState().selfBindCandidates).toHaveLength(1);

    await session.toggleSelfBindChildren("p-father");
    expect(session.getState().selfBindExpandedMap["p-father"].children[0].personId).toBe("p-me");

    session.selectSelfBindCandidate("p-me");
    expect(session.getState().selfBindWizardStep).toBe("confirm");

    await session.submitSelfBind();
    expect(mutates).toContainEqual({
      method: "PUT",
      path: "/api/v1/projects/proj-1/person-binding",
      body: { personId: "p-me" },
    });
    expect(session.getState().selfBindWizardVisible).toBe(false);
    expect(session.getState().boundPerson?.personId).toBe("p-me");
    expect(session.getState().activeLineage?.id).toBe("lin-2");
  });

  it("handles viewer phone mismatch non-blockingly and allows locate-in-lineage", async () => {
    const { session } = createMockSession({
      myRole: "viewer",
      suggestedBindPerson: {
        personId: "p-me",
        lineageId: "lin-2",
        displayName: "陈明",
      },
      smsSendError: {
        code: "PHONE_MISMATCH",
        message: "谱中预留手机号与当前账号不一致",
      },
    });

    await session.bootstrap();
    await session.sendSelfBindSms();

    expect(session.getState().selfBindPhoneMismatch).toBe(true);
    expect(session.getState().selfBindError).toContain("不一致");

    await session.locateSelfBindCandidate("lin-2", "p-me");
    expect(session.getState().selfBindWizardVisible).toBe(false);
    expect(session.getState().activeLineage?.id).toBe("lin-2");
    expect(session.getState().showUnboundFindBanner).toBe(true);
  });
});
