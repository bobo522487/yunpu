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
  "姓名",
  "性别",
  "父亲",
  "母亲",
  "配偶",
  "手机",
  "出生日期",
  "生地",
  "现居地",
  "逝世年份(在世留空)",
  "葬地",
  "学历",
  "学校",
  "专业",
  "单位",
  "职务",
  "头衔",
  "备注",
] as const;

const EXCEL_TEMPLATE_COL_WIDTHS = [
  12, 8, 12, 12, 12, 15, 14, 16, 16, 18, 16, 10, 18, 16, 20, 14, 14, 28,
] as const;

// 表头分区样式：1=核心关系与联络(暖米) 2=生卒与地域(浅青) 3=学业履历与备注(浅绿灰)
const EXCEL_TEMPLATE_HEADER_STYLES = [
  1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3,
] as const;

export const EXCEL_TEMPLATE_SAMPLE_ROWS: ReadonlyArray<readonly string[]> = [
  [
    "陈文祥",
    "男",
    "",
    "",
    "林秀英",
    "",
    "1928-03-12",
    "贵州桐梓",
    "贵州桐梓",
    "2005",
    "贵州桐梓毛台山",
    "",
    "",
    "",
    "",
    "",
    "",
    "示例行（导入前可删改）",
  ],
  [
    "林秀英",
    "女",
    "",
    "",
    "",
    "",
    "1930-07-08",
    "贵州桐梓",
    "贵州桐梓",
    "2012",
    "贵州桐梓毛台山",
    "",
    "",
    "",
    "",
    "",
    "",
    "配偶栏已由陈文祥单向关联，无需重复填写",
  ],
  [
    "陈大明",
    "男",
    "陈文祥",
    "林秀英",
    "",
    "13800138000",
    "1956-10-01",
    "贵州桐梓",
    "贵州遵义",
    "",
    "",
    "本科",
    "贵州大学",
    "汉语言文学",
    "遵义市第一中学",
    "高级教师",
    "特级教师",
    "在世族人逝世年份与葬地留空即可",
  ],
];

const EXCEL_TEMPLATE_GUIDE_ROWS: ReadonlyArray<readonly string[]> = [
  ["填写要点", "说明"],
  [
    "1. 仅「姓名」必填",
    "其余所有列均为选填，不知道或暂未收集到的信息留空即可，绝不阻断导入。",
  ],
  [
    "2. 亲属直接填姓名",
    "「父亲」「母亲」「配偶」直接填写对应族人的姓名；夫妻只需在任意一方填一次「配偶」，系统会自动双向关联。",
  ],
  [
    "3. 手机号用于联络与自动绑定",
    "「手机」为选填项，导入后默认仅管理员与本人可见；既方便采丁核对联络，后续族人扫码注册时还可凭预留手机号自动审批绑定本人节点。",
  ],
  [
    "4. 在世族人少填两格",
    "默认按在世处理，在世族人请将「逝世年份(在世留空)」和「葬地」留空；仅已故族人填写逝世年份（如 2005 或 2005-09-01）或填“已故”。",
  ],
  [
    "5. 无需手算世代与字辈",
    "导入后世系图会根据父子连线自动推算世代，并结合家族字辈表展示，无需人工逐行填写。",
  ],
  [
    "6. 下拉选择与自由输入",
    "「性别」「学历」列支持下拉选择，也可直接手动输入；「手机」「出生日期」「逝世年份」列已预设文本格式，避免自动变成科学计数法或乱码日期。",
  ],
  [
    "7. 学业与履历按需填写",
    "「学历 / 学校 / 专业」「单位 / 职务 / 头衔」均选填，填写后自动归入人物学业、履历与头衔档案。",
  ],
  [
    "8. 遇到家族内重名怎么办",
    "绝大多数情况无需编号；若家族中确有重名且需作为父母或配偶引用，可在表格最左或最右侧自行增加一列「编号」（如 1、2、3），并在引用处改填编号即可。",
  ],
];

export interface XlsxDataValidationRule {
  sqref: string;
  /** 下拉选项列表；省略时仅展示输入提示，不限制输入 */
  listOptions?: readonly string[];
  /** 是否允许自由输入（true 时使用 information 样式且不弹阻断错误框） */
  allowFreeInput?: boolean;
  promptTitle?: string;
  prompt?: string;
}

