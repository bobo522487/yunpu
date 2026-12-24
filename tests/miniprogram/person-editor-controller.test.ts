import { describe, expect, it, vi } from "vitest";

const editorMod = require("../../apps/miniprogram/lib/person-editor-controller.js");

function createDeferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function createEditorHarness(opts?: {
  getImpl?: (path: string) => Promise<unknown>;
  mutateImpl?: (
    method: string,
    path: string,
    data?: Record<string, unknown>,
  ) => Promise<unknown>;
  onUnauthorized?: (err: unknown) => void;
}) {
  const personA = {
    id: "p-a",
    displayName: "陈甲",
    surname: "陈",
    sex: "male",
    isLiving: true,
    birthYear: 1980,
    lineageId: "lin-1",
    events: [],
    attributes: [],
  };
  const personB = {
    id: "p-b",
    displayName: "陈乙",
    surname: "陈",
    sex: "male",
    isLiving: true,
    birthYear: 1985,
    lineageId: "lin-1",
    events: [],
    attributes: [],
  };

  const state: Record<string, unknown> = {
    ...editorMod.createInitialPersonEditorState(),
    activeProject: { id: "proj-1", name: "陈氏宗族", myRole: "owner" },
    activeLineage: { id: "lin-1", name: "大房", surname: "陈" },
    myRole: "owner",
    boundPerson: null,
    focusPersonId: "p-a",
  };
  const patchState = (patch: Record<string, unknown>) => {
    Object.assign(state, patch);
  };
  const toasts: Array<{ title: string; icon?: string }> = [];
  const onLoadSubtree = vi.fn(async () => {});
  const get = vi.fn(
    opts?.getImpl ??
      (async (path: string) => {
        if (path.endsWith("/persons/p-a")) return { person: personA };
        if (path.endsWith("/persons/p-b")) return { person: personB };
        return { items: [] };
      }),
  );
  const mutate = vi.fn(opts?.mutateImpl ?? (async () => ({ ok: true })));

  const controller = editorMod.createPersonEditorController({
    state,
    patchState,
    transport: { get, mutate },
    getGraph: () => ({
      rawPersons: [personA, personB],
      rawRelations: [],
      personMap: { "p-a": personA, "p-b": personB },
      generationMap: { "p-a": 1, "p-b": 2 },
      topology: null,
    }),
    resolveClanSurname: () => "陈",
    resolveMediaBaseUrl: () => "",
    onToast: (t: { title: string; icon?: string }) => toasts.push(t),
    onLoadSubtree,
    onUnauthorized: opts?.onUnauthorized,
  });

  return {
    state,
    toasts,
    get,
    mutate,
    onLoadSubtree,
    controller,
    personA,
    personB,
  };
}

