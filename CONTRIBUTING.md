# Contributing to LAUNCH

Start with a [bug report or feature request](https://github.com/they-x/LAUNCH/issues/new/choose) for substantial changes. Send security findings [privately](SECURITY.md). Please follow our [community guidelines](CODE_OF_CONDUCT.md).

## Local checks

Use Node.js 24 and the single root lockfile. Run commands from the checkout root.

```sh
npm ci
npm run build
npm test
npm run demo
npm audit --audit-level=low
```

The audit currently reports a [desktop dependency advisory](docs/SECURITY.md#dependency-status). To skip the Electron binary download for workspace tests, set `ELECTRON_SKIP_BINARY_DOWNLOAD=1` during installation. Leave it unset for desktop development.

To run the UI against a separate API, use `LAUNCH_API=http://127.0.0.1:3000 npm run dev -w frontend`. Edit the shared UI in [CONNECT/socle](https://github.com/they-x/CONNECT/tree/master/socle) and copy it from the CONNECT root with `node socle/sync.mjs ../LAUNCH/frontend`. The integrity check rejects local changes to the copy.

## Integration tests

These tests create and delete packs and accounts. Use a disposable installation with separate storage and a test database. Set the test credentials in your environment without saving them in the repository.

```sh
# Set PACKPANEL_TEST_LOGIN and PACKPANEL_TEST_PASSWORD first.
PACKPANEL_TEST_URL=http://localhost:8080 PACKPANEL_TEST_SFTP=localhost:2222 npm test -w backend -- tests/integration

# Set PACKPANEL_E2E_PASSWORD for the disposable admin.
npx playwright install chromium
PACKPANEL_E2E_URL=http://localhost:8080 node --test tests/e2e/launch.test.mjs
```

## Pull requests

Use a focused branch from `master`. Explain the user-visible change, include a regression test and list the checks you ran. Page changes should pass the browser and SFTP flow above. Use French for panel labels and update both languages for player-facing changes. For runtime issues include Minecraft, loader and OS versions. For launcher changes, download a generated executable and test a second start after updating.

Keep private logs, credentials, signing material, backups, generated archives and player data out of submissions. Contributions are licensed under [MIT](LICENSE).
