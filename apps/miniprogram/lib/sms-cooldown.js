/**
 * 短信验证码倒计时控制器（me / invite 页面共用）。
 * 只负责秒数递减与定时器生命周期，由调用方通过 onTick 写入页面数据。
 */
function createSmsCooldown(options) {
  const opts = options || {};
  const onTick = typeof opts.onTick === "function" ? opts.onTick : () => {};
  const defaultSeconds = Number(opts.seconds) > 0 ? Number(opts.seconds) : 60;
  const setIntervalFn =
    typeof opts.setInterval === "function" ? opts.setInterval : setInterval;
  const clearIntervalFn =
    typeof opts.clearInterval === "function"
      ? opts.clearInterval
      : clearInterval;

  let timer = null;
  let remaining = 0;

  function clearTimer() {
    if (timer !== null) {
      clearIntervalFn(timer);
      timer = null;
    }
  }

  function stop() {
    clearTimer();
    remaining = 0;
  }

  function start(seconds) {
    clearTimer();
    const total = Number(seconds);
    remaining = Math.floor(total > 0 ? total : defaultSeconds);
    onTick(remaining);
    timer = setIntervalFn(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearTimer();
        remaining = 0;
        onTick(0);
        return;
      }
      onTick(remaining);
    }, 1000);
  }

  return {
    start,
    stop,
    isActive: () => timer !== null,
    getRemaining: () => remaining,
  };
}

module.exports = {
  createSmsCooldown,
};
