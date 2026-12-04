import { withTenantTransaction } from "../../db/with-tenant-transaction";
import { AppError, extractDatabaseError } from "../../lib/errors";
import {
  acceptInvite,
  type OrganizationSummary,
} from "../organization/service";
import { authPool, ensurePersonalOrganization } from "./better-auth";
import { seedDemoFamilyProjectInTx } from "./demo-seed";

export type InviteOutcome = {
  organization: OrganizationSummary;
  accepted: boolean;
  reason?:
    | "email_mismatch"
    | "expired"
    | "revoked"
    | "already_used"
    | "pending_approval";
};

export async function provisionDefaultOrganization(
  userId: string,
  email: string,
): Promise<OrganizationSummary> {
  const organization = await ensurePersonalOrganization({ id: userId, email });
  await withTenantTransaction({ userId }, async (db) => {
    await seedDemoFamilyProjectInTx(db, organization.id, userId);
  });
  return organization;
}

export async function provisionWithInvite(
  userId: string,
  email: string,
  token: string,
): Promise<InviteOutcome> {
  // ADR-0076：一人一组织，受邀注册用户同样确保拥有自己的个人组织
  const personalOrg = await ensurePersonalOrganization({ id: userId, email });
  try {
    const result = await acceptInvite(userId, token);
    if (result.status === "pending_approval") {
      return {
        organization: personalOrg,
        accepted: false,
        reason: "pending_approval",
      };
    }
    return { organization: personalOrg, accepted: true };
  } catch (error) {
    const sqlstate =
      error instanceof AppError
        ? String(error.details?.sqlstate ?? "")
        : (extractDatabaseError(error)?.code ?? "");
    const reason =
      sqlstate === "GX009"
        ? "email_mismatch"
        : sqlstate === "GX010"
          ? "already_used"
          : sqlstate === "GX005"
            ? "expired"
            : undefined;
    if (!reason) throw error;
    await withTenantTransaction({ userId }, async (db) => {
      await seedDemoFamilyProjectInTx(db, personalOrg.id, userId);
    });
    return { organization: personalOrg, accepted: false, reason };
  }
}

export async function deleteAuthUser(userId: string): Promise<void> {
  await authPool.query('DELETE FROM auth."user" WHERE id = $1', [userId]);
}
