import { runDispatch } from "@/lib/desk";
import { fail, guard, json } from "@/lib/http";

export async function POST(request: Request) {
  try {
    const gate = await guard(request);
    if (gate instanceof Response) return gate;
    return json(await runDispatch(gate.lane, true));
  } catch (error) {
    return fail(error);
  }
}
