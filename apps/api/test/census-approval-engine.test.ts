import { randomBytes } from "node:crypto";
import type {
  CensusExistingPersonSnapshot,
  CensusHouseholdPayload,
} from "@yunpu/shared";
import { describe, expect, it } from "vitest";
import {
  type CensusApprovalPort,
  type CensusApprovalSubmissionRecord,
  executeCensusApproval,
  type NormalizedCreateMemberInput,
} from "../src/modules/census/approval-engine";
import type { MemberMergePlan } from "../src/modules/census/merge-engine";
import {
  flattenCensusHousehold,
  rehydrateCensusHousehold,
  sealCensusHouseholdPayload,
} from "../src/modules/census/submission-codec";

const TEST_KEY = randomBytes(32);

function makeSealedSubmission(
  household: CensusHouseholdPayload,
  overrides: Partial<CensusApprovalSubmissionRecord> = {},
): CensusApprovalSubmissionRecord {
  const sealed = sealCensusHouseholdPayload(household, {
    collectIdCard: true,
    encryptionKey: TEST_KEY,
  });
  return {
    id: "sub-1",
    taskId: "task-1",
    lineageId: "lin-1",
    status: "pending",
    householdPayload: sealed.publicPayload,
    sensitivePayloadEnc: sealed.sensitivePayloadEnc,
    ...overrides,
  };
}

function makeSnapshot(
  overrides: Partial<CensusExistingPersonSnapshot> = {},
): CensusExistingPersonSnapshot {
  return {
    id: "person-existing-1",
    displayName: "张建国",
    sex: "male",
    generationWord: "建",
    courtesyName: null,
    artName: null,
    isLiving: true,
    birthYear: 1968,
    deathYear: null,
    education: null,
    occupation: null,
    currentResidence: null,
    biography: null,
    phoneMasked: null,
    idCardMasked: null,
    avatarAssetId: null,
    ...overrides,
  };
}

function createInMemoryApprovalPort(options: {
  submission: CensusApprovalSubmissionRecord | null;
  validParents?: string[];
  snapshots?: CensusExistingPersonSnapshot[];
  casConflict?: boolean;
}) {
  let seq = 0;
  const created: Array<{
    id: string;
    lineageId: string;
    member: NormalizedCreateMemberInput;
  }> = [];
  const merged: Array<{ targetPersonId: string; mergePlan: MemberMergePlan }> =
    [];
  const parentRelations: Array<{
    parentPersonId: string;
    childPersonId: string;
    relationKind: string;
    isPrimary: boolean;
  }> = [];
  const spouseRelations: Array<{ personAId: string; personBId: string }> = [];
  const audits: Array<Record<string, unknown>> = [];

  const port: CensusApprovalPort = {
    async loadSubmission(submissionId) {
      return options.submission?.id === submissionId
        ? options.submission
        : null;
    },
    async parentExistsInLineage(_lineageId, personId) {
      return (options.validParents ?? []).includes(personId);
    },
    async loadLineageSnapshots() {
      return options.snapshots ?? [];
    },
    async createPersonFromMember(lineageId, member) {
      seq += 1;
      const id = `created-${seq}`;
      created.push({ id, lineageId, member });
      return { id };
    },
    async applyMemberMerge(targetPersonId, mergePlan) {
      merged.push({ targetPersonId, mergePlan });
    },
    async ensureParentRelation(
      parentPersonId,
      childPersonId,
      relationKind,
      isPrimary,
    ) {
      parentRelations.push({
        parentPersonId,
        childPersonId,
        relationKind,
        isPrimary,
      });
    },
    async ensureSpouseRelation(personAId, personBId) {
      spouseRelations.push({ personAId, personBId });
    },
    async markSubmissionApproved(submissionId, patch) {
      if (options.casConflict) return null;
      return {
        id: submissionId,
        status: "approved",
        reviewedAt: patch.reviewedAt,
      };
    },
    async recordApprovalAudit(payload) {
      audits.push(payload);
    },
  };

  return { port, created, merged, parentRelations, spouseRelations, audits };
}

