import type { MemberRole } from "@yunpu/shared";
import { requireProjectMember } from "../access";
import {
  type TxDatabase,
  withTenantTransaction,
} from "../db/with-tenant-transaction";

type ProjectMemberOptions = {
  /** Minimum role required to enter the operation; `null` means membership only. */
  role: Exclude<MemberRole, "viewer"> | null;
  readOnly?: boolean;
};

/**
 * Run a project-scoped operation inside one tenant transaction, with the
 * caller's project membership checked exactly once before the body runs.
 *
 * `needsOrganizationId` selects the callback shape: operations that pass an
 * organization id to an `*InTx` primitive opt in and receive it as the second
 * argument; the rest only receive the transaction handle.
 */
export function withProjectMember<T>(
  userId: string,
  projectId: string,
  options: ProjectMemberOptions & { needsOrganizationId: true },
  fn: (db: TxDatabase, organizationId: string) => Promise<T>,
): Promise<T>;
export function withProjectMember<T>(
  userId: string,
  projectId: string,
  options: ProjectMemberOptions & { needsOrganizationId?: false },
  fn: (db: TxDatabase) => Promise<T>,
): Promise<T>;
export function withProjectMember<T>(
  userId: string,
  projectId: string,
  options: ProjectMemberOptions & { needsOrganizationId?: boolean },
  fn: (db: TxDatabase, organizationId: string) => Promise<T>,
): Promise<T> {
  return withTenantTransaction(
    { userId, readOnly: options.readOnly },
    async (db) => {
      const { organizationId } = await requireProjectMember(
        db,
        projectId,
        userId,
        options.role,
      );
      return fn(db, organizationId);
    },
  );
}
