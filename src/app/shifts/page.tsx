import { Suspense } from "react";
import { connection } from "next/server";
import { ShiftsView } from "@/components/shifts-view";
import { BoardFallback, SignedOut } from "@/components/states";
import { loadShifts, prepareDesk } from "@/lib/desk";
import { openDesk } from "@/lib/session";

export default function Page() {
  return (
    <Suspense fallback={<BoardFallback />}>
      <Shifts />
    </Suspense>
  );
}

async function Shifts() {
  await connection();
  const session = await openDesk();
  if (!session) return <SignedOut />;
  const now = new Date();
  await prepareDesk(session.lane, now);
  const { shifts, series } = await loadShifts(session.lane, now);
  return <ShiftsView shifts={shifts} series={series} simulated={session.simulated} />;
}
