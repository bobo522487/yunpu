import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type {
  CensusAnchorRelation,
  CensusHouseholdPayload,
  CensusMemberPayload,
} from "@yunpu/shared";
import {
  decryptSensitiveValue,
  encryptSensitiveValue,
  maskSensitiveValue,
} from "../../lib/pii-crypto";

const MP_TOKEN_VERSION = "v1";
const DEFAULT_MP_TOKEN_TTL_SECONDS = 2 * 60 * 60; // 2 hours
const H5_SUBMITTER_KEY_PREFIX = "h5:";
const CENSUS_PHONE_LOOKUP_PREFIX = "census:phone-key:";
const H5_SUBMITTER_NONCE_RE = /^[a-f0-9]{64}$/;
const H5_SUBMITTER_SIG_RE = /^[a-f0-9]{32}$/;

export interface MpCensusTokenClaims {
  openid: string;
  exp: number;
  submitterToken?: string;
}

function resolveSigningSecret(secretOverride?: string): string {
  return (
    secretOverride ??
    process.env.BETTER_AUTH_SECRET ??
    "yunpu-dev-mp-census-token-secret!"
  );
}

function hmacHexPrefix(
  domain: string,
  value: string,
  length: number,
  secretOverride?: string,
): string {
  return createHmac("sha256", resolveSigningSecret(secretOverride))
    .update(`${domain}:${value}`, "utf8")
    .digest("hex")
    .slice(0, length);
}

/**
 * 签发服务端带签名的 H5 采丁提交者令牌（`<64-hex-nonce>.<32-hex-hmac>`），
 * 防止客户端伪造任意字符串撞库。
 */
export function generateH5SubmitterToken(options?: {
  secret?: string;
}): string {
  const nonce = randomBytes(32).toString("hex");
  const sig = hmacHexPrefix("census:h5-token", nonce, 32, options?.secret);
  return `${nonce}.${sig}`;
}

export function verifyH5SubmitterToken(
  token: string | undefined | null,
  options?: { secret?: string },
): string | null {
  if (!token) return null;
  const trimmed = token.trim();
  const dot = trimmed.indexOf(".");
  if (dot <= 0) return null;
  const nonce = trimmed.slice(0, dot);
  const sig = trimmed.slice(dot + 1);
  if (!H5_SUBMITTER_NONCE_RE.test(nonce) || !H5_SUBMITTER_SIG_RE.test(sig)) {
    return null;
  }
  const expected = hmacHexPrefix("census:h5-token", nonce, 32, options?.secret);
  const actualBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  if (
    actualBuf.length !== expectedBuf.length ||
    !timingSafeEqual(actualBuf, expectedBuf)
  ) {
    return null;
  }
  return trimmed;
}

export function deriveH5SubmitterKey(
  submitterToken: string,
  options?: { secret?: string },
): string {
  const digest = hmacHexPrefix(
    "census:h5-submitter",
    submitterToken.trim(),
    32,
    options?.secret,
  );
  return `${H5_SUBMITTER_KEY_PREFIX}${digest}`;
}

export function parsePhoneRecoveryRecord(raw: string): {
  submitterKey: string;
  submitterToken: string | null;
} {
  const trimmed = raw.trim();
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as {
        submitterKey?: unknown;
        submitterToken?: unknown;
      };
      if (
        typeof parsed.submitterKey === "string" &&
        parsed.submitterKey.length > 0
      ) {
        return {
          submitterKey: parsed.submitterKey,
          submitterToken:
            typeof parsed.submitterToken === "string" &&
            parsed.submitterToken.length > 0
              ? parsed.submitterToken
              : null,
        };
      }
    } catch {
      // Fall through to legacy plain string handling
    }
  }
  return { submitterKey: trimmed, submitterToken: null };
}

/** 使用服务端密钥 HMAC-SHA256 哈希手机号，避免 11 位手机号空间离线撞库。 */
export function deriveCensusPhoneLookupId(
  phone: string,
  options?: { secret?: string },
): string {
  const digest = hmacHexPrefix(
    "census:phone-lookup",
    phone.trim(),
    32,
    options?.secret,
  );
  return `${CENSUS_PHONE_LOOKUP_PREFIX}${digest}`;
}

/**
 * 签发采丁无状态短期会话令牌（HMAC-SHA256），仅携带提交者标识与过期时间，
 * 避免无 project_member 身份的扫码宗亲创建平台账号。
 */
