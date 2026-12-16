import { Hono } from "hono";
import { createContractBinder } from "../../lib/contract";
import { AppError } from "../../lib/errors";
import { appendSetCookie } from "../../lib/http";
import {
  assertLoginAllowed,
  clearLoginRateLimits,
  loginLimits,
  sourceAddress,
} from "../../middleware/login-rate-limit";
import type { ApiEnv } from "../../types";
import { getSessionView, register, signIn, signOut } from "./service";
import {
  resetPasswordWithSms,
  sendSmsCode,
  signInWithSms,
} from "./sms-service";
import {
  defaultWechatQrTicketService,
  exchangeMiniProgramSession,
  findOrCreateWechatUser,
  loginMiniProgram,
} from "./wechat-mp-session";

export const authRouter = new Hono<ApiEnv>();
const route = createContractBinder(
  authRouter,
  "apps/api/src/modules/auth/router.ts",
);

route.public("post", "/sign-up", async (c, { body }) => {
  const result = await register(body, c.get("requestId"));
  appendSetCookie(c, result.headers);

  return c.json(
    {
      ok: true,
      data: {
        user: result.user,
        invite: result.invite,
      },
    },
    201,
  );
});

route.public("post", "/sign-in", async (c, { body }) => {
  const address = sourceAddress(c);
  const limits = loginLimits(body.email, address);
  for (const { limiter, key } of limits) {
    assertLoginAllowed(limiter, key);
  }

  try {
    const result = await signIn(body, c.get("requestId"));
    clearLoginRateLimits(body.email, address);
    appendSetCookie(c, result.headers);
    return c.json({
      ok: true,
      data: {
        user: result.user,
      },
    });
  } catch (error) {
    if (error instanceof AppError && error.code === "UNAUTHORIZED") {
      for (const { limiter, key } of limits) {
        limiter.recordFailure(key);
      }
    }
    throw error;
  }
});

route("post", "/sign-out", async (c, { user }) => {
  const headers = await signOut(c.req.raw.headers, {
    requestId: c.get("requestId"),
    userId: user.id,
  });
  appendSetCookie(c, headers);
  return c.json({ ok: true, data: { signedOut: true } });
});

route.public("get", "/session", async (c) => {
  const view = await getSessionView(c.get("user"));
  if (!view) {
    return c.json({
      ok: true,
      data: { user: null },
    });
  }
  return c.json({
    ok: true,
    data: {
      user: view.user,
    },
  });
});

route.public("post", "/sms/send", async (c, { body }) => {
  const data = await sendSmsCode(body, {
    ipAddress: sourceAddress(c),
    requestId: c.get("requestId"),
  });
  return c.json({ ok: true, data });
});

route.public("post", "/sms/sign-in", async (c, { body }) => {
  const result = await signInWithSms(body, {
    ipAddress: sourceAddress(c),
    userAgent: c.req.header("user-agent") ?? null,
    requestId: c.get("requestId"),
  });
  appendSetCookie(c, result.headers);
  return c.json({
    ok: true,
    data: {
      user: result.user,
      invite: result.invite,
    },
  });
});

route.public("post", "/sms/reset-password", async (c, { body }) => {
  await resetPasswordWithSms(body, { requestId: c.get("requestId") });
  return c.json({ ok: true, data: { reset: true as const } });
});

route.public("post", "/wechat/qr", async (c, { body }) => {
  const data = await defaultWechatQrTicketService.createWechatQrSession(
    body,
    c.get("requestId"),
  );
  return c.json({ ok: true, data });
});

route.public("get", "/wechat/qr/:ticket", async (c, { params }) => {
  const meta = {
    ipAddress: sourceAddress(c),
    userAgent: c.req.header("user-agent") ?? null,
    requestId: c.get("requestId"),
  };
  const { status, headers } =
    await defaultWechatQrTicketService.pollWechatQrStatus(
      params.ticket,
      (profile) => findOrCreateWechatUser(profile, meta),
    );
  if (headers) {
    appendSetCookie(c, headers);
  }
  return c.json({ ok: true, data: status });
});

route.public("post", "/wechat/dev-action", async (c, { body }) => {
  const data = await defaultWechatQrTicketService.applyWechatDevAction(
    body,
    c.get("requestId"),
  );
  return c.json({ ok: true, data });
});

route.public("get", "/wechat/callback", async (c, { query }) => {
  const outcome = await defaultWechatQrTicketService.handleWechatOAuthCallback(
    query.code,
    query.state,
    c.get("requestId"),
  );
  const safeMsg = outcome.message.replace(/[<>&"']/g, "");
  return c.html(
    `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"/><title>云谱微信授权</title></head><body style="font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#f8fafc;color:#0f172a;"><div style="text-align:center;padding:32px;"><p style="font-size:16px;font-weight:600;">${safeMsg}</p></div></body></html>`,
  );
});

route.public("post", "/wechat/miniprogram/scan", async (c, { body }) => {
  const data = await defaultWechatQrTicketService.markMiniProgramQrScanned(
    body.shortCode ?? body.ticket ?? "",
    c.get("requestId"),
    sourceAddress(c) ?? undefined,
  );
  return c.json({ ok: true, data });
});

route.public("post", "/wechat/miniprogram/confirm", async (c, { body }) => {
  const data = await defaultWechatQrTicketService.confirmMiniProgramQr(
    body,
    c.get("requestId"),
    undefined,
    sourceAddress(c) ?? undefined,
  );
  return c.json({ ok: true, data });
});

route.public("post", "/wechat/miniprogram/session", async (c, { body }) => {
  const data = await exchangeMiniProgramSession(body, {
    ipAddress: sourceAddress(c),
    userAgent: c.req.header("user-agent") ?? null,
    requestId: c.get("requestId"),
  });
  return c.json({ ok: true, data });
});

route.public("post", "/wechat/miniprogram/login", async (c, { body }) => {
  const address = sourceAddress(c);
  if (body.mode === "password") {
    const limits = loginLimits(body.email, address);
    for (const { limiter, key } of limits) {
      assertLoginAllowed(limiter, key);
    }
    try {
      const data = await loginMiniProgram(body, {
        ipAddress: address,
        userAgent: c.req.header("user-agent") ?? null,
        requestId: c.get("requestId"),
      });
      clearLoginRateLimits(body.email, address);
      return c.json({ ok: true, data });
    } catch (error) {
      if (error instanceof AppError && error.code === "UNAUTHORIZED") {
        for (const { limiter, key } of limits) {
          limiter.recordFailure(key);
        }
      }
      throw error;
    }
  }

  const data = await loginMiniProgram(body, {
    ipAddress: address,
    userAgent: c.req.header("user-agent") ?? null,
    requestId: c.get("requestId"),
  });
  return c.json({ ok: true, data });
});
