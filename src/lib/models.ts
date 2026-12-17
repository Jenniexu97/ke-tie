import type { Channel, PostStatus, Strategy } from "@/lib/copy";

export type PostModel = {
  id: string;
  body: string;
  status: PostStatus;
  statusLabel: string;
  channel: Channel;
  channelLabel: string;
  slotLabel: string;
  seriesName: string | null;
  shiftName: string | null;
  error: string;
  sample: boolean;
};

export type UpcomingModel = {
  id: string;
  title: string;
  when: string;
  excerpt: string | null;
  review: boolean;
  channelLabel: string;
  weekdayLabel: string;
};

export type TodayModel = {
  nowLabel: string;
  held: PostModel[];
  active: PostModel[];
  scheduled: PostModel[];
  recent: PostModel[];
  upcoming: UpcomingModel[];
  series: { id: string; name: string }[];
  defaultWhen: string;
  webhookConfigured: boolean;
  preview: boolean;
  simulated: boolean;
};

export type PieceModel = {
  id: string;
  body: string;
  position: number;
};

export type SeriesModel = {
  id: string;
  name: string;
  note: string;
  strategy: Strategy;
  strategyLabel: string;
  sample: boolean;
  nextExcerpt: string | null;
  exhausted: boolean;
  pieces: PieceModel[];
};

export type ShiftModel = {
  id: string;
  name: string;
  seriesId: string;
  seriesName: string;
  weekdays: number[];
  weekdayLabel: string;
  timeLocal: string;
  timeZone: string;
  timeZoneLabel: string;
  channel: Channel;
  channelLabel: string;
  needsReview: boolean;
  active: boolean;
  sample: boolean;
  nextLabel: string | null;
  nextExcerpt: string | null;
};
