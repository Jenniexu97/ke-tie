import { createHmac } from "node:crypto";
import {
  channelLabel,
  formatWeekdays,
  isTimeZoneId,
  statusLabel,
  strategyLabel,
  timeZoneLabel,
  type Channel,
  type PostStatus,
  type Strategy,
} from "@/lib/copy";
import { sql, withTransaction, type Query } from "@/lib/db";
import { HttpError, type Lane } from "@/lib/http";
import type { PostModel, SeriesModel, ShiftModel, TodayModel } from "@/lib/models";
import {
  formatLocalInput,
  formatWhen,
  latestDueSlot,
  localInputToUtc,
  parseWeekdays,
  upcomingSlot,
} from "@/lib/slots";

const BODY_MAX = 4000;
const NAME_MAX = 40;
const NOTE_MAX = 200;
const SERIES_MAX = 30;
const PIECE_MAX = 200;
const SHIFT_MAX = 40;
const WEBHOOK_BUDGET = 5;

type ShiftRow = {
  id: string;
  series_id: string;
  weekdays: string;
  time_local: string;
  timezone: string;
  channel: Channel;
  needs_review: boolean;
  last_slot: Date | string | null;
};

type PieceRow = { id: string; body: string; position: number };

function asBool(value: unknown): boolean {
  return value === true || value === "t" || value === "true";
}

function asInt(value: unknown): number {
  return typeof value === "number" ? value : Number(value);
}

function sameTime(value: Date | string | null, slot: Date): boolean {
  if (value == null) return false;
  const time = value instanceof Date ? value.getTime() : Date.parse(String(value));
  return time === slot.getTime();
}

