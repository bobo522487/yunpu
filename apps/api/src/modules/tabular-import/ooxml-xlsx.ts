import { inflateRawSync } from "node:zlib";

/**
 * 零依赖 OOXML (.xlsx) 读取与标准模板生成深模块（ADR-0243）。
 *
 * 读取路径：ZIP EOCD -> Central Directory -> Local Header (STORE/DEFLATE) ->
 *   xl/sharedStrings.xml + xl/worksheets/sheet1.xml -> string[][]。
 * 写入路径：纯同步 STORE ZIP 封装最小合法 OOXML 工作簿（单 Sheet「人物表」）。
 */

const EOCD_SIG = 0x06054b50;
const CD_SIG = 0x02014b50;
const LFH_SIG = 0x04034b50;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    const byte = data[i] ?? 0;
    crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function readU16(buf: Uint8Array, offset: number): number {
  return (buf[offset] ?? 0) | ((buf[offset + 1] ?? 0) << 8);
}

function readU32(buf: Uint8Array, offset: number): number {
  return (
    ((buf[offset] ?? 0) |
      ((buf[offset + 1] ?? 0) << 8) |
      ((buf[offset + 2] ?? 0) << 16) |
      ((buf[offset + 3] ?? 0) << 24)) >>>
    0
  );
}

function writeU16(buf: Uint8Array, offset: number, val: number): void {
  buf[offset] = val & 0xff;
  buf[offset + 1] = (val >>> 8) & 0xff;
}

function writeU32(buf: Uint8Array, offset: number, val: number): void {
  buf[offset] = val & 0xff;
  buf[offset + 1] = (val >>> 8) & 0xff;
  buf[offset + 2] = (val >>> 16) & 0xff;
  buf[offset + 3] = (val >>> 24) & 0xff;
}

function extractZipEntries(buf: Uint8Array): Map<string, Uint8Array> {
  const minSearch = Math.max(0, buf.length - 65557);
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= minSearch; i--) {
    if (readU32(buf, i) === EOCD_SIG) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error("无效的 Excel (.xlsx) 文件：缺少 ZIP 目录尾记录");
  }

  const entryCount = readU16(buf, eocdOffset + 10);
  const cdOffset = readU32(buf, eocdOffset + 16);
  const entries = new Map<string, Uint8Array>();
  const decoder = new TextDecoder("utf-8");

  let pos = cdOffset;
  for (let i = 0; i < entryCount; i++) {
    if (pos + 46 > buf.length || readU32(buf, pos) !== CD_SIG) {
      throw new Error("无效的 Excel (.xlsx) 文件：ZIP 目录项损坏");
    }
    const method = readU16(buf, pos + 10);
    const compSize = readU32(buf, pos + 20);
    const nameLen = readU16(buf, pos + 28);
    const extraLen = readU16(buf, pos + 30);
    const commentLen = readU16(buf, pos + 32);
    const lfhOffset = readU32(buf, pos + 42);
    const name = decoder.decode(buf.subarray(pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith("/")) continue;
    if (lfhOffset + 30 > buf.length || readU32(buf, lfhOffset) !== LFH_SIG) {
      continue;
    }
    const lfhNameLen = readU16(buf, lfhOffset + 26);
    const lfhExtraLen = readU16(buf, lfhOffset + 28);
    const dataStart = lfhOffset + 30 + lfhNameLen + lfhExtraLen;
    const rawSlice = buf.subarray(dataStart, dataStart + compSize);

    if (method === 0) {
      entries.set(name, rawSlice);
    } else if (method === 8) {
      entries.set(name, new Uint8Array(inflateRawSync(rawSlice)));
    }
  }
  return entries;
}

function unescapeXml(input: string): string {
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_m, dec: string) =>
      String.fromCodePoint(Number.parseInt(dec, 10)),
    )
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function escapeXml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function columnLettersToIndex(letters: string): number {
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    const code = letters.charCodeAt(i);
    if (code >= 65 && code <= 90) {
      idx = idx * 26 + (code - 64);
    }
  }
  return Math.max(0, idx - 1);
}

