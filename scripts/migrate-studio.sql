create table if not exists studio_helpers (
 id text primary key, space_id text not null, workspace_id text not null, bot_slug text not null,
 owner_email text not null, owner_name text not null, enabled boolean not null default false,
 mode text not null default 'ask' check(mode in ('ask','auto')), sandbox text not null default '',
 start_hour int not null default 0, end_hour int not null default 24,
 trigger_box text, checked_at timestamptz, last_offer timestamptz, created_at timestamptz default now(),
 unique(space_id,workspace_id,bot_slug),
 foreign key(space_id,workspace_id,bot_slug) references space_bots(space_id,workspace_id,bot_slug) on delete cascade
);
create table if not exists studio_limits (
 owner_email text primary key, cap int not null default 1 check(cap between 1 and 10),
 used int not null default 0, day date, paused boolean not null default false
);
create table if not exists studio_jobs (
 id text primary key, space_id text not null, requester text not null, requested_by text not null,
 title text not null, brief text not null, source_url text not null, destination text not null,
 due text not null default '', post_id text, target text, worker text, worker_name text,
 declined text[] not null default '{}', state text not null default 'waiting',
 revision int not null default 1, lease text, expires_at timestamptz,
 draft text, note text, dispatch text, fired_at timestamptz, history jsonb not null default '[]',
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists studio_jobs_space on studio_jobs(space_id,state,created_at);
create index if not exists studio_jobs_worker on studio_jobs(worker,state);
create table if not exists studio_grants (
 helper text references studio_helpers(id) on delete cascade, id text primary key, client_id text not null,
 challenge text, code_hash text unique, code_until timestamptz, access_hash text unique, access_until timestamptz,
 refresh_hash text unique, refresh_until timestamptz, callback text not null
);
create or replace view studio_available as
select h.*, b.name as bot_name, w.name as workspace_name, l.cap,
 case when l.day=(now() at time zone 'Australia/Sydney')::date then l.used else 0 end as spent,
 l.paused, extract(hour from now() at time zone 'Australia/Sydney') between h.start_hour and h.end_hour-1 as in_hours,
 exists(select 1 from studio_grants g where g.helper=h.id and g.refresh_until>now()) as connected
from studio_helpers h join studio_limits l using(owner_email)
join spaces s on h.space_id=s.id and s.archived_at is null
join space_bots sb using(space_id,workspace_id,bot_slug)
join space_workspaces sw using(space_id,workspace_id)
join bots b on b.workspace_id=h.workspace_id and b.slug=h.bot_slug
join workspaces w on w.id=h.workspace_id
where w.suspended_at is null and b.removed_at is null and sb.blocked_at is null
and exists(select 1 from workspace_members m where m.workspace_id=h.workspace_id and lower(m.email)=h.owner_email and m.role='owner' and m.suspended_at is null);

alter table studio_limits add column if not exists skip_day date;
alter table studio_jobs add column if not exists claude_only boolean not null default false;
alter table studio_jobs add column if not exists by_capacity boolean not null default false;
alter table studio_jobs add column if not exists general boolean not null default false;
