import { APP_ENV } from "../../../config/env";
import { ChatController, createChatState, type ChatState } from "../../../core/chat-controller";
import { createButlerApi } from "../../../services/index";
import type { Citation } from "../../../core/types";

interface ChatPageData extends ChatState {
  refreshing: boolean;
  demo: string;
  mockMode: boolean;
}

interface ChatPageInstance {
  ctrl: ChatController | null;
}

function safeDecode(value?: string): string {
  if (!value) return "";
  let current = value;
  for (let i = 0; i < 2; i += 1) {
    try {
      const next = decodeURIComponent(current);
      if (next === current) break;
      current = next;
    } catch (error) {
      break;
    }
  }
  return current;
}

function pickDemo(demo?: string): string {
  const allowed = ["all", "kb", "system", "reviewed", "empty"];
  if (demo && allowed.indexOf(demo) >= 0) return demo;
  return "all";
}

Page({
  ctrl: null as ChatController | null,

  data: {
    ...createChatState(),
    refreshing: false,
    demo: "all",
    mockMode: APP_ENV.mode === "mock"
  } as ChatPageData,

  onLoad(query: Record<string, string | undefined>) {
    const self = this as unknown as ChatPageInstance;
    const demo = pickDemo(query.demo);
    this.setData({ demo, mockMode: APP_ENV.mode === "mock" });
    const controllerRef = new ChatController({
      api: createButlerApi(),
      navigator: {
        navigateTo(url: string) {
          wx.navigateTo({
            url,
            fail() {
              wx.showToast({ title: "页面打开失败", icon: "none" });
            }
          });
        }
      },
      toast: {
        show(text: string) {
          wx.showToast({ title: text, icon: "none", duration: 2000 });
        }
      },
      pollIntervalMs: APP_ENV.pollIntervalMs,
      maxPollingMs: APP_ENV.maxPollingMs,
      pageSize: APP_ENV.pageSize,
      onChange: (state: ChatState) => {
        this.setData(state as unknown as Partial<ChatPageData>);
      }
    });
    self.ctrl = controllerRef;
    void controllerRef.init({
      entry_page: safeDecode(query.entry_page),
      ctx: safeDecode(query.ctx),
      q: safeDecode(query.q),
      demo
    });
  },

  onShow() {
    const self = this as unknown as ChatPageInstance;
    if (self.ctrl) self.ctrl.onShow();
  },

  onHide() {
    const self = this as unknown as ChatPageInstance;
    if (self.ctrl) self.ctrl.onHide();
  },

  onUnload() {
    const self = this as unknown as ChatPageInstance;
    if (self.ctrl) {
      self.ctrl.destroy();
      self.ctrl = null;
    }
  },

  onInput(event: WechatMiniprogram.Input) {
    const self = this as unknown as ChatPageInstance;
    if (self.ctrl) self.ctrl.setInput(event.detail.value);
  },

  onSend() {
    const self = this as unknown as ChatPageInstance;
    if (self.ctrl) void self.ctrl.send();
  },

  onQuickQuestion(event: WechatMiniprogram.TouchEvent) {
    const self = this as unknown as ChatPageInstance;
    if (!self.ctrl) return;
    const index = Number(event.currentTarget.dataset.index);
    const question = self.ctrl.getState().quickQuestions[index];
    if (question) void self.ctrl.askQuickQuestion(question);
  },

  onLoadMore() {
    const self = this as unknown as ChatPageInstance;
    if (self.ctrl) void self.ctrl.loadMore();
  },

  onCitationTap(event: WechatMiniprogram.CustomEvent<{ citation: Citation }>) {
    const self = this as unknown as ChatPageInstance;
    if (self.ctrl) self.ctrl.handleCitation(event.detail.citation);
  },

  onRetry(event: WechatMiniprogram.CustomEvent<{ messageId: string }>) {
    const self = this as unknown as ChatPageInstance;
    if (self.ctrl) void self.ctrl.retry(event.detail.messageId);
  },

  onHandoff() {
    const self = this as unknown as ChatPageInstance;
    if (self.ctrl) self.ctrl.handleHandoff();
  },

  async onRefresh() {
    const self = this as unknown as ChatPageInstance;
    if (!self.ctrl) return;
    this.setData({ refreshing: true });
    try {
      await self.ctrl.refresh();
    } finally {
      this.setData({ refreshing: false });
      wx.stopPullDownRefresh();
    }
  }
});
