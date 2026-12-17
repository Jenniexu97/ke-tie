create table series (
  id uuid primary key,
  lane text not null,
  name text not null,
  note text not null default '',
  strategy text not null default 'loop',
  next_position integer not null default 0,
  sample boolean not null default false,
  created_at timestamptz not null default now(),
  constraint series_lane_chk check (lane in ('production', 'preview')),
  constraint series_strategy_chk check (strategy in ('loop', 'once'))
);

create table pieces (
  id uuid primary key,
  series_id uuid not null references series (id) on delete cascade,
  position integer not null,
  body text not null,
  created_at timestamptz not null default now(),
  unique (series_id, position)
);

create table shifts (
  id uuid primary key,
  lane text not null,
  series_id uuid not null references series (id) on delete cascade,
  name text not null,
  weekdays text not null,
  time_local text not null,
  timezone text not null,
  channel text not null,
  needs_review boolean not null default true,
  active boolean not null default true,
  sample boolean not null default false,
  last_slot timestamptz,
  created_at timestamptz not null default now(),
  constraint shifts_lane_chk check (lane in ('production', 'preview')),
  constraint shifts_channel_chk check (channel in ('desk', 'webhook'))
);

create table posts (
  id uuid primary key,
  lane text not null,
  shift_id uuid references shifts (id) on delete set null,
  series_id uuid references series (id) on delete set null,
  piece_id uuid references pieces (id) on delete set null,
  slot_at timestamptz not null,
  timezone text not null default 'Asia/Singapore',
  body text not null,
  channel text not null,
  status text not null,
  error text not null default '',
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  constraint posts_lane_chk check (lane in ('production', 'preview')),
  constraint posts_channel_chk check (channel in ('desk', 'webhook')),
  constraint posts_status_chk check (status in ('held', 'scheduled', 'queued', 'ready', 'sent', 'failed', 'skipped'))
);

create unique index posts_shift_slot_uidx on posts (shift_id, slot_at);
create index posts_lane_status_idx on posts (lane, status, slot_at);

insert into series (id, lane, name, note, strategy, next_position, sample) values
  ('11111111-1111-4111-8111-111111111111', 'production', '南风短讯', '示例稿库。五条按顺序轮流，发完回到第一条。', 'loop', 0, true),
  ('22222222-2222-4222-8222-222222222222', 'preview', '南风短讯', '示例稿库。五条按顺序轮流，发完回到第一条。', 'loop', 0, true);

insert into pieces (id, series_id, position, body) values
  ('11111111-1111-4111-8111-111111111101', '11111111-1111-4111-8111-111111111111', 1, '南风这周把更新从「有空再写」改成固定班次。你现在看到的这条，就是到点之后停在桌上的第一帖。'),
  ('11111111-1111-4111-8111-111111111102', '11111111-1111-4111-8111-111111111111', 2, '稿库按顺序往下走。这条发完，下一班自动拿下一条，不用每次重想开头。'),
  ('11111111-1111-4111-8111-111111111103', '11111111-1111-4111-8111-111111111111', 3, '需要先看一眼的班次会停在待审。通过之后才离开这张桌子。'),
  ('11111111-1111-4111-8111-111111111104', '11111111-1111-4111-8111-111111111111', 4, '案头不代替你按发送。到点的稿子摊在这里，复制、发出、再回来点已发。'),
  ('11111111-1111-4111-8111-111111111105', '11111111-1111-4111-8111-111111111111', 5, '接上自己的 Webhook 之后，通过的稿会带着签名送出去。地址只放在密钥里，不写在页面上。'),
  ('22222222-2222-4222-8222-222222222201', '22222222-2222-4222-8222-222222222222', 1, '南风这周把更新从「有空再写」改成固定班次。你现在看到的这条，就是到点之后停在桌上的第一帖。'),
  ('22222222-2222-4222-8222-222222222202', '22222222-2222-4222-8222-222222222222', 2, '稿库按顺序往下走。这条发完，下一班自动拿下一条，不用每次重想开头。'),
  ('22222222-2222-4222-8222-222222222203', '22222222-2222-4222-8222-222222222222', 3, '需要先看一眼的班次会停在待审。通过之后才离开这张桌子。'),
  ('22222222-2222-4222-8222-222222222204', '22222222-2222-4222-8222-222222222222', 4, '案头不代替你按发送。到点的稿子摊在这里，复制、发出、再回来点已发。'),
  ('22222222-2222-4222-8222-222222222205', '22222222-2222-4222-8222-222222222222', 5, '接上自己的 Webhook 之后，通过的稿会带着签名送出去。地址只放在密钥里，不写在页面上。');

insert into shifts (
  id, lane, series_id, name, weekdays, time_local, timezone, channel, needs_review, active, sample
) values
  ('11111111-1111-4111-8111-111111111201', 'production', '11111111-1111-4111-8111-111111111111', '工作日上午', '1,2,3,4,5', '09:30', 'Asia/Singapore', 'desk', true, true, true),
  ('22222222-2222-4222-8222-222222222201', 'preview', '22222222-2222-4222-8222-222222222222', '工作日上午', '1,2,3,4,5', '09:30', 'Asia/Singapore', 'desk', true, true, true);
