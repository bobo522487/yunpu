import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type { CensusTaskFieldConfig, CensusTaskStatus } from "@yunpu/shared";

const PASSCODE_SALT_BYTES = 16;
const PASSCODE_KEY_LEN = 32;

/**
 * 生成采丁任务短码（18 字符：`c_` + 16 位十六进制），
 * 严格满足微信 `wxa/getwxacodeunlimit` 的 `scene <= 32` 字符限制。
 */
export function generateCensusTaskCode(): string {
  return `c_${randomBytes(8).toString("hex")}`;
}

/** 对采丁任务访问口令进行加盐 scrypt 哈希。 */
export function hashCensusPasscode(rawPasscode: string): string {
  const normalized = rawPasscode.trim();
  const salt = randomBytes(PASSCODE_SALT_BYTES).toString("hex");
  const derived = scryptSync(normalized, salt, PASSCODE_KEY_LEN).toString(
    "hex",
  );
  return `scrypt:${salt}:${derived}`;
}

/** 常量时间校验宗亲输入的访问口令。 */
export function verifyCensusPasscode(
  rawPasscode: string,
  storedHash: string,
): boolean {
  const normalized = rawPasscode.trim();
  if (!normalized) return false;
  const parts = storedHash.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const expected = Buffer.from(expectedHex, "hex");
  const actual = scryptSync(normalized, salt, expected.length);
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

/** 归一化采丁字段配置，默认关闭身份证号采集（ADR-0079）。 */
export function normalizeCensusFieldConfig(
  input?: { collectIdCard?: boolean } | null,
): CensusTaskFieldConfig {
  return {
    collectIdCard: Boolean(input?.collectIdCard),
  };
}

/** 判断采丁任务当前是否允许宗亲提交申报。 */
export function isCensusTaskAcceptingSubmissions(
  task: { status: CensusTaskStatus; expiresAt: string | Date | null },
  nowMs = Date.now(),
): boolean {
  if (task.status !== "active") return false;
  if (!task.expiresAt) return true;
  const expiresMs =
    task.expiresAt instanceof Date
      ? task.expiresAt.getTime()
      : Date.parse(task.expiresAt);
  if (Number.isNaN(expiresMs)) return false;
  return expiresMs > nowMs;
}

/**
 * 解析面向终端用户的前端公网基址（优先 PUBLIC_WEB_URL，其次首个 CORS_ORIGINS，最后回退 BETTER_AUTH_URL）。
 */
export function resolvePublicWebBaseUrl(env: {
  PUBLIC_WEB_URL?: string;
  CORS_ORIGINS?: readonly string[];
  BETTER_AUTH_URL: string;
}): string {
  const candidates = [
    env.PUBLIC_WEB_URL,
    ...(env.CORS_ORIGINS ?? []),
    env.BETTER_AUTH_URL,
  ];
  for (const raw of candidates) {
    const trimmed = raw?.trim();
    if (!trimmed) continue;
    if (/^https?:\/\//i.test(trimmed)) {
      return trimmed.replace(/\/+$/, "");
    }
  }
  return env.BETTER_AUTH_URL.replace(/\/+$/, "");
}
