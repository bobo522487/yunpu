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
});
