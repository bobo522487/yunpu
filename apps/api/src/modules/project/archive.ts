import { article, lineage, mediaAsset, project } from "@yunpu/db";
import { asc, eq } from "drizzle-orm";
import { withProjectAction } from "../../access";
import { notFound } from "../../lib/errors";
import {
  createStreamingZipResponse,
  type ZipEntryInput,
} from "../../lib/streaming-zip";
import { defaultObjectStorage, type ObjectStorageAdapter } from "../../storage";
import { toGedcomExportBundle } from "../gedcom/adapter";
import { serializeGedcomV7 } from "../gedcom/gedcomSerializer";
import { queryLineageGraphData } from "../person/reads";
import {
  type ArchiveArticleSnapshot,
  type ArchiveFileChecksum,
  type ArchiveLineageSnapshot,
  type ArchiveMediaRef,
  type ArchiveProjectSnapshot,
  buildArchiveFileChecksum,
  buildArticleMarkdown,
  buildReadmeText,
  resolveFileExtension,
  sanitizeArchiveSegment,
} from "./archive-format";

export { sanitizeArchiveSegment, tiptapJsonToMarkdown } from "./archive-format";

export interface HeritageArchiveExportOptions {
  storage?: ObjectStorageAdapter;
  now?: Date;
}

/**
 * 导出家族传世归档包（ADR-0239）：
 * 1. 在严格租户 RLS 事务内（owner/editor 写权限）快速读取元数据、GEDCOM 7.0 与谱文 Markdown 后立即释放数据库连接；
 * 2. 通过零依赖流式 ZIP 逐个拉取对象存储中的肖像与相册原图并边读边写，保持 2C1G 内存平稳。
 */
