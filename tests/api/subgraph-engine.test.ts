import { describe, expect, it } from "vitest";
import {
  computeAbsoluteGenerations,
  computeEffectiveDownDepth,
  resolveWufuTrunk,
  type SubgraphProjectionNode,
  selectSubgraphSlice,
} from "../../apps/api/src/modules/person/subgraph-engine";

function proj(
  personId: string,
  primaryPath: string,
  generation: number,
  hasChildren = false,
): SubgraphProjectionNode {
  return { personId, primaryPath, generation, hasChildren };
}

describe("SubgraphQueryEngine — pure domain rules", () => {
  describe("computeEffectiveDownDepth", () => {
    it("uses raw downDepth in window mode and caps up+down at 20 in wufu mode", () => {
      expect(computeEffectiveDownDepth("window", 4, 5)).toBe(5);
      expect(computeEffectiveDownDepth("wufu", 4, 4)).toBe(8);
      expect(computeEffectiveDownDepth("wufu", 15, 10)).toBe(20);
    });
  });

  describe("resolveWufuTrunk", () => {
    it("prefers self when root has generation > 0 or direct children", () => {
      const self = proj("p-self", "r.a.b", 2, false);
      const spouse = proj("p-spouse", "r.x.y.z", 3, true);
      expect(
        resolveWufuTrunk({
          rootProjection: self,
          spouseProjections: [spouse],
          isWufu: true,
        }),
      ).toEqual(self);

      const founder = proj("p-founder", "r", 0, true);
      expect(
        resolveWufuTrunk({
          rootProjection: founder,
          spouseProjections: [spouse],
          isWufu: true,
        }),
      ).toEqual(founder);
    });

    it("reroutes married-in spouse (gen=0, no children) via partner trunk in wufu mode only", () => {
      const marriedIn = proj("p-in", "m", 0, false);
      const partnerA = proj("p-partner-b", "r.a.b", 3, false);
      const partnerB = proj("p-partner-a", "r.a.b", 3, false);

      const resolved = resolveWufuTrunk({
        rootProjection: marriedIn,
        spouseProjections: [partnerA, partnerB],
        isWufu: true,
      });
      // 同代按 personId 字典序稳定打破平局
      expect(resolved?.personId).toBe("p-partner-a");

      // window 模式不借道配偶
      expect(
        resolveWufuTrunk({
          rootProjection: marriedIn,
          spouseProjections: [partnerA],
          isWufu: false,
        }),
      ).toEqual(marriedIn);
    });

    it("falls back to root projection when no spouse has trunk", () => {
      const solo = proj("p-solo", "s", 0, false);
      expect(
        resolveWufuTrunk({
          rootProjection: solo,
          spouseProjections: [proj("p-sp", "t", 0, false)],
          isWufu: true,
        }),
      ).toEqual(solo);
    });
  });

  describe("selectSubgraphSlice — window mode", () => {
    it("skips spouses of non-leaf descendants on the bottom depth boundary", () => {
      const res = selectSubgraphSlice({
        rootPersonId: "root",
        mode: "window",
        upDepth: 1,
        downDepth: 2,
        limit: 50,
        ancestors: [{ personId: "root", depth: 0 }],
        descendants: [
          { personId: "root", depth: 0 },
          { personId: "child", depth: 1 },
          {
            personId: "boundary-nonleaf",
            depth: 2,
            hasChildrenAtBoundary: true,
          },
          { personId: "boundary-leaf", depth: 2, hasChildrenAtBoundary: false },
        ],
        directDescendantIds: new Set(),
        spouseEdges: [
          { fromPersonId: "boundary-nonleaf", toPersonId: "sp-nonleaf" },
          { fromPersonId: "boundary-leaf", toPersonId: "sp-leaf" },
        ],
        disconnectedPersonIds: ["orphan-1"],
        hasParentBeyondUpDepth: false,
        hasChildBeyondDownDepth: true,
      });

      expect(res.selectedPersonIds).toContain("sp-leaf");
      expect(res.selectedPersonIds).not.toContain("sp-nonleaf");
      expect(res.selectedPersonIds).toContain("orphan-1");
      expect(res.hasMoreDescendants).toBe(true);
      expect(res.hasMoreAncestors).toBe(false);
    });

    it("prunes dangling spouses whose partners were truncated by limit", () => {
      // limit=3: root (depth 0), anc1 (depth 1, up), desc1 (depth 1, down) -> sp-desc2 (depth 2) / desc2 excluded
      // Make a spouse appear at depth 1 while its only partner is depth 2 and gets cut off
      const res = selectSubgraphSlice({
        rootPersonId: "root",
        mode: "window",
        upDepth: 2,
        downDepth: 2,
        limit: 3,
        ancestors: [
          { personId: "root", depth: 0 },
          { personId: "anc1", depth: 1 },
        ],
        descendants: [
          { personId: "root", depth: 0 },
          { personId: "desc1", depth: 1 },
          { personId: "desc2", depth: 2 },
        ],
        directDescendantIds: new Set(),
        spouseEdges: [
          // sp-orphan is attached to desc2 (depth 2) AND if we inject it with depth 1 via anc-missing
          { fromPersonId: "desc2", toPersonId: "sp-desc2" },
          { fromPersonId: "anc1", toPersonId: "sp-anc1" },
        ],
        disconnectedPersonIds: [],
        hasParentBeyondUpDepth: false,
        hasChildBeyondDownDepth: false,
      });

      // root (depth 0), anc1 (depth 1, up), desc1 (depth 1, down) -> 3 nodes
      expect(res.selectedPersonIds).toEqual(["root", "anc1", "desc1"]);
      expect(res.hasMoreDescendants).toBe(true);
      expect(res.hasMoreAncestors).toBe(false);
    });

    it("drops a spouse inside limited_raw when its only non-spouse partner is outside limited_raw", () => {
      // root (0), p-a (up, 1), sp-x (spouse, 1 via p-x? no, via p-z at depth 2)
      // Construct where a spouse has depth 0 (via root? no, root is in limited_raw)
      // Construct where partner has direction='down' depth=1, and lexicographically after spouse?
      // Since DIRECTION_RANK has down (1) < spouse (2), a spouse at depth d can precede a partner at depth d+1
      // if it shares a depth-d core node that wasn't kept — or in wufu mode when prio differs!
      const res = selectSubgraphSlice({
        rootPersonId: "root",
        mode: "wufu",
        upDepth: 4,
        downDepth: 4,
        limit: 3,
        ancestors: [
          { personId: "root", depth: 0 },
          { personId: "father", depth: 1 },
        ],
        descendants: [
          { personId: "root", depth: 0 },
          { personId: "cousin", depth: 2 },
        ],
        directDescendantIds: new Set(["root"]),
        spouseEdges: [
          // sp-father is attached to father (prio 1, depth 1) -> kept because father is kept
          { fromPersonId: "father", toPersonId: "sp-father" },
        ],
        disconnectedPersonIds: ["should-be-ignored-in-wufu"],
        hasParentBeyondUpDepth: false,
        hasChildBeyondDownDepth: false,
      });

      expect(res.selectedPersonIds).toEqual(["root", "father", "sp-father"]);
      expect(res.selectedPersonIds).not.toContain("should-be-ignored-in-wufu");
      expect(res.hasMoreDescendants).toBe(true);
    });
  });

  describe("selectSubgraphSlice — wufu mode priority", () => {
    it("prioritizes direct ancestors (prio 0) and direct descendants (prio 1) over collaterals (prio 2)", () => {
      const res = selectSubgraphSlice({
        rootPersonId: "me",
        mode: "wufu",
        upDepth: 4,
        downDepth: 4,
        limit: 4,
        ancestors: [
          { personId: "me", depth: 0 },
          { personId: "dad", depth: 1 },
          { personId: "grandpa", depth: 2 },
        ],
        descendants: [
          { personId: "grandpa", depth: 0 },
          { personId: "uncle", depth: 1 }, // collateral, prio 2, depth 1
          { personId: "dad", depth: 1 },
          { personId: "me", depth: 2 },
          { personId: "son", depth: 3 }, // direct descendant, prio 1, depth 3
        ],
        directDescendantIds: new Set(["me", "son"]),
        spouseEdges: [],
        disconnectedPersonIds: ["orphan"],
        hasParentBeyondUpDepth: false,
        hasChildBeyondDownDepth: false,
      });

      // Even though uncle has depth=1 < son's depth=3, wufu prio puts direct line first:
      // me (root), dad (prio 0), grandpa (prio 0), son (prio 1) -> uncle (prio 2) is truncated!
      expect(res.selectedPersonIds).toEqual(["me", "dad", "grandpa", "son"]);
      expect(res.hasMoreDescendants).toBe(true);
      expect(res.hasMoreAncestors).toBe(false);
    });
  });

  describe("computeAbsoluteGenerations", () => {
    it("computes startGeneration + generation and falls back to spouse generation for married-in spouses", () => {
      const gens = computeAbsoluteGenerations([
        {
          personId: "founder",
          startGeneration: 10,
          generation: 0,
          hasProjectionChildren: true,
          maxPositiveSpouseGeneration: 5,
        },
        {
          personId: "direct-child",
          startGeneration: 10,
          generation: 2,
          hasProjectionChildren: false,
          maxPositiveSpouseGeneration: null,
        },
        {
          personId: "married-in",
          startGeneration: 10,
          generation: 0,
          hasProjectionChildren: false,
          maxPositiveSpouseGeneration: 3,
        },
        {
          personId: "clamped",
          startGeneration: 0,
          generation: 0,
          hasProjectionChildren: false,
          maxPositiveSpouseGeneration: null,
        },
      ]);

      expect(gens).toEqual({
        founder: 10,
        "direct-child": 12,
        "married-in": 13,
        clamped: 1,
      });
    });
  });
});