export function signMpCensusToken(
  openid: string,
  options?: {
    secret?: string;
    ttlSeconds?: number;
    nowMs?: number;
    submitterToken?: string | null;
  },
): { mpToken: string; expiresAt: string } {
  const nowMs = options?.nowMs ?? Date.now();
  const ttlSeconds = options?.ttlSeconds ?? DEFAULT_MP_TOKEN_TTL_SECONDS;
  const exp = Math.floor(nowMs / 1000) + ttlSeconds;
  const body: MpCensusTokenClaims = { openid, exp };
  if (options?.submitterToken) {
    body.submitterToken = options.submitterToken;
  }
  const payload = Buffer.from(JSON.stringify(body), "utf8").toString(
    "base64url",
  );
  const sig = createHmac("sha256", resolveSigningSecret(options?.secret))
    .update(`${MP_TOKEN_VERSION}.${payload}`, "utf8")
    .digest("base64url");
  return {
    mpToken: `${MP_TOKEN_VERSION}.${payload}.${sig}`,
    expiresAt: new Date(exp * 1000).toISOString(),
  };
}

export function verifyMpCensusToken(
  token: string,
  options?: { secret?: string; nowMs?: number },
): MpCensusTokenClaims | null {
  const parts = token.trim().split(".");
  if (parts.length !== 3) return null;
  const [version, payload, sig] = parts;
  if (version !== MP_TOKEN_VERSION || !payload || !sig) return null;

  const expected = createHmac("sha256", resolveSigningSecret(options?.secret))
    .update(`${version}.${payload}`, "utf8")
    .digest();
  let actual: Buffer;
  try {
    actual = Buffer.from(sig, "base64url");
  } catch {
    return null;
  }
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as Partial<MpCensusTokenClaims>;
    if (
      typeof parsed.openid !== "string" ||
      parsed.openid.trim().length === 0 ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }
    const nowSec = Math.floor((options?.nowMs ?? Date.now()) / 1000);
    if (parsed.exp <= nowSec) {
      return null;
    }
    return {
      openid: parsed.openid,
      exp: parsed.exp,
      ...(typeof parsed.submitterToken === "string" &&
      parsed.submitterToken.length > 0
        ? { submitterToken: parsed.submitterToken }
        : {}),
    };
  } catch {
    return null;
  }
}

export interface CensusMemberSensitiveFields {
  phone?: string;
  idCard?: string;
  currentResidence?: string;
}

export interface CensusHouseholdSensitiveBundle {
  mainPerson?: CensusMemberSensitiveFields;
  spouse?: CensusMemberSensitiveFields;
  children?: Record<string, CensusMemberSensitiveFields>;
}

export interface CensusMemberPublicPayload {
  displayName: string;
  sex: CensusMemberPayload["sex"];
  generationWord?: string | null;
  courtesyName?: string | null;
  artName?: string | null;
  isLiving: boolean;
  birthDate?: string | null;
  deathDate?: string | null;
  education?: string | null;
  occupation?: string | null;
  biography?: string | null;
  avatarMediaId?: string | null;
  hasPhone: boolean;
  phoneMasked?: string | null;
  hasIdCard: boolean;
  idCardMasked?: string | null;
  hasCurrentResidence: boolean;
}

export interface CensusHouseholdPublicPayload {
  relationToAnchor: CensusHouseholdPayload["relationToAnchor"];
  relationNote?: string | null;
  mainPerson: CensusMemberPublicPayload;
  spouse: CensusMemberPublicPayload | null;
  children: CensusMemberPublicPayload[];
}

function splitMemberSensitive(
  member: CensusMemberPayload,
  collectIdCard: boolean,
): {
  publicMember: CensusMemberPublicPayload;
  sensitive: CensusMemberSensitiveFields | null;
} {
  const phone = member.phone?.trim() || undefined;
  const idCard = collectIdCard ? member.idCard?.trim() || undefined : undefined;
  const currentResidence = member.currentResidence?.trim() || undefined;

  const sensitive: CensusMemberSensitiveFields = {};
  if (phone) sensitive.phone = phone;
  if (idCard) sensitive.idCard = idCard;
  if (currentResidence) sensitive.currentResidence = currentResidence;

  const hasSensitive = Object.keys(sensitive).length > 0;

  return {
    publicMember: {
      displayName: member.displayName.trim(),
      sex: member.sex,
      generationWord: member.generationWord?.trim() || null,
      courtesyName: member.courtesyName?.trim() || null,
      artName: member.artName?.trim() || null,
      isLiving: member.isLiving ?? true,
      birthDate: member.birthDate?.trim() || null,
      deathDate: member.deathDate?.trim() || null,
      education: member.education?.trim() || null,
      occupation: member.occupation?.trim() || null,
      biography: member.biography?.trim() || null,
      avatarMediaId: member.avatarMediaId ?? null,
      hasPhone: Boolean(phone),
      phoneMasked: phone ? maskSensitiveValue("phone", phone) : null,
      hasIdCard: Boolean(idCard),
      idCardMasked: idCard ? maskSensitiveValue("id_card", idCard) : null,
      hasCurrentResidence: Boolean(currentResidence),
    },
    sensitive: hasSensitive ? sensitive : null,
  };
}

