export type Loader = 'vanilla' | 'forge' | 'neoforge' | 'fabric' | 'quilt';
export type Role = 'admin' | 'operator' | 'viewer';

export interface Me {
  id: string; username: string; name: string; email: string | null; avatar: string | null;
  role: Role; totp_enabled: boolean; connect: boolean;
}

export interface Pack {
  id: string; slug: string; name: string; description: string; icon: string | null; accent: string | null;
  instanceId: string | null; playSlug: string | null; launcherEnabled: boolean;
  game: { minecraftVersion: string; loader: Loader; loaderVersion: string | null; javaVersion: number | null; javaArgs: string; serverAddress: string; serverName: string } | null;
  policies: { protected: string[]; optional: string[]; defaultOn: string[]; cleanup: string[] };
  options: { autoPublish: boolean; autoClean: boolean; keepVersions: number; retentionDays: number; quotaBytes: number; playerBackup: boolean };
  files: number; bytes: number;
  active: { version: number; publishedAt: string; files: number; bytes: number } | null;
  pending: { files: number; settings: number; automatic: boolean };
  changedAt: string | null; changedBy: string | null; createdAt: string;
  links: { mineLaunched: string; manifest: string };
  owner: { id: string; name: string } | null; mine: boolean;
  access: { write: boolean; publish: boolean };
}

export interface PackSettings {
  name: string; description: string; minecraftVersion: string; loader: Loader; loaderVersion: string | null; javaVersion: number | null;
  javaArgs: string; serverAddress: string; serverName: string; protectedPaths: string[]; optionalMods: string[]; defaultOn: string[]; cleanupRules: string[];
  autoPublish: boolean; autoClean: boolean; keepVersions: number; retentionDays: number; quotaBytes: number; playerBackup: boolean;
}

export type FileStatus = 'added' | 'modified' | 'removed';
export interface Entry {
  name: string; path: string; isDir: boolean; size: number; files: number; modifiedAt: string | null; status: FileStatus | null; changes: number;
  removed: boolean; hidden: boolean; protected: boolean; optional: 'on' | 'off' | null;
}
export interface Listing { path: string; entries: Entry[]; removed: Entry[] }
export interface FileChange { path: string; status: FileStatus; size: number; previousSize: number }
export interface Changes { activeVersion: number | null; files: FileChange[]; settings: { key: string; before: unknown; after: unknown }[] }

export interface Version {
  id: string; version: number; draft: boolean; active: boolean; pinned: boolean; notes: string; files: number; bytes: number;
  createdAt: string; author: string | null; minecraftVersion: string | null; loader: Loader | null; loaderVersion: string | null;
}
export interface HistoryItem { id: string; source: string; action: string; user: string | null; at: string; undone: boolean; files: number; items: number; paths: string[] }
export interface Task {
  id: string; type: string; status: 'pending' | 'running' | 'completed' | 'failed'; progress: { done: number; total: number } | null;
  error: string | null; result: Record<string, number> | null; label: string | null; createdAt: string; completedAt: string | null;
}

export type Platform = 'windows' | 'linux' | 'macos' | 'macos-arm64';
export interface Build {
  id: string; platform: Platform | 'all'; format: string; version: string; status: 'pending' | 'queued' | 'building' | 'running' | 'completed' | 'failed'; stage: string | null;
  error: string | null; size: number; sha256: string | null; shared: boolean; automatic: boolean; available: boolean; createdAt: string; author: string | null;
}
export interface LauncherState {
  hasGame: boolean; enabled: boolean; published: boolean; playUrl: string | null; playerBackup: boolean;
  launcher: { title: string; accentColor: string; discordUrl: string; websiteUrl: string; logo: string | null; background: string | null; icon: string | null } | null;
  builds: Build[];
}

export interface SftpAccess {
  enabled: boolean; host: string; port: number; hostKey: string | null; username: string; email: string | null;
  password: { createdAt: string; lastUsedAt: string | null } | null;
  keys: { id: string; name: string; fingerprint: string; createdAt: string; lastUsedAt: string | null }[];
  newPassword?: string;
}
