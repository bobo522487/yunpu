import {
  authAccount,
  authInvitation,
  authMember,
  authOrganization,
  authSession,
  authUser,
  authVerification,
  createDb,
} from "@yunpu/db";
import type { OrganizationSummary } from "@yunpu/shared";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { organization as organizationPlugin } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import { config } from "../../config";
import { uuidv7 } from "../../lib/ids";

const env = config();
const authDatabase = createDb(env.AUTH_DATABASE_URL);

export const authDb = authDatabase.db;
export const authPool = authDatabase.pool;

function buildPersonalOrgName(user: {
  name?: string | null;
  email?: string | null;
}): string {
  const trimmedName = user.name?.trim();
  if (trimmedName) return `${trimmedName}的组织`;
  const prefix = user.email?.split("@")[0]?.trim();
  return `${prefix || "个人"}的组织`;
}

function buildPersonalOrgSlug(userId: string): string {
  return `org-${userId.replaceAll("-", "")}`;
}

async function findPersonalOrganization(
  userId: string,
): Promise<OrganizationSummary | null> {
  const rows = await authDb
    .select({
      id: authOrganization.id,
      name: authOrganization.name,
      role: authMember.role,
    })
    .from(authMember)
    .innerJoin(
      authOrganization,
      eq(authOrganization.id, authMember.organizationId),
    )
    .where(eq(authMember.userId, userId))
    .limit(1);

  const row = rows[0];
  if (!row) return null;
  const isManager = row.role === "owner" || row.role === "admin";
  return {
    id: row.id,
    name: row.name,
    role: isManager ? "admin" : "viewer",
    isOwner: row.role === "owner",
    isCollaboratorOnly: false,
  };
}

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
      organization: authOrganization,
      member: authMember,
      invitation: authInvitation,
    },
  }),
  plugins: [organizationPlugin()],
  databaseHooks: {
    user: {
      create: {
        after: async (user) => {
          // ADR-0076：幂等自动建个人组织；若并发/失败则由登录时 ensurePersonalOrganization 懒修复。
          try {
            await ensurePersonalOrganization({
              id: user.id,
              name: user.name,
              email: user.email,
            });
          } catch {
            // 钩子不阻断注册主流程，懒修复兜底
          }
        },
      },
    },
  },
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

/**
 * 幂等确保用户拥有唯一个人组织（ADR-0076）：
 * - 注册钩子（快路径）与登录流程（懒修复）共同调用；
 * - 经 Better Auth organization 插件 API 创建组织并设 owner，不绕过插件直写 auth.member；
 * - 数据库 `member_user_id_uniq` 兜底并发竞态。
 */
export async function ensurePersonalOrganization(user: {
  id: string;
  name?: string | null;
  email?: string | null;
}): Promise<OrganizationSummary> {
  const existing = await findPersonalOrganization(user.id);
  if (existing) return existing;

  const name = buildPersonalOrgName(user);
  const slug = buildPersonalOrgSlug(user.id);
  try {
    await auth.api.createOrganization({
      body: {
        name,
        slug,
        userId: user.id,
      },
    });
  } catch {
    // 并发触发 member_user_id_uniq / slug 冲突时回查即可
  }

  const resolved = await findPersonalOrganization(user.id);
  if (!resolved) {
    throw new Error(
      `Failed to ensure personal organization for user ${user.id}`,
    );
  }
  return resolved;
}
