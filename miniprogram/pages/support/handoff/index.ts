Page({
  data: {
    source: "",
    sessionId: "",
    copied: false
  },

  onLoad(query: Record<string, string | undefined>) {
    this.setData({
      source: query.source || "",
      sessionId: query.session_id || ""
    });
  },

  onConfirm() {
    wx.showToast({ title: "已通知管家团队", icon: "success" });
  },

  onBack() {
    wx.navigateBack({ delta: 1 });
  }
});