export interface XlsxSheetSpec {
  name: string;
  rows: ReadonlyArray<readonly string[]>;
  colWidths?: readonly number[];
  headerStyles?: readonly number[];
  /** 0-based 列索引集合：为这些列预设文本格式（@），防止手机号变科学计数法或日期变序列号 */
  textColumns?: readonly number[];
  /** 是否冻结首行表头 */
  freezeTopRow?: boolean;
  /** 数据验证（下拉选择 / 输入提示） */
  dataValidations?: readonly XlsxDataValidationRule[];
}

function renderDataValidationsXml(
  rules: readonly XlsxDataValidationRule[] | undefined,
): string {
  if (!rules?.length) return "";
  const items = rules
    .map((rule) => {
      const promptAttrs =
        rule.promptTitle || rule.prompt
          ? ` showInputMessage="1"${rule.promptTitle ? ` promptTitle="${escapeXml(rule.promptTitle)}"` : ""}${rule.prompt ? ` prompt="${escapeXml(rule.prompt)}"` : ""}`
          : "";
      if (rule.listOptions?.length) {
        const allowFree = rule.allowFreeInput !== false;
        const errAttrs = allowFree
          ? ` errorStyle="information" showErrorMessage="0"`
          : ` errorStyle="stop" showErrorMessage="1"`;
        // OOXML 规范：list 公式由英文逗号拼接并包裹在英文双引号内
        const formulaText = `"${rule.listOptions.map((o) => escapeXml(o)).join(",")}"`;
        return `<dataValidation type="list" allowBlank="1"${promptAttrs}${errAttrs} sqref="${escapeXml(rule.sqref)}"><formula1>${formulaText}</formula1></dataValidation>`;
      }
      return `<dataValidation type="none" allowBlank="1"${promptAttrs} sqref="${escapeXml(rule.sqref)}"/>`;
    })
    .join("");
  return `<dataValidations count="${rules.length}">${items}</dataValidations>`;
}

function renderSheetXml(spec: XlsxSheetSpec, isFirstSheet: boolean): string {
  const sheetViewsXml = spec.freezeTopRow
    ? `<sheetViews><sheetView${isFirstSheet ? ' tabSelected="1"' : ""} workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
    : "";

  const textColSet = new Set(spec.textColumns ?? []);
  const colsXml = spec.colWidths?.length
    ? `<cols>${spec.colWidths
        .map((w, idx) => {
          const styleAttr = textColSet.has(idx) ? ' style="4"' : "";
          return `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"${styleAttr}/>`;
        })
        .join("")}</cols>`
    : "";

  const sheetRowsXml = spec.rows
    .map((cells, rIdx) => {
      const rowNum = rIdx + 1;
      const rowAttrs =
        rIdx === 0
          ? ` r="${rowNum}" ht="26" customHeight="1"`
          : ` r="${rowNum}"`;
      const cellsXml = cells
        .map((cell, cIdx) => {
          const ref = `${indexToColumnLetters(cIdx)}${rowNum}`;
          const styleId =
            rIdx === 0
              ? (spec.headerStyles?.[cIdx] ?? 1)
              : textColSet.has(cIdx)
                ? 4
                : 0;
          const styleAttr = styleId > 0 ? ` s="${styleId}"` : "";
          return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t>${escapeXml(cell)}</t></is></c>`;
        })
        .join("");
      return `<row${rowAttrs}>${cellsXml}</row>`;
    })
    .join("");

  const dataValidationsXml = renderDataValidationsXml(spec.dataValidations);

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  ${sheetViewsXml}
  ${colsXml}
  <sheetData>${sheetRowsXml}</sheetData>
  ${dataValidationsXml}
</worksheet>`;
}

/**
 * 构建支持多工作表、分区表头底色与列宽的标准 `.xlsx` 工作簿（纯同步 STORE ZIP，零第三方依赖）。
 */
export function buildXlsxWorkbook(
  sheets: readonly XlsxSheetSpec[],
): Uint8Array {
  const encoder = new TextEncoder();
  const safeSheets: readonly XlsxSheetSpec[] =
    sheets.length > 0 ? sheets : [{ name: "人员信息表", rows: [] }];

  const sheetOverrides = safeSheets
    .map(
      (_s, idx) =>
        `  <Override PartName="/xl/worksheets/sheet${idx + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    )
    .join("\n");

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
${sheetOverrides}
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const sheetsDecl = safeSheets
    .map(
      (s, idx) =>
        `    <sheet name="${escapeXml(s.name)}" sheetId="${idx + 1}" r:id="rId${idx + 1}"/>`,
    )
    .join("\n");

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
${sheetsDecl}
  </sheets>
