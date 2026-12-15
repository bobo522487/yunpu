import { describe, expect, it } from "vitest";
import { resolveSubgraphProjections } from "../src/projection";
import type { CoreRelation } from "../src/types";

function rel(
  fromPersonId: string,
  toPersonId: string,
  kind: CoreRelation["kind"],
): CoreRelation {
  return { fromPersonId, toPersonId, kind };
}

describe("resolveSubgraphProjections", () => {
  it("按亲子 DAG 推导 0-indexed 相对世次并对齐无本支父母的配偶", () => {
    const projections = resolveSubgraphProjections({
      persons: [
        { id: "p-root" },
        { id: "p-child" },
        { id: "p-spouse" },
        { id: "p-grand" },
      ],
      relations: [
        rel("p-root", "p-child", "biological_parent"),
        rel("p-child", "p-spouse", "spouse"),
        rel("p-child", "p-grand", "biological_parent"),
      ],
    });

    const byId = new Map(projections.map((p) => [p.personId, p.generation]));
    expect(byId.get("p-root")).toBe(0);
    expect(byId.get("p-child")).toBe(1);
    expect(byId.get("p-spouse")).toBe(1);
    expect(byId.get("p-grand")).toBe(2);
  });

  it("优先采用服务端权威绝对世次并基于 startGeneration 转为相对世次，越界值钳制为 0", () => {
    const projections = resolveSubgraphProjections({
      persons: [{ id: "p1" }, { id: "p2" }, { id: "p3" }],
      relations: [
        rel("p1", "p2", "biological_parent"),
        rel("p2", "p3", "biological_parent"),
      ],
      startGeneration: 5,
      serverGenerations: { p1: 3, p2: 12, p3: 13 },
    });

    const byId = new Map(projections.map((p) => [p.personId, p.generation]));
    expect(byId.get("p1")).toBe(0); // absGen 3 < startGeneration 5 -> clamped to 0
    expect(byId.get("p2")).toBe(7); // 12 - 5
    expect(byId.get("p3")).toBe(8); // 13 - 5
  });

  it("服务端绝对世次部分缺失时优先用主干节点计算 anchorOffset，并强制对齐顶层与入嫁配偶", () => {
    const projections = resolveSubgraphProjections({
      persons: [
        { id: "top-husband" },
        { id: "top-wife" },
        { id: "son" },
        { id: "son-wife" },
      ],
      relations: [
        rel("top-husband", "top-wife", "spouse"),
        rel("top-husband", "son", "biological_parent"),
        rel("son", "son-wife", "spouse"),
      ],
      startGeneration: 1,
      serverGenerations: {
        "top-husband": 15,
        "top-wife": 1, // 脏数据或低世次兜底，应被对齐至伴侣世次 15
        son: 16,
        // son-wife 缺失权威世次，应继承 son 的世次 16
      },
    });

    const byId = new Map(projections.map((p) => [p.personId, p.generation]));
    expect(byId.get("top-husband")).toBe(14);
    expect(byId.get("top-wife")).toBe(14);
    expect(byId.get("son")).toBe(15);
    expect(byId.get("son-wife")).toBe(15);
  });

  it("遇到异常环路或孤立节点时安全回退而不死循环", () => {
    const projections = resolveSubgraphProjections({
      persons: [{ id: "a" }, { id: "b" }, { id: "solo" }],
      relations: [
        rel("a", "b", "biological_parent"),
        rel("b", "a", "biological_parent"),
      ],
    });

    const byId = new Map(projections.map((p) => [p.personId, p.generation]));
    expect(byId.get("a")).toBe(0);
    expect(byId.get("b")).toBe(0);
    expect(byId.get("solo")).toBe(0);
  });
});
