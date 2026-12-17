import { Suspense } from "react";
import { connection } from "next/server";
import { BoardFallback, SignedOut } from "@/components/states";
import { TodayView } from "@/components/today-view";
import { loadToday, prepareDesk } from "@/lib/desk";
import { openDesk } from "@/lib/session";

export default function Page() {
  return (
    <Suspense fallback={<BoardFallback />}>
      <Today />
    </Suspense>
  );
}

async function Today() {
  await connection();
  const session = await openDesk();
  if (!session) return <SignedOut />;
  const now = new Date();
  await prepareDesk(session.lane, now);
  const model = await loadToday(session.lane, session, now);
  return <TodayView model={model} />;
}
