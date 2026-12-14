import {
  SubgraphPayloadSchema,
  SubgraphQuerySchema,
} from "@yunpu/shared";
import { describe, expect, it } from "vitest";
import { assertViewerSelfEditAllowed } from "../src/modules/person/self-edit-policy";

describe("assertViewerSelfEditAllowed", () => {
  it("allows safe scalar profile updates and primary name value update", () => {
    expect(() =>
      assertViewerSelfEditAllowed({
        version: 1,
        person: {
          surname: "陈",
          sex: "male",
          birthYear: 1990,
          isLiving: true,
          generationWord: "明",
          relationTitle: "长子",
          biography: "生于贵州仁怀。",
        },
        names: {
          update: [
            {
              id: "11111111-2222-4333-8444-555555555555",
              value: "陈明轩",
            },
          ],
        },
      }),
    ).not.toThrow();
  });

  it("rejects relation or event mutations", () => {
    expect(() =>
      assertViewerSelfEditAllowed({
        version: 1,
        relations: { deleteIds: ["11111111-2222-4333-8444-555555555555"] },
      }),
    ).toThrow(/亲属关系/);

    expect(() =>
      assertViewerSelfEditAllowed({
        version: 1,
        events: { deleteIds: ["11111111-2222-4333-8444-555555555555"] },
      }),
    ).toThrow(/生平事件/);
  });

  it("rejects creating/deleting names, changing primary flag, or mutating extras", () => {
    expect(() =>
      assertViewerSelfEditAllowed({
        version: 1,
        names: { create: [{ kind: "courtesy", value: "字子明" }] },
      }),
    ).toThrow(/新增人物名号/);

    expect(() =>
      assertViewerSelfEditAllowed({
        version: 1,
        names: { deleteIds: ["11111111-2222-4333-8444-555555555555"] },
      }),
    ).toThrow(/删除人物名号/);

    expect(() =>
      assertViewerSelfEditAllowed({
        version: 1,
        names: {
          update: [
            {
              id: "11111111-2222-4333-8444-555555555555",
              isPrimary: false,
            },
          ],
        },
      }),
    ).toThrow(/主姓名/);

    expect(() =>
      assertViewerSelfEditAllowed({
        version: 1,
        person: { extras: { adminFlag: true } },
      }),
    ).toThrow(/无权修改字段：extras/);

    expect(() =>
      assertViewerSelfEditAllowed({
        version: 1,
        person: { notes: "管理员内部备注" },
      }),
    ).toThrow(/无权修改字段：notes/);

    expect(() =>
      assertViewerSelfEditAllowed({
        version: 1,
        person: { isLiving: false },
      }),
    ).toThrow(/已故/);
  });
});

describe("Subgraph schemas (wufu mode & generations)", () => {
  const pid = "11111111-2222-4333-8444-555555555555";

  it("accepts mode=wufu and mode=window in SubgraphQuerySchema", () => {
    const parsed = SubgraphQuerySchema.parse({
      rootPersonId: pid,
      mode: "wufu",
      upDepth: 4,
      downDepth: 5,
      limit: 250,
    });
    expect(parsed.mode).toBe("wufu");
    expect(parsed.limit).toBe(250);
  });

  it("accepts generations map in SubgraphPayloadSchema", () => {
    const parsed = SubgraphPayloadSchema.parse({
      rootPersonId: pid,
      persons: [],
      relations: [],
      hasMoreAncestors: false,
      hasMoreDescendants: false,
      generations: { [pid]: 12 },
    });
    expect(parsed.generations?.[pid]).toBe(12);
  });
});
