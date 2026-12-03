import { loadEnvFileIntoProcess } from "../packages/db/src/load-env";

function printHelp(): void {
  console.log(`用法: pnpm sms:check <手机号>

用当前 SMS_PROVIDER 通道真实发送一条验证码，用来验证密钥、签名和模板是否配置正确。
依赖 .env.development（由 scripts/env.sh up development 生成，或在 shell 里直接 export）。`);
}

function validPhone(phone: string): boolean {
  return /^1[3-9]\d{9}$/.test(phone);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args[0] === "--help" || args[0] === "-h") {
    printHelp();
    return;
  }
  const phone = args[0];
  if (!phone || !validPhone(phone)) {
    console.error("[sms:check] 请提供合法的 11 位手机号");
    printHelp();
    process.exit(1);
  }

  await loadEnvFileIntoProcess("development");

  const { config } = await import("../apps/api/src/config");
  const { getSmsProvider } = await import(
    "../apps/api/src/modules/auth/sms-provider"
  );

  const env = config();
  const provider = getSmsProvider();
  if (env.SMS_PROVIDER === "console") {
    console.log(
      "[sms:check] 当前 SMS_PROVIDER=console，只会写日志不会真发短信。",
    );
  }

  const code = String(Math.floor(100000 + Math.random() * 900000));
  const startedAt = Date.now();
  await provider.send({
    phone,
    code,
    purpose: "login",
    expiresInSeconds: 300,
  });

  console.log(
    `[sms:check] ${provider.name} 通道已受理，耗时 ${Date.now() - startedAt}ms，接收号码 ${phone.slice(0, 3)}****${phone.slice(-4)}`,
  );
  console.log(`[sms:check] 本次下发的验证码: ${code}（5 分钟内有效）`);
}

main().catch((error) => {
  console.error(
    "[sms:check] 发送失败:",
    error instanceof Error ? error.message : error,
  );
  process.exit(1);
});
