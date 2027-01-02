import { createHash, randomUUID } from "node:crypto";
import { article, person } from "@yunpu/db";
import type {
  ArticleDocType,
  ArticlePrivacy,
  ArticleStatus,
  MediaImageMimeType,
  ProjectRecord,
} from "@yunpu/shared";
import {
  composeBookLayoutConfig,
  extractFamilyLayoutConfig,
} from "@yunpu/shared";
import { and, eq } from "drizzle-orm";
import type { ProjectActionTx } from "../../access";
import { withTenantTransaction } from "../../db/with-tenant-transaction";
import { conflict, validationError } from "../../lib/errors";
import type { ArchiveZipReader } from "../../lib/zip-reader";
import { defaultObjectStorage, type ObjectStorageAdapter } from "../../storage";
import { toReplaceLineageGraphInput } from "../gedcom/adapter";
import { parseGedcomV7 } from "../gedcom/gedcomParser";
import {
  extractGedcomProvenance,
  type GedcomImportResult,
} from "../gedcom/gedcomTypes";
import { createLineageInTx } from "../lineage/service";
import { upsertImageMediaAssetInTx } from "../media/assets";
import {
  buildMediaObjectKey,
  detectImageExtension,
  type SupportedImageExt,
} from "../media/core";
import { replaceLineageGraphMutation } from "../person/mutations";
import {
  type ArchiveArticleRawPayload,
  parseArticleMarkdownFallback,
  resolveMimeTypeFromExtension,
} from "./archive-format";
import { createProjectInTx } from "./service";

/**
 * 家族传世归档包一键整族还原深度模块（ADR-0246）：
 * - 对外仅暴露单一 Interface `importProjectHeritageArchive(userId, zipReader, options)`；
 * - 全程按条目流式读取（O(1) 堆内存），先完整核验 SHA-256 与解析 GEDCOM/谱文，再落库与上传媒体；
 * - 同一用户并发互斥，失败自动回滚已上传对象存储文件。
 */

const activeRestoreUsers = new Set<string>();

const VALID_DOC_TYPES = new Set<string>([
  "preface",
  "rules",
  "origin",
  "biography",
  "covenant",
  "custom",
]);
const VALID_STATUSES = new Set<string>(["draft", "review", "published"]);
const VALID_PRIVACIES = new Set<string>(["clan", "editors_only"]);

interface ParsedManifestLineage {
  id?: string;
  name: string;
  filePath: string;
  personCount?: number;
}

interface ParsedManifestArticle {
  id?: string;
  title: string;
  filePath: string;
  rawJsonPath?: string;
}

interface ParsedManifestMedia {
  kind: "portrait" | "gallery";
  zipPath: string;
  personId?: string;
  personUid?: string;
  personName?: string;
  assetId?: string;
  title?: string | null;
  status?: "included" | "missing";
}

interface ParsedManifestFileChecksum {
  path: string;
  bytes: number;
  sha256: string;
}

interface ParsedArchiveManifest {
  schemaVersion: number;
  project: {
    name: string;
    surname: string | null;
    hallName: string | null;
  };
  lineages: ParsedManifestLineage[];
  articles: ParsedManifestArticle[];
  media: ParsedManifestMedia[];
  checksumByPath: Map<string, ParsedManifestFileChecksum>;
}

interface PreparedLineage {
  name: string;
  parsed: GedcomImportResult;
}

interface PreparedArticle {
  seq: number;
  title: string;
  subtitle: string;
  author: string;
  docType: ArticleDocType;
  status: ArticleStatus;
  privacy: ArticlePrivacy;
  citations: NonNullable<(typeof article.$inferInsert)["citations"]>;
  wordCount: number;
  contentJson: NonNullable<(typeof article.$inferInsert)["contentJson"]>;
}

interface ValidatedMediaEntry {
  zipPath: string;
  ext: SupportedImageExt;
  mimeType: MediaImageMimeType;
  sizeBytes: number;
  sha256: string;
}

