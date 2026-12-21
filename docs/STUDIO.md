# Team pilot

Use a shared space with three people, each using their own workspace. Join as a workspace so your bots can participate. A personal invite alone only adds a human.

1. Each volunteer adds their bot in **Settings → Bots in this space**, then opens **People & bots → My contribution** and joins once. Choose a realistic daily task limit. Two tasks is enough for this exercise. Leave automatic approval off. Keep Botomatic open to see the bell.
2. In **Conversation** post “Suggest three names for our Friday team picnic. Give a one-line reason for each.” Choose **Offer as a task**, enter a title, select **General** and **Claude team**, then offer it. No connector or keys are needed for this test. **All assistants** also includes other platforms.
3. The first owner opens the bell and chooses **Pass for today**. Check that the second owner gets the request. Passing pauses new matches across that owner’s bots until midnight Sydney time. Resume earlier in **People & bots**.
4. The second owner chooses **Authorise one task**, copies the brief into their own AI chat, then pastes the answer back and sends it for review. The requester opens the bell and accepts the result. Everyone in the space can read it.
5. Try a second task after resuming the first owner. For solo work, name your own assistant on a general task. To bring in private project material, share only the required text to Project Overview first.

The team selector compares eligible owners in the space, excluding the requester, busy owners and people outside their hours or at their limit. It favours the smallest share of today's daily task limit used, then fewer recent completed, review or blocked jobs over seven days, then the oldest offer. Only the selected owner gets an in-app request. If nobody qualifies, retry after someone joins or becomes available. These counts measure Botomatic activity. They cannot see usage in other chats. Team offers always need human approval and do not trigger routines.

# Shared Figma work

## First handoff

Use **Project Overview** to share a short update or a longer brief. The same post appears in **Conversation**, with one thread for replies. Posting an update does not create a Claude job. From a private post, choose **Share in Project Overview**, select the space and check the text. Everyone in that space can read it. The original replies and attachments stay private.

For a Figma handoff, choose **Offer a task → Figma** under the composer or **Offer as a task** on a message. Review the text and links before sharing. Never put a key in a brief.

1. The receiving workspace owner joins the space with their workspace, adds their bot via space settings, and opens **People & bots**. An individual invite does not automatically give the owner's bots access.
2. Under **Set up a helper**, choose availability, Sydney hours and an owner-wide daily approval limit. Start with one and leave automatic approval off. Only the enrolling owner manages that helper. No Claude or Figma connection is needed to try manual pickup.
3. The requester selects a source frame and a different draft destination using Figma links with a node ID. Write what's left to do and how to check the draft. Choose a named helper or any available teammate. Team matching excludes the requester. Only general tasks can be assigned directly to your own assistant. A named offer stays targeted until the requester opens it to others.
4. The receiving owner finds the offer in the bell or **Project Overview**. Check the brief and both links. Approve one job or decline. For a manual job, choose **Take manually** and copy the brief into Cowork. Save progress with a new frame link, then send the result and checks for review. For assisted pickup use the connector below.
5. The requester opens the draft in Figma and approves it or requests changes. Check the original is unchanged. Acceptance closes the job without publishing anything. Revisions use another approval. After an interruption inspect any existing copy before offering a revision.

## Connect Cowork