function webhookTarget(): string | null {
  const raw = process.env.WEBHOOK_URL?.trim() ?? "";
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function webhookConfigured(): boolean {
  return webhookTarget() !== null;
}

function requireBody(value: string): string {
  if (!value) throw new HttpError(400, "先写正文");
  if (value.length > BODY_MAX) throw new HttpError(400, `正文请停在 ${BODY_MAX} 字以内`);
  return value;
}

function requireName(value: string): string {
  if (!value) throw new HttpError(400, "先起个名字");
  if (value.length > NAME_MAX) throw new HttpError(400, `名字请停在 ${NAME_MAX} 字以内`);
  return value;
}

function requireChannel(value: string): Channel {
  if (value === "desk" || value === "webhook") return value;
  throw new HttpError(400, "通道只能是案头或 Webhook");
}

function requireStrategy(value: string): Strategy {
  if (value === "loop" || value === "once") return value;
  throw new HttpError(400, "供稿方式只能是循环或发完即止");
}

function requireZone(value: string): string {
  if (!isTimeZoneId(value)) throw new HttpError(400, "选一个列出的时区");
  return value;
}

function requireClock(value: string): string {
  const match = /^([01]\d|2[0-3]):([0-5]\d)/.exec(value.trim());
  if (!match) throw new HttpError(400, "时间用 09:30 这种写法");
  return `${match[1]}:${match[2]}`;
}

function requireDays(days: number[]): number[] {
  const clean = [...new Set(days.filter((day) => Number.isInteger(day) && day >= 1 && day <= 7))].sort(
    (a, b) => a - b,
  );
  if (clean.length === 0) throw new HttpError(400, "至少选一天");
  return clean;
}

function excerpt(body: string | null): string | null {
  if (!body) return null;
  const line = body.replace(/\s+/g, " ").trim();
  return line.length > 72 ? `${line.slice(0, 72)}…` : line;
}

function toPost(row: {
  id: string;
  body: string;
  status: PostStatus;
  channel: Channel;
  slot_at: Date | string;
  timezone: string;
  series_name: string | null;
  shift_name: string | null;
  error: string;
  sample: boolean | string | null;
}): PostModel {
  const slot = row.slot_at instanceof Date ? row.slot_at : new Date(String(row.slot_at));
  return {
    id: row.id,
    body: row.body,
    status: row.status,
    statusLabel: statusLabel(row.status),
    channel: row.channel,
    channelLabel: channelLabel(row.channel),
    slotLabel: `${formatWhen(slot, row.timezone)} · ${timeZoneLabel(row.timezone)}`,
    seriesName: row.series_name,
    shiftName: row.shift_name,
    error: row.error,
    sample: asBool(row.sample),
  };
}

const POST_SELECT = `
  select p.id, p.body, p.status, p.channel, p.slot_at, p.timezone, p.error,
         s.name as series_name, sh.name as shift_name, s.sample as sample
  from posts p
  left join series s on s.id = p.series_id
  left join shifts sh on sh.id = p.shift_id
`;

export async function prepareDesk(lane: Lane, now = new Date()): Promise<number> {
  const created = await materializeDue(lane, now);
  await sql(
    `update posts set status = 'ready', error = ''
     where lane = $1 and status = 'queued' and channel = 'desk' and slot_at <= $2`,
    [lane, now.toISOString()],
  );
  return created;
}

export async function materializeDue(lane: Lane, now = new Date()): Promise<number> {
  return withTransaction(async (q) => {
    await q(`select id from series where lane = $1 order by id for update`, [lane]);
    const shifts = await q<ShiftRow>(
      `select id, series_id, weekdays, time_local, timezone, channel, needs_review, last_slot
       from shifts
       where lane = $1 and active = true
       order by id
       for update`,
      [lane],
    );
    let created = 0;
    for (const shift of shifts) {
      const slot = latestDueSlot({
        now,
        weekdays: parseWeekdays(shift.weekdays),
        timeLocal: shift.time_local,
        timeZone: shift.timezone,
      });
      if (!slot || sameTime(shift.last_slot, slot)) continue;
      created += await takePiece(q, lane, shift, slot);
    }
    return created;
  });
}

async function takePiece(q: Query, lane: Lane, shift: ShiftRow, slot: Date): Promise<number> {
  const seriesRows = await q<{ strategy: Strategy; next_position: number }>(
    `select strategy, next_position from series where id = $1 and lane = $2`,
    [shift.series_id, lane],
  );
  const series = seriesRows[0];
  if (!series) {
    await markSlot(q, shift.id, slot);
    return 0;
  }
  const piece = await nextPiece(q, shift.series_id, asInt(series.next_position), series.strategy);
  if (!piece) {
    const inserted = await q<{ id: string }>(
      `insert into posts (id, lane, shift_id, series_id, slot_at, timezone, body, channel, status, error)
       values (gen_random_uuid(), $1, $2, $3, $4, $5, $7, $6, 'skipped', '稿库已经发完')
       on conflict (shift_id, slot_at) do nothing
       returning id`,
      [lane, shift.id, shift.series_id, slot.toISOString(), shift.timezone, shift.channel, "这一班没有稿可发。"],
    );
    await markSlot(q, shift.id, slot);
    return inserted.length;
  }
  const status: PostStatus = asBool(shift.needs_review) ? "held" : "queued";
  const inserted = await q<{ id: string }>(
    `insert into posts (id, lane, shift_id, series_id, piece_id, slot_at, timezone, body, channel, status)
     values (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9)
     on conflict (shift_id, slot_at) do nothing
     returning id`,
    [
      lane,
      shift.id,
      shift.series_id,
      piece.id,
      slot.toISOString(),
      shift.timezone,
      piece.body,
      shift.channel,
      status,
    ],
  );
  await markSlot(q, shift.id, slot);
  if (inserted.length === 0) return 0;
  await q(`update series set next_position = $2 where id = $1`, [shift.series_id, asInt(piece.position) + 1]);
  return 1;
}

async function nextPiece(
  q: Query,
  seriesId: string,
  nextPosition: number,
  strategy: Strategy,
): Promise<PieceRow | undefined> {
  const ahead = await q<PieceRow>(
    `select id, body, position from pieces
     where series_id = $1 and position >= $2
     order by position asc
     limit 1`,
    [seriesId, nextPosition],
  );
  if (ahead[0]) return ahead[0];
  if (strategy !== "loop") return undefined;
  const first = await q<PieceRow>(
    `select id, body, position from pieces where series_id = $1 order by position asc limit 1`,
    [seriesId],
  );
  return first[0];
}

async function markSlot(q: Query, shiftId: string, slot: Date) {
  await q(`update shifts set last_slot = $2 where id = $1`, [shiftId, slot.toISOString()]);
}

type DeliveryCounts = { ready: number; sent: number; failed: number; waiting: number };

export async function deliverQueued(lane: Lane): Promise<DeliveryCounts> {
  await sql(
    `update posts set status = 'queued'
     where lane = $1 and status = 'scheduled' and slot_at <= now()`,
    [lane],
  );
  const rows = await sql<{ id: string; channel: Channel }>(
    `select id, channel from posts
     where lane = $1 and status = 'queued'
     order by slot_at asc, created_at asc
     limit 20`,
    [lane],
  );
  const counts: DeliveryCounts = { ready: 0, sent: 0, failed: 0, waiting: 0 };
  let webhooks = 0;
  for (const row of rows) {
    if (row.channel === "webhook" && webhooks >= WEBHOOK_BUDGET) {
      counts.waiting += 1;
      continue;
    }
    const outcome = await deliverPost(row.id, lane);
    if (row.channel === "webhook" && (outcome === "sent" || outcome === "failed")) webhooks += 1;
    if (outcome === "ready") counts.ready += 1;
    if (outcome === "sent") counts.sent += 1;
    if (outcome === "failed") counts.failed += 1;
    if (outcome === "waiting") counts.waiting += 1;
  }
  return counts;
}

async function deliverPost(
  id: string,
  lane: Lane,
): Promise<"ready" | "sent" | "failed" | "waiting" | "skip"> {
  const rows = await sql<{ id: string; body: string; channel: Channel; status: PostStatus; slot_at: Date | string }>(
    `select id, body, channel, status, slot_at from posts where id = $1 and lane = $2`,
    [id, lane],
  );
  const post = rows[0];
  if (!post || post.status !== "queued") return "skip";
  if (post.channel === "desk") {
    await sql(`update posts set status = 'ready', error = '' where id = $1 and lane = $2 and status = 'queued'`, [
      id,
      lane,
    ]);
    return "ready";
  }
  if (lane !== "production") {
    await sql(`update posts set error = $3 where id = $1 and lane = $2`, [
      id,
      lane,
      "预览环境不向外投递",
    ]);
    return "waiting";
  }
  const url = webhookTarget();
  if (!url) {
    await sql(`update posts set error = $3 where id = $1 and lane = $2`, [
      id,
      lane,
      "还没有配置 WEBHOOK_URL",
    ]);
    return "waiting";
  }
  const slot = post.slot_at instanceof Date ? post.slot_at : new Date(String(post.slot_at));
  const payload = JSON.stringify({
    id: post.id,
    text: post.body,
    slotAt: slot.toISOString(),
    channel: "webhook",
  });
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "user-agent": "ketie-dispatch",
  };
  const secret = process.env.WEBHOOK_SECRET?.trim();
  if (secret) {
    headers["x-ketie-signature"] = `sha256=${createHmac("sha256", secret).update(payload).digest("hex")}`;
  }
  try {
    const response = await fetch(url, {
      method: "POST",
      headers,
      body: payload,
      signal: AbortSignal.timeout(8000),
      redirect: "error",
    });
    if (!response.ok) {
      await sql(
        `update posts set status = 'failed', error = $3 where id = $1 and lane = $2 and status = 'queued'`,
        [id, lane, `接收端返回 ${response.status}`],
      );
      return "failed";
    }
    await sql(
      `update posts set status = 'sent', error = '', sent_at = now() where id = $1 and lane = $2 and status = 'queued'`,
      [id, lane],
    );
    return "sent";
  } catch {
    await sql(
      `update posts set status = 'failed', error = $3 where id = $1 and lane = $2 and status = 'queued'`,
      [id, lane, "接收地址没有回应"],
    );
    return "failed";
  }
}

