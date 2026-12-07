import { ApiError } from "../core/types";
import type {
  ButlerApi,
  ChatMessage,
  EnsureSessionParams,
  FetchMessagesParams,
  SendMessageParams,
  SendResult
} from "../core/types";

/**
 * 本地 mock 管家服务：不发起网络请求，用于无后端演示、截图与联调前验证。
 * 行为与 README 中的接口契约保持一致（分页游标 after/before、5 秒轮询可见新消息、429 限流）。
 */

const SESSION_STORAGE_KEY_PREFIX = "butler_chat_session_id";
const REPLY_DELAY_MS = 3000;
const REVIEW_DELAY_MS = 6000;
const RATE_LIMIT_MS = 800;

interface MockSession {
  id: string;
  messages: ChatMessage[];
  demo: string;
  seq: number;
  lastSendAt: number;
}

const sessions = new Map<string, MockSession>();
let sessionSeq = 0;

function nowMs(): number {
  return Date.now();
}

function storageKey(demo: string): string {
  return `${SESSION_STORAGE_KEY_PREFIX}::${demo}`;
}

function readStoredSessionId(demo: string): string {
  try {
    if (typeof wx !== "undefined" && typeof wx.getStorageSync === "function") {
      const value = wx.getStorageSync(storageKey(demo));
      return typeof value === "string" ? value : "";
    }
  } catch (error) {
    // 存储不可用时退化为内存会话。
  }
  return "";
}

function storeSessionId(demo: string, sessionId: string): void {
  try {
    if (typeof wx !== "undefined" && typeof wx.setStorageSync === "function") {
      wx.setStorageSync(storageKey(demo), sessionId);
    }
  } catch (error) {
    // 忽略存储失败。
  }
}

function messageId(session: MockSession): string {
  session.seq += 1;
  return `srv_${session.id}_${session.seq}`;
}

function memberMessage(session: MockSession, content: string, createdAt: number): ChatMessage {
  return {
    id: messageId(session),
    session_id: session.id,
    kind: "member",
    content,
    created_at: createdAt,
    origin: "server",
    status: "sent"
  };
}

function seedMessages(session: MockSession, demo: string): ChatMessage[] {
  const base = nowMs();
  const minute = 60 * 1000;
  const seed: ChatMessage[] = [];

  const push = (partial: Omit<ChatMessage, "id" | "session_id" | "origin">) => {
    seed.push({ ...partial, id: messageId(session), session_id: session.id, origin: "server" });
  };

  const wants = (scene: string) => demo === "all" || demo === scene;

  if (demo !== "kb" && demo !== "reviewed") {
    push({
      kind: "system",
      content: "会话已创建，管家会尽快回复；复杂问题将由管家团队审核后答复。",
      created_at: base - 11 * minute,
      system_level: "info"
    });
  }

  if (wants("kb") || demo === "all") {
    push({
      kind: "member",
      content: "下周三的会员开放日还有名额吗？",
      created_at: base - 9 * minute
    });
    push({
      kind: "kb_answer",
      content: "下周三「产业资源开放日」还有 12 个名额，会员企业可免费报名 2 人。活动地点在 A 座 3 层路演厅，签到后凭会员码入场。",
      created_at: base - 8 * minute,
      citations: [
        { faq_id: "faq_open_day_quota", knowledge_id: "kb_open_day_quota", title: "会员开放日名额与报名规则" },
        { faq_id: "faq_open_day_venue", knowledge_id: "kb_open_day_venue", title: "开放日场地与入场方式" }
      ],
      review_status: "none"
    });
  }

  if (wants("system") || demo === "all") {
    push({
      kind: "system",
      content: "你的问题涉及具体合同条款，已转交管家团队，AI 草稿正在等待人工确认。",
      created_at: base - 7 * minute,
      system_level: "warning"
    });
    push({
      kind: "draft_pending",
      content: "AI 草稿待人工确认，管家团队审核通过后会在这里回复你。",
      created_at: base - 6.5 * minute,
      review_status: "pending_review"
    });
  }

  if (wants("reviewed") || demo === "all") {
    if (demo === "reviewed") {
      push({
        kind: "member",
        content: "我们公司想预订下月的路演厅，流程是什么？",
        created_at: base - 5 * minute
      });
    }
    push({
      kind: "butler_reply",
      content: "路演厅预订分三步：在小程序「场地预约」提交时间与人数 → 管家 1 个工作日内确认档期 → 签署使用确认单后锁定。会员企业每月有 2 次免费使用额度。",
      created_at: base - 4 * minute,
      review_status: "reviewed"
    });
  }

  if (demo === "empty") return [];
  return seed.sort((a, b) => a.created_at - b.created_at);
}

function delivered(session: MockSession): ChatMessage[] {
  const current = nowMs();
  return session.messages
    .filter((item) => item.created_at <= current)
    .sort((a, b) => a.created_at - b.created_at);
}