describe("person-editor-controller standalone tests (without full lineage graph)", () => {
  it("opens person detail and supports inline editing submission", async () => {
    const h = createEditorHarness();

    expect(h.controller.openPersonDetail("p-a")).toBe(true);
    expect(h.state.detailVisible).toBe(true);
    expect(h.state.detailDisplayName).toBe("甲");

    await h.controller.openInlineEditor("name");
    expect(h.state.inlineEditorVisible).toBe(true);
    expect(h.state.inlineEditorMode).toBe("name");

    h.controller.updateInlineEditorField("displayName", "陈甲新");
    await h.controller.submitInlineEditor(false);

    expect(h.mutate).toHaveBeenCalledWith(
      "PUT",
      "/api/v1/projects/proj-1/persons/p-a/aggregate",
      expect.objectContaining({
        names: expect.objectContaining({
          create: [
            expect.objectContaining({ value: "陈甲新", isPrimary: true }),
          ],
        }),
      }),
    );
    expect(h.state.inlineEditorVisible).toBe(false);
    expect(h.onLoadSubtree).toHaveBeenCalledTimes(1);
  });

  it("prevents stale editPersonDetail from overwriting Person B while Person B is loading", async () => {
    const personBLoad = createDeferred<{ person: Record<string, unknown> }>();
    let editModalCalls = 0;

    const h = createEditorHarness({
      getImpl: async (path) => {
        if (path.endsWith("/persons/p-a")) {
          return {
            person: {
              id: "p-a",
              displayName: "陈甲",
              surname: "陈",
              sex: "male",
              isLiving: true,
              birthYear: 1980,
              events: [],
              attributes: [],
            },
          };
        }
        if (path.endsWith("/persons/p-b")) {
          editModalCalls += 1;
          // Delay the openEditModal fetch for p-b
          if (editModalCalls >= 2) {
            return personBLoad.promise;
          }
          return {
            person: {
              id: "p-b",
              displayName: "陈乙",
              surname: "陈",
              sex: "male",
              isLiving: true,
              birthYear: 1985,
              events: [],
              attributes: [],
            },
          };
        }
        return { items: [] };
      },
    });

    // Open & load edit modal for Person A, then close
    h.controller.openPersonDetail("p-a");
    await h.controller.openEditModal();
    expect(h.state.editLoading).toBe(false);
    h.controller.closeEditModal();
    h.controller.closeDetail();

    // Switch to Person B and start loading its edit modal
    h.controller.openPersonDetail("p-b");
    const openBP = h.controller.openEditModal();
    expect(h.state.editLoading).toBe(true);

    // Tapping save while Person B is still loading MUST NOT fire PUT against Person A
    h.controller.updateEditField("displayName", "陈乙改");
    await h.controller.submitEditPerson();
    expect(h.mutate).not.toHaveBeenCalled();

    // Finish loading Person B, then save -> targets Person B cleanly
    personBLoad.resolve({
      person: {
        id: "p-b",
        displayName: "陈乙",
        surname: "陈",
        sex: "male",
        isLiving: true,
        birthYear: 1985,
        events: [],
        attributes: [],
      },
    });
    await openBP;
    expect(h.state.editLoading).toBe(false);

    h.controller.updateEditField("displayName", "陈乙改");
    await h.controller.submitEditPerson();
    expect(h.mutate).toHaveBeenCalledWith(
      "PUT",
      "/api/v1/projects/proj-1/persons/p-b/aggregate",
      expect.objectContaining({
        names: expect.objectContaining({
          create: [
            expect.objectContaining({ value: "陈乙改", isPrimary: true }),
          ],
        }),
      }),
    );
  });

  it("resets modals and calls onUnauthorized on 401 UNAUTHORIZED errors", async () => {
    const onUnauthorized = vi.fn();
    const unauthorizedErr = Object.assign(new Error("会话已过期"), {
      code: "UNAUTHORIZED",
      statusCode: 401,
    });
    const h = createEditorHarness({
      mutateImpl: async () => {
        throw unauthorizedErr;
      },
      onUnauthorized,
    });

    h.controller.openPersonDetail("p-a");
    await h.controller.openEditModal();
    h.controller.updateEditField("displayName", "陈甲改");
    await h.controller.submitEditPerson();

    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(h.state.editModalVisible).toBe(false);
    expect(h.state.detailVisible).toBe(false);
    expect(h.toasts.at(-1)?.title).toBe("会话已过期");

    h.controller.openPersonDetail("p-b");
    await h.controller.openInlineEditor("name");
    h.controller.updateInlineEditorField("displayName", "陈乙改");
    await h.controller.submitInlineEditor(false);

    expect(onUnauthorized).toHaveBeenCalledTimes(2);
    expect(h.state.inlineEditorVisible).toBe(false);
    expect(h.state.detailVisible).toBe(false);
  });

  it("invalidates stale cache and marks editLoadFailed on 409 VERSION_CONFLICT", async () => {
    const conflictErr = Object.assign(new Error("版本冲突"), {
      code: "VERSION_CONFLICT",
      statusCode: 409,
    });
    const mutateImpl = vi.fn(async () => {
      throw conflictErr;
    });
    const h = createEditorHarness({ mutateImpl });

    h.controller.openPersonDetail("p-a");
    await h.controller.openEditModal();
    h.controller.updateEditField("displayName", "陈甲改");
    await h.controller.submitEditPerson();

    expect(h.state.editSubmitting).toBe(false);
    expect(h.state.editLoadFailed).toBe(true);
    expect(h.toasts.at(-1)?.title).toBe("版本冲突");

    // Subsequent submit while editLoadFailed=true MUST be blocked until modal reloads
    mutateImpl.mockClear();
    await h.controller.submitEditPerson();
    expect(mutateImpl).not.toHaveBeenCalled();

    // Inline editor 409 clears cache, closes overlay, and triggers detail refresh
    h.controller.closeEditModal();
    const initialGetCount = h.get.mock.calls.length;
    await h.controller.openInlineEditor("biography");
    h.controller.updateInlineEditorField("biography", "新传记");
    await h.controller.submitInlineEditor(false);

    expect(h.state.inlineEditorVisible).toBe(false);
    expect(h.toasts.at(-1)?.title).toBe("版本冲突");
    expect(h.get.mock.calls.length).toBeGreaterThan(initialGetCount);
  });

  it("aborts inline submit without PUT when ensureDetailFullPerson gets 401 and blocks empty openEditModal response", async () => {
    const onUnauthorized = vi.fn();
    const unauthorizedErr = Object.assign(new Error("会话已过期"), {
      code: "UNAUTHORIZED",
      statusCode: 401,
    });
    let failGetWith401 = false;
    let returnEmptyEditPerson = false;

    const h = createEditorHarness({
      getImpl: async (path) => {
        if (failGetWith401 && path.endsWith("/persons/p-a")) {
          throw unauthorizedErr;
        }
        if (returnEmptyEditPerson && path.endsWith("/persons/p-a")) {
          return {};
        }
        if (path.endsWith("/persons/p-a")) {
          return {
            person: {
              id: "p-a",
              displayName: "陈甲",
              surname: "陈",
              sex: "male",
              isLiving: true,
              birthYear: 1980,
              events: [],
              attributes: [],
            },
          };
        }
        return { items: [] };
      },
      onUnauthorized,
    });

    // 1) Open inline editor after pre-cache, then simulate cache miss + 401 during submitInlineEditor
    h.controller.openPersonDetail("p-a");
    await h.controller.openInlineEditor("name");
    expect(h.state.inlineEditorVisible).toBe(true);
    failGetWith401 = true;
    h.controller.resetCache();
    h.controller.updateInlineEditorField("displayName", "陈甲改");
    await h.controller.submitInlineEditor(false);

    expect(h.mutate).not.toHaveBeenCalled();
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(h.state.inlineEditorVisible).toBe(false);
    expect(h.state.detailVisible).toBe(false);

    // 2) openEditModal empty payload marks editLoadFailed=true and prevents submitEditPerson PUT
    failGetWith401 = false;
    h.controller.openPersonDetail("p-a");
    returnEmptyEditPerson = true;
    await h.controller.openEditModal();
    expect(h.state.editLoadFailed).toBe(true);
    h.controller.updateEditField("displayName", "陈甲改");
    await h.controller.submitEditPerson();
    expect(h.mutate).not.toHaveBeenCalled();

    // 3) submitAddPerson 401 closes add modal and resets session
    h.controller.closeEditModal();
    const hAdd401 = createEditorHarness({
      mutateImpl: async () => {
        throw unauthorizedErr;
      },
      onUnauthorized,
    });
    hAdd401.controller.openPersonDetail("p-a");
    hAdd401.controller.openAddRelativeModal();
    hAdd401.controller.updateAddField("displayName", "陈子");
    await hAdd401.controller.submitAddPerson();
    expect(onUnauthorized).toHaveBeenCalledTimes(2);
    expect(hAdd401.state.addModalVisible).toBe(false);
    expect(hAdd401.state.detailVisible).toBe(false);
  });

  it("ADR-0147: excludes education_level and occupation from INLINE_BASIC_INFO_CATEGORIES", () => {
    const h = createEditorHarness();
    const keys = h.state.inlineBasicInfoCategories.map((c) => c.key);
    expect(keys).not.toContain("attr:education_level");
    expect(keys).not.toContain("attr:occupation");
    expect(keys).toContain("attr:phone");
    expect(keys).toContain("attr:custom");
  });

  it("ADR-0148: exposes grouped event categories (生命周期/个人经历), supports direct pill selection, and echoes compat types on edit", async () => {
    const h = createEditorHarness({
      getImpl: async (url) => {
        if (url.includes("/persons/p-a")) {
          return {
            person: {
              id: "p-a",
              displayName: "陈甲",
              surname: "陈",
              sex: "male",
              isLiving: true,
              birthYear: 1980,
              events: [
                {
                  id: "ev-grad",
                  type: "graduation",
                  description: "大学毕业",
                },
              ],
              attributes: [],
            },
          };
        }
        return { items: [] };
      },
    });

    expect(
      h.state.inlineEventTypeGroups.map((g: { label: string }) => g.label),
    ).toEqual(["生命周期", "个人经历"]);
    expect(
      h.state.inlineEventTypeGroups[0].options.map(
        (o: { code: string; label: string }) => [o.code, o.label],
      ),
    ).toEqual([
      ["burial", "安葬"],
      ["reburial", "迁葬"],
      ["cremation", "火葬"],
      ["adoption", "收养"],
    ]);
    expect(
      h.state.inlineEventTypeGroups[1].options.map(
        (o: { code: string; label: string }) => [o.code, o.label],
      ),
    ).toEqual([
      ["education", "教育"],
      ["career", "职业"],
      ["retirement", "退休"],
      ["residence", "迁居"],
      ["other", "其他"],
    ]);

    h.controller.openPersonDetail("p-a");
    await h.controller.openInlineEditor("event", "ev-grad");
    expect(h.state.inlineEditorForm.eventType).toBe("graduation");
    expect(
      h.state.inlineEventTypeGroups[1].options.some(
        (o: { code: string; label: string }) =>
          o.code === "graduation" && o.label === "毕业",
      ),
    ).toBe(true);

    h.controller.updateInlineEditorField("eventType", "burial");
    expect(h.state.inlineEditorForm.eventType).toBe("burial");
    expect(h.state.inlineEditorForm.eventTypeIndex).toBe(0);
  });
});
