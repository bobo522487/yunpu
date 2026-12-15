import { describe, expect, it } from "vitest";
import {
  buildTopology,
  buildVisibleTree,
  computeFullPreset,
  computeInitialFoldState,
  computeWufuPreset,
  expandUpwardOneGeneration,
  revealPersonByMinimalPath,
} from "../src";
import type { CorePerson, CoreRelation } from "../src/types";

function makePerson(id: string, sex: "male" | "female" = "male"): CorePerson {
  return { id, displayName: id, sex };
}

function makeParentEdge(
  parentId: string,
  childId: string,
  sortOrder = 0,
): CoreRelation {
  return {
    id: `rel-${parentId}-${childId}`,
    fromPersonId: parentId,
    toPersonId: childId,
    kind: "biological_parent",
    isPrimary: true,
    sortOrder,
  };
}

function makeSpouseEdge(
  fromPersonId: string,
  toPersonId: string,
  sortOrder = 0,
): CoreRelation {
  return {
    id: `sp-${fromPersonId}-${toPersonId}`,
    fromPersonId,
    toPersonId,
    kind: "spouse",
    sortOrder,
  };
}

/**
 * 构建 12 代直系主干 g1 -> g2 -> ... -> g12，
 * 并在每一代 g2..g8 挂载一个旁系兄弟 branch-{n} 及其子节点 branch-{n}-child，
 * 以及 g6 的入嫁配偶 g6-spouse。
 */
function buildDeepLineageTopology() {
  const persons: CorePerson[] = [];
  const relations: CoreRelation[] = [];
  const projections: Array<{ personId: string; generation: number }> = [];

  for (let gen = 1; gen <= 12; gen++) {
    const id = `g${gen}`;
    persons.push(makePerson(id, "male"));
    projections.push({ personId: id, generation: gen - 1 });
    if (gen > 1) {
      relations.push(makeParentEdge(`g${gen - 1}`, id, 0));
    }
    if (gen >= 2 && gen <= 8) {
      const siblingId = `b${gen}`;
      const siblingChildId = `b${gen}-c`;
      persons.push(makePerson(siblingId, "male"));
      persons.push(makePerson(siblingChildId, "male"));
      projections.push({ personId: siblingId, generation: gen - 1 });
      projections.push({ personId: siblingChildId, generation: gen });
      relations.push(makeParentEdge(`g${gen - 1}`, siblingId, 1));
      relations.push(makeParentEdge(siblingId, siblingChildId, 0));
    }
  }

  // g6 的入嫁配偶（无父母）
  persons.push(makePerson("g6-spouse", "female"));
  relations.push(makeSpouseEdge("g6", "g6-spouse", 0));

  return buildTopology({
    startGeneration: 1,
    persons,
    relations,
    projections,
  });
}

