/**
 * 按进入页面分组的快捷问题。
 * 4 类入口页面（活动详情、资源大厅、我的报名、首页）+ 默认组，每组固定 3 条。
 * entry_page 同时兼容路由别名，便于其他页面直接带路由跳转。
 */
export type EntryPageKey =
  | "activity_detail"
  | "resource_hall"
  | "my_registrations"
  | "home"
  | "default";

export interface QuickQuestion {
  id: string;
  text: string;
}

export const ENTRY_PAGE_ALIASES: Record<string, EntryPageKey> = {
  activity_detail: "activity_detail",
  "pages/activity/detail": "activity_detail",
  "pages/activity/detail/index": "activity_detail",
  resource_hall: "resource_hall",
  "pages/resource/hall": "resource_hall",
  "pages/resource/hall/index": "resource_hall",
  my_registrations: "my_registrations",
  "pages/member/registrations": "my_registrations",
  "pages/member/registrations/index": "my_registrations",
  home: "home",
  "pages/home/index": "home"
};

export const QUICK_QUESTIONS: Record<EntryPageKey, QuickQuestion[]> = {
  activity_detail: [
    { id: "ad-1", text: "这个活动适合谁参加？" },
    { id: "ad-2", text: "可以带同事吗？" },
    { id: "ad-3", text: "怎么取消报名？" }
  ],
  resource_hall: [
    { id: "rh-1", text: "资源大厅的资源怎么对接？" },
    { id: "rh-2", text: "发布需求需要什么条件？" },
    { id: "rh-3", text: "资源信息多久更新一次？" }
  ],
  my_registrations: [
    { id: "mr-1", text: "我的报名在哪里查看？" },
    { id: "mr-2", text: "报名成功后怎么入场？" },
    { id: "mr-3", text: "可以把名额转给同事吗？" }
  ],
  home: [
    { id: "hm-1", text: "最近有哪些会员活动？" },
    { id: "hm-2", text: "怎么预约会议室？" },
    { id: "hm-3", text: "管家可以帮我做什么？" }
  ],
  default: [
    { id: "df-1", text: "会员空间提供哪些服务？" },
    { id: "df-2", text: "怎么联系管家团队？" },
    { id: "df-3", text: "我的会员权益在哪里查看？" }
  ]
};

export function resolveEntryPageKey(entryPage?: string): EntryPageKey {
  if (!entryPage) return "default";
  const key = entryPage.trim();
  if (!key) return "default";
  return ENTRY_PAGE_ALIASES[key] || "default";
}

export function getQuickQuestions(entryPage?: string): QuickQuestion[] {
  const key = resolveEntryPageKey(entryPage);
  return QUICK_QUESTIONS[key].map((item) => ({ ...item }));
}
