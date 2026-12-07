import { describe, expect, it } from "vitest";
import {
  ENTRY_PAGE_ALIASES,
  getQuickQuestions,
  QUICK_QUESTIONS,
  resolveEntryPageKey
} from "../miniprogram/config/quick-questions";

describe("快捷问题配置", () => {
  it("覆盖活动详情、资源大厅、我的报名、首页 4 类页面与默认组，每组恰好 3 条", () => {
    const keys = ["activity_detail", "resource_hall", "my_registrations", "home", "default"];
    keys.forEach((key) => {
      const group = QUICK_QUESTIONS[key as keyof typeof QUICK_QUESTIONS];
      expect(group, key).toBeTruthy();
      expect(group, key).toHaveLength(3);
      group.forEach((item) => {
        expect(item.id.length).toBeGreaterThan(0);
        expect(item.text.length).toBeGreaterThan(0);
      });
    });
  });

  it("问题 id 全局唯一，文案不重复", () => {
    const all = Object.values(QUICK_QUESTIONS).flat();
    expect(new Set(all.map((item) => item.id)).size).toBe(all.length);
    expect(new Set(all.map((item) => item.text)).size).toBe(all.length);
  });

  it("活动详情组的 3 个问题与需求示例一致", () => {
    expect(QUICK_QUESTIONS.activity_detail.map((item) => item.text)).toEqual([
      "这个活动适合谁参加？",
      "可以带同事吗？",
      "怎么取消报名？"
    ]);
  });

  it("entry_page 支持路由别名解析", () => {
    expect(resolveEntryPageKey("pages/activity/detail")).toBe("activity_detail");
    expect(resolveEntryPageKey("pages/resource/hall")).toBe("resource_hall");
    expect(resolveEntryPageKey("pages/member/registrations")).toBe("my_registrations");
    expect(resolveEntryPageKey("pages/home/index")).toBe("home");
    expect(resolveEntryPageKey(undefined)).toBe("default");
    expect(resolveEntryPageKey("unknown_page")).toBe("default");
  });

  it("未知入口回落到默认组，且返回副本不污染配置", () => {
    const questions = getQuickQuestions("unknown_page");
    expect(questions.map((item) => item.id)).toEqual(["df-1", "df-2", "df-3"]);
    questions[0].text = "被修改";
    expect(QUICK_QUESTIONS.default[0].text).not.toBe("被修改");
  });

  it("别名表只指向合法分组", () => {
    const valid = Object.keys(QUICK_QUESTIONS);
    Object.values(ENTRY_PAGE_ALIASES).forEach((key) => {
      expect(valid).toContain(key);
    });
  });
});
