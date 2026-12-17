import { Suspense } from "react";
import { connection } from "next/server";
import { PostCard } from "@/components/post-card";
import { BoardFallback, SignedOut } from "@/components/states";
import { loadLog, prepareDesk } from "@/lib/desk";
import { openDesk } from "@/lib/session";

export default function Page() {
  return (
    <Suspense fallback={<BoardFallback />}>
      <Log />
    </Suspense>
  );
}

async function Log() {
  await connection();
  const session = await openDesk();
  if (!session) return <SignedOut />;
  await prepareDesk(session.lane);
  const posts = await loadLog(session.lane);
  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-heading text-3xl">记录</h1>
        <p className="mt-1 text-sm text-muted-foreground">最近生成的帖，包括已发和跳过的。</p>
        {session.simulated ? (
          <p className="mt-2 text-sm text-muted-foreground">本地预览用的是模拟身份，不是你的登录。</p>
        ) : null}
      </div>
      {posts.length === 0 ? (
        <p className="text-sm text-muted-foreground">还没有生成过帖。到点的班次，或你排的单独一帖，会出现在这里。</p>
      ) : (
        posts.map((post) => <PostCard key={post.id} post={post} />)
      )}
    </div>
  );
}
