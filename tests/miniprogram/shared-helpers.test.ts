import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { ROLE_LABELS, formatRoleLabel } =
  require("../../apps/miniprogram/lib/role-labels.js") as {
    ROLE_LABELS: Record<string, string>;
    formatRoleLabel: (role?: string) => string;
  };
const { createSmsCooldown } =
  require("../../apps/miniprogram/lib/sms-cooldown.js") as {
    createSmsCooldown: (options?: {
      seconds?: number;
      onTick?: (value: number) => void;
      setInterval?: (fn: () => void, ms: number) => number;
      clearInterval?: (id: number) => void;
    }) => {
      start: (seconds?: number) => void;
      stop: () => void;
      isActive: () => boolean;
      getRemaining: () => number;
    };
  };

describe("role labels single source", () => {
  it("maps backend roles and degrades unknown roles to viewer", () => {
    expect(ROLE_LABELS).toEqual({
      owner: "所有者",
      admin: "管理者",
      editor: "编辑者",
      viewer: "查看者",
    });
    expect(formatRoleLabel("owner")).toBe("所有者");
    expect(formatRoleLabel("editor")).toBe("编辑者");
    expect(formatRoleLabel("viewer")).toBe("查看者");
    expect(formatRoleLabel("admin")).toBe("管理者");
    expect(formatRoleLabel("guest")).toBe("查看者");
    expect(formatRoleLabel(undefined)).toBe("查看者");
  });
});

describe("shared sms cooldown controller", () => {
  function createTimerHarness() {
    let nextId = 1;
    const timers = new Map<number, () => void>();
    return {
      timers,
      setInterval: (fn: () => void) => {
        const id = nextId++;
        timers.set(id, fn);
        return id;
      },
      clearInterval: (id: number) => {
        timers.delete(id);
      },
      tick() {
        for (const [id, fn] of [...timers.entries()]) {
          if (timers.has(id)) fn();
        }
      },
    };
  }

  it("ticks down from the given seconds to zero and stops", () => {
    const timer = createTimerHarness();
    const ticks: number[] = [];
    const cooldown = createSmsCooldown({
      onTick: (value: number) => ticks.push(value),
      setInterval: timer.setInterval,
      clearInterval: timer.clearInterval,
    });

    cooldown.start(3);
    expect(ticks).toEqual([3]);
    expect(cooldown.isActive()).toBe(true);

    timer.tick();
    timer.tick();
    expect(ticks).toEqual([3, 2, 1]);
    timer.tick();
    expect(ticks).toEqual([3, 2, 1, 0]);
    expect(cooldown.isActive()).toBe(false);
    expect(timer.timers.size).toBe(0);
    expect(cooldown.getRemaining()).toBe(0);
  });

  it("restarts cleanly and stop() clears pending timers without emitting", () => {
    const timer = createTimerHarness();
    const ticks: number[] = [];
    const cooldown = createSmsCooldown({
      onTick: (value: number) => ticks.push(value),
      setInterval: timer.setInterval,
      clearInterval: timer.clearInterval,
    });

    cooldown.start(2);
    timer.tick();
    cooldown.start(4);
    expect(ticks).toEqual([2, 1, 4]);
    expect(timer.timers.size).toBe(1);

    cooldown.stop();
    expect(cooldown.isActive()).toBe(false);
    expect(timer.timers.size).toBe(0);
    expect(ticks).toEqual([2, 1, 4]);
  });
});
