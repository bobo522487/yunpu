import { Hono } from "hono";
import { createContractBinder } from "../../lib/contract";
import type { ApiEnv } from "../../types";
import {
  bindAccountPhone,
  bindAccountWechat,
  changePassword,
  getAccountRecord,
  unbindAccountWechat,
  updateAccount,
  updateAccountEmail,
  updateAccountPrivacy,
} from "./service";

export const accountRouter = new Hono<ApiEnv>();
const route = createContractBinder(
  accountRouter,
  "apps/api/src/modules/account/router.ts",
);

route("get", "/account", async (c, { user }) => {
  const account = await getAccountRecord(user.id);
  return c.json({ ok: true, data: account });
});

route("patch", "/account", async (c, { user, body }) => {
  const account = await updateAccount(user, c.req.raw.headers, body);
  return c.json({ ok: true, data: account });
});

route("patch", "/account/privacy", async (c, { user, body }) => {
  const account = await updateAccountPrivacy(user.id, body.profilePrivacy);
  return c.json({ ok: true, data: account });
});

route("post", "/account/password", async (c, { user, body }) => {
  await changePassword(
    user,
    c.req.raw.headers,
    body.currentPassword,
    body.newPassword,
  );
  return c.json({ ok: true, data: { changed: true as const } });
});

route("post", "/account/phone", async (c, { user, body }) => {
  const account = await bindAccountPhone(user.id, body.phone, body.code);
  return c.json({ ok: true, data: account });
});

route("patch", "/account/email", async (c, { user, body }) => {
  const account = await updateAccountEmail(user.id, body.email);
  return c.json({ ok: true, data: account });
});

route("post", "/account/wechat/bind", async (c, { user, body }) => {
  const account = await bindAccountWechat(user.id, body.ticket);
  return c.json({ ok: true, data: account });
});

route("delete", "/account/wechat", async (c, { user }) => {
  const account = await unbindAccountWechat(user.id);
  return c.json({ ok: true, data: account });
});

export default accountRouter;
