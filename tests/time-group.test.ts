import { describe, expect, it } from "vitest";
import { formatTimeLabel, groupMessages } from "../miniprogram/utils/time-group";
import { countChars } from "../miniprogram/utils/text";
import type { ChatMessage } from "../miniprogram/core/types";

const NOW = new Date(2026, 11, 7, 10, 0, 0).getTime();

function msg(id: string, timestamp: number, kind: ChatMessage["kind"] = "member"): ChatMessage {
  return { id, session_id: "s1", kind, content: id, created_at: timestamp };
}

describe("时间分组", () => {
  it("今天/昨天/今年/跨年分别格式化为对应样式", () => {
    expect(formatTimeLabel(new Date(2026, 11, 7, 9, 5).getTime(), NOW)).toBe("今天 09:05");
    expect(formatTimeLabel(new Date(2026, 11, 6, 22, 30).getTime(), NOW)).toBe("昨天 22:30");
    expect(formatTimeLabel(new Date(2026, 0, 5, 8, 0).getTime(), NOW)).toBe("1月5日 08:00");
    expect(formatTimeLabel(new Date(2025, 11, 31, 23, 0).getTime(), NOW)).toBe("2025年12月31日 23:00");
  });

  it("跨天或间隔超过 10 分钟时插入时间分隔，否则不插入", () => {
    const messages = [
      msg("a", new Date(2026, 11, 6, 22, 0).getTime()),
      msg("b", new Date(2026, 11, 7, 9, 0).getTime()),
      msg("c", new Date(2026, 11, 7, 9, 5).getTime()),
      msg("d", new Date(2026, 11, 7, 9, 30).getTime())
    ];
    const items = groupMessages(messages, NOW);
    const dividers = items.filter((item) => item.type === "time");
    expect(dividers.map((item) => (item as { label: string }).label)).toEqual([
      "昨天 22:00",
      "今天 09:00",
      "今天 09:30"
    ]);
    expect(items.filter((item) => item.type === "message")).toHaveLength(4);
  });

  it("消息项 key 稳定以便 scroll-into-view 使用", () => {
    const items = groupMessages([msg("m1", NOW)], NOW);
    expect(items.map((item) => item.key)).toEqual([`time-${NOW}-0`, "msg-m1"]);
  });
});

describe("字数统计", () => {
  it("按 Unicode 码点计数，emoji 算 1 个字", () => {
    expect(countChars("你好")).toBe(2);
    expect(countChars("😀")).toBe(1);
    expect(countChars("a😀b")).toBe(3);
  });
});
