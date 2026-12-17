import { headers } from "next/headers";
import { getIdentity } from "../../cursor/identity";
import { laneOf, type Lane } from "@/lib/http";

export type DeskSession = {
  lane: Lane;
  preview: boolean;
  simulated: boolean;
};

export async function openDesk(): Promise<DeskSession | null> {
  const identity = await getIdentity(await headers());
  if (!identity.verified) return null;
  return {
    lane: laneOf(identity),
    preview: identity.stage === "preview",
    simulated: identity.simulated,
  };
}
