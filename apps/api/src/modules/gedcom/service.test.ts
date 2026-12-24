import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GedcomImportStageEvent } from "./gedcomTypes";

const mocks = vi.hoisted(() => ({
  withProjectAction: vi.fn(),
  createLineageInTx: vi.fn(),
  getLineageInTx: vi.fn(),
  replaceLineageGraphMutation: vi.fn(),
  mergeLineageGraphMutation: vi.fn(),
  queryLineageGraphData: vi.fn(),
  countLineagePersons: vi.fn(),
  recordGedcomImportedActivity: vi.fn(),
}));

vi.mock("../../access", () => ({
  withProjectAction: mocks.withProjectAction,
}));

vi.mock("../lineage/service", () => ({
  createLineageInTx: mocks.createLineageInTx,
  getLineageInTx: mocks.getLineageInTx,
}));

vi.mock("../person/mutations", () => ({
  mergeLineageGraphMutation: mocks.mergeLineageGraphMutation,
  replaceLineageGraphMutation: mocks.replaceLineageGraphMutation,
}));

vi.mock("../person/reads", () => ({
  countLineagePersons: mocks.countLineagePersons,
  queryLineageGraphData: mocks.queryLineageGraphData,
}));

vi.mock("../project/family-reminders", () => ({
  recordGedcomImportedActivity: mocks.recordGedcomImportedActivity,
}));

import {
  importLineageGedcom,
  mergeLineageGedcom,
  replaceLineageGedcom,
} from "./service";

const MINIMAL_GEDCOM = [
  "0 HEAD",
  "1 GEDC",
  "2 VERS 7.0",
  "0 @I1@ INDI",
  "1 NAME 陈 /大公/",
  "1 SEX M",
  "0 TRLR",
].join("\n");

const EMPTY_GEDCOM = ["0 HEAD", "1 GEDC", "2 VERS 7.0", "0 TRLR"].join("\n");

describe("gedcom write pipeline (import / merge / replace)", () => {
  const fakeTx = { db: {} as never, projectId: "p1", userId: "u1" };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.withProjectAction.mockImplementation(
      async (
        _userId: string,
        _projectId: string,
        _perm: string,
        fn: (tx: typeof fakeTx) => Promise<unknown>,
      ) => fn(fakeTx),
    );
  });

  it("runs parse -> auth -> activity -> commit stages for importLineageGedcom", async () => {
    const lineage = { id: "lin-1", name: "陈氏总谱" };
    mocks.createLineageInTx.mockResolvedValue({ lineage });
    mocks.replaceLineageGraphMutation.mockResolvedValue({
      personCount: 1,
      relationCount: 0,
      eventCount: 0,
    });

    const stages: GedcomImportStageEvent[] = [];
    const summary = await importLineageGedcom(
      "u1",
      "p1",
      { name: "陈氏总谱", gedcomText: MINIMAL_GEDCOM },
      { onStage: (ev) => stages.push(ev) },
    );

    expect(summary.lineage).toEqual(lineage);
    expect(summary.stats.personCount).toBe(1);
    expect(stages.map((s) => `${s.phase}:${s.status}`)).toEqual([
      "parse:started",
      "parse:completed",
      "auth:started",
      "auth:completed",
      "activity:started",
      "activity:completed",
      "commit:completed",
    ]);
    expect(mocks.recordGedcomImportedActivity).toHaveBeenCalledWith(fakeTx.db, {
      projectId: "p1",
      lineageId: "lin-1",
      lineageName: "陈氏总谱",
      personCount: 1,
      actorUserId: "u1",
    });
  });

  it("emits parse:failed and aborts before opening transaction when GEDCOM has no INDI", async () => {
    const stages: GedcomImportStageEvent[] = [];

    await expect(
      importLineageGedcom(
        "u1",
        "p1",
        { name: "空谱", gedcomText: EMPTY_GEDCOM },
        { onStage: (ev) => stages.push(ev) },
      ),
    ).rejects.toMatchObject({ code: "VALIDATION", status: 400 });

    expect(stages.map((s) => `${s.phase}:${s.status}`)).toEqual([
      "parse:started",
      "parse:failed",
    ]);
    expect(mocks.withProjectAction).not.toHaveBeenCalled();
  });

  it("rejects mode=merge in replaceLineageGedcom to enforce ADR-0145 physical isolation", async () => {
    await expect(
      replaceLineageGedcom("u1", "p1", "lin-1", {
        gedcomText: MINIMAL_GEDCOM,
        mode: "merge",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION", status: 400 });

    expect(mocks.withProjectAction).not.toHaveBeenCalled();
    expect(mocks.replaceLineageGraphMutation).not.toHaveBeenCalled();
    expect(mocks.mergeLineageGraphMutation).not.toHaveBeenCalled();
  });

  it("replaces an existing lineage cleanly through replaceLineageGedcom", async () => {
    const lineage = { id: "lin-1", name: "陈氏总谱" };
    mocks.getLineageInTx.mockResolvedValue(lineage);
    mocks.replaceLineageGraphMutation.mockResolvedValue({
      personCount: 1,
      relationCount: 0,
      eventCount: 0,
    });

    const summary = await replaceLineageGedcom("u1", "p1", "lin-1", {
      gedcomText: MINIMAL_GEDCOM,
      mode: "replace",
    });

    expect(summary.lineage).toEqual(lineage);
    expect(mocks.replaceLineageGraphMutation).toHaveBeenCalledTimes(1);
    expect(mocks.mergeLineageGraphMutation).not.toHaveBeenCalled();
  });

  it("validates merge decisions and isolates mergeLineageGedcom from replaceLineageGraphMutation", async () => {
    const lineage = { id: "lin-1", name: "陈氏总谱" };
    mocks.getLineageInTx.mockResolvedValue(lineage);
    mocks.queryLineageGraphData.mockResolvedValue({
      persons: [
        {
          id: "existing-1",
          projectId: "p1",
          lineageId: "lin-1",
          displayName: "陈大公",
          surname: "陈",
          sex: "male",
          isLiving: false,
          birthYear: null,
          deathYear: null,
          names: [],
          events: [],
        },
      ],
      relations: [],
      coupleEvents: [],
    });

    // Rejects unknown targetPersonId
    await expect(
      mergeLineageGedcom("u1", "p1", "lin-1", {
        gedcomText: MINIMAL_GEDCOM,
        decisions: [
          { xref: "@I1@", action: "merge", targetPersonId: "missing-id" },
        ],
      }),
    ).rejects.toMatchObject({ code: "VALIDATION", status: 400 });

    mocks.mergeLineageGraphMutation.mockResolvedValue({
      personCount: 1,
      relationCount: 0,
      eventCount: 0,
      newPersonCount: 0,
      matchedPersonCount: 1,
    });

    const merged = await mergeLineageGedcom("u1", "p1", "lin-1", {
      gedcomText: MINIMAL_GEDCOM,
      decisions: [
        { xref: "@I1@", action: "merge", targetPersonId: "existing-1" },
      ],
    });

    expect(merged.stats.matchedPersonCount).toBe(1);
    expect(mocks.mergeLineageGraphMutation).toHaveBeenCalledTimes(1);
    expect(mocks.replaceLineageGraphMutation).not.toHaveBeenCalled();
    expect(mocks.recordGedcomImportedActivity).toHaveBeenCalledWith(fakeTx.db, {
      projectId: "p1",
      lineageId: "lin-1",
      lineageName: "陈氏总谱",
      personCount: 0,
      actorUserId: "u1",
    });
  });
});
