import { describe, expect, it } from "vitest";
import {
  buildCreateRelativeGraphCommand,
  buildParentEdgeDiff,
} from "../src/relativeGraphCommands";

describe("relativeGraphCommands: buildCreateRelativeGraphCommand", () => {
  it("builds dual parent edges for child when father anchor selects mother", () => {
    const cmd = buildCreateRelativeGraphCommand({
      lineageId: "lin-1",
      relation: "child",
      anchor: {
        id: "father-1",
        sex: "male",
        isAttachedSpouse: false,
        displayName: "陈父",
        childrenCount: 2,
      },
      form: {
        surname: "陈",
        name: "子明",
        gender: "male",
        isLiving: true,
        relationType: "生子",
        motherId: "mother-1",
        motherChildrenCount: 1,
        birthDate: {
          schemaVersion: 1,
          kind: "date",
          precision: "year",
          parts: { year: 1995 },
          originalText: "1995",
        },
      },
    });

    expect(cmd).toEqual({
      mode: "create_relative",
      payload: {
        anchorPersonId: "father-1",
        person: {
          lineageId: "lin-1",
          displayName: "陈子明",
          surname: "陈",
          sex: "male",
          isLiving: true,
        },
        relations: [
          {
            direction: "other_to_new",
            kind: "biological_parent",
            toRoleLabel: "生子",
            sortOrder: 2,
          },
          {
            otherPersonId: "mother-1",
            direction: "other_to_new",
            kind: "biological_parent",
            toRoleLabel: "生子",
            sortOrder: 1,
          },
        ],
        events: [
          {
            type: "birth",
            structuredDate: {
              schemaVersion: 1,
              kind: "date",
              precision: "year",
              parts: { year: 1995 },
              originalText: "1995",
            },
          },
        ],
      },
    });
  });

  it("uses motherRelationType when unattached female anchor creates child", () => {
    const cmd = buildCreateRelativeGraphCommand({
      lineageId: "lin-1",
      relation: "child",
      anchor: {
        id: "mother-1",
        sex: "female",
        isAttachedSpouse: false,
        childrenCount: 1,
      },
      form: {
        surname: "陈",
        name: "继女",
        gender: "female",
        isLiving: true,
        fatherRelationType: "生女",
        motherRelationType: "继子",
        motherId: "ignored-mother",
      },
    });

    expect(cmd).toEqual({
      mode: "create_relative",
      payload: {
        anchorPersonId: "mother-1",
        person: {
          lineageId: "lin-1",
          displayName: "陈继女",
          surname: "陈",
          sex: "female",
          isLiving: true,
        },
        relations: [
          {
            direction: "other_to_new",
            kind: "step_parent",
            toRoleLabel: "继子",
            sortOrder: 1,
          },
        ],
      },
    });
  });

  it("inherits all parent edges for sibling and falls back to create_person when orphan", () => {
    const withParents = buildCreateRelativeGraphCommand({
      lineageId: "lin-1",
      relation: "sibling",
      anchor: {
        id: "bro-1",
        sex: "male",
        isAttachedSpouse: false,
        parents: [
          { parentId: "p-dad", roleLabel: "生子", childrenCount: 1 },
          { parentId: "p-mom", roleLabel: "生子", childrenCount: 1 },
        ],
      },
      form: {
        surname: "陈",
        name: "次子",
        gender: "male",
        isLiving: false,
        deathCause: "老病",
        burialPlace: { schemaVersion: 1, kind: "phrase", originalText: "南山" },
      },
    });

    expect(withParents).toEqual({
      mode: "create_relative",
      payload: {
        anchorPersonId: "bro-1",
        person: {
          lineageId: "lin-1",
          displayName: "陈次子",
          surname: "陈",
          sex: "male",
          isLiving: false,
        },
        relations: [
          {
            otherPersonId: "p-dad",
            direction: "other_to_new",
            kind: "biological_parent",
            toRoleLabel: "生子",
            sortOrder: 1,
          },
          {
            otherPersonId: "p-mom",
            direction: "other_to_new",
            kind: "biological_parent",
            toRoleLabel: "生子",
            sortOrder: 1,
          },
        ],
        events: [
          { type: "death", metadata: { cause: "老病" } },
          {
            type: "burial",
            structuredPlace: {
              schemaVersion: 1,
              kind: "phrase",
              originalText: "南山",
            },
          },
        ],
      },
    });

    const orphan = buildCreateRelativeGraphCommand({
      lineageId: "lin-1",
      relation: "sibling",
      anchor: {
        id: "bro-1",
        sex: "male",
        isAttachedSpouse: false,
        parents: [],
      },
      form: {
        name: "",
        gender: "unknown",
        isLiving: true,
        birthPlace: { schemaVersion: 1, kind: "phrase", originalText: "贵阳" },
      },
    });

    expect(orphan).toEqual({
      mode: "create_person",
      person: {
        lineageId: "lin-1",
        displayName: "未命名",
        sex: "unknown",
        isLiving: true,
      },
      events: [
        {
          type: "birth",
          structuredPlace: {
            schemaVersion: 1,
            kind: "phrase",
            originalText: "贵阳",
          },
        },
      ],
    });
  });

  it("builds spouse edge with marriage lifecycle event and auto-links parent spouse", () => {
    const spouseCmd = buildCreateRelativeGraphCommand({
      lineageId: "lin-1",
      relation: "spouse",
      anchor: {
        id: "husband-1",
        sex: "male",
        isAttachedSpouse: false,
        displayName: "陈伯",
        spousesCount: 0,
      },
      form: {
        surname: "李",
        name: "淑芬",
        gender: "female",
        isLiving: true,
        marriageDate: { schemaVersion: 1, kind: "phrase", originalText: "1980" },
      },
    });

    expect(spouseCmd).toEqual({
      mode: "create_relative",
      payload: {
        anchorPersonId: "husband-1",
        person: {
          lineageId: "lin-1",
          displayName: "李淑芬",
          surname: "李",
          sex: "female",
          isLiving: true,
        },
        relations: [
          {
            direction: "other_to_new",
            kind: "spouse",
            fromRoleLabel: "夫",
            toRoleLabel: "妻子",
            sortOrder: 0,
          },
        ],
        events: [
          {
            type: "marriage",
            structuredDate: {
              schemaVersion: 1,
              kind: "phrase",
              originalText: "1980",
            },
            structuredPlace: null,
            description: "与陈伯结缡",
          },
        ],
      },
    });

    const motherCmd = buildCreateRelativeGraphCommand({
      lineageId: "lin-1",
      relation: "parent",
      anchor: {
        id: "child-1",
        sex: "female",
        isAttachedSpouse: false,
        parents: [{ parentId: "dad-1", sex: "male", spousesCount: 1 }],
      },
      form: {
        surname: "王",
        name: "秀英",
        gender: "female",
        isLiving: true,
      },
    });

    expect(motherCmd).toEqual({
      mode: "create_relative",
      payload: {
        anchorPersonId: "child-1",
        person: {
          lineageId: "lin-1",
          displayName: "王秀英",
          surname: "王",
          sex: "female",
          isLiving: true,
        },
        relations: [
          {
            direction: "new_to_other",
            kind: "biological_parent",
            toRoleLabel: "生女",
          },
          {
            otherPersonId: "dad-1",
            direction: "other_to_new",
            kind: "spouse",
            fromRoleLabel: "夫",
            toRoleLabel: "妻子",
            sortOrder: 1,
          },
        ],
      },
    });

    const fatherCmd = buildCreateRelativeGraphCommand({
      lineageId: "lin-1",
      relation: "parent",
      anchor: {
        id: "child-1",
        sex: "male",
        isAttachedSpouse: false,
        parents: [{ parentId: "mom-1", sex: "female" }],
      },
      form: {
        surname: "陈",
        name: "父",
        gender: "male",
        isLiving: true,
      },
    });

    expect(fatherCmd).toEqual({
      mode: "create_relative",
      payload: {
        anchorPersonId: "child-1",
        person: {
          lineageId: "lin-1",
          displayName: "陈父",
          surname: "陈",
          sex: "male",
          isLiving: true,
        },
        relations: [
          {
            direction: "new_to_other",
            kind: "biological_parent",
            toRoleLabel: "生子",
          },
          {
            otherPersonId: "mom-1",
            direction: "new_to_other",
            kind: "spouse",
            fromRoleLabel: "夫",
            toRoleLabel: "妻子",
            sortOrder: 0,
          },
        ],
      },
    });
  });
});

