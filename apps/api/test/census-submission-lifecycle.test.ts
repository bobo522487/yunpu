import { describe, expect, it } from "vitest";
import {
  computeMpSubmissionCapabilities,
  evaluateMpSubmissionTransition,
  isSubmissionOwnedByOpenid,
} from "../src/modules/census/submission-lifecycle";

describe("census submission lifecycle & openid isolation", () => {
  it("enforces strict openid ownership check", () => {
    expect(isSubmissionOwnedByOpenid("openid_a", "openid_a")).toBe(true);
    expect(isSubmissionOwnedByOpenid("openid_a", "openid_b")).toBe(false);
    expect(isSubmissionOwnedByOpenid("", "")).toBe(false);
    expect(isSubmissionOwnedByOpenid("openid_a", "")).toBe(false);
    expect(isSubmissionOwnedByOpenid(null, "openid_a")).toBe(false);
  });

  it("allows pending submissions to be edited in place or withdrawn", () => {
    expect(evaluateMpSubmissionTransition("pending", "update")).toEqual({
      allowed: true,
      nextStatus: "pending",
    });
    expect(evaluateMpSubmissionTransition("pending", "withdraw")).toEqual({
      allowed: true,
      nextStatus: "withdrawn",
    });
    expect(computeMpSubmissionCapabilities("pending")).toEqual({
      canEdit: true,
      canWithdraw: true,
      isLockedReadOnly: false,
    });
  });

  it("allows rejected submissions to be edited and resubmitted back to pending, but blocks withdraw", () => {
    expect(evaluateMpSubmissionTransition("rejected", "update")).toEqual({
      allowed: true,
      nextStatus: "pending",
    });
    const withdrawRes = evaluateMpSubmissionTransition("rejected", "withdraw");
    expect(withdrawRes.allowed).toBe(false);
    expect(computeMpSubmissionCapabilities("rejected")).toEqual({
      canEdit: true,
      canWithdraw: false,
      isLockedReadOnly: false,
    });
  });

  it("locks approved submissions as read-only and rejects both update and withdraw", () => {
    const updateRes = evaluateMpSubmissionTransition("approved", "update");
    const withdrawRes = evaluateMpSubmissionTransition("approved", "withdraw");
    expect(updateRes.allowed).toBe(false);
    expect(withdrawRes.allowed).toBe(false);
    expect(computeMpSubmissionCapabilities("approved")).toEqual({
      canEdit: false,
      canWithdraw: false,
      isLockedReadOnly: true,
    });
  });

  it("blocks update and duplicate withdraw on withdrawn submissions", () => {
    expect(evaluateMpSubmissionTransition("withdrawn", "update").allowed).toBe(
      false,
    );
    expect(
      evaluateMpSubmissionTransition("withdrawn", "withdraw").allowed,
    ).toBe(false);
    expect(computeMpSubmissionCapabilities("withdrawn")).toEqual({
      canEdit: false,
      canWithdraw: false,
      isLockedReadOnly: false,
    });
  });
});
