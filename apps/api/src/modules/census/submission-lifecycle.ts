import type { CensusSubmissionStatus } from "@yunpu/shared";

export type MpSubmissionAction = "update" | "withdraw";

export type MpSubmissionTransitionResult =
  | { allowed: true; nextStatus: CensusSubmissionStatus }
  | { allowed: false; message: string };

/**
 * 严格校验 openid 归属，防止跨 openid 越权查看、修改或撤回他人申报。
 */
export function isSubmissionOwnedByOpenid(
  submissionOpenid: string | null | undefined,
  callerOpenid: string | null | undefined,
): boolean {
  const owner = (submissionOpenid ?? "").trim();
  const caller = (callerOpenid ?? "").trim();
  return owner.length > 0 && owner === caller;
}

/**
 * 采丁申报四态流转规则（ADR-0079 Q8）：
 * - pending  + update   -> pending（编辑覆盖）
 * - pending  + withdraw -> withdrawn（一键撤回）
 * - rejected + update   -> pending（驳回修改重提）
 * - rejected + withdraw -> 拒绝（可直接修改重提）
 * - approved + any      -> 拒绝（已入谱锁定只读）
 * - withdrawn + any     -> 拒绝（已撤回不可恢复，需重新填报）
 */
export function evaluateMpSubmissionTransition(
  currentStatus: CensusSubmissionStatus,
  action: MpSubmissionAction,
): MpSubmissionTransitionResult {
  if (currentStatus === "approved") {
    return {
      allowed: false,
      message:
        action === "withdraw"
          ? "该申报已审核入谱并锁定只读，不可撤回"
          : "该申报已审核入谱并锁定只读，不可再修改",
    };
  }

  if (currentStatus === "withdrawn") {
    return {
      allowed: false,
      message:
        action === "withdraw" ? "该申报已撤回" : "该申报已撤回，请重新发起填报",
    };
  }

  if (currentStatus === "rejected") {
    if (action === "update") {
      return { allowed: true, nextStatus: "pending" };
    }
    return {
      allowed: false,
      message: "已驳回的申报无需撤回，可直接修改重提",
    };
  }

  // currentStatus === "pending"
  if (action === "update") {
    return { allowed: true, nextStatus: "pending" };
  }
  return { allowed: true, nextStatus: "withdrawn" };
}

export function computeMpSubmissionCapabilities(
  status: CensusSubmissionStatus,
): {
  canEdit: boolean;
  canWithdraw: boolean;
  isLockedReadOnly: boolean;
} {
  return {
    canEdit: status === "pending" || status === "rejected",
    canWithdraw: status === "pending",
    isLockedReadOnly: status === "approved",
  };
}
