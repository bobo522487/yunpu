/**
 * 可插拔邀请邮件发送抽象（ADR-0074）。
 * 默认在未配置生产邮件通道时返回 sent: false 并优雅降级为复制邀请链接；
 * 开发/测试环境配置 EMAIL_PROVIDER=console 时输出日志便于联调。
 */
export type InviteEmailMessage = {
  to: string;
  organizationName: string;
  roleLabel: string;
  inviteUrl: string;
};

export interface EmailProvider {
  readonly name: string;
  readonly isConfigured: boolean;
  sendInviteEmail(message: InviteEmailMessage): Promise<boolean>;
}

class NoopEmailProvider implements EmailProvider {
  readonly name = "none";
  readonly isConfigured = false;
  async sendInviteEmail(): Promise<boolean> {
    return false;
  }
}

class ConsoleEmailProvider implements EmailProvider {
  readonly name = "console";
  readonly isConfigured = true;
  async sendInviteEmail(message: InviteEmailMessage): Promise<boolean> {
    console.info(
      `[invite-email] to=${message.to} org="${message.organizationName}" role=${message.roleLabel} url=${message.inviteUrl}`,
    );
    return true;
  }
}

let cachedProvider: EmailProvider | null = null;

export function getEmailProvider(): EmailProvider {
  if (cachedProvider) return cachedProvider;
  const mode = (process.env.EMAIL_PROVIDER ?? "").trim().toLowerCase();
  if (mode === "console") {
    cachedProvider = new ConsoleEmailProvider();
    return cachedProvider;
  }
  cachedProvider = new NoopEmailProvider();
  return cachedProvider;
}

export function setEmailProviderForTest(provider: EmailProvider | null): void {
  cachedProvider = provider;
}
