import { describe, expect, test } from "vitest";
import { ERROR_STATUS } from "@yunpu/shared";
import { mapDatabaseError } from "../src/lib/errors";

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