describe("submission-codec unified rehydrate & flatten", () => {
  it("round-trips public + encrypted sensitive fields for both rehydrate and flatten", () => {
    const household: CensusHouseholdPayload = {
      relationToAnchor: "child",
      relationNote: "长子一房",
      mainPerson: {
        displayName: "张明",
        sex: "male",
        isLiving: true,
        phone: "13800138000",
        currentResidence: "浙江宁波",
      },
      spouse: {
        displayName: "李华",
        sex: "female",
        isLiving: true,
      },
      children: [
        {
          displayName: "张小宝",
          sex: "male",
          isLiving: true,
          idCard: "330201201501011234",
        },
      ],
    };

    const sealed = sealCensusHouseholdPayload(household, {
      collectIdCard: true,
      encryptionKey: TEST_KEY,
    });

    const rehydrated = rehydrateCensusHousehold(
      sealed.publicPayload,
      sealed.sensitivePayloadEnc,
      TEST_KEY,
    );
    expect(rehydrated.memberCount).toBe(3);
    expect(rehydrated.household.mainPerson.phone).toBe("13800138000");
    expect(rehydrated.household.children[0]?.idCard).toBe("330201201501011234");

    const flattened = flattenCensusHousehold(
      sealed.publicPayload,
      sealed.sensitivePayloadEnc,
      TEST_KEY,
    );
    expect(flattened.members.map((m) => m.memberKey)).toEqual([
      "main",
      "spouse",
      "child_0",
    ]);
    expect(flattened.members[0]?.incoming.currentResidence).toBe("浙江宁波");
    expect(flattened.members[2]?.incoming.idCard).toBe("330201201501011234");
  });
});

