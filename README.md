<div align="center">
  <img src="docs/brand/banner.svg" alt="LAUNCH" width="100%">
  <p><strong>Self-hosted Minecraft modpack publishing and custom desktop launchers.</strong></p>
  <a href="https://github.com/they-x/LAUNCH/actions/workflows/ci.yml"><img alt="Build and test" src="https://github.com/they-x/LAUNCH/actions/workflows/ci.yml/badge.svg?branch=master"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-24272c"></a>
  <a href="#try-the-manifest-demo"><img alt="Node.js 24" src="https://img.shields.io/badge/Node.js-24-24272c"></a>
  <p><a href="#install-on-linux"><strong>Install</strong></a> · <a href="docs/USER_GUIDE.md">Publish a pack</a> · <a href="docs/MINELAUNCHED.md">Coming from MineLaunched?</a> · <a href="docs/API_SDK_REFERENCE.md">API</a> · <a href="CONTRIBUTING.md">Contribute</a></p>
</div>

A mod breaks on Friday night. Your players still use the same download link. Open **Versions**, restore Thursday’s release and let their launchers pick it up on the next sync.

LAUNCH gives your server team a shared workspace, a release history and a launcher with your community’s branding. Run it on your own infrastructure under the MIT license. You pay for the hosting and bandwidth you use.

| What your team does | What players get |
| --- | --- |
| Drop a folder into the browser, import a ZIP or upload over SFTP. | The current release stays live while you edit, unless you enable auto-publish. |
| Review the diff, add release notes and publish. | A stable manifest URL that points to versioned files. |
| Mark a mod optional or protect a local file. | A choice of mods and control over personal settings. |
| Set a name, colors, images and links. | A branded download page and desktop launcher in English or French. |

**Game support** · Vanilla, Fabric, Forge, NeoForge and Quilt. Check the in-app catalog for compatible versions.

![Example desktop launcher in English with a nickname field, Play button and language switcher](docs/screenshots/launcher-en.png)

> [!IMPORTANT]
> The admin panel is currently in French. This guide pairs English instructions with its actual labels. Windows x64 with offline sign-in is the documented desktop test scope. Linux and macOS builds need further validation. Microsoft sign-in is incomplete. See [security notes](docs/SECURITY.md) before distributing builds.

## Try the manifest demo

With Node.js 24 and npm, run the same legacy manifest builder used at publish time. No database or Minecraft account is needed.

```sh
git clone https://github.com/they-x/LAUNCH.git
cd LAUNCH
ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci
npm run build
npm run demo
```

Look for `config/welcome.txt` under `/northstar/releases/v1/`. The demo checks that protected `options.txt` stays out of the update. [See the example source](scripts/manifest-demo.mjs).

## Install on Linux

You’ll need Docker Engine with Compose v2, Bash, Git, OpenSSL and curl. Point two hostnames at your HTTPS reverse proxy. Restrict direct access to the origin ports.

| Example address | Origin | Purpose |
| --- | --- | --- |
| `panel.example.com` | HTTP 8080 | Team panel and authenticated API |
| `cdn.example.com` | HTTP 8081 | Player downloads and manifests |
| Direct server hostname | TCP 2222 | SFTP, if used |

From a fresh checkout, replace the example domains and run the installer. [Configure the proxy and caching rules](docs/ZORAXY_CLOUDFLARE.md) before inviting players.

```sh
git clone https://github.com/they-x/LAUNCH.git
cd LAUNCH
sudo env ADMIN_FQDN=panel.example.com FILES_FQDN=cdn.example.com bash install.sh
curl -fsS http://127.0.0.1:8080/api/health
```

Save the initial administrator password shown once in your terminal. Keep `.env`, `.packpanel-signing/` and the data under `/srv/packpanel` backed up together. Installed launchers rely on your signing key for future updates.

## Publish your first pack

1. Open **Nouveau pack**. Choose a name, Minecraft version and loader.
2. In **Fichiers**, upload a harmless test file such as `config/welcome.txt`. Review the changes under **Publier**, add a note and publish.
3. Replace `northstar` with the pack slug and inspect the public manifest.

```sh
curl -fsS https://cdn.example.com/northstar/packpanel.json
```

4. Edit the test file and publish again. Restore the first release in **Versions** and check the same URL.
5. Under **Launcher**, prepare and share a build for your target platform. Test it with a fresh player profile before sending the link to your community.

Already distributing a pack? [Test the MineLaunched-compatible manifest](docs/MINELAUNCHED.md) alongside your current setup. Compatibility covers the file manifest. Accounts, themes and plugins need separate handling.

## Team sign-in

Local accounts work out of the box. For single sign-on, [register LAUNCH in CONNECT](https://github.com/they-x/CONNECT/blob/master/docs/LAUNCH.md) and grant an app administrator access before switching. Enabling CONNECT disables local panel sign-in.

## Documentation

[Operator guide](docs/OPERATIONS.md) · [Architecture](docs/ARCHITECTURE.md) · [Integrations](docs/INTEGRATIONS.md) · [Discord bot](docs/BOT.md) · [Pack settings](docs/PACK-SETTINGS.md) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md) · [Development and tests](CONTRIBUTING.md)

Upgrading from PackPanel? Read the [migration notes](docs/OPERATIONS.md#upgrading-from-packpanel-2) first. Existing installations still use names such as `packpanel.json`, `@packpanel` and `PACKPANEL_*`.

[MIT](LICENSE) · Bundled fonts retain their [own licenses](frontend/src/socle/fonts). LAUNCH is independent of MineLaunched, Mojang and Microsoft. This is an unofficial Minecraft project.
