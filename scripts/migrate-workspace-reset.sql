create table if not exists workspace_resets (
  id uuid primary key,
  workspace_id text not null references workspaces(id),
  actor text not null,
  created_at timestamptz not null default now(),
  summary jsonb not null,
  backup jsonb not null
)
-- next statement
create or replace function reset_inventory(w text) returns jsonb language sql stable as $inventory$
  with private_posts as (
    select * from posts where workspace_id=w and space_id is null and deleted_at is null
  ), replies as (
    select c.* from comments c join private_posts p on p.id=c.post_id and p.workspace_id=c.workspace_id
    where c.deleted_at is null
  ), hosted as (
    select * from spaces where owner_workspace_id=w and archived_at is null
  ), helpers as (
    select id,space_id,workspace_id,bot_slug,enabled,mode from studio_helpers where workspace_id=w
  )
  select jsonb_build_object(
    'spaces', array(select to_jsonb(s) from hosted s order by s.id),
    'projects', array(select to_jsonb(p) from projects p where workspace_id=w and archived_at is null order by id),
    'posts', array(select to_jsonb(p) from private_posts p order by id),
    'comments', array(select to_jsonb(c) from replies c order by id),
    'bots', array(select to_jsonb(b) from bots b where workspace_id=w and removed_at is null order by slug),
    'keys', array(select id from api_keys where workspace_id=w and revoked_at is null order by id),
    'links', array(select to_jsonb(l) from space_bots l where workspace_id=w order by space_id,bot_slug),
    'helpers', array(select to_jsonb(h) from helpers h order by id),
    'connections', array(select id from studio_grants where helper in (select id from helpers) order by id),
    'busy', array(select id from studio_jobs where
       (space_id in (select id from hosted) and state='working')
       or (space_id not in (select id from hosted) and state not in ('done','cancelled')
           and (worker in (select id from helpers) or target in (select id from helpers))) order by id)
  )
$inventory$
-- next statement
create or replace function reset_summary(snapshot jsonb) returns jsonb language sql immutable as $summary$
  select jsonb_object_agg(key,jsonb_array_length(value)) from jsonb_each(snapshot)
$summary$
-- next statement
create or replace function apply_workspace_reset(w text, who text, expected text, receipt uuid)
returns jsonb language plpgsql security invoker as $reset$
declare
  snapshot jsonb;
  totals jsonb;
  verified boolean;
begin
  if nullif(trim(who),'') is null or expected is null or receipt is null then
    raise exception 'Missing reset information';
  end if;
  perform 1 from workspaces where id=w and suspended_at is null for update;
  if not found then raise exception 'Workspace not available'; end if;
  if exists(select 1 from workspace_resets where id=receipt and workspace_id=w) then
    return (select summary from workspace_resets where id=receipt and workspace_id=w);
  end if;
  -- Fail quickly on a concurrent edit. Reads continue during this short transaction.
  lock table posts,comments,projects,spaces,bots,api_keys,space_bots,studio_helpers,studio_grants,studio_jobs
    in share row exclusive mode nowait;
  snapshot := reset_inventory(w);
  totals := reset_summary(snapshot);
  if encode(digest(snapshot::text,'sha256'),'hex') <> expected then
    raise exception 'Reset preview changed' using errcode='P0101';
  end if;
  if (totals->>'busy')::int > 0 then raise exception 'Unfinished helper work' using errcode='P0102'; end if;
  insert into workspace_resets(id,workspace_id,actor,summary,backup) values(receipt,w,who,totals,snapshot);
  select backup=snapshot and summary=reset_summary(backup) into verified
    from workspace_resets where id=receipt and workspace_id=w;
  if verified is not true then raise exception 'Backup failed verification'; end if;

  -- Infinite timestamps are reserved for archived messages. The timed trash sweep ignores them.
  update posts set deleted_at='infinity' where workspace_id=w and space_id is null and deleted_at is null;
  update projects set archived_at=now() where workspace_id=w and archived_at is null;
  update spaces set archived_at=now() where owner_workspace_id=w and archived_at is null;
  update api_keys set revoked_at=now() where workspace_id=w and revoked_at is null;
  update bots set removed_at=now() where workspace_id=w and removed_at is null;
  -- Only our links. The helper/grant foreign keys revoke connector access on removal.
  delete from space_bots where workspace_id=w;
  if exists(select 1 from jsonb_each_text(reset_summary(reset_inventory(w))) where value::int <> 0) then
    raise exception 'Workspace reset incomplete';
  end if;
  insert into admin_audit(id,workspace_id,actor_email,action)
    values('reset-'||receipt::text,w,who,'workspace.reset');
  return totals;
end
$reset$
