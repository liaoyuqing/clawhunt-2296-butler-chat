import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatController } from "../miniprogram/core/chat-controller";
import { FakeApi, flushAsync, makeMessage, T0 } from "./helpers";

function setup(api: FakeApi, now = T0) {
  const navigations: string[] = [];
  const toasts: string[] = [];
  const controller = new ChatController({
    api,
    navigator: { navigateTo: (url) => navigations.push(url) },
    toast: { show: (text) => toasts.push(text) },
    now: () => now
  });
  return { controller, navigations, toasts };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(T0));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("进入参数与快捷问题", () => {
  it("4 类页面与默认组进入时都显示配置的 3 个快捷问题", async () => {
    const cases: Array<[string | undefined, string[]]> = [
      ["activity_detail", ["ad-1", "ad-2", "ad-3"]],
      ["resource_hall", ["rh-1", "rh-2", "rh-3"]],
      ["my_registrations", ["mr-1", "mr-2", "mr-3"]],
      ["home", ["hm-1", "hm-2", "hm-3"]],
      [undefined, ["df-1", "df-2", "df-3"]]
    ];
    for (const [entryPage, expected] of cases) {
      const api = new FakeApi();
      const { controller } = setup(api);
      await controller.init({ entry_page: entryPage });
      const questions = controller.getState().quickQuestions;
      expect(questions).toHaveLength(3);
      expect(questions.map((item) => item.id)).toEqual(expected);
      controller.destroy();
    }
  });

  it("带 q 参数进入时输入框已填入内容但没有发出请求", async () => {
    const api = new FakeApi();
    const { controller } = setup(api);
    await controller.init({ entry_page: "activity_detail", q: "怎么取消报名？" });

    const state = controller.getState();
    expect(state.inputValue).toBe("怎么取消报名？");
    expect(state.inputLength).toBe(7);
    expect(state.canSend).toBe(true);
    expect(api.sendCalls).toHaveLength(0);
    expect(state.messages).toHaveLength(0);
  });

  it("进入时创建会话并拉取首页消息", async () => {
    const api = new FakeApi();
    api.initialPage = {
      messages: [makeMessage({ id: "m1", created_at: T0 - 60000, kind: "system", content: "欢迎" })],
      has_more: false
    };
    const { controller } = setup(api);
    await controller.init({ entry_page: "home", ctx: "card-1" });

    expect(api.sessionCalls[0].entry_page).toBe("home");
    expect(api.sessionCalls[0].ctx).toBe("card-1");
    expect(controller.getState().sessionId).toBe("sess_1");
    expect(controller.getState().messages).toHaveLength(1);
    expect(controller.getState().loading).toBe(false);
  });
});

describe("消息流与发送", () => {
  it("发送后立即出现本地消息与 loading 状态，轮询到回复后收起", async () => {
    const api = new FakeApi();
    const { controller } = setup(api);
    await controller.init({ entry_page: "home" });

    controller.setInput("这个活动适合谁参加？");
    await controller.send();

    const afterSend = controller.getState();
    expect(afterSend.messages).toHaveLength(1);
    expect(afterSend.messages[0].kind).toBe("member");
    expect(afterSend.messages[0].status).toBe("sent");
    expect(afterSend.waitingReply).toBe(true);
    expect(api.sendCalls).toHaveLength(1);

    api.pendingReplies = [
      makeMessage({
        id: "reply-1",
        created_at: T0 + 3000,
        kind: "kb_answer",
        content: "会员企业可免费报名 2 人",
        citations: [{ faq_id: "faq_a", title: "报名规则" }]
      })
    ];
    await vi.advanceTimersByTimeAsync(5000);
    await flushAsync();

    const afterPoll = controller.getState();
    expect(afterPoll.messages).toHaveLength(2);
    expect(afterPoll.messages[1].kind).toBe("kb_answer");
    expect(afterPoll.waitingReply).toBe(false);
    expect(api.fetchCalls.some((call) => call.after === "srv_1")).toBe(true);
  });

  it("输入为空或超过 500 字时不发送并给出提示", async () => {
    const api = new FakeApi();
    const { controller, toasts } = setup(api);
    await controller.init({ entry_page: "home" });

    controller.setInput("   ");
    await controller.send();
    expect(toasts).toContain("请输入内容");
    expect(api.sendCalls).toHaveLength(0);

    controller.setInput("字".repeat(501));
    expect(controller.getState().canSend).toBe(false);
    await controller.send();
    expect(toasts).toContain("内容不能超过 500 字");
    expect(api.sendCalls).toHaveLength(0);
  });

  it("返回 429 时提示「发送太频繁，请稍后再试」并恢复输入", async () => {
    const api = new FakeApi();
    api.sendBehavior = "429";
    const { controller, toasts } = setup(api);
    await controller.init({ entry_page: "home" });

    controller.setInput("帮我查一下最近的活动");
    const ok = await controller.send();

    expect(ok).toBe(false);
    expect(toasts).toContain("发送太频繁，请稍后再试");
    expect(controller.getState().messages).toHaveLength(0);
    expect(controller.getState().inputValue).toBe("帮我查一下最近的活动");
  });

  it("点击快捷问题会填入并直接发送", async () => {
    const api = new FakeApi();
    const { controller } = setup(api);
    await controller.init({ entry_page: "activity_detail" });

    await controller.askQuickQuestion(controller.getState().quickQuestions[2]);
    expect(api.sendCalls).toHaveLength(1);
    expect(api.sendCalls[0].content).toBe("怎么取消报名？");
  });
});

