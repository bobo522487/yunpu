import { authAccount, authUser, authVerification } from "@yunpu/db";
import type {
  CreateWechatQrInput,
  WechatDevActionInput,
  WechatMpConfirmInput,
  WechatQrInit,
  WechatQrStatus,
} from "@yunpu/shared";
import { and, eq } from "drizzle-orm";
import { AppError, tryMapDatabaseError } from "../../lib/errors";
import { uuidv7 } from "../../lib/ids";
import { logEvent } from "../../lib/logger";
import {
  defaultWechatMpGateway,
  type WechatMpGateway,
} from "../../lib/wechat-mp-gateway";
import { authDb } from "./better-auth";
import {
  deleteAuthUser,
  provisionNewUser,
  provisionWithInvite,
} from "./provisioning";
import type { AuthResponse, InviteResult } from "./service";
import {
  issueSessionHeaders,
  syntheticWechatEmail,
  toPublicEmail,
} from "./session-issuer";
import {
  type ConfirmedWechatLoginProfile,
  createWechatQrTicketService,
  type WechatTicketStore,
} from "./wechat-qr-ticket";

export {
  exchangeMiniProgramSession,
  loginMiniProgram,
} from "./wechat-mp-session";

function createAuthDbWechatTicketStore(): WechatTicketStore {
  return {
    async findByIdentifier(identifier) {
      const [record] = await authDb
        .select({
          id: authVerification.id,
          identifier: authVerification.identifier,
          value: authVerification.value,
          expiresAt: authVerification.expiresAt,
        })
        .from(authVerification)
        .where(eq(authVerification.identifier, identifier))
        .limit(1);
      return record ?? null;
    },
    async insert(record) {
      await authDb.insert(authVerification).values(record);
    },
    async updateValue(id, value, updatedAt) {
      await authDb
        .update(authVerification)
        .set({ value, updatedAt })
        .where(eq(authVerification.id, id));
    },
    async deleteById(id) {
      const deleted = await authDb
        .delete(authVerification)
        .where(eq(authVerification.id, id))
        .returning({ id: authVerification.id });
      return deleted.length > 0;
    },
    async deleteByIdentifier(identifier) {
      await authDb
        .delete(authVerification)
        .where(eq(authVerification.identifier, identifier));
    },
  };
}

const qrTicketService = createWechatQrTicketService({
  store: createAuthDbWechatTicketStore(),
});

export async function createWechatQrSession(
  input: CreateWechatQrInput,
  requestId?: string,
  mpGateway: WechatMpGateway = defaultWechatMpGateway,
): Promise<WechatQrInit> {
  return qrTicketService.createWechatQrSession(input, requestId, mpGateway);
}

export async function markMiniProgramQrScanned(
  ticketOrCode: string,
  requestId?: string,
  rateLimitKey?: string,
): Promise<{
  status: "scanned" | "expired";
  purpose?: "login" | "bind";
  ticket?: string;
}> {
  return qrTicketService.markMiniProgramQrScanned(
    ticketOrCode,
    requestId,
    rateLimitKey,
  );
}

export async function confirmMiniProgramQr(
  input: WechatMpConfirmInput,
  requestId?: string,
  mpGateway: WechatMpGateway = defaultWechatMpGateway,
  rateLimitKey?: string,
): Promise<{ status: "confirmed" | "expired"; purpose?: "login" | "bind" }> {
  return qrTicketService.confirmMiniProgramQr(
    input,
    requestId,
    mpGateway,
    rateLimitKey,
  );
}

export async function applyWechatDevAction(
  input: WechatDevActionInput,
  requestId?: string,
): Promise<WechatQrStatus> {
  return qrTicketService.applyWechatDevAction(input, requestId);
}

export async function handleWechatOAuthCallback(
  code: string,
  state: string,
  requestId?: string,
): Promise<{ ok: boolean; message: string }> {
  return qrTicketService.handleWechatOAuthCallback(code, state, requestId);
}

export async function pollWechatQrStatus(
  ticket: string,
  meta?: {
    ipAddress?: string | null;
    userAgent?: string | null;
    requestId?: string;
  },
): Promise<{ status: WechatQrStatus; headers?: Headers }> {
  return qrTicketService.pollWechatQrStatus(ticket, (profile) =>
    findOrCreateWechatUser(profile, meta),
  );
}

export async function consumeConfirmedWechatTicket(
  ticket: string,
): Promise<{ wechatAccountId: string; nickname: string }> {
  return qrTicketService.consumeConfirmedWechatTicket(ticket);
}

async function findOrCreateWechatUser(
  profile: ConfirmedWechatLoginProfile,
  meta?: {
    ipAddress?: string | null;
    userAgent?: string | null;
    requestId?: string;
  },
): Promise<AuthResponse> {
  const [linked] = await authDb
    .select({
      userId: authAccount.userId,
    })
    .from(authAccount)
    .where(
      and(
        eq(authAccount.providerId, "wechat"),
        eq(authAccount.accountId, profile.wechatAccountId),
      ),
    )
    .limit(1);

  if (linked) {
    const [existingUser] = await authDb
      .select()
      .from(authUser)
      .where(eq(authUser.id, linked.userId))
      .limit(1);
    if (existingUser) {
      const headers = await issueSessionHeaders(existingUser.id, meta);
      logEvent({
        event: "auth.wechat.signed_in",
        request_id: meta?.requestId,
        user_id: existingUser.id,
        result: "ok",
      });
      return {
        user: {
          id: existingUser.id,
          email: toPublicEmail(existingUser.email),
          name: existingUser.name,
          phoneNumber: existingUser.phoneNumber,
        },
        headers,
      };
    }
  }

  // 首次微信扫码：免强绑直接自动建号并进入工作区
  const userId = uuidv7();
  const now = new Date();
  const internalEmail = syntheticWechatEmail(profile.wechatAccountId);

  try {
    await authDb.insert(authUser).values({
      id: userId,
      name: profile.nickname,
      email: internalEmail,
      emailVerified: false,
      image: profile.avatarUrl,
      createdAt: now,
      updatedAt: now,
    });

    await authDb.insert(authAccount).values({
      id: uuidv7(),
      providerId: "wechat",
      accountId: profile.wechatAccountId,
      userId,
      createdAt: now,
      updatedAt: now,
    });
  } catch (error) {
    const mapped = tryMapDatabaseError(error);
    if (mapped) throw mapped;
    throw error;
  }

  try {
    let invite: InviteResult;
    if (profile.inviteToken) {
      const outcome = await provisionWithInvite(userId, profile.inviteToken);
      invite = { accepted: outcome.accepted, reason: outcome.reason };
    } else {
      await provisionNewUser(userId);
      invite = { accepted: false };
    }

    const headers = await issueSessionHeaders(userId, meta);
    logEvent({
      event: "auth.wechat.registered",
      request_id: meta?.requestId,
      user_id: userId,
      result: "ok",
    });

    return {
      user: {
        id: userId,
        email: "",
        name: profile.nickname,
        phoneNumber: null,
      },
      invite,
      headers,
    };
  } catch (error) {
    try {
      await deleteAuthUser(userId);
    } catch {
      // ignore cleanup error
    }
    const mapped =
      error instanceof AppError ? error : tryMapDatabaseError(error);
    if (mapped) throw mapped;
    throw error;
  }
}
