import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, test } from "vitest";

// Regression guard for the anonymous preview 500 (SQLSTATE 55000).
// 0087 must keep preview_invite's join-request fields as NULL-initialized scalars
// so anonymous callers (app.user_id unset) never dereference an unassigned record.
const MIGRATION = resolve(
  process.cwd(),
  "packages/db/migrations/0087_preview_invite_anonymous_v_req.sql",
);

describe("preview_invite anonymous migration (0087)", () => {
  const sql = readFileSync(MIGRATION, "utf8");

  test("declares join-request fields as NULL-initialized scalars", () => {
    expect(sql).toMatch(/v_req_id uuid := NULL;/);
    expect(sql).toMatch(/v_req_status text := NULL;/);
    expect(sql).toMatch(/v_req_profile jsonb := NULL;/);
  });

  test("does not declare an unassigned v_req record", () => {
    expect(sql).not.toMatch(/v_req\s+record;/);
  });

  test("reads join-request into the scalars, never into a bare record", () => {
    expect(sql).toMatch(
      /INTO v_req_id, v_req_status, v_req_profile/,
    );
    expect(sql).not.toMatch(/INTO v_req\s*;/);
  });

  test("returns the scalars so anonymous callers get NULL instead of 55000", () => {
    for (const col of ["v_req_id", "v_req_status", "v_req_profile"]) {
      expect(sql).toContain(`    ${col},\n`);
    }
    expect(sql).not.toMatch(/v_req\.(id|status|applicant_profile)/);
  });

  test("preserves GX005/GX003 domain guards and grants", () => {
    expect(sql).toContain("ERRCODE = 'GX005'");
    expect(sql).toContain("ERRCODE = 'GX003'");
    expect(sql).toContain(
      "GRANT EXECUTE ON FUNCTION app.preview_invite(text) TO genealogy_app;",
    );
  });
});
