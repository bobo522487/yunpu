import {
  authAccount,
  authSession,
  authUser,
  authVerification,
  createDb,
} from "@yunpu/db";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer } from "better-auth/plugins";
import { config } from "../../config";
import { uuidv7 } from "../../lib/ids";

const env = config();
const authDatabase = createDb(env.AUTH_DATABASE_URL, {
  max: env.AUTH_DATABASE_POOL_MAX,
});

export const authDb = authDatabase.db;
export const authPool = authDatabase.pool;

/**
 * Better Auth 配置（ADR-0078 / ADR-0082）：
 * 仅负责用户认证与会话；启用 bearer({ requireSignature: true }) 支持微信小程序复用全部业务接口。
 */
export const auth = betterAuth({
  appName: "yunpu",
  baseURL: env.BETTER_AUTH_URL,
  basePath: "/api/v1/auth",
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins: Array.from(
    new Set([env.BETTER_AUTH_URL, ...env.CORS_ORIGINS]),
  ),
  database: drizzleAdapter(authDatabase.db, {
    provider: "pg",
    schema: {
      user: authUser,
      session: authSession,
      account: authAccount,
      verification: authVerification,
    },
  }),
  plugins: [bearer({ requireSignature: true })],
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    requireEmailVerification: false,
  },
  session: {
    expiresIn: 604800,
    updateAge: 86400,
    cookieCache: {
      enabled: false,
    },
  },
  advanced: {
    database: {
      generateId: () => uuidv7(),
    },
  },
});
