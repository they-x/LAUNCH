# Architecture

LAUNCH is a Node.js 24 workspace. A React panel and SFTP server share a Fastify API and PostgreSQL 16. The public file server exposes the active manifests and release files.

```mermaid
flowchart LR
  Team --> P[HTTPS proxy]
  Players --> P
  P --> A[nginx 8080 · panel and API]
  P --> B[nginx 8081 · downloads]
  A --> API[Fastify]
  SFTP[SFTP client] --> API
  API --> DB[(PostgreSQL)]
  API --> Objects[(File objects)]
  Worker --> DB
  Worker --> Objects
  API --> Releases[(Published releases)]
  B --> Releases
  API -. optional SSO .-> CONNECT
```

## From workspace to release

1. The browser and SFTP write through [the workspace service](../backend/src/packs/workspace.ts) under a per-pack lock. Each row in `workspace_files` points to a file or directory. Identical file contents share a SHA-256 object. `workspace_changes` records operations for history and undo.
2. PostgreSQL notifications and `/api/events` keep open panels up to date.
3. [Publication](../backend/src/packs/publish.ts) snapshots game settings and files. Hard links under `storage/endpoints/<pack>/releases/` preserve content. Active manifests switch to that release. A restore switches manifests and reconstructs the workspace.
4. The player launcher reads `packpanel.json`, checks Java and synchronizes files according to their policies. Desktop application updates use a signed feed separate from pack publication.

| Area | Source |
| --- | --- |
| Packs, archives, releases | [backend/src/packs](../backend/src/packs) |
| Sign-in and SFTP | [auth](../backend/src/auth) · [sftp](../backend/src/sftp) |
| Installer generation | [backend/src/build](../backend/src/build) |
| Panel and player page | [features](../frontend/src/features) · [shared UI](../frontend/src/socle) |
| Player runtime | [protocol](../packages/protocol) · [engine](../packages/engine) · [launcher](../packages/launcher) |
| API client | [packages/sdk](../packages/sdk) |
