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
import {
  extractGedcomProvenance,
  type GedcomExportPortraitMedia,
} from "../gedcom/gedcomTypes";
import { queryLineageGraphData } from "../person/reads";
import {
  type ArchiveArticleRawPayload,
  type ArchiveArticleSnapshot,
  type ArchiveFileChecksum,
  type ArchiveLineageSnapshot,
  type ArchiveMediaRef,
  type ArchiveProjectSnapshot,
  buildArchiveFileChecksum,
  buildArticleMarkdown,
  buildReadmeText,
  resolveFileExtension,
  resolveMimeTypeFromExtension,
  sanitizeArchiveSegment,
} from "./archive-format";

export {
  parseArticleMarkdownFallback,
  sanitizeArchiveSegment,
  tiptapJsonToMarkdown,
} from "./archive-format";

export interface HeritageArchiveExportOptions {
  storage?: ObjectStorageAdapter;
  now?: Date;
}

/**
 * 导出家族传世归档包（ADR-0239 / ADR-0241 / ADR-0246）：
 * 1. 在严格租户 RLS 事务内（owner/editor 写权限）读取元数据、GEDCOM 7.0（含 UID 与 OBJE/FILE 肖像相对路径）
 *    以及谱文双轨内容（可读 Markdown + 无损 .yunpu/articles/*.tiptap.json）后立即释放数据库连接；
 * 2. 通过零依赖流式 ZIP 逐个拉取对象存储中的肖像与相册原图并边读边写，保持单机内存平稳。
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
      const objectKeyToZipPath = new Map<string, string>();
      const mediaRefs: ArchiveMediaRef[] = [];
      const lineageSnapshots: ArchiveLineageSnapshot[] = [];

      for (let i = 0; i < lineageRows.length; i += 1) {
        const row = lineageRows[i];
        if (!row) continue;
        const graph = await queryLineageGraphData(tx, row.id, {
          includeEvents: true,
        });

        // 先收集本支系肖像路径映射，使 GEDCOM 7.0 导出能输出标准 OBJE/FILE 相对路径
        const portraitMediaByPersonId = new Map<
          string,
          GedcomExportPortraitMedia
        >();

        for (const p of graph.persons) {
          const avatarKey = p.avatarKey?.trim();
          if (!avatarKey) continue;
          const objectKey = avatarKey.startsWith("projects/")
            ? avatarKey
            : `projects/${projectId}/${avatarKey}`;
          const ext = resolveFileExtension(avatarKey, "jpg");
          let zipPath = objectKeyToZipPath.get(objectKey);
          if (!zipPath) {
            const safePerson = sanitizeArchiveSegment(p.displayName, "person");
            const shortId = p.id.slice(0, 8);
            zipPath = `media/portraits/${safePerson}-${shortId}.${ext}`;
            objectKeyToZipPath.set(objectKey, zipPath);
          }

          portraitMediaByPersonId.set(p.id, {
            filePath: zipPath,
            mimeType: resolveMimeTypeFromExtension(ext),
            title: `${p.displayName} 肖像`,
          });

          const provenance = extractGedcomProvenance(
            p.extras as Record<string, unknown> | null | undefined,
          );
          const personUid = provenance?.uid || p.id;

          if (!seenObjectKeys.has(objectKey)) {
            seenObjectKeys.add(objectKey);
            mediaRefs.push({
              kind: "portrait",
              objectKey,
              zipPath,
              personId: p.id,
              personUid,
              personName: p.displayName,
            });
          } else {
            // 同一肖像若被多人复用，仍需在 manifest.media 中记录 personId 映射但不重复写文件
            const existingRef = mediaRefs.find(
              (m) => m.objectKey === objectKey && m.personId === p.id,
            );
            if (!existingRef) {
              mediaRefs.push({
                kind: "portrait",
                objectKey,
                zipPath,
                personId: p.id,
                personUid,
                personName: p.displayName,
              });
            }
          }
        }

        const exportBundle = toGedcomExportBundle(row, graph);
        exportBundle.portraitMediaByPersonId = portraitMediaByPersonId;
        const gedcomText = serializeGedcomV7(exportBundle);
        const seqPrefix = String(i + 1).padStart(2, "0");
        const safeName = sanitizeArchiveSegment(row.name, `lineage-${i + 1}`);
        lineageSnapshots.push({
          id: row.id,
          name: row.name,
          filePath: `lineage/${seqPrefix}-${safeName}.ged`,
          personCount: graph.persons.length,
          gedcomText,
        });
      }

      const articleRows = await tx.db
        .select({
          id: article.id,
          seq: article.seq,
          title: article.title,
          subtitle: article.subtitle,
          author: article.author,
          docType: article.docType,
          status: article.status,
          privacy: article.privacy,
          citations: article.citations,
          wordCount: article.wordCount,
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
          const rawPayload: ArchiveArticleRawPayload = {
            schemaVersion: 1,
            title: item.title,
            subtitle: item.subtitle,
            author: item.author,
            docType: item.docType,
            status: item.status,
            privacy: item.privacy,
            seq: item.seq,
            citations: Array.isArray(item.citations) ? item.citations : [],
            wordCount: item.wordCount,
            contentJson: item.contentJson,
          };
          return {
            id: item.id,
            title: item.title,
            filePath: `articles/${seqPrefix}-${safeTitle}.md`,
            rawJsonPath: `.yunpu/articles/${seqPrefix}-${safeTitle}.tiptap.json`,
            markdown: buildArticleMarkdown(item),
            rawJson: `${JSON.stringify(rawPayload, null, 2)}\n`,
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

    // 单支系时在根目录放标准 gedcom.ged（符合 FamilySearch GEDZIP 7.0 规范，ADR-0246）
    if (snapshot.lineages.length === 1 && snapshot.lineages[0]) {
      yield emitTracked(
        "gedcom.ged",
        snapshot.lineages[0].gedcomText,
        "deflate",
      );
    }

    for (const item of snapshot.articles) {
      yield emitTracked(item.filePath, item.markdown, "deflate");
      if (item.rawJsonPath && item.rawJson) {
        yield emitTracked(item.rawJsonPath, item.rawJson, "deflate");
      }
    }

    const exportedMedia: Array<
      Omit<ArchiveMediaRef, "objectKey"> & { status: "included" | "missing" }
    > = [];
    const writtenZipPaths = new Map<string, "included" | "missing">();

    for (const ref of snapshot.mediaRefs) {
      const priorStatus = writtenZipPaths.get(ref.zipPath);
      if (priorStatus) {
        exportedMedia.push({
          kind: ref.kind,
          zipPath: ref.zipPath,
          personId: ref.personId,
          personUid: ref.personUid,
          personName: ref.personName,
          assetId: ref.assetId,
          title: ref.title,
          status: priorStatus,
        });
        continue;
      }

      const bytes = await storage.getObject(ref.objectKey);
      if (bytes && bytes.length > 0) {
        yield emitTracked(ref.zipPath, bytes, "store");
        writtenZipPaths.set(ref.zipPath, "included");
        exportedMedia.push({
          kind: ref.kind,
          zipPath: ref.zipPath,
          personId: ref.personId,
          personUid: ref.personUid,
          personName: ref.personName,
          assetId: ref.assetId,
          title: ref.title,
          status: "included",
        });
      } else {
        writtenZipPaths.set(ref.zipPath, "missing");
        exportedMedia.push({
          kind: ref.kind,
          zipPath: ref.zipPath,
          personId: ref.personId,
          personUid: ref.personUid,
          personName: ref.personName,
          assetId: ref.assetId,
          title: ref.title,
          status: "missing",
        });
      }
    }

    const manifest = {
      schemaVersion: 2,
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
      articles: snapshot.articles.map(
        ({ id, title, filePath, rawJsonPath }) => ({
          id,
          title,
          filePath,
          ...(rawJsonPath ? { rawJsonPath } : {}),
        }),
      ),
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
