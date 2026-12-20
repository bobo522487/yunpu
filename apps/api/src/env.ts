import { z } from "zod";

const pairedDatabaseName = {
  development: "yunpu_dev",
  test: "yunpu_test",
  production: "yunpu_prod",
} as const;

type YunpuEnv = keyof typeof pairedDatabaseName;

const appDatabaseUser = "genealogy_app";
const authDatabaseUser = "auth_runtime";

const envFields = [
  "YUNPU_ENV",
  "TRUST_PROXY",
  "DATABASE_URL",
  "AUTH_DATABASE_URL",
  "DATABASE_POOL_MAX",
  "AUTH_DATABASE_POOL_MAX",
  "BETTER_AUTH_SECRET",
  "BETTER_AUTH_URL",
  "PUBLIC_WEB_URL",
  "PORT",
  "S3_ENDPOINT",
  "S3_REGION",
  "S3_BUCKET",
  "S3_ACCESS_KEY_ID",
  "S3_SECRET_ACCESS_KEY",
  "S3_FORCE_PATH_STYLE",
  "YUNPU_CAPABILITY_TOKEN",
  "CORS_ORIGINS",
  "SMS_PROVIDER",
  "SMS_ALIYUN_ACCESS_KEY_ID",
  "SMS_ALIYUN_ACCESS_KEY_SECRET",
  "SMS_ALIYUN_SIGN_NAME",
  "SMS_ALIYUN_TEMPLATE_CODE",
  "SMS_ALIYUN_TEMPLATE_CODE_KEY",
  "SMS_ALIYUN_TEMPLATE_MIN_KEY",
  "WECHAT_PROVIDER",
  "WECHAT_APP_ID",
  "WECHAT_APP_SECRET",
  "WECHAT_REDIRECT_URI",
  "WECHAT_MP_APP_ID",
  "WECHAT_MP_APP_SECRET",
  "WECHAT_MP_ENV_VERSION",
  "WECHAT_MP_PAGE",
  "WECHAT_MP_QR_MODE",
  "WECHAT_SUBSCRIBE_TPL_CALENDAR",
  "WECHAT_SUBSCRIBE_TPL_ACTIVITY",
  "INTERNAL_CRON_SECRET",
] as const;

function databaseTarget(
  databaseUrl: string,
): { user: string; name: string } | undefined {
  let url: URL;
  try {
    url = new URL(databaseUrl);
  } catch {
    return undefined;
  }

  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    return undefined;
  }

  let user: string;
  let name: string;
  try {
    user = decodeURIComponent(url.username);
    name = decodeURIComponent(
      url.pathname.replace(/^\/+/, "").split("/")[0] ?? "",
    );
  } catch {
    return undefined;
  }

  if (user.length === 0 || name.length === 0) {
    return undefined;
  }

  return { user, name };
}

function databaseUrlAllowed(
  databaseUrl: string,
  expectedUser: string,
  yunpuEnv: YunpuEnv,
): boolean {
  const target = databaseTarget(databaseUrl);
  if (!target || target.user !== expectedUser) {
    return false;
  }

  return target.name === pairedDatabaseName[yunpuEnv];
}