export async function runDispatch(lane: Lane, deliver: boolean) {
  const created = await materializeDue(lane);
  const delivery = deliver
    ? await deliverQueued(lane)
    : { ready: 0, sent: 0, failed: 0, waiting: 0 };
  return { created, ...delivery, webhookConfigured: webhookConfigured() };
}

export async function loadToday(
  lane: Lane,
  flags: { preview: boolean; simulated: boolean },
  now = new Date(),
): Promise<TodayModel> {
  const rows = await sql<Parameters<typeof toPost>[0]>(
    `${POST_SELECT}
     where p.lane = $1
       and (
         p.status in ('held', 'scheduled', 'queued', 'ready', 'failed')
         or (p.status in ('sent', 'skipped') and p.created_at > now() - interval '36 hours')
       )
     order by p.slot_at asc, p.created_at asc`,
    [lane],
  );
  const posts = rows.map((row) => toPost(row));
  const shifts = await loadShiftRows(lane, now);
  const series = await sql<{ id: string; name: string }>(
    `select id, name from series where lane = $1 order by created_at asc`,
    [lane],
  );
  return {
    nowLabel: `${formatWhen(now, "Asia/Singapore")} · 新加坡`,
    held: posts.filter((post) => post.status === "held"),
    active: posts.filter((post) => post.status === "queued" || post.status === "ready" || post.status === "failed"),
    scheduled: posts.filter((post) => post.status === "scheduled"),
    recent: posts.filter((post) => post.status === "sent" || post.status === "skipped"),
    upcoming: shifts
      .filter((shift) => shift.active && shift.nextLabel)
      .slice(0, 4)
      .map((shift) => ({
        id: shift.id,
        title: shift.name,
        when: shift.nextLabel ?? "",
        excerpt: shift.nextExcerpt,
        review: shift.needsReview,
        channelLabel: shift.channelLabel,
        weekdayLabel: shift.weekdayLabel,
      })),
    series: series.map((item) => ({ id: item.id, name: item.name })),
    defaultWhen: formatLocalInput(new Date(now.getTime() + 60 * 60 * 1000), "Asia/Singapore"),
    webhookConfigured: webhookConfigured(),
    preview: flags.preview,
    simulated: flags.simulated,
  };
}

