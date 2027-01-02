import { createHash } from "node:crypto";

export interface ArchiveLineageSnapshot {
  id: string;
  name: string;
  filePath: string;
  personCount: number;
  gedcomText: string;
}

export interface ArchiveArticleRawPayload {
  schemaVersion: 1;
  title: string;
  subtitle: string;
  author: string;
  docType: string;
  status: string;
  privacy: string;
  seq: number;
  citations: unknown[];
  wordCount: number;
  contentJson: unknown;
}

export interface ArchiveArticleSnapshot {
  id: string;
  title: string;
  filePath: string;
  rawJsonPath?: string;
  markdown: string;
  rawJson?: string;
}

export interface ArchiveMediaRef {
  kind: "portrait" | "gallery";
  objectKey: string;
  zipPath: string;
  personId?: string;
  personUid?: string;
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

export function resolveMimeTypeFromExtension(ext: string): string {
  switch (ext.toLowerCase()) {
    case "png":
      return "image/png";
    case "webp":
      return "image/webp";
    case "gif":
      return "image/gif";
    default:
      return "image/jpeg";
  }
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

/**
 * 将历史 v1 归档包中的纯文本 Markdown 谱文降级还原为 TipTap JSON（ADR-0246）。
 * 同时提取顶部 `# 标题`、`> 副标题` 与 `作者：... · 更新时间：...` 元数据头。
 */
export function parseArticleMarkdownFallback(markdown: string): {
  title: string;
  subtitle: string;
  author: string;
  contentJson: Record<string, unknown>;
  wordCount: number;
} {
  const normalized = markdown.replace(/\r\n/g, "\n").trim();
  const lines = normalized.split("\n");
  let idx = 0;
  let title = "";
  let subtitle = "";
  let author = "";

  const first = lines[idx]?.trim() ?? "";
  if (first.startsWith("# ")) {
    title = first.slice(2).trim();
    idx += 1;
  }
  const second = lines[idx]?.trim() ?? "";
  if (second.startsWith("> ")) {
    subtitle = second.slice(2).trim();
    idx += 1;
  }
  const metaLine = lines[idx]?.trim() ?? "";
  if (metaLine.includes("更新时间：") || metaLine.startsWith("作者：")) {
    const authorMatch = metaLine.match(/作者：([^·]+)/);
    if (authorMatch?.[1]) {
      author = authorMatch[1].trim();
    }
    idx += 1;
  }
  while (idx < lines.length && lines[idx]?.trim() === "") {
    idx += 1;
  }

  const bodyBlocks = lines
    .slice(idx)
    .join("\n")
    .split(/\n{2,}/);
  const content: Array<Record<string, unknown>> = [];

  for (const rawBlock of bodyBlocks) {
    const block = rawBlock.trim();
    if (!block) continue;

    if (/^-{3,}$/.test(block)) {
      content.push({ type: "horizontalRule" });
      continue;
    }

    const headingMatch = block.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch?.[1] && headingMatch[2]) {
      content.push({
        type: "heading",
        attrs: { level: headingMatch[1].length },
        content: [{ type: "text", text: headingMatch[2].trim() }],
      });
      continue;
    }

    const blockLines = block.split("\n");
    if (blockLines.every((l) => l.trim().startsWith(">"))) {
      const quoteText = blockLines
        .map((l) => l.trim().replace(/^>\s?/, ""))
        .join("\n");
      content.push({
        type: "blockquote",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: quoteText }],
          },
        ],
      });
      continue;
    }

    if (blockLines.every((l) => /^-\s+/.test(l.trim()))) {
      content.push({
        type: "bulletList",
        content: blockLines.map((l) => ({
          type: "listItem",
          content: [
            {
              type: "paragraph",
              content: [{ type: "text", text: l.trim().replace(/^-\s+/, "") }],
            },
          ],
        })),
      });
      continue;
    }

    if (blockLines.every((l) => /^\d+\.\s+/.test(l.trim()))) {
      content.push({
        type: "orderedList",
        content: blockLines.map((l) => ({
          type: "listItem",
          content: [
            {
              type: "paragraph",
              content: [
                { type: "text", text: l.trim().replace(/^\d+\.\s+/, "") },
              ],
            },
          ],
        })),
      });
      continue;
    }

    const paraContent: Array<Record<string, unknown>> = [];
    blockLines.forEach((line, lineIdx) => {
      if (lineIdx > 0) paraContent.push({ type: "hardBreak" });
      if (line.length > 0) paraContent.push({ type: "text", text: line });
    });
    content.push({
      type: "paragraph",
      content: paraContent.length > 0 ? paraContent : undefined,
    });
  }

  const contentJson = {
    type: "doc",
    content: content.length > 0 ? content : [{ type: "paragraph" }],
  };
  const plainBody = tiptapJsonToMarkdown(contentJson).replace(/\s+/g, "");
  return {
    title,
    subtitle,
    author,
    contentJson,
    wordCount: plainBody.length,
  };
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
  const hasRootGedzip = snapshot.lineages.length === 1;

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
    `- manifest.json        机器可读的完整索引与逐文件 SHA-256 校验和（可用于离线核验完整性与一键整族还原）`,
    ...(hasRootGedzip
      ? [
          `- gedcom.ged           单支系根目录 GEDCOM 7.0 入口（含标准 OBJE/FILE 肖像相对路径，改后缀 .gdz 即可按 GEDZIP 7.0 规范打开）`,
        ]
      : []),
    `- lineage/             国际标准 GEDCOM 7.0 世系文件（.ged），含 UID 溯源与 OBJE/FILE 肖像引用`,
    `- articles/            全部谱文与序跋的纯文本 Markdown 文件（.md），脱离平台后长期可读`,
    `- .yunpu/articles/     谱文无损富文本结构（.tiptap.json），供天天族谱一键整族还原时保持原排版`,
    `- media/portraits/     人物 5:7 一寸肖像原图`,
    `- media/gallery/       家族相册原图`,
    ``,
    `长期保存与恢复建议`,
    `------------------`,
    `1. 建议将本压缩包同时保存在本地硬盘、移动固态硬盘及家人云盘中，以便世代传承。`,
    `2. 在天天族谱「新建家族 → 从传世归档恢复」中直接上传本 .zip 即可一键还原为独立新家族。`,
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
