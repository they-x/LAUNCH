# Deployment security

[Report a vulnerability privately](../SECURITY.md). Keep the panel, its logs, SFTP credentials, signing keys, player data and backups outside the public file origin.

## Operator checklist

- Terminate HTTPS on both domains. Route the panel to 8080 and player distribution to 8081. Restrict direct origin access and test that the files host returns 404 for `/api/health`.
- Treat published releases as public, including older immutable URLs. Review the diff before publishing. Revoking a download link cannot recover copies already distributed.
- Grant write and publish permissions separately where needed. Team members can see all packs. The API checks permissions for browser and SFTP actions.
- Local accounts use Argon2id and support two-step sign-in. Session cookies are HttpOnly. A password change revokes other sessions.
- With CONNECT enabled, local sign-in and local account creation are disabled. The panel uses OpenID Connect with PKCE, state and nonce. It periodically checks continued access and ends affected sessions and SFTP access when revoked.
- SFTP supports a short-lived sign-in password, a separate permanent password or an SSH public key. It exposes pack files without a shell or forwarding. Verify the host key before saving it in a client.
- Protect `.packpanel-signing/` and test recovery. The Electron launcher uses process isolation, sandboxing, download verification and signed application updates. Install mods only from sources you trust.

## Dependency status

The desktop and protocol workspaces still depend on Zod 3. [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) covers excessive memory use when validating oversized collections. The audit flags this dependency. Restrict manifest publishing to trusted operators. Migration to the patched major version needs compatibility testing with saved settings, existing manifests and signed updates before a desktop rollout.
