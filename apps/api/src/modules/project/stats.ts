import {
  article,
  book,
  lineage,
  lineageProjection,
  person,
  projectJoinRequest,
  projectMember,
  projectPersonBinding,
} from "@yunpu/db";
import type { ProjectStats } from "@yunpu/shared";
import { and, count, eq } from "drizzle-orm";
import { withProjectAction } from "../../access";
import { computeProjectStats } from "./stats-aggregator";

/**
 * 读取全家族聚合数据统计（仅 owner / editor 可访问，ADR-0143 §3-§4）。
 */
export async function getProjectStats(
  userId: string,
  projectId: string,
): Promise<ProjectStats> {
  return withProjectAction(userId, projectId, "write", async ({ db }) => {
    const [
      personRows,
      lineageRows,
      generationRows,
      [memberAgg],
      [bindingAgg],
      [pendingAgg],
      [articleAgg],
      [bookAgg],
    ] = await Promise.all([
      db
        .select({
          lineageId: person.lineageId,
          sex: person.sex,
          isLiving: person.isLiving,
          birthYear: person.birthYear,
          biography: person.biography,
          avatarAssetId: person.avatarAssetId,
        })
        .from(person)
        .where(eq(person.projectId, projectId)),
      db
        .select({
          id: lineage.id,
          name: lineage.name,
        })
        .from(lineage)
        .where(eq(lineage.projectId, projectId)),
      db
        .select({
          generation: lineageProjection.generation,
          count: count(),
        })
        .from(lineageProjection)
        .where(eq(lineageProjection.projectId, projectId))
        .groupBy(lineageProjection.generation),
      db
        .select({ count: count() })
        .from(projectMember)
        .where(eq(projectMember.projectId, projectId)),
      db
        .select({ count: count() })
        .from(projectPersonBinding)
        .where(eq(projectPersonBinding.projectId, projectId)),
      db
        .select({ count: count() })
        .from(projectJoinRequest)
        .where(
          and(
            eq(projectJoinRequest.projectId, projectId),
            eq(projectJoinRequest.status, "pending"),
          ),
        ),
      db
        .select({ count: count() })
        .from(article)
        .where(eq(article.projectId, projectId)),
      db
        .select({ count: count() })
        .from(book)
        .where(eq(book.projectId, projectId)),
    ]);

    return computeProjectStats({
      persons: personRows,
      lineages: lineageRows,
      generations: generationRows.map((row) => ({
        generation: Number(row.generation),
        count: Number(row.count),
      })),
      memberCount: Number(memberAgg?.count ?? 0),
      boundMemberCount: Number(bindingAgg?.count ?? 0),
      pendingJoinRequestCount: Number(pendingAgg?.count ?? 0),
      articleCount: Number(articleAgg?.count ?? 0),
      bookCount: Number(bookAgg?.count ?? 0),
    });
  });
}
