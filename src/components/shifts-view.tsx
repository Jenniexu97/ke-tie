"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useDeskAction } from "@/lib/client";
import { TIMEZONES } from "@/lib/copy";
import type { ShiftModel } from "@/lib/models";

const DAYS = [
  { id: 1, label: "一" },
  { id: 2, label: "二" },
  { id: 3, label: "三" },
  { id: 4, label: "四" },
  { id: 5, label: "五" },
  { id: 6, label: "六" },
  { id: 7, label: "日" },
];

type ShiftDraft = {
  name: string;
  seriesId: string;
  weekdays: number[];
  timeLocal: string;
  timeZone: string;
  channel: string;
  needsReview: boolean;
  active: boolean;
};

export function ShiftsView({
  shifts,
  series,
  simulated,
}: {
  shifts: ShiftModel[];
  series: { id: string; name: string }[];
  simulated: boolean;
}) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-3xl">班次</h1>
        <p className="mt-1 max-w-xl text-sm leading-6 text-muted-foreground">
          一个班次是重复的钟点。到点之后，从绑定的稿库拿一条，生成一帖。
        </p>
      </div>
      {simulated ? <p className="text-sm text-muted-foreground">本地预览用的是模拟身份，不是你的登录。</p> : null}
      {series.length === 0 ? (
        <p className="text-sm text-muted-foreground">先去稿库建一叠稿，班次才有东西可发。</p>
      ) : (
        <ShiftForm
          series={series}
          submitLabel="加上这个班次"
          initial={{
            name: "",
            seriesId: series[0]?.id ?? "",
            weekdays: [1, 2, 3, 4, 5],
            timeLocal: "09:30",
            timeZone: "Asia/Singapore",
            channel: "desk",
            needsReview: true,
            active: true,
          }}
          onSubmit={(act, draft) => act("/api/desk", { op: "createShift", ...draft })}
        />
      )}
      <div className="space-y-3">
        {shifts.length === 0 ? <p className="text-sm text-muted-foreground">还没有班次。</p> : null}
        {shifts.map((shift) => (
          <ShiftRow key={shift.id} shift={shift} series={series} />
        ))}
      </div>
    </div>
  );
}

function ShiftRow({ shift, series }: { shift: ShiftModel; series: { id: string; name: string }[] }) {
  const { act, pending } = useDeskAction();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);

  return (
    <article className="rounded-2xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-heading text-2xl">{shift.name}</h2>
            {shift.sample ? <Badge variant="secondary">示例</Badge> : null}
            {!shift.active ? <Badge variant="outline">暂停</Badge> : null}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {shift.weekdayLabel} {shift.timeLocal} · {shift.timeZoneLabel} · {shift.seriesName}
          </p>
          <p className="mt-2 text-sm">
            {shift.nextLabel ? `下一班 ${shift.nextLabel}` : "暂停时不排下一班"}
          </p>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">{shift.nextExcerpt ?? "稿库里还没有下一条。"}</p>
          <p className="mt-2 text-xs text-muted-foreground">
            {shift.needsReview ? "先审" : "不审"} · {shift.channelLabel}
          </p>
        </div>
        <div className="flex gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => setEditing((value) => !value)}>
            {editing ? "收起" : "调整"}
          </Button>
        </div>
      </div>
      {editing ? (
        <div className="mt-4">
          <ShiftForm
            series={series}
            submitLabel="保存班次"
            initial={{
              name: shift.name,
              seriesId: shift.seriesId,
              weekdays: shift.weekdays,
              timeLocal: shift.timeLocal,
              timeZone: shift.timeZone,
              channel: shift.channel,
              needsReview: shift.needsReview,
              active: shift.active,
            }}
            onSubmit={(actForm, draft) => actForm("/api/desk", { op: "updateShift", id: shift.id, ...draft })}
          />
        </div>
      ) : null}
      <div className="mt-3">
        {confirming ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span>删掉班次之后，已经生成的帖还在。</span>
            <Button type="button" size="sm" variant="destructive" disabled={pending} onClick={() => act("/api/desk", { op: "deleteShift", id: shift.id })}>
              确认删除
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setConfirming(false)}>取消</Button>
          </div>
        ) : (
          <Button type="button" size="sm" variant="ghost" onClick={() => setConfirming(true)}>删除班次</Button>
        )}
      </div>
    </article>
  );
}

