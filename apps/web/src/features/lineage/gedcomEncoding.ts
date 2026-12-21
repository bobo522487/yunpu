export type GedcomEncodingChoice =
  | 'auto'
  | 'utf-8'
  | 'gb18030'
  | 'utf-16le'
  | 'utf-16be';

export type ResolvedGedcomEncoding =
  | 'utf-8'
  | 'gb18030'
  | 'utf-16le'
  | 'utf-16be';

export interface DecodedGedcomFile {
  text: string;
  encoding: ResolvedGedcomEncoding;
  detectionReason: string;
  replacementCharCount: number;
}

export const GEDCOM_ENCODING_OPTIONS: ReadonlyArray<{
  value: GedcomEncodingChoice;
  label: string;
}> = [
  { value: 'auto', label: '自动探测' },
  { value: 'utf-8', label: 'UTF-8' },
  { value: 'gb18030', label: 'GB18030 / GBK' },
  { value: 'utf-16le', label: 'UTF-16 LE' },
  { value: 'utf-16be', label: 'UTF-16 BE' },
];

function countReplacementChars(text: string): number {
  let count = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (text.charCodeAt(i) === 0xfffd) count += 1;
  }
  return count;
}

function peekAsciiCharHeader(bytes: Uint8Array): string | null {
  const headLen = Math.min(bytes.length, 4096);
  let ascii = '';
  for (let i = 0; i < headLen; i += 1) {
    const b = bytes[i]!;
    ascii += b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : b === 0x0a || b === 0x0d ? '\n' : ' ';
  }
  const match = ascii.match(/^\s*1\s+CHAR\s+([A-Za-z0-9_-]+)/im);
  return match?.[1]?.toUpperCase() ?? null;
}

function decodeWithLabel(
  bytes: Uint8Array,
  encoding: ResolvedGedcomEncoding,
  fatal = false,
): string {
  const decoder = new TextDecoder(encoding, { fatal });
  return decoder.decode(bytes);
}

/**
 * 将 .ged 文件原始字节按 BOM → HEAD.CHAR → 启发式顺序自动探测并解码，
 * 也支持用户在预检界面手动指定编码重新解码（ADR-0144）。
 */
export function decodeGedcomBytes(
  buffer: ArrayBuffer,
  choice: GedcomEncodingChoice = 'auto',
): DecodedGedcomFile {
  const bytes = new Uint8Array(buffer);

  if (choice !== 'auto') {
    const text = decodeWithLabel(bytes, choice, false);
    return {
      text,
      encoding: choice,
      detectionReason: `手动指定编码：${choice.toUpperCase()}`,
      replacementCharCount: countReplacementChars(text),
    };
  }

  // 1. BOM 探测
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xef &&
    bytes[1] === 0xbb &&
    bytes[2] === 0xbf
  ) {
    const text = decodeWithLabel(bytes, 'utf-8', false);
    return {
      text,
      encoding: 'utf-8',
      detectionReason: '检测到 UTF-8 BOM',
      replacementCharCount: countReplacementChars(text),
    };
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    const text = decodeWithLabel(bytes, 'utf-16le', false);
    return {
      text,
      encoding: 'utf-16le',
      detectionReason: '检测到 UTF-16 LE BOM',
      replacementCharCount: countReplacementChars(text),
    };
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    const text = decodeWithLabel(bytes, 'utf-16be', false);
    return {
      text,
      encoding: 'utf-16be',
      detectionReason: '检测到 UTF-16 BE BOM',
      replacementCharCount: countReplacementChars(text),
    };
  }

  // 2. 无 BOM 时探测 UTF-16 特征（大量偶/奇位 0x00 字节）
  const sampleLen = Math.min(bytes.length, 512);
  let evenNulls = 0;
  let oddNulls = 0;
  for (let i = 0; i < sampleLen; i += 1) {
    if (bytes[i] === 0) {
      if (i % 2 === 0) evenNulls += 1;
      else oddNulls += 1;
    }
  }
  if (sampleLen >= 16 && oddNulls > sampleLen / 4 && evenNulls < sampleLen / 16) {
    const text = decodeWithLabel(bytes, 'utf-16le', false);
    return {
      text,
      encoding: 'utf-16le',
      detectionReason: '启发式识别为 UTF-16 LE',
      replacementCharCount: countReplacementChars(text),
    };
  }
  if (sampleLen >= 16 && evenNulls > sampleLen / 4 && oddNulls < sampleLen / 16) {
    const text = decodeWithLabel(bytes, 'utf-16be', false);
    return {
      text,
      encoding: 'utf-16be',
      detectionReason: '启发式识别为 UTF-16 BE',
      replacementCharCount: countReplacementChars(text),
    };
  }

  // 3. 结合 HEAD.CHAR 与严格 UTF-8 校验，失败时回退 GB18030
  const declaredChar = peekAsciiCharHeader(bytes);
  try {
    const strictUtf8 = decodeWithLabel(bytes, 'utf-8', true);
    return {
      text: strictUtf8,
      encoding: 'utf-8',
      detectionReason:
        declaredChar && declaredChar !== 'UTF-8'
          ? `文件声明 ${declaredChar}，但字节流符合严格 UTF-8，已按 UTF-8 解码`
          : '自动识别为 UTF-8',
      replacementCharCount: 0,
    };
  } catch {
    const gbText = decodeWithLabel(bytes, 'gb18030', false);
    return {
      text: gbText,
      encoding: 'gb18030',
      detectionReason: declaredChar
        ? `文件声明 ${declaredChar} 且非有效 UTF-8，已自动按 GB18030 (GBK) 解码`
        : '非有效 UTF-8 字节流，已自动按 GB18030 (GBK) 解码',
      replacementCharCount: countReplacementChars(gbText),
    };
  }
}
