import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import type { PersonDto } from "../../apps/web/src/features/lineage/api";
import { buildCanvasGraph } from "../../apps/web/src/features/lineage/canvas/utils/canvasLayoutEngine";
import {
  buildLineageGraphIndex,
  type IndexRelation,
} from "../../apps/web/src/features/lineage/domain/lineageGraphIndex";
import { buildTopology, layoutTree } from "../../packages/genealogy-core/src";

const require = createRequire(import.meta.url);
const { buildTreeLayout } =
  require("../../apps/miniprogram/lib/tree-layout.js") as {
    buildTreeLayout: (
      persons: Array<Record<string, unknown>>,
      relations: Array<Record<string, unknown>>,
      options?: Record<string, unknown>,
    ) => {
      units: Array<{
        generation: number;
        members: Array<{
          id: string;
          isSpouse: boolean;
          isFirstAncestor: boolean;
        }>;
      }>;
      generationMap: Record<string, number>;
    };
  };

const START_GENERATION = 1;

/** 合成场景（禁止真实族谱）：四世、两处入嫁、同世次兄妹。 */
const rawPersons = [
  { id: "g1", displayName: "张始祖", sex: "male" },
  { id: "g2", displayName: "王元配", sex: "female" },
  { id: "f1", displayName: "张二代", sex: "male" },
  { id: "f2", displayName: "李继室", sex: "female" },
  { id: "c1", displayName: "张三代", sex: "male" },
  { id: "c2", displayName: "张三妹", sex: "female" },
  { id: "m1", displayName: "赵氏", sex: "female" },
  { id: "k1", displayName: "张四代", sex: "male" },
];

const rawRelations = [
  { id: "r-s1", fromPersonId: "g1", toPersonId: "g2", kind: "spouse" },
  {
    id: "r-f1",
    fromPersonId: "g1",
    toPersonId: "f1",
    kind: "biological_parent",
  },
  {
    id: "r-f1-m",
    fromPersonId: "g2",
    toPersonId: "f1",
    kind: "biological_parent",
  },
  { id: "r-s2", fromPersonId: "f1", toPersonId: "f2", kind: "spouse" },
  {
    id: "r-c1",
    fromPersonId: "f1",
    toPersonId: "c1",
    kind: "biological_parent",
  },
  {
    id: "r-c1-m",
    fromPersonId: "f2",
    toPersonId: "c1",
    kind: "biological_parent",
  },
  {
    id: "r-c2",
    fromPersonId: "f1",
    toPersonId: "c2",
    kind: "biological_parent",
  },
  {
    id: "r-c2-m",
    fromPersonId: "f2",
    toPersonId: "c2",
    kind: "biological_parent",
  },
  { id: "r-s3", fromPersonId: "c1", toPersonId: "m1", kind: "spouse" },
  {
    id: "r-k1",
    fromPersonId: "c1",
    toPersonId: "k1",
    kind: "biological_parent",
  },
  {
    id: "r-k1-m",
    fromPersonId: "m1",
    toPersonId: "k1",
    kind: "biological_parent",
  },
];

const absoluteGenerations: Record<string, number> = {
  g1: 1,
  g2: 1,
  f1: 2,
  f2: 2,
  c1: 3,
  c2: 3,
  m1: 3,
  k1: 4,
};

function toPersonDto(person: (typeof rawPersons)[number]): PersonDto {
  return {
    projectId: "proj-parity",
    lineageId: "branch-parity",
    displayName: person.displayName,
    sex: person.sex as PersonDto["sex"],
    surname: "张",
    birthYear: null,
    deathYear: null,
    isLiving: true,
    generationWord: null,
    relationTitle: null,
    biography: null,
    notes: null,
    avatarKey: null,
    version: 1,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    ...person,
  };
}

function coreStructure() {
  const topology = buildTopology({
    persons: rawPersons,
    relations: rawRelations,
    projections: Object.entries(absoluteGenerations).map(
      ([personId, generation]) => ({
        personId,
        generation: generation - START_GENERATION,
      }),
    ),
    startGeneration: START_GENERATION,
  });
  const layout = layoutTree(topology, { direction: "vertical" });
  return new Map(
    layout.nodes.map((node) => [
      node.personId,
      {
        generation: node.generation,
        spouseGroupId: node.spouseGroupId,
        isAttachedSpouse: node.isAttachedSpouse,
        isFirstAncestor: node.isFirstAncestor,
      },
    ]),
  );
}