function ShiftForm({
  series,
  initial,
  submitLabel,
  onSubmit,
}: {
  series: { id: string; name: string }[];
  initial: ShiftDraft;
  submitLabel: string;
  onSubmit: (act: ReturnType<typeof useDeskAction>["act"], draft: ShiftDraft) => Promise<unknown>;
}) {
  const desk = useDeskAction();
  const [draft, setDraft] = useState(initial);

  function toggleDay(day: number) {
    setDraft((current) => {
      const has = current.weekdays.includes(day);
      const weekdays = has ? current.weekdays.filter((item) => item !== day) : [...current.weekdays, day].sort((a, b) => a - b);
      return { ...current, weekdays };
    });
  }

  return (
    <form
      className="grid gap-3 rounded-2xl border border-border bg-background p-4"
      onSubmit={async (event) => {
        event.preventDefault();
        const result = await onSubmit(desk.act, draft);
        if (result && initial.name === "") {
          setDraft({ ...initial, seriesId: draft.seriesId, weekdays: draft.weekdays, timeLocal: draft.timeLocal, timeZone: draft.timeZone, channel: draft.channel, needsReview: draft.needsReview, active: draft.active, name: "" });
        }
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Label className="grid gap-1.5">
          名字
          <Input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="工作日上午" required />
        </Label>
        <Label className="grid gap-1.5">
          稿库
          <select className={controlClass} value={draft.seriesId} onChange={(event) => setDraft({ ...draft, seriesId: event.target.value })}>
            {series.map((item) => (
              <option key={item.id} value={item.id}>{item.name}</option>
            ))}
          </select>
        </Label>
      </div>
      <div>
        <p className="text-sm font-medium">哪几天</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {DAYS.map((day) => {
            const on = draft.weekdays.includes(day.id);
            return (
              <Button key={day.id} type="button" size="sm" variant={on ? "default" : "outline"} aria-pressed={on} onClick={() => toggleDay(day.id)}>
                周{day.label}
              </Button>
            );
          })}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Label className="grid gap-1.5">
          钟点
          <Input type="time" value={draft.timeLocal} onChange={(event) => setDraft({ ...draft, timeLocal: event.target.value })} required />
        </Label>
        <Label className="grid gap-1.5">
          时区
          <select className={controlClass} value={draft.timeZone} onChange={(event) => setDraft({ ...draft, timeZone: event.target.value })}>
            {TIMEZONES.map((zone) => (
              <option key={zone.id} value={zone.id}>{zone.label}</option>
            ))}
          </select>
        </Label>
        <Label className="grid gap-1.5">
          通道
          <select className={controlClass} value={draft.channel} onChange={(event) => setDraft({ ...draft, channel: event.target.value })}>
            <option value="desk">案头</option>
            <option value="webhook">Webhook</option>
          </select>
        </Label>
      </div>
      <div className="flex flex-wrap gap-6">
        <Label className="flex items-center gap-3">
          先审再发
          <Switch checked={draft.needsReview} onCheckedChange={(checked) => setDraft({ ...draft, needsReview: checked })} />
        </Label>
        <Label className="flex items-center gap-3">
          启用
          <Switch checked={draft.active} onCheckedChange={(checked) => setDraft({ ...draft, active: checked })} />
        </Label>
      </div>
      {desk.error ? <p className="text-sm text-primary">{desk.error}</p> : null}
      <div>
        <Button type="submit" disabled={desk.pending || !draft.name.trim() || draft.weekdays.length === 0}>{submitLabel}</Button>
      </div>
    </form>
  );
}

const controlClass =
  "h-9 w-full rounded-lg border border-input bg-card px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";
