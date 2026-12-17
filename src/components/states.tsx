export function BoardFallback() {
  return (
    <div className="space-y-4" aria-hidden>
      <div className="h-28 animate-pulse rounded-2xl bg-card" />
      <div className="h-44 animate-pulse rounded-2xl bg-card" />
      <div className="h-44 animate-pulse rounded-2xl bg-card" />
    </div>
  );
}

export function SignedOut() {
  return (
    <section className="rounded-2xl border border-border bg-card px-5 py-10 sm:px-8">
      <h1 className="font-heading text-3xl text-balance">需要登录才能看班表</h1>
      <p className="mt-3 max-w-lg text-sm leading-6 text-muted-foreground">
        刻帖只给打开这个应用的人排班。登录之后，稿库和班次会留在这里。
      </p>
    </section>
  );
}
