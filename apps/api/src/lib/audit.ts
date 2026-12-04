import { auditLog } from "@yunpu/db";
import type { AuditAction } from "@yunpu/shared";
import { sql } from "drizzle-orm";
import type { TxDatabase } from "../db/with-tenant-transaction";
import { logEvent } from "./logger";

export interface RecordAuditLogInput {
  organizationId: string;
  projectId?: string | null;
  actorUserId: string;
  action: AuditAction;
  entityType: string;
  entityId?: string | null;
  payload?: Record<string, unknown>;
}

/**
 * 写审计与业务写入同事务（ADR-0076）：
 * 使用 SAVEPOINT 包裹，审计写入失败时仅回滚保存点并记错误日志，绝不回滚家谱主业务。
 */
export async function recordAuditLog(
  db: TxDatabase,
  input: RecordAuditLogInput,
): Promise<void> {
  try {
    await db.execute(sql`SAVEPOINT audit_log_sp`);
    await db.insert(auditLog).values({
      organizationId: input.organizationId,
      projectId: input.projectId ?? null,
      actorUserId: input.actorUserId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      payload: input.payload ?? {},
    });
    await db.execute(sql`RELEASE SAVEPOINT audit_log_sp`);
  } catch (error) {
    try {
      await db.execute(sql`ROLLBACK TO SAVEPOINT audit_log_sp`);
    } catch {
      // ignore rollback failure if tx already aborted
    }
    logEvent({
      event: "audit_log.write_failed",
      action: input.action,
      organization_id: input.organizationId,
      project_id: input.projectId ?? undefined,
      user_id: input.actorUserId,
      result: "failed",
      reason: error instanceof Error ? error.message : String(error),
    });
  }
}