describe("轮询生命周期", () => {
  it("每 5 秒轮询一次，页面隐藏时停止，重新显示后恢复", async () => {
    const api = new FakeApi();
    const { controller } = setup(api);
    await controller.init({ entry_page: "home" });
    controller.setInput("你好");
    await controller.send();

    const afterCalls = () => api.fetchCalls.filter((call) => Boolean(call.after)).length;
    expect(afterCalls()).toBe(0);

    await vi.advanceTimersByTimeAsync(5000);
    await flushAsync();
    expect(afterCalls()).toBe(1);

    await vi.advanceTimersByTimeAsync(5000);
    await flushAsync();
    expect(afterCalls()).toBe(2);

    controller.onHide();
    expect(controller.getState().polling).toBe(false);
    await vi.advanceTimersByTimeAsync(30000);
    await flushAsync();
    expect(afterCalls()).toBe(2);

    controller.onShow();
    expect(controller.getState().polling).toBe(true);
    await vi.advanceTimersByTimeAsync(5000);
    await flushAsync();
    expect(afterCalls()).toBe(3);
    controller.destroy();
  });

  it("连续轮询满 10 分钟后停止自动轮询并转为手动刷新", async () => {
    const api = new FakeApi();
    const { controller } = setup(api);
    await controller.init({ entry_page: "home" });
    controller.setInput("长期对话测试");
    await controller.send();

    await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
    await flushAsync();

    const state = controller.getState();
    expect(state.polling).toBe(false);
    expect(state.manualRefreshOnly).toBe(true);

    const pollsAtStop = api.fetchCalls.filter((call) => Boolean(call.after)).length;
    expect(pollsAtStop).toBe(120);

    await vi.advanceTimersByTimeAsync(30000);
    await flushAsync();
    expect(api.fetchCalls.filter((call) => Boolean(call.after)).length).toBe(pollsAtStop);

    api.pendingReplies = [makeMessage({ id: "late-1", created_at: T0 + 700000, kind: "system" })];
    const added = await controller.refresh();
    expect(added).toBe(1);
    expect(controller.getState().messages.some((item) => item.id === "late-1")).toBe(true);
    controller.destroy();
  });
});

describe("引用来源与转人工", () => {
  it("点击引用来源跳转 FAQ 详情并带上 faq_id 与 knowledge_id", async () => {
    const api = new FakeApi();
    const { controller, navigations } = setup(api);
    await controller.init({ entry_page: "home" });

    controller.handleCitation({ faq_id: "faq_open_day_quota", knowledge_id: "kb_open_day_quota", title: "名额规则" });
    expect(navigations[0]).toBe("/pages/faq/detail/index?id=faq_open_day_quota&knowledge_id=kb_open_day_quota&from=butler");
  });

  it("visible_to_member=false 的审核中消息不进入会员可见列表", async () => {
    const api = new FakeApi();
    api.initialPage = {
      messages: [
        makeMessage({ id: "m1", created_at: T0 - 3000, kind: "system", content: "欢迎" }),
        makeMessage({ id: "draft-1", created_at: T0 - 2000, kind: "draft_pending", content: "AI 草稿", visible_to_member: false }),
        makeMessage({ id: "m2", created_at: T0 - 1000, kind: "kb_answer", content: "可见回复" })
      ],
      has_more: false
    };
    const { controller } = setup(api);
    await controller.init({ entry_page: "home" });
    const ids = controller.getState().messages.map((item) => item.id);
    expect(ids).toEqual(["m1", "m2"]);
  });

  it("转人工跳转携带 source=butler 与 session_id", async () => {
    const api = new FakeApi();
    const { controller, navigations } = setup(api);
    await controller.init({ entry_page: "home" });

    controller.handleHandoff();
    const url = navigations[0];
    expect(url.startsWith("/pages/support/handoff/index?")).toBe(true);
    const query = new URL(url, "https://example.com").searchParams;
    expect(query.get("source")).toBe("butler");
    expect(query.get("session_id")).toBe("sess_1");
  });
});

describe("历史消息加载", () => {
  it("顶部加载更多会把更早消息插入到列表前面", async () => {
    const api = new FakeApi();
    api.initialPage = { messages: [makeMessage({ id: "m3", created_at: T0 - 1000 })], has_more: true };
    api.olderPage = {
      messages: [
        makeMessage({ id: "m1", created_at: T0 - 3000 }),
        makeMessage({ id: "m2", created_at: T0 - 2000 })
      ],
      has_more: false
    };
    const { controller } = setup(api);
    await controller.init({ entry_page: "home" });

    await controller.loadMore();
    const ids = controller.getState().messages.map((item) => item.id);
    expect(ids).toEqual(["m1", "m2", "m3"]);
    expect(controller.getState().hasMore).toBe(false);
  });
});
