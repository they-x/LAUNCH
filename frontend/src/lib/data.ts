import { useEffect } from 'react';
import { QueryClient, useQuery } from '@tanstack/react-query';
import type { ActiveApp } from '@/socle';
import { ApiError, get, post } from './api';
import type { Changes, HistoryItem, LauncherState, Listing, Me, Pack, SftpAccess, Task, Version } from './types';

export const client = new QueryClient({
  defaultOptions: { queries: { staleTime: 10_000, retry: (count, error) => count < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500) } }
});

export const useMe = () => useQuery({ queryKey: ['me'], queryFn: () => get<{ user: Me }>('/api/auth/me').then(data => data.user), staleTime: 60_000 });
export const useSuite = (enabled: boolean) => useQuery({ queryKey: ['suite'], enabled, staleTime: 300_000, queryFn: () => get<{ apps: ActiveApp[] }>('/api/suite/apps').then(data => data.apps) });
export const usePacks = () => useQuery({ queryKey: ['packs'], queryFn: () => get<{ packs: Pack[] }>('/api/packs').then(data => data.packs) });

const packQuery = <T,>(name: string, id: string, url: string, pick: (data: any) => T, enabled = true) =>
  ({ queryKey: [name, id] as const, enabled, queryFn: () => get<any>(`/api/packs/${id}/${url}`).then(pick) });
export const useListing = (id: string, folder: string) => useQuery({
  queryKey: ['files', id, folder.toLowerCase()], queryFn: () => get<Listing>(`/api/packs/${id}/files?path=${encodeURIComponent(folder)}`)
});
export const useChanges = (id: string) => useQuery(packQuery('changes', id, 'changes', data => data as Changes));
export const useVersions = (id: string) => useQuery(packQuery('versions', id, 'versions', data => data.versions as Version[]));
export const useHistory = (id: string) => useQuery(packQuery('history', id, 'history', data => data.history as HistoryItem[]));
export const useTasks = (id: string) => useQuery(packQuery('tasks', id, 'tasks', data => data.tasks as Task[]));
export const useLauncher = (id: string) => useQuery({
  ...packQuery('launcher', id, 'launcher', data => data as LauncherState),
  // La préparation d'un installeur avance étape par étape
  refetchInterval: query => query.state.data?.builds.some(build => !['completed', 'failed'].includes(build.status)) ? 3000 : false
});
export const useSftp = () => useQuery({ queryKey: ['sftp'], queryFn: () => get<SftpAccess>('/api/account/sftp') });

/** Relit ce qui dépend du contenu ou des réglages d'un pack */
export function refreshPack(id: string) {
  void client.invalidateQueries({ queryKey: ['packs'] });
  for (const name of ['files', 'changes', 'versions', 'history', 'tasks', 'launcher', 'folders', 'logs']) void client.invalidateQueries({ queryKey: [name, id] });
}

/** Changements faits ailleurs (SFTP, autre personne, tâche de fond) : les pages ouvertes se mettent à jour seules */
export function useLiveUpdates() {
  useEffect(() => {
    const waiting = new Set<string>();
    let timer = 0;
    let first = true;
    const flush = () => {
      timer = 0;
      for (const item of waiting) {
        const [type, id] = item.split(' ');
        if (type === 'all') void client.invalidateQueries();
        else if (type === 'task') for (const key of ['tasks', 'launcher']) void client.invalidateQueries({ queryKey: [key, id] });
        else refreshPack(id);
        if (type === 'task') void client.invalidateQueries({ queryKey: ['system'] });
      }
      waiting.clear();
    };
    const source = new EventSource('/api/events');
    source.addEventListener('change', event => {
      const { type, id = '' } = JSON.parse((event as MessageEvent<string>).data) as { type: string; id?: string };
      waiting.add(`${type} ${id}`);
      // Un envoi SFTP de mille fichiers ne relit pas la liste mille fois
      timer ||= window.setTimeout(flush, 700);
    });
    source.addEventListener('ready', () => {
      if (!first) void client.invalidateQueries();
      first = false;
    });
    return () => { source.close(); clearTimeout(timer); };
  }, []);
}

export async function signOut() {
  const { url } = await post<{ url: string }>('/api/auth/logout');
  location.replace(url);
}
