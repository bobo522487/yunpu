import { describe, expect, it, vi } from "vitest";

const bindingMod = require("../../apps/miniprogram/lib/person-binding-controller.js");

function createHarness(opts?: {
  myRole?: "owner" | "editor" | "viewer";
  boundPerson?: Record<string, unknown> | null;
  detailPerson?: Record<string, unknown> | null;
  omitSetActiveLineageId?: boolean;
  getImpl?: (path: string) => Promise<unknown>;
  mutateImpl?: (
    method: string,
    path: string,
    data?: Record<string, unknown>,
  ) => Promise<unknown>;
}) {
  const store = new Map<string, string>();
  const role = opts?.myRole ?? "viewer";
  const state: Record<string, unknown> = {
    ...bindingMod.createInitialBindingState(),
    activeProject: { id: "proj-1", name: "测试家族", myRole: role },
    myRole: role,
    lineages: [{ id: "lin-1", name: "大房" }],
    activeLineage: { id: "lin-1", name: "大房" },
    lineageIndex: 0,
    boundPerson: opts?.boundPerson ?? null,
    detailPerson: opts?.detailPerson ?? null,
    focusPersonId: "p-root",
    hasMoreAncestors: false,
    hasMoreDescendants: false,
  };
  const patchState = (patch: Record<string, unknown>) => {
    Object.assign(state, patch);
  };
  const toasts: Array<{ title: string; icon?: string }> = [];
  const onLoadSubtree = vi.fn(async () => {});
  const onApplyLayout = vi.fn();

  let nowMs = 1_700_000_000_000;
  let nextTimerId = 1;
  const intervals = new Map<number, () => void>();
  const clock = {
    now: () => nowMs,
    setTimeout: (fn: () => void) => {
      fn();
      return nextTimerId++;
    },
    clearTimeout: () => {},
    setInterval: (fn: () => void) => {
      const id = nextTimerId++;
      intervals.set(id, fn);
      return id;
    },
    clearInterval: (id: number) => {
      intervals.delete(id);
    },
  };

  const get = vi.fn(opts?.getImpl ?? (async () => ({})));
  const mutate = vi.fn(opts?.mutateImpl ?? (async () => ({ ok: true })));
  const storage: Record<string, unknown> = {
    readKey: (k: string) => store.get(k) ?? null,
    writeKey: (k: string, v: string | null) => {
      if (v === null) store.delete(k);
      else store.set(k, v);
    },
  };
  if (!opts?.omitSetActiveLineageId) {
    storage.setActiveLineageId = vi.fn();
  }

  const controller = bindingMod.createPersonBindingController({
    state,
    patchState,
    transport: { get, mutate },
    storage,
    clock,
    onToast: (t: { title: string; icon?: string }) => toasts.push(t),
    onLoadSubtree,
    onApplyLayout,
  });

  return {
    state,
    store,
    toasts,
    get,
    mutate,
    controller,
    onLoadSubtree,
    onApplyLayout,
    advanceMs: (ms: number) => {
      nowMs += ms;
      for (const fn of intervals.values()) fn();
    },
  };
}

