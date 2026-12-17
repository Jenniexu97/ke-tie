export const TIMEZONES = [
  { id: "Asia/Singapore", label: "新加坡" },
  { id: "Asia/Shanghai", label: "北京" },
  { id: "Asia/Hong_Kong", label: "香港" },
  { id: "Asia/Tokyo", label: "东京" },
  { id: "Europe/London", label: "伦敦" },
  { id: "America/New_York", label: "纽约" },
  { id: "America/Los_Angeles", label: "洛杉矶" },
  { id: "UTC", label: "UTC" },
] as const;

export type TimeZoneId = (typeof TIMEZONES)[number]["id"];
export type Channel = "desk" | "webhook";
export type Strategy = "loop" | "once";
export type PostStatus = "held" | "scheduled" | "queued" | "ready" | "sent" | "failed" | "skipped";

const WEEKDAY_LABELS = ["一", "二", "三", "四", "五", "六", "日"];

export function timeZoneLabel(id: string): string {
  return TIMEZONES.find((zone) => zone.id === id)?.label ?? id;
}

export function channelLabel(channel: Channel): string {
  return channel === "desk" ? "案头" : "Webhook";
}

export function strategyLabel(strategy: Strategy): string {
  return strategy === "loop" ? "循环" : "发完即止";
}

export function statusLabel(status: PostStatus): string {
  switch (status) {
    case "held":
      return "待审";
    case "scheduled":
      return "已排期";
    case "queued":
      return "待发";
    case "ready":
      return "在案头";
    case "sent":
      return "已发出";
    case "failed":
      return "失败";
    case "skipped":
      return "已跳过";
  }
}

export function formatWeekdays(days: number[]): string {
  const sorted = [...days].sort((a, b) => a - b);
  const key = sorted.join(",");
  if (key === "1,2,3,4,5") return "工作日";
  if (key === "1,2,3,4,5,6,7") return "每天";
  if (key === "6,7") return "周末";
  if (sorted.length === 0) return "没有选日子";
  return sorted.map((day) => `周${WEEKDAY_LABELS[day - 1] ?? "?"}`).join("、");
}

export function isTimeZoneId(value: string): value is TimeZoneId {
  return TIMEZONES.some((zone) => zone.id === value);
}
