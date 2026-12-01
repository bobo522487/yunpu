import { Client } from "pg";
import { DEMO_PROJECT_NAME } from "../apps/api/src/modules/auth/demo-seed-data";
import { PG_OPTIONS } from "../packages/db/src/client";
import { loadEnvFileIntoProcess } from "../packages/db/src/load-env";

interface SeedCliOptions {
  email?: string;
  organizationId?: string;
  env: "development" | "test";
  help: boolean;
}

function readOptionValue(argv: string[], index: number, flag: string): string {
  const value = argv[index + 1];
  if (!value || value.startsWith("--")) {
    throw new Error(`${flag} 需要提供参数值`);
  }
  return value;
}

function parseArgs(argv: string[]): SeedCliOptions {
  let email: string | undefined;
  let organizationId: string | undefined;
  let env: "development" | "test" = "development";
  let help = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--") {
      continue;
    }
    if (arg === "--help" || arg === "-h") {
      help = true;
    } else if (arg === "--email") {
      email = readOptionValue(argv, i, "--email");
      i += 1;
    } else if (arg === "--org") {
      organizationId = readOptionValue(argv, i, "--org");
      i += 1;
    } else if (arg === "--env") {
      const value = readOptionValue(argv, i, "--env");
      if (value !== "development" && value !== "test") {
        throw new Error(`--env 仅支持 development 或 test，收到 "${value}"`);
      }
      env = value;
      i += 1;
    } else {
      throw new Error(`未知参数: ${arg}`);
    }
  }

  return { email, organizationId, env, help };
}

function printHelp(): void {
  console.log(
    [
      `用法: pnpm run seed:demo -- [选项]`,
      ``,
      `向指定已有组织导入最新的「${DEMO_PROJECT_NAME}」完整范本（40人五世世系 + 4篇原典谱文 + 1套苏式体示范谱书）。`,
      ``,
      `选项:`,
      `  --email <email>  按用户邮箱定位其所属首个活跃组织`,
      `  --org <orgId>    直接指定目标组织 UUID`,
      `  --env <env>      目标环境（development | test，默认 development）`,
      `  -h, --help       显示帮助`,
    ].join("\n"),
  );
}

async function resolveTarget(
  options: SeedCliOptions,
): Promise<{ userId: string; organizationId: string; organizationName: string }> {
  const connectionString =
    process.env.DATABASE_URL_ADMIN ?? process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("未配置 DATABASE_URL 或 DATABASE_URL_ADMIN");
  }

  const client = new Client({ connectionString, options: PG_OPTIONS });
  await client.connect();
  try {
    if (options.organizationId) {
      const res = await client.query<{
        user_id: string;
        organization_id: string;
        organization_name: string;
      }>(
        `SELECT om.user_id, o.id AS organization_id, o.name AS organization_name
           FROM organization o
           JOIN organization_member om ON om.organization_id = o.id
          WHERE o.id = $1 AND o.status = 'active'
          ORDER BY CASE om.role WHEN 'admin' THEN 0 WHEN 'editor' THEN 1 ELSE 2 END, om.created_at ASC
          LIMIT 1`,
        [options.organizationId],
      );
      const row = res.rows[0];
      if (!row) {
        throw new Error(`未找到活跃组织: ${options.organizationId}`);
      }
      return {
        userId: row.user_id,
        organizationId: row.organization_id,
        organizationName: row.organization_name,
      };
    }

    if (options.email) {
      const res = await client.query<{
        user_id: string;
        organization_id: string;
        organization_name: string;
      }>(
        `SELECT u.id AS user_id, o.id AS organization_id, o.name AS organization_name
           FROM auth."user" u
           JOIN organization_member om ON om.user_id = u.id
           JOIN organization o ON o.id = om.organization_id
          WHERE lower(u.email) = lower($1) AND o.status = 'active'
          ORDER BY om.created_at ASC
          LIMIT 1`,
        [options.email],
      );
      const row = res.rows[0];
      if (!row) {
        throw new Error(`未找到邮箱 ${options.email} 对应的活跃组织`);
      }
      return {
        userId: row.user_id,
        organizationId: row.organization_id,
        organizationName: row.organization_name,
      };
    }

    const res = await client.query<{
      user_id: string;
      organization_id: string;
      organization_name: string;
    }>(
      `SELECT om.user_id, o.id AS organization_id, o.name AS organization_name
         FROM organization o
         JOIN organization_member om ON om.organization_id = o.id
        WHERE o.status = 'active'
        ORDER BY o.created_at ASC, CASE om.role WHEN 'admin' THEN 0 WHEN 'editor' THEN 1 ELSE 2 END
        LIMIT 1`,
    );
    const row = res.rows[0];
    if (!row) {
      throw new Error("当前数据库中尚无活跃组织，请先注册登录或指定 --email / --org");
    }
    return {
      userId: row.user_id,
      organizationId: row.organization_id,
      organizationName: row.organization_name,
    };
  } finally {
    await client.end();
  }
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }

  await loadEnvFileIntoProcess(options.env);
  await loadEnvFileIntoProcess("local");
  const target = await resolveTarget(options);

  const { withTenantTransaction } = await import(
    "../apps/api/src/db/with-tenant-transaction"
  );
  const { seedDemoFamilyProjectInTx } = await import(
    "../apps/api/src/modules/auth/demo-seed"
  );

  const result = await withTenantTransaction(
    { userId: target.userId },
    async (db) =>
      seedDemoFamilyProjectInTx(db, target.organizationId, target.userId),
  );

  console.log(
    `已向组织「${target.organizationName}」(${target.organizationId}) 成功导入「${DEMO_PROJECT_NAME}」：`,
  );
  console.log(
    `  projectId=${result.projectId}, lineageId=${result.lineageId}, persons=${result.personCount}`,
  );
}

main().catch((error) => {
  console.error("[seed:demo] 导入失败:", error instanceof Error ? error.message : error);
  process.exit(1);
});
