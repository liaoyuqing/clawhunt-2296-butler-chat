import { getQuickQuestions, resolveEntryPageKey, type EntryPageKey, type QuickQuestion } from "../config/quick-questions";
import { countChars, isBlank } from "../utils/text";
import { groupMessages, type DisplayItem } from "../utils/time-group";
import { ApiError, type ButlerApi, type ChatMessage, type Citation, type MessagePage } from "./types";

export interface ChatScheduler {
  setInterval(handler: () => void, ms: number): number;
  clearInterval(id: number): void;
}

export interface ChatNavigator {
  navigateTo(url: string): void;
}

export interface ChatToast {
  show(text: string): void;
}

export interface ChatControllerOptions {
  api: ButlerApi;
  navigator: ChatNavigator;
  toast: ChatToast;
  scheduler?: ChatScheduler;
  now?: () => number;
  pollIntervalMs?: number;
  maxPollingMs?: number;
  pageSize?: number;
  onChange?: (state: ChatState) => void;
}

export interface ChatState {
  sessionId: string;
  entryKey: EntryPageKey;
  messages: ChatMessage[];
  displayItems: DisplayItem[];
  quickQuestions: QuickQuestion[];
  inputValue: string;
  inputLength: number;
  canSend: boolean;
  loading: boolean;
  loadingMore: boolean;
  sending: boolean;
  waitingReply: boolean;
  polling: boolean;
  manualRefreshOnly: boolean;
  pendingReview: boolean;
  hasMore: boolean;
  scrollAnchor: string;
  errorText: string;
}

export interface ChatInitParams {
  entry_page?: string;
  ctx?: string;
  q?: string;
  demo?: string;
}

const defaultScheduler: ChatScheduler = {
  setInterval(handler, ms) {
    return setInterval(handler, ms) as unknown as number;
  },
  clearInterval(id) {
    clearInterval(id as unknown as ReturnType<typeof setInterval>);
  }
};

export function createChatState(): ChatState {
  return {
    sessionId: "",
    entryKey: "default",
    messages: [],
    displayItems: [],
    quickQuestions: [],
    inputValue: "",
    inputLength: 0,
    canSend: false,
    loading: true,
    loadingMore: false,
    sending: false,
    waitingReply: false,
    polling: false,
    manualRefreshOnly: false,
    pendingReview: false,
    hasMore: false,
    scrollAnchor: "",
    errorText: ""
  };
}

/**
 * 管家对话页的状态与轮询控制器。
 * 不直接依赖 wx：页面注入导航、Toast、定时器，便于 vitest 单测（可 mock 定时器）。
 */
export class ChatController {
  private readonly api: ButlerApi;
  private readonly navigator: ChatNavigator;
  private readonly toast: ChatToast;
  private readonly scheduler: ChatScheduler;
  private readonly now: () => number;
  private readonly pollIntervalMs: number;
  private readonly maxPollingMs: number;
  private readonly pageSize: number;
  private readonly onChange?: (state: ChatState) => void;

  private state: ChatState = createChatState();
  private timerId: number | null = null;
  private pollElapsedMs = 0;
  private pollingWanted = false;
  private pollInFlight = false;
  private lastServerMessageId = "";
  private destroyed = false;
  private clientSeq = 0;

  constructor(options: ChatControllerOptions) {
    this.api = options.api;
    this.navigator = options.navigator;
    this.toast = options.toast;
    this.scheduler = options.scheduler || defaultScheduler;
    this.now = options.now || (() => Date.now());
    this.pollIntervalMs = options.pollIntervalMs || 5000;
    this.maxPollingMs = options.maxPollingMs || 10 * 60 * 1000;
    this.pageSize = options.pageSize || 20;
    this.onChange = options.onChange;
  }

  getState(): ChatState {
    return this.state;
  }

  async init(params: ChatInitParams = {}): Promise<void> {
    const entryKey = resolveEntryPageKey(params.entry_page);
    this.state.entryKey = entryKey;
    this.state.quickQuestions = getQuickQuestions(params.entry_page);
    this.state.inputValue = params.q || "";
    this.syncInputMeta();
    this.state.loading = true;
    this.emit();

    try {
      const session = await this.api.ensureSession({
        entry_page: entryKey,
        ctx: params.ctx,
        demo: params.demo
      });
      this.state.sessionId = session.session_id;
      const page = await this.api.fetchMessages({
        session_id: session.session_id,
        limit: this.pageSize
      });
      this.applyServerMessages(page.messages, "initial");
      this.state.hasMore = page.has_more;
      this.state.loading = false;
      this.emit();
    } catch (error) {
      this.state.loading = false;
      this.state.errorText = "会话加载失败，请下拉重试";
      this.emit();
    }
  }

