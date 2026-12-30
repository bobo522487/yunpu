import { describe, expect, test } from "vitest";
import { withAdminDb } from "./fixtures";

const PUBLIC_TABLES = [
  "article",
  "article_lineage_ref",
  "article_person_ref",
  "article_revision",
  "audit_log",
  "book",
  "book_edition",
  "census_submission",
  "census_task",
  "family_activity",
  "family_announcement",
  "folder",
  "invite",
  "lineage",
  "lineage_projection",
  "media_asset",
  "media_link",
  "person",
  "person_attribute",
  "person_binding_request",
  "person_event",
  "person_name",
  "person_relation",
  "project",
  "project_join_request",
  "project_layout_config",
  "project_member",
  "project_person_binding",
  "reminder_dispatch_log",
  "reminder_person_subscription",
  "reminder_person_subscription_state",
  "reminder_read_state",
  "reminder_subscription",
  "schema_migrations",
];

describe("database foundation", () => {
  test("contains auth schema and expected public business tables", async () => {
    const tables = await withAdminDb(async (client) => {
      const result = await client.query<{ tablename: string }>(
        "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
      );
      return result.rows.map((row) => row.tablename);
    });

    expect(tables).toEqual(PUBLIC_TABLES);
    expect(tables).toEqual(
      expect.arrayContaining([
        "project",
        "project_member",
        "project_join_request",
        "invite",
        "audit_log",
      ]),
    );
    // ADR-0078 已删除组织层：任何以 org 开头的旧表都不应再存在。
    expect(tables.filter((table) => table.startsWith("org"))).toEqual([]);
  });

  test("tenant tables have enabled and forced RLS", async () => {
    const rows = await withAdminDb(async (client) => {
      const result = await client.query<{
        relname: string;
        relrowsecurity: boolean;
        relforcerowsecurity: boolean;
      }>(
        `SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
         FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname <> 'schema_migrations'
         ORDER BY c.relname`,
      );
      return result.rows;
    });

    expect(rows.map((row) => row.relname)).toEqual(
      PUBLIC_TABLES.filter((table) => table !== "schema_migrations"),
    );
    for (const row of rows) {
      expect(row.relrowsecurity).toBe(true);
      expect(row.relforcerowsecurity).toBe(true);
    }
  });

  test("project_member exposes the single role source of truth", async () => {
    const columns = await withAdminDb(async (client) => {
      const result = await client.query<{ column_name: string }>(
        `SELECT column_name
         FROM information_schema.columns
         WHERE table_schema = 'public'
           AND table_name = 'project_member'
         ORDER BY column_name`,
      );
      return result.rows.map((row) => row.column_name);
    });

    expect(columns).toEqual(
      expect.arrayContaining(["project_id", "user_id", "role"]),
    );
  });

  test("controlled functions are owned by rls_definer", async () => {
    const rows = await withAdminDb(async (client) => {
      const result = await client.query<{ proname: string; owner: string }>(
        `SELECT p.proname, pg_get_userbyid(p.proowner) AS owner
         FROM pg_proc p
         WHERE p.pronamespace = 'app'::regnamespace
           AND p.proname IN ('accept_invite', 'direct_add_project_member', 'visible_project_array')
         ORDER BY p.proname`,
      );
      return result.rows;
    });

    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row.owner).toBe("rls_definer");
    }
  });

  test("append-only and scope triggers exist", async () => {
    const rows = await withAdminDb(async (client) => {
      const result = await client.query<{ tgname: string }>(
        "SELECT tgname FROM pg_trigger WHERE NOT tgisinternal ORDER BY tgname",
      );
      return result.rows.map((row) => row.tgname);
    });

    expect(rows).toContain("trg_audit_log_append_only");
    expect(rows).toContain("trg_guard_scope_immutable");
    expect(rows).toContain("trg_touch_updated_at");
  });
});
