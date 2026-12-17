"use client";

import { Button } from "@/components/ui/button";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <section className="rounded-2xl border border-border bg-card px-5 py-8">
      <h1 className="font-heading text-3xl">班表没有读出来</h1>
      <p className="mt-2 max-w-lg text-sm leading-6 text-muted-foreground">
        再试一次。稿子还在，只是这一页没有读出来。
      </p>
      <Button type="button" className="mt-4" onClick={() => reset()}>
        再试一次
      </Button>
    </section>
  );
}
