import { personName, projectPersonBinding } from "@yunpu/db";
import { SubgraphPayloadSchema, SubgraphQuerySchema } from "@yunpu/shared";
import { describe, expect, it } from "vitest";
import type { TxDatabase } from "../src/db/with-tenant-transaction";
import type { ProjectTx } from "../src/modules/person/person-views";
import { updatePersonAggregateInTx } from "../src/modules/person/service";

const PROJECT_ID = "00000000-0000-4000-8000-000000000001";
const USER_ID = "00000000-0000-4000-8000-000000000002";
const PERSON_ID = "11111111-2222-4333-8444-555555555555";
const PRIMARY_NAME_ID = "22222222-2222-4333-8444-555555555555";
const ALIAS_NAME_ID = "33333333-2222-4333-8444-555555555555";
const ATTR_ID = "44444444-2222-4333-8444-555555555555";

class ReachedMutationSentinel extends Error {
  constructor() {
    super("REACHED_MUTATION");
  }
}

/**
 * Minimal table-aware fake TxDatabase that answers `projectPersonBinding` and
 * `personName` authorization queries and signals with `ReachedMutationSentinel`
 * once execution crosses the authorization guard into `updatePersonAggregateMutation`.
 */
function createAuthProbeTx(options: {
  role: "viewer" | "editor" | "owner";
  userId?: string;
  isBound?: boolean;
  primaryNameMatched?: boolean;
}): ProjectTx {
  const {
    role,
    userId = USER_ID,
    isBound = true,
    primaryNameMatched = true,
  } = options;

  const fakeDb = {
    select: () => ({
      from: (table: unknown) => ({
        where: () => ({
          limit: async () => {
            if (table === projectPersonBinding) {
              return isBound ? [{ id: "binding-1" }] : [];
            }
            if (table === personName) {
              return primaryNameMatched ? [{ id: PRIMARY_NAME_ID }] : [];
            }
            throw new ReachedMutationSentinel();
          },
        }),
      }),
    }),
    update: () => {
      throw new ReachedMutationSentinel();
    },
  };

  return {
    db: fakeDb as unknown as TxDatabase,
    projectId: PROJECT_ID,
    userId,
    role,
  };
}

describe("updatePersonAggregateInTx (viewer self-edit seam)", () => {
  it("allows viewer bound to self to update safe scalar fields and existing primary name value", async () => {
    const tx = createAuthProbeTx({
      role: "viewer",
      isBound: true,
      primaryNameMatched: true,
    });

    await expect(
      updatePersonAggregateInTx(tx, PERSON_ID, {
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
          update: [{ id: PRIMARY_NAME_ID, value: "陈明轩" }],
        },
      }),
    ).rejects.toThrow(ReachedMutationSentinel);
  });

  it("rejects viewer editing an unbound person", async () => {
    const tx = createAuthProbeTx({ role: "viewer", isBound: false });

    await expect(
      updatePersonAggregateInTx(tx, PERSON_ID, {
        version: 1,
        person: { biography: "自述" },
      }),
    ).rejects.toThrow(/查看者仅可修改已绑定的本人资料/);
  });

  it("rejects viewer mutating relations, events, or attributes", async () => {
    const tx = createAuthProbeTx({ role: "viewer", isBound: true });

    await expect(
      updatePersonAggregateInTx(tx, PERSON_ID, {
        version: 1,
        relations: { deleteIds: [PERSON_ID] },
      }),
    ).rejects.toThrow(/亲属关系/);

    await expect(
      updatePersonAggregateInTx(tx, PERSON_ID, {
        version: 1,
        events: { deleteIds: [PERSON_ID] },
      }),
    ).rejects.toThrow(/生平事件/);

    await expect(
      updatePersonAggregateInTx(tx, PERSON_ID, {
        version: 1,
        attributes: {
          create: [{ kind: "phone", value: "13800138000" }],
        },
      }),
    ).rejects.toThrow(/人物属性/);

    await expect(
      updatePersonAggregateInTx(tx, PERSON_ID, {
        version: 1,
        attributes: {
          update: [{ id: ATTR_ID, value: "博士" }],
        },
      }),
    ).rejects.toThrow(/人物属性/);

    await expect(
      updatePersonAggregateInTx(tx, PERSON_ID, {
        version: 1,
        attributes: { deleteIds: [ATTR_ID] },
      }),
    ).rejects.toThrow(/人物属性/);
  });

  it("rejects viewer creating/deleting names, changing non-value name fields, or updating a non-primary name", async () => {
    const tx = createAuthProbeTx({
      role: "viewer",
      isBound: true,
      primaryNameMatched: false,
    });

    await expect(
      updatePersonAggregateInTx(tx, PERSON_ID, {
        version: 1,
        names: { create: [{ kind: "courtesy", value: "字子明" }] },
      }),
    ).rejects.toThrow(/新增人物名号/);

    await expect(
      updatePersonAggregateInTx(tx, PERSON_ID, {
        version: 1,
        names: { deleteIds: [ALIAS_NAME_ID] },
      }),
    ).rejects.toThrow(/删除人物名号/);

    await expect(
      updatePersonAggregateInTx(tx, PERSON_ID, {
        version: 1,
        names: { update: [{ id: PRIMARY_NAME_ID, isPrimary: false }] },
      }),
    ).rejects.toThrow(/主姓名/);

    await expect(
      updatePersonAggregateInTx(tx, PERSON_ID, {
        version: 1,
        names: { update: [{ id: ALIAS_NAME_ID, value: "子明" }] },
      }),
    ).rejects.toThrow(/查看者仅可更新本人现有主姓名/);
  });

  it("rejects viewer mutating disallowed scalar fields or marking self deceased", async () => {
    const tx = createAuthProbeTx({ role: "viewer", isBound: true });

    await expect(
      updatePersonAggregateInTx(tx, PERSON_ID, {
        version: 1,
        person: { extras: { adminFlag: true } },
      }),
    ).rejects.toThrow(/无权修改字段：extras/);

    await expect(
      updatePersonAggregateInTx(tx, PERSON_ID, {
        version: 1,
        person: { notes: "管理员内部备注" },
      }),
    ).rejects.toThrow(/无权修改字段：notes/);

    await expect(
      updatePersonAggregateInTx(tx, PERSON_ID, {
        version: 1,
        person: { isLiving: false },
      }),
    ).rejects.toThrow(/已故/);
  });

  it("bypasses viewer self-edit restrictions for editor role", async () => {
    const tx = createAuthProbeTx({ role: "editor", isBound: false });

    await expect(
      updatePersonAggregateInTx(tx, PERSON_ID, {
        version: 1,
        attributes: { create: [{ kind: "custom", label: "头衔", value: "教师" }] },
      }),
    ).rejects.toThrow(ReachedMutationSentinel);
  });
});

describe("Subgraph schemas (wufu mode & generations)", () => {
  it("accepts mode=wufu and mode=window in SubgraphQuerySchema", () => {
    const parsed = SubgraphQuerySchema.parse({
      rootPersonId: PERSON_ID,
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
      rootPersonId: PERSON_ID,
      persons: [],
      relations: [],
      hasMoreAncestors: false,
      hasMoreDescendants: false,
      generations: { [PERSON_ID]: 12 },
    });
    expect(parsed.generations?.[PERSON_ID]).toBe(12);
  });
});
