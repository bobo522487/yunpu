import { describe, expect, it } from "vitest";
import { resolveSubgraphDisplayName } from "../src/modules/person/subgraph-engine";

describe("subgraph-engine displayName resolution", () => {
  it("prefers primary person_name value over stored displayName and surname", () => {
    expect(resolveSubgraphDisplayName("陈兴恕", "陈", "陈")).toBe("陈兴恕");
  });

  it("falls back to stored person.displayName when primary person_name is absent", () => {
    expect(resolveSubgraphDisplayName(undefined, "陈兴恕", "陈")).toBe(
      "陈兴恕",
    );
    expect(resolveSubgraphDisplayName("   ", "陈兴恕", "陈")).toBe("陈兴恕");
  });

  it("falls back to surname and then empty string when both name sources are blank", () => {
    expect(resolveSubgraphDisplayName(null, "", "陈")).toBe("陈");
    expect(resolveSubgraphDisplayName(null, null, null)).toBe("");
  });
});
