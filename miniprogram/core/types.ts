/** 会话与消息领域模型（与后端接口字段一一对应，见 README「接口对接点」）。 */

export type ChatMessageKind =
  | "member"
  | "kb_answer"
  | "butler_reply"
  | "system"
  | "draft_pending";

export type ReviewStatus = "none" | "pending_review" | "reviewed";

export interface Citation {
  faq_id: string;
  /** 知识库条目 ID；后端返回时透传给 FAQ 详情页用于埋点与回查。 */
  knowledge_id?: string;
  title: string;
}

export interface ChatMessage {
  id: string;
  session_id: string;
  kind: ChatMessageKind;
  content: string;
  /** 毫秒时间戳（服务端返回 ISO8601 时由适配层转换）。 */
  created_at: number;
  citations?: Citation[];
  review_status?: ReviewStatus;
  /** 本地乐观消息状态；服务端消息为空。 */
  status?: "sending" | "sent" | "failed";
  origin?: "server" | "local";
  client_msg_id?: string;
  /** 回复所对应的会员消息 client_msg_id，用于收起 loading 气泡。 */
  reply_to?: string;
  system_level?: "info" | "warning";
  /** 仅内部审核可见的消息为 false；会员端不渲染（缺省视为可见）。 */
  visible_to_member?: boolean;
}

export interface SessionInfo {
  session_id: string;
  reused: boolean;
}

export interface MessagePage {
  messages: ChatMessage[];
  has_more: boolean;
}

export interface SendResult {
  message_id: string;
  client_msg_id: string;
  accepted: boolean;
}

export interface EnsureSessionParams {
  entry_page?: string;
  ctx?: string;
  /** 仅 mock/dev 使用：按场景预置演示对话。 */
  demo?: string;
}

export interface FetchMessagesParams {
  session_id: string;
  after?: string;
  before?: string;
  limit?: number;
}

export interface SendMessageParams {
  session_id: string;
  content: string;
  client_msg_id: string;
}

export interface ButlerApi {
  ensureSession(params: EnsureSessionParams): Promise<SessionInfo>;
  fetchMessages(params: FetchMessagesParams): Promise<MessagePage>;
  sendMessage(params: SendMessageParams): Promise<SendResult>;
}

export class ApiError extends Error {
  readonly code: string;
  readonly statusCode: number;

  constructor(code: string, message: string, statusCode = 0) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.statusCode = statusCode;
  }
}
