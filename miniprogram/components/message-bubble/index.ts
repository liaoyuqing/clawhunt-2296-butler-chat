import type { ChatMessage } from "../../core/types";

Component({
  properties: {
    message: {
      type: Object,
      value: {}
    }
  },

  data: {
    isMember: false,
    isKb: false,
    isButler: false,
    isSystem: false,
    isDraft: false,
    reviewed: false,
    pendingReview: false,
    failed: false,
    citations: [] as Array<{ faq_id: string; knowledge_id?: string; title: string }>
  },

  observers: {
    message(this: WechatMiniprogram.Component.TrivialInstance, value: ChatMessage | null) {
      const message = value || ({} as ChatMessage);
      const kind = message.kind || "system";
      this.setData({
        isMember: kind === "member",
        isKb: kind === "kb_answer",
        isButler: kind === "butler_reply",
        isSystem: kind === "system",
        isDraft: kind === "draft_pending",
        reviewed: kind === "butler_reply" && message.review_status === "reviewed",
        pendingReview: message.review_status === "pending_review",
        failed: message.status === "failed",
        citations: Array.isArray(message.citations) ? message.citations : []
      });
    }
  },

  methods: {
    onCitationTap(event: WechatMiniprogram.TouchEvent) {
      const dataset = event.currentTarget.dataset as { faq?: string; knowledge?: string; title?: string };
      this.triggerEvent("citationtap", {
        citation: { faq_id: dataset.faq || "", knowledge_id: dataset.knowledge || "", title: dataset.title || "" }
      });
    },

    onRetry() {
      const message = this.data.message as unknown as ChatMessage;
      this.triggerEvent("retry", { messageId: message && message.id ? message.id : "" });
    }
  }
});
