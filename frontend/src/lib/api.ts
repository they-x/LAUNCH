export class ApiError extends Error {
  constructor(readonly status: number, message: string, readonly code?: string) {
    super(message);
  }
}

export async function readError(response: { status: number }, text: string): Promise<ApiError> {
  let data: { error?: string; code?: string } | null = null;
  try { data = JSON.parse(text); } catch { /* page d'erreur du serveur web */ }
  const fallback = response.status === 413 ? 'Ce fichier est trop volumineux.'
    : [502, 503, 504].includes(response.status) ? 'Le serveur redémarre. Réessaie dans un instant.' : `Erreur du serveur (${response.status}).`;
  return new ApiError(response.status, data?.error ?? fallback, data?.code);
}

/** Session finie : retour à la connexion, puis à la page demandée */
export function toLogin() {
  if (location.pathname.startsWith('/login')) return;
  location.replace(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
}

export async function request(method: string, url: string, body?: unknown): Promise<Response> {
  const raw = body instanceof Blob;
  let response: Response;
  try {
    response = await fetch(url, {
      method, credentials: 'same-origin',
      headers: body === undefined ? {} : { 'content-type': raw ? 'application/octet-stream' : 'application/json' },
      body: body === undefined ? undefined : raw ? body : JSON.stringify(body)
    });
  } catch {
    throw new ApiError(0, 'Le serveur ne répond pas. Vérifie ta connexion.');
  }
  if (response.ok) return response;
  if (response.status === 401 && !url.startsWith('/api/auth/login')) toLogin();
  throw await readError(response, await response.text());
}

export async function api<T = unknown>(method: string, url: string, body?: unknown): Promise<T> {
  return (await request(method, url, body)).json() as Promise<T>;
}
export const get = <T>(url: string) => api<T>('GET', url);
export const post = <T = unknown>(url: string, body: unknown = {}) => api<T>('POST', url, body);
export const query = (values: Record<string, string | number | undefined>) =>
  '?' + new URLSearchParams(Object.entries(values).filter(([, value]) => value !== undefined).map(([key, value]) => [key, String(value)])).toString();
