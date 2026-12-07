import type { ChatMessage } from "../core/types";

export interface TimeDividerItem {
  type: "time";
  key: string;
  label: string;
}

export interface MessageItem {
  type: "message";
  key: string;
  message: ChatMessage;
}

export type DisplayItem = TimeDividerItem | MessageItem;

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
/** 两条消息间隔超过 10 分钟时补一个时间分隔。 */
const GAP_DIVIDER_MS = 10 * MINUTE;

function pad(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

export function formatTimeLabel(timestamp: number, now: number): string {
  const date = new Date(timestamp);
  const current = new Date(now);
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const dayDiff = Math.round((startOfDay(current) - startOfDay(date)) / DAY);
  if (dayDiff === 0) return `今天 ${time}`;
  if (dayDiff === 1) return `昨天 ${time}`;
  if (date.getFullYear() === current.getFullYear()) {
    return `${date.getMonth() + 1}月${date.getDate()}日 ${time}`;
  }
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${time}`;
}

export function groupMessages(messages: ChatMessage[], now: number): DisplayItem[] {
  const items: DisplayItem[] = [];
  let previous: ChatMessage | undefined;

  messages.forEach((message, index) => {
    const dayChanged =
      !previous || startOfDay(new Date(message.created_at)) !== startOfDay(new Date(previous.created_at));
    const gapTooLarge = previous ? message.created_at - previous.created_at >= GAP_DIVIDER_MS : false;
    if (!previous || dayChanged || gapTooLarge) {
      items.push({
        type: "time",
        key: `time-${message.created_at}-${index}`,
        label: formatTimeLabel(message.created_at, now)
      });
    }
    items.push({ type: "message", key: `msg-${message.id}`, message });
    previous = message;
  });

  return items;
}
