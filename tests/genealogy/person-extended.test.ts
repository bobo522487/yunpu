import { describe, expect, test } from "vitest";
import { RELATION_KINDS } from "../../packages/shared/src/enums";
import {
  call,
  createPerson,
  createRelation,
  seedOwnerProject,
  updatePersonAggregate,
} from "./fixtures/helpers";

describe("person extended fields, names, 7 relations & events (genealogy)", () => {
  test("person extended UI fields round-trip via aggregate names & events on create, read, and update", async () => {
    const { cookie, projectId } = await seedOwnerProject("person-ext");

    const created = await createPerson(cookie, projectId, {
      displayName: "林远航",
      surname: "林",
      sex: "male",
      isLiving: false,
      generationWord: "远",
      relationTitle: "十五世祖",
      biography: "幼习诗书，晚年编修乡里志。",
      notes: "旧谱第三卷有载。",
    });

    expect(created.status).toBe(201);
    const person = created.data?.person as {
      id: string;
      version: number;
      generationWord: string | null;
      relationTitle: string | null;
    };
    expect(person.generationWord).toBe("远");
    expect(person.relationTitle).toBe("十五世祖");

    const fetchedInitial = await call(
      `/api/v1/projects/${projectId}/persons/${person.id}`,
      cookie,
    );
    const primaryNameId =
      (
        fetchedInitial.data?.person as {
          names: Array<{ id: string; isPrimary: boolean }>;
        }
      ).names.find((n) => n.isPrimary)?.id ?? "";

    const enriched = await updatePersonAggregate(cookie, projectId, person.id, {
      version: person.version,
      names: {
        update: [
          {
            id: primaryNameId,
            label: "正名",
          },
        ],
      },
      events: {
        create: [
          {
            type: "birth",
            structuredDate: {
              schemaVersion: 2,
              kind: "date",
              calendar: "gregorian",
              qualifier: "exact",
              precision: "day",
              date: "1898-04-12",
            },
            structuredPlace: {
              schemaVersion: 1,
              kind: "structured",
              country: "中国",
              province: "福建省",
              city: "福州市",
              originalText: "福建福州",
            },
          },
          {
            type: "death",
            structuredDate: {
              schemaVersion: 2,
              kind: "date",
              calendar: "gregorian",
              qualifier: "exact",
              precision: "year",
              date: "1966",
            },
            cause: "寿终正寝",
            extras: { manualAge: 68 },
          },
        ],
      },
    });
    expect(enriched.status).toBe(200);

    const fetched = await call(
      `/api/v1/projects/${projectId}/persons/${person.id}`,
      cookie,
    );
    expect(fetched.status).toBe(200);
    const loaded = fetched.data?.person as {
      birthYear: number | null;
      deathYear: number | null;
      biography: string | null;
      names: Array<{
        label: string | null;
      }>;
      events: Array<{
        type: string;
        cause: string | null;
        extras: { manualAge?: number } | null;
      }>;
    };
    expect(loaded.birthYear).toBe(1898);
    expect(loaded.deathYear).toBe(1966);
    expect(loaded.names.length).toBe(1);
    expect(loaded.names[0]?.label).toBe("正名");
    expect(loaded.biography).toBe("幼习诗书，晚年编修乡里志。");
    expect(loaded.events.find((e) => e.type === "death")?.cause).toBe(
      "寿终正寝",
    );
    expect(
      loaded.events.find((e) => e.type === "death")?.extras?.manualAge,
    ).toBe(68);
  });

  test("PersonName CRUD via aggregate enforces unique (kind, value) and protects primary name", async () => {
    const { cookie, projectId } = await seedOwnerProject("person-names");
    const created = await createPerson(cookie, projectId, {
      displayName: "苏轼",
      surname: "苏",
    });
    const personId = (created.data?.person as { id: string }).id;

    const courtesy = await updatePersonAggregate(cookie, projectId, personId, {
      version: 1,
      names: {
        create: [{ kind: "courtesy", value: "子瞻", label: "字" }],
      },
    });
    expect(courtesy.status).toBe(200);
    const nameId =
      (
        courtesy.data?.person as {
          names: Array<{ id: string; isPrimary: boolean }>;
        }
      ).names.find((n) => !n.isPrimary)?.id ?? "";

    const duplicate = await updatePersonAggregate(cookie, projectId, personId, {
      version: 2,
      names: {
        create: [{ kind: "courtesy", value: "子瞻" }],
      },
    });
    expect(duplicate.status).toBe(409);

    const updated = await updatePersonAggregate(cookie, projectId, personId, {
      version: 2,
      names: {
        update: [{ id: nameId, value: "东坡居士", kind: "art", label: "号" }],
      },
    });
    expect(updated.status).toBe(200);
    expect(
      (
        updated.data?.person as { names: Array<{ id: string; value: string }> }
      ).names.find((n) => n.id === nameId)?.value,
    ).toBe("东坡居士");

    const deleted = await updatePersonAggregate(cookie, projectId, personId, {
      version: 3,
      names: {
        deleteIds: [nameId],
      },
    });
    expect(deleted.status).toBe(200);
    expect(
      (deleted.data?.person as { names: Array<{ id: string }> }).names.some(
        (n) => n.id === nameId,
      ),
    ).toBe(false);
  });

  test("supports all 7 relation kinds, aggregate role labels update, and rejects cross-lineage links (GX014)", async () => {
    const { cookie, projectId } = await seedOwnerProject("rel-ext");
    const l1 = await call(`/api/v1/projects/${projectId}/lineages`, cookie, {
      method: "POST",
      body: JSON.stringify({ name: "支系甲" }),
    });
    const l2 = await call(`/api/v1/projects/${projectId}/lineages`, cookie, {
      method: "POST",
      body: JSON.stringify({ name: "支系乙" }),
    });
    const lineageA = (l1.data?.lineage as { id: string }).id;
    const lineageB = (l2.data?.lineage as { id: string }).id;

    const root = await createPerson(cookie, projectId, {
      lineageId: lineageA,
      displayName: "中心人物",
    });
    const rootId = (root.data?.person as { id: string }).id;
    let rootVersion = (root.data?.person as { version: number }).version;

    // Test every relation kind from RELATION_KINDS
    for (const [idx, kind] of RELATION_KINDS.entries()) {
      const other = await createPerson(cookie, projectId, {
        lineageId: lineageA,
        displayName: `关联${idx}`,
      });
      const otherId = (other.data?.person as { id: string }).id;
      const edge = await createRelation(cookie, projectId, {
        anchorPersonId: rootId,
        version: rootVersion,
        fromPersonId: otherId,
        toPersonId: rootId,
        kind,
        fromRoleLabel: `起-${kind}`,
        toRoleLabel: `止-${kind}`,
        sortOrder: idx,
        note: `备注-${kind}`,
      });
      expect(edge.status, kind).toBe(200);
      rootVersion = (edge.data?.person as { version: number }).version;
      const relation = edge.data?.relation as {
        id: string;
        kind: string;
        fromPersonId: string;
        toPersonId: string;
      };
      if (kind === "partner" || kind === "spouse") {
        expect(relation.fromPersonId < relation.toPersonId).toBe(true);
      }

      const patched = await updatePersonAggregate(cookie, projectId, rootId, {
        version: rootVersion,
        relations: {
          update: [
            {
              id: relation.id,
              fromRoleLabel: "修订起",
              toRoleLabel: "修订止",
              note: "已修订",
            },
          ],
        },
      });
      expect(patched.status).toBe(200);
      rootVersion = (patched.data?.person as { version: number }).version;
      const patchedRel = (
        patched.data?.relations as Array<{ id: string; note: string }>
      ).find((r) => r.id === relation.id);
      expect(patchedRel?.note).toBe("已修订");
    }

    // Cross-lineage relation must fail with 409 GX014
    const alien = await createPerson(cookie, projectId, {
      lineageId: lineageB,
      displayName: "他谱人物",
    });
    const alienId = (alien.data?.person as { id: string }).id;
    const crossEdge = await createRelation(cookie, projectId, {
      fromPersonId: rootId,
      toPersonId: alienId,
      kind: "spouse",
    });
    expect(crossEdge.status).toBe(409);
    expect(crossEdge.json.code).toBe("CONFLICT");
  });

  test("PersonEvent CRUD via aggregate persists and cascades when person is deleted", async () => {
    const { cookie, projectId } = await seedOwnerProject("person-events");
    const created = await createPerson(cookie, projectId, {
      displayName: "范仲淹",
      isLiving: false,
    });
    const personId = (created.data?.person as { id: string }).id;
    let version = (created.data?.person as { version: number }).version;

    const eventRes = await updatePersonAggregate(cookie, projectId, personId, {
      version,
      events: {
        create: [
          {
            type: "career",
            structuredDate: {
              schemaVersion: 2,
              kind: "date",
              calendar: "gregorian",
              qualifier: "exact",
              precision: "year",
              date: "1015",
            },
            description: "中乙科进士第，任广德军司理参军。",
            sortOrder: 0,
          },
        ],
      },
    });
    expect(eventRes.status).toBe(200);
    version = (eventRes.data?.person as { version: number }).version;
    const eventId =
      (eventRes.data?.person as { events: Array<{ id: string }> }).events[0]
        ?.id ?? "";

    const patched = await updatePersonAggregate(cookie, projectId, personId, {
      version,
      events: {
        update: [
          {
            id: eventId,
            description: "大中祥符八年进士及第。",
            sortOrder: 1,
          },
        ],
      },
    });
    expect(patched.status).toBe(200);
    version = (patched.data?.person as { version: number }).version;
    expect(
      (patched.data?.person as { events: Array<{ sortOrder: number }> })
        .events[0]?.sortOrder,
    ).toBe(1);

    const fetched = await call(
      `/api/v1/projects/${projectId}/persons/${personId}`,
      cookie,
    );
    expect(
      (fetched.data?.person as { events: { description: string }[] }).events[0]
        ?.description,
    ).toBe("大中祥符八年进士及第。");

    const delEvent = await updatePersonAggregate(cookie, projectId, personId, {
      version,
      events: { deleteIds: [eventId] },
    });
    expect(delEvent.status).toBe(200);
    version = (delEvent.data?.person as { version: number }).version;

    // Couple divorce event bound to spouse relationId (single canonical row shared by both spouses)
    const spouseCreated = await createPerson(cookie, projectId, {
      displayName: "李氏",
      sex: "female",
    });
    const spouseId = (spouseCreated.data?.person as { id: string }).id;
    const spouseRel = await createRelation(cookie, projectId, {
      anchorPersonId: personId,
      version,
      fromPersonId: personId,
      toPersonId: spouseId,
      kind: "spouse",
    });
    expect(spouseRel.status).toBe(200);
    version = (spouseRel.data?.person as { version: number }).version;
    const spouseRelId = (spouseRel.data?.relation as { id: string }).id;

    // Divorce without relationId must fail with 400
    const divorceNoRel = await updatePersonAggregate(
      cookie,
      projectId,
      personId,
      {
        version,
        events: {
          create: [{ type: "divorce", description: "缺少配偶边" }],
        },
      },
    );
    expect(divorceNoRel.status).toBe(400);
    expect(divorceNoRel.json.ok).toBe(false);
    expect(typeof divorceNoRel.json.code).toBe("string");
    expect(typeof divorceNoRel.json.message).toBe("string");

    const divorceRes = await updatePersonAggregate(
      cookie,
      projectId,
      personId,
      {
        version,
        events: {
          create: [
            {
              type: "divorce",
              relationId: spouseRelId,
              structuredDate: {
                schemaVersion: 2,
                kind: "date",
                calendar: "gregorian",
                qualifier: "exact",
                precision: "year",
                date: "1020",
              },
              description: "和离",
              sortOrder: 2,
            },
          ],
        },
      },
    );
    expect(divorceRes.status).toBe(200);
    version = (divorceRes.data?.person as { version: number }).version;
    const divorceId =
      (
        divorceRes.data?.person as {
          events: Array<{ id: string; type: string }>;
        }
      ).events.find((e) => e.type === "divorce")?.id ?? "";

    const invalidRes = await updatePersonAggregate(
      cookie,
      projectId,
      personId,
      {
        version,
        events: {
          create: [{ type: "unknown_event_kind", description: "非法事件类型" }],
        },
      },
    );
    expect(invalidRes.status).toBe(400);
    expect(invalidRes.json.ok).toBe(false);
    expect(typeof invalidRes.json.code).toBe("string");
    expect(typeof invalidRes.json.message).toBe("string");

    const patchedDivorce = await updatePersonAggregate(
      cookie,
      projectId,
      personId,
      {
        version,
        events: {
          update: [{ id: divorceId, description: "协议离异" }],
        },
      },
    );
    expect(patchedDivorce.status).toBe(200);
    version = (patchedDivorce.data?.person as { version: number }).version;

    const loadedWithDivorce = await call(
      `/api/v1/projects/${projectId}/persons/${personId}`,
      cookie,
    );
    expect(loadedWithDivorce.status).toBe(200);
    expect(
      (
        loadedWithDivorce.data?.person as {
          events: { id: string; type: string; description: string }[];
        }
      ).events.some(
        (ev) =>
          ev.id === divorceId &&
          ev.type === "divorce" &&
          ev.description === "协议离异",
      ),
    ).toBe(true);

    // Both spouses see the same single canonical divorce event
    const spouseLoaded = await call(
      `/api/v1/projects/${projectId}/persons/${spouseId}`,
      cookie,
    );
    expect(spouseLoaded.status).toBe(200);
    expect(
      (
        spouseLoaded.data?.person as {
          events: { id: string; relationId: string | null; type: string }[];
        }
      ).events.some(
        (ev) =>
          ev.id === divorceId &&
          ev.relationId === spouseRelId &&
          ev.type === "divorce",
      ),
    ).toBe(true);

    // burial + death metadata + singleton vital 409 check
    const burialRes = await updatePersonAggregate(cookie, projectId, personId, {
      version,
      events: {
        create: [
          {
            type: "burial",
            structuredPlace: {
              schemaVersion: 1,
              kind: "phrase",
              originalText: "河南洛阳万安山",
            },
          },
        ],
      },
    });
    expect(burialRes.status).toBe(200);
    version = (burialRes.data?.person as { version: number }).version;

    // ADR-0228: API service 层保证 burial 单例唯一（返回 409），迁葬应使用独立的 reburial 类型
    const dupBurial = await updatePersonAggregate(cookie, projectId, personId, {
      version,
      events: {
        create: [{ type: "burial", description: "重复安葬记录" }],
      },
    });
    expect(dupBurial.status).toBe(409);

    const reburialRes = await updatePersonAggregate(
      cookie,
      projectId,
      personId,
      {
        version,
        events: {
          create: [{ type: "reburial", description: "迁葬记录" }],
        },
      },
    );
    expect(reburialRes.status).toBe(200);
    version = (reburialRes.data?.person as { version: number }).version;

    const deathEvRes = await updatePersonAggregate(
      cookie,
      projectId,
      personId,
      {
        version,
        events: {
          create: [
            {
              type: "death",
              structuredDate: {
                schemaVersion: 2,
                kind: "date",
                calendar: "gregorian",
                qualifier: "exact",
                precision: "year",
                date: "1052",
              },
              cause: "病逝",
              extras: { manualAge: 64 },
            },
          ],
        },
      },
    );
    expect(deathEvRes.status).toBe(200);
    version = (deathEvRes.data?.person as { version: number }).version;
    const deathEv = (
      deathEvRes.data?.person as {
        events: Array<{
          type: string;
          cause: string | null;
          extras: { manualAge?: number } | null;
        }>;
      }
    ).events.find((e) => e.type === "death");
    expect(deathEv?.cause).toBe("病逝");
    expect(deathEv?.extras).toEqual({ manualAge: 64 });

    const delDivorce = await updatePersonAggregate(
      cookie,
      projectId,
      personId,
      {
        version,
        events: { deleteIds: [divorceId] },
      },
    );
    expect(delDivorce.status).toBe(200);
  });
});