export async function loadLibrary(lane: Lane): Promise<SeriesModel[]> {
  const series = await sql<{
    id: string;
    name: string;
    note: string;
    strategy: Strategy;
    next_position: number;
    sample: boolean;
  }>(
    `select id, name, note, strategy, next_position, sample from series where lane = $1 order by created_at asc`,
    [lane],
  );
  const pieces = await sql<{ id: string; series_id: string; position: number; body: string }>(
    `select p.id, p.series_id, p.position, p.body
     from pieces p
     join series s on s.id = p.series_id
     where s.lane = $1
     order by p.position asc`,
    [lane],
  );
  return series.map((item) => {
    const own = pieces.filter((piece) => piece.series_id === item.id);
    const next = pickPreview(own, asInt(item.next_position), item.strategy);
    return {
      id: item.id,
      name: item.name,
      note: item.note,
      strategy: item.strategy,
      strategyLabel: strategyLabel(item.strategy),
      sample: asBool(item.sample),
      nextExcerpt: excerpt(next?.body ?? null),
      exhausted: item.strategy === "once" && !next,
      pieces: own.map((piece) => ({ id: piece.id, body: piece.body, position: asInt(piece.position) })),
    };
  });
}

function pickPreview(
  pieces: { position: number; body: string }[],
  nextPosition: number,
  strategy: Strategy,
) {
  const ordered = [...pieces].sort((a, b) => a.position - b.position);
  return ordered.find((piece) => piece.position >= nextPosition) ?? (strategy === "loop" ? ordered[0] : undefined);
}

export async function loadShifts(lane: Lane, now = new Date()): Promise<{ shifts: ShiftModel[]; series: { id: string; name: string }[] }> {
  const shifts = await loadShiftRows(lane, now);
  const series = await sql<{ id: string; name: string }>(
    `select id, name from series where lane = $1 order by created_at asc`,
    [lane],
  );
  return { shifts, series };
}

