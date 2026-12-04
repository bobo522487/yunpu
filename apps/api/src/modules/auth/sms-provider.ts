import { createHash, createHmac, randomUUID } from "node:crypto";
import type { SmsPurpose } from "@yunpu/shared";
import { config } from "../../config";
import type { AppEnv } from "../../env";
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

const ALIYUN_PNVS_HOST = "dypnsapi.aliyuncs.com";
const ALIYUN_PNVS_ENDPOINT = `https://${ALIYUN_PNVS_HOST}/`;
const ALIYUN_PNVS_VERSION = "2017-05-25";
const ALIYUN_PNVS_TIMEOUT_MS = 8_000;

type AliyunPnvsConfig = {
  accessKeyId: string;
  accessKeySecret: string;
  signName: string;
  templateCode: string;
  codeKey: string;
  minKey: string;
};

// 阿里云 OpenAPI V3 签名（ACS3-HMAC-SHA256）。
// 与官方 SDK 逐字对齐验证过；V1 查询签名对该接口会返回 SignatureDoesNotMatch。
function percentEncode(value: string): string {
  return encodeURIComponent(value)
    .replace(/\+/g, "%20")
    .replace(/\*/g, "%2A")
    .replace(/%7E/g, "~");
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function canonicalQueryString(params: Record<string, string>): string {
  return Object.entries(params)
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([key, value]) => `${percentEncode(key)}=${percentEncode(value)}`)
    .join("&");
}

function aliyunSignatureV3(args: {
  query: string;
  headers: Record<string, string>;
  secret: string;
}): { signature: string; signedHeaders: string } {
  const keys = Object.keys(args.headers).sort();
  const canonicalHeaders = keys
    .map((key) => `${key}:${args.headers[key]}\n`)
    .join("");
  const signedHeaders = keys.join(";");
  const canonicalRequest = [
    "POST",
    "/",
    args.query,
    canonicalHeaders,
    signedHeaders,
    args.headers["x-acs-content-sha256"],
  ].join("\n");
  const stringToSign = `ACS3-HMAC-SHA256\n${sha256Hex(canonicalRequest)}`;
  const signature = createHmac("sha256", args.secret)
    .update(stringToSign)
    .digest("hex");
  return { signature, signedHeaders };
}

// 阿里云要求 UTC ISO8601、秒级精度，形如 2026-12-03T07:05:00Z
function aliyunTimestamp(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
}

function readAliyunConfig(env: AppEnv): AliyunPnvsConfig {
  const accessKeyId = env.SMS_ALIYUN_ACCESS_KEY_ID;
  const accessKeySecret = env.SMS_ALIYUN_ACCESS_KEY_SECRET;
  const signName = env.SMS_ALIYUN_SIGN_NAME;
  const templateCode = env.SMS_ALIYUN_TEMPLATE_CODE;
  if (!accessKeyId || !accessKeySecret || !signName || !templateCode) {
    throw new AppError(
      "INTERNAL",
      "短信通道 aliyun 缺少配置：需要 SMS_ALIYUN_ACCESS_KEY_ID / SMS_ALIYUN_ACCESS_KEY_SECRET / SMS_ALIYUN_SIGN_NAME / SMS_ALIYUN_TEMPLATE_CODE",
    );
  }
  return {
    accessKeyId,
    accessKeySecret,
    signName,
    templateCode,
    codeKey: env.SMS_ALIYUN_TEMPLATE_CODE_KEY,
    minKey: env.SMS_ALIYUN_TEMPLATE_MIN_KEY,
  };
}

/**
 * 阿里云号码认证服务「短信认证」通道（SendSmsVerifyCode）。
 * 个人实名认证即可开通：免企业资质、免签名报备、免模板审核。
 * 验证码仍由本服务生成并校验，这里只借用平台预置的签名与模板完成下发。
 */
class AliyunSmsProvider implements SmsProvider {
  readonly name = "aliyun";
  private readonly settings: AliyunPnvsConfig;

  constructor(settings: AliyunPnvsConfig) {
    this.settings = settings;
  }