export async function exportProjectHeritageArchive(
  userId: string,
  projectId: string,
  options?: HeritageArchiveExportOptions,
): Promise<Response> {
  const storage = options?.storage ?? defaultObjectStorage;
  const now = options?.now ?? new Date();

  const snapshot = await withProjectAction(
    userId,
    projectId,
    "write",
    async (tx): Promise<ArchiveProjectSnapshot> => {
      const [proj] = await tx.db
        .select({
          id: project.id,
          name: project.name,
          surname: project.surname,
          hallName: project.hallName,
        })
        .from(project)
        .where(eq(project.id, projectId))
        .limit(1);

      if (!proj) throw notFound();

      const lineageRows = await tx.db
        .select()
        .from(lineage)
        .where(eq(lineage.projectId, projectId))
        .orderBy(asc(lineage.seq), asc(lineage.createdAt));

      const seenObjectKeys = new Set<string>();
      const mediaRefs: ArchiveMediaRef[] = [];
      const lineageSnapshots: ArchiveLineageSnapshot[] = [];

      for (let i = 0; i < lineageRows.length; i += 1) {
        const row = lineageRows[i];
        if (!row) continue;
        const graph = await queryLineageGraphData(tx, row.id, {
          includeEvents: true,
        });
        const gedcomText = serializeGedcomV7(toGedcomExportBundle(row, graph));
        const seqPrefix = String(i + 1).padStart(2, "0");
        const safeName = sanitizeArchiveSegment(row.name, `lineage-${i + 1}`);
        lineageSnapshots.push({
          id: row.id,
          name: row.name,
          filePath: `lineage/${seqPrefix}-${safeName}.ged`,
          personCount: graph.persons.length,
          gedcomText,
        });

        for (const p of graph.persons) {
          const avatarKey = p.avatarKey?.trim();
          if (!avatarKey) continue;
          const objectKey = avatarKey.startsWith("projects/")
            ? avatarKey
            : `projects/${projectId}/${avatarKey}`;
          if (seenObjectKeys.has(objectKey)) continue;
          seenObjectKeys.add(objectKey);
          const safePerson = sanitizeArchiveSegment(p.displayName, "person");
          const shortId = p.id.slice(0, 8);
          const ext = resolveFileExtension(avatarKey, "jpg");
          mediaRefs.push({
            kind: "portrait",
            objectKey,
            zipPath: `media/portraits/${safePerson}-${shortId}.${ext}`,
            personId: p.id,
            personName: p.displayName,
          });
        }
      }

      const articleRows = await tx.db
        .select({
          id: article.id,
          title: article.title,
          subtitle: article.subtitle,
          author: article.author,
          contentJson: article.contentJson,
          updatedAt: article.updatedAt,
        })
        .from(article)
        .where(eq(article.projectId, projectId))
        .orderBy(asc(article.seq), asc(article.createdAt));

      const articleSnapshots: ArchiveArticleSnapshot[] = articleRows.map(
        (item, idx) => {
          const seqPrefix = String(idx + 1).padStart(2, "0");
          const safeTitle = sanitizeArchiveSegment(
            item.title,
            `article-${idx + 1}`,
          );
          return {
            id: item.id,
            title: item.title,
            filePath: `articles/${seqPrefix}-${safeTitle}.md`,
            markdown: buildArticleMarkdown(item),
          };
        },
      );

      const assetRows = await tx.db
        .select({
          id: mediaAsset.id,
          objectKey: mediaAsset.objectKey,
          mimeType: mediaAsset.mimeType,
          title: mediaAsset.title,
        })
        .from(mediaAsset)
        .where(eq(mediaAsset.projectId, projectId))
        .orderBy(asc(mediaAsset.createdAt));

      for (const asset of assetRows) {
        if (!asset.objectKey || seenObjectKeys.has(asset.objectKey)) continue;
        seenObjectKeys.add(asset.objectKey);
        const shortId = asset.id.slice(0, 8);
        const safeTitle = asset.title
          ? `-${sanitizeArchiveSegment(asset.title, "photo")}`
          : "";
        const ext = resolveFileExtension(asset.mimeType || asset.objectKey);
        mediaRefs.push({
          kind: "gallery",
          objectKey: asset.objectKey,
          zipPath: `media/gallery/${shortId}${safeTitle}.${ext}`,
          assetId: asset.id,
          title: asset.title,
        });
      }

      return {
        projectId: proj.id,
        projectName: proj.name,
        surname: proj.surname,
        hallName: proj.hallName,
        lineages: lineageSnapshots,
        articles: articleSnapshots,
        mediaRefs,
      };
    },
  );

  const dateTag = now.toISOString().slice(0, 10);
  const safeProjectName = sanitizeArchiveSegment(
    snapshot.projectName,
    "family",
  );
  const fileName = `${safeProjectName}-传世归档-${dateTag}.zip`;

  async function* streamEntries(): AsyncGenerator<ZipEntryInput> {
    const fileChecksums: ArchiveFileChecksum[] = [];
    const emitTracked = (
      path: string,
      data: string | Uint8Array,
      compression: "store" | "deflate",
    ): ZipEntryInput => {
      fileChecksums.push(buildArchiveFileChecksum(path, data));
      return { path, data, compression, modifiedAt: now };
    };

    yield emitTracked("README.txt", buildReadmeText(snapshot, now), "deflate");

    for (const item of snapshot.lineages) {
      yield emitTracked(item.filePath, item.gedcomText, "deflate");
    }

    // 单支系时额外在根目录放一份 lineage.ged，方便通用族谱软件一眼识别
    if (snapshot.lineages.length === 1 && snapshot.lineages[0]) {
      yield emitTracked(
        "lineage.ged",
        snapshot.lineages[0].gedcomText,
        "deflate",
      );
    }

    for (const item of snapshot.articles) {
      yield emitTracked(item.filePath, item.markdown, "deflate");
    }

    const exportedMedia: Array<
      Omit<ArchiveMediaRef, "objectKey"> & { status: "included" | "missing" }
    > = [];

    for (const ref of snapshot.mediaRefs) {
      const bytes = await storage.getObject(ref.objectKey);
      if (bytes && bytes.length > 0) {
        yield emitTracked(ref.zipPath, bytes, "store");
        exportedMedia.push({
          kind: ref.kind,
          zipPath: ref.zipPath,
          personId: ref.personId,
          personName: ref.personName,
          assetId: ref.assetId,
          title: ref.title,
          status: "included",
        });
      } else {
        exportedMedia.push({
          kind: ref.kind,
          zipPath: ref.zipPath,
          personId: ref.personId,
          personName: ref.personName,
          assetId: ref.assetId,
          title: ref.title,
          status: "missing",
        });
      }
    }

    const manifest = {
      schemaVersion: 1,
      checksumAlgorithm: "sha256" as const,
      exportedAt: now.toISOString(),
      project: {
        id: snapshot.projectId,
        name: snapshot.projectName,
        surname: snapshot.surname,
        hallName: snapshot.hallName,
      },
      lineages: snapshot.lineages.map(
        ({ id, name, filePath, personCount }) => ({
          id,
          name,
          filePath,
          personCount,
        }),
      ),
      articles: snapshot.articles.map(({ id, title, filePath }) => ({
        id,
        title,
        filePath,
      })),
      media: exportedMedia,
      files: fileChecksums,
    };

    yield {
      path: "manifest.json",
      data: `${JSON.stringify(manifest, null, 2)}\n`,
      compression: "deflate",
      modifiedAt: now,
    };
  }

  return createStreamingZipResponse(streamEntries(), fileName);
}