const envSchema = z
  .object({
    YUNPU_ENV: z.enum(["development", "test", "production"]),
    TRUST_PROXY: z.enum(["true", "false"]).optional(),
    DATABASE_URL: z.string().min(1),
    AUTH_DATABASE_URL: z.string().min(1),
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).optional(),
    AUTH_DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).optional(),
    BETTER_AUTH_SECRET: z.string().min(32),
    BETTER_AUTH_URL: z.url(),
    PUBLIC_WEB_URL: z.url().optional(),
    PORT: z.coerce.number().int().min(1).max(65535),
    S3_ENDPOINT: z.string().min(1),
    S3_REGION: z.string().min(1).default("us-east-1"),
    S3_BUCKET: z.string().min(1),
    S3_ACCESS_KEY_ID: z.string().min(1),
    S3_SECRET_ACCESS_KEY: z.string().min(1),
    S3_FORCE_PATH_STYLE: z.enum(["true", "false"]).optional(),
    YUNPU_CAPABILITY_TOKEN: z.string().min(1),
    CORS_ORIGINS: z
      .string()
      .optional()
      .transform((raw) =>
        raw
          ? raw
              .split(",")
              .map((item) => item.trim())
              .filter((item) => item.length > 0)
          : [],
      ),
    SMS_PROVIDER: z.enum(["console", "aliyun", "tencent"]).default("console"),
    SMS_ALIYUN_ACCESS_KEY_ID: z.string().trim().min(1).optional(),
    SMS_ALIYUN_ACCESS_KEY_SECRET: z.string().trim().min(1).optional(),
    SMS_ALIYUN_SIGN_NAME: z.string().trim().min(1).optional(),
    SMS_ALIYUN_TEMPLATE_CODE: z.string().trim().min(1).optional(),
    // 赠送模板里的变量名，默认 code（验证码）与 min（有效期分钟）
    SMS_ALIYUN_TEMPLATE_CODE_KEY: z.string().trim().min(1).default("code"),
    SMS_ALIYUN_TEMPLATE_MIN_KEY: z.string().trim().min(1).default("min"),
    WECHAT_PROVIDER: z.enum(["dev", "miniprogram", "open_platform"]).optional(),
    WECHAT_APP_ID: z.string().trim().min(1).optional(),
    WECHAT_APP_SECRET: z.string().trim().min(1).optional(),
    WECHAT_REDIRECT_URI: z.url().optional(),
    WECHAT_MP_APP_ID: z.string().trim().min(1).optional(),
    WECHAT_MP_APP_SECRET: z.string().trim().min(1).optional(),
    WECHAT_MP_ENV_VERSION: z
      .enum(["develop", "trial", "release"])
      .default("release"),
    WECHAT_MP_PAGE: z.string().trim().min(1).default("pages/auth/confirm"),
    WECHAT_MP_QR_MODE: z.enum(["auto", "wxacode", "fallback"]).default("auto"),
    WECHAT_SUBSCRIBE_TPL_CALENDAR: z.string().trim().min(1).optional(),
    WECHAT_SUBSCRIBE_TPL_ACTIVITY: z.string().trim().min(1).optional(),
    INTERNAL_CRON_SECRET: z.string().trim().min(16).optional(),
  })
  .superRefine((data, ctx) => {
    if (
      !databaseUrlAllowed(data.DATABASE_URL, appDatabaseUser, data.YUNPU_ENV)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["DATABASE_URL"],
        message:
          "DATABASE_URL must use user genealogy_app and the database paired with YUNPU_ENV",
      });
    }
    if (
      !databaseUrlAllowed(
        data.AUTH_DATABASE_URL,
        authDatabaseUser,
        data.YUNPU_ENV,
      )
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["AUTH_DATABASE_URL"],
        message:
          "AUTH_DATABASE_URL must use user auth_runtime and the database paired with YUNPU_ENV",
      });
    }

    if (data.YUNPU_ENV === "production") {
      if (!data.BETTER_AUTH_URL.startsWith("https://")) {
        ctx.addIssue({
          code: "custom",
          path: ["BETTER_AUTH_URL"],
          message: "BETTER_AUTH_URL must use https:// in production",
        });
      }
      if (!data.PUBLIC_WEB_URL || !data.PUBLIC_WEB_URL.startsWith("https://")) {
        ctx.addIssue({
          code: "custom",
          path: ["PUBLIC_WEB_URL"],
          message: "PUBLIC_WEB_URL must be set and use https:// in production",
        });
      }
      if (data.TRUST_PROXY !== "true") {
        ctx.addIssue({
          code: "custom",
          path: ["TRUST_PROXY"],
          message: "TRUST_PROXY must be true in production",
        });
      }
      if (data.SMS_PROVIDER === "console") {
        ctx.addIssue({
          code: "custom",
          path: ["SMS_PROVIDER"],
          message: "SMS_PROVIDER cannot be console in production",
        });
      }
      if (!data.WECHAT_PROVIDER) {
        ctx.addIssue({
          code: "custom",
          path: ["WECHAT_PROVIDER"],
          message:
            "WECHAT_PROVIDER must be set explicitly in production (miniprogram or open_platform)",
        });
      } else if (data.WECHAT_PROVIDER === "dev") {
        ctx.addIssue({
          code: "custom",
          path: ["WECHAT_PROVIDER"],
          message: "WECHAT_PROVIDER cannot be dev in production",
        });
      }
    }
  });

export type AppEnv = z.infer<typeof envSchema>;

function failingFieldNames(error: z.ZodError): string[] {
  const found = new Set<string>();
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (typeof field === "string") {
      found.add(field);
    }
  }
  return envFields.filter((field) => found.has(field));
}

/**
 * 阿里云短信认证通道需要的四项凭证。缺失时直接启动失败，
 * 避免服务跑起来后才在用户点「获取验证码」时才发现没配置。
 */
function missingAliyunSmsFields(env: AppEnv): string[] {
  if (env.SMS_PROVIDER !== "aliyun") return [];
  const required = [
    "SMS_ALIYUN_ACCESS_KEY_ID",
    "SMS_ALIYUN_ACCESS_KEY_SECRET",
    "SMS_ALIYUN_SIGN_NAME",
    "SMS_ALIYUN_TEMPLATE_CODE",
  ] as const;
  return required.filter((field) => !env[field]);
}

function missingWechatFields(env: AppEnv): string[] {
  if (env.WECHAT_PROVIDER === "miniprogram") {
    return (["WECHAT_MP_APP_ID", "WECHAT_MP_APP_SECRET"] as const).filter(
      (field) => !env[field],
    );
  }
  if (env.WECHAT_PROVIDER === "open_platform") {
    return (["WECHAT_APP_ID", "WECHAT_APP_SECRET"] as const).filter(
      (field) => !env[field],
    );
  }
  return [];
}

export type EnvValidationResult =
  | { ok: true; data: AppEnv }
  | { ok: false; fields: string[] };

export function validateEnv(
  source: Record<string, string | undefined>,
): EnvValidationResult {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    return { ok: false, fields: failingFieldNames(parsed.error) };
  }
  const missingSmsFields = missingAliyunSmsFields(parsed.data);
  if (missingSmsFields.length > 0) {
    return { ok: false, fields: missingSmsFields };
  }
  const missingWechat = missingWechatFields(parsed.data);
  if (missingWechat.length > 0) {
    return { ok: false, fields: missingWechat };
  }
  return { ok: true, data: parsed.data };
}

export function parseEnv(): AppEnv {
  const result = validateEnv(process.env);
  if (!result.ok) {
    console.error(result.fields.join("\n"));
    process.exit(1);
  }
  return result.data;
}
