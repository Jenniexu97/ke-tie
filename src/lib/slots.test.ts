import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatLocalInput,
  latestDueSlot,
  localInputToUtc,
  upcomingSlot,
  zonedTimeToUtc,
} from "./slots";

test("singapore offset", () => {
  assert.equal(zonedTimeToUtc(2026, 12, 17, 9, 30, "Asia/Singapore").toISOString(), "2026-12-17T01:30:00.000Z");
});

test("new york standard and daylight", () => {
  assert.equal(zonedTimeToUtc(2026, 1, 15, 9, 30, "America/New_York").toISOString(), "2026-01-15T14:30:00.000Z");
  assert.equal(zonedTimeToUtc(2026, 7, 15, 9, 30, "America/New_York").toISOString(), "2026-07-15T13:30:00.000Z");
});

test("latest due slot is the most recent weekday already reached", () => {
  const thursdayEvening = new Date("2026-12-17T09:21:00.000Z");
  const slot = latestDueSlot({
    now: thursdayEvening,
    weekdays: [1, 2, 3, 4, 5],
    timeLocal: "09:30",
    timeZone: "Asia/Singapore",
  });
  assert.equal(slot?.toISOString(), "2026-12-17T01:30:00.000Z");

  const thursdayMorning = new Date("2026-12-17T00:00:00.000Z");
  const previous = latestDueSlot({
    now: thursdayMorning,
    weekdays: [1, 2, 3, 4, 5],
    timeLocal: "09:30",
    timeZone: "Asia/Singapore",
  });
  assert.equal(previous?.toISOString(), "2026-12-16T01:30:00.000Z");
});

test("a short grace window does not backfill last week", () => {
  const slot = latestDueSlot({
    now: new Date("2026-12-14T01:00:00.000Z"),
    weekdays: [1],
    timeLocal: "09:30",
    timeZone: "Asia/Singapore",
    graceMs: 60 * 60 * 1000,
  });
  assert.equal(slot, null);
});

test("upcoming slot is the next future match", () => {
  const slot = upcomingSlot({
    now: new Date("2026-12-17T09:21:00.000Z"),
    weekdays: [1, 2, 3, 4, 5],
    timeLocal: "09:30",
    timeZone: "Asia/Singapore",
  });
  assert.equal(slot?.toISOString(), "2026-12-18T01:30:00.000Z");
});

test("local input round trip", () => {
  const parsed = localInputToUtc("2026-12-18T09:30", "Asia/Singapore");
  assert.equal(parsed?.toISOString(), "2026-12-18T01:30:00.000Z");
  assert.equal(localInputToUtc("2026-12-18T09:30:00", "Asia/Singapore")?.toISOString(), "2026-12-18T01:30:00.000Z");
  assert.equal(formatLocalInput(new Date("2026-12-18T01:30:00.000Z"), "Asia/Singapore"), "2026-12-18T09:30");
});

test("bad clock or zone yields nothing", () => {
  assert.equal(
    latestDueSlot({
      now: new Date("2026-12-17T09:21:00.000Z"),
      weekdays: [],
      timeLocal: "09:30",
      timeZone: "Asia/Singapore",
    }),
    null,
  );
  assert.equal(
    latestDueSlot({
      now: new Date(),
      weekdays: [1],
      timeLocal: "9:30",
      timeZone: "Asia/Singapore",
    }),
    null,
  );
  assert.equal(localInputToUtc("tomorrow", "Not/AZone"), null);
});
