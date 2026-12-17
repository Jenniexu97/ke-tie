"use client";

import { useState } from "react";
import { PostCard } from "@/components/post-card";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useDeskAction } from "@/lib/client";
import { TIMEZONES } from "@/lib/copy";
import type { PostModel, TodayModel } from "@/lib/models";

const STEPS = [
  ["稿库供稿", "按顺序拿下一条。可以循环，也可以发完即止。"],
  ["到点一班", "只补最近一个已到的班次，不把停机的日子补成一串。"],
  ["先审再发", "需要看一眼的班次停在待审。通过之后才离开。"],
  ["案头或 Webhook", "案头由你复制再标记已发。Webhook 发到你自己的地址。"],
];

export function TodayView({ model }: { model: TodayModel }) {
  const waitingWebhook = model.active.some((post) => post.channel === "webhook" && post.status === "queued");
  const empty = model.held.length + model.active.length + model.scheduled.length + model.recent.length === 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-3xl">今日</h1>
          <p className="mt-1 text-sm text-muted-foreground">现在 {model.nowLabel}</p>
        </div>
        <Composer model={model} />
      </div>

      {model.simulated ? (
        <Notice>本地预览用的是模拟身份，不是你的登录。</Notice>
      ) : null}
      {model.preview ? (
        <Notice>这是预览。班表和正式环境分开，也不会往 Webhook 投递。</Notice>
      ) : null}
      {waitingWebhook && !model.webhookConfigured ? (
        <Notice>有帖在等 Webhook，但还没有接收地址。配好 WEBHOOK_URL 之后再跑一轮。案头不需要它。</Notice>
      ) : null}

      <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map(([title, detail], index) => (
          <li key={title} className="rounded-2xl border border-border bg-card px-3 py-3">
            <p className="font-heading text-primary">{index + 1}</p>
            <p className="mt-1 text-sm font-medium">{title}</p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">{detail}</p>
          </li>
        ))}
      </ol>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="space-y-6">
          <PostGroup title="待审" posts={model.held} />
          <PostGroup title="手上" posts={model.active} />
          <PostGroup title="已排期" posts={model.scheduled} />
          {model.recent.length > 0 ? <PostGroup title="刚处理过" posts={model.recent} /> : null}
          {empty ? (
            <p className="text-sm leading-6 text-muted-foreground">
              到点的班会停在这张桌上。可以先在稿库里写几条，再挂到一个班次上。
            </p>
          ) : null}
        </div>
        <aside className="space-y-3">
          <h2 className="font-heading text-xl">下一班</h2>
          {model.upcoming.length === 0 ? (
            <p className="text-sm leading-6 text-muted-foreground">还没有启用的班次。排一班，到点就会从稿库拿稿。</p>
          ) : (
            model.upcoming.map((item) => (
              <div key={item.id} className="rounded-2xl border border-border bg-card px-3 py-3">
                <p className="text-sm font-medium">{item.title}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {item.weekdayLabel} · {item.when}
                </p>
                <p className="mt-2 text-sm leading-6">{item.excerpt ?? "稿库里还没有下一条。"}</p>
                <p className="mt-2 text-xs text-muted-foreground">
                  {item.review ? "先审" : "不审，跑一轮就发"} · {item.channelLabel}
                </p>
              </div>
            ))
          )}
        </aside>
      </div>
    </div>
  );
}

function Notice({ children }: { children: string }) {
  return <p className="rounded-xl bg-accent px-3 py-2 text-sm leading-6 text-accent-foreground">{children}</p>;
}

function PostGroup({ title, posts }: { title: string; posts: PostModel[] }) {
  if (posts.length === 0) return null;
  return (
    <section className="space-y-3">
      <h2 className="font-heading text-xl">{title}</h2>
      {posts.map((post) => (
        <PostCard key={post.id} post={post} />
      ))}
    </section>
  );
}

function Composer({ model }: { model: TodayModel }) {
  const { act, pending, error } = useDeskAction();
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState("");
  const [whenLocal, setWhenLocal] = useState(model.defaultWhen);
  const [timeZone, setTimeZone] = useState("Asia/Singapore");
  const [channel, setChannel] = useState("desk");
  const [needsReview, setNeedsReview] = useState(true);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const result = await act("/api/desk", {
      op: "createPost",
      body,
      whenLocal,
      timeZone,
      channel,
      needsReview,
    });
    if (result) {
      setBody("");
      setOpen(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button type="button" variant="outline" />}>排一条单独的帖</DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>排一条单独的帖</DialogTitle>
          <DialogDescription>不进稿库。到点之后走你选的通道，需要审的会先停在桌上。</DialogDescription>
        </DialogHeader>
        <form className="grid gap-3" onSubmit={submit}>
          <Label className="grid gap-1.5">
            正文
            <Textarea value={body} onChange={(event) => setBody(event.target.value)} className="min-h-32" required />
          </Label>
          <p className="text-xs text-muted-foreground">
            {body.trim().length} 字
            {body.trim().length > 280 ? " · 超过 280 字，发到 X 时可能放不进一条" : ""}
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Label className="grid gap-1.5">
              什么时候
              <input className={controlClass} type="datetime-local" value={whenLocal} onChange={(event) => setWhenLocal(event.target.value)} required />
            </Label>
            <Label className="grid gap-1.5">
              时区
              <select className={controlClass} value={timeZone} onChange={(event) => setTimeZone(event.target.value)}>
                {TIMEZONES.map((zone) => (
                  <option key={zone.id} value={zone.id}>{zone.label}</option>
                ))}
              </select>
            </Label>
          </div>
          <Label className="grid gap-1.5">
            通道
            <select className={controlClass} value={channel} onChange={(event) => setChannel(event.target.value)}>
              <option value="desk">案头</option>
              <option value="webhook">Webhook</option>
            </select>
          </Label>
          <Label className="flex items-center justify-between gap-3">
            先审再发
            <Switch checked={needsReview} onCheckedChange={setNeedsReview} />
          </Label>
          {error ? <p className="text-sm text-primary">{error}</p> : null}
          <DialogFooter>
            <Button type="submit" disabled={pending || !body.trim()}>放上班表</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const controlClass =
  "h-9 w-full rounded-lg border border-input bg-card px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";