</workbook>`;

  const sheetRels = safeSheets
    .map(
      (_s, idx) =>
        `  <Relationship Id="rId${idx + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${idx + 1}.xml"/>`,
    )
    .join("\n");
  const stylesRelId = `rId${safeSheets.length + 1}`;

  const wbRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${sheetRels}
  <Relationship Id="${stylesRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  // OOXML 规范要求 fillId 0=none, 1=gray125，自定义纯色填充从 fillId=2 开始
  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><name val="Microsoft YaHei"/></font>
    <font><b/><sz val="11"/><name val="Microsoft YaHei"/></font>
  </fonts>
  <fills count="5">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF5EFE6"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFEAF2F8"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFEEF5EE"/></patternFill></fill>
  </fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="5">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="1" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="1" fillId="4" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
  </cellXfs>
</styleSheet>`;

  const zipEntries: Array<{ path: string; content: Uint8Array }> = [
    { path: "[Content_Types].xml", content: encoder.encode(contentTypesXml) },
    { path: "_rels/.rels", content: encoder.encode(rootRelsXml) },
    { path: "xl/workbook.xml", content: encoder.encode(workbookXml) },
    { path: "xl/_rels/workbook.xml.rels", content: encoder.encode(wbRelsXml) },
    { path: "xl/styles.xml", content: encoder.encode(stylesXml) },
  ];

  safeSheets.forEach((sheet, idx) => {
    zipEntries.push({
      path: `xl/worksheets/sheet${idx + 1}.xml`,
      content: encoder.encode(renderSheetXml(sheet, idx === 0)),
    });
  });

  return buildSyncStoreZip(zipEntries);
}

/**
 * 构建单工作表 `.xlsx`（便于单测与自定义导出）。
 */
export function buildXlsxFromRows(
  rows: ReadonlyArray<readonly string[]>,
  sheetName = "人员信息表",
): Uint8Array {
  return buildXlsxWorkbook([{ name: sheetName, rows }]);
}

/**
 * 构建标准双 Sheet 人员导入模板（Sheet 1「人员信息表」+ Sheet 2「填写说明」）。
 */
export const EXCEL_SEX_OPTIONS = ["男", "女"] as const;
export const EXCEL_EDUCATION_OPTIONS = [
  "博士",
  "硕士",
  "本科",
  "大专",
  "高中",
  "中专",
  "初中",
  "小学",
  "其他",
] as const;

const EXCEL_TEMPLATE_DATA_VALIDATIONS: readonly XlsxDataValidationRule[] = [
  {
    sqref: "B2:B2000",
    listOptions: EXCEL_SEX_OPTIONS,
    allowFreeInput: true,
    promptTitle: "性别（可下拉或直填）",
    prompt: "下拉选择「男 / 女」，也可直接输入",
  },
  {
    sqref: "F2:F2000",
    promptTitle: "手机（选填）",
    prompt: "填写11位手机号，仅管理员可见；方便联络及后续扫码自动审批绑定",
  },
  {
    sqref: "G2:G2000",
    promptTitle: "出生日期（选填）",
    prompt: "支持 1985、1985-06、1985-06-15 或 19850615",
  },
  {
    sqref: "J2:J2000",
    promptTitle: "逝世年份（在世留空）",
    prompt: "在世族人请留空；已故可填年份（如 2005）、完整日期或「已故」",
  },
  {
    sqref: "L2:L2000",
    listOptions: EXCEL_EDUCATION_OPTIONS,
    allowFreeInput: true,
    promptTitle: "学历（可下拉或直填）",
    prompt: "下拉选择常见学历，也可直接手动输入其他学历",
  },
];

export function buildExcelTemplateBuffer(): Uint8Array {
  return buildXlsxWorkbook([
    {
      name: "人员信息表",
      rows: [EXCEL_TEMPLATE_HEADERS, ...EXCEL_TEMPLATE_SAMPLE_ROWS],
      colWidths: EXCEL_TEMPLATE_COL_WIDTHS,
      headerStyles: EXCEL_TEMPLATE_HEADER_STYLES,
      // 手机(5)、出生日期(6)、逝世年份(9) 预设文本格式（@）
      textColumns: [5, 6, 9],
      freezeTopRow: true,
      dataValidations: EXCEL_TEMPLATE_DATA_VALIDATIONS,
    },
    {
      name: "填写说明",
      rows: EXCEL_TEMPLATE_GUIDE_ROWS,
      colWidths: [24, 76],
      headerStyles: [1, 1],
      freezeTopRow: true,
    },
  ]);
}
