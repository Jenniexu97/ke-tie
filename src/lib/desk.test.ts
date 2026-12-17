import assert from "node:assert/strict";
import { test } from "node:test";

test("a due shift becomes one held post and approval parks it on the desk", async () => {
  process.env.KETIE_PGLITE = "memory";
  delete process.env.DATABASE_URL;
  const db = await import("./db");
  const desk = await import("./desk");

  const created = await desk.prepareDesk("production", new Date());
  assert.ok(created >= 1);
  const again = await desk.prepareDesk("production", new Date());
  assert.equal(again, 0);

  const posts = await db.sql<{ id: string; status: string; body: string; next_position: number }>(
    `select p.id, p.status, p.body, s.next_position
     from posts p
     join series s on s.id = p.series_id
     where p.lane = 'production'
     order by p.created_at asc`,
  );
  assert.equal(posts.length, 1);
  assert.equal(posts[0]?.status, "held");
  assert.match(posts[0]?.body ?? "", /^南风/);
  assert.equal(Number(posts[0]?.next_position), 2);

  await desk.actOnPost("production", posts[0]!.id, "approve");
  const ready = await db.sql<{ status: string }>("select status from posts where id = $1", [posts[0]!.id]);
  assert.equal(ready[0]?.status, "ready");

  await desk.actOnPost("production", posts[0]!.id, "sent");
  const sent = await db.sql<{ status: string }>("select status from posts where id = $1", [posts[0]!.id]);
  assert.equal(sent[0]?.status, "sent");

  const preview = await desk.prepareDesk("preview", new Date());
  assert.ok(preview >= 1);
  const lanes = await db.sql<{ lane: string; n: number }>(
    "select lane, count(*)::int as n from posts group by lane order by lane",
  );
  assert.deepEqual(
    lanes.map((row) => [row.lane, Number(row.n)]),
    [
      ["preview", 1],
      ["production", 1],
    ],
  );
});
