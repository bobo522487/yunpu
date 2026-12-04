import { withTenantTransaction } from "../../db/with-tenant-transaction";
import { AppError, extractDatabaseError } from "../../lib/errors";
import {
  acceptInvite,
  createOrganizationInTx,
  type OrganizationSummary,
} from "../organization/service";
import { authPool } from "./better-auth";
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

function defaultOrganizationName(email: string): string {
  const prefix = email.split("@")[0] || email;
  return `${prefix}的组织`;
}

export async function provisionDefaultOrganization(
  userId: string,
  email: string,
): Promise<OrganizationSummary> {
  return withTenantTransaction({ userId }, async (db) => {
    const organization = await createOrganizationInTx(
      db,
      userId,
      defaultOrganizationName(email),
    );
    await seedDemoFamilyProjectInTx(db, organization.id, userId);
    return organization;
  });
}

export async function provisionWithInvite(
  userId: string,
  email: string,
  token: string,
): Promise<InviteOutcome> {
  try {
    const result = await acceptInvite(userId, token);
    if (result.status === "pending_approval" || !result.organization) {
      const organization = await provisionDefaultOrganization(userId, email);
      return { organization, accepted: false, reason: "pending_approval" };
    }
    return { organization: result.organization, accepted: true };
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
    const organization = await provisionDefaultOrganization(userId, email);
    return { organization, accepted: false, reason };
  }
}

export async function deleteAuthUser(userId: string): Promise<void> {
  await authPool.query('DELETE FROM auth."user" WHERE id = $1', [userId]);
}
