import { censusSubmission, censusTask, lineage, person } from "@yunpu/db";
import type {
  CensusTaskDto,
  CensusTaskQrDto,
  CreateCensusTaskInput,
  UpdateCensusTaskInput,
} from "@yunpu/shared";
import { and, desc, eq, sql } from "drizzle-orm";
import { withProjectAction } from "../../access";
import { config } from "../../config";
import { recordAuditLog } from "../../lib/audit";
import { AppError, notFound } from "../../lib/errors";
import {
  generateCensusTaskCode,
  hashCensusPasscode,
  normalizeCensusFieldConfig,
} from "./task-policy";

function resolveCensusPublicWebOrigin(): string {
  const env = config();
  const raw =
    env.PUBLIC_WEB_URL?.trim() ||
    env.CORS_ORIGINS[0]?.trim() ||
    env.BETTER_AUTH_URL;
  return raw.replace(/\/+$/, "");
}

export function buildCensusH5Qr(code: string): CensusTaskQrDto {
  const baseUrl = resolveCensusPublicWebOrigin();
  return {
    code,
    qrUrl: `${baseUrl}/c/${encodeURIComponent(code)}`,
    mode: "h5",
    fallbackReason: null,
  };
}

function toCensusTaskDto(row: {
  id: string;
  projectId: string;
  lineageId: string;
  lineageName: string;
  anchorPersonId: string | null;
  anchorPersonName: string | null;
  code: string;
  title: string;
  status: CensusTaskDto["status"];
  expiresAt: Date | null;
  passcodeHash: string | null;
  fieldConfig: { collectIdCard?: boolean } | null;
  pendingCount?: number;
  approvedCount?: number;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}): CensusTaskDto {
  return {
    id: row.id,
    projectId: row.projectId,
    lineageId: row.lineageId,
    lineageName: row.lineageName,
    anchorPersonId: row.anchorPersonId,
    anchorPersonName: row.anchorPersonName,
    code: row.code,
    title: row.title,
    status: row.status,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    hasPasscode: Boolean(row.passcodeHash),
    fieldConfig: normalizeCensusFieldConfig(row.fieldConfig),
    pendingCount: row.pendingCount ?? 0,
    approvedCount: row.approvedCount ?? 0,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listCensusTasks(
  userId: string,
  projectId: string,
): Promise<CensusTaskDto[]> {
  return withProjectAction(
    userId,
    projectId,
    "write",
    async ({ db }) => {
      const rows = await db
        .select({
          id: censusTask.id,
          projectId: censusTask.projectId,
          lineageId: censusTask.lineageId,
          lineageName: lineage.name,
          anchorPersonId: censusTask.anchorPersonId,
          anchorPersonName: person.displayName,
          code: censusTask.code,
          title: censusTask.title,
          status: censusTask.status,
          expiresAt: censusTask.expiresAt,
          passcodeHash: censusTask.passcodeHash,
          fieldConfig: censusTask.fieldConfig,
          createdBy: censusTask.createdBy,
          createdAt: censusTask.createdAt,
          updatedAt: censusTask.updatedAt,
        })
        .from(censusTask)
        .innerJoin(
          lineage,
          and(
            eq(lineage.id, censusTask.lineageId),
            eq(lineage.projectId, censusTask.projectId),
          ),
        )
        .leftJoin(
          person,
          and(
            eq(person.id, censusTask.anchorPersonId),
            eq(person.projectId, censusTask.projectId),
          ),
        )
        .where(eq(censusTask.projectId, projectId))
        .orderBy(desc(censusTask.updatedAt), desc(censusTask.createdAt));

      const countRows = await db
        .select({
          taskId: censusSubmission.taskId,
          pendingCount: sql<number>`count(*) FILTER (WHERE ${censusSubmission.status} = 'pending')::int`,
          approvedCount: sql<number>`count(*) FILTER (WHERE ${censusSubmission.status} = 'approved')::int`,
        })
        .from(censusSubmission)
        .where(eq(censusSubmission.projectId, projectId))
        .groupBy(censusSubmission.taskId);

      const countsByTask = new Map(
        countRows.map((c) => [c.taskId, c] as const),
      );

      return rows.map((row) => {
        const counts = countsByTask.get(row.id);
        return toCensusTaskDto({
          ...row,
          anchorPersonName: row.anchorPersonName ?? null,
          pendingCount: counts?.pendingCount ?? 0,
          approvedCount: counts?.approvedCount ?? 0,
        });
      });
    },
    { readOnly: true },
  );
}

export async function createCensusTask(
  userId: string,
  projectId: string,
  input: CreateCensusTaskInput,
  _requestId?: string,
): Promise<{ task: CensusTaskDto; qr: CensusTaskQrDto }> {
  const task = await withProjectAction(
    userId,
    projectId,
    "write",
    async ({ db }) => {
      const lineageRows = await db
        .select({ id: lineage.id, name: lineage.name })
        .from(lineage)
        .where(
          and(
            eq(lineage.id, input.lineageId),
            eq(lineage.projectId, projectId),
          ),
        )
        .limit(1);

      const targetLineage = lineageRows[0];
      if (!targetLineage) {
        throw new AppError(
          "VALIDATION",
          "所选谱系图不存在或不属于当前家族",
          400,
        );
      }

      let anchorPersonName: string | null = null;
      const anchorPersonId = input.anchorPersonId ?? null;
      if (anchorPersonId) {
        const personRows = await db
          .select({ id: person.id, displayName: person.displayName })
          .from(person)
          .where(
            and(
              eq(person.id, anchorPersonId),
              eq(person.projectId, projectId),
              eq(person.lineageId, targetLineage.id),
            ),
          )
          .limit(1);
        const anchor = personRows[0];
        if (!anchor) {
          throw new AppError(
            "VALIDATION",
            "所选锚点谱系人物不存在或不属于目标谱系图",
            400,
          );
        }
        anchorPersonName = anchor.displayName;
      }

      const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;
      const passcodeHash = input.passcode
        ? hashCensusPasscode(input.passcode)
        : null;
      const fieldConfig = normalizeCensusFieldConfig(input.fieldConfig);
      const code = generateCensusTaskCode();

      const [inserted] = await db
        .insert(censusTask)
        .values({
          projectId,
          lineageId: targetLineage.id,
          anchorPersonId,
          code,
          title: input.title.trim(),
          status: "active",
          expiresAt,
          passcodeHash,
          fieldConfig,
          createdBy: userId,
        })
        .returning();

      if (!inserted) {
        throw new Error("failed_to_insert_census_task");
      }

      await recordAuditLog(db, {
        projectId,
        actorUserId: userId,
        action: "census.task.create",
        entityType: "census_task",
        entityId: inserted.id,
        payload: {
          lineageId: inserted.lineageId,
          anchorPersonId: inserted.anchorPersonId,
          title: inserted.title,
          hasPasscode: Boolean(inserted.passcodeHash),
        },
      });

      return toCensusTaskDto({
        ...inserted,
        lineageName: targetLineage.name,
        anchorPersonName,
      });
    },
  );

  const qr = buildCensusH5Qr(task.code);

  return { task, qr };
}

export async function updateCensusTask(
  userId: string,
  projectId: string,
  taskId: string,
  input: UpdateCensusTaskInput,
): Promise<CensusTaskDto> {
  return withProjectAction(userId, projectId, "write", async ({ db }) => {
    const existingRows = await db
      .select()
      .from(censusTask)
      .where(
        and(eq(censusTask.id, taskId), eq(censusTask.projectId, projectId)),
      )
      .limit(1);

    const existing = existingRows[0];
    if (!existing) {
      throw notFound();
    }

    const patch: Partial<typeof censusTask.$inferInsert> = {};
    if (input.title !== undefined) {
      patch.title = input.title.trim();
    }
    if (input.status !== undefined) {
      patch.status = input.status;
    }
    if (input.expiresAt !== undefined) {
      patch.expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;
    }
    if (input.passcode !== undefined) {
      patch.passcodeHash = input.passcode
        ? hashCensusPasscode(input.passcode)
        : null;
    }
    if (input.fieldConfig !== undefined) {
      patch.fieldConfig = normalizeCensusFieldConfig({
        ...normalizeCensusFieldConfig(existing.fieldConfig),
        ...input.fieldConfig,
      });
    }

    const [updated] =
      Object.keys(patch).length > 0
        ? await db
            .update(censusTask)
            .set(patch)
            .where(
              and(
                eq(censusTask.id, taskId),
                eq(censusTask.projectId, projectId),
              ),
            )
            .returning()
        : [existing];

    if (!updated) {
      throw notFound();
    }

    const [lineageRow] = await db
      .select({ name: lineage.name })
      .from(lineage)
      .where(
        and(
          eq(lineage.id, updated.lineageId),
          eq(lineage.projectId, projectId),
        ),
      )
      .limit(1);

    let anchorPersonName: string | null = null;
    if (updated.anchorPersonId) {
      const [personRow] = await db
        .select({ displayName: person.displayName })
        .from(person)
        .where(
          and(
            eq(person.id, updated.anchorPersonId),
            eq(person.projectId, projectId),
          ),
        )
        .limit(1);
      anchorPersonName = personRow?.displayName ?? null;
    }

    await recordAuditLog(db, {
      projectId,
      actorUserId: userId,
      action: "census.task.update",
      entityType: "census_task",
      entityId: updated.id,
      payload: {
        status: updated.status,
        title: updated.title,
        hasPasscode: Boolean(updated.passcodeHash),
      },
    });

    return toCensusTaskDto({
      ...updated,
      lineageName: lineageRow?.name ?? "",
      anchorPersonName,
    });
  });
}

export async function getCensusTaskQr(
  userId: string,
  projectId: string,
  taskId: string,
  _requestId?: string,
): Promise<CensusTaskQrDto> {
  const code = await withProjectAction(
    userId,
    projectId,
    "write",
    async ({ db }) => {
      const rows = await db
        .select({ code: censusTask.code })
        .from(censusTask)
        .where(
          and(eq(censusTask.id, taskId), eq(censusTask.projectId, projectId)),
        )
        .limit(1);
      const row = rows[0];
      if (!row) {
        throw notFound();
      }
      return row.code;
    },
    { readOnly: true },
  );

  return buildCensusH5Qr(code);
}
