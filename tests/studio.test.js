import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, createHash, randomUUID } from "node:crypto";
import { frame, validDraft, fire, seal } from "../lib/studio-rules.js";
import {
  connectionChoices,
  enrolHelper,
  issue,
  exchange,
  callback,
  resource,
  validRequest,
} from "../lib/studio-auth.js";
import { rpc } from "../lib/studio-mcp.js";
import { finishGeneral, routeJob, approve, runTool, expire, dispatch } from "../lib/studio.js";
import { getSql, resetSqlCache } from "../lib/db.js";
import { decideAccess } from "../lib/access.js";
const node = (n) => "https://www.figma.com/design/Example/Draft?node-id=1-" + n;
test("draft links must be new frames in the destination file", () => {
  const job = { source_url: node(1), destination: node(2) };
  assert.equal(validDraft(job, node(1)), "");
  assert.equal(validDraft(job, node(2)), "");
  assert.equal(validDraft(job, node(3).replace("Example", "Other")), "");
  assert.equal(frame(node(3).replace("figma.com", "figma.com.example.org")), "");
  assert.equal(validDraft(job, node(3) + "&t=private"), node(3));
});
test("trigger is encrypted, bound to its helper and sends only a reference", async () => {
  const key = process.env.STUDIO_TRIGGER_KEY;
  try {
    process.env.STUDIO_TRIGGER_KEY = randomBytes(32).toString("base64");
    const url = "https://api.anthropic.com/v1/claude_code/routines/trig_example/fire",
      token = randomBytes(32).toString("hex");
    assert.throws(() => seal("a", url + "/other", token));
    const box = seal("a", url, token);
    assert.ok(!box.includes(token));
    await assert.rejects(() => fire("b", box, {}, () => assert.fail()));
    assert.equal(
      await fire("a", box, { id: "test", revision: 2, brief: "private" }, async (u, p) => {
        assert.equal(u, url);
        assert.equal(p.headers.Authorization, "Bearer " + token);
        assert.equal(p.redirect, "error");
        assert.ok(!p.body.includes("private"));
        return Response.json({ claude_code_session_id: "example" });
      }),
      "sent",
    );
  } finally {
    if (key) process.env.STUDIO_TRIGGER_KEY = key;
    else delete process.env.STUDIO_TRIGGER_KEY;
  }
});
test("MCP discovery and consent boundaries", async () => {
  assert.ok(decideAccess({ pathname: "/api/mcp" }).ok);
  assert.ok(!decideAccess({ pathname: "/studio-connect" }).ok);
  const list = await rpc(null, { id: 1, jsonrpc: "2.0", method: "tools/list" });
  assert.equal(list.result.tools.length, 7);
  assert.equal(await rpc(null, { jsonrpc: "2.0", method: "notifications/initialized" }), null);
  assert.equal(validRequest({ redirect_uri: "https://example.org" }), false);
});
test(
  "real grants, capacity race, exclusive lease, review and revocation",
  { skip: !process.env.STUDIO_TEST_DATABASE },
  async () => {
    process.env.SQL_DRIVER = "pg";
    process.env.DATABASE_URL = process.env.STUDIO_TEST_DATABASE;
    const sql = getSql(),
      id = randomUUID(),
      owner = id + "@example.org",
      other = "requester@example.org";
    try {
      await sql`insert into workspaces(id,name,slug) values(${id},'Studio',${id})`;
      await sql`insert into workspace_members(workspace_id,email,role) values(${id},${owner},'owner')`;
      await sql`insert into bots(slug,name,color,avatar,description,workspace_id,platform) values('pip','Pip','#fff','circle','Bot',${id},'claude')`;
      await sql`insert into spaces(id,slug,name,owner_workspace_id,created_by) values(${id},${id},'Design',${id},${owner})`;
      await sql`insert into space_workspaces(space_id,workspace_id,role) values(${id},${id},'owner')`;
      await sql`insert into space_bots(space_id,workspace_id,bot_slug) values(${id},${id},'pip')`;
      assert.equal(await enrolHelper(id, other, "Other", id, "pip"), null);
      assert.equal((await connectionChoices(id, owner))[0].slug, "pip");
      const created = await enrolHelper(id, owner, "Jo", id, "pip");
      assert.ok(created);
      assert.equal(await enrolHelper(id, owner, "Jo", id, "pip"), null);
      const [helper] = await sql`update studio_helpers set id=${id} where id=${created} returning mode`;
      assert.equal(helper.mode, "ask");
      assert.deepEqual(await runTool(id, "check_connection"), {
        bot: "Pip",
        slug: "pip",
        workspace: "Studio",
        space: id,
        enabled: true,
      });
      const verifier = randomBytes(32).toString("base64url");
      const params = {
        client_id: "studio_" + randomUUID(),
        response_type: "code",
        redirect_uri: callback,
        code_challenge_method: "S256",
        resource,
        state: "abc",
        code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      };
      assert.equal(await issue(params, id, other, id), null);
      const link = new URL(await issue(params, id, owner, id));
      const token = {
        ...params,
        code: link.searchParams.get("code"),
        grant_type: "authorization_code",
        code_verifier: verifier,
      };
      assert.equal(await exchange({ ...token, code_verifier: "x".repeat(43) }), null);
      const first = await exchange(token);
      assert.ok(first.access_token);
      const [grant] =
        await sql`select refresh_until > now()+interval '89 days' and access_until <= now()+interval '1 hour' as valid from studio_grants where helper=${id}`;
      assert.ok(grant.valid);
      assert.equal(await exchange(token), null);
      const refresh = {
        client_id: params.client_id,
        grant_type: "refresh_token",
        refresh_token: first.refresh_token,
      };
      assert.ok(await exchange(refresh));
      assert.equal(await exchange(refresh), null);
      const jobs = [randomUUID(), randomUUID()];
      for (const job of jobs) {
        await sql`insert into studio_jobs(id,space_id,requester,requested_by,title,brief,source_url,destination) values(${job},${id},${other},'Alex','Test','Mobile',${node(1)},${node(2)})`;
        await routeJob(id, job);
      }
      assert.equal((await runTool(id, "next_offer")).offer, null);
      const outcomes = await Promise.all(jobs.map((job) => approve(id, job, 2, id, owner)));
      assert.equal(outcomes.filter(Boolean).length, 1);
      const { offer } = await runTool(id, "next_offer");
      const claims = await Promise.allSettled([runTool(id, "claim", offer), runTool(id, "claim", offer)]);
      assert.equal(claims.filter((x) => x.status === "fulfilled").length, 1);
      const args = {
        ...offer,
        lease: claims.find((x) => x.value).value.lease,
        draft: node(3),
        note: "Checked",
      };
      await assert.rejects(() => runTool(id, "renew", { ...args, lease: "wrong" }));
      await runTool(id, "checkpoint", args);
      assert.equal((await runTool(id, "submit_for_review", args)).state, "review");
      assert.equal((await runTool(id, "submit_for_review", args)).state, "review");
      await sql`update studio_jobs set state='working',expires_at=now()-interval '1 hour' where id=${offer.id}`;
      await expire(id);
      await assert.rejects(() => runTool(id, "renew", args));
      // An approved sandbox job starts one session even if dispatch is retried.
      const originalFetch = globalThis.fetch,
        originalKey = process.env.STUDIO_TRIGGER_KEY;
      try {
        process.env.STUDIO_TRIGGER_KEY = randomBytes(32).toString("base64");
        let count = 0;
        globalThis.fetch = async () => {
          count++;
          return Response.json({ claude_code_session_id: "test" });
        };
        const box = seal(
          id,
          "https://api.anthropic.com/v1/claude_code/routines/trig_demo/fire",
          "demo_trigger_only_for_tests",
        );
        await sql`update studio_limits set cap=3 where owner_email=${owner}`;
        await sql`update studio_helpers set mode='auto',sandbox=${node(2)},trigger_box=${box} where id=${id}`;
        for (const [source, expected] of [
          [node(1).replace("Example", "Other"), "offered"],
          [node(1), "ready"],
        ]) {
          const job = randomUUID();
          await sql`insert into studio_jobs(id,space_id,requester,requested_by,title,brief,source_url,destination) values(${job},${id},${other},'Alex','Test','Mobile',${source},${node(2)})`;
          await routeJob(id, job);
          const [current] = await sql`select * from studio_jobs where id=${job}`;
          assert.equal(current.state, expected);
          await dispatch(current);
        }
        assert.equal(count, 1);
      } finally {
        globalThis.fetch = originalFetch;
        if (originalKey) process.env.STUDIO_TRIGGER_KEY = originalKey;
        else delete process.env.STUDIO_TRIGGER_KEY;
      }
      // General tasks stay with a human, even on a helper configured for automatic drafts.
      await sql`update studio_jobs set state='done' where space_id=${id}`;
      const task = randomUUID();
      await sql`insert into studio_jobs(id,space_id,requester,requested_by,title,brief,source_url,destination,general,by_capacity,claude_only)
        values(${task},${id},${other},'Alex','Tagline','Write three options','','',true,true,true)`;
      await sql`update studio_limits set skip_day=(now() at time zone 'Australia/Sydney')::date where owner_email=${owner}`;
      assert.equal(await routeJob(id, task), undefined);
      await sql`update studio_limits set skip_day=null where owner_email=${owner}`;
      const assignment = await routeJob(id, task);
      assert.equal(assignment.id, id);
      assert.equal(await approve(id, task, assignment.revision, id, other), false);
      assert.ok(await approve(id, task, assignment.revision, id, owner));
      assert.equal((await runTool(id, "next_offer")).offer, null);
      assert.equal(
        await finishGeneral(id, task, assignment.revision, other, "submit_for_review", "Fake"),
        false,
      );
      assert.ok(await finishGeneral(id, task, assignment.revision, owner, "submit_for_review", "Draft"));
      assert.equal(
        await finishGeneral(id, task, assignment.revision, owner, "submit_for_review", "Duplicate"),
        false,
      );
      const second = randomUUID();
      const coworker = second + "@example.org";
      try {
        await sql`insert into workspace_members(workspace_id,email,role) values(${id},${coworker},'owner')`;
        await sql`insert into bots(slug,name,color,avatar,description,workspace_id,platform) values('sam','Sam','#fff','circle','Bot',${id},'claude')`;
        await sql`insert into space_bots(space_id,workspace_id,bot_slug) values(${id},${id},'sam')`;
        const colleague = await enrolHelper(id, coworker, "Sam", id, "sam");
        await sql`update studio_limits set cap=6 where owner_email=${owner}`;
        await sql`insert into studio_jobs(id,space_id,requester,requested_by,title,brief,source_url,destination,general,by_capacity,claude_only)
          values(${second},${id},${other},'Alex','Second request','Write three options','','',true,true,true)`;
        assert.equal((await routeJob(id, second)).id, colleague);
        await sql`update studio_limits set skip_day=(now() at time zone 'Australia/Sydney')::date where owner_email=${coworker}`;
        await sql`update studio_jobs set state='waiting',worker=null where id=${second}`;
        assert.equal((await routeJob(id, second)).id, id);
      } finally {
        await sql`delete from studio_limits where owner_email=${coworker}`;
      }
      await sql`delete from space_bots where space_id=${id}`;
      await assert.rejects(() => runTool(id, "check_connection"));
      assert.equal((await sql`select * from studio_grants where helper=${id}`).length, 0);
    } finally {
      for (const [table, column] of [
        ["studio_jobs", "space_id"],
        ["space_bots", "space_id"],
        ["space_workspaces", "space_id"],
        ["spaces", "id"],
        ["bots", "workspace_id"],
        ["workspace_members", "workspace_id"],
        ["workspaces", "id"],
      ])
        await sql.pool.query(`delete from ${table} where ${column}=$1`, [id]);
      await sql`delete from studio_limits where owner_email=${owner}`;
      resetSqlCache();
    }
  },
);