describe("person-binding-controller standalone tests (without full lineage graph)", () => {
  it("auto-opens self-bind wizard once for unbound user, respects skip persistence, and honors pending open", () => {
    const h = createHarness();

    h.controller.handleProjectContextLoaded({
      projectId: "proj-1",
      lineagesCount: 1,
      boundPerson: null,
      suggestedBindPerson: null,
      canDirectBind: false,
    });
    expect(h.state.selfBindWizardVisible).toBe(true);
    expect(h.state.selfBindWizardStep).toBe("profile");

    h.controller.skipSelfBindWizard();
    expect(h.state.selfBindWizardVisible).toBe(false);
    expect(h.state.showUnboundFindBanner).toBe(true);

    h.controller.handleProjectContextLoaded({
      projectId: "proj-1",
      lineagesCount: 1,
      boundPerson: null,
      suggestedBindPerson: null,
      canDirectBind: false,
    });
    expect(h.state.selfBindWizardVisible).toBe(false);

    bindingMod.requestOpenSelfBindWizard(
      (k: string, v: string) => h.store.set(k, v),
      "proj-1",
    );
    h.controller.handleProjectContextLoaded({
      projectId: "proj-1",
      lineagesCount: 1,
      boundPerson: null,
      suggestedBindPerson: null,
      canDirectBind: false,
    });
    expect(h.state.selfBindWizardVisible).toBe(true);
  });

  it("supports direct bind for editors/owners without SMS modal", async () => {
    const h = createHarness({
      myRole: "owner",
      detailPerson: {
        id: "p-10",
        displayName: "陈明",
        lineageId: "lin-1",
      },
      mutateImpl: async (method, path) => {
        if (method === "PUT" && path.endsWith("/person-binding")) {
          return {
            boundPerson: {
              personId: "p-10",
              displayName: "陈明",
              lineageId: "lin-1",
            },
          };
        }
        return {};
      },
    });

    await h.controller.bindAsMe();
    expect(h.mutate).toHaveBeenCalledWith(
      "PUT",
      "/api/v1/projects/proj-1/person-binding",
      { personId: "p-10" },
    );
    expect(h.state.boundPerson).toEqual({
      personId: "p-10",
      displayName: "陈明",
      lineageId: "lin-1",
    });
    expect(h.state.canLocateSelf).toBe(true);
    expect(h.state.canBindAsMe).toBe(false);
    expect(h.onLoadSubtree).toHaveBeenCalledWith(
      "proj-1",
      { id: "lin-1", name: "大房" },
      "p-10",
      "wufu",
    );
  });

  it("handles viewer SMS send cooldown and verification against real SMS endpoints", async () => {
    const h = createHarness({
      myRole: "viewer",
      detailPerson: {
        id: "p-20",
        displayName: "陈华",
        lineageId: "lin-1",
      },
      mutateImpl: async (method, path) => {
        if (method === "POST" && path.endsWith("/person-binding/sms/send")) {
          return { ok: true };
        }
        if (method === "POST" && path.endsWith("/person-binding/sms/verify")) {
          return {
            boundPerson: {
              personId: "p-20",
              displayName: "陈华",
              lineageId: "lin-1",
            },
          };
        }
        throw new Error(`Unexpected mutate call: ${method} ${path}`);
      },
    });

    await h.controller.bindAsMe();
    expect(h.state.bindSmsMode).toBe(true);

    await h.controller.sendBindSms();
    expect(h.mutate).toHaveBeenCalledWith(
      "POST",
      "/api/v1/projects/proj-1/person-binding/sms/send",
      { personId: "p-20" },
    );
    expect(h.state.bindSmsCooldown).toBe(60);

    h.advanceMs(5_000);
    expect(h.state.bindSmsCooldown).toBe(55);

    h.controller.inputBindSmsCode("123456");
    await h.controller.verifyBindSms();
    expect(h.mutate).toHaveBeenCalledWith(
      "POST",
      "/api/v1/projects/proj-1/person-binding/sms/verify",
      { personId: "p-20", code: "123456" },
    );
    expect(h.state.bindSmsMode).toBe(false);
    expect(h.state.boundPerson).toEqual({
      personId: "p-20",
      displayName: "陈华",
      lineageId: "lin-1",
    });

    h.controller.clearTimers();
  });

  it("runs 3-step self-bind wizard search -> select -> submit even when storage omits setActiveLineageId", async () => {
    const h = createHarness({
      myRole: "owner",
      omitSetActiveLineageId: true,
      getImpl: async (path) => {
        if (path.includes("/person-binding/candidates")) {
          return {
            candidates: [
              {
                personId: "p-30",
                displayName: "陈立",
                sex: "male",
                birthYear: 1990,
                isLiving: true,
                lineageId: "lin-1",
                lineageName: "大房",
                hasPhone: true,
                isBound: false,
                childrenCount: 0,
              },
            ],
            total: 1,
            lineages: [{ id: "lin-1", name: "大房", count: 1 }],
          };
        }
        return {};
      },
      mutateImpl: async (method, path) => {
        if (method === "PUT" && path.endsWith("/person-binding")) {
          return {
            boundPerson: {
              personId: "p-30",
              displayName: "陈立",
              lineageId: "lin-1",
            },
          };
        }
        return {};
      },
    });

    h.controller.openSelfBindWizard();
    h.controller.updateSelfBindDraft("name", "陈立");
    await h.controller.searchSelfBindCandidates();

    expect(h.state.selfBindWizardStep).toBe("candidates");
    expect(h.state.selfBindCandidates).toHaveLength(1);

    h.controller.selectSelfBindCandidate("p-30");
    expect(h.state.selfBindWizardStep).toBe("confirm");

    await h.controller.submitSelfBind();
    expect(h.state.selfBindWizardVisible).toBe(false);
    expect(h.state.boundPerson).toEqual({
      personId: "p-30",
      displayName: "陈立",
      lineageId: "lin-1",
    });
    expect(h.onLoadSubtree).toHaveBeenCalledWith(
      "proj-1",
      { id: "lin-1", name: "大房" },
      "p-30",
      "wufu",
    );
  });
});