describe("progressiveFolding (ADR-0092)", () => {
  it("buildVisibleTree supports visibleRootId and reports hasHiddenAncestors / hiddenParentId", () => {
    const topology = buildDeepLineageTopology();
    const visible = buildVisibleTree(topology, [], { visibleRootId: "g5" });

    expect(visible.visibleRootId).toBe("g5");
    expect(visible.hasHiddenAncestors).toBe(true);
    expect(visible.hiddenParentId).toBe("g4");
    expect(visible.visibleRoots.map((r) => r.id)).toEqual(["g5"]);
    // g1..g4 and b2..b5 are above/outside g5 subtree
    expect(visible.allVisibleIds.has("g4")).toBe(false);
    expect(visible.allVisibleIds.has("b5")).toBe(false);
    // g5, g6, g6-spouse, b6 are inside g5 subtree
    expect(visible.allVisibleIds.has("g5")).toBe(true);
    expect(visible.allVisibleIds.has("g6")).toBe(true);
    expect(visible.allVisibleIds.has("g6-spouse")).toBe(true);
    expect(visible.allVisibleIds.has("b6")).toBe(true);
    // g5 is NOT marked as firstAncestor because it has hidden ancestors
    expect(visible.firstAncestorIds.has("g5")).toBe(false);
  });

  it("computeWufuPreset sets visibleRootId up to 4 generations above bound person and folds deeper than +4 generations", () => {
    const topology = buildDeepLineageTopology();
    // 本人在 g6：向上 4 代为高祖父 g2，向下 4 代为 g10（g10 有子女 g11/g12，因此 g10 默认折叠）
    const preset = computeWufuPreset(topology, "g6");

    expect(preset.preset).toBe("wufu");
    expect(preset.visibleRootId).toBe("g2");
    expect(preset.collapsedPersonIds.has("g10")).toBe(true);
    expect(preset.collapsedPersonIds.has("g9")).toBe(false);

    const visible = buildVisibleTree(topology, preset.collapsedPersonIds, {
      visibleRootId: preset.visibleRootId,
    });
    expect(visible.hasHiddenAncestors).toBe(true);
    expect(visible.hiddenParentId).toBe("g1");
    expect(visible.allVisibleIds.has("g2")).toBe(true);
    expect(visible.allVisibleIds.has("g6")).toBe(true);
    expect(visible.allVisibleIds.has("g10")).toBe(true);
    expect(visible.allVisibleIds.has("g11")).toBe(false);
    expect(visible.allVisibleIds.has("g1")).toBe(false);
  });

  it("computeWufuPreset borrows main-line spouse trunk when bound person is an attached spouse", () => {
    const topology = buildDeepLineageTopology();
    const preset = computeWufuPreset(topology, "g6-spouse");

    expect(preset.visibleRootId).toBe("g2");
    expect(preset.collapsedPersonIds.has("g10")).toBe(true);
  });

  it("computeFullPreset expands all nodes when lineage <= 150 persons, and auto-folds at depth 4 when > 150", () => {
    const smallTopology = buildDeepLineageTopology();
    const smallPreset = computeFullPreset(smallTopology);
    expect(smallPreset.preset).toBe("full");
    expect(smallPreset.visibleRootId).toBeNull();
    expect(smallPreset.collapsedPersonIds.size).toBe(0);

    // Explicitly test with a low threshold to verify > threshold auto-folding at gen min+3
    const foldedPreset = computeFullPreset(smallTopology, {
      autoFoldThreshold: 10,
      initialDepth: 4,
    });
    expect(foldedPreset.visibleRootId).toBeNull();
    // g4 is generation 4 (minGen=1 + 3) and has children -> collapsed
    expect(foldedPreset.collapsedPersonIds.has("g4")).toBe(true);
    expect(foldedPreset.collapsedPersonIds.has("b4")).toBe(true);
    expect(foldedPreset.collapsedPersonIds.has("g1")).toBe(false);
    expect(foldedPreset.collapsedPersonIds.has("g3")).toBe(false);
  });

  it("expandUpwardOneGeneration moves visibleRootId up by 1 generation and collapses newly revealed sibling branches", () => {
    const topology = buildDeepLineageTopology();
    const start = computeWufuPreset(topology, "g8"); // visibleRootId = g4
    expect(start.visibleRootId).toBe("g4");

    const step1 = expandUpwardOneGeneration(topology, start);
    expect(step1.visibleRootId).toBe("g3");
    expect(step1.preset).toBe("custom");
    // b4 is the sibling branch of g4 under g3 -> must be collapsed by default
    expect(step1.collapsedPersonIds.has("b4")).toBe(true);
    expect(step1.collapsedPersonIds.has("g4")).toBe(false);

    const visible1 = buildVisibleTree(topology, step1.collapsedPersonIds, {
      visibleRootId: step1.visibleRootId,
    });
    expect(visible1.allVisibleIds.has("g3")).toBe(true);
    expect(visible1.allVisibleIds.has("b4")).toBe(true);
    expect(visible1.allVisibleIds.has("b4-c")).toBe(false);

    // Stepping up to g1 (true root) clears visibleRootId to null
    const step2 = expandUpwardOneGeneration(topology, step1); // g2
    expect(step2.visibleRootId).toBe("g2");
    expect(step2.collapsedPersonIds.has("b3")).toBe(true);

    const step3 = expandUpwardOneGeneration(topology, step2); // g1 (top root -> null)
    expect(step3.visibleRootId).toBeNull();
    expect(step3.collapsedPersonIds.has("b2")).toBe(true);
  });

  it("revealPersonByMinimalPath expands only the minimal path to a collapsed or above-root target", () => {
    const topology = buildDeepLineageTopology();
    const wufu = computeWufuPreset(topology, "g8"); // visibleRootId = g4

    // Case 1: Target is above visibleRootId in a sibling branch (b3-c under b3 under g2)
    const revealedAbove = revealPersonByMinimalPath(topology, wufu, "b3-c");
    expect(revealedAbove.visibleRootId).toBe("g2");
    expect(revealedAbove.collapsedPersonIds.has("b3")).toBe(false);
    // Unrelated sibling branch b4 revealed along g4->g3->g2 stays collapsed!
    expect(revealedAbove.collapsedPersonIds.has("b4")).toBe(true);

    const visibleAbove = buildVisibleTree(
      topology,
      revealedAbove.collapsedPersonIds,
      { visibleRootId: revealedAbove.visibleRootId },
    );
    expect(visibleAbove.allVisibleIds.has("b3-c")).toBe(true);
    expect(visibleAbove.allVisibleIds.has("b4-c")).toBe(false);

    // Case 2: Target is below collapsed g10 in wufu(g6)
    const wufu6 = computeWufuPreset(topology, "g6");
    const revealedBelow = revealPersonByMinimalPath(topology, wufu6, "g12");
    expect(revealedBelow.visibleRootId).toBe("g2");
    expect(revealedBelow.collapsedPersonIds.has("g10")).toBe(false);
    const visibleBelow = buildVisibleTree(
      topology,
      revealedBelow.collapsedPersonIds,
      { visibleRootId: revealedBelow.visibleRootId },
    );
    expect(visibleBelow.allVisibleIds.has("g12")).toBe(true);
  });

  it("revealPersonByMinimalPath collapses newly revealed collateral siblings along targetChain and disconnected roots", () => {
    // Tree A: a1 -> a2 -> a3 (a2 also has sibling a2b -> a2b-c; a1 has branch a1b -> a1b-1 -> a1b-1-c and a1b-2 -> a1b-2-c)
    // Tree B (disconnected): t2 -> t2-1 -> t2-1-c, t2-2 -> t2-2-c
    // Tree C (unrelated disconnected): t3 -> t3-1
    const persons = [
      "a1", "a2", "a3", "a2b", "a2b-c",
      "a1b", "a1b-1", "a1b-1-c", "a1b-2", "a1b-2-c",
      "t2", "t2-1", "t2-1-c", "t2-2", "t2-2-c",
      "t3", "t3-1",
    ].map((id) => makePerson(id));
    const relations = [
      makeParentEdge("a1", "a2"),
      makeParentEdge("a2", "a3"),
      makeParentEdge("a2", "a2b"),
      makeParentEdge("a2b", "a2b-c"),
      makeParentEdge("a1", "a1b"),
      makeParentEdge("a1b", "a1b-1"),
      makeParentEdge("a1b-1", "a1b-1-c"),
      makeParentEdge("a1b", "a1b-2"),
      makeParentEdge("a1b-2", "a1b-2-c"),
      makeParentEdge("t2", "t2-1"),
      makeParentEdge("t2-1", "t2-1-c"),
      makeParentEdge("t2", "t2-2"),
      makeParentEdge("t2-2", "t2-2-c"),
      makeParentEdge("t3", "t3-1"),
    ];
    const topology = buildTopology({ persons, relations, startGeneration: 1 });

    // Case 1: Deep collateral under LCA (visibleRoot = a3, target = a1b-1-c)
    const state1 = {
      visibleRootId: "a3",
      collapsedPersonIds: new Set<string>(),
      preset: "wufu" as const,
    };
    const revealed1 = revealPersonByMinimalPath(topology, state1, "a1b-1-c");
    expect(revealed1.visibleRootId).toBeNull(); // a1 is top root
    // Unrelated sibling on rootChain (a2b) and on targetChain (a1b-2) must be collapsed
    expect(revealed1.collapsedPersonIds.has("a2b")).toBe(true);
    expect(revealed1.collapsedPersonIds.has("a1b-2")).toBe(true);
    expect(revealed1.collapsedPersonIds.has("a1b-1")).toBe(false);

    // Case 2: Disconnected tree (visibleRoot = a3, target = t2-1-c)
    const revealed2 = revealPersonByMinimalPath(topology, state1, "t2-1-c");
    expect(revealed2.visibleRootId).toBeNull();
    expect(revealed2.collapsedPersonIds.has("a2b")).toBe(true);
    expect(revealed2.collapsedPersonIds.has("a1b")).toBe(true);
    expect(revealed2.collapsedPersonIds.has("t2-2")).toBe(true);
    expect(revealed2.collapsedPersonIds.has("t3")).toBe(true);
    expect(revealed2.collapsedPersonIds.has("t2-1")).toBe(false);
  });

  it("computeInitialFoldState picks wufu when bound person exists in topology, else full", () => {
    const topology = buildDeepLineageTopology();
    const withBound = computeInitialFoldState(topology, "g6");
    expect(withBound.preset).toBe("wufu");
    expect(withBound.visibleRootId).toBe("g2");

    const withoutBound = computeInitialFoldState(topology, null);
    expect(withoutBound.preset).toBe("full");
    expect(withoutBound.visibleRootId).toBeNull();
  });
});
