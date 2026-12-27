import type { LauncherBranding } from '@packpanel/protocol';
import { getFilesBaseUrl } from '../config';

/** Images live on the public domain. The panel address is private for players. */
export function publicMediaUrl(url?: string | null): string | undefined {
  const stored = /\/(?:api\/v2\/)?media\/([a-f0-9]{64})$/i.exec(url ?? '');
  return stored ? `${getFilesBaseUrl()}/media/${stored[1]}` : url || undefined;
}

export function launcherBranding(project: {
  title: string;
  accent_color: string;
  background_url?: string | null;
  logo_url?: string | null;
  icon_url?: string | null;
  discord_url?: string | null;
  website_url?: string | null;
}): LauncherBranding {
  return {
    title: project.title,
    accentColor: project.accent_color,
    backgroundUrl: publicMediaUrl(project.background_url),
    logoUrl: publicMediaUrl(project.logo_url),
    iconUrl: publicMediaUrl(project.icon_url),
    discordUrl: project.discord_url || undefined,
    websiteUrl: project.website_url || undefined
  };
}
