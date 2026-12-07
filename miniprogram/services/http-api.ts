import { ApiError } from "../core/types";
import type {
  ButlerApi,
  ChatMessage,
  EnsureSessionParams,
  FetchMessagesParams,
  MessagePage,
  SendMessageParams
} from "../core/types";

/**
 * 真实后端的 HTTP 适配层（接口桩）：默认不启用（APP_ENV.mode = mock）。
 * 契约见 README「接口对接点」，路径与字段均可在 config/env.ts 调整。
 */

export interface HttpApiOptions {
  baseUrl: string;
  timeoutMs?: number;
  getAuth?: () => string;
}

interface RawResponse<T> {
  statusCode: number;
  data: T;
}

function request<T>(url: string, method: "GET" | "POST", data?: unknown, options?: HttpApiOptions): Promise<RawResponse<T>> {
  return new Promise((resolve, reject) => {
    wx.request({
      url,
      method,
      data: data as Record<string, unknown> | undefined,
      timeout: options?.timeoutMs || 10000,
      header: {
        "content-type": "application/json",
        ...(options?.getAuth ? { authorization: `Bearer ${options.getAuth()}` } : {})
      },
      success(res) {
        resolve({ statusCode: res.statusCode, data: res.data as T });
      },
      fail(error) {
        reject(new ApiError("NETWORK_ERROR", error.errMsg || "网络异常"));
      }
    });
  });
}

function toMillis(value: string | number | undefined): number {
  if (typeof value === "number") return value;
  if (!value) return Date.now();
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? Date.now() : parsed;
}

function normalizeMessage(raw: Record<string, unknown>): ChatMessage {
  return {
    id: String(raw.id || ""),
    session_id: String(raw.session_id || ""),
    kind: (raw.kind as ChatMessage["kind"]) || "system",
    content: String(raw.content || ""),
    created_at: toMillis(raw.created_at as string | number | undefined),
    citations: Array.isArray(raw.citations) ? (raw.citations as ChatMessage["citations"]) : [],
    review_status: (raw.review_status as ChatMessage["review_status"]) || "none",
    reply_to: raw.reply_to ? String(raw.reply_to) : undefined,
    visible_to_member: raw.visible_to_member !== false,
    origin: "server",
    status: "sent"
  };
}

export function createHttpApi(config: HttpApiOptions): ButlerApi {
  const base = config.baseUrl.replace(/\/+$/, "");

  const fail = (statusCode: number, data: { code?: string; message?: string } | undefined): never => {
    if (statusCode === 429) throw new ApiError("RATE_LIMITED", "发送太频繁", 429);
    throw new ApiError(data?.code || "HTTP_ERROR", data?.message || `请求失败(${statusCode})`, statusCode);
  };

  return {
    async ensureSession(params: EnsureSessionParams) {
      const response = await request<{ session_id: string; reused?: boolean }>(
        `${base}/api/v1/mini/butler/sessions`,
        "POST",
        { entry_page: params.entry_page, ctx: params.ctx },
        config
      );
      if (response.statusCode >= 400) fail(response.statusCode, response.data as { code?: string; message?: string });
      return { session_id: response.data.session_id, reused: Boolean(response.data.reused) };
    },

    async fetchMessages(params: FetchMessagesParams): Promise<MessagePage> {
      const query = [
        `session_id=${encodeURIComponent(params.session_id)}`,
        params.after ? `after=${encodeURIComponent(params.after)}` : "",
        params.before ? `before=${encodeURIComponent(params.before)}` : "",
        `limit=${params.limit || 20}`
      ]
        .filter(Boolean)
        .join("&");
      const response = await request<{ messages: Record<string, unknown>[]; has_more?: boolean }>(
        `${base}/api/v1/mini/butler/messages?${query}`,
        "GET",
        undefined,
        config
      );
      if (response.statusCode >= 400) fail(response.statusCode, response.data as { code?: string; message?: string });
      const list = Array.isArray(response.data.messages) ? response.data.messages : [];
      return { messages: list.map(normalizeMessage), has_more: Boolean(response.data.has_more) };
    },

    async sendMessage(params: SendMessageParams) {
      const response = await request<{ message_id: string; client_msg_id?: string; accepted?: boolean }>(
        `${base}/api/v1/mini/butler/messages`,
        "POST",
        {
          session_id: params.session_id,
          content: params.content,
          client_msg_id: params.client_msg_id
        },
        config
      );
      if (response.statusCode >= 400) fail(response.statusCode, response.data as { code?: string; message?: string });
      return {
        message_id: response.data.message_id,
        client_msg_id: response.data.client_msg_id || params.client_msg_id,
        accepted: response.data.accepted !== false
      };
    }
  };
}