function buildReply(session: MockSession, content: string, clientMsgId: string): ChatMessage[] {
  const base = nowMs();
  const replies: ChatMessage[] = [];

  if (content.indexOf("人工") >= 0 || content.indexOf("投诉") >= 0) {
    replies.push({
      id: messageId(session),
      session_id: session.id,
      kind: "system",
      content: "问题已转交管家团队，审核通过后会在这里回复你。",
      created_at: base + 1500,
      system_level: "info",
      visible_to_member: true,
      reply_to: clientMsgId,
      origin: "server"
    });
    replies.push({
      id: messageId(session),
      session_id: session.id,
      kind: "draft_pending",
      content: "AI 草稿待人工确认，管家团队审核后会在这里回复你。",
      created_at: base + REPLY_DELAY_MS,
      review_status: "pending_review",
      reply_to: clientMsgId,
      origin: "server"
    });
    replies.push({
      id: messageId(session),
      session_id: session.id,
      kind: "butler_reply",
      content: "已收到你的转人工请求，管家团队会在 30 分钟内跟进；紧急事项可拨打会员服务热线。",
      created_at: base + REVIEW_DELAY_MS,
      review_status: "reviewed",
      reply_to: clientMsgId,
      origin: "server"
    });
  } else {
    replies.push({
      id: messageId(session),
      session_id: session.id,
      kind: "kb_answer",
      content: "已为你查到相关信息：会员企业可在「我的报名」中查看报名记录，活动开始前 24 小时可取消；如需带同事参加，请在报名时填写随行人数。",
      created_at: base + REPLY_DELAY_MS,
      citations: [{ faq_id: "faq_registration_cancel", knowledge_id: "kb_registration_cancel", title: "报名与取消规则" }],
      review_status: "none",
      reply_to: clientMsgId,
      origin: "server"
    });
  }
  return replies;
}

export function createMockApi(): ButlerApi {
  return {
    async ensureSession(params: EnsureSessionParams) {
      const demo = params.demo || "all";
      const stored = readStoredSessionId(demo);
      if (stored && sessions.has(stored)) {
        return { session_id: stored, reused: true };
      }
      sessionSeq += 1;
      const id = stored || `mock_${Date.now()}_${sessionSeq}`;
      const session: MockSession = {
        id,
        messages: [],
        demo,
        seq: 0,
        lastSendAt: 0
      };
      session.messages = seedMessages(session, demo);
      sessions.set(id, session);
      storeSessionId(demo, id);
      return { session_id: id, reused: false };
    },

    async fetchMessages(params: FetchMessagesParams) {
      const session = sessions.get(params.session_id);
      if (!session) throw new ApiError("SESSION_NOT_FOUND", "会话不存在", 404);
      const list = delivered(session);
      const limit = params.limit || 20;

      if (params.after) {
        const index = list.findIndex((item) => item.id === params.after);
        const tail = index >= 0 ? list.slice(index + 1) : list.slice(-limit);
        return { messages: tail.slice(0, limit), has_more: tail.length > limit };
      }

      if (params.before) {
        const index = list.findIndex((item) => item.id === params.before);
        const head = index > 0 ? list.slice(0, index) : [];
        const start = Math.max(0, head.length - limit);
        return { messages: head.slice(start), has_more: start > 0 };
      }

      const start = Math.max(0, list.length - limit);
      return { messages: list.slice(start), has_more: start > 0 };
    },

    async sendMessage(params: SendMessageParams): Promise<SendResult> {
      const session = sessions.get(params.session_id);
      if (!session) throw new ApiError("SESSION_NOT_FOUND", "会话不存在", 404);
      const current = nowMs();
      if (current - session.lastSendAt < RATE_LIMIT_MS) {
        throw new ApiError("RATE_LIMITED", "发送太频繁", 429);
      }
      const content = (params.content || "").trim();
      if (content.length < 1 || content.length > 500) {
        throw new ApiError("INVALID_CONTENT", "内容需为 1-500 字", 400);
      }
      session.lastSendAt = current;
      const message = memberMessage(session, content, current);
      message.client_msg_id = params.client_msg_id;
      session.messages.push(message);
      session.messages = session.messages.concat(buildReply(session, content, params.client_msg_id));
      return { message_id: message.id, client_msg_id: params.client_msg_id, accepted: true };
    }
  };
}

/** 仅供调试：清空 mock 会话与本地缓存的会话 id。 */
export function resetMockState(): void {
  sessions.clear();
  try {
    if (typeof wx !== "undefined" && typeof wx.removeStorageSync === "function") {
      ["all", "kb", "system", "reviewed", "empty"].forEach((demo) => {
        wx.removeStorageSync(storageKey(demo));
      });
    }
  } catch (error) {
    // 忽略。
  }
}