function indexToColumnLetters(index: number): string {
  let n = index + 1;
  let result = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

function parseSharedStrings(xml: string): string[] {
  const strings: string[] = [];
  const siRegex = /<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g;
  let siMatch = siRegex.exec(xml);
  while (siMatch !== null) {
    const body = siMatch[1] ?? "";
    const parts: string[] = [];
    const tRegex = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
    let tMatch = tRegex.exec(body);
    while (tMatch !== null) {
      parts.push(unescapeXml(tMatch[1] ?? ""));
      tMatch = tRegex.exec(body);
    }
    strings.push(parts.join(""));
    siMatch = siRegex.exec(xml);
  }
  return strings;
}

function resolveFirstSheetPath(entries: Map<string, Uint8Array>): string {
  if (entries.has("xl/worksheets/sheet1.xml")) {
    return "xl/worksheets/sheet1.xml";
  }
  const decoder = new TextDecoder("utf-8");
  const workbookBytes = entries.get("xl/workbook.xml");
  const relsBytes = entries.get("xl/_rels/workbook.xml.rels");
  if (workbookBytes && relsBytes) {
    const wbXml = decoder.decode(workbookBytes);
    const relsXml = decoder.decode(relsBytes);
    const sheetMatch = /<sheet\b[^>]*r:id="([^"]+)"/.exec(wbXml);
    const relId = sheetMatch?.[1];
    if (relId) {
      const relRegex = new RegExp(
        `<Relationship\\b[^>]*Id="${relId}"[^>]*Target="([^"]+)"`,
      );
      const relMatch = relRegex.exec(relsXml);
      const target = relMatch?.[1]?.replace(/^\/+/, "");
      if (target) {
        const full = target.startsWith("xl/") ? target : `xl/${target}`;
        if (entries.has(full)) return full;
      }
    }
  }
  for (const key of entries.keys()) {
    if (key.startsWith("xl/worksheets/sheet") && key.endsWith(".xml")) {
      return key;
    }
  }
  throw new Error("Excel 文件中未找到可读取的工作表");
}

function parseWorksheetRows(xml: string, sharedStrings: string[]): string[][] {
  const rows: string[][] = [];
  const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rowMatch = rowRegex.exec(xml);

  while (rowMatch !== null) {
    const rowBody = rowMatch[1] ?? "";
    const rowCells: string[] = [];
    const cellRegex = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cellMatch = cellRegex.exec(rowBody);
    let fallbackCol = 0;

    while (cellMatch !== null) {
      const attrs = cellMatch[1] ?? "";
      const body = cellMatch[2] ?? "";
      const refMatch = /\br="([A-Z]+)\d+"/.exec(attrs);
      const colIdx = refMatch?.[1]
        ? columnLettersToIndex(refMatch[1])
        : fallbackCol;
      fallbackCol = colIdx + 1;

      const typeMatch = /\bt="([^"]+)"/.exec(attrs);
      const cellType = typeMatch?.[1] ?? "";

      let value = "";
      if (cellType === "s") {
        const vMatch = /<v>([\s\S]*?)<\/v>/.exec(body);
        const idx = vMatch?.[1] ? Number.parseInt(vMatch[1].trim(), 10) : -1;
        value = idx >= 0 ? (sharedStrings[idx] ?? "") : "";
      } else if (cellType === "inlineStr") {
        const parts: string[] = [];
        const tRegex = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
        let tMatch = tRegex.exec(body);
        while (tMatch !== null) {
          parts.push(unescapeXml(tMatch[1] ?? ""));
          tMatch = tRegex.exec(body);
        }
        value = parts.join("");
      } else if (cellType === "str" || cellType === "b" || cellType === "") {
        const vMatch = /<v>([\s\S]*?)<\/v>/.exec(body);
        value = vMatch?.[1] ? unescapeXml(vMatch[1]) : "";
      }

      while (rowCells.length <= colIdx) {
        rowCells.push("");
      }
      rowCells[colIdx] = value;
      cellMatch = cellRegex.exec(rowBody);
    }

    rows.push(rowCells);
    rowMatch = rowRegex.exec(xml);
  }

  return rows;
}

/**
 * 解析 `.xlsx` 二进制缓冲区，返回首个工作表的二维字符串数组。
 */
export function parseXlsxBuffer(buf: Uint8Array): string[][] {
  const entries = extractZipEntries(buf);
  const decoder = new TextDecoder("utf-8");
  const sharedBytes = entries.get("xl/sharedStrings.xml");
  const sharedStrings = sharedBytes
    ? parseSharedStrings(decoder.decode(sharedBytes))
    : [];
  const sheetPath = resolveFirstSheetPath(entries);
  const sheetBytes = entries.get(sheetPath);
  if (!sheetBytes) {
    throw new Error("无法读取 Excel 工作表内容");
  }
  return parseWorksheetRows(decoder.decode(sheetBytes), sharedStrings);
}

// ---- 零依赖标准 `.xlsx` 模板生成器 ----

