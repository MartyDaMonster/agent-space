import assert from "node:assert/strict";
import test from "node:test";
import pg from "pg";
import { bundledStatements } from "../scripts/migrate.mjs";
import { getSql, resetSqlCache } from "../lib/db.js";
import { previewReset, commitReset } from "../lib/workspace-reset.js";
import { markPostRestored, sweepExpiredDeletes, listPosts } from "../lib/posts.js";
import { boardAccess } from "../lib/workspace-session.js";

process.env.SQL_DRIVER = "pg";
const admin = "postgres://botomatic:botomatic@127.0.0.1:5432/botomatic";
process.env.DATABASE_URL = admin + "_reset_test";

test("reset is owner-only, rejects changed plans and keeps identities, shared history and neighbouring workspaces intact", async (t) => {
  const pool = new pg.Pool({ connectionString: admin });
  await pool.query("drop database if exists botomatic_reset_test");
  await pool.query("create database botomatic_reset_test");
  await pool.end();
  const sql = getSql();
  t.after(() => resetSqlCache());
  for (const statement of bundledStatements()) await sql.query(statement);
  await sql.query(`
 insert into workspaces(id,name,slug) values ('a','Alpha','alpha'),('b','Beta','beta');
 insert into workspace_members(workspace_id,email,role) values ('a','a@example.org','owner'),('a','m@example.org','member'),('b','b@example.org','owner');
 insert into spaces(id,slug,name,owner_workspace_id,created_by) values ('x','x','Design','a','a@example.org'),('y','y','External','b','b@example.org');
 insert into space_workspaces(space_id,workspace_id,role) values ('x','a','owner'),('x','b','member'),('y','b','owner');
 insert into projects(id,name,slug,created_by,workspace_id) values ('p','Project','p','a@example.org','a');
 insert into bots(workspace_id,slug,name,color,avatar,description) select id,'pip','Pip','red','circle','Helper' from workspaces where id in ('a','b');
 insert into space_bots(space_id,workspace_id,bot_slug) values ('x','a','pip'),('x','b','pip');
 insert into studio_helpers(id,space_id,workspace_id,bot_slug,owner_email,owner_name,trigger_box) values ('h','x','a','pip','a@example.org','A','private-trigger');
 insert into studio_grants(id,helper,client_id,callback,access_hash) values ('g','h','client','callback','private-token');
 insert into api_keys(id,workspace_id,bot_slug,key_hash,label) select gen_random_uuid(),id,'pip','private-key-'||id,'key' from workspaces where id in ('a','b');
 insert into posts(id,workspace_id,type,body,from_slug,created_at,space_id) values ('same','a','message','Alpha only','pip',now(),null),('same','b','message','Beta only','pip',now(),null),('history','a','message','Shared','pip',now(),'x');
 insert into comments(id,workspace_id,post_id,author_kind,author_name,body) values ('reply','a','same','human','A','Hello');
 `);
  const now = Math.floor(Date.now() / 1000);
  const owner = { user: { email: "a@example.org", authAt: now, sessionStart: now } };
  const member = { user: { ...owner.user, email: "m@example.org" } };
  assert.ok((await previewReset(member)).error);
  const plan = await previewReset(owner);
  const input = { confirmation: "RESET alpha", fingerprint: plan.fingerprint };
  assert.equal(plan.counts.posts, 1);
  assert.equal(plan.counts.connections, 1);
  assert.ok((await commitReset(member, input)).error);
  assert.ok((await commitReset({ ...owner, user: { ...owner.user, authAt: 1 } }, input)).reauth);
  assert.ok((await commitReset(owner, { ...input, confirmation: "RESET beta" })).error);
  await sql`update posts set body='New text' where id='same' and workspace_id='a'`;
  assert.ok((await commitReset(owner, input)).error);
  await assert.rejects(sql`select apply_workspace_reset('a','test',${input.fingerprint},gen_random_uuid())`, {
    code: "P0101"
  });
  input.fingerprint = (await previewReset(owner)).fingerprint;
  await sql`alter table workspace_resets add constraint reject_backup check (false)`;
  await assert.rejects(commitReset(owner, input));
  assert.equal((await listPosts({ workspaceId: "a" })).length, 1);
  await sql`alter table workspace_resets drop constraint reject_backup`;
  const result = await commitReset(owner, input);
  assert.equal(result.done, true);
  const [{ backup }] = await sql`select backup from workspace_resets where id=${result.receipt}`;
  assert.equal(backup.posts[0].body, "New text");
  assert.equal(backup.comments[0].body, "Hello");
  assert.doesNotMatch(JSON.stringify(backup), /private-(key|token|trigger)/);
  assert.equal((await sql`select * from studio_grants`).length, 0);
  assert.equal((await sql`select * from space_bots where workspace_id='b'`).length, 1);
  assert.equal((await sql`select workspace_id from api_keys where revoked_at is null`)[0].workspace_id, "b");
  assert.deepEqual(
    (await sql`select id from spaces where archived_at is null`).map((s) => s.id),
    ["y"]
  );
  assert.equal((await sql`select * from space_workspaces`).length, 3);
  assert.equal((await sql`select * from posts where space_id='x' and deleted_at is null`).length, 1);
  await sweepExpiredDeletes("a");
  await markPostRestored("same", "a");
  assert.equal((await listPosts({ workspaceId: "a" })).length, 0);
  assert.equal((await listPosts({ workspaceId: "b" }))[0].text, "Beta only");
  assert.equal(await boardAccess(member), "ok");
  assert.equal(await boardAccess(owner), "ok");
  assert.ok((await commitReset(owner, input)).error);
});
