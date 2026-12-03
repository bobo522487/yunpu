import { authUser } from "@yunpu/db";
import { eq } from "drizzle-orm";
import type { SessionUser } from "../../types";
import { auth, authDb } from "./better-auth";
import { unauthorized } from "./errors";
import { toPublicEmail } from "./session-issuer";

export async function getSession(
  headers: Headers,
): Promise<SessionUser | null> {
  const session = await auth.api.getSession({ headers });
  if (!session?.user) return null;

  const [row] = await authDb
    .select({ phoneNumber: authUser.phoneNumber })
    .from(authUser)
    .where(eq(authUser.id, session.user.id))
    .limit(1);

  return {
    id: session.user.id,
    email: toPublicEmail(session.user.email),
    name: String(session.user.name ?? ""),
    phoneNumber: row?.phoneNumber ?? null,
  };
}

export async function requireAuth(headers: Headers): Promise<SessionUser> {
  const user = await getSession(headers);
  if (!user) {
    throw unauthorized();
  }
  return user;
}
