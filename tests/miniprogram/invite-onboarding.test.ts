import { describe, expect, it } from "vitest";
import { extractInviteTokenFromUrl } from "../../apps/miniprogram/lib/invite-helper.js";
import { isAllowedMiniProgramApiPath } from "../../apps/miniprogram/lib/routes.js";
import {
  ApproveJoinRequestSchema,
  JoinRequestApplicantProfileSchema,
  SubmitInviteProfileSchema,
} from "../../packages/shared/src/index";

describe("unified miniprogram invite onboarding (ADR-0104)", () => {
  it("extracts invite token from share URLs cleanly", () => {
    expect(
      extractInviteTokenFromUrl("https://yunpu.example.com/invite/abc_123-XYZ"),
    ).toBe("abc_123-XYZ");
    expect(
      extractInviteTokenFromUrl(
        "https://yunpu.example.com/invite/tok999/?from=mp#hash",
      ),
    ).toBe("tok999");
    expect(extractInviteTokenFromUrl("")).toBe("");
  });

  it("allows all 5 unified invite onboarding endpoints in miniprogram allowlist", () => {
    const pid = "0195f1b2-3c4d-7e8f-9a0b-1c2d3e4f5a6b";
    expect(isAllowedMiniProgramApiPath("GET", "/api/v1/invites/preview")).toBe(
      true,
    );
    expect(
      isAllowedMiniProgramApiPath("POST", `/api/v1/projects/${pid}/invites`),
    ).toBe(true);
    expect(
      isAllowedMiniProgramApiPath("POST", "/api/v1/invites/submit-profile"),
    ).toBe(true);
    expect(
      isAllowedMiniProgramApiPath(
        "POST",
        "/api/v1/invites/self-verify/sms/send",
      ),
    ).toBe(true);
    expect(
      isAllowedMiniProgramApiPath(
        "POST",
        "/api/v1/invites/self-verify/sms/verify",
      ),
    ).toBe(true);
  });

  it("validates applicant profile and admin review modes (bind_existing / create_person)", () => {
    const profile = JoinRequestApplicantProfileSchema.parse({
      displayName: "陈明",
      sex: "male",
      surname: "陈",
      generationWord: "明",
      birthDate: "1990-05-12",
      birthPlace: "贵州桐梓",
      phone: "13800138000",
      wechat: "chenming_wx",
    });
    expect(profile.displayName).toBe("陈明");
    expect(profile.wechat).toBe("chenming_wx");

    expect(
      SubmitInviteProfileSchema.safeParse({
        token: "tok123",
        profile: { displayName: "陈明", sex: "male" },
      }).success,
    ).toBe(true);

    expect(
      ApproveJoinRequestSchema.safeParse({ mode: "bind_existing" }).success,
    ).toBe(false);
    expect(
      ApproveJoinRequestSchema.safeParse({
        mode: "bind_existing",
        personId: "0195f1b2-3c4d-7e8f-9a0b-1c2d3e4f5a6b",
      }).success,
    ).toBe(true);
    expect(
      ApproveJoinRequestSchema.safeParse({ mode: "create_person" }).success,
    ).toBe(false);
    expect(
      ApproveJoinRequestSchema.safeParse({
        mode: "create_person",
        lineageId: "0195f1b2-3c4d-7e8f-9a0b-1c2d3e4f5a6b",
        relativePersonId: "0195f1b2-3c4d-7e8f-9a0b-1c2d3e4f5a6c",
        relativeRole: "father",
      }).success,
    ).toBe(true);
  });
});
