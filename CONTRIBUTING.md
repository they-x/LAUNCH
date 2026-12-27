# Contributing

Use Node.js 24. From the repository root, run `npm ci`, `npm run build`, `npm test` and `npm audit --audit-level=low`. Keep the single root lockfile; do not add workspace lockfiles or built archives.

For a pull request, explain the affected behavior and include relevant validation. Report Minecraft and loader versions for catalog/runtime problems. Launcher changes should be checked using a generated, downloaded executable, including a second launch after an update. Use separate database/storage for integration fixtures; never run destructive checks against a live player pack.

The panel is in French and follows the suite's guide (CONNECT, `socle/GUIDE.md`): short sentences, informal address, kit components first. Never edit `frontend/src/socle` here. Only the player page (`frontend/src/features/play`) and the desktop launcher are bilingual.

Any change to a page must keep `tests/e2e/launch.test.mjs` green against a disposable installation; it drives a real browser and a real SFTP client.

Keep `.env`, tokens, passwords, private logs, backups and player data out of commits and issues. For security issues, follow [SECURITY.md](SECURITY.md). The current desktop validation scope is Windows x64 with offline authentication; identify other platforms as unverified until tested.
