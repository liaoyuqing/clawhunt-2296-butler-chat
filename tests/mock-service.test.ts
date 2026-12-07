import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockApi, resetMockState } from "../miniprogram/mock/butler-service";
import { ApiError } from "../miniprogram/core/types";

const storage: Record<string, string> = {};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 7, 10, 0, 0));
  Object.keys(storage).forEach((key) => delete storage[key]);
  (globalThis as unknown as { wx: unknown }).wx = {
    getStorageSync: (key: string) => storage[key] || "",
    setStorageSync: (key: string, value: string) => {
      storage[key] = value;
    },
    removeStorageSync: (key: string) => {
      delete storage[key];
    }
  };
  resetMockState();
});

afterEach(() => {
  vi.useRealTimers();
  delete (globalThis as unknown as { wx?: unknown }).wx;
});

describe("mock 管家服务", () => {
  it("同一 entry 场景第二次进入复用会话", async () => {
    const api = createMockApi();
    const first = await api.ensureSession({ entry_page: "home", demo: "all" });
    const second = await api.ensureSession({ entry_page: "home", demo: "all" });
    expect(second.session_id).toBe(first.session_id);
    expect(second.reused).toBe(true);
  });

  it("kb 场景首页包含带引用来源的 kb_answer", async () => {
    const api = createMockApi();
    const session = await api.ensureSession({ entry_page: "activity_detail", demo: "kb" });
    const page = await api.fetchMessages({ session_id: session.session_id, limit: 20 });
    const kb = page.messages.find((item) => item.kind === "kb_answer");
    expect(kb).toBeTruthy();
    expect(kb?.citations?.length).toBe(2);
    expect(kb?.citations?.[0].faq_id).toBe("faq_open_day_quota");
  });

  it("发送后 3 秒内不可见回复，3 秒后 after 游标能拉到回复", async () => {
    const api = createMockApi();
    const session = await api.ensureSession({ entry_page: "home", demo: "all" });
    const sent = await api.sendMessage({
      session_id: session.session_id,
      content: "这个活动适合谁参加？",
      client_msg_id: "cm_1"
    });
    expect(sent.accepted).toBe(true);

    const immediate = await api.fetchMessages({
      session_id: session.session_id,
      after: sent.message_id,
      limit: 20
    });
    expect(immediate.messages).toHaveLength(0);

    vi.advanceTimersByTime(3000);
    const later = await api.fetchMessages({
      session_id: session.session_id,
      after: sent.message_id,
      limit: 20
    });
    expect(later.messages).toHaveLength(1);
    expect(later.messages[0].kind).toBe("kb_answer");
    expect(later.messages[0].reply_to).toBe("cm_1");
  });

  it("800ms 内连续发送触发 429 限流", async () => {
    const api = createMockApi();
    const session = await api.ensureSession({ entry_page: "home", demo: "all" });
    await api.sendMessage({
      session_id: session.session_id,
      content: "第一条",
      client_msg_id: "cm_1"
    });

    await expect(
      api.sendMessage({
        session_id: session.session_id,
        content: "第二条",
        client_msg_id: "cm_2"
      })
    ).rejects.toMatchObject({ statusCode: 429 });
  });

  it("空内容发送返回 400 参数错误", async () => {
    const api = createMockApi();
    const session = await api.ensureSession({ entry_page: "home", demo: "empty" });
    await expect(
      api.sendMessage({ session_id: session.session_id, content: "   ", client_msg_id: "cm_x" })
    ).rejects.toBeInstanceOf(ApiError);
  });
});