/**
 * 将整户申报载荷拆分为：
 * 1) 不含任何明文手机号/身份证号/详细住址的 `publicPayload`（落库 jsonb）
 * 2) 经 AES-256-GCM 加密的 `sensitivePayloadEnc`（落库 bytea）
 */
export function sealCensusHouseholdPayload(
  household: CensusHouseholdPayload,
  options: {
    collectIdCard: boolean;
    encryptionKey: Buffer;
  },
): {
  publicPayload: CensusHouseholdPublicPayload;
  sensitivePayloadEnc: Buffer | null;
  memberCount: number;
} {
  const sensitiveBundle: CensusHouseholdSensitiveBundle = {};

  const mainSplit = splitMemberSensitive(
    household.mainPerson,
    options.collectIdCard,
  );
  if (mainSplit.sensitive) {
    sensitiveBundle.mainPerson = mainSplit.sensitive;
  }

  let spousePublic: CensusMemberPublicPayload | null = null;
  if (household.spouse) {
    const spouseSplit = splitMemberSensitive(
      household.spouse,
      options.collectIdCard,
    );
    spousePublic = spouseSplit.publicMember;
    if (spouseSplit.sensitive) {
      sensitiveBundle.spouse = spouseSplit.sensitive;
    }
  }

  const childrenPublic: CensusMemberPublicPayload[] = [];
  const childrenSensitive: Record<string, CensusMemberSensitiveFields> = {};
  (household.children ?? []).forEach((child, index) => {
    const childSplit = splitMemberSensitive(child, options.collectIdCard);
    childrenPublic.push(childSplit.publicMember);
    if (childSplit.sensitive) {
      childrenSensitive[String(index)] = childSplit.sensitive;
    }
  });
  if (Object.keys(childrenSensitive).length > 0) {
    sensitiveBundle.children = childrenSensitive;
  }

  const hasAnySensitive = Object.keys(sensitiveBundle).length > 0;
  const sensitivePayloadEnc = hasAnySensitive
    ? encryptSensitiveValue(
        JSON.stringify(sensitiveBundle),
        options.encryptionKey,
      )
    : null;

  const memberCount = 1 + (spousePublic ? 1 : 0) + childrenPublic.length;

  return {
    publicPayload: {
      relationToAnchor: household.relationToAnchor,
      relationNote: household.relationNote?.trim() || null,
      mainPerson: mainSplit.publicMember,
      spouse: spousePublic,
      children: childrenPublic,
    },
    sensitivePayloadEnc,
    memberCount,
  };
}

export function openCensusSensitivePayload(
  sensitivePayloadEnc: Buffer | null | undefined,
  encryptionKey: Buffer,
): CensusHouseholdSensitiveBundle {
  if (!sensitivePayloadEnc || sensitivePayloadEnc.length === 0) {
    return {};
  }
  const plain = decryptSensitiveValue(sensitivePayloadEnc, encryptionKey);
  return JSON.parse(plain) as CensusHouseholdSensitiveBundle;
}

export interface FlattenedSubmissionMember {
  memberKey: string;
  role: "main" | "spouse" | "child";
  roleLabel: string;
  pub: CensusMemberPublicPayload;
  sens: CensusMemberSensitiveFields;
  incoming: CensusMemberPayload;
}

const FALLBACK_MAIN_MEMBER: CensusMemberPublicPayload = {
  displayName: "未命名",
  sex: "unknown",
  isLiving: true,
  hasPhone: false,
  hasIdCard: false,
  hasCurrentResidence: false,
};