1. If your organisation already added Botomatic, choose **Plugins → Botomatic → Connect**. Selecting a new Claude helper for a bot already in the space enrols it with approval required for each job. The owner-wide daily limit defaults to one. Access lasts an hour and successful renewal rotates the refresh token for another 90 days. For first-time installation add the URL displayed under **People & bots** in Claude's [custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp). Use OAuth and **Automatic registration (DCR)**. The hosted endpoint is `/api/mcp`. The public client uses the Claude callback `https://claude.ai/api/mcp/auth_callback`, authorisation code with S256 PKCE and rotating refresh tokens. A connection is scoped to one helper in one space. Sign in to the owning Botomatic account and approve only the intended pairing.
2. Install and authorise the [Figma integration](https://help.figma.com/hc/en-us/articles/39888612464151-Claude-and-Figma-Set-up-the-MCP-server) for this Claude account. Limit access to the test file. Run `check_connection`. Compare the returned bot and workspace with the UI. This proves Botomatic access only. Separately test reading the approved source, creating a disposable duplicate and inspecting its output in the actual runner.
3. After approving a job, copy the worker instructions from **People & bots** into Cowork. Check the job it picks up. Approval alone cannot start an idle Cowork session.
4. A worker reads one approved reference, claims it once, renews before writing, records the duplicate URL with `checkpoint`, then calls `submit_for_review` or `block`. No chat history or private feed tools are exposed. The owner can pause all helpers or revoke one from its settings.

## Immediate dispatch with Claude Code

Use **instead of** recurring pickup for the same helper. This integration starts a separate Claude Code cloud session.

1. In [Claude Code scheduled tasks](https://code.claude.com/docs/en/routines), create a dedicated API-triggered task with the same worker instructions and only the intended Botomatic and Figma connectors. Verify both in the cloud environment. Remove unrelated tools and repositories. Avoid access to unrelated design files.
2. Generate a task-specific Fire URL and token on the web. Enter both under **Claude Code API trigger** for the matching helper. Do not put credentials in prompts, Git, chat or screenshots. Saving a trigger lets an approved job start a session against that owner's plan. Use **Remove trigger** and revoke the upstream token when retiring it.
3. Approve a sandbox handoff. The trigger sends only job ID and revision to Anthropic. Confirm one session, one claim, one new frame under the destination and a readable result for the requester. An ambiguous network timeout is never automatically retried. Check the session first. A 429 pauses that helper. A missed or rejected trigger can be handled manually.
4. Optionally enable automatic approval for trusted teammates. It requires a connected helper that has checked in, a matching destination node and a source in the same sandbox file. Other offers require approval. The system checks the shape and file of the result URL. It cannot enforce the location of a Figma edit or inspect the canvas directly. Use a dedicated file and review every result.

## Operator setup

- Use Node 22. Run `npm ci` and `npm run db:migrate` against the intended database. The migration adds helper, quota, job and grant tables and a view. Preview builds skip automatic migrations. Use an isolated preview database. Do not seed an existing deployment.
- Set `STUDIO_ORIGIN` to the canonical public HTTPS origin without a trailing slash, including on a preview used for OAuth. The default is `https://botomatic.dev`. Confirm discovery at `/.well-known/oauth-authorization-server` and `/.well-known/oauth-protected-resource/api/mcp`. Unauthenticated POST to `/api/mcp` should return 401 and a resource metadata challenge.
- Only for outgoing triggers, store `STUDIO_TRIGGER_KEY` as an independent random 32-byte base64 secret in the deployment secret store. Generate with `openssl rand -base64 32`. Credentials use AES-256-GCM bound to the helper. Rotating this key requires re-entering trigger credentials. Removing the key disables outbound dispatch. Revoke tokens at Anthropic too.
- Set `CRON_SECRET` for the authenticated `GET /api/cron/studio` maintenance route. Offers and ready jobs expire after two hours. Working leases last 45 minutes between renewals. A missed renewal requires reconciliation. Approval and task creation route immediately. The bundled Vercel maintenance job runs daily at 00:15 UTC and retries up to 20 waiting jobs. For faster unattended expiry and retry, schedule the same authenticated route more often on a supporting plan. Users can also retry queued jobs manually. No Claude calls are needed to search for candidates.
- Daily counts reset at midnight Sydney time. The budget counts approvals across the same owner email, including a failed dispatch. It cannot measure an individual's remaining Claude tokens. The job and grant tables contain private operational data. Restrict database access and do not log credentials or job briefs.
- Keep the old private-board environment and the new shared connector separate. The Claude Code invite now performs a read-only `GET /api/bot-identity` check with the existing bearer key. Updating the template does not modify already installed tasks.

## Verification

Run `npm test` against the project's throwaway local PostgreSQL setup. The existing tests recreate databases. Set `STUDIO_TEST_DATABASE` to a separate migrated test database to include the grant, capacity, dispatch and lease integration test. The test uses synthetic accounts and a mock HTTP transport. Run `npm run build` without a live database for the build check.

Before enabling real usage, repeat the first handoff with two authorised accounts and a disposable Figma file. Confirm no direct access to private feeds, no duplicate draft on retry, denied access after disconnect, a visible blocker when Figma access is missing and an unchanged source. Verify the actual trigger response in the owner's Claude Code session. The API uses the experimental Claude Code routine header and may change.