async function loadShiftRows(lane: Lane, now: Date): Promise<ShiftModel[]> {
  const shifts = await sql<{
    id: string;
    name: string;
    series_id: string;
    series_name: string;
    weekdays: string;
    time_local: string;
    timezone: string;
    channel: Channel;
    needs_review: boolean;
    active: boolean;
    sample: boolean;
    strategy: Strategy;
    next_position: number;
  }>(
    `select sh.id, sh.name, sh.series_id, s.name as series_name, sh.weekdays, sh.time_local, sh.timezone,
            sh.channel, sh.needs_review, sh.active, sh.sample, s.strategy, s.next_position
     from shifts sh
     join series s on s.id = sh.series_id
     where sh.lane = $1
     order by sh.active desc, sh.time_local asc, sh.created_at asc`,
    [lane],
  );
  const pieces = await sql<{ series_id: string; position: number; body: string }>(
    `select p.series_id, p.position, p.body
     from pieces p
     join series s on s.id = p.series_id
     where s.lane = $1`,
    [lane],
  );
  return shifts.map((shift) => {
    const days = parseWeekdays(shift.weekdays);
    const next = shift.active
      ? upcomingSlot({ now, weekdays: days, timeLocal: shift.time_local, timeZone: shift.timezone })
      : null;
    const own = pieces.filter((piece) => piece.series_id === shift.series_id);
    const preview = pickPreview(own, asInt(shift.next_position), shift.strategy);
    return {
      id: shift.id,
      name: shift.name,
      seriesId: shift.series_id,
      seriesName: shift.series_name,
      weekdays: days,
      weekdayLabel: formatWeekdays(days),
      timeLocal: shift.time_local,
      timeZone: shift.timezone,
      timeZoneLabel: timeZoneLabel(shift.timezone),
      channel: shift.channel,
      channelLabel: channelLabel(shift.channel),
      needsReview: asBool(shift.needs_review),
      active: asBool(shift.active),
      sample: asBool(shift.sample),
      nextLabel: next ? `${formatWhen(next, shift.timezone)} · ${timeZoneLabel(shift.timezone)}` : null,
      nextExcerpt: excerpt(preview?.body ?? null),
    };
  });
}

export async function loadLog(lane: Lane): Promise<PostModel[]> {
  const rows = await sql<Parameters<typeof toPost>[0]>(
    `${POST_SELECT}
     where p.lane = $1
     order by p.created_at desc
     limit 80`,
    [lane],
  );
  return rows.map((row) => toPost(row));
}

export async function createSeries(lane: Lane, input: { name: string; note: string; strategy: string }) {
  const name = requireName(input.name);
  const note = input.note.trim();
  if (note.length > NOTE_MAX) throw new HttpError(400, `说明请停在 ${NOTE_MAX} 字以内`);
  const strategy = requireStrategy(input.strategy);
  const count = await sql<{ n: number }>(`select count(*)::int as n from series where lane = $1`, [lane]);
  if (asInt(count[0]?.n) >= SERIES_MAX) throw new HttpError(400, "稿库已经够多了");
  await sql(
    `insert into series (id, lane, name, note, strategy) values (gen_random_uuid(), $1, $2, $3, $4)`,
    [lane, name, note, strategy],
  );
}

export async function updateSeries(
  lane: Lane,
  id: string,
  input: { name?: string; note?: string; strategy?: string },
) {
  const current = await sql<{ id: string }>(`select id from series where id = $1 and lane = $2`, [id, lane]);
  if (!current[0]) throw new HttpError(404, "找不到这个稿库");
  if (input.name !== undefined) {
    await sql(`update series set name = $3 where id = $1 and lane = $2`, [id, lane, requireName(input.name)]);
  }
  if (input.note !== undefined) {
    const note = input.note.trim();
    if (note.length > NOTE_MAX) throw new HttpError(400, `说明请停在 ${NOTE_MAX} 字以内`);
    await sql(`update series set note = $3 where id = $1 and lane = $2`, [id, lane, note]);
  }
  if (input.strategy !== undefined) {
    await sql(`update series set strategy = $3 where id = $1 and lane = $2`, [
      id,
      lane,
      requireStrategy(input.strategy),
    ]);
  }
}

export async function deleteSeries(lane: Lane, id: string) {
  const current = await sql<{ id: string }>(`select id from series where id = $1 and lane = $2`, [id, lane]);
  if (!current[0]) throw new HttpError(404, "找不到这个稿库");
  await sql(`delete from series where id = $1 and lane = $2`, [id, lane]);
}

