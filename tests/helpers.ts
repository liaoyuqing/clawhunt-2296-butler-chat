import type {
  ButlerApi,
  ChatMessage,
  EnsureSessionParams,
  FetchMessagesParams,
  MessagePage,
  SendMessageParams,
  SendResult
} from "../miniprogram/core/types";
import { ApiError } from "../miniprogram/core/types";

export const T0 = 1765000000000; // 2025-12-06T10:06:40Z 附近的固定时间戳，仅用于测试

export function makeMessage(partial: Partial<ChatMessage> & { id: string; created_at: number }): ChatMessage {
  return {
    session_id: "sess_1",
    kind: "member",
    content: "内容",
    origin: "server",
    status: "sent",
    ...partial
  };
}

export class FakeApi implements ButlerApi {
  sessionId = "sess_1";
  initialPage: MessagePage = { messages: [], has_more: false };
  olderPage: MessagePage = { messages: [], has_more: false };
  pendingReplies: ChatMessage[] = [];
  sessionCalls: EnsureSessionParams[] = [];
  fetchCalls: FetchMessagesParams[] = [];
  sendCalls: SendMessageParams[] = [];
  sendBehavior: "ok" | "429" | "error" = "ok";
  ensureSessionError: Error | null = null;

  async ensureSession(params: EnsureSessionParams) {
    this.sessionCalls.push(params);
    if (this.ensureSessionError) throw this.ensureSessionError;
    return { session_id: this.sessionId, reused: false };
  }

  async fetchMessages(params: FetchMessagesParams): Promise<MessagePage> {
    this.fetchCalls.push(params);
    if (params.after) {
      const replies = this.pendingReplies;
      this.pendingReplies = [];
      return { messages: replies, has_more: false };
    }
    if (params.before) return this.olderPage;
    return this.initialPage;
  }

  async sendMessage(params: SendMessageParams): Promise<SendResult> {
    this.sendCalls.push(params);
    if (this.sendBehavior === "429") throw new ApiError("RATE_LIMITED", "发送太频繁", 429);
    if (this.sendBehavior === "error") throw new ApiError("NETWORK_ERROR", "网络异常");
    return {
      message_id: `srv_${this.sendCalls.length}`,
      client_msg_id: params.client_msg_id,
      accepted: true
    };
  }
}

export interface SetupResult {
  api: FakeApi;
  controller: import("../miniprogram/core/chat-controller").ChatController;
  navigations: string[];
  toasts: string[];
}

export async function flushAsync(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}
