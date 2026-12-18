import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import * as tsCore from "../../packages/genealogy-core/src/index.ts";
import {
  CreatePersonSchema,
  CreateRelativeSchema,
  UpdatePersonAggregateSchema,
} from "../../packages/shared/src/schemas.ts";

const require = createRequire(import.meta.url);
const cjsCore = require("../../apps/miniprogram/lib/generated/genealogy-core/index.js");

const UUID_1 = "11111111-1111-4111-8111-111111111111";
const UUID_2 = "22222222-2222-4222-8222-222222222222";
const UUID_3 = "33333333-3333-4333-8333-333333333333";
const UUID_4 = "44444444-4444-4444-8444-444444444444";
const UUID_5 = "55555555-5555-4555-8555-555555555555";
const UUID_LIN = "66666666-6666-4666-8666-666666666666";

describe("ADR-0097 §1: personCommands TS/CJS parity & @yunpu/shared Zod contract", () => {
  const implementations = [
    { label: "TS source", api: tsCore },
    { label: "Generated CJS", api: cjsCore },
  ] as const;

  const basePerson = {
    id: UUID_1,
    version: 3,
    displayName: "陈守仁",
    surname: "陈",
    sex: "male" as const,
    biography: "旧传记",
    biographyManual: true,
    names: [{ id: UUID_2, kind: "formal", value: "陈守仁", isPrimary: true }],
    events: [
      { id: UUID_3, type: "birth" },
      { id: UUID_4, type: "death" },
      { id: UUID_5, type: "burial" },
    ],
  };

  it("produces identical outputs between TS source and generated CJS bundle", () => {
    const inlineArgs = [
      basePerson,
      "name",
      {
        displayName: "陈守义",
        surname: "陈",
        generationWord: "守",
        relationTitle: "长子",
      },
    ] as const;
    expect(cjsCore.buildInlinePersonAggregateCommand(...inlineArgs)).toEqual(
      tsCore.buildInlinePersonAggregateCommand(...inlineArgs),
    );

    const editArgs = [
      basePerson,
      {
        displayName: "陈守义",
        surname: "陈",
        sex: "male",
        isLiving: false,
        birthYear: "1920",
        deathYear: "1998",
        biography: "新传记",
      },
    ] as const;
    expect(cjsCore.buildEditPersonAggregateCommand(...editArgs)).toEqual(
      tsCore.buildEditPersonAggregateCommand(...editArgs),
    );

    const relInput = {
      anchorPersonId: UUID_1,
      role: "son" as const,
      kind: "ritual_heir" as const,
      toRoleLabel: "嗣子",
      lineageId: UUID_LIN,
      form: { displayName: "陈继宗", surname: "陈", birthYear: "1950" },
    };
    expect(cjsCore.buildCreateRelativeCommand(relInput)).toEqual(
      tsCore.buildCreateRelativeCommand(relInput),
    );

    const progInput = {
      lineageId: UUID_LIN,
      form: {
        displayName: "陈始祖",
        surname: "陈",
        isLiving: false,
        birthYear: "1800",
        deathYear: "1870",
      },
    };
    expect(cjsCore.buildCreateProgenitorCommand(progInput)).toEqual(
      tsCore.buildCreateProgenitorCommand(progInput),
    );
  });

  for (const { label, api } of implementations) {
    it(`[${label}] all aggregate update commands pass UpdatePersonAggregateSchema`, () => {
      const cases = [
        api.buildInlinePersonAggregateCommand(basePerson, "name", {
          displayName: "陈守义",
          surname: "陈",
          generationWord: "守",
          relationTitle: "长子",
        }),
        api.buildInlinePersonAggregateCommand(
          { id: UUID_1, version: 1, displayName: "无名", names: [] },
          "name",
          { displayName: "陈新民", surname: "陈" },
        ),
        api.buildInlinePersonAggregateCommand(basePerson, "gender", {
          sex: "female",
        }),
        api.buildInlinePersonAggregateCommand(basePerson, "biography", {
          biography: "耕读传家，享年八十。",
        }),
        api.buildInlinePersonAggregateCommand(basePerson, "biography", {
          biography: "",
        }),
        api.buildInlinePersonAggregateCommand(basePerson, "birth", {
          dateText: "1920-03-08",
          placeText: "贵州桐梓",
          descText: "",
        }),
        api.buildInlinePersonAggregateCommand(
          basePerson,
          "birth",
          { dateText: "1920-03-08", placeText: "贵州桐梓" },
          { isViewerSelf: true },
        ),
        api.buildInlinePersonAggregateCommand(basePerson, "death", {
          isLiving: true,
        }),
        api.buildInlinePersonAggregateCommand(basePerson, "death", {
          isLiving: false,
          dateText: "1998-11-02",
          placeText: "毛台",
          descText: "寿终",
        }),
        api.buildInlinePersonAggregateCommand(basePerson, "burial", {
          eventId: UUID_5,
          placeText: "毛台山",
        }),
        api.buildInlinePersonAggregateCommand(basePerson, "basicInfo", {
          group: "name",
          code: "courtesy",
          value: "德明",
        }),
        api.buildInlinePersonAggregateCommand(basePerson, "basicInfo", {
          group: "attribute",
          code: "custom",
          customLabel: "科举",
          value: "秀才",
        }),
        api.buildInlinePersonAggregateCommand(basePerson, "event", {
          eventType: "career",
          dateText: "1952",
          placeText: "遵义",
          descText: "任教",
        }),
        api.buildEditPersonAggregateCommand(basePerson, {
          displayName: "陈守义",
          surname: "陈",
          sex: "male",
          isLiving: false,
          birthYear: "1920",
          deathYear: "1998",
          generationWord: "守",
          relationTitle: "长子",
          biography: "新传记",
        }),
      ];

      for (const result of cases) {
        expect(result.ok).toBe(true);
        if (result.ok && result.payload !== null) {
          expect(() =>
            UpdatePersonAggregateSchema.parse(result.payload),
          ).not.toThrow();
        }
      }

      // Vital standalone commands (combined with version) also pass UpdatePersonAggregateSchema
      const vitalName = api.buildVitalNameCommand(basePerson, {
        surname: "陈",
        name: "守义",
        sex: "male",
      });
      expect(vitalName.ok).toBe(true);
      if (vitalName.ok) {
        expect(() =>
          UpdatePersonAggregateSchema.parse({
            version: 1,
            ...vitalName.payload,
          }),
        ).not.toThrow();
      }

      const vitalBio = api.buildBiographySaveCommand(
        { biography: "", biographyManual: false },
        "新传记",
        { autoBiography: "自动传记" },
      );
      expect(vitalBio.ok).toBe(true);
      if (vitalBio.ok && vitalBio.payload) {
        expect(() =>
          UpdatePersonAggregateSchema.parse({
            version: 1,
            ...vitalBio.payload,
          }),
        ).not.toThrow();
      }
    });

    it(`[${label}] createRelative and createProgenitor pass CreateRelativeSchema & CreatePersonSchema`, () => {
      const roles = ["father", "mother", "spouse", "son", "daughter"] as const;
      for (const role of roles) {
        const res = api.buildCreateRelativeCommand({
          anchorPersonId: UUID_1,
          role,
          lineageId: UUID_LIN,
          form: {
            displayName: `测试${role}`,
            surname: "陈",
            birthYear: "1960",
          },
        });
        expect(res.ok).toBe(true);
        if (res.ok) {
          expect(() => CreateRelativeSchema.parse(res.payload)).not.toThrow();
        }
      }

      // 13-term extended relation
      const extended = api.buildCreateRelativeCommand({
        anchorPersonId: UUID_1,
        role: "son",
        kind: "adoptive_parent",
        toRoleLabel: "养子",
        lineageId: UUID_LIN,
        form: { displayName: "陈养子", surname: "陈" },
      });
      expect(extended.ok).toBe(true);
      if (extended.ok) {
        expect(() =>
          CreateRelativeSchema.parse(extended.payload),
        ).not.toThrow();
      }

      const prog = api.buildCreateProgenitorCommand({
        lineageId: UUID_LIN,
        form: {
          displayName: "陈始祖",
          surname: "陈",
          isLiving: false,
          birthYear: "1780",
          deathYear: "1850",
          relationTitle: "始祖",
          biography: "开基始祖",
        },
      });
      expect(prog.ok).toBe(true);
      if (prog.ok) {
        expect(() => CreatePersonSchema.parse(prog.payload)).not.toThrow();
      }
    });
  }
});

