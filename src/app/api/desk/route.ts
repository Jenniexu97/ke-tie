import {
  actOnPost,
  addPiece,
  createPost,
  createSeries,
  createShift,
  deletePiece,
  deleteSeries,
  deleteShift,
  movePiece,
  updatePiece,
  updateSeries,
  updateShift,
} from "@/lib/desk";
import { asRecord, boolOf, fail, guard, HttpError, json, readJson, textOf, uuidOf } from "@/lib/http";

export async function POST(request: Request) {
  try {
    const gate = await guard(request);
    if (gate instanceof Response) return gate;
    const record = asRecord(await readJson(request));
    const op = textOf(record.op);
    const lane = gate.lane;

    switch (op) {
      case "createPost":
        await createPost(lane, {
          body: textOf(record.body),
          whenLocal: textOf(record.whenLocal),
          timeZone: textOf(record.timeZone),
          channel: textOf(record.channel),
          needsReview: boolOf(record.needsReview, true),
        });
        break;
      case "actPost":
        await actOnPost(lane, uuidOf(record.id), textOf(record.action), textOf(record.body));
        break;
      case "createSeries":
        await createSeries(lane, {
          name: textOf(record.name),
          note: textOf(record.note),
          strategy: textOf(record.strategy) || "loop",
        });
        break;
      case "updateSeries":
        await updateSeries(lane, uuidOf(record.id), {
          name: typeof record.name === "string" ? textOf(record.name) : undefined,
          note: typeof record.note === "string" ? record.note : undefined,
          strategy: typeof record.strategy === "string" ? textOf(record.strategy) : undefined,
        });
        break;
      case "deleteSeries":
        await deleteSeries(lane, uuidOf(record.id));
        break;
      case "addPiece":
        await addPiece(lane, uuidOf(record.seriesId), textOf(record.body));
        break;
      case "updatePiece":
        await updatePiece(lane, uuidOf(record.id), textOf(record.body));
        break;
      case "deletePiece":
        await deletePiece(lane, uuidOf(record.id));
        break;
      case "movePiece": {
        const direction = textOf(record.direction);
        if (direction !== "up" && direction !== "down") throw new HttpError(400, "方向不对");
        await movePiece(lane, uuidOf(record.id), direction);
        break;
      }
      case "createShift":
        await createShift(lane, shiftInput(record));
        break;
      case "updateShift":
        await updateShift(lane, uuidOf(record.id), shiftInput(record));
        break;
      case "deleteShift":
        await deleteShift(lane, uuidOf(record.id));
        break;
      default:
        throw new HttpError(400, "没有这个操作");
    }
    return json({ ok: true });
  } catch (error) {
    return fail(error);
  }
}

function shiftInput(record: Record<string, unknown>) {
  if (!Array.isArray(record.weekdays)) throw new HttpError(400, "至少选一天");
  return {
    name: textOf(record.name),
    seriesId: uuidOf(record.seriesId),
    weekdays: record.weekdays.map((day) => (typeof day === "number" ? day : Number(day))),
    timeLocal: textOf(record.timeLocal),
    timeZone: textOf(record.timeZone),
    channel: textOf(record.channel),
    needsReview: boolOf(record.needsReview, true),
    active: boolOf(record.active, true),
  };
}
