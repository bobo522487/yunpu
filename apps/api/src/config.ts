import { type AppEnv, parseEnv } from "./env";

let cached: AppEnv | undefined;

export function config(): AppEnv {
  if (!cached) cached = parseEnv();
  return cached;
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
