const { authedMutate } = require("./session");
const { reportAppError } = require("./diagnostics");

function wxLoginCode() {
  return new Promise((resolve) => {
    wx.login({
      success(res) {
        resolve((res && res.code) || "");
      },
      fail() {
        resolve("");
      },
    });
  });
}

function wxRequestSubscribe(tmplIds) {
  return new Promise((resolve, reject) => {
    wx.requestSubscribeMessage({
      tmplIds,
      success(res) {
        resolve(res || {});
      },
      fail(err) {
        reject(err);
      },
    });
  });
}

/**
 * 触发微信一次性订阅消息授权并上报给服务端累加额度。
 * 无论用户点击允许或拒绝，均安全返回 { acceptedCount } 而不抛出阻塞错误。
 */
async function requestWechatSubscribeAuth(projectId, templates) {
  if (!projectId || !templates) return { acceptedCount: 0, ok: false };
  const entries = [];
  if (templates.calendar) {
    entries.push({ channel: "calendar", templateId: templates.calendar });
  }
  if (templates.activity) {
    entries.push({ channel: "activity", templateId: templates.activity });
  }
  if (entries.length === 0) return { acceptedCount: 0, ok: false };

  try {
    const res = await wxRequestSubscribe(entries.map((e) => e.templateId));
    const grants = entries.map((e) => ({
      channel: e.channel,
      templateId: e.templateId,
      accepted: res[e.templateId] === "accept",
    }));
    const acceptedCount = grants.filter((g) => g.accepted).length;
    if (acceptedCount === 0) {
      return { acceptedCount: 0, ok: true };
    }
    const jsCode = await wxLoginCode();
    await authedMutate(
      "POST",
      `/api/v1/projects/${projectId}/reminder-subscriptions`,
      {
        jsCode: jsCode || undefined,
        grants,
      },
    );
    return { acceptedCount, ok: true };
  } catch (err) {
    reportAppError("wechat_subscribe_auth", err);
    return { acceptedCount: 0, ok: false };
  }
}

module.exports = {
  requestWechatSubscribeAuth,
};