describe("ADR-0097 §1: Web personVitalMutations adapter parity with genealogy-core & Zod", () => {
  it("keeps Web vital mutations byte-for-byte aligned with core commands and valid under UpdatePersonAggregateSchema", async () => {
    const webVital = await import(
      "../../apps/web/src/features/lineage/domain/personVitalMutations.ts"
    );
    const person = {
      names: [
        {
          id: UUID_2,
          projectId: UUID_1,
          personId: UUID_1,
          kind: "formal" as const,
          value: "陈守仁",
          surname: "陈",
          label: null,
          isPrimary: true,
          createdAt: "2026-01-01T00:00:00Z",
          updatedAt: "2026-01-01T00:00:00Z",
        },
      ],
      biography: "旧传记",
      biographyManual: true,
    };

    const webName = webVital.buildVitalNameMutation(person, {
      surname: "陈",
      name: "守义",
      sex: "male",
    });
    const coreName = tsCore.buildVitalNameCommand(person, {
      surname: "陈",
      name: "守义",
      sex: "male",
    });
    expect(webName.ok).toBe(true);
    expect(coreName.ok).toBe(true);
    if (webName.ok && coreName.ok) {
      expect(webName.mutation).toEqual(coreName.payload);
      expect(() =>
        UpdatePersonAggregateSchema.parse({ version: 1, ...webName.mutation }),
      ).not.toThrow();
    }

    const webGender = webVital.buildVitalGenderMutation("female");
    expect(() =>
      UpdatePersonAggregateSchema.parse({ version: 1, ...webGender }),
    ).not.toThrow();

    const webBio = webVital.buildBiographySaveMutation(
      person,
      "新传记内容",
      "自动生成传记",
    );
    expect(webBio).not.toBeNull();
    if (webBio) {
      expect(() =>
        UpdatePersonAggregateSchema.parse({ version: 1, ...webBio }),
      ).not.toThrow();
    }
  });

  it("keeps buildCreateRelativeGraphCommand and buildParentEdgeDiff TS/CJS equal and valid under shared Zod schemas", () => {
    const graphInput = {
      lineageId: UUID_LIN,
      relation: "spouse" as const,
      anchor: {
        id: UUID_1,
        sex: "male" as const,
        isAttachedSpouse: false,
        displayName: "陈守仁",
        spousesCount: 0,
      },
      form: {
        surname: "李",
        name: "淑芬",
        gender: "female" as const,
        isLiving: true,
        marriageDate: {
          schemaVersion: 1,
          kind: "date",
          qualifier: "exact",
          calendar: "gregorian",
          precision: "year",
          parts: { year: 1945 },
          originalText: "1945",
        },
      },
    };
    const tsRel = tsCore.buildCreateRelativeGraphCommand(graphInput);
    const cjsRel = cjsCore.buildCreateRelativeGraphCommand(graphInput);
    expect(cjsRel).toEqual(tsRel);
    expect(tsRel.mode).toBe("create_relative");
    if (tsRel.mode === "create_relative") {
      expect(() => CreateRelativeSchema.parse(tsRel.payload)).not.toThrow();
    }

    const orphanInput = {
      lineageId: UUID_LIN,
      relation: "sibling" as const,
      anchor: {
        id: UUID_1,
        sex: "male" as const,
        isAttachedSpouse: false,
        parents: [],
      },
      form: {
        surname: "陈",
        name: "守义",
        gender: "male" as const,
        isLiving: true,
      },
    };
    const tsOrphan = tsCore.buildCreateRelativeGraphCommand(orphanInput);
    expect(cjsCore.buildCreateRelativeGraphCommand(orphanInput)).toEqual(
      tsOrphan,
    );
    expect(tsOrphan.mode).toBe("create_person");
    if (tsOrphan.mode === "create_person") {
      expect(() => CreatePersonSchema.parse(tsOrphan.person)).not.toThrow();
    }

    const diffInput = {
      childId: UUID_1,
      previousParentId: UUID_2,
      nextParentId: UUID_3,
      roleLabel: "过继",
      parentEdges: [
        {
          relationId: UUID_4,
          parentId: UUID_2,
          kind: "biological_parent" as const,
          toRoleLabel: "生子",
        },
      ],
    };
    const tsDiff = tsCore.buildParentEdgeDiff(diffInput);
    expect(cjsCore.buildParentEdgeDiff(diffInput)).toEqual(tsDiff);
    expect(() =>
      UpdatePersonAggregateSchema.parse({ version: 1, relations: tsDiff }),
    ).not.toThrow();
  });
});