function rehydrateMemberPayload(
  pub: CensusMemberPublicPayload,
  sens?: CensusMemberSensitiveFields,
): CensusMemberPayload {
  return {
    displayName: pub.displayName,
    sex: pub.sex,
    generationWord: pub.generationWord ?? null,
    courtesyName: pub.courtesyName ?? null,
    artName: pub.artName ?? null,
    isLiving: pub.isLiving ?? true,
    birthDate: pub.birthDate ?? null,
    deathDate: pub.deathDate ?? null,
    education: pub.education ?? null,
    occupation: pub.occupation ?? null,
    currentResidence: sens?.currentResidence ?? null,
    biography: pub.biography ?? null,
    phone: sens?.phone ?? null,
    idCard: sens?.idCard ?? null,
    avatarMediaId: pub.avatarMediaId ?? null,
  };
}

/** 归一化落库的公开整户 JSONB，缺省字段补齐安全默认值。 */
export function parseCensusPublicPayload(
  raw: unknown,
  fallbackRelation: CensusAnchorRelation = "child",
  fallbackNote: string | null = null,
): CensusHouseholdPublicPayload {
  const obj = (raw ?? {}) as Partial<CensusHouseholdPublicPayload>;
  return {
    relationToAnchor: obj.relationToAnchor ?? fallbackRelation,
    relationNote: obj.relationNote ?? fallbackNote,
    mainPerson: obj.mainPerson ?? FALLBACK_MAIN_MEMBER,
    spouse: obj.spouse ?? null,
    children: Array.isArray(obj.children) ? obj.children : [],
  };
}

/** 解密并还原完整整户载荷（供 H5 回显/修改申报使用）。 */
export function rehydrateCensusHousehold(
  rawPublic: unknown,
  sensitivePayloadEnc: Buffer | null | undefined,
  encryptionKey: Buffer,
  fallbackRelation: CensusAnchorRelation = "child",
  fallbackNote: string | null = null,
): { household: CensusHouseholdPayload; memberCount: number } {
  const pub = parseCensusPublicPayload(
    rawPublic,
    fallbackRelation,
    fallbackNote,
  );
  const sens = openCensusSensitivePayload(sensitivePayloadEnc, encryptionKey);
  const mainPerson = rehydrateMemberPayload(pub.mainPerson, sens.mainPerson);
  const spouse = pub.spouse
    ? rehydrateMemberPayload(pub.spouse, sens.spouse)
    : null;
  const children = pub.children.map((child, idx) =>
    rehydrateMemberPayload(child, sens.children?.[String(idx)]),
  );

  return {
    household: {
      relationToAnchor: pub.relationToAnchor,
      relationNote: pub.relationNote ?? null,
      mainPerson,
      spouse,
      children,
    },
    memberCount: 1 + (spouse ? 1 : 0) + children.length,
  };
}

/** 解密并展平为按 memberKey 索引的成员列表（供 PC 审核详情与事务入谱共用）。 */
export function flattenCensusHousehold(
  rawPublic: unknown,
  sensitivePayloadEnc: Buffer | null | undefined,
  encryptionKey: Buffer,
): {
  publicPayload: CensusHouseholdPublicPayload;
  members: FlattenedSubmissionMember[];
} {
  const publicPayload = parseCensusPublicPayload(rawPublic);
  const sens = openCensusSensitivePayload(sensitivePayloadEnc, encryptionKey);

  const buildItem = (
    memberKey: string,
    role: "main" | "spouse" | "child",
    roleLabel: string,
    memberPub: CensusMemberPublicPayload,
    memberSens: CensusMemberSensitiveFields | undefined,
  ): FlattenedSubmissionMember => {
    const safeSens = memberSens ?? {};
    return {
      memberKey,
      role,
      roleLabel,
      pub: memberPub,
      sens: safeSens,
      incoming: rehydrateMemberPayload(memberPub, safeSens),
    };
  };

  const members: FlattenedSubmissionMember[] = [
    buildItem(
      "main",
      "main",
      "本人",
      publicPayload.mainPerson,
      sens.mainPerson,
    ),
  ];
  if (publicPayload.spouse) {
    members.push(
      buildItem("spouse", "spouse", "配偶", publicPayload.spouse, sens.spouse),
    );
  }
  publicPayload.children.forEach((child, idx) => {
    members.push(
      buildItem(
        `child_${idx}`,
        "child",
        `子女 ${idx + 1}`,
        child,
        sens.children?.[String(idx)],
      ),
    );
  });

  return { publicPayload, members };
}
