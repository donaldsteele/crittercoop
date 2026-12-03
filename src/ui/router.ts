import { signal } from '@preact/signals';

export type Route =
  | { name: 'home' } | { name: 'pet'; id: string } | { name: 'meadow' } | { name: 'adopt' }
  | { name: 'adoptCode'; code: string } | { name: 'share'; id: string } | { name: 'settings' } | { name: 'devSprites' };

/** Hash routes: `#/pet/<id>`, `#/meadow`, `#/adopt`, `#/adopt/<code>`, `#/share/<id>`, `#/settings`. Anything else is home. */
export function parseRoute(hash: string): Route {
  const [first = '', second, ...rest] = hash.replace(/^#\/?/, '').split('/');
  if (rest.length > 0 || second === '') return { name: 'home' };
  if (second === undefined) {
    if (first === 'meadow') return { name: 'meadow' };
    if (first === 'adopt') return { name: 'adopt' };
    if (first === 'settings') return { name: 'settings' };
    return { name: 'home' };
  }
  if (first === 'pet') return { name: 'pet', id: second };
  if (first === 'share') return { name: 'share', id: second };
  if (first === 'adopt') return { name: 'adoptCode', code: second };
  if (import.meta.env.DEV && first === 'dev' && second === 'sprites') return { name: 'devSprites' };
  return { name: 'home' };
}

const hasWindow = typeof window !== 'undefined';
const route = signal<Route>(parseRoute(hasWindow ? location.hash : ''));

if (hasWindow) {
  window.addEventListener('hashchange', () => {
    route.value = parseRoute(location.hash);
  });
}

/** The current route; components re-render when it changes. */
export function useRoute(): Route {
  return route.value;
}

export function navigate(hash: string): void {
  if (location.hash !== hash) location.hash = hash;
  route.value = parseRoute(hash);
}
