import type { JSONContent } from '@tiptap/core';
import { downloadBlob } from '../../../lib/browserFileActions';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function serializeMarksToMarkdown(text: string, marks?: JSONContent['marks']): string {
  if (!marks || marks.length === 0) return text;
  let result = text;
  for (const mark of marks) {
    if (mark.type === 'bold') result = `**${result}**`;
    else if (mark.type === 'italic') result = `*${result}*`;
    else if (mark.type === 'strike') result = `~~${result}~~`;
    else if (mark.type === 'code') result = `\`${result}\``;
    else if (mark.type === 'link' && mark.attrs?.href) result = `[${result}](${String(mark.attrs.href)})`;
  }
  return result;
}

function serializeInlineToMarkdown(nodes?: JSONContent[]): string {
  if (!nodes || nodes.length === 0) return '';
  return nodes
    .map((node) => {
      if (node.type === 'text') {
        return serializeMarksToMarkdown(node.text ?? '', node.marks);
      }
      if (node.type === 'hardBreak') return '  \n';
      if (node.type === 'personMention') {
        return String(node.attrs?.fallbackName || '族人');
      }
      if (node.type === 'inlineAnnotation') {
        const note = String(node.attrs?.noteText || '').trim();
        return note ? `（${note}）` : '';
      }
      return serializeInlineToMarkdown(node.content);
    })
    .join('');
}

function serializeBlockToMarkdown(node: JSONContent, listPrefix = ''): string {
  switch (node.type) {
    case 'heading': {
      const level = Math.min(6, Math.max(1, Number(node.attrs?.level ?? 2)));
      return `${'#'.repeat(level)} ${serializeInlineToMarkdown(node.content).trim()}`;
    }
    case 'paragraph': {
      return serializeInlineToMarkdown(node.content);
    }
    case 'blockquote': {
      const inner = (node.content ?? [])
        .map((child) => serializeBlockToMarkdown(child))
        .join('\n')
        .split('\n')
        .map((line) => `> ${line}`)
        .join('\n');
      return inner;
    }
    case 'bulletList': {
      return (node.content ?? [])
        .map((li) => serializeBlockToMarkdown(li, '- '))
        .join('\n');
    }
    case 'orderedList': {
      return (node.content ?? [])
        .map((li, idx) => serializeBlockToMarkdown(li, `${idx + 1}. `))
        .join('\n');
    }
    case 'listItem': {
      const lines = (node.content ?? []).map((child) =>
        serializeBlockToMarkdown(child),
      );
      return `${listPrefix}${lines.join('\n  ')}`;
    }
    case 'codeBlock': {
      const codeText = serializeInlineToMarkdown(node.content);
      return `\`\`\`\n${codeText}\n\`\`\``;
    }
    case 'taskList': {
      return (node.content ?? [])
        .map((ti) => serializeBlockToMarkdown(ti))
        .join('\n');
    }
    case 'taskItem': {
      const mark = node.attrs?.checked ? '[x]' : '[ ]';
      const lines = (node.content ?? []).map((child) =>
        serializeBlockToMarkdown(child),
      );
      return `- ${mark} ${lines.join('\n  ')}`;
    }
    case 'horizontalRule':
      return '---';
    case 'imagePlus':
    case 'figureImage':
    case 'image': {
      const alt = String(node.attrs?.caption || node.attrs?.alt || '谱文插图');
      const src = String(node.attrs?.src || '');
      return src ? `![${alt}](${src})` : '';
    }
    case 'table': {
      const rows = (node.content ?? []).map((row) =>
        (row.content ?? []).map((cell) =>
          (cell.content ?? [])
            .map((c) => serializeInlineToMarkdown(c.content))
            .join(' ')
            .replace(/\|/g, '\\|')
            .trim(),
        ),
      );
      if (rows.length === 0) return '';
      const colCount = Math.max(...rows.map((r) => r.length), 1);
      const pad = (r: string[]) =>
        Array.from({ length: colCount }, (_, i) => r[i] ?? '');
      const header = `| ${pad(rows[0]).join(' | ')} |`;
      const sep = `| ${Array.from({ length: colCount }, () => '---').join(' | ')} |`;
      const body = rows.slice(1).map((r) => `| ${pad(r).join(' | ')} |`);
      return [header, sep, ...body].join('\n');
    }
    default:
      return (node.content ?? [])
        .map((child) => serializeBlockToMarkdown(child))
        .filter(Boolean)
        .join('\n\n');
  }
}