function buildSyncStoreZip(
  files: ReadonlyArray<{ path: string; content: Uint8Array }>,
): Uint8Array {
  const encoder = new TextEncoder();
  const localChunks: Uint8Array[] = [];
  const cdChunks: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.path);
    const data = file.content;
    const checksum = crc32(data);

    const lfh = new Uint8Array(30 + nameBytes.length);
    writeU32(lfh, 0, LFH_SIG);
    writeU16(lfh, 4, 20);
    writeU16(lfh, 6, 0x0800); // UTF-8
    writeU16(lfh, 8, 0); // STORE
    writeU16(lfh, 10, 0);
    writeU16(lfh, 12, 0);
    writeU32(lfh, 14, checksum);
    writeU32(lfh, 18, data.length);
    writeU32(lfh, 22, data.length);
    writeU16(lfh, 26, nameBytes.length);
    writeU16(lfh, 28, 0);
    lfh.set(nameBytes, 30);

    localChunks.push(lfh, data);

    const cd = new Uint8Array(46 + nameBytes.length);
    writeU32(cd, 0, CD_SIG);
    writeU16(cd, 4, 20);
    writeU16(cd, 6, 20);
    writeU16(cd, 8, 0x0800);
    writeU16(cd, 10, 0);
    writeU16(cd, 12, 0);
    writeU16(cd, 14, 0);
    writeU32(cd, 16, checksum);
    writeU32(cd, 20, data.length);
    writeU32(cd, 24, data.length);
    writeU16(cd, 28, nameBytes.length);
    writeU16(cd, 30, 0);
    writeU16(cd, 32, 0);
    writeU16(cd, 34, 0);
    writeU16(cd, 36, 0);
    writeU32(cd, 38, 0);
    writeU32(cd, 42, offset);
    cd.set(nameBytes, 46);
    cdChunks.push(cd);

    offset += lfh.length + data.length;
  }

  const cdSize = cdChunks.reduce((acc, c) => acc + c.length, 0);
  const eocd = new Uint8Array(22);
  writeU32(eocd, 0, EOCD_SIG);
  writeU16(eocd, 4, 0);
  writeU16(eocd, 6, 0);
  writeU16(eocd, 8, files.length);
  writeU16(eocd, 10, files.length);
  writeU32(eocd, 12, cdSize);
  writeU32(eocd, 16, offset);
  writeU16(eocd, 20, 0);

  const totalLen = offset + cdSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let cursor = 0;
  for (const chunk of [...localChunks, ...cdChunks, eocd]) {
    out.set(chunk, cursor);
    cursor += chunk.length;
  }
  return out;
}

export const EXCEL_TEMPLATE_HEADERS = [
  "编号",
  "姓名",
  "性别",
  "世代",
  "字辈",
  "字/号",
  "出生日期",
  "卒年/在世",
  "父亲(编号或姓名)",
  "母亲(编号或姓名)",
  "配偶(编号或姓名)",
  "生平/备注",
] as const;

export const EXCEL_TEMPLATE_SAMPLE_ROWS: ReadonlyArray<readonly string[]> = [
  [
    "1",
    "陈文祥",
    "男",
    "1",
    "文",
    "字景明",
    "1928-03-12",
    "2005",
    "",
    "",
    "2",
    "始迁祖长房，示例行（导入前可删改）",
  ],
  [
    "2",
    "林秀英",
    "女",
    "1",
    "",
    "",
    "1930-07-08",
    "2012",
    "",
    "",
    "1",
    "陈文祥配室",
  ],
  [
    "3",
    "陈大明",
    "男",
    "2",
    "大",
    "",
    "1956-10-01",
    "在世",
    "1",
    "2",
    "",
    "长子，现居贵州遵义",
  ],
];

/**
 * 构建包含标准中文表头与 3 行示例数据的单 Sheet `.xlsx` 工作簿。
 */
export function buildXlsxFromRows(
  rows: ReadonlyArray<readonly string[]>,
  sheetName = "人物表",
): Uint8Array {
  const encoder = new TextEncoder();

  const sheetRowsXml = rows
    .map((cells, rIdx) => {
      const rowNum = rIdx + 1;
      const cellsXml = cells
        .map((cell, cIdx) => {
          const ref = `${indexToColumnLetters(cIdx)}${rowNum}`;
          const styleAttr = rIdx === 0 ? ' s="1"' : "";
          return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t>${escapeXml(cell)}</t></is></c>`;
        })
        .join("");
      return `<row r="${rowNum}">${cellsXml}</row>`;
    })
    .join("");

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="${escapeXml(sheetName)}" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`;

  const wbRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><name val="Microsoft YaHei"/></font>
    <font><b/><sz val="11"/><name val="Microsoft YaHei"/></font>
  </fonts>
  <fills count="2">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF5EFE6"/></patternFill></fill>
  </fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="2">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="1" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
  </cellXfs>
</styleSheet>`;

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${sheetRowsXml}</sheetData>
</worksheet>`;

  return buildSyncStoreZip([
    { path: "[Content_Types].xml", content: encoder.encode(contentTypesXml) },
    { path: "_rels/.rels", content: encoder.encode(rootRelsXml) },
    { path: "xl/workbook.xml", content: encoder.encode(workbookXml) },
    { path: "xl/_rels/workbook.xml.rels", content: encoder.encode(wbRelsXml) },
    { path: "xl/styles.xml", content: encoder.encode(stylesXml) },
    { path: "xl/worksheets/sheet1.xml", content: encoder.encode(sheetXml) },
  ]);
}

export function buildExcelTemplateBuffer(): Uint8Array {
  return buildXlsxFromRows([
    EXCEL_TEMPLATE_HEADERS,
    ...EXCEL_TEMPLATE_SAMPLE_ROWS,
  ]);
}
