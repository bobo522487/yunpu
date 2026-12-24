import { describe, expect, test } from "vitest";
import { ERROR_STATUS } from "@yunpu/shared";
import { AppError, mapDatabaseError } from "../src/lib/errors";
import { formatGedcomImportSseError } from "../src/modules/lineage/router";

test("ERROR_STATUS covers genealogy conflict codes", () => {
  expect(ERROR_STATUS.UNAVAILABLE).toBe(503);
  expect(ERROR_STATUS.CYCLE_DETECTED).toBe(409);
  expect(ERROR_STATUS.PARENT_LIMIT).toBe(409);
  expect(ERROR_STATUS.BOOK_EDITION_LIMIT_REACHED).toBe(409);
  expect(ERROR_STATUS.VERSION_CONFLICT).toBe(409);
  expect(ERROR_STATUS.RATE_LIMITED).toBe(429);
  expect(Object.keys(ERROR_STATUS)).toHaveLength(12);
});

test("GX001 maps to CYCLE_DETECTED", () => {
  const e = mapDatabaseError({ code: "GX001" });
  expect(e.code).toBe("CYCLE_DETECTED");
  expect(e.status).toBe(409);
});

test("GX001 is read from SQLSTATE, not from message text", () => {
  const fromText = mapDatabaseError({ message: "would form a cycle GX001" });
  expect(fromText.code).toBe("INTERNAL");
  const fromCause = mapDatabaseError({
    message: "wrapped GX001",
    cause: { code: "GX001" },
  });
  expect(fromCause.code).toBe("CYCLE_DETECTED");
});

test("23001 and 23503 are distinct", () => {
  const restrict = mapDatabaseError({ code: "23001" });
  const fk = mapDatabaseError({ code: "23503" });
  expect(restrict.code).toBe("CONFLICT");
  expect(restrict.status).toBe(409);
  expect(restrict.message).not.toBe(fk.message);
});



test("22P02 is a validation error", () => {
  expect(mapDatabaseError({ code: "22P02" }).code).toBe("VALIDATION");
  expect(mapDatabaseError({ code: "22P02" }).status).toBe(400);
});

test("lock and cancellation timeouts are UNAVAILABLE 503", () => {
  for (const code of ["55P03", "57014"]) {
    const e = mapDatabaseError({ code });
    expect(e.code).toBe("UNAVAILABLE");
    expect(e.status).toBe(503);
  }
});

test("GX errors carry sqlstate for provisioning", () => {
  expect(mapDatabaseError({ code: "GX005" }).details?.sqlstate).toBe("GX005");
});

test("GX003 maps to CONFLICT 409 instead of leaking a 500", () => {
  const e = mapDatabaseError({ code: "GX003" });
  expect(e.code).toBe("CONFLICT");
  expect(e.status).toBe(409);
  expect(e.details?.sqlstate).toBe("GX003");
});

test("GX003 forwards the RAISE EXCEPTION message as the user-visible reason", () => {
  const reason = "家族已关闭普通成员邀请，请联系家族所有者";
  const e = mapDatabaseError({ code: "GX003", message: reason });
  expect(e.message).toBe(reason);
  expect(e.status).toBe(409);
});

test("GX003 is unwrapped from a drizzle cause chain", () => {
  const e = mapDatabaseError({
    message: "Query error",
    cause: { code: "GX003", message: "该邀请已过期" },
  });
  expect(e.code).toBe("CONFLICT");
  expect(e.message).toBe("该邀请已过期");
});

test("cause chain is unwrapped up to five levels", () => {
  expect(mapDatabaseError({ cause: { cause: { code: "23514" } } }).code).toBe("VALIDATION");
});

test("unknown code falls back to INTERNAL 500", () => {
  expect(mapDatabaseError({ code: "ZZZZZ" }).status).toBe(500);
});

describe("formatGedcomImportSseError", () => {
  test("unwraps drizzle statement_timeout without leaking raw SQL", () => {
    const err = Object.assign(
      new Error(
        `Failed query: insert into "person_relation" ${"x".repeat(500)}`,
      ),
      {
        cause: {
          code: "57014",
          message: "canceling statement due to statement timeout",
        },
      },
    );
    const out = formatGedcomImportSseError(err);
    expect(out.code).toBe("UNAVAILABLE");
    expect(out.message).toContain("57014");
    expect(out.message).not.toContain("Failed query");
  });

  test("maps known genealogy SQLSTATE errors from drizzle cause", () => {
    const err = Object.assign(new Error("Failed query: insert ..."), {
      cause: { code: "GX001", message: "ancestor cycle detected" },
    });
    const out = formatGedcomImportSseError(err);
    expect(out.code).toBe("CYCLE_DETECTED");
    expect(out.message).toBe("会形成祖先环路");
  });

  test("extracts unrecognized PG error code without SQL dump", () => {
    const err = Object.assign(new Error("Failed query: insert ..."), {
      cause: { code: "54000", message: "index row size exceeds maximum" },
    });
    const out = formatGedcomImportSseError(err);
    expect(out.code).toBe("INTERNAL");
    expect(out.message).toContain("54000");
    expect(out.message).toContain("index row size exceeds maximum");
    expect(out.message).not.toContain("Failed query");
  });

  test("preserves AppError directly", () => {
    const out = formatGedcomImportSseError(
      new AppError("VALIDATION", "GEDCOM 格式无效"),
    );
    expect(out).toEqual({ code: "VALIDATION", message: "GEDCOM 格式无效" });
  });
});
