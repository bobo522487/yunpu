import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

const envsh = new URL("../../scripts/env.sh", import.meta.url).pathname;
const rootEnv = new URL("../../.env", import.meta.url).pathname;
const devEnv = new URL("../../.env.development", import.meta.url).pathname;
const testEnv = new URL("../../.env.test", import.meta.url).pathname;

// A .env value may be quoted; match env.sh's minimal quote stripping so the
// comparison is about the credential itself, not its on-disk notation.
function wechatPairs(path: string): Record<string, string> {
  if (!existsSync(path)) return {};
  const out: Record<string, string> = {};
  for (const raw of readFileSync(path, "utf8").split("\n")) {
    const match = /^(WECHAT_[A-Z0-9_]+)=(.*)$/.exec(raw.trim());
    if (!match) continue;
    const value = match[2];
    out[match[1]] = /^(["']).*\1$/.test(value) ? value.slice(1, -1) : value;
  }
  return out;
}

const rootCredentials = wechatPairs(rootEnv);
const devReady =
  spawnSync("sh", [envsh, "ready", "development"], {
    stdio: "ignore",
    timeout: 15_000,
  }).status === 0;

// Guards the regression where `verify` runs `env.sh up development`: the
// generated runtime env must keep the WeChat credentials sourced from the
// repo-root .env. Without the fallback, that `up` silently wiped them.
test.skipIf(!devReady || Object.keys(rootCredentials).length === 0)(
  "up development preserves WeChat credentials from the repo-root .env",
  () => {
    const up = spawnSync("sh", [envsh, "up", "development"], {
      stdio: "ignore",
      timeout: 240_000,
    });
    expect(up.status).toBe(0);

    const actual = wechatPairs(devEnv);
    expect(Object.keys(actual).sort()).toEqual(
      Object.keys(rootCredentials).sort(),
    );
    for (const [key, value] of Object.entries(rootCredentials)) {
      expect(actual[key]).toBe(value);
    }
  },
  240_000,
);

// An explicitly exported shell value must still win over the root .env
// fallback, so CI/one-off overrides keep working.
test.skipIf(!devReady || Object.keys(rootCredentials).length === 0)(
  "an exported WECHAT_* value takes precedence over the repo-root .env",
  () => {
    const probeKey = Object.keys(rootCredentials)[0];
    const sentinel = "shell-override-sentinel";
    const up = spawnSync("sh", [envsh, "up", "development"], {
      env: { ...process.env, [probeKey]: sentinel },
      stdio: "ignore",
      timeout: 240_000,
    });
    expect(up.status).toBe(0);
    expect(wechatPairs(devEnv)[probeKey]).toBe(sentinel);

    // Restore the normal generated env so later tests see the root values.
    const restore = spawnSync("sh", [envsh, "up", "development"], {
      stdio: "ignore",
      timeout: 240_000,
    });
    expect(restore.status).toBe(0);
  },
  240_000,
);

// The test environment's template must stay byte-identical: it must never
// inherit root .env credentials even though the fallback runs for development.
test("up test never copies WeChat credentials into the test env", () => {
  const up = spawnSync("sh", [envsh, "up", "test"], {
    stdio: "ignore",
    timeout: 240_000,
  });
  expect(up.status).toBe(0);
  expect(wechatPairs(testEnv)).toEqual({});
}, 240_000);