  async send(payload: SmsSendPayload): Promise<SmsProviderResult> {
    const templateParam = JSON.stringify({
      [this.settings.codeKey]: payload.code,
      [this.settings.minKey]: String(
        Math.max(1, Math.ceil(payload.expiresInSeconds / 60)),
      ),
    });

    const params: Record<string, string> = {
      CodeLength: "6",
      CodeType: "1",
      CountryCode: "86",
      DuplicatePolicy: "1",
      Interval: "60",
      PhoneNumber: payload.phone,
      ReturnVerifyCode: "false",
      SignName: this.settings.signName,
      TemplateCode: this.settings.templateCode,
      TemplateParam: templateParam,
      ValidTime: String(payload.expiresInSeconds),
    };
    if (payload.requestId) {
      params.OutId = payload.requestId;
    }

    const query = canonicalQueryString(params);
    const signedHeaderValues: Record<string, string> = {
      host: ALIYUN_PNVS_HOST,
      "x-acs-action": "SendSmsVerifyCode",
      "x-acs-content-sha256": sha256Hex(""),
      "x-acs-date": aliyunTimestamp(),
      "x-acs-signature-nonce": randomUUID().replace(/-/g, ""),
      "x-acs-version": ALIYUN_PNVS_VERSION,
    };
    const { signature, signedHeaders } = aliyunSignatureV3({
      query,
      headers: signedHeaderValues,
      secret: this.settings.accessKeySecret,
    });

    try {
      const response = await fetch(`${ALIYUN_PNVS_ENDPOINT}?${query}`, {
        method: "POST",
        headers: {
          accept: "application/json",
          authorization: `ACS3-HMAC-SHA256 Credential=${this.settings.accessKeyId},SignedHeaders=${signedHeaders},Signature=${signature}`,
          "x-acs-action": signedHeaderValues["x-acs-action"],
          "x-acs-content-sha256": signedHeaderValues["x-acs-content-sha256"],
          "x-acs-date": signedHeaderValues["x-acs-date"],
          "x-acs-signature-nonce": signedHeaderValues["x-acs-signature-nonce"],
          "x-acs-version": signedHeaderValues["x-acs-version"],
        },
        signal: AbortSignal.timeout(ALIYUN_PNVS_TIMEOUT_MS),
      });
      const body = (await response.json().catch(() => null)) as {
        Code?: string;
        code?: string;
        Message?: string;
        message?: string;
        RequestId?: string;
        requestId?: string;
        Success?: boolean;
        success?: boolean;
      } | null;
      const resultCode = body?.Code ?? body?.code;
      const resultMessage = body?.Message ?? body?.message;
      if (
        !response.ok ||
        !body ||
        resultCode?.toUpperCase() !== "OK" ||
        body.Success === false ||
        body.success === false
      ) {
        logEvent({
          event: "auth.sms.provider_failed",
          request_id: payload.requestId,
          result: "failed",
          reason: `${this.name}:${resultCode ?? `http_${response.status}`}`,
          // 原样保留平台返回，便于区分签名错误/频控/余额不足等；redact() 统一脱敏
          provider_code: resultCode,
          provider_message: resultMessage,
          provider_request_id: body?.RequestId ?? body?.requestId,
          http_status: response.status,
        });
        throw new AppError(
          "INTERNAL",
          "短信发送失败，请稍后重试或改用其他登录方式",
        );
      }
    } catch (error) {
      if (error instanceof AppError) throw error;
      logEvent({
        event: "auth.sms.provider_failed",
        request_id: payload.requestId,
        result: "failed",
        reason: `${this.name}:network_error`,
      });
      throw new AppError("INTERNAL", "短信服务暂时不可用，请稍后重试");
    }

    return {};
  }
}

class UnconfiguredCloudSmsProvider implements SmsProvider {
  readonly name = "tencent";

  async send(): Promise<SmsProviderResult> {
    throw new AppError(
      "INTERNAL",
      "短信通道 tencent 尚未实现：腾讯云国内短信要求企业主体完成签名实名报备，个人账号无法通过；请改用 SMS_PROVIDER=aliyun",
    );
  }
}

let activeProvider: SmsProvider | null = null;

export function getSmsProvider(): SmsProvider {
  if (activeProvider) return activeProvider;
  const env = config();
  if (env.SMS_PROVIDER === "aliyun") {
    activeProvider = new AliyunSmsProvider(readAliyunConfig(env));
  } else if (env.SMS_PROVIDER === "tencent") {
    activeProvider = new UnconfiguredCloudSmsProvider();
  } else {
    activeProvider = new ConsoleSmsProvider();
  }
  return activeProvider;
}