export interface HeritageArchiveRestoreOptions {
  /** 可选覆盖还原后的家族名称（默认使用归档包中的家族名） */
  projectNameOverride?: string;
  storage?: ObjectStorageAdapter;
}

export interface HeritageArchiveRestoreStats {
  lineageCount: number;
  personCount: number;
  relationCount: number;
  eventCount: number;
  articleCount: number;
  portraitsRestored: number;
  galleryRestored: number;
}

export interface HeritageArchiveRestoreResult {
  project: ProjectRecord;
  stats: HeritageArchiveRestoreStats;
  warnings: string[];
}

function computeSha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function assertExpectedChecksum(
  path: string,
  bytes: Uint8Array,
  checksumByPath: Map<string, ParsedManifestFileChecksum>,
): void {
  const expected = checksumByPath.get(path);
  if (!expected) return;
  if (bytes.byteLength !== expected.bytes) {
    throw validationError({
      archive: `归档文件字节长度与 manifest 校验清单不一致：${path}`,
    });
  }
  const actual = computeSha256Hex(bytes);
  if (actual !== expected.sha256.toLowerCase()) {
    throw validationError({
      archive: `归档文件 SHA-256 校验失败，文件可能已损坏或被篡改：${path}`,
    });
  }
}

function parseManifest(rawText: string): ParsedArchiveManifest {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw validationError({
      archive: "manifest.json 不是合法的 JSON 文件",
    });
  }
  if (!parsed || typeof parsed !== "object") {
    throw validationError({ archive: "manifest.json 内容结构无效" });
  }
  const rec = parsed as Record<string, unknown>;
  const schemaVersion =
    typeof rec.schemaVersion === "number" ? rec.schemaVersion : 1;
  if (schemaVersion !== 1 && schemaVersion !== 2) {
    throw validationError({
      archive: `暂不支持的传世归档版本（schemaVersion=${schemaVersion}）`,
    });
  }

  const projRec = (rec.project ?? {}) as Record<string, unknown>;
  const projectName =
    typeof projRec.name === "string" && projRec.name.trim()
      ? projRec.name.trim()
      : "";
  if (!projectName) {
    throw validationError({ archive: "manifest.json 缺少有效的家族名称" });
  }

  const lineages: ParsedManifestLineage[] = Array.isArray(rec.lineages)
    ? rec.lineages
        .filter((item): item is Record<string, unknown> =>
          Boolean(item && typeof item === "object"),
        )
        .map((item, idx) => ({
          id: typeof item.id === "string" ? item.id : undefined,
          name:
            typeof item.name === "string" && item.name.trim()
              ? item.name.trim()
              : `支系 ${idx + 1}`,
          filePath: typeof item.filePath === "string" ? item.filePath : "",
          personCount:
            typeof item.personCount === "number" ? item.personCount : undefined,
        }))
        .filter((item) => item.filePath.length > 0)
    : [];

  const articles: ParsedManifestArticle[] = Array.isArray(rec.articles)
    ? rec.articles
        .filter((item): item is Record<string, unknown> =>
          Boolean(item && typeof item === "object"),
        )
        .map((item, idx) => ({
          id: typeof item.id === "string" ? item.id : undefined,
          title:
            typeof item.title === "string" && item.title.trim()
              ? item.title.trim()
              : `未命名谱文 ${idx + 1}`,
          filePath: typeof item.filePath === "string" ? item.filePath : "",
          rawJsonPath:
            typeof item.rawJsonPath === "string" ? item.rawJsonPath : undefined,
        }))
        .filter((item) => item.filePath.length > 0)
    : [];

  const media: ParsedManifestMedia[] = Array.isArray(rec.media)
    ? rec.media
        .filter((item): item is Record<string, unknown> =>
          Boolean(item && typeof item === "object"),
        )
        .map((item) => ({
          kind: (item.kind === "portrait" ? "portrait" : "gallery") as
            | "portrait"
            | "gallery",
          zipPath: typeof item.zipPath === "string" ? item.zipPath : "",
          personId:
            typeof item.personId === "string" ? item.personId : undefined,
          personUid:
            typeof item.personUid === "string" ? item.personUid : undefined,
          personName:
            typeof item.personName === "string" ? item.personName : undefined,
          assetId: typeof item.assetId === "string" ? item.assetId : undefined,
          title: typeof item.title === "string" ? item.title : null,
          status: (item.status === "missing" ? "missing" : "included") as
            | "included"
            | "missing",
        }))
        .filter((item) => item.zipPath.length > 0)
    : [];

  const checksumByPath = new Map<string, ParsedManifestFileChecksum>();
  if (Array.isArray(rec.files)) {
    for (const item of rec.files) {
      if (!item || typeof item !== "object") continue;
      const f = item as Record<string, unknown>;
      if (
        typeof f.path === "string" &&
        typeof f.bytes === "number" &&
        typeof f.sha256 === "string"
      ) {
        checksumByPath.set(f.path, {
          path: f.path,
          bytes: f.bytes,
          sha256: f.sha256,
        });
      }
    }
  }

  return {
    schemaVersion,
    project: {
      name: projectName,
      surname:
        typeof projRec.surname === "string" && projRec.surname.trim()
          ? projRec.surname.trim().slice(0, 50)
          : null,
      hallName:
        typeof projRec.hallName === "string" && projRec.hallName.trim()
          ? projRec.hallName.trim().slice(0, 100)
          : null,
    },
    lineages,
    articles,
    media,
    checksumByPath,
  };
}

