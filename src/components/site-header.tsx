"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { deskFetch } from "@/lib/client";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/", label: "今日" },
  { href: "/library", label: "稿库" },
  { href: "/shifts", label: "班次" },
  { href: "/log", label: "记录" },
];

type DispatchResult = {
  created: number;
  ready: number;
  sent: number;
  failed: number;
  waiting: number;
};

export function SiteHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function run() {
    setPending(true);
    setNote(null);
    try {
      const result = await deskFetch<DispatchResult>("/api/dispatch");
      router.refresh();
      if (result.created + result.ready + result.sent + result.failed + result.waiting === 0) {
        setNote("这一轮没有新的待发。");
      } else {
        const parts = [
          result.created ? `补上 ${result.created} 条` : "",
          result.ready ? `案头 ${result.ready}` : "",
          result.sent ? `发出 ${result.sent}` : "",
          result.waiting ? `还在等 ${result.waiting}` : "",
          result.failed ? `失败 ${result.failed}` : "",
        ].filter(Boolean);
        setNote(parts.join(" · "));
      }
    } catch (error) {
      setNote(error instanceof Error ? error.message : "没有跑成");
    } finally {
      setPending(false);
    }
  }

  return (
    <header className="border-b border-border bg-card/90 backdrop-blur">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-3">
            <span className="inline-flex size-9 items-center justify-center rounded-full border-2 border-primary font-heading text-sm text-primary">
              刻
            </span>
            <span>
              <span className="block font-heading text-xl leading-none">刻帖</span>
              <span className="mt-1 block text-xs text-muted-foreground">到点出帖，先审再发</span>
            </span>
          </Link>
          <Button type="button" onClick={run} disabled={pending}>
            {pending ? "在跑…" : "跑一轮"}
          </Button>
        </div>
        <nav className="flex gap-1 overflow-x-auto text-sm">
          {LINKS.map((link) => {
            const active = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                className={cn(
                  "rounded-full px-3 py-1.5 whitespace-nowrap",
                  active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                )}
                aria-current={active ? "page" : undefined}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
        {note ? <p className="text-sm text-muted-foreground">{note}</p> : null}
      </div>
    </header>
  );
}
