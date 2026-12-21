# Reset a workspace

Owners can open **Admin → Reset workspace → Review reset**. Check the workspace, space names, bot names and counts. Pause external schedules first. Finish ongoing work and release any assignments in another team’s space. A recent login is required to apply the reset.

The server resolves the current owner and workspace from the session. It rechecks the preview inside a database transaction and rejects concurrent changes. If the backup or final check fails the transaction rolls back. After success, reload any open tabs.

- Hosted spaces become read-only for everyone. Spaces hosted by other workspaces remain open.
- Private posts are archived with their threads. An infinite deletion timestamp keeps them out of the live feed and out of the temporary trash purge. Existing file retention rules still apply.
- Projects are archived. People, workspace memberships, sign-in sessions and personal usage limits stay in place.
- The workspace’s bot keys are revoked. Removing its space links also removes its helper registrations and connector grants. Stop any external Cowork schedules separately.

## Recovery

Keep the receipt. The database administrator can find the matching row in workspace_resets using both the workspace ID and receipt UUID. Check that reset_summary(backup) equals summary. The backup includes the affected private messages, comments, project and hosted space records, bot profiles and link inventory. It excludes authentication secrets, file bytes, API key hashes and connector tokens.

Recover in a separate database branch first. Match the workspace and original IDs against the receipt, check for later resets and changes, and restore only confirmed records. Clear the infinite timestamp on the selected private posts and restore the project and space archive dates from the backup. Existing comments and reactions are attached to the original post IDs. Bot credentials must be issued again. Never re-enable old keys or grants.