function webStructure() {
  const relations: IndexRelation[] = rawRelations.map((relation) => ({
    ...relation,
    isPrimary: relation.kind === "biological_parent",
    fromRoleLabel: null,
    toRoleLabel: null,
    sortOrder: 0,
  }));
  const graphIndex = buildLineageGraphIndex({
    persons: rawPersons,
    relations,
    projections: Object.entries(absoluteGenerations).map(
      ([personId, generation]) => ({
        personId,
        primaryPath: "0",
        generation: generation - START_GENERATION,
      }),
    ),
    startGeneration: START_GENERATION,
  });
  const graph = buildCanvasGraph(rawPersons.map(toPersonDto), {
    viewDirection: "vertical",
    graphIndex,
    clanSurname: "张",
  });
  return new Map(
    graph.nodes
      .filter((node) => node.type === "person")
      .map((node) => [
        node.id,
        {
          generation: node.data.generation,
          isAttachedSpouse: node.data.isAttachedSpouse,
          isFirstAncestor: node.data.isFirstAncestor,
        },
      ]),
  );
}

function miniprogramStructure() {
  const layout = buildTreeLayout(rawPersons, rawRelations, {
    startGeneration: START_GENERATION,
    clanSurname: "张",
    serverGenerations: absoluteGenerations,
  });
  const result = new Map<
    string,
    {
      generation: number;
      isAttachedSpouse: boolean;
      isFirstAncestor: boolean;
      spouseGroupId: string | null;
    }
  >();
  for (const unit of layout.units) {
    unit.members.forEach((member, index) => {
      result.set(member.id, {
        generation: unit.generation,
        isAttachedSpouse: member.isSpouse,
        isFirstAncestor: member.isFirstAncestor,
        spouseGroupId: index === 0 ? null : (unit.members[0]?.id ?? null),
      });
    });
  }
  return result;
}

describe("canvas structure parity — Web / 小程序 / 共享核心", () => {
  it("三端对同一合成族谱给出相同的节点集合、世次、夫妻组与始祖判定", () => {
    const core = coreStructure();
    expect(new Set(core.keys())).toEqual(new Set(rawPersons.map((p) => p.id)));

    // Web：节点集合与核心完全一致（含被判定为依附配偶的入嫁者）
    const web = webStructure();
    expect(new Set(web.keys())).toEqual(new Set(core.keys()));
    for (const [personId, expected] of core) {
      expect(web.get(personId)?.generation, `web generation ${personId}`).toBe(
        expected.generation,
      );
      expect(
        web.get(personId)?.isAttachedSpouse,
        `web attached ${personId}`,
      ).toBe(expected.isAttachedSpouse);
      expect(
        web.get(personId)?.isFirstAncestor,
        `web firstAncestor ${personId}`,
      ).toBe(expected.isFirstAncestor);
    }

    // 小程序：unit 成员 = 主脉本人 + 依附配偶，世次与始祖来自同一核心结构
    const mini = miniprogramStructure();
    expect(new Set(mini.keys())).toEqual(new Set(core.keys()));
    for (const [personId, expected] of core) {
      const actual = mini.get(personId);
      expect(actual?.generation, `mini generation ${personId}`).toBe(
        expected.generation,
      );
      expect(actual?.isAttachedSpouse, `mini attached ${personId}`).toBe(
        expected.isAttachedSpouse,
      );
      expect(actual?.spouseGroupId, `mini spouseGroup ${personId}`).toBe(
        expected.spouseGroupId,
      );
      expect(actual?.isFirstAncestor, `mini firstAncestor ${personId}`).toBe(
        expected.isFirstAncestor,
      );
    }
  });

  it("入嫁配偶只归入一个夫妻组，且始祖唯一", () => {
    const core = coreStructure();
    const attached = [...core.values()].filter((node) => node.isAttachedSpouse);
    expect(attached.map((node) => node.spouseGroupId).sort()).toEqual([
      "c1",
      "f1",
      "g1",
    ]);
    expect(
      [...core.entries()]
        .filter(([, node]) => node.isFirstAncestor)
        .map(([personId]) => personId),
    ).toEqual(["g1"]);
  });
});