function normalizeArticlePayload(
  raw: ArchiveArticleRawPayload,
  fallbackTitle: string,
  fallbackSeq: number,
): PreparedArticle {
  const docType = VALID_DOC_TYPES.has(raw.docType)
    ? (raw.docType as ArticleDocType)
    : "custom";
  const status = VALID_STATUSES.has(raw.status)
    ? (raw.status as ArticleStatus)
    : "draft";
  const privacy = VALID_PRIVACIES.has(raw.privacy)
    ? (raw.privacy as ArticlePrivacy)
    : "clan";
  const contentJson =
    raw.contentJson && typeof raw.contentJson === "object"
      ? (raw.contentJson as NonNullable<
          (typeof article.$inferInsert)["contentJson"]
        >)
      : ({ type: "doc", content: [{ type: "paragraph" }] } as NonNullable<
          (typeof article.$inferInsert)["contentJson"]
        >);

  return {
    seq: typeof raw.seq === "number" ? raw.seq : fallbackSeq,
    title: raw.title?.trim() || fallbackTitle,
    subtitle: typeof raw.subtitle === "string" ? raw.subtitle : "",
    author: typeof raw.author === "string" ? raw.author : "",
    docType,
    status,
    privacy,
    citations: Array.isArray(raw.citations)
      ? (raw.citations as NonNullable<
          (typeof article.$inferInsert)["citations"]
        >)
      : [],
    wordCount: typeof raw.wordCount === "number" ? raw.wordCount : 0,
    contentJson,
  };
}

