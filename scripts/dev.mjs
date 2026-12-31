import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { loadEnvFile } from "../packages/db/src/load-env.ts";

// Load repo-root .env into this process so the API and Vite children inherit
// the development configuration (database, S3, auth, public URLs) without
// relying on a shell that exported those variables first. Shell-exported
// values win; a missing .env is tolerated for exported-only setups.
function loadRootEnvIntoProcess() {
  try {
    const fileEnv = loadEnvFile(resolve(process.cwd(), ".env"));
    for (const [key, value] of Object.entries(fileEnv)) {
      if (process.env[key] === undefined) process.env[key] = value;
    }
  } catch {
    // Missing .env is fine when the caller exported variables directly.
  }
}

loadRootEnvIntoProcess();

function resolveApiPort() {
  if (process.env.PORT?.trim()) {
    return process.env.PORT.trim();
  }
  try {
    const fileEnv = loadEnvFile(resolve(process.cwd(), ".env"));
    if (fileEnv.PORT?.trim()) {
      return fileEnv.PORT.trim();
    }
  } catch {
    // Fall back to default port when .env is absent.
  }
  return "3001";
}

const apiPort = resolveApiPort();
const apiOrigin = `http://127.0.0.1:${apiPort}`;

const children = [
  spawn("pnpm", ["run", "start:api"], {
    stdio: "inherit",
    env: process.env,
  }),
  spawn("pnpm", ["--filter", "@yunpu/web", "run", "dev"], {
    stdio: "inherit",
    env: {
      ...process.env,
      VITE_API_PROXY_TARGET:
        process.env.VITE_API_PROXY_TARGET?.trim() || apiOrigin,
    },
  }),
];

let exiting = false;

function shutdown(signal, exitCode = 0) {
  if (exiting) return;
  exiting = true;
  for (const child of children) {
    if (!child.killed) {
      child.kill(signal);
    }
  }
  setTimeout(() => process.exit(exitCode), 1500).unref();
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => shutdown(signal, 0));
}

for (const child of children) {
  child.on("exit", (code, signal) => {
    if (exiting) return;
    const exitCode = code ?? (signal ? 1 : 0);
    shutdown("SIGTERM", exitCode);
    process.exitCode = exitCode;
  });
}