export async function addPiece(lane: Lane, seriesId: string, body: string) {
  const text = requireBody(body);
  const series = await sql<{ id: string }>(`select id from series where id = $1 and lane = $2`, [seriesId, lane]);
  if (!series[0]) throw new HttpError(404, "找不到这个稿库");
  const count = await sql<{ n: number }>(`select count(*)::int as n from pieces where series_id = $1`, [seriesId]);
  if (asInt(count[0]?.n) >= PIECE_MAX) throw new HttpError(400, "这个稿库已经满了");
  await sql(
    `insert into pieces (id, series_id, position, body)
     values (gen_random_uuid(), $1, coalesce((select max(position) from pieces where series_id = $1), 0) + 1, $2)`,
    [seriesId, text],
  );
}

export async function updatePiece(lane: Lane, id: string, body: string) {
  const text = requireBody(body);
  const rows = await sql<{ id: string }>(
    `update pieces set body = $3
     where id = $1 and series_id in (select id from series where lane = $2)
     returning id`,
    [id, lane, text],
  );
  if (!rows[0]) throw new HttpError(404, "找不到这篇稿");
}

export async function deletePiece(lane: Lane, id: string) {
  const rows = await sql<{ id: string }>(
    `delete from pieces
     where id = $1 and series_id in (select id from series where lane = $2)
     returning id`,
    [id, lane],
  );
  if (!rows[0]) throw new HttpError(404, "找不到这篇稿");
}

export async function movePiece(lane: Lane, id: string, direction: "up" | "down") {
  await withTransaction(async (q) => {
    const rows = await q<{ id: string; series_id: string; position: number }>(
      `select p.id, p.series_id, p.position
       from pieces p
       join series s on s.id = p.series_id
       where p.id = $1 and s.lane = $2`,
      [id, lane],
    );
    const piece = rows[0];
    if (!piece) throw new HttpError(404, "找不到这篇稿");
    const siblings = await q<{ id: string; position: number }>(
      `select id, position from pieces where series_id = $1 order by position asc`,
      [piece.series_id],
    );
    const index = siblings.findIndex((item) => item.id === piece.id);
    const swapIndex = direction === "up" ? index - 1 : index + 1;
    const other = siblings[swapIndex];
    if (!other) return;
    await q(`update pieces set position = -1 where id = $1`, [piece.id]);
    await q(`update pieces set position = $2 where id = $1`, [other.id, asInt(piece.position)]);
    await q(`update pieces set position = $2 where id = $1`, [piece.id, asInt(other.position)]);
  });
}