export function serializeArticleToMarkdown(params: {
  title: string;
  subtitle?: string;
  author?: string;
  contentJson?: JSONContent | null;
}): string {
  const sections: string[] = [];
  const cleanTitle = params.title.trim() || '未命名谱文';
  sections.push(`# ${cleanTitle}`);

  const metaParts = [params.subtitle?.trim(), params.author?.trim()].filter(Boolean);
  if (metaParts.length > 0) {
    sections.push(`> ${metaParts.join(' · ')}`);
  }

  const body = (params.contentJson?.content ?? [])
    .map((node) => serializeBlockToMarkdown(node))
    .filter((block) => block.trim().length > 0)
    .join('\n\n');
  if (body) {
    sections.push(body);
  }
  return `${sections.join('\n\n')}\n`;
}

export function buildStandaloneArticleHtml(params: {
  title: string;
  subtitle?: string;
  author?: string;
  bodyHtml: string;
}): string {
  const cleanTitle = escapeHtml(params.title.trim() || '未命名谱文');
  const metaParts = [params.subtitle?.trim(), params.author?.trim()]
    .filter((item): item is string => Boolean(item))
    .map(escapeHtml);
  const metaHtml =
    metaParts.length > 0
      ? `<p class="article-meta">${metaParts.join(' · ')}</p>`
      : '';

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${cleanTitle}</title>
  <style>
    body { margin: 0; padding: 48px 24px 80px; background: #ffffff; color: #1f293a; font-family: "Noto Serif SC", "Songti SC", Georgia, serif; line-height: 1.75; }
    main { max-width: 772px; margin: 0 auto; }
    h1.article-title { font-size: 30px; line-height: 1.3; margin: 0 0 8px; color: #101015; }
    p.article-meta { font-size: 13px; color: #64748b; margin: 0 0 28px; }
    h1, h2, h3 { color: #101015; font-family: "Noto Sans SC", "PingFang SC", sans-serif; }
    blockquote { margin: 16px 0; padding: 4px 16px; border-left: 3px solid #cbd5e1; color: #475569; }
    table { width: 100%; border-collapse: collapse; margin: 16px 0; }
    th, td { border: 1px solid #e2e8f0; padding: 8px 10px; text-align: left; }
    img { max-width: 100%; height: auto; }
  </style>
</head>
<body>
  <main>
    <h1 class="article-title">${cleanTitle}</h1>
    ${metaHtml}
    ${params.bodyHtml}
  </main>
</body>
</html>
`;
}

function sanitizeFileName(name: string): string {
  const cleaned = name.trim().replace(/[\\/:*?"<>|]/g, '_');
  return cleaned || '未命名谱文';
}

export function downloadArticleMarkdown(params: {
  title: string;
  subtitle?: string;
  author?: string;
  contentJson?: JSONContent | null;
}): void {
  const md = serializeArticleToMarkdown(params);
  downloadBlob(
    new Blob([md], { type: 'text/markdown;charset=utf-8' }),
    `${sanitizeFileName(params.title)}.md`,
  );
}

export function downloadArticleHtml(params: {
  title: string;
  subtitle?: string;
  author?: string;
  bodyHtml: string;
}): void {
  const html = buildStandaloneArticleHtml(params);
  downloadBlob(
    new Blob([html], { type: 'text/html;charset=utf-8' }),
    `${sanitizeFileName(params.title)}.html`,
  );
}
