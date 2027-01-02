import { createHash } from "node:crypto";

export interface ArchiveLineageSnapshot {
  id: string;
  name: string;
  filePath: string;
  personCount: number;
  gedcomText: string;
}

export interface ArchiveArticleSnapshot {
  id: string;
  title: string;
  filePath: string;
  markdown: string;
}

export interface ArchiveMediaRef {
  kind: "portrait" | "gallery";
  objectKey: string;
  zipPath: string;
  personId?: string;
  personName?: string;
  assetId?: string;
  title?: string | null;
}

export interface ArchiveProjectSnapshot {
  projectId: string;
  projectName: string;
  surname: string | null;
  hallName: string | null;
  lineages: ArchiveLineageSnapshot[];
  articles: ArchiveArticleSnapshot[];
  mediaRefs: ArchiveMediaRef[];
}

export function sanitizeArchiveSegment(
  raw: string | null | undefined,
  fallback: string,
): string {
  const cleaned = (raw ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[/\\:*?"<>|]/g, "_")
    .slice(0, 64);
  return cleaned || fallback;
}

export function resolveFileExtension(
  keyOrMime: string | null | undefined,
  fallback = "jpg",
): string {
  const raw = (keyOrMime ?? "").toLowerCase();
  if (raw.includes("png") || raw.endsWith(".png")) return "png";
  if (raw.includes("webp") || raw.endsWith(".webp")) return "webp";
  if (raw.includes("gif") || raw.endsWith(".gif")) return "gif";
  if (raw.includes("jpeg") || raw.endsWith(".jpeg") || raw.endsWith(".jpg")) {
    return "jpg";
  }
  const match = raw.match(/\.([a-z0-9]{2,5})$/);
  return match?.[1] ?? fallback;
}

/**
 * 将 TipTap JSONContent 转换为纯文本可读的 Markdown，确保脱离平台后长期可读。
 */
export function tiptapJsonToMarkdown(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  const rec = node as Record<string, unknown>;
  const type = typeof rec.type === "string" ? rec.type : "";
  const children = Array.isArray(rec.content) ? rec.content : [];
  const renderChildren = () => children.map(tiptapJsonToMarkdown).join("");

  switch (type) {
    case "doc":
      return children
        .map(tiptapJsonToMarkdown)
        .filter((part) => part.trim().length > 0)
        .join("\n\n");
    case "heading": {
      const attrs = (rec.attrs ?? {}) as Record<string, unknown>;
      const level =
        typeof attrs.level === "number"
          ? Math.min(6, Math.max(1, attrs.level))
          : 2;
      return `${"#".repeat(level)} ${renderChildren().trim()}`;
    }
    case "paragraph":
      return renderChildren().trim();
    case "blockquote":
      return renderChildren()
        .split("\n")
        .map((line) => `> ${line}`)
        .join("\n");
    case "bulletList":
      return children
        .map((item) => `- ${tiptapJsonToMarkdown(item).trim()}`)
        .join("\n");
    case "orderedList":
      return children
        .map((item, idx) => `${idx + 1}. ${tiptapJsonToMarkdown(item).trim()}`)
        .join("\n");
    case "listItem":
      return children.map(tiptapJsonToMarkdown).join("\n");
    case "hardBreak":
      return "\n";
    case "horizontalRule":
      return "---";
    case "text":
      return typeof rec.text === "string" ? rec.text : "";
    default:
      return renderChildren();
  }
}

export function buildArticleMarkdown(item: {
  title: string;
  subtitle: string;
  author: string;
  updatedAt: Date;
  contentJson: unknown;
}): string {
  const lines: string[] = [`# ${item.title || "未命名谱文"}`];
  if (item.subtitle.trim()) {
    lines.push(`> ${item.subtitle.trim()}`);
  }
  const meta: string[] = [];
  if (item.author.trim()) meta.push(`作者：${item.author.trim()}`);
  meta.push(`更新时间：${item.updatedAt.toISOString().slice(0, 10)}`);
  lines.push(meta.join(" · "));
  lines.push("");
  const body = tiptapJsonToMarkdown(item.contentJson).trim();
  if (body) {
    lines.push(body);
  }
  return `${lines.join("\n")}\n`;
}

export function buildReadmeText(
  snapshot: ArchiveProjectSnapshot,
  exportedAt: Date,
): string {
  const dateStr = exportedAt.toISOString().replace("T", " ").slice(0, 19);
  const portraitCount = snapshot.mediaRefs.filter(
    (m) => m.kind === "portrait",
  ).length;
  const galleryCount = snapshot.mediaRefs.filter(
    (m) => m.kind === "gallery",
  ).length;
  const totalPersons = snapshot.lineages.reduce(
    (sum, item) => sum + item.personCount,
    0,
  );

  return [
    `《${snapshot.projectName}》家族传世归档包`,
    `============================================================`,
    `导出时间：${dateStr} UTC`,
    `姓氏：${snapshot.surname || "未填写"}`,
    `堂号：${snapshot.hallName || "未填写"}`,
    `支系数：${snapshot.lineages.length} 个（共 ${totalPersons} 位族人）`,
    `谱文数：${snapshot.articles.length} 篇`,
    `影像数：${portraitCount} 张人物一寸肖像，${galleryCount} 张相册原图`,
    ``,
    `目录说明`,
    `--------`,
    `- README.txt           本说明文件`,
    `- manifest.json        机器可读的完整索引与逐文件 SHA-256 校验和（可用于离线核验完整性）`,
    `- lineage/             国际标准 GEDCOM 7.0 世系文件（.ged），可用任何主流族谱软件或纯文本编辑器打开`,
    `- articles/            全部谱文与序跋的纯文本 Markdown 文件（.md）`,
    `- media/portraits/     人物 5:7 一寸肖像原图`,
    `- media/gallery/       家族相册原图`,
    ``,
    `长期保存建议`,
    `------------`,
    `建议将本压缩包同时保存在本地硬盘、移动固态硬盘及家人云盘中，以便世代传承。`,
    ``,
  ].join("\n");
}

export interface ArchiveFileChecksum {
  path: string;
  bytes: number;
  sha256: string;
}

/**
 * 计算归档条目的字节长度与 SHA-256（小写十六进制），用于 manifest.json 离线完整性核验（ADR-0241）。
 */
export function buildArchiveFileChecksum(
  path: string,
  data: string | Uint8Array,
): ArchiveFileChecksum {
  const bytes = typeof data === "string" ? Buffer.from(data, "utf8") : data;
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  return {
    path,
    bytes: bytes.byteLength,
    sha256,
  };
}
