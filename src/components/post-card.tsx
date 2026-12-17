"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useDeskAction } from "@/lib/client";
import type { PostModel } from "@/lib/models";

export function PostCard({ post }: { post: PostModel }) {
  const { act, pending, error } = useDeskAction();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(post.body);
  const [copied, setCopied] = useState(false);

  async function run(action: string, body?: string) {
    const result = await act("/api/desk", { op: "actPost", id: post.id, action, body });
    if (result && action === "edit") setOpen(false);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(post.body);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  const tone =
    post.status === "failed" ? "destructive" : post.status === "held" || post.status === "ready" ? "default" : "outline";

  return (
    <article className="rounded-2xl border border-border bg-card px-4 py-4">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Badge variant={tone}>{post.statusLabel}</Badge>
        {post.sample ? <Badge variant="secondary">示例</Badge> : null}
        <span>{post.slotLabel}</span>
        <span>{post.channelLabel}</span>
        {post.shiftName ? <span>{post.shiftName}</span> : <span>单独一帖</span>}
        {post.seriesName ? <span>· {post.seriesName}</span> : null}
      </div>
      <p className="mt-3 text-sm leading-6 whitespace-pre-wrap">{post.body}</p>
      {post.error ? <p className="mt-2 text-sm text-primary">{post.error}</p> : null}
      <div className="mt-4 flex flex-wrap gap-2">
        {post.status === "held" ? (
          <Button type="button" size="sm" disabled={pending} onClick={() => run("approve")}>
            通过并发出
          </Button>
        ) : null}
        {post.status === "failed" ? (
          <Button type="button" size="sm" disabled={pending} onClick={() => run("retry")}>
            重试
          </Button>
        ) : null}
        {post.status === "queued" ? (
          <Button type="button" size="sm" disabled={pending} onClick={() => run("deliver")}>
            现在发出
          </Button>
        ) : null}
        {post.status === "ready" ? (
          <>
            <Button type="button" size="sm" variant="secondary" onClick={copy}>
              {copied ? "已复制" : "复制"}
            </Button>
            <Button type="button" size="sm" disabled={pending} onClick={() => run("sent")}>
              标记已发
            </Button>
          </>
        ) : null}
        {post.status !== "sent" && post.status !== "skipped" ? (
          <>
            <Button type="button" size="sm" variant="outline" onClick={() => { setDraft(post.body); setOpen(true); }}>
              改稿
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => run("skip")}>
              跳过
            </Button>
          </>
        ) : null}
      </div>
      {error ? <p className="mt-2 text-sm text-primary">{error}</p> : null}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>改这一条</DialogTitle>
            <DialogDescription>只改这一帖的正文。稿库里的原稿不动。</DialogDescription>
          </DialogHeader>
          <Textarea value={draft} onChange={(event) => setDraft(event.target.value)} className="min-h-32" />
          <p className="text-xs text-muted-foreground">
            {draft.trim().length} 字
            {draft.trim().length > 280 ? " · 超过 280 字，发到 X 时可能放不进一条" : ""}
          </p>
          <DialogFooter>
            <Button type="button" disabled={pending || !draft.trim()} onClick={() => run("edit", draft.trim())}>
              保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </article>
  );
}
