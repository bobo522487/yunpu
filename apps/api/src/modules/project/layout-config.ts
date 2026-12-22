import { projectLayoutConfig } from "@yunpu/db";
import {
  DEFAULT_FAMILY_LAYOUT,
  extractFamilyLayoutConfig,
  type FamilyLayoutConfigInput,
  type FamilyLayoutConfigRecord,
} from "@yunpu/shared";
import { and, eq, inArray, sql } from "drizzle-orm";
import { withProjectAction } from "../../access";
import type { TxDatabase } from "../../db/with-tenant-transaction";
import { versionConflict } from "../../lib/errors";
import { isoTimestamp as timestamp } from "../../lib/sql";

/** 在已有事务内读取家族唯一 1:1 版式配置；若历史数据尚未初始化则返回默认版式。 */
export async function getFamilyLayoutConfigInTx(
  db: TxDatabase,
  projectId: string,
): Promise<FamilyLayoutConfigRecord> {
  const rows = await db
    .select({
      projectId: projectLayoutConfig.projectId,
      layoutConfig: projectLayoutConfig.layoutConfig,
      version: projectLayoutConfig.version,
      updatedAt: timestamp(projectLayoutConfig.updatedAt),
    })
    .from(projectLayoutConfig)
    .where(eq(projectLayoutConfig.projectId, projectId))
    .limit(1);

  const row = rows[0];
  if (row) {
    return {
      projectId: row.projectId,
      layoutConfig: extractFamilyLayoutConfig(row.layoutConfig),
      version: row.version,
      updatedAt: row.updatedAt,
    };
  }

  return {
    projectId,
    layoutConfig: { ...DEFAULT_FAMILY_LAYOUT },
    version: 1,
    updatedAt: new Date(0).toISOString(),
  };
}

/** 批量读取多个家族的 1:1 版式配置（用于家族列表封面合成）。 */
export async function getFamilyLayoutConfigMapInTx(
  db: TxDatabase,
  projectIds: readonly string[],
): Promise<Map<string, FamilyLayoutConfigInput>> {
  const map = new Map<string, FamilyLayoutConfigInput>();
  if (projectIds.length === 0) return map;

  const rows = await db
    .select({
      projectId: projectLayoutConfig.projectId,
      layoutConfig: projectLayoutConfig.layoutConfig,
    })
    .from(projectLayoutConfig)
    .where(inArray(projectLayoutConfig.projectId, [...projectIds]));

  for (const row of rows) {
    map.set(row.projectId, extractFamilyLayoutConfig(row.layoutConfig));
  }
  return map;
}

/** 创建家族时初始化 1:1 家族版式配置。 */
export async function initFamilyLayoutConfigInTx(
  db: TxDatabase,
  projectId: string,
  updatedBy?: string | null,
  initialLayout?: Partial<FamilyLayoutConfigInput> | null,
): Promise<void> {
  const normalized = extractFamilyLayoutConfig(initialLayout);
  await db
    .insert(projectLayoutConfig)
    .values({
      projectId,
      layoutConfig: normalized,
      version: 1,
      updatedBy: updatedBy ?? null,
    })
    .onConflictDoNothing({ target: projectLayoutConfig.projectId });
}

/** 读取家族版式设置（任意家族成员可读，便于谱文编辑器、排印切片与谱书统一消费）。 */
export async function getFamilyLayoutConfig(
  userId: string,
  projectId: string,
): Promise<FamilyLayoutConfigRecord> {
  return withProjectAction(
    userId,
    projectId,
    "read",
    async ({ db }) => getFamilyLayoutConfigInTx(db, projectId),
    { readOnly: true },
  );
}

/** 更新家族 1:1 版式设置（ADR-0154：仅 owner 与 admin 可修改，带独立乐观锁 version）。 */
export async function updateFamilyLayoutConfig(
  userId: string,
  projectId: string,
  expectedVersion: number,
  layoutConfig: FamilyLayoutConfigInput,
): Promise<FamilyLayoutConfigRecord> {
  return withProjectAction(
    userId,
    projectId,
    "manage_members",
    async ({ db }) => {
      const normalized = extractFamilyLayoutConfig(layoutConfig);

      const existing = await db
        .select({ version: projectLayoutConfig.version })
        .from(projectLayoutConfig)
        .where(eq(projectLayoutConfig.projectId, projectId))
        .limit(1);

      if (!existing[0]) {
        if (expectedVersion !== 1) {
          throw versionConflict();
        }
        const inserted = await db
          .insert(projectLayoutConfig)
          .values({
            projectId,
            layoutConfig: normalized,
            version: 2,
            updatedBy: userId,
          })
          .returning({
            projectId: projectLayoutConfig.projectId,
            layoutConfig: projectLayoutConfig.layoutConfig,
            version: projectLayoutConfig.version,
            updatedAt: timestamp(projectLayoutConfig.updatedAt),
          });
        const row = inserted[0];
        return {
          projectId: row.projectId,
          layoutConfig: extractFamilyLayoutConfig(row.layoutConfig),
          version: row.version,
          updatedAt: row.updatedAt,
        };
      }

      const updated = await db
        .update(projectLayoutConfig)
        .set({
          layoutConfig: normalized,
          version: sql`${projectLayoutConfig.version} + 1`,
          updatedBy: userId,
          updatedAt: sql`clock_timestamp()`,
        })
        .where(
          and(
            eq(projectLayoutConfig.projectId, projectId),
            eq(projectLayoutConfig.version, expectedVersion),
          ),
        )
        .returning({
          projectId: projectLayoutConfig.projectId,
          layoutConfig: projectLayoutConfig.layoutConfig,
          version: projectLayoutConfig.version,
          updatedAt: timestamp(projectLayoutConfig.updatedAt),
        });

      const row = updated[0];
      if (!row) {
        throw versionConflict();
      }
      return {
        projectId: row.projectId,
        layoutConfig: extractFamilyLayoutConfig(row.layoutConfig),
        version: row.version,
        updatedAt: row.updatedAt,
      };
    },
  );
}
