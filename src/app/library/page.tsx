import { Suspense } from "react";
import { connection } from "next/server";
import { LibraryView } from "@/components/library-view";
import { BoardFallback, SignedOut } from "@/components/states";
import { loadLibrary, prepareDesk } from "@/lib/desk";
import { openDesk } from "@/lib/session";

export default function Page() {
  return (
    <Suspense fallback={<BoardFallback />}>
      <Library />
    </Suspense>
  );
}

async function Library() {
  await connection();
  const session = await openDesk();
  if (!session) return <SignedOut />;
  await prepareDesk(session.lane);
  const series = await loadLibrary(session.lane);
  return <LibraryView series={series} simulated={session.simulated} />;
}
