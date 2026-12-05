import { expect, test } from "vitest";
import { withAdminDb } from "../auth/fixtures";

// ADR-0074 added auth.user.phone_number to the member list and join-request
// lists. The application role only has a column-level grant on auth.user, so
// forgetting phone_number there turns both endpoints into a 42501.
test("genealogy_app can read auth.user.phone_number", async () => {
  await withAdminDb(async (client) => {
    const privilege = await client.query<{ ok: boolean }>(
      `SELECT has_column_privilege('genealogy_app', 'auth.user', 'phone_number', 'SELECT') AS ok`,
    );
    expect(privilege.rows[0]?.ok).toBe(true);

    await client.query("BEGIN");
    try {
      await client.query("SET LOCAL ROLE genealogy_app");
      await expect(
        client.query(`SELECT phone_number FROM auth."user" LIMIT 1`),
      ).resolves.toBeDefined();
    } finally {
      await client.query("ROLLBACK");
    }
  });
});