describe("executeCensusApproval", () => {
  it("orchestrates mixed merge + create + skip household, wires relations, and records audit", async () => {
    const household: CensusHouseholdPayload = {
      relationToAnchor: "child",
      mainPerson: {
        displayName: "张建国",
        sex: "male",
        isLiving: true,
        occupation: "工程师",
        phone: "13900139000",
      },
      spouse: {
        displayName: "王芳",
        sex: "female",
        isLiving: true,
        birthDate: "1970-05-12",
        deathDate: "1960-01-01", // invalid (< birthYear): must clamp deathYear to null and keep isLiving=true
      },
      children: [
        { displayName: "张小龙", sex: "male", isLiving: true },
        { displayName: "张小凤", sex: "female", isLiving: true },
      ],
    };

    const sub = makeSealedSubmission(household);
    const harness = createInMemoryApprovalPort({
      submission: sub,
      validParents: ["anchor-father"],
      snapshots: [makeSnapshot({ id: "person-existing-1" })],
    });

    const fixedNow = new Date("2026-12-12T08:00:00.000Z");
    const result = await executeCensusApproval(harness.port, {
      userId: "reviewer-1",
      submissionId: "sub-1",
      encryptionKey: TEST_KEY,
      now: () => fixedNow,
      input: {
        attachParentPersonId: "anchor-father",
        attachRelationKind: "biological_parent",
        decisions: [
          {
            memberKey: "main",
            action: "merge",
            targetPersonId: "person-existing-1",
            overrideFields: [],
          },
          { memberKey: "spouse", action: "create", overrideFields: [] },
          { memberKey: "child_0", action: "create", overrideFields: [] },
          { memberKey: "child_1", action: "skip", overrideFields: [] },
        ],
      },
    });

    expect(result).toEqual({
      submissionId: "sub-1",
      status: "approved",
      resolvedPersonMap: {
        main: "person-existing-1",
        spouse: "created-1",
        child_0: "created-2",
      },
      createdCount: 2,
      mergedCount: 1,
      skippedCount: 1,
      reviewedAt: "2026-12-12T08:00:00.000Z",
    });

    // deathYear < birthYear clamped to null -> isLiving preserved
    expect(harness.created[0]?.member).toMatchObject({
      displayName: "王芳",
      birthYear: 1970,
      deathYear: null,
      isLiving: true,
    });

    expect(harness.merged).toHaveLength(1);
    expect(harness.merged[0]?.targetPersonId).toBe("person-existing-1");
    expect(harness.spouseRelations).toEqual([
      { personAId: "person-existing-1", personBId: "created-1" },
    ]);
    expect(harness.parentRelations).toEqual([
      {
        parentPersonId: "anchor-father",
        childPersonId: "person-existing-1",
        relationKind: "biological_parent",
        isPrimary: true,
      },
      {
        parentPersonId: "person-existing-1",
        childPersonId: "created-2",
        relationKind: "biological_parent",
        isPrimary: true,
      },
      {
        parentPersonId: "created-1",
        childPersonId: "created-2",
        relationKind: "biological_parent",
        isPrimary: false,
      },
    ]);
    expect(harness.audits).toHaveLength(1);
  });

  it("promotes spouse to primary parent for children when main is skipped", async () => {
    const sub = makeSealedSubmission({
      relationToAnchor: "child",
      mainPerson: { displayName: "张甲", sex: "male", isLiving: true },
      spouse: { displayName: "李乙", sex: "female", isLiving: true },
      children: [{ displayName: "张丙", sex: "male", isLiving: true }],
    });
    const harness = createInMemoryApprovalPort({ submission: sub });

    await executeCensusApproval(harness.port, {
      userId: "reviewer-1",
      submissionId: "sub-1",
      encryptionKey: TEST_KEY,
      input: {
        attachRelationKind: "biological_parent",
        decisions: [
          { memberKey: "main", action: "skip", overrideFields: [] },
          { memberKey: "spouse", action: "create", overrideFields: [] },
          { memberKey: "child_0", action: "create", overrideFields: [] },
        ],
      },
    });

    expect(harness.spouseRelations).toEqual([]);
    expect(harness.parentRelations).toEqual([
      {
        parentPersonId: "created-1",
        childPersonId: "created-2",
        relationKind: "biological_parent",
        isPrimary: true,
      },
    ]);
  });

  it("rejects non-pending submissions, invalid attachParent, invalid merge target, and CAS race", async () => {
    const baseHousehold: CensusHouseholdPayload = {
      relationToAnchor: "child",
      mainPerson: { displayName: "张甲", sex: "male", isLiving: true },
      spouse: null,
      children: [],
    };

    // Already approved
    const approvedHarness = createInMemoryApprovalPort({
      submission: makeSealedSubmission(baseHousehold, { status: "approved" }),
    });
    await expect(
      executeCensusApproval(approvedHarness.port, {
        userId: "u1",
        submissionId: "sub-1",
        encryptionKey: TEST_KEY,
        input: { attachRelationKind: "biological_parent", decisions: [] },
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });

    // Invalid attachParentPersonId
    const badParentHarness = createInMemoryApprovalPort({
      submission: makeSealedSubmission(baseHousehold),
      validParents: [],
    });
    await expect(
      executeCensusApproval(badParentHarness.port, {
        userId: "u1",
        submissionId: "sub-1",
        encryptionKey: TEST_KEY,
        input: { attachParentPersonId: "missing-parent", attachRelationKind: "biological_parent", decisions: [] },
      }),
    ).rejects.toMatchObject({ code: "VALIDATION" });

    // Missing merge target
    const badMergeHarness = createInMemoryApprovalPort({
      submission: makeSealedSubmission(baseHousehold),
      snapshots: [],
    });
    await expect(
      executeCensusApproval(badMergeHarness.port, {
        userId: "u1",
        submissionId: "sub-1",
        encryptionKey: TEST_KEY,
        input: {
          attachRelationKind: "biological_parent",
          decisions: [
            {
              memberKey: "main",
              action: "merge",
              targetPersonId: "non-existent",
              overrideFields: [],
            },
          ],
        },
      }),
    ).rejects.toMatchObject({ code: "VALIDATION" });

    // Concurrent CAS conflict
    const casHarness = createInMemoryApprovalPort({
      submission: makeSealedSubmission(baseHousehold),
      casConflict: true,
    });
    await expect(
      executeCensusApproval(casHarness.port, {
        userId: "u1",
        submissionId: "sub-1",
        encryptionKey: TEST_KEY,
        input: { attachRelationKind: "biological_parent", decisions: [] },
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });
});
