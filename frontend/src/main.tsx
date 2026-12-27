import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { createBrowserRouter, Link, Navigate, RouterProvider, useParams, useRouteError } from 'react-router';
import './index.css';
import { client } from '@/lib/data';
import { EmptyState } from '@/socle';
import { Page } from '@/components/ui';
import { packUrl } from '@/lib/format';

const NotFound = () => <Page><EmptyState text="Cette page n’existe pas." action={<Link to="/" className="font-bold underline underline-offset-4">Voir les packs</Link>} /></Page>;

/** Une nouvelle version de LAUNCH a remplacé les morceaux de page : on recharge une fois */
function Crash() {
  const error = useRouteError() as Error;
  const stale = /dynamically imported module|importing a module script|module script failed/i.test(error?.message ?? '');
  useEffect(() => {
    if (!stale || Date.now() - Number(sessionStorage.getItem('launch.reload') ?? 0) < 30_000) return;
    sessionStorage.setItem('launch.reload', String(Date.now()));
    location.reload();
  }, [stale]);
  return <div className="px-6"><Page><EmptyState text="Cette page a rencontré un problème." action={<button type="button" className="font-bold underline underline-offset-4" onClick={() => location.reload()}>Recharger</button>} /></Page></div>;
}

/** Anciennes adresses de PackPanel */
function OldInstance() {
  const { id = '' } = useParams();
  return <Navigate to={packUrl(id)} replace />;
}

const router = createBrowserRouter([{
  errorElement: <Crash />,
  hydrateFallbackElement: <div />,
  children: [
    // Page des joueurs : publique, sans compte
    { path: '/play/:slug', lazy: async () => ({ Component: (await import('@/features/play/PlayPage')).PlayPage }) },
    { path: '/login', lazy: async () => ({ Component: (await import('@/features/auth/LoginPage')).LoginPage }) },
    {
      lazy: async () => ({ Component: (await import('@/features/nav/Shell')).Shell }),
      children: [
        { index: true, lazy: async () => ({ Component: (await import('@/features/home/HomePage')).HomePage }) },
        { path: 'packs', lazy: async () => { const { HomePage } = await import('@/features/home/HomePage'); return { Component: () => <HomePage all /> }; } },
        { path: 'packs/:slug/:section?', lazy: async () => ({ Component: (await import('@/features/pack/PackPage')).PackPage }) },
        { path: 'compte', lazy: async () => ({ Component: (await import('@/features/account/AccountPage')).AccountPage }) },
        { path: 'equipe', lazy: async () => ({ Component: (await import('@/features/admin/TeamPage')).TeamPage }) },
        { path: 'systeme', lazy: async () => ({ Component: (await import('@/features/admin/SystemPage')).SystemPage }) },
        { path: 'instances', element: <Navigate to="/" replace /> },
        { path: 'instances/:id/:tab?', element: <OldInstance /> },
        { path: '*', element: <NotFound /> }
      ]
    }
  ]
}]);

createRoot(document.getElementById('root')!).render(
  <StrictMode><QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider></StrictMode>
);
