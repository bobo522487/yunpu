const { callCensusAuthed } = require("../../lib/yunpu-client");

const STATUS_LABELS = {
  pending: "待审核",
  approved: "已入谱",
  rejected: "已驳回",
  withdrawn: "已撤回",
};

function formatTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n) => (n < 10 ? `0${n}` : `${n}`);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

Page({
  data: {
    code: "",
    loading: true,
    errorMsg: "",
    submissions: [],
    withdrawingId: "",
  },

  onLoad(options) {
    const code =
      options && options.code ? decodeURIComponent(options.code).trim() : "";
    this.setData({ code });
  },

  onShow() {
    this.loadSubmissions();
  },

  onPullDownRefresh() {
    this.loadSubmissions().finally(() => {
      wx.stopPullDownRefresh();
    });
  },

  loadSubmissions() {
    this.setData({ loading: true, errorMsg: "" });
    return callCensusAuthed("census.my.list", {
      code: this.data.code || undefined,
    })
      .then((res) => {
        const list =
          (res.data && res.data.data && res.data.data.submissions) || null;
        if (res.statusCode !== 200 || !Array.isArray(list)) {
          this.setData({
            loading: false,
            errorMsg:
              (res.data && res.data.message) || "加载申报记录失败，请下拉重试",
          });
          return;
        }
        const enriched = list.map((item) => {
          const h = item.household || {};
          const parts = ["本人"];
          if (h.spouse) parts.push("配偶");
          if (Array.isArray(h.children) && h.children.length > 0) {
            parts.push(`${h.children.length}名子女`);
          }
          return {
            ...item,
            statusLabel: STATUS_LABELS[item.status] || item.status,
            mainPersonName: (h.mainPerson && h.mainPerson.displayName) || "未命名",
            householdSummary: parts.join(" + "),
            createdAtText: formatTime(item.createdAt),
            reviewedAtText: formatTime(item.reviewedAt),
          };
        });
        this.setData({ loading: false, submissions: enriched });
      })
      .catch(() => {
        this.setData({
          loading: false,
          errorMsg: "网络连接失败，请稍后重试",
        });
      });
  },

  onEditSubmission(e) {
    const id = e.currentTarget.dataset.id;
    const target = this.data.submissions.find((item) => item.id === id);
    if (!target || !target.canEdit) return;

    try {
      wx.setStorageSync("yunpu_census_edit_payload", {
        id: target.id,
        taskCode: target.taskCode,
        rejectReason: target.rejectReason || "",
        submitterPhone: target.submitterPhone || "",
        household: target.household,
      });
    } catch (_) {
      // ignore storage errors
    }

    wx.navigateTo({
      url: `/pages/census/entry?code=${encodeURIComponent(target.taskCode)}&editId=${encodeURIComponent(target.id)}`,
    });
  },

  onWithdrawSubmission(e) {
    const id = e.currentTarget.dataset.id;
    const target = this.data.submissions.find((item) => item.id === id);
    if (!target || !target.canWithdraw || this.data.withdrawingId) return;

    wx.showModal({
      title: "确认撤回申报",
      content: `确定撤回「${target.mainPersonName}」的待审核申报吗？撤回后如需登记可重新填报。`,
      confirmText: "确认撤回",
      confirmColor: "#b91c1c",
      success: (modalRes) => {
        if (!modalRes.confirm) return;
        this.setData({ withdrawingId: id });
        callCensusAuthed("census.my.withdraw", {
          submissionId: id,
        })
          .then((res) => {
            this.setData({ withdrawingId: "" });
            if (res.statusCode === 200 && res.data && res.data.ok) {
              wx.showToast({ title: "已撤回申报", icon: "success" });
              this.loadSubmissions();
              return;
            }
            wx.showToast({
              title: (res.data && res.data.message) || "撤回失败",
              icon: "none",
            });
          })
          .catch(() => {
            this.setData({ withdrawingId: "" });
            wx.showToast({ title: "网络异常，撤回失败", icon: "none" });
          });
      },
    });
  },

  onNewSubmission(e) {
    const code = e.currentTarget.dataset.code || this.data.code;
    if (!code) return;
    wx.navigateTo({
      url: `/pages/census/entry?code=${encodeURIComponent(code)}`,
    });
  },
});
