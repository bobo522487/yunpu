import { withTenantTransaction } from "../../db/with-tenant-transaction";
import { AppError, extractDatabaseError } from "../../lib/errors";
import { acceptInvite } from "../project/collaboration";
import { authPool } from "./better-auth";
import { seedDemoFamilyProjectInTx } from "./demo-seed";

export type InviteOutcome = {
  accepted: boolean;
  reason?:
    | "email_mismatch"
    | "expired"
    | "revoked"
    | "already_used"
    | "pending_approval";
};

/** 新用户注册初始化（ADR-0078：不再创建组织，仅按需种入示例家族）。 */
export async function provisionNewUser(userId: string): Promise<void> {
  await withTenantTransaction({ userId }, async (db) => {
    await seedDemoFamilyProjectInTx(db, userId);
  });
}

export async function provisionWithInvite(
  userId: string,
  token: string,
): Promise<InviteOutcome> {
  try {
    const result = await acceptInvite(userId, token);
    if (result.status === "pending_approval") {
      return {
        accepted: false,
        reason: "pending_approval",
      };
    }
    return { accepted: true };
  } catch (error) {
    const sqlstate =
      error instanceof AppError
        ? String(error.details?.sqlstate ?? "")
        : (extractDatabaseError(error)?.code ?? "");
    const reason =
      sqlstate === "GX006"
        ? "email_mismatch"
        : sqlstate === "GX003"
          ? "already_used"
          : sqlstate === "GX005"
            ? "expired"
            : undefined;
    if (!reason) throw error;
    await withTenantTransaction({ userId }, async (db) => {
      await seedDemoFamilyProjectInTx(db, userId);
    });
    return { accepted: false, reason };
  }
}

export async function deleteAuthUser(userId: string): Promise<void> {
  await authPool.query('DELETE FROM auth."user" WHERE id = $1', [userId]);
}
