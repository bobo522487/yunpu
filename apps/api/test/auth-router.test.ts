import { describe, expect, test } from "vitest";
import app from "../src/app";
import { isEmailSignUpAllowed, register } from "../src/modules/auth/service";

describe("auth router contract", () => {
  test("email sign-up is only allowed in test environment (ADR-0245)", async () => {
    expect(isEmailSignUpAllowed("production")).toBe(false);
    expect(isEmailSignUpAllowed("development")).toBe(false);
    expect(isEmailSignUpAllowed("test")).toBe(true);

    await expect(
      register(
        { email: "blocked@example.com", password: "ValidPassword123!" },
        "req-prod",
        { yunpuEnv: "production" },
      ),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      status: 403,
    });

    await expect(
      register(
        { email: "blocked-dev@example.com", password: "ValidPassword123!" },
        "req-dev",
        { yunpuEnv: "development" },
      ),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      status: 403,
    });
  });

  test("sign-up rejects a missing body with 400", async () => {
    const response = await app.request("/api/v1/auth/sign-up", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    expect(response.status).toBe(400);
    const json = (await response.json()) as { code: string };
    expect(json.code).toBe("VALIDATION");
  });

  test("sign-up rejects a whitespace-only password with 400", async () => {
    const response = await app.request("/api/v1/auth/sign-up", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "blank@example.com", password: "        " }),
    });
    expect(response.status).toBe(400);
    const json = (await response.json()) as {
      code: string;
      details?: Record<string, string[]>;
    };
    expect(json.code).toBe("VALIDATION");
    expect(JSON.stringify(json)).toContain("密码");
  });

  test("sign-up rejects a password of only tabs and spaces with 400", async () => {
    const response = await app.request("/api/v1/auth/sign-up", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "blank2@example.com",
        password: "\t\t\t\t\t\t\t\t",
      }),
    });
    expect(response.status).toBe(400);
  });

  test("sign-in rejects a missing body with 400", async () => {
    const response = await app.request("/api/v1/auth/sign-in", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    expect(response.status).toBe(400);
  });

  test("session is public and returns a null user", async () => {
    const response = await app.request("/api/v1/auth/session");
    expect(response.status).toBe(200);
    const json = (await response.json()) as { data: { user: null } };
    expect(json.data.user).toBeNull();
  });

  test("sign-out without a session returns 401", async () => {
    const response = await app.request("/api/v1/auth/sign-out", {
      method: "POST",
    });
    expect(response.status).toBe(401);
  });
});
