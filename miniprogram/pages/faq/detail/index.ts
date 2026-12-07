const FAQ_DETAIL: Record<string, { title: string; body: string; updated: string }> = {
  faq_open_day_quota: {
    title: "会员开放日名额与报名规则",
    body: "会员开放日每月举办一次，每家会员企业可免费报名 2 人，超出部分按 99 元/人收取。名额以小程序报名成功为准，活动开始前 24 小时可取消，未到场将占用当月名额。",
    updated: "2026-11-20"
  },
  faq_open_day_venue: {
    title: "开放日场地与入场方式",
    body: "活动地点为 A 座 3 层路演厅。签到台在电梯厅右侧，出示小程序「我的报名」中的会员码即可入场；建议提前 15 分钟到场。",
    updated: "2026-11-18"
  },
  faq_registration_cancel: {
    title: "报名与取消规则",
    body: "活动开始前 24 小时可在「我的报名」中自助取消；24 小时内取消或未到场，将计入当月爽约记录。连续 2 次爽约将暂停下月报名资格。",
    updated: "2026-11-12"
  }
};

Page({
  data: {
    faqId: "",
    knowledgeId: "",
    title: "FAQ 详情",
    body: "",
    updated: "",
    from: ""
  },

  onLoad(query: Record<string, string | undefined>) {
    const faqId = query.id || "";
    const detail = FAQ_DETAIL[faqId];
    this.setData({
      faqId,
      knowledgeId: query.knowledge_id || "",
      title: detail ? detail.title : "FAQ 详情（示例）",
      body: detail
        ? detail.body
        : "该条 FAQ 由知识库工单维护，mock 模式下仅展示占位内容。",
      updated: detail ? detail.updated : "",
      from: query.from || ""
    });
    if (detail) {
      wx.setNavigationBarTitle({ title: "FAQ 详情" });
    }
  },

  onBack() {
    wx.navigateBack({ delta: 1 });
  }
});
