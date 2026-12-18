import { censusSubmission, censusTask } from "@yunpu/db";
import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, test } from "vitest";

describe("census Drizzle schema parity with 0057/0058 migrations", () => {
  test("censusTask declares composite tenant FKs, column order, onDelete actions and check constraints", () => {
    const cfg = getTableConfig(censusTask);
    const fkByName = new Map(
      cfg.foreignKeys.map((fk) => [fk.getName(), fk] as const),
    );

    const lineageFk = fkByName.get("fk_census_task_lineage");
    expect(lineageFk?.onDelete).toBe("cascade");
    expect(lineageFk?.reference().columns.map((c) => c.name)).toEqual([
      "project_id",
      "lineage_id",
    ]);
    expect(lineageFk?.reference().foreignColumns.map((c) => c.name)).toEqual([
      "project_id",
      "id",
    ]);

    const anchorFk = fkByName.get("fk_census_task_anchor_person");
    expect(anchorFk?.onDelete).toBe("set null");
    expect(anchorFk?.reference().columns.map((c) => c.name)).toEqual([
      "project_id",
      "anchor_person_id",
    ]);
    expect(anchorFk?.reference().foreignColumns.map((c) => c.name)).toEqual([
      "project_id",
      "id",
    ]);

    const singleColumnFks = cfg.foreignKeys.filter(
      (fk) =>
        fk.reference().columns.length === 1 &&
        fk.reference().columns[0].name !== "project_id" &&
        fk.reference().columns[0].name !== "created_by",
    );
    expect(singleColumnFks).toEqual([]);

    const checkNames = cfg.checks.map((c) => c.name);
    expect(checkNames).toContain("ck_census_task_code_len");
    expect(checkNames).toContain("ck_census_task_title_not_blank");
    expect(checkNames).toContain("ck_census_task_status");
    expect(cfg.uniqueConstraints.map((u) => u.name)).toContain(
      "uq_census_task_project_id",
    );
  });

  test("censusSubmission declares composite tenant FKs, column order, onDelete actions and check constraints", () => {
    const cfg = getTableConfig(censusSubmission);
    const fkByName = new Map(
      cfg.foreignKeys.map((fk) => [fk.getName(), fk] as const),
    );

    const lineageFk = fkByName.get("fk_census_submission_lineage");
    expect(lineageFk?.onDelete).toBe("cascade");
    expect(lineageFk?.reference().columns.map((c) => c.name)).toEqual([
      "project_id",
      "lineage_id",
    ]);
    expect(lineageFk?.reference().foreignColumns.map((c) => c.name)).toEqual([
      "project_id",
      "id",
    ]);

    const taskFk = fkByName.get("fk_census_submission_task");
    expect(taskFk?.onDelete).toBe("cascade");
    expect(taskFk?.reference().columns.map((c) => c.name)).toEqual([
      "project_id",
      "task_id",
    ]);
    expect(taskFk?.reference().foreignColumns.map((c) => c.name)).toEqual([
      "project_id",
      "id",
    ]);

    const singleColumnFks = cfg.foreignKeys.filter(
      (fk) =>
        fk.reference().columns.length === 1 &&
        fk.reference().columns[0].name !== "project_id" &&
        fk.reference().columns[0].name !== "reviewed_by",
    );
    expect(singleColumnFks).toEqual([]);

    const checkNames = cfg.checks.map((c) => c.name);
    expect(checkNames).toContain("ck_census_submission_openid_not_blank");
    expect(checkNames).toContain("ck_census_submission_relation");
    expect(checkNames).toContain("ck_census_submission_status");
  });
});