describe("relativeGraphCommands: buildParentEdgeDiff", () => {
  const existingEdges = [
    {
      relationId: "rel-dad",
      parentId: "dad-1",
      kind: "biological_parent" as const,
      toRoleLabel: "生子",
    },
    {
      relationId: "rel-mom",
      parentId: "mom-1",
      kind: "biological_parent" as const,
      toRoleLabel: "生子",
    },
  ];

  it("deletes previous edge and creates new edge when reparenting", () => {
    expect(
      buildParentEdgeDiff({
        childId: "child-1",
        previousParentId: "dad-1",
        nextParentId: "dad-2",
        roleLabel: "过继",
        parentEdges: existingEdges,
      }),
    ).toEqual({
      create: [
        {
          fromPersonId: "dad-2",
          toPersonId: "child-1",
          kind: "ritual_heir",
          toRoleLabel: "过继",
        },
      ],
      deleteIds: ["rel-dad"],
    });
  });

  it("updates role label in-place when keeping the same parent", () => {
    expect(
      buildParentEdgeDiff({
        childId: "child-1",
        previousParentId: "dad-1",
        nextParentId: "dad-1",
        roleLabel: "承嗣",
        parentEdges: existingEdges,
      }),
    ).toEqual({
      update: [
        {
          id: "rel-dad",
          kind: "ritual_heir",
          toRoleLabel: "承嗣",
        },
      ],
    });
  });

  it("deletes previous edge when clearing parent and returns null when unchanged", () => {
    expect(
      buildParentEdgeDiff({
        childId: "child-1",
        previousParentId: "dad-1",
        nextParentId: null,
        parentEdges: existingEdges,
      }),
    ).toEqual({
      deleteIds: ["rel-dad"],
    });

    expect(
      buildParentEdgeDiff({
        childId: "child-1",
        previousParentId: "dad-1",
        nextParentId: "dad-1",
        roleLabel: "生子",
        parentEdges: existingEdges,
      }),
    ).toBeNull();
  });
});