export async function createShift(
  lane: Lane,
  input: {
    name: string;
    seriesId: string;
    weekdays: number[];
    timeLocal: string;
    timeZone: string;
    channel: string;
    needsReview: boolean;
    active: boolean;
  },
) {
  const series = await sql<{ id: string }>(`select id from series where id = $1 and lane = $2`, [
    input.seriesId,
    lane,
  ]);
  if (!series[0]) throw new HttpError(404, "找不到这个稿库");
  const count = await sql<{ n: number }>(`select count(*)::int as n from shifts where lane = $1`, [lane]);
  if (asInt(count[0]?.n) >= SHIFT_MAX) throw new HttpError(400, "班次已经够多了");
  const days = requireDays(input.weekdays);
  await sql(
    `insert into shifts (id, lane, series_id, name, weekdays, time_local, timezone, channel, needs_review, active)
     values (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      lane,
      input.seriesId,
      requireName(input.name),
      days.join(","),
      requireClock(input.timeLocal),
      requireZone(input.timeZone),
      requireChannel(input.channel),
      input.needsReview,
      input.active,
    ],
  );
}

export async function updateShift(
  lane: Lane,
  id: string,
  input: {
    name: string;
    seriesId: string;
    weekdays: number[];
    timeLocal: string;
    timeZone: string;
    channel: string;
    needsReview: boolean;
    active: boolean;
  },
) {
  const series = await sql<{ id: string }>(`select id from series where id = $1 and lane = $2`, [
    input.seriesId,
    lane,
  ]);
  if (!series[0]) throw new HttpError(404, "找不到这个稿库");
  const days = requireDays(input.weekdays);
  const rows = await sql<{ id: string }>(
    `update shifts
     set series_id = $3, name = $4, weekdays = $5, time_local = $6, timezone = $7,
         channel = $8, needs_review = $9, active = $10
     where id = $1 and lane = $2
     returning id`,
    [
      id,
      lane,
      input.seriesId,
      requireName(input.name),
      days.join(","),
      requireClock(input.timeLocal),
      requireZone(input.timeZone),
      requireChannel(input.channel),
      input.needsReview,
      input.active,
    ],
  );
  if (!rows[0]) throw new HttpError(404, "找不到这个班次");
}

export async function deleteShift(lane: Lane, id: string) {
  const rows = await sql<{ id: string }>(`delete from shifts where id = $1 and lane = $2 returning id`, [id, lane]);
  if (!rows[0]) throw new HttpError(404, "找不到这个班次");
}

export async function createPost(
  lane: Lane,
  input: { body: string; whenLocal: string; timeZone: string; channel: string; needsReview: boolean },
  now = new Date(),
) {
  const zone = requireZone(input.timeZone);
  const slot = localInputToUtc(input.whenLocal, zone);
  if (!slot) throw new HttpError(400, "排期时间不对");
  const channel = requireChannel(input.channel);
  const due = slot.getTime() <= now.getTime();
  const status: PostStatus = input.needsReview ? "held" : due ? "queued" : "scheduled";
  const rows = await sql<{ id: string }>(
    `insert into posts (id, lane, slot_at, timezone, body, channel, status)
     values (gen_random_uuid(), $1, $2, $3, $4, $5, $6)
     returning id`,
    [lane, slot.toISOString(), zone, requireBody(input.body), channel, status],
  );
  const id = rows[0]?.id;
  if (id && status === "queued") await deliverPost(id, lane);
}

export async function actOnPost(lane: Lane, id: string, action: string, body?: string) {
  const rows = await sql<{ id: string; status: PostStatus; slot_at: Date | string }>(
    `select id, status, slot_at from posts where id = $1 and lane = $2`,
    [id, lane],
  );
  const post = rows[0];
  if (!post) throw new HttpError(404, "找不到这篇帖");
  if (action === "edit") {
    if (post.status === "sent" || post.status === "skipped") throw new HttpError(400, "这篇已经离开桌子了");
    await sql(`update posts set body = $3 where id = $1 and lane = $2`, [id, lane, requireBody(body ?? "")]);
    return;
  }
  if (action === "skip") {
    if (post.status === "sent") throw new HttpError(400, "已经发出的帖不能跳过");
    await sql(`update posts set status = 'skipped', error = '' where id = $1 and lane = $2`, [id, lane]);
    return;
  }
  if (action === "sent") {
    if (post.status !== "ready") throw new HttpError(400, "先把它放到案头，再标记已发");
    await sql(`update posts set status = 'sent', error = '', sent_at = now() where id = $1 and lane = $2`, [id, lane]);
    return;
  }
  if (action === "retry") {
    if (post.status !== "failed") throw new HttpError(400, "只有失败的帖可以重试");
    await sql(`update posts set status = 'queued', error = '' where id = $1 and lane = $2`, [id, lane]);
    await deliverPost(id, lane);
    return;
  }
  if (action === "deliver") {
    if (post.status === "scheduled") {
      const slot = post.slot_at instanceof Date ? post.slot_at : new Date(String(post.slot_at));
      if (slot.getTime() > Date.now()) throw new HttpError(400, "还没到点");
      await sql(`update posts set status = 'queued' where id = $1 and lane = $2 and status = 'scheduled'`, [id, lane]);
    }
    if (post.status !== "queued" && post.status !== "scheduled") throw new HttpError(400, "这篇不在待发里");
    await deliverPost(id, lane);
    return;
  }
  if (action === "approve") {
    if (post.status !== "held") throw new HttpError(400, "这篇不在待审里");
    const slot = post.slot_at instanceof Date ? post.slot_at : new Date(String(post.slot_at));
    const due = slot.getTime() <= Date.now();
    await sql(`update posts set status = $3, error = '' where id = $1 and lane = $2 and status = 'held'`, [
      id,
      lane,
      due ? "queued" : "scheduled",
    ]);
    if (due) await deliverPost(id, lane);
    return;
  }
  throw new HttpError(400, "没有这个动作");
}
