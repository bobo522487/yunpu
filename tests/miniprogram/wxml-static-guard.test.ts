import { readdirSync, readFileSync, statSync } from "node:fs";
import { relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const REPO_ROOT = resolve(__dirname, "../..");
const MINIPROGRAM_ROOT = resolve(REPO_ROOT, "apps/miniprogram");

interface StackEntry {
  tag: string;
  line: number;
  lastBranch: "if" | "elif" | "else" | null;
}

function collectWxmlFiles(dir: string): string[] {
  const result: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry === ".git") continue;
    const full = resolve(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      result.push(...collectWxmlFiles(full));
    } else if (entry.endsWith(".wxml")) {
      result.push(full);
    }
  }
  return result.sort();
}

function lineAt(source: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i += 1) {
    if (source.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

function skipMustacheExpression(source: string, start: number): number {
  // Assumes source starts at "{{"
  let i = start + 2;
  let quote: string | null = null;
  let braceDepth = 0;
  while (i < source.length) {
    const ch = source[i];
    if (quote) {
      if (ch === "\\" && i + 1 < source.length) {
        i += 2;
        continue;
      }
      if (ch === quote) quote = null;
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      i += 1;
      continue;
    }
    if (ch === "{") {
      braceDepth += 1;
      i += 1;
      continue;
    }
    if (ch === "}") {
      if (braceDepth > 0) {
        braceDepth -= 1;
        i += 1;
        continue;
      }
      if (source[i + 1] === "}") {
        return i + 2;
      }
    }
    i += 1;
  }
  return -1;
}

function validateWxmlSource(source: string, fileLabel: string): string[] {
  const errors: string[] = [];
  const root: StackEntry = { tag: "#root", line: 1, lastBranch: null };
  const stack: StackEntry[] = [root];

  let i = 0;
  while (i < source.length) {
    // 跳过文本内的 WXML Mustache 表达式，避免 {{a < b}} 被误判为标签起止
    if (source[i] === "{" && source[i + 1] === "{") {
      const end = skipMustacheExpression(source, i);
      if (end < 0) {
        errors.push(
          `${fileLabel}:${lineAt(source, i)} 未闭合的 Mustache 表达式 "{{"`,
        );
        break;
      }
      stack[stack.length - 1].lastBranch = null;
      i = end;
      continue;
    }

    if (source[i] !== "<") {
      if (!/\s/.test(source[i])) {
        stack[stack.length - 1].lastBranch = null;
      }
      i += 1;
      continue;
    }

    // 注释 <!-- ... -->
    if (source.startsWith("<!--", i)) {
      const endComment = source.indexOf("-->", i + 4);
      if (endComment < 0) {
        errors.push(
          `${fileLabel}:${lineAt(source, i)} 未闭合的 WXML 注释 "<!--"`,
        );
        break;
      }
      i = endComment + 3;
      continue;
    }

    // 结束标签 </tag>
    if (source[i + 1] === "/") {
      const closeMatch = /<\/([A-Za-z_][\w:-]*)\s*>/y;
      closeMatch.lastIndex = i;
      const m = closeMatch.exec(source);
      if (!m) {
        errors.push(`${fileLabel}:${lineAt(source, i)} 非法的结束标签`);
        i += 2;
        continue;
      }
      const closeTag = m[1];
      const top = stack[stack.length - 1];
      if (stack.length === 1) {
        errors.push(
          `${fileLabel}:${lineAt(source, i)} 多余的结束标签 </${closeTag}>（无对应开始标签）`,
        );
      } else if (top.tag !== closeTag) {
        errors.push(
          `${fileLabel}:${lineAt(source, i)} 标签不匹配：期望 </${top.tag}>（开启于第 ${top.line} 行），实际为 </${closeTag}>`,
        );
      } else {
        stack.pop();
      }
      i = closeMatch.lastIndex;
      continue;
    }

    // 开始标签 <tag ...>
    const openMatch = /<([A-Za-z_][\w:-]*)/y;
    openMatch.lastIndex = i;
    const tagMatch = openMatch.exec(source);
    if (!tagMatch) {
      errors.push(`${fileLabel}:${lineAt(source, i)} 非法的 "<" 标签起始符`);
      i += 1;
      continue;
    }

    const tagName = tagMatch[1];
    const tagLine = lineAt(source, i);
    i = openMatch.lastIndex;

    const attrs = new Set<string>();
    let selfClosing = false;
    let tagClosed = false;

    while (i < source.length) {
      while (i < source.length && /\s/.test(source[i])) i += 1;
      if (i >= source.length) break;

      if (source[i] === "/" && source[i + 1] === ">") {
        selfClosing = true;
        tagClosed = true;
        i += 2;
        break;
      }
      if (source[i] === ">") {
        tagClosed = true;
        i += 1;
        break;
      }

      const attrMatch = /([A-Za-z_:][\w:.-]*)/y;
      attrMatch.lastIndex = i;
      const am = attrMatch.exec(source);
      if (!am) {
        errors.push(
          `${fileLabel}:${lineAt(source, i)} 标签 <${tagName}> 属性语法错误（位置字符: ${JSON.stringify(source[i])}）`,
        );
        i += 1;
        continue;
      }
      const attrName = am[1];
      attrs.add(attrName);
      i = attrMatch.lastIndex;

      while (i < source.length && /\s/.test(source[i])) i += 1;
      if (source[i] === "=") {
        i += 1;
        while (i < source.length && /\s/.test(source[i])) i += 1;
        const quote = source[i];
        if (quote === '"' || quote === "'") {
          i += 1;
          let quoteClosed = false;
          while (i < source.length) {
            if (source[i] === "\\" && i + 1 < source.length) {
              i += 2;
              continue;
            }
            if (source[i] === quote) {
              quoteClosed = true;
              i += 1;
              break;
            }
            i += 1;
          }
          if (!quoteClosed) {
            errors.push(
              `${fileLabel}:${tagLine} 标签 <${tagName}> 属性 ${attrName} 引号未闭合`,
            );
            break;
          }
        } else {
          while (
            i < source.length &&
            !/\s/.test(source[i]) &&
            source[i] !== ">" &&
            !(source[i] === "/" && source[i + 1] === ">")
          ) {
            i += 1;
          }
        }
      }
    }

    if (!tagClosed) {
      errors.push(`${fileLabel}:${tagLine} 标签 <${tagName}> 未闭合 ">"`);
      break;
    }

    const hasIf = attrs.has("wx:if");
    const hasElif = attrs.has("wx:elif");
    const hasElse = attrs.has("wx:else");
    const hasFor = attrs.has("wx:for");

    // 1) 同节点互斥控制属性检查（含 a5a4270 wx:else + wx:for 编译错误）
    if (hasElse && hasFor) {
      errors.push(
        `${fileLabel}:${tagLine} <${tagName}> 禁止同一节点混用 wx:else 与 wx:for（请改用 <block wx:else> 包裹循环节点）`,
      );
    }
    const branchCount = Number(hasIf) + Number(hasElif) + Number(hasElse);
    if (branchCount > 1) {
      errors.push(
        `${fileLabel}:${tagLine} <${tagName}> 同一节点不能同时声明多个 wx:if / wx:elif / wx:else`,
      );
    }

    // 2) 同级前置兄弟节点条件链检查
    const parent = stack[stack.length - 1];
    if (hasElif || hasElse) {
      if (parent.lastBranch !== "if" && parent.lastBranch !== "elif") {
        errors.push(
          `${fileLabel}:${tagLine} <${tagName}> 的 ${hasElse ? "wx:else" : "wx:elif"} 缺少紧邻的前置 wx:if / wx:elif 兄弟节点`,
        );
      }
      parent.lastBranch = hasElse ? "else" : "elif";
    } else if (hasIf) {
      parent.lastBranch = "if";
    } else {
      parent.lastBranch = null;
    }

    if (!selfClosing) {
      if (tagName === "wxs") {
        const endWxsRe = /<\/wxs\s*>/g;
        endWxsRe.lastIndex = i;
        const wxsMatch = endWxsRe.exec(source);
        if (!wxsMatch) {
          errors.push(`${fileLabel}:${tagLine} <wxs> 缺少闭合标签 </wxs>`);
          break;
        }
        i = endWxsRe.lastIndex;
      } else {
        stack.push({ tag: tagName, line: tagLine, lastBranch: null });
      }
    }
  }

  while (stack.length > 1) {
    const unclosed = stack.pop();
    if (unclosed) {
      errors.push(
        `${fileLabel}:${unclosed.line} 标签 <${unclosed.tag}> 缺少闭合标签 </${unclosed.tag}>`,
      );
    }
  }

  return errors;
}

describe("ADR-0097 B2: miniprogram WXML static syntax & control-flow guard", () => {
  it("validates every WXML template in apps/miniprogram cleanly", () => {
    const wxmlFiles = collectWxmlFiles(MINIPROGRAM_ROOT);
    expect(wxmlFiles.length).toBeGreaterThanOrEqual(13);

    const allErrors: string[] = [];
    for (const file of wxmlFiles) {
      const content = readFileSync(file, "utf8");
      allErrors.push(...validateWxmlSource(content, relative(REPO_ROOT, file)));
    }
    expect(allErrors).toEqual([]);
  });

  it("rejects the exact a5a4270 regression (wx:else + wx:for on the same node)", () => {
    const brokenSnippet = `
      <view wx:if="{{loading}}">加载中…</view>
      <view wx:elif="{{children.length === 0}}">暂无记录</view>
      <view
        wx:else
        wx:for="{{children}}"
        wx:for-item="child"
        wx:key="personId"
      >
        <text>{{child.displayName}}</text>
      </view>
    `;
    const errors = validateWxmlSource(brokenSnippet, "fixture/a5a4270.wxml");
    expect(errors.some((e) => e.includes("wx:else 与 wx:for"))).toBe(true);
  });

  it("rejects orphan wx:else, unclosed quotes/comments, and mismatched tags while allowing mustache comparisons", () => {
    expect(
      validateWxmlSource(
        `<view><view>plain</view><view wx:else>orphan</view></view>`,
        "fixture/orphan.wxml",
      ).some((e) => e.includes("缺少紧邻的前置")),
    ).toBe(true);

    expect(
      validateWxmlSource(
        `<view><block><text>hi</view></block></view>`,
        "fixture/mismatch.wxml",
      ).some((e) => e.includes("标签不匹配")),
    ).toBe(true);

    expect(
      validateWxmlSource(
        `<view class="card><text>unclosed quote</text></view>`,
        "fixture/quote.wxml",
      ).some((e) => e.includes("引号未闭合")),
    ).toBe(true);

    expect(
      validateWxmlSource(
        `<!-- unclosed comment <view></view>`,
        "fixture/comment.wxml",
      ).some((e) => e.includes("未闭合的 WXML 注释")),
    ).toBe(true);

    expect(
      validateWxmlSource(
        `<view wx:if="{{count > 0 && idx < 10}}"><text>{{a < b ? '<' : '>'}}</text></view><block wx:else><view wx:for="{{list}}" wx:key="id">{{item}}</view></block>`,
        "fixture/valid-tricky.wxml",
      ),
    ).toEqual([]);
  });
});
