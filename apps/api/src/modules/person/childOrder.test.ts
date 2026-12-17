import { describe, expect, it } from "vitest";
import {
  computeChildOrderUpdates,
  type ParentChildOrderEdge,
} from "./childOrder";

describe("computeChildOrderUpdates", () => {
  it("从母亲侧调整共同儿女排行时同步更新主父边并保留同父异母子女槽位", () => {
    const edges: ParentChildOrderEdge[] = [
      // 母亲 M1 的两个孩子 A、B
      { id: "m1-a", fromPersonId: "M1", toPersonId: "A", sortOrder: null },
      { id: "m1-b", fromPersonId: "M1", toPersonId: "B", sortOrder: null },
      // 父亲 F 的三个孩子 A(0)、C(1, 继室所生)、B(2)
      { id: "f-a", fromPersonId: "F", toPersonId: "A", sortOrder: 0 },
      { id: "f-c", fromPersonId: "F", toPersonId: "C", sortOrder: 1 },
      { id: "f-b", fromPersonId: "F", toPersonId: "B", sortOrder: 2 },
    ];

    const updates = computeChildOrderUpdates("M1", ["B", "A"], edges);
    const byId = new Map(updates.map((u) => [u.relationId, u.sortOrder]));

    // M1 侧更新为 B(0), A(1)
    expect(byId.get("m1-b")).toBe(0);
    expect(byId.get("m1-a")).toBe(1);
    // F 侧：槽位 0 与 2 互换为 B(0), A(2)，C 仍保留在槽位 1（无变化不发更新）
    expect(byId.get("f-b")).toBe(0);
    expect(byId.get("f-a")).toBe(2);
    expect(byId.has("f-c")).toBe(false);
  });

  it("从父亲侧重排全部儿女时同步更新母亲侧共同儿女的相对顺序", () => {
    const edges: ParentChildOrderEdge[] = [
      { id: "f-a", fromPersonId: "F", toPersonId: "A", sortOrder: 0 },
      { id: "f-b", fromPersonId: "F", toPersonId: "B", sortOrder: 1 },
      { id: "f-c", fromPersonId: "F", toPersonId: "C", sortOrder: 2 },
      { id: "m1-a", fromPersonId: "M1", toPersonId: "A", sortOrder: 0 },
      { id: "m1-b", fromPersonId: "M1", toPersonId: "B", sortOrder: 1 },
      { id: "m2-c", fromPersonId: "M2", toPersonId: "C", sortOrder: 0 },
    ];

    const updates = computeChildOrderUpdates("F", ["C", "B", "A"], edges);
    const byId = new Map(updates.map((u) => [u.relationId, u.sortOrder]));

    expect(byId.get("f-c")).toBe(0);
    expect(byId.has("f-b")).toBe(false); // 仍为 1
    expect(byId.get("f-a")).toBe(2);
    // M1 同步变为 B(0), A(1)
    expect(byId.get("m1-b")).toBe(0);
    expect(byId.get("m1-a")).toBe(1);
    // M2 仅 1 位共同子女 C，不变
    expect(byId.has("m2-c")).toBe(false);
  });
});