  onShow(): void {
    if (this.destroyed) return;
    if (this.pollingWanted && !this.state.manualRefreshOnly) {
      this.startTimer();
    }
  }

  onHide(): void {
    this.stopTimer();
    this.state.polling = false;
    this.emit();
  }

  setInput(value: string): void {
    this.state.inputValue = value;
    this.syncInputMeta();
    this.emit();
  }

  async send(): Promise<boolean> {
    const content = this.state.inputValue.trim();
    if (this.state.sending) return false;
    if (isBlank(content)) {
      this.toast.show("请输入内容");
      return false;
    }
    if (countChars(content) > 500) {
      this.toast.show("内容不能超过 500 字");
      return false;
    }
    if (!this.state.sessionId) {
      this.toast.show("会话尚未就绪，请稍后重试");
      return false;
    }

    this.clientSeq += 1;
    const clientId = `cm_${this.now()}_${this.clientSeq}`;
    const local: ChatMessage = {
      id: clientId,
      session_id: this.state.sessionId,
      kind: "member",
      content,
      created_at: this.now(),
      status: "sending",
      origin: "local",
      client_msg_id: clientId
    };

    this.state.messages = this.state.messages.concat(local);
    this.state.inputValue = "";
    this.syncInputMeta();
    this.state.sending = true;
    this.state.waitingReply = true;
    this.refreshDisplay();
    this.startAutoPolling();
    this.emit();

    try {
      const result = await this.api.sendMessage({
        session_id: this.state.sessionId,
        content,
        client_msg_id: clientId
      });
      const current = this.state.messages.find((item) => item.id === clientId);
      if (current) {
        current.id = result.message_id || clientId;
        current.status = "sent";
        current.origin = "server";
      }
      if (result.message_id) {
        this.lastServerMessageId = result.message_id;
      }
      this.state.errorText = "";
      return true;
    } catch (error) {
      this.state.messages = this.state.messages.filter((item) => item.id !== clientId);
      this.state.inputValue = content;
      this.syncInputMeta();
      this.state.waitingReply = false;
      if (error instanceof ApiError && (error.statusCode === 429 || error.code === "RATE_LIMITED")) {
        this.toast.show("发送太频繁，请稍后再试");
      } else {
        this.toast.show("发送失败，请稍后重试");
      }
      return false;
    } finally {
      this.state.sending = false;
      this.syncInputMeta();
      this.refreshDisplay();
      this.emit();
    }
  }

  async askQuickQuestion(question: QuickQuestion | string): Promise<boolean> {
    const text = typeof question === "string" ? question : question.text;
    this.state.inputValue = text;
    this.syncInputMeta();
    this.emit();
    return this.send();
  }

  async loadMore(): Promise<void> {
    if (this.state.loadingMore || !this.state.hasMore || !this.state.sessionId) return;
    const first = this.state.messages.find((item) => item.origin !== "local");
    this.state.loadingMore = true;
    this.emit();
    try {
      const page = await this.api.fetchMessages({
        session_id: this.state.sessionId,
        before: first ? first.id : undefined,
        limit: this.pageSize
      });
      this.applyServerMessages(page.messages, "prepend");
      this.state.hasMore = page.has_more;
    } catch (error) {
      this.toast.show("加载更多失败，请稍后重试");
    } finally {
      this.state.loadingMore = false;
      this.emit();
    }
  }

  /** 手动下拉刷新：自动轮询停止后使用。 */
  async refresh(): Promise<number> {
    if (!this.state.sessionId) return 0;
    try {
      const page = await this.api.fetchMessages({
        session_id: this.state.sessionId,
        after: this.lastServerMessageId,
        limit: this.pageSize
      });
      const added = this.applyServerMessages(page.messages, "append");
      if (added === 0) {
        this.toast.show("已是最新消息");
      }
      this.emit();
      return added;
    } catch (error) {
      this.toast.show("刷新失败，请稍后重试");
      return 0;
    }
  }

