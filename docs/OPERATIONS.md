# Operating LAUNCH

Run these commands from the installed checkout with permission to manage Docker and read the private configuration.

```sh
docker compose ps
docker compose logs --tail 100 api worker nginx
bash scripts/smoke-test.sh 127.0.0.1 8080 8081
```

The smoke test checks the panel, public routes, missing manifests and separation of the two ports. For DNS, TLS, caching and byte ranges, follow the [proxy checks](ZORAXY_CLOUDFLARE.md).

## Updates

Read the [changelog](../CHANGELOG.md), verify your backup and keep the previous images for recovery. Use a clean checkout.

```sh
git pull --ff-only
sudo bash scripts/deploy.sh
```

The script builds images, prepares launcher updates, backs up an existing running API, stops writers, migrates PostgreSQL, restarts services and runs smoke tests. Keep `.packpanel-signing/launcher.pem` across deployments. A new key would break trust with existing launchers.

When the launcher sources changed, the worker then replaces the installers of every pack, one after the other. It starts within a minute of the deployment being verified. An installer that fails to build leaves the old one in place and is tried three times, ten minutes apart. The progress is under **Launcher** in each pack and in the worker logs.

## Upgrading from PackPanel 2

Take a full backup before upgrading. The migration combines published files and drafts into each workspace. Published versions and player addresses remain available. The old application cannot read the migrated schema. To reverse a migration, restore the matching database, files and code together.

## SFTP

Port 2222 uses direct TCP. Set `SFTP_PUBLIC_HOST` to a hostname that resolves to the server, or change it in **Système**. The host key lives under `DATA_DIR`. Restrict access with your firewall. If you disable SFTP in the API, also remove its published port from the Compose configuration.

## Backup and recovery

```sh
sudo bash scripts/backup.sh
```

Store the resulting archive off-host with restricted access. It can contain the database, pack files, installers, launcher updates, signing key and `.env`. Set your own retention policy. Copy raw storage with `rsync -aH` to preserve hard links.

A restore replaces the database. Test on a separate host first, choose the matching code and images, and substitute the actual archive name. The script asks for confirmation.

```sh
sudo bash scripts/restore.sh /srv/packpanel/backups/packpanel_backup_DATE.tar.gz
```

After restoring, verify both origins, SFTP host identity, a published manifest, a player download and a launcher update before reopening access.

## Disk usage

Review **Système** for storage use. **Faire de la place** cleans unreferenced objects and old versions for packs with retention enabled. Cleanup also runs daily. Pin any releases you need for rollback.
