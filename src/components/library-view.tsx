"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useDeskAction } from "@/lib/client";
import type { SeriesModel } from "@/lib/models";

export function LibraryView({ series, simulated }: { series: SeriesModel[]; simulated: boolean }) {
  const { act, pending, error } = useDeskAction();
  const [name, setName] = useState("");
  const [note, setNote] = useState("");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-3xl">稿库</h1>
        <p className="mt-1 max-w-xl text-sm leading-6 text-muted-foreground">
          一个稿库是一叠按顺序发出的稿。班次到点，就从这里拿下一条。
        </p>
      </div>
      {simulated ? <p className="text-sm text-muted-foreground">本地预览用的是模拟身份，不是你的登录。</p> : null}
      <form
        className="grid gap-3 rounded-2xl border border-border bg-card p-4"
        onSubmit={async (event) => {
          event.preventDefault();
          const result = await act("/api/desk", { op: "createSeries", name, note, strategy: "loop" });
          if (result) {
            setName("");
            setNote("");
          }
        }}
      >
        <div className="grid gap-3 sm:grid-cols-[1fr_1.4fr_auto] sm:items-end">
          <label className="grid gap-1.5 text-sm font-medium">
            新稿库
            <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="例如：周一产品记" required />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            说明
            <Input value={note} onChange={(event) => setNote(event.target.value)} placeholder="给自己看的，可空" />
          </label>
          <Button type="submit" disabled={pending || !name.trim()}>建立</Button>
        </div>
        {error ? <p className="text-sm text-primary">{error}</p> : null}
      </form>
      {series.length === 0 ? (
        <p className="text-sm text-muted-foreground">还没有稿库。先起一个名字，再把要轮着发的稿放进去。</p>
      ) : (
        series.map((item) => <SeriesCard key={item.id} series={item} />)
      )}
    </div>
  );
}

function SeriesCard({ series }: { series: SeriesModel }) {
  const { act, pending, error } = useDeskAction();
  const [body, setBody] = useState("");
  const [confirming, setConfirming] = useState(false);

  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-heading text-2xl">{series.name}</h2>
            {series.sample ? <Badge variant="secondary">示例</Badge> : null}
            <Badge variant="outline">{series.strategyLabel}</Badge>
          </div>
          {series.note ? <p className="mt-1 text-sm text-muted-foreground">{series.note}</p> : null}
          <p className="mt-2 text-sm">
            {series.exhausted ? "已经发完。" : `下一条：${series.nextExcerpt ?? "还没有稿"}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant={series.strategy === "loop" ? "default" : "outline"}
            disabled={pending}
            onClick={() => act("/api/desk", { op: "updateSeries", id: series.id, strategy: "loop" })}
          >
            循环
          </Button>
          <Button
            type="button"
            size="sm"
            variant={series.strategy === "once" ? "default" : "outline"}
            disabled={pending}
            onClick={() => act("/api/desk", { op: "updateSeries", id: series.id, strategy: "once" })}
          >
            发完即止
          </Button>
        </div>
      </div>

      <ol className="mt-4 space-y-3">
        {series.pieces.map((piece, index) => (
          <PieceRow key={piece.id} id={piece.id} body={piece.body} index={index} total={series.pieces.length} />
        ))}
      </ol>

      <form
        className="mt-4 grid gap-2"
        onSubmit={async (event) => {
          event.preventDefault();
          const result = await act("/api/desk", { op: "addPiece", seriesId: series.id, body });
          if (result) setBody("");
        }}
      >
        <Textarea value={body} onChange={(event) => setBody(event.target.value)} placeholder="再加一条稿" className="min-h-24" />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            {body.trim().length} 字
            {body.trim().length > 280 ? " · 超过 280 字，发到 X 时可能放不进一条" : ""}
          </p>
          <Button type="submit" size="sm" disabled={pending || !body.trim()}>加进稿库</Button>
        </div>
      </form>
      {error ? <p className="mt-2 text-sm text-primary">{error}</p> : null}
      <div className="mt-3">
        {confirming ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span>删除后，班次一并去掉。已经生成的帖留在记录里。</span>
            <Button type="button" size="sm" variant="destructive" disabled={pending} onClick={() => act("/api/desk", { op: "deleteSeries", id: series.id })}>
              确认删除
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setConfirming(false)}>取消</Button>
          </div>
        ) : (
          <Button type="button" size="sm" variant="ghost" onClick={() => setConfirming(true)}>删除稿库</Button>
        )}
      </div>
    </section>
  );
}

function PieceRow({ id, body, index, total }: { id: string; body: string; index: number; total: number }) {
  const { act, pending, error } = useDeskAction();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(body);

  return (
    <li className="rounded-xl bg-background px-3 py-3">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs text-muted-foreground">第 {index + 1} 条</p>
        <div className="flex gap-1">
          <Button type="button" size="xs" variant="ghost" disabled={pending || index === 0} onClick={() => act("/api/desk", { op: "movePiece", id, direction: "up" })}>
            上移
          </Button>
          <Button type="button" size="xs" variant="ghost" disabled={pending || index === total - 1} onClick={() => act("/api/desk", { op: "movePiece", id, direction: "down" })}>
            下移
          </Button>
          <Button type="button" size="xs" variant="ghost" onClick={() => { setDraft(body); setEditing((value) => !value); }}>
            {editing ? "收起" : "改"}
          </Button>
          <Button type="button" size="xs" variant="ghost" disabled={pending} onClick={() => act("/api/desk", { op: "deletePiece", id })}>
            删除
          </Button>
        </div>
      </div>
      {editing ? (
        <form
          className="mt-2 grid gap-2"
          onSubmit={async (event) => {
            event.preventDefault();
            const result = await act("/api/desk", { op: "updatePiece", id, body: draft });
            if (result) setEditing(false);
          }}
        >
          <Textarea value={draft} onChange={(event) => setDraft(event.target.value)} className="min-h-24" />
          <Button type="submit" size="sm" disabled={pending || !draft.trim()}>保存</Button>
        </form>
      ) : (
        <p className="mt-2 text-sm leading-6 whitespace-pre-wrap">{body}</p>
      )}
      {error ? <p className="mt-2 text-sm text-primary">{error}</p> : null}
    </li>
  );
}
