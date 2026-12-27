# Test LAUNCH alongside MineLaunched

Start with a staging pack and a separate player profile. Leave your live launcher and its file source untouched until you have tested an update and a rollback.

## What carries over?

LAUNCH generates a legacy JSON file list for clients that accept a custom MineLaunched-style distribution URL. It also generates a richer manifest for its own launcher. Check that your current client can select an external source before planning a cutover.

| Path on the files host | What it contains |
| --- | --- |
| `/northstar/index.php` and `/northstar/index.json` | Legacy file list with paths, download URLs, SHA-1 checksums and optional cleanup directives. The PHP suffix serves JSON. |
| `/northstar/packpanel.json` | LAUNCH manifest with game and loader versions, Java requirements, file policies and release metadata. |
| `/northstar/releases/<release-id>/…` | Files for a particular release. Keep both test releases until the trial is over. |

The file list does not transfer accounts, billing, analytics, launcher themes or plugins. Recreate branding in **Launcher**. Test optional files, personal settings and the sign-in flow separately. Check redistribution permissions for every mod and asset.

## Run a two-release trial

1. [Install LAUNCH](../README.md#install-on-linux) and configure the [proxy](ZORAXY_CLOUDFLARE.md). Back up your pack, client settings and existing source URL.
2. Create a test pack with the same Minecraft and loader versions. Use your own files via ZIP, browser or SFTP. Keep auto-publish off. Review cleanup rules before syncing. A cleanup rule may delete player-added files in its target directory.
3. Add a harmless `config/welcome.txt` containing `release one`. Protect `options.txt` and your saves. Publish. Replace the sample URL below with the files origin and slug shown in the panel.

```sh
base=https://cdn.example.com/northstar
curl -fsS "$base/index.php" | jq -e '.[] | select(.path == "config/welcome.txt")'
curl -fsS "$base/packpanel.json" | jq '{releaseId, minecraftVersion, loader}'
```

4. With `jq` installed, the first command should show a checksum and a versioned URL. Open the URL and confirm the contents. If your client supports an external source, point only a test profile at `index.php`. Otherwise try a LAUNCH build from the player page.
5. Change the text to `release two`. Check that the public URL still serves release one before publishing. Publish again and sync the test profile. Check the file contents and the player’s personal settings.
6. In **Versions**, restore the first release. Fetch the manifests again, restart the test launcher and verify the original text returns. Confirm that personal files survived both syncs.

**Cutover** — Invite a small group first. Keep the old source and a known-good installer available. If clients fail to update, switch the pilot back to the original source or installer. Restoring a pack version can’t undo a client-side file deletion.

Review the [manifest builder](../backend/src/storage/manifest.ts) and [publication code](../backend/src/packs/publish.ts) for the exact contract. Please [report compatibility problems](https://github.com/they-x/LAUNCH/issues/new/choose) with sanitized sample paths and client versions.
