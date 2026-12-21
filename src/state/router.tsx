import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export type Route =
  | { name: 'home' }
  | { name: 'knowledge'; tab?: 'tree' | 'books' }
  | { name: 'practice'; questionId?: string; reviewId?: string; taskId?: string; mode?: 'first' | 'retry' | 'variant' | 'exam'; timed?: boolean; paperId?: string }
  | { name: 'review' }
  | { name: 'formulas' }
  | { name: 'history' }
  | { name: 'notes' }
  | { name: 'photos' }
  | { name: 'import'; tab?: 'library' | 'import' | 'generate' }
  | { name: 'ai' }
  | { name: 'papers' }
  | { name: 'stats' }
  | { name: 'data' }
  | { name: 'settings' }
  | { name: 'help' };

interface RouterValue {
  route: Route;
  navigate: (r: Route) => void;
  navSeq: number;
}

const RouterContext = createContext<RouterValue | null>(null);

function routeToHash(r: Route): string {
  const q = new URLSearchParams();
  if (r.name === 'practice') {
    if (r.questionId) q.set('q', r.questionId);
    if (r.reviewId) q.set('review', r.reviewId);
    if (r.taskId) q.set('task', r.taskId);
    if (r.mode) q.set('mode', r.mode);
    if (r.timed) q.set('timed', '1');
    if (r.paperId) q.set('paper', r.paperId);
  }
  if (r.name === 'import' && r.tab) q.set('tab', r.tab);
  if (r.name === 'knowledge' && r.tab) q.set('tab', r.tab);
  const qs = q.toString();
  return `#/${r.name}${qs ? `?${qs}` : ''}`;
}

export function parseHash(hash: string): Route {
  const clean = hash.replace(/^#\/?/, '');
  const [path, query] = clean.split('?');
  const q = new URLSearchParams(query ?? '');
  const name = (path || 'home').split('/')[0];
  const known: Route['name'][] = ['home', 'knowledge', 'practice', 'review', 'formulas', 'history', 'notes', 'photos', 'import', 'ai', 'papers', 'stats', 'data', 'settings', 'help'];
  if (!known.includes(name as Route['name'])) return { name: 'home' };
  if (name === 'practice') {
    return {
      name: 'practice',
      questionId: q.get('q') ?? undefined,
      reviewId: q.get('review') ?? undefined,
      taskId: q.get('task') ?? undefined,
      mode: (q.get('mode') as 'first' | 'retry' | 'variant' | 'exam' | null) ?? undefined,
      timed: q.get('timed') === '1',
      paperId: q.get('paper') ?? undefined,
    };
  }
  if (name === 'import') {
    const tab = q.get('tab');
    return { name: 'import', tab: tab === 'library' || tab === 'import' || tab === 'generate' ? tab : undefined };
  }
  if (name === 'knowledge') {
    const tab = q.get('tab');
    return { name: 'knowledge', tab: tab === 'books' || tab === 'tree' ? tab : undefined };
  }
  return { name } as Route;
}

export function RouterProvider({ children }: { children: React.ReactNode }) {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));
  const [navSeq, setNavSeq] = useState(0);

  useEffect(() => {
    const onHash = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const navigate = useCallback((r: Route) => {
    const hash = routeToHash(r);
    if (window.location.hash !== hash) window.location.hash = hash;
    setRoute(r);
    setNavSeq((n) => n + 1);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const value = useMemo(() => ({ route, navigate, navSeq }), [route, navigate, navSeq]);
  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>;
}

export function useRouter(): RouterValue {
  const ctx = useContext(RouterContext);
  if (!ctx) throw new Error('useRouter 必须在 RouterProvider 内使用');
  return ctx;
}

export function routeHref(r: Route): string {
  return routeToHash(r);
}

export function routeKey(r: Route): string {
  return routeToHash(r);
}
