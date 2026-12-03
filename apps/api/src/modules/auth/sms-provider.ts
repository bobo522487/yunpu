import type { SmsPurpose } from "@yunpu/shared";
import { config } from "../../config";
import { AppError } from "../../lib/errors";
import { logEvent } from "../../lib/logger";

export interface SmsSendPayload {
  phone: string;
  code: string;
  purpose: SmsPurpose;
  expiresInSeconds: number;
  requestId?: string;
}

export interface SmsProviderResult {
  devCode?: string;
}

export interface SmsProvider {
  readonly name: string;
  send(payload: SmsSendPayload): Promise<SmsProviderResult>;
}

class ConsoleSmsProvider implements SmsProvider {
  readonly name = "console";

  async send(payload: SmsSendPayload): Promise<SmsProviderResult> {
    logEvent({
      event: "auth.sms.dev_dispatched",
      request_id: payload.requestId,
      result: "ok",
      reason: `${payload.purpose}:${payload.phone.slice(0, 3)}****${payload.phone.slice(-4)} code=${payload.code}`,
    });
    return { devCode: payload.code };
  }
}

class UnconfiguredCloudSmsProvider implements SmsProvider {
  readonly name: "aliyun" | "tencent";
  constructor(name: "aliyun" | "tencent") {
    this.name = name;
  }

  async send(): Promise<SmsProviderResult> {
    throw new AppError(
      "INTERNAL",
      `短信通道 ${this.name} 尚未配置生产密钥，请先配置环境变量或切换为 console 开发通道`,
    );
  }
}

let activeProvider: SmsProvider | null = null;

export function getSmsProvider(): SmsProvider {
  if (activeProvider) return activeProvider;
  const providerName = config().SMS_PROVIDER;
  if (providerName === "aliyun" || providerName === "tencent") {
    activeProvider = new UnconfiguredCloudSmsProvider(providerName);
  } else {
    activeProvider = new ConsoleSmsProvider();
  }
  return activeProvider;
}