  handleCitation(citation: Citation): void {
    if (!citation || !citation.faq_id) return;
    const query = [`id=${encodeURIComponent(citation.faq_id)}`];
    if (citation.knowledge_id) query.push(`knowledge_id=${encodeURIComponent(citation.knowledge_id)}`);
    query.push("from=butler");
    this.navigator.navigateTo(`/pages/faq/detail/index?${query.join("&")}`);
  }

  handleHandoff(): void {
    const sessionId = encodeURIComponent(this.state.sessionId || "");
    this.navigator.navigateTo(`/pages/support/handoff/index?source=butler&session_id=${sessionId}`);
  }

  async retry(messageId: string): Promise<void> {
    const target = this.state.messages.find((item) => item.id === messageId);
    if (!target || target.status !== "failed") return;
    this.state.messages = this.state.messages.filter((item) => item.id !== messageId);
    this.state.inputValue = target.content;
    this.syncInputMeta();
    this.refreshDisplay();
    this.emit();
    await this.send();
  }

  destroy(): void {
    this.destroyed = true;
    this.stopTimer();
  }

  private startAutoPolling(): void {
    this.pollingWanted = true;
    if (this.state.manualRefreshOnly) return;
    this.startTimer();
  }

  private startTimer(): void {
    if (this.timerId !== null || this.destroyed) return;
    this.timerId = this.scheduler.setInterval(() => this.onTick(), this.pollIntervalMs);
    this.state.polling = true;
  }

  private stopTimer(): void {
    if (this.timerId !== null) {
      this.scheduler.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  private onTick(): void {
    if (this.destroyed) return;
    this.pollElapsedMs += this.pollIntervalMs;
    void this.pollOnce();
    if (this.pollElapsedMs >= this.maxPollingMs) {
      this.stopTimer();
      this.pollingWanted = false;
      this.state.polling = false;
      this.state.manualRefreshOnly = true;
      this.emit();
    }
  }

  private async pollOnce(): Promise<void> {
    if (this.pollInFlight || !this.state.sessionId) return;
    this.pollInFlight = true;
    try {
      const page = await this.api.fetchMessages({
        session_id: this.state.sessionId,
        after: this.lastServerMessageId,
        limit: this.pageSize
      });
      const added = this.applyServerMessages(page.messages, "append");
      if (added > 0) this.emit();
    } catch (error) {
      // 轮询失败保持静默，下个周期重试；连续失败不打断会话。
    } finally {
      this.pollInFlight = false;
    }
  }

  private applyServerMessages(messages: ChatMessage[], mode: "initial" | "append" | "prepend"): number {
    const existing = new Set(this.state.messages.map((item) => item.id));
    const incoming: ChatMessage[] = [];
    messages.forEach((message) => {
      if (!message || !message.id || existing.has(message.id)) return;
      // 后端可见性开关：审核中的 AI 草稿可能随消息下发，但只允许会员可见的消息进入列表。
      if (message.visible_to_member === false) return;
      existing.add(message.id);
      incoming.push({
        ...message,
        origin: "server",
        status: message.status || "sent"
      });
    });

    if (mode === "prepend") {
      this.state.messages = incoming.concat(this.state.messages);
    } else {
      this.state.messages = this.state.messages.concat(incoming);
    }
    this.state.messages.sort((a, b) => a.created_at - b.created_at || (a.id < b.id ? -1 : 1));

    if (incoming.length > 0) {
      this.state.waitingReply = false;
      if (incoming.some((item) => item.kind === "draft_pending")) this.state.pendingReview = true;
      if (incoming.some((item) => item.kind === "butler_reply" && item.review_status === "reviewed")) {
        this.state.pendingReview = false;
      }
    }

    this.recomputeLastServerId();
    this.refreshDisplay();
    return incoming.length;
  }

  private recomputeLastServerId(): void {
    const serverMessages = this.state.messages.filter((item) => item.origin !== "local" && item.id);
    this.lastServerMessageId = serverMessages.length > 0 ? serverMessages[serverMessages.length - 1].id : "";
  }

  private refreshDisplay(): void {
    this.state.displayItems = groupMessages(this.state.messages, this.now());
    const last = this.state.displayItems[this.state.displayItems.length - 1];
    this.state.scrollAnchor = last ? last.key : "";
  }

  private syncInputMeta(): void {
    const length = countChars(this.state.inputValue);
    this.state.inputLength = length;
    this.state.canSend = length >= 1 && length <= 500 && !this.state.sending;
  }

  private emit(): void {
    if (this.onChange) this.onChange(this.state);
  }
}