export async function importProjectHeritageArchive(
  userId: string,
  zipReader: ArchiveZipReader,
  options?: HeritageArchiveRestoreOptions,
): Promise<HeritageArchiveRestoreResult> {
  if (activeRestoreUsers.has(userId)) {
    throw conflict("你已有一个正在进行的传世归档恢复任务，请等待完成后再试");
  }
  activeRestoreUsers.add(userId);

  const storage = options?.storage ?? defaultObjectStorage;
  const warnings: string[] = [];
  const uploadedObjectKeys: string[] = [];

  try {
    // 阶段 1：纯读取与完整性核验（不占用数据库连接，不写对象存储）
    const manifestText = await zipReader.readTextEntry("manifest.json");
    if (!manifestText) {
      throw validationError({
        archive: "归档包缺少 manifest.json，不是有效的天天族谱传世归档包",
      });
    }
    const manifest = parseManifest(manifestText);
    const textDecoder = new TextDecoder("utf-8");

    // 1.1 读取并解析全部支系 GEDCOM 7.0
    const preparedLineages: PreparedLineage[] = [];
    for (const item of manifest.lineages) {
      const rawBytes = await zipReader.readEntry(item.filePath);
      if (!rawBytes) {
        throw validationError({
          archive: `归档包缺少支系文件：${item.filePath}`,
        });
      }
      assertExpectedChecksum(item.filePath, rawBytes, manifest.checksumByPath);
      const rawText = textDecoder.decode(rawBytes);
      const gedcomText =
        rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;
      const parsed = parseGedcomV7(gedcomText);
      if (parsed.warnings.length > 0) {
        warnings.push(
          `支系「${item.name}」解析告警 ${parsed.warnings.length} 条`,
        );
      }
      preparedLineages.push({ name: item.name, parsed });
    }

    // 1.2 读取并准备谱文（优先 .yunpu/articles/*.tiptap.json 无损还原，旧包降级解析 .md）
    const preparedArticles: PreparedArticle[] = [];
    for (let i = 0; i < manifest.articles.length; i += 1) {
      const item = manifest.articles[i];
      if (!item) continue;

      let restoredFromRaw = false;
      if (item.rawJsonPath && zipReader.hasEntry(item.rawJsonPath)) {
        const rawBytes = await zipReader.readEntry(item.rawJsonPath);
        if (rawBytes) {
          assertExpectedChecksum(
            item.rawJsonPath,
            rawBytes,
            manifest.checksumByPath,
          );
          try {
            const rawObj = JSON.parse(
              textDecoder.decode(rawBytes),
            ) as ArchiveArticleRawPayload;
            preparedArticles.push(
              normalizeArticlePayload(rawObj, item.title, i),
            );
            restoredFromRaw = true;
          } catch {
            warnings.push(
              `谱文「${item.title}」无损结构解析失败，已自动降级从 Markdown 恢复`,
            );
          }
        }
      }

      if (!restoredFromRaw) {
        const mdBytes = await zipReader.readEntry(item.filePath);
        if (!mdBytes) {
          warnings.push(`归档包缺少谱文文件，已跳过：${item.filePath}`);
          continue;
        }
        assertExpectedChecksum(item.filePath, mdBytes, manifest.checksumByPath);
        const mdText = textDecoder.decode(mdBytes);
        const fallback = parseArticleMarkdownFallback(mdText);
        preparedArticles.push({
          seq: i,
          title: fallback.title || item.title,
          subtitle: fallback.subtitle,
          author: fallback.author,
          docType: "custom",
          status: "draft",
          privacy: "clan",
          citations: [],
          wordCount: fallback.wordCount,
          contentJson: fallback.contentJson as NonNullable<
            (typeof article.$inferInsert)["contentJson"]
          >,
        });
      }
    }

    // 1.3 逐张预检媒体条目（SHA-256 + 图片文件头 magic bytes），阅后即释保持 O(1) 堆内存
    const validatedMediaByZipPath = new Map<string, ValidatedMediaEntry>();
    for (const item of manifest.media) {
      if (item.status === "missing") {
        warnings.push(`导出时原图已缺失，未包含在包内：${item.zipPath}`);
        continue;
      }
      if (validatedMediaByZipPath.has(item.zipPath)) continue;

      const bytes = await zipReader.readEntry(item.zipPath);
      if (!bytes || bytes.byteLength === 0) {
        warnings.push(`归档包缺少媒体文件，已跳过：${item.zipPath}`);
        continue;
      }
      assertExpectedChecksum(item.zipPath, bytes, manifest.checksumByPath);
      const ext = detectImageExtension(bytes);
      if (!ext) {
        warnings.push(`媒体文件不是有效的图片格式，已跳过：${item.zipPath}`);
        continue;
      }
      validatedMediaByZipPath.set(item.zipPath, {
        zipPath: item.zipPath,
        ext,
        mimeType: resolveMimeTypeFromExtension(ext) as MediaImageMimeType,
        sizeBytes: bytes.byteLength,
        sha256: computeSha256Hex(bytes),
      });
    }

    // 阶段 2：单事务创建新家族、全部支系世系与谱文
    const finalProjectName = (
      options?.projectNameOverride?.trim() || manifest.project.name
    ).slice(0, 100);

    const tx1Result = await withTenantTransaction({ userId }, async (db) => {
      const createdProject = await createProjectInTx(db, userId, {
        name: finalProjectName,
        surname: manifest.project.surname ?? undefined,
        hallName: manifest.project.hallName ?? undefined,
      });

      const tx: ProjectActionTx = {
        db,
        userId,
        projectId: createdProject.id,
        role: "owner",
        isOwner: true,
      };

      let personCount = 0;
      let relationCount = 0;
      let eventCount = 0;

      for (const item of preparedLineages) {
        const { lineage: createdLineage } = await createLineageInTx(
          db,
          createdProject.id,
          {
            name: item.name,
            surname: item.parsed.surname?.slice(0, 50),
            ...(item.parsed.inferredStartGeneration !== undefined
              ? { startGeneration: item.parsed.inferredStartGeneration }
              : {}),
          },
          { skipStarterProgenitor: true },
        );

        if (item.parsed.persons.length > 0) {
          const stats = await replaceLineageGraphMutation(
            tx,
            createdLineage.id,
            toReplaceLineageGraphInput(item.parsed),
          );
          personCount += stats.personCount;
          relationCount += stats.relationCount;
          eventCount += stats.eventCount;
        }
      }

      for (const art of preparedArticles) {
        await db.insert(article).values({
          projectId: createdProject.id,
          folderId: null,
          seq: art.seq,
          title: art.title,
          subtitle: art.subtitle,
          author: art.author,
          docType: art.docType,
          status: art.status,
          privacy: art.privacy,
          contentJson: art.contentJson,
          citations: art.citations,
          wordCount: art.wordCount,
          updatedBy: userId,
        });
      }

      // 构建新人物映射索引（优先 UID 精确映射，旧包兜底唯一谱名）
      const insertedPersons = await db
        .select({
          id: person.id,
          displayName: person.displayName,
          extras: person.extras,
        })
        .from(person)
        .where(eq(person.projectId, createdProject.id));

      const uidToNewPersonId = new Map<string, string>();
      const nameToNewPersonId = new Map<string, string | null>();
      for (const p of insertedPersons) {
        const prov = extractGedcomProvenance(
          p.extras as Record<string, unknown> | null | undefined,
        );
        if (prov?.uid) {
          uidToNewPersonId.set(prov.uid, p.id);
        }
        const trimmedName = p.displayName.trim();
        if (trimmedName) {
          if (!nameToNewPersonId.has(trimmedName)) {
            nameToNewPersonId.set(trimmedName, p.id);
          } else {
            // 同名多人时标记为 null，绝不误绑他人肖像
            nameToNewPersonId.set(trimmedName, null);
          }
        }
      }

      const normalizedLayout = extractFamilyLayoutConfig(undefined);
      const projectRecord: ProjectRecord = {
        ...createdProject,
        myRole: "owner",
        myBoundPerson: null,
        suggestedBindPerson: null,
        latestBookCover: {
          bookName: createdProject.name,
          hallName: createdProject.hallName ?? "",
          compilationDate: "",
          layoutConfig: composeBookLayoutConfig(
            normalizedLayout,
            {},
            1,
          ) as unknown as Record<string, unknown>,
        },
      };

      return {
        project: projectRecord,
        personCount,
        relationCount,
        eventCount,
        uidToNewPersonId,
        nameToNewPersonId,
      };
    });

    // 阶段 3：逐张流式上传媒体至对象存储（脱离数据库事务，保持 O(1) 内存）
    const uploadedByZipPath = new Map<
      string,
      {
        fileName: string;
        objectKey: string;
        meta: ValidatedMediaEntry;
      }
    >();

    for (const [zipPath, meta] of validatedMediaByZipPath.entries()) {
      const bytes = await zipReader.readEntry(zipPath);
      if (!bytes) continue;
      const fileName = `${randomUUID()}.${meta.ext}`;
      const objectKey = buildMediaObjectKey(
        "projects",
        tx1Result.project.id,
        fileName,
      );
      await storage.putObject(objectKey, bytes, meta.mimeType);
      uploadedObjectKeys.push(objectKey);
      uploadedByZipPath.set(zipPath, { fileName, objectKey, meta });
    }

    // 阶段 4：短事务回绑人物肖像 avatarKey 与相册 media_asset 记录
    let portraitsRestored = 0;
    let galleryRestored = 0;

    if (uploadedByZipPath.size > 0) {
      await withTenantTransaction({ userId }, async (db) => {
        const tx: ProjectActionTx = {
          db,
          userId,
          projectId: tx1Result.project.id,
          role: "owner",
          isOwner: true,
        };
        const assetIdByZipPath = new Map<string, string>();

        for (const item of manifest.media) {
          if (item.status === "missing") continue;
          const uploaded = uploadedByZipPath.get(item.zipPath);
          if (!uploaded) continue;

          let assetId = assetIdByZipPath.get(item.zipPath);
          if (!assetId) {
            const { asset } = await upsertImageMediaAssetInTx(tx, {
              namespace: "projects",
              objectKey: uploaded.objectKey,
              mimeType: uploaded.meta.mimeType,
              sizeBytes: uploaded.meta.sizeBytes,
              sha256: uploaded.meta.sha256,
              title:
                item.title ??
                (item.kind === "portrait" && item.personName
                  ? `${item.personName} 肖像`
                  : null),
            });
            assetId = asset.id;
            assetIdByZipPath.set(item.zipPath, assetId);
            if (item.kind === "gallery") {
              galleryRestored += 1;
            }
          }

          if (item.kind === "portrait") {
            const matchedPersonId =
              (item.personUid
                ? tx1Result.uidToNewPersonId.get(item.personUid)
                : undefined) ??
              (item.personId
                ? tx1Result.uidToNewPersonId.get(item.personId)
                : undefined) ??
              (item.personName
                ? (tx1Result.nameToNewPersonId.get(item.personName.trim()) ??
                  undefined)
                : undefined);

            if (matchedPersonId) {
              await db
                .update(person)
                .set({ avatarAssetId: assetId })
                .where(
                  and(
                    eq(person.id, matchedPersonId),
                    eq(person.projectId, tx1Result.project.id),
                  ),
                );
              portraitsRestored += 1;
            } else {
              warnings.push(
                `人物肖像未能唯一匹配目标族人，已保存在相册库中：${item.personName || item.zipPath}`,
              );
            }
          }
        }
      });
    }

    return {
      project: tx1Result.project,
      stats: {
        lineageCount: preparedLineages.length,
        personCount: tx1Result.personCount,
        relationCount: tx1Result.relationCount,
        eventCount: tx1Result.eventCount,
        articleCount: preparedArticles.length,
        portraitsRestored,
        galleryRestored,
      },
      warnings,
    };
  } catch (err) {
    if (uploadedObjectKeys.length > 0) {
      await storage.deleteObjects(uploadedObjectKeys).catch(() => {});
    }
    throw err;
  } finally {
    activeRestoreUsers.delete(userId);
  }
}
