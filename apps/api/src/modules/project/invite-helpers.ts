const INVITE_RESEND_COOLDOWN_MS = 60 * 1000;
const CN_PHONE_RE = /^1[3-9]\d{9}$/;

/** 解析统一邀请输入为精确邮箱或手机号（ADR-0074）。 */
export function parseInviteTarget(input: {
  identifier?: string;
  email?: string;
  phone?: string;
}): { email: string | null; phone: string | null } {
  if (input.phone) {
    return { email: null, phone: input.phone };
  }
  if (input.email) {
    return { email: input.email.trim().toLowerCase(), phone: null };
  }
  const raw = input.identifier?.trim() ?? "";
  if (!raw) return { email: null, phone: null };
  const cleanedPhone = raw.replace(/[\s-]/g, "").replace(/^\+?86/, "");
  if (CN_PHONE_RE.test(cleanedPhone)) {
    return { email: null, phone: cleanedPhone };
  }
  return { email: raw.toLowerCase(), phone: null };
}

/** 对定向邀请目标做展示脱敏，用于跨通道补绑提示。 */
export function maskInviteTarget(target: {
  email: string | null;
  phone: string | null;
}): { expectedChannel: "phone" | "email"; maskedTarget: string } | null {
  if (target.phone) {
    const p = target.phone;
    const masked =
      p.length >= 7
        ? `${p.slice(0, 3)}****${p.slice(-4)}`
        : `${p.slice(0, 2)}***`;
    return { expectedChannel: "phone", maskedTarget: masked };
  }
  if (target.email) {
    const [local, domain] = target.email.split("@");
    const maskedLocal =
      local.length <= 2
        ? `${local[0] ?? "*"}*`
        : `${local.slice(0, 2)}***${local.slice(-1)}`;
    return {
      expectedChannel: "email",
      maskedTarget: domain ? `${maskedLocal}@${domain}` : maskedLocal,
    };
  }
  return null;
}

/** 校验重发冷却（默认 60 秒）。 */
export function checkResendCooldown(
  lastSentAt: string | null | undefined,
  nowMs = Date.now(),
): { allowed: boolean; retryAfterSeconds: number } {
  if (!lastSentAt) return { allowed: true, retryAfterSeconds: 0 };
  const elapsed = nowMs - Date.parse(lastSentAt);
  if (Number.isNaN(elapsed) || elapsed >= INVITE_RESEND_COOLDOWN_MS) {
    return { allowed: true, retryAfterSeconds: 0 };
  }
  return {
    allowed: false,
    retryAfterSeconds: Math.max(
      1,
      Math.ceil((INVITE_RESEND_COOLDOWN_MS - elapsed) / 1000),
    ),
  };
}
