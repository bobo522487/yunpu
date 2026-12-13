import { authSession } from "@yunpu/db";
import { getCookies } from "better-auth/cookies";
import { generateRandomString, makeSignature } from "better-auth/crypto";
import { config } from "../../config";
import { uuidv7 } from "../../lib/ids";
import { auth, authDb } from "./better-auth";

const INTERNAL_EMAIL_SUFFIXES = [".yunpu.local"] as const;
const SESSION_TTL_SECONDS = 604800; // 7 days, matches better-auth.ts

export function isInternalPlaceholderEmail(email: string): boolean {
  const lower = email.trim().toLowerCase();
  return INTERNAL_EMAIL_SUFFIXES.some((suffix) => lower.endsWith(suffix));
}

export function toPublicEmail(email: string | null | undefined): string {
  const value = String(email ?? "");
  return isInternalPlaceholderEmail(value) ? "" : value;
}

export function syntheticPhoneEmail(phone: string): string {
  return `phone_${phone}@phone.yunpu.local`;
}

export function syntheticWechatEmail(identityKey: string): string {
  const safe = identityKey.toLowerCase().replace(/[^a-z0-9_-]/g, "");
  return `wx_${safe.slice(0, 40) || uuidv7()}@wechat.yunpu.local`;
}

function serializeSetCookie(
  name: string,
  value: string,
  attributes: {
    httpOnly?: boolean;
    sameSite?: string | boolean;
    path?: string;
    secure?: boolean;
    maxAge?: number;
  },
): string {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  if (attributes.maxAge !== undefined) {
    parts.push(`Max-Age=${Math.floor(attributes.maxAge)}`);
  }
  parts.push(`Path=${attributes.path || "/"}`);
  if (attributes.httpOnly !== false) {
    parts.push("HttpOnly");
  }
  if (attributes.secure) {
    parts.push("Secure");
  }
  if (typeof attributes.sameSite === "string") {
    const normalized =
      attributes.sameSite.charAt(0).toUpperCase() +
      attributes.sameSite.slice(1).toLowerCase();
    parts.push(`SameSite=${normalized}`);
  } else {
    parts.push("SameSite=Lax");
  }
  return parts.join("; ");
}

export interface IssuedSessionToken {
  token: string;
  signedToken: string;
  expiresAt: string;
  headers: Headers;
}

/**
 * 为已验证身份的用户签发原生 Better Auth 会话、签名 Bearer 令牌与签名 Cookie，
 * 确保 Web Cookie 与小程序 Bearer 鉴权 100% 兼容。
 */
export async function issueSessionToken(
  userId: string,
  meta?: { ipAddress?: string | null; userAgent?: string | null },
): Promise<IssuedSessionToken> {
  const env = config();
  const token = generateRandomString(32);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_SECONDS * 1000);

  await authDb.insert(authSession).values({
    id: uuidv7(),
    token,
    userId,
    expiresAt,
    ipAddress: meta?.ipAddress ?? null,
    userAgent: meta?.userAgent ?? null,
    createdAt: now,
    updatedAt: now,
  });

  const signature = await makeSignature(token, env.BETTER_AUTH_SECRET);
  const signedToken = `${token}.${signature}`;
  const sessionCookie = getCookies(auth.options).sessionToken;

  const headers = new Headers();
  headers.append(
    "set-cookie",
    serializeSetCookie(sessionCookie.name, signedToken, {
      ...sessionCookie.attributes,
      maxAge: SESSION_TTL_SECONDS,
    }),
  );

  return {
    token,
    signedToken,
    expiresAt: expiresAt.toISOString(),
    headers,
  };
}

/**
 * 为已验证身份的用户签发原生 Better Auth 会话与签名 Cookie，
 * 确保 `auth.api.getSession` 与既有会话体系 100% 兼容。
 */
export async function issueSessionHeaders(
  userId: string,
  meta?: { ipAddress?: string | null; userAgent?: string | null },
): Promise<Headers> {
  const issued = await issueSessionToken(userId, meta);
  return issued.headers;
}
